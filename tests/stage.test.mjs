import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { after, before, test } from "node:test";
import { strFromU8, unzipSync } from "fflate";
import { buildStagePptx } from "../packages/templates/pptx-builder.mjs";
import { STAGE_THEMES } from "../packages/templates/stage-themes.mjs";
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

test("all 14 Stage themes generate valid PPTX archives", () => {
  assert.equal(STAGE_THEMES.length, 14);
  for (const theme of STAGE_THEMES) {
    const { name, data } = buildStagePptx(theme.id);
    assert.ok(name.endsWith(".pptx"));
    const files = unzipSync(data);
    assert.ok(files["[Content_Types].xml"]);
    assert.ok(files["ppt/presentation.xml"]);
    assert.ok(files["ppt/theme/theme1.xml"]);
    assert.match(strFromU8(files["ppt/slides/slide1.xml"]), /Presentation Title/);
    assert.match(strFromU8(files["ppt/slides/slide2.xml"]), /Key Message/);
  }
});

test("Stage route serves Keynote-style app and converts PPTX via self-built x2t", { skip: skipConverter }, async () => {
  const page = await fetch(`${origin}/stage`);
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /data-app="stage"/);

  const created = await fetch(`${origin}/presentations/from-theme?id=slate`, {
    method: "POST",
    headers: { Origin: origin },
  });
  assert.equal(created.status, 201);
  const { id, name } = await created.json();
  assert.equal(name, "Slate Studio.pptx");
  assert.ok(id);

  const content = await fetch(`${origin}/presentations/${id}/content`);
  assert.equal(content.status, 200);
  const bytes = new Uint8Array(await content.arrayBuffer());
  assert.ok(bytes.length > 0);
});
