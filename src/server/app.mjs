// Local HTTP host. Listens on loopback only and never contacts another machine.
import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { basename, extname, join, normalize, sep } from "node:path";
import { promisify } from "node:util";
import { gzip as gzipCallback } from "node:zlib";
const gzipAsync = promisify(gzipCallback);
import {
  docxToEditor,
  editorToDocx,
  editorToPptx,
  editorToXlsx,
  pptxToEditor,
  xlsxToEditor,
} from "./converter.mjs";
import { buildFontIndex, encodeFont } from "./fonts.mjs";
import { buildTemplateDocx } from "../../packages/templates/docx-builder.mjs";
import { buildStagePptx } from "../../packages/templates/pptx-builder.mjs";
import { buildTablesXlsx } from "../../packages/templates/xlsx-builder.mjs";

const APP_VERSION = (() => {
  try {
    return JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")).version || "0.2.0";
  } catch {
    return "0.2.0";
  }
})();

const MAX_UPLOAD = 100 * 1024 * 1024;
const MAX_IMAGE_UPLOAD = 10 * 1024 * 1024;
const MAX_CONCURRENT_CONVERTS = 2;

const FORMATS = {
  documents: {
    area: "documents",
    templateAction: "from-template",
    prefix: "pearoffice-",
    ext: "docx",
    defaultName: "Document.docx",
    defaultTemplate: "blank",
    mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    magic: "DOCY;",
    toEditor: docxToEditor,
    fromEditor: editorToDocx,
    buildTemplate: buildTemplateDocx,
  },
  presentations: {
    area: "presentations",
    templateAction: "from-theme",
    prefix: "pearoffice-stage-",
    ext: "pptx",
    defaultName: "Presentation.pptx",
    defaultTemplate: "basic-white",
    mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    magic: "PPTY;",
    toEditor: pptxToEditor,
    fromEditor: editorToPptx,
    buildTemplate: buildStagePptx,
  },
  workbooks: {
    area: "workbooks",
    templateAction: "from-template",
    prefix: "pearoffice-tables-",
    ext: "xlsx",
    defaultName: "Workbook.xlsx",
    defaultTemplate: "blank",
    mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    magic: "XLSY;",
    toEditor: xlsxToEditor,
    fromEditor: editorToXlsx,
    buildTemplate: buildTablesXlsx,
  },
};

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".wasm": "application/wasm",
  ".json": "application/json",
  ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".gif": "image/gif", ".webp": "image/webp", ".bmp": "image/bmp", ".cur": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
};

// "connect-src 'self'" stops the page and the engine from reaching any other address.
const SECURITY_HEADERS = {
  "Content-Security-Policy":
    "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; " +
    "img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; worker-src 'self' blob:; " +
    "base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
  "Cross-Origin-Resource-Policy": "same-origin",
};

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function readBody(request, maxBytes = MAX_UPLOAD) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > maxBytes) throw new HttpError(413, "This file is too large");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function detectImageExtension(buf) {
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return "png";
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpg";
  if (buf.length >= 6 && buf.subarray(0, 6).toString("latin1").match(/^GIF8[79]a$/)) return "gif";
  if (buf.length >= 12 && buf.subarray(0, 4).toString("latin1") === "RIFF" && buf.subarray(8, 12).toString("latin1") === "WEBP") return "webp";
  if (buf.length >= 2 && buf[0] === 0x42 && buf[1] === 0x4d) return "bmp";
  return null;
}

function safeJoin(root, relative) {
  const path = normalize(join(root, relative));
  if (!path.startsWith(normalize(root) + sep)) throw new HttpError(404, "Not found");
  return path;
}

