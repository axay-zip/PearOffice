// Local HTTP host. It listens on the loopback address only and never contacts another machine.
import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { basename, extname, join, normalize, sep } from "node:path";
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

const MAX_UPLOAD = 100 * 1024 * 1024;
const DOCX_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const PPTX_TYPE = "application/vnd.openxmlformats-officedocument.presentationml.presentation";
const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".wasm": "application/wasm",
  ".json": "application/json",
  ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".gif": "image/gif", ".bmp": "image/bmp", ".cur": "image/x-icon", ".txt": "text/plain; charset=utf-8",
};

// "connect-src 'self'" stops the page and the engine from reaching any other address.
const SECURITY_HEADERS = {
  "Content-Security-Policy":
    "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; " +
    "img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; worker-src 'self' blob:; " +
    "base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Cross-Origin-Resource-Policy": "same-origin",
};

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function readBody(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_UPLOAD) throw new HttpError(413, "This file is too large");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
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

  const getDocument = (id) => {
    const document = documents.get(id);
    if (!document) throw new HttpError(404, "This document is no longer open");
    return document;
  };

  async function openDocument(request, url) {
    const body = await readBody(request);
    if (body.subarray(0, 4).toString("latin1") !== "PK\u0003\u0004") {
      throw new HttpError(415, "This isn't a DOCX file");
    }
    const dir = await mkdtemp(join(tmpdir(), "pearoffice-"));
    try {
      await writeFile(join(dir, "source.docx"), body);
      await docxToEditor(config.converterPath, dir, join(dir, "source.docx"), join(dir, "Editor.bin"));
    } catch (error) {
      await rm(dir, { recursive: true, force: true });
      throw new HttpError(422, error.message);
    }
    const id = randomUUID();
    documents.set(id, { dir, name: basename(url.searchParams.get("name") || "Document.docx") });
    return { id };
  }

  async function createFromTemplate(url) {
    const templateId = url.searchParams.get("id") || "blank";
    const { name, data } = buildTemplateDocx(templateId);
    const dir = await mkdtemp(join(tmpdir(), "pearoffice-"));
    try {
      await writeFile(join(dir, "source.docx"), data);
      await docxToEditor(config.converterPath, dir, join(dir, "source.docx"), join(dir, "Editor.bin"));
    } catch (error) {
      await rm(dir, { recursive: true, force: true });
      throw new HttpError(422, error.message);
    }
    const id = randomUUID();
    documents.set(id, { dir, name });
    return { id, name };
  }

  async function openPresentation(request, url) {
    const body = await readBody(request);
    if (body.subarray(0, 4).toString("latin1") !== "PK\u0003\u0004") {
      throw new HttpError(415, "This isn't a PPTX file");
    }
    const dir = await mkdtemp(join(tmpdir(), "pearoffice-stage-"));
    try {
      await writeFile(join(dir, "source.pptx"), body);
      await pptxToEditor(config.converterPath, dir, join(dir, "source.pptx"), join(dir, "Editor.bin"));
    } catch (error) {
      await rm(dir, { recursive: true, force: true });
      throw new HttpError(422, error.message);
    }
    const id = randomUUID();
    documents.set(id, { dir, name: basename(url.searchParams.get("name") || "Presentation.pptx"), kind: "pptx" });
    return { id };
  }

  async function createFromTheme(url) {
    const themeId = url.searchParams.get("id") || "basic-white";
    const { name, data } = buildStagePptx(themeId);
    const dir = await mkdtemp(join(tmpdir(), "pearoffice-stage-"));
    try {
      await writeFile(join(dir, "source.pptx"), data);
      await pptxToEditor(config.converterPath, dir, join(dir, "source.pptx"), join(dir, "Editor.bin"));
    } catch (error) {
      await rm(dir, { recursive: true, force: true });
      throw new HttpError(422, error.message);
    }
    const id = randomUUID();
    documents.set(id, { dir, name, kind: "pptx" });
    return { id, name };
  }

  async function savePresentation(id, request) {
    const { dir } = getDocument(id);
    const body = await readBody(request);
    if (body.subarray(0, 5).toString("latin1") !== "PPTY;") throw new HttpError(400, "Unexpected presentation data");
    const output = join(dir, `saved-${randomUUID()}.pptx`);
    await writeFile(join(dir, "Editor.bin"), body);
    try {
      await editorToPptx(config.converterPath, dir, join(dir, "Editor.bin"), output);
      return await readFile(output);
    } finally {
      await rm(output, { force: true });
    }
  }

  async function openWorkbook(request, url) {
    const body = await readBody(request);
    if (body.subarray(0, 4).toString("latin1") !== "PK\u0003\u0004") {
      throw new HttpError(415, "This isn't an XLSX file");
    }
    const dir = await mkdtemp(join(tmpdir(), "pearoffice-tables-"));
    try {
      await writeFile(join(dir, "source.xlsx"), body);
      await xlsxToEditor(config.converterPath, dir, join(dir, "source.xlsx"), join(dir, "Editor.bin"));
    } catch (error) {
      await rm(dir, { recursive: true, force: true });
      throw new HttpError(422, error.message);
    }
    const id = randomUUID();
    documents.set(id, { dir, name: basename(url.searchParams.get("name") || "Workbook.xlsx"), kind: "xlsx" });
    return { id };
  }

  async function createWorkbookFromTemplate(url) {
    const templateId = url.searchParams.get("id") || "blank";
    const { name, data } = buildTablesXlsx(templateId);
    const dir = await mkdtemp(join(tmpdir(), "pearoffice-tables-"));
    try {
      await writeFile(join(dir, "source.xlsx"), data);
      await xlsxToEditor(config.converterPath, dir, join(dir, "source.xlsx"), join(dir, "Editor.bin"));
    } catch (error) {
      await rm(dir, { recursive: true, force: true });
      throw new HttpError(422, error.message);
    }
    const id = randomUUID();
    documents.set(id, { dir, name, kind: "xlsx" });
    return { id, name };
  }

  async function saveWorkbook(id, request) {
    const { dir } = getDocument(id);
    const body = await readBody(request);
    if (body.subarray(0, 5).toString("latin1") !== "XLSY;") throw new HttpError(400, "Unexpected workbook data");
    const output = join(dir, `saved-${randomUUID()}.xlsx`);
    await writeFile(join(dir, "Editor.bin"), body);
    try {
      await editorToXlsx(config.converterPath, dir, join(dir, "Editor.bin"), output);
      return await readFile(output);
    } finally {
      await rm(output, { force: true });
    }
  }

  async function describeDocument(id) {
    const { dir, name } = getDocument(id);
    const media = await readdir(join(dir, "media")).catch(() => []);
    return { id, name, media };
  }

  async function saveDocument(id, request) {
    const { dir } = getDocument(id);
    const body = await readBody(request);
    if (body.subarray(0, 5).toString("latin1") !== "DOCY;") throw new HttpError(400, "Unexpected document data");
    const output = join(dir, `saved-${randomUUID()}.docx`);
    await writeFile(join(dir, "Editor.bin"), body);
    try {
      await editorToDocx(config.converterPath, dir, join(dir, "Editor.bin"), output);
      return await readFile(output);
    } finally {
      await rm(output, { force: true });
    }
  }

  async function serveFile(response, root, relative) {
    const path = safeJoin(root, relative);
    let data;
    try {
      data = await readFile(path);
    } catch {
      throw new HttpError(404, "Not found");
    }
    send(response, 200, data, TYPES[extname(path).toLowerCase()] || "application/octet-stream");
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
    if (isWrite && request.headers.origin !== origin) throw new HttpError(403, "Forbidden");

    const url = new URL(request.url, origin);
    const parts = decodeURIComponent(url.pathname).split("/").filter(Boolean);
    const [area, id, action, item] = parts;

    if (area === "documents") {
      if (request.method === "POST" && id === "from-template") {
        return send(response, 201, JSON.stringify(await createFromTemplate(url)), TYPES[".json"]);
      }
      if (request.method === "POST" && !id) {
        return send(response, 201, JSON.stringify(await openDocument(request, url)), TYPES[".json"]);
      }
      if (request.method === "POST" && action === "save") {
        return send(response, 200, await saveDocument(id, request), DOCX_TYPE);
      }
      if (!isWrite && !action) return send(response, 200, JSON.stringify(await describeDocument(id)), TYPES[".json"]);
      if (!isWrite && action === "content") return serveFile(response, getDocument(id).dir, "Editor.bin");
      if (!isWrite && action === "media") return serveFile(response, join(getDocument(id).dir, "media"), item);
      throw new HttpError(405, "Not supported");
    }
    if (area === "presentations") {
      if (request.method === "POST" && id === "from-theme") {
        return send(response, 201, JSON.stringify(await createFromTheme(url)), TYPES[".json"]);
      }
      if (request.method === "POST" && !id) {
        return send(response, 201, JSON.stringify(await openPresentation(request, url)), TYPES[".json"]);
      }
      if (request.method === "POST" && action === "save") {
        return send(response, 200, await savePresentation(id, request), PPTX_TYPE);
      }
      if (!isWrite && !action) return send(response, 200, JSON.stringify(await describeDocument(id)), TYPES[".json"]);
      if (!isWrite && action === "content") return serveFile(response, getDocument(id).dir, "Editor.bin");
      if (!isWrite && action === "media") return serveFile(response, join(getDocument(id).dir, "media"), item);
      throw new HttpError(405, "Not supported");
    }
    if (area === "workbooks") {
      if (request.method === "POST" && id === "from-template") {
        return send(response, 201, JSON.stringify(await createWorkbookFromTemplate(url)), TYPES[".json"]);
      }
      if (request.method === "POST" && !id) {
        return send(response, 201, JSON.stringify(await openWorkbook(request, url)), TYPES[".json"]);
      }
      if (request.method === "POST" && action === "save") {
        return send(response, 200, await saveWorkbook(id, request), XLSX_TYPE);
      }
      if (!isWrite && !action) return send(response, 200, JSON.stringify(await describeDocument(id)), TYPES[".json"]);
      if (!isWrite && action === "content") return serveFile(response, getDocument(id).dir, "Editor.bin");
      if (!isWrite && action === "media") return serveFile(response, join(getDocument(id).dir, "media"), item);
      throw new HttpError(405, "Not supported");
    }
    if (area === "stage" && !id && !isWrite) return serveFile(response, config.webDir, "stage.html");
    if (area === "tables" && !id && !isWrite) return serveFile(response, config.webDir, "tables.html");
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
    if (area === "engine") return serveFile(response, config.engineDir, rest);
    if (area === "engine-vendor") return serveFile(response, config.engineVendorDir, rest);
    if (area === "licenses") return serveFile(response, config.licensesDir, rest);
    if (area === "packages" && config.packagesDir) return serveFile(response, config.packagesDir, rest);
    return serveFile(response, config.webDir, parts.join("/") || "index.html");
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
