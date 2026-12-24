// Indexes installed fonts and describes them in the format the engine expects.
// Fonts are read in place; they are never copied into the project.
import { open, readdir } from "node:fs/promises";
import { extname, join } from "node:path";

const EXTENSIONS = new Set([".ttf", ".otf", ".ttc"]);
const ENGLISH_US = 0x409;

async function read(handle, position, length) {
  const buffer = Buffer.alloc(length);
  const { bytesRead } = await handle.read(buffer, 0, length, position);
  if (bytesRead !== length) throw new Error("Unexpected end of font file");
  return buffer;
}

function familyName(table) {
  const count = table.readUInt16BE(2);
  const strings = table.readUInt16BE(4);
  let fallback = null;
  for (let i = 0; i < count; i++) {
    const at = 6 + i * 12;
    if (table.readUInt16BE(at) !== 3 || table.readUInt16BE(at + 6) !== 1) continue;
    const start = strings + table.readUInt16BE(at + 10);
    const raw = Buffer.from(table.subarray(start, start + table.readUInt16BE(at + 8)));
    const name = raw.swap16().toString("utf16le");
    if (table.readUInt16BE(at + 4) === ENGLISH_US) return name;
    fallback ??= name;
  }
  return fallback;
}

async function readFace(handle, offset, faceIndex) {
  const tableCount = (await read(handle, offset, 12)).readUInt16BE(4);
  const directory = await read(handle, offset + 12, tableCount * 16);
  const tables = {};
  for (let i = 0; i < tableCount; i++) {
    tables[directory.toString("latin1", i * 16, i * 16 + 4)] = {
      offset: directory.readUInt32BE(i * 16 + 8),
      length: directory.readUInt32BE(i * 16 + 12),
    };
  }
  if (!tables.name || !tables["OS/2"]) return null;
  const family = familyName(await read(handle, tables.name.offset, tables.name.length));
  const os2 = await read(handle, tables["OS/2"].offset, tables["OS/2"].length);
  if (!family || os2.length < 78) return null;
  const version = os2.readUInt16BE(0);
  const selection = os2.readUInt16BE(62);
  const post = tables.post ? await read(handle, tables.post.offset, 16) : null;
  return {
    family,
    faceIndex,
    italic: (selection & 1) !== 0,
    bold: (selection & 32) !== 0,
    fixed: post ? post.readUInt32BE(12) !== 0 : false,
    panose: os2.subarray(32, 42),
    unicodeRanges: [42, 46, 50, 54].map((at) => os2.readUInt32BE(at)),
    codePages: version >= 1 && os2.length >= 86 ? [os2.readUInt32BE(78), os2.readUInt32BE(82)] : [0, 0],
    weight: os2.readUInt16BE(4),
    width: os2.readUInt16BE(6),
    familyClass: os2.readInt16BE(30),
    metrics: [
      os2.readInt16BE(2), os2.readInt16BE(68), os2.readInt16BE(70), os2.readInt16BE(72),
      ...(version >= 2 && os2.length >= 90 ? [os2.readInt16BE(86), os2.readInt16BE(88)] : [0, 0]),
    ],
  };
}

async function readFaces(path) {
  const handle = await open(path, "r");
  try {
    const header = await read(handle, 0, 12);
    if (header.toString("latin1", 0, 4) !== "ttcf") return [await readFace(handle, 0, 0)].filter(Boolean);
    const count = header.readUInt32BE(8);
    const offsets = await read(handle, 12, count * 4);
    const faces = [];
    for (let i = 0; i < count; i++) faces.push(await readFace(handle, offsets.readUInt32BE(i * 4), i));
    return faces.filter(Boolean);
  } finally {
    await handle.close();
  }
}

async function listFontFiles(dirs) {
  const found = [];
  for (const dir of dirs) {
    let entries;
    try {
      entries = await readdir(dir, { recursive: true, withFileTypes: true });
    } catch {
      continue; // A missing font folder is normal.
    }
    for (const entry of entries) {
      if (entry.isFile() && EXTENSIONS.has(extname(entry.name).toLowerCase())) {
        found.push(join(entry.parentPath, entry.name));
      }
    }
  }
  return found.sort();
}

class BinaryWriter {
  parts = [];
  #number(size, method, value) {
    const buffer = Buffer.alloc(size);
    buffer[method](value);
    this.parts.push(buffer);
  }
  long(value) { this.#number(4, "writeInt32LE", value); }
  ulong(value) { this.#number(4, "writeUInt32LE", value >>> 0); }
  ushort(value) { this.#number(2, "writeUInt16LE", value & 0xffff); }
  string(value) {
    const bytes = Buffer.from(value, "utf8");
    this.long(bytes.length);
    this.parts.push(bytes);
  }
  bytes(value) { this.parts.push(Buffer.from(value)); }
  toBase64() { return Buffer.concat(this.parts).toString("base64"); }
}

// Matches version 1 of the record layout read by CFontSelect.fromStream in the engine.
function selectionTable(faces) {
  const out = new BinaryWriter();
  out.long(faces.length);
  for (const face of faces) {
    out.string(face.family);
    out.long(0); // No alternative names.
    out.string(face.id);
    out.long(face.faceIndex);
    out.long(face.italic ? 1 : 0);
    out.long(face.bold ? 1 : 0);
    out.long(face.fixed ? 1 : 0);
    out.long(face.panose.length);
    out.bytes(face.panose);
    for (const value of [...face.unicodeRanges, ...face.codePages]) out.ulong(value);
    for (const value of [face.weight, face.width, face.familyClass, 1, ...face.metrics]) out.ushort(value);
  }
  return out.toBase64();
}

export async function buildFontIndex(dirs) {
  const files = new Map(); // Public id -> path. Paths are never sent to the page.
  const faces = [];
  for (const path of await listFontFiles(dirs)) {
    try {
      const found = await readFaces(path);
      if (!found.length) continue;
      const fileIndex = files.size;
      const id = `font-${fileIndex}`;
      files.set(id, path);
      for (const face of found) faces.push({ ...face, id, fileIndex });
    } catch {
      // Skip fonts that cannot be parsed.
    }
  }

  // [name, regular, face, italic, face, bold, face, bold italic, face]
  const families = new Map();
  for (const face of faces) {
    const row = families.get(face.family) ?? [face.family, -1, -1, -1, -1, -1, -1, -1, -1];
    families.set(face.family, row);
    const slot = 1 + ((face.bold ? 2 : 0) + (face.italic ? 1 : 0)) * 2;
    if (row[slot] === -1) row.splice(slot, 2, face.fileIndex, face.faceIndex);
  }
  const infos = [...families.values()].sort((a, b) => (a[0] < b[0] ? -1 : 1));

  const script =
    `window.__all_fonts_js_version__=1;` +
    `window.__fonts_files=${JSON.stringify([...files.keys()])};` +
    `window.__fonts_infos=${JSON.stringify(infos)};` +
    `window.g_fonts_selection_bin=${JSON.stringify(selectionTable(faces))};`;
  return { files, families: [...families.keys()], script };
}

const FONT_KEY = [0xa0, 0x66, 0xd6, 0x20, 0x14, 0x96, 0x47, 0xfa, 0x95, 0x69, 0xb8, 0x50, 0xb0, 0x41, 0x49, 0x48];

// The engine's web loader expects the first 32 bytes to be masked with this fixed key.
export function encodeFont(data) {
  const copy = Buffer.from(data);
  for (let i = 0; i < Math.min(32, copy.length); i++) copy[i] ^= FONT_KEY[i % 16];
  return copy;
}
