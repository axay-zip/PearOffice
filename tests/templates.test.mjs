import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { after, before, test } from "node:test";
import { strFromU8, unzipSync } from "fflate";
import { buildTemplateDocx } from "../packages/templates/docx-builder.mjs";
import { WRITE_TEMPLATES } from "../packages/templates/index.mjs";
import { createApp } from "../src/server/app.mjs";
import { loadConfig } from "../src/server/config.mjs";

if (existsSync(".env")) process.loadEnvFile(".env");
const skipConverter = process.env.X2T_PATH ? false : "X2T_PATH is not set";

let app;
let origin;

before(async () => {
  if (skipConverter) return;
  app = await createApp({ ...loadConfig(), fontDirs: [] });
  origin = await app.listen(0);
});

after(() => app?.close());

test("all 12 Write templates generate valid DOCX archives", () => {
  assert.equal(WRITE_TEMPLATES.length, 12);
  for (const tpl of WRITE_TEMPLATES) {
    const { name, data } = buildTemplateDocx(tpl.id);
    assert.ok(name.endsWith(".docx"));
    assert.ok(data.length > 300);
    const files = unzipSync(data);
    assert.ok(files["[Content_Types].xml"]);
    assert.ok(files["word/styles.xml"]);
    const docXml = strFromU8(files["word/document.xml"]);
    assert.match(docXml, /<w:document/);
  }
});

test("server creates and converts a report template with self-built x2t", { skip: skipConverter }, async () => {
  const response = await fetch(`${origin}/documents/from-template?id=report`, {
    method: "POST",
    headers: { Origin: origin },
  });
  assert.equal(response.status, 201);
  const { id, name } = await response.json();
  assert.equal(name, "Project Report.docx");
  assert.ok(id);

  const fontsRes = await fetch(`${origin}/fonts/list`);
  assert.equal(fontsRes.status, 200);
  assert.ok(Array.isArray(await fontsRes.json()));
});
