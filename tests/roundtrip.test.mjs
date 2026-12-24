// Converts a sample DOCX to the engine format and back through the local host.
// Needs X2T_PATH; it is skipped when the converter is not configured.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { after, before, test } from "node:test";
import { strFromU8, unzipSync } from "fflate";
import { createSampleDocx } from "../scripts/sample-docx.mjs";
import { createApp } from "../src/server/app.mjs";
import { loadConfig } from "../src/server/config.mjs";

if (existsSync(".env")) process.loadEnvFile(".env");
const skip = process.env.X2T_PATH ? false : "X2T_PATH is not set";

let app;
let origin;
let saved;

before(async () => {
  if (skip) return;
  app = await createApp({ ...loadConfig(), fontDirs: [] });
  origin = await app.listen(0);
  const post = (path, body) => fetch(origin + path, { method: "POST", body, headers: { Origin: origin } });
  const opened = await post("/documents?name=sample.docx", createSampleDocx());
  assert.equal(opened.status, 201);
  const { id } = await opened.json();
  const content = await (await fetch(`${origin}/documents/${id}/content`)).arrayBuffer();
  const response = await post(`/documents/${id}/save`, content);
  assert.equal(response.status, 200);
  const files = unzipSync(new Uint8Array(await response.arrayBuffer()));
  saved = Object.fromEntries(Object.entries(files).map(([name, data]) => [name, strFromU8(data)]));
});

after(() => app?.close());

const expectations = {
  "heading style": ["word/document.xml", /<w:pStyle w:val="Heading1"\s*\/>[\s\S]*?Sample report/],
  "italic text": ["word/document.xml", /<w:i\/>[\s\S]*?italic/],
  "text colour": ["word/document.xml", /<w:color w:val="c00000"/i],
  "table cells": ["word/document.xml", /<w:tbl>[\s\S]*Paper[\s\S]*12[\s\S]*<\/w:tbl>/],
  "picture": ["word/document.xml", /<a:blip r:embed=/],
  "picture description": ["word/document.xml", /descr="Sample picture"/],
  "comment": ["word/comments.xml", /Sample comment/],
  "tracked insertion": ["word/document.xml", /<w:ins [^>]*w:author="Sample Reviewer"/],
  "tracked deletion": ["word/document.xml", /<w:del [^>]*w:author="Sample Reviewer"/],
  "footnote": ["word/footnotes.xml", /Sample footnote/],
};

for (const [feature, [part, pattern]] of Object.entries(expectations)) {
  test(`keeps the ${feature}`, { skip }, () => assert.match(saved[part] ?? "", pattern));
}

test("keeps the header", { skip }, () => {
  const headers = Object.keys(saved).filter((name) => /^word\/header\d+\.xml$/.test(name));
  assert.ok(headers.some((name) => saved[name].includes("Sample header")));
});
