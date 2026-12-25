import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { after, before, test } from "node:test";
import { strFromU8, unzipSync } from "fflate";
import { TABLES_TEMPLATES } from "../packages/templates/tables-templates.mjs";
import { buildTablesXlsx } from "../packages/templates/xlsx-builder.mjs";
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

test("all 12 Tables templates generate valid XLSX archives", () => {
  assert.equal(TABLES_TEMPLATES.length, 12);
  for (const tpl of TABLES_TEMPLATES) {
    const { name, data } = buildTablesXlsx(tpl.id);
    assert.ok(name.endsWith(".xlsx"));
    const files = unzipSync(data);
    assert.ok(files["[Content_Types].xml"]);
    assert.ok(files["xl/workbook.xml"]);
    assert.ok(files["xl/styles.xml"]);
    assert.match(strFromU8(files["xl/worksheets/sheet1.xml"]), /<worksheet/);
  }
});

test("Tables route serves Numbers-style app and converts XLSX via self-built x2t", { skip: skipConverter }, async () => {
  const page = await fetch(`${origin}/tables`);
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /data-app="tables"/);

  const created = await fetch(`${origin}/workbooks/from-template?id=personal-budget`, {
    method: "POST",
    headers: { Origin: origin },
  });
  assert.equal(created.status, 201);
  const { id, name } = await created.json();
  assert.equal(name, "Personal Budget.xlsx");
  assert.ok(id);

  const content = await fetch(`${origin}/workbooks/${id}/content`);
  assert.equal(content.status, 200);
  const bytes = new Uint8Array(await content.arrayBuffer());
  assert.ok(bytes.length > 0);
});
