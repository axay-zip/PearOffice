// Runs the ONLYOFFICE x2t converter in a separate process.
import { execFile } from "node:child_process";
import { access, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

const TIMEOUT_MS = 60_000;
const FORMAT_DOCX = 65;
const FORMAT_PPTX = 129;
const FORMAT_XLSX = 257;
const FORMAT_WORD_BINARY = 8193;
const FORMAT_CELL_BINARY = 8194;
const FORMAT_PPTX_BINARY = 8195;

const escapeXml = (value) =>
  String(value).replace(/[<>&"']/g, (character) => `&#${character.charCodeAt(0)};`);

async function convert(converterPath, workDir, from, to, format) {
  const tempDir = join(workDir, `temp-${format}`);
  await mkdir(tempDir, { recursive: true });
  const params = join(workDir, `params-${format}.xml`);
  await writeFile(
    params,
    `<?xml version="1.0" encoding="utf-8"?><TaskQueueDataConvert>` +
      `<m_sFileFrom>${escapeXml(from)}</m_sFileFrom><m_sFileTo>${escapeXml(to)}</m_sFileTo>` +
      `<m_nFormatTo>${format}</m_nFormatTo><m_sTempDir>${escapeXml(tempDir)}</m_sTempDir>` +
      `</TaskQueueDataConvert>`,
  );
  await new Promise((resolve, reject) => {
    execFile(converterPath, [params], { timeout: TIMEOUT_MS, windowsHide: true, cwd: workDir }, (error) => {
      if (!error) return resolve();
      reject(new Error(error.killed ? "Conversion timed out" : `Conversion failed (code ${error.code})`));
    });
  });
  // The converter can exit cleanly without writing anything, so check for the file.
  await access(to);
}

export const docxToEditor = (converterPath, workDir, from, to) =>
  convert(converterPath, workDir, from, to, FORMAT_WORD_BINARY);

export const editorToDocx = (converterPath, workDir, from, to) =>
  convert(converterPath, workDir, from, to, FORMAT_DOCX);

export const pptxToEditor = (converterPath, workDir, from, to) =>
  convert(converterPath, workDir, from, to, FORMAT_PPTX_BINARY);

export const editorToPptx = (converterPath, workDir, from, to) =>
  convert(converterPath, workDir, from, to, FORMAT_PPTX);

export const xlsxToEditor = (converterPath, workDir, from, to) =>
  convert(converterPath, workDir, from, to, FORMAT_CELL_BINARY);

export const editorToXlsx = (converterPath, workDir, from, to) =>
  convert(converterPath, workDir, from, to, FORMAT_XLSX);