export async function createApp(config) {
  const fonts = await buildFontIndex(config.fontDirs);
  const documents = new Map();
  let port = 0;
  let activeConverts = 0;
  const convertQueue = [];

  function runWithConvertLimit(work) {
    return new Promise((resolve, reject) => {
      const start = () => {
        activeConverts += 1;
        Promise.resolve()
          .then(work)
          .then(resolve, reject)
          .finally(() => {
            activeConverts -= 1;
            const next = convertQueue.shift();
            if (next) next();
          });
      };
      if (activeConverts < MAX_CONCURRENT_CONVERTS) start();
      else convertQueue.push(start);
    });
  }

  const getDocument = (id) => {
    const doc = documents.get(id);
    if (!doc) throw new HttpError(404, "This document is no longer open");
    return doc;
  };

  async function openItem(fmt, request, url) {
    const body = await readBody(request);
    if (body.subarray(0, 4).toString("latin1") !== "PK\u0003\u0004") {
      throw new HttpError(415, `This isn't a ${fmt.ext.toUpperCase()} file`);
    }
    const dir = await mkdtemp(join(tmpdir(), fmt.prefix));
    await writeFile(join(dir, ".pearoffice-pid"), String(process.pid)).catch(() => {});
    try {
      await writeFile(join(dir, `source.${fmt.ext}`), body);
      await runWithConvertLimit(() =>
        fmt.toEditor(config.converterPath, dir, join(dir, `source.${fmt.ext}`), join(dir, "Editor.bin")),
      );
    } catch (error) {
      await rm(dir, { recursive: true, force: true });
      throw new HttpError(422, error.message);
    }
    const id = randomUUID();
    documents.set(id, { dir, name: basename(url.searchParams.get("name") || fmt.defaultName), area: fmt.area, ext: fmt.ext });
    return { id };
  }

  async function createItemFromTemplate(fmt, url) {
    const templateId = url.searchParams.get("id") || fmt.defaultTemplate;
    let built;
    try {
      built = fmt.buildTemplate(templateId);
    } catch (error) {
      throw new HttpError(404, error.message);
    }
    const dir = await mkdtemp(join(tmpdir(), fmt.prefix));
    await writeFile(join(dir, ".pearoffice-pid"), String(process.pid)).catch(() => {});
    try {
      await writeFile(join(dir, `source.${fmt.ext}`), built.data);
      await runWithConvertLimit(() =>
        fmt.toEditor(config.converterPath, dir, join(dir, `source.${fmt.ext}`), join(dir, "Editor.bin")),
      );
    } catch (error) {
      await rm(dir, { recursive: true, force: true });
      throw new HttpError(422, error.message);
    }
    const id = randomUUID();
    documents.set(id, { dir, name: built.name, area: fmt.area, ext: fmt.ext });
    return { id, name: built.name };
  }

  async function saveItem(fmt, id, request) {
    const { dir } = getDocument(id);
    const body = await readBody(request);
    if (body.subarray(0, fmt.magic.length).toString("latin1") !== fmt.magic) {
      throw new HttpError(400, `Unexpected ${fmt.ext.toUpperCase()} data`);
    }
    const output = join(dir, `saved-${randomUUID()}.${fmt.ext}`);
    await writeFile(join(dir, "Editor.bin"), body);
    try {
      await runWithConvertLimit(() =>
        fmt.fromEditor(config.converterPath, dir, join(dir, "Editor.bin"), output),
      );
      return await readFile(output);
    } finally {
      await rm(output, { force: true });
    }
  }

  async function handleImageUpload(id, request) {
    const doc = getDocument(id);
    const body = await readBody(request, MAX_IMAGE_UPLOAD);
    const ext = detectImageExtension(body);
    if (!ext) throw new HttpError(415, "Unsupported image format (use PNG, JPEG, GIF, WebP, or BMP)");
    const mediaDir = join(doc.dir, "media");
    await mkdir(mediaDir, { recursive: true });
    const filename = `${randomUUID()}.${ext}`;
    await writeFile(join(mediaDir, filename), body);
    return { [`media/${filename}`]: `/${doc.area}/${id}/media/${encodeURIComponent(filename)}` };
  }

  async function describeDocument(id) {
    const { dir, name } = getDocument(id);
    const media = await readdir(join(dir, "media")).catch(() => []);
    return { id, name, media };
  }

  async function closeDocument(id) {
    const doc = documents.get(id);
    if (!doc) return false;
    documents.delete(id);
    await rm(doc.dir, { recursive: true, force: true });
    return true;
  }

  const staticCache = new Map();
  const COMPRESSIBLE = new Set([".js", ".mjs", ".css", ".html", ".json", ".svg", ".txt"]);

  async function serveFile(request, response, root, relative, { cacheable = false } = {}) {
    const path = safeJoin(root, relative);
    const ext = extname(path).toLowerCase();
    const type = TYPES[ext] || "application/octet-stream";
    let info;
    try {
      info = await stat(path);
    } catch {
      throw new HttpError(404, "Not found");
    }
    const cacheKey = `${path}|${info.size}|${info.mtimeMs}`;
    let entry = staticCache.get(cacheKey);
    if (!entry) {
      let data;
      try {
        data = await readFile(path);
      } catch {
        throw new HttpError(404, "Not found");
      }
      const etag = `"${createHash("sha1").update(cacheKey).digest("hex").slice(0, 16)}"`;
      const canCompress = COMPRESSIBLE.has(ext) && data.length > 4096;
      const gz = canCompress ? await gzipAsync(data, { level: 5 }) : null;
      entry = { data, gz, etag };
      if (cacheable && staticCache.size < 256) staticCache.set(cacheKey, entry);
    }
    const cc = cacheable ? "private, max-age=86400" : "no-store";
    if (cacheable && request.headers["if-none-match"] === entry.etag) {
      response.writeHead(304, { ...SECURITY_HEADERS, ETag: entry.etag, "Cache-Control": cc });
      response.end();
      return;
    }
    const acceptsGzip = entry.gz && /\bgzip\b/.test(String(request.headers["accept-encoding"] || ""));
    const payload = acceptsGzip ? entry.gz : entry.data;
    const headers = {
      ...SECURITY_HEADERS,
      "Content-Type": type,
      "Cache-Control": cc,
      ETag: entry.etag,
      ...(acceptsGzip ? { "Content-Encoding": "gzip", Vary: "Accept-Encoding" } : {}),
    };
    response.writeHead(200, headers);
    response.end(payload);
  }

  function send(response, status, data, type) {
    response.writeHead(status, { ...SECURITY_HEADERS, "Content-Type": type, "Cache-Control": "no-store" });
    response.end(data);
  }

  async function route(request, response) {
    const origin = `http://127.0.0.1:${port}`;
    // Reject other host names (DNS rebinding) and writes started by other sites.
    if (request.headers.host !== `127.0.0.1:${port}`) throw new HttpError(403, "Forbidden");
    const isWrite = request.method !== "GET";
    const url = new URL(request.url, origin);
    let decodedPath;
    try {
      decodedPath = decodeURIComponent(url.pathname);
    } catch {
      throw new HttpError(400, "Malformed URL");
    }
    const parts = decodedPath.split("/").filter(Boolean);
    const [area, id, action, item] = parts;

    // Health and clean shutdown endpoints for the native desktop shell.
    if (area === "__health" && !isWrite) {
      return send(response, 200, JSON.stringify({ app: "pearoffice", version: APP_VERSION, pid: process.pid, open: documents.size }), TYPES[".json"]);
    }
    if (area === "__shutdown" && request.method === "POST") {
      const provided = Buffer.from(String(request.headers["x-pearoffice-token"] || ""));
      const expected = Buffer.from(String(config.shutdownToken || ""));
      if (!expected.length || provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
        throw new HttpError(403, "Forbidden");
      }
      send(response, 200, JSON.stringify({ ok: true }), TYPES[".json"]);
      setTimeout(() => { config.onShutdown?.(); }, 50);
      return;
    }

    if (isWrite && request.headers.origin !== origin) throw new HttpError(403, "Forbidden");

    // Image upload route expected by ONLYOFFICE sdkjs (editorscommon.js: sUploadServiceLocalUrl).
    if (area === "upload" && request.method === "POST" && id) {
      return send(response, 200, JSON.stringify(await handleImageUpload(id, request)), TYPES[".json"]);
    }

    const fmt = FORMATS[area];
    if (fmt) {
      if (request.method === "POST" && id === fmt.templateAction) {
        return send(response, 201, JSON.stringify(await createItemFromTemplate(fmt, url)), TYPES[".json"]);
      }
      if (request.method === "POST" && !id) {
        return send(response, 201, JSON.stringify(await openItem(fmt, request, url)), TYPES[".json"]);
      }
      if (request.method === "POST" && action === "save") {
        return send(response, 200, await saveItem(fmt, id, request), fmt.mime);
      }
      if (request.method === "DELETE" && id && !action) {
        return send(response, 200, JSON.stringify({ closed: await closeDocument(id) }), TYPES[".json"]);
      }
      if (!isWrite && !action) return send(response, 200, JSON.stringify(await describeDocument(id)), TYPES[".json"]);
      if (!isWrite && action === "content") return serveFile(request, response, getDocument(id).dir, "Editor.bin");
      if (!isWrite && action === "media") return serveFile(request, response, join(getDocument(id).dir, "media"), item);
      throw new HttpError(405, "Not supported");
    }

    if (area === "stage" && !id && !isWrite) return serveFile(request, response, config.webDir, "stage.html");
    if (area === "tables" && !id && !isWrite) return serveFile(request, response, config.webDir, "tables.html");
    if (isWrite) throw new HttpError(405, "Not supported");
    if (area === "fonts.js") return send(response, 200, fonts.script, TYPES[".js"]);
    if (area === "fonts" && id === "list") {
      return send(response, 200, JSON.stringify(fonts.families), TYPES[".json"]);
    }
    if (area === "fonts") {
      const path = fonts.files.get(id);
      if (!path) throw new HttpError(404, "Not found");
      return send(response, 200, encodeFont(await readFile(path)), "application/octet-stream");
    }
    const rest = parts.slice(1).join("/");
    if (area === "engine") return serveFile(request, response, config.engineDir, rest, { cacheable: true });
    if (area === "engine-vendor") return serveFile(request, response, config.engineVendorDir, rest, { cacheable: true });
    if (area === "licenses") return serveFile(request, response, config.licensesDir, rest, { cacheable: true });
    if (area === "packages" && config.packagesDir) return serveFile(request, response, config.packagesDir, rest, { cacheable: true });
    return serveFile(request, response, config.webDir, parts.join("/") || "index.html");
  }

  const server = createServer((request, response) => {
    route(request, response).catch((error) => {
      const status = error.status ?? 500;
      if (status === 500) console.error(error);
      const message = status === 500 ? "Something went wrong" : error.message;
      if (!response.headersSent) send(response, status, JSON.stringify({ error: message }), TYPES[".json"]);
      else response.destroy();
    });
  });

  return {
    fontFamilies: fonts.families,
    async listen(requestedPort) {
      await new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(requestedPort, "127.0.0.1", resolve);
      });
      port = server.address().port;
      return `http://127.0.0.1:${port}`;
    },
    async close() {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
      await Promise.all([...documents.values()].map(({ dir }) => rm(dir, { recursive: true, force: true })));
      documents.clear();
    },
  };
}
