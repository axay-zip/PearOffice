import assert from "node:assert/strict";
import { test } from "node:test";
import { APP_ACCENTS, LAYOUT_TOKENS, PALETTE, THEMES } from "../packages/ui-tokens/index.mjs";

test("ui-tokens preserve white page surface in dark mode", () => {
  assert.equal(PALETTE.light.pageSurface, "#ffffff");
  assert.equal(PALETTE.dark.pageSurface, "#ffffff");
  assert.notEqual(PALETTE.light.workspace, PALETTE.dark.workspace);
});

test("ui-tokens define all three apps and calm layout dimensions", () => {
  assert.deepEqual([...THEMES], ["system", "light", "dark"]);
  assert.ok(APP_ACCENTS.write.light && APP_ACCENTS.stage.light && APP_ACCENTS.tables.light);
  assert.equal(LAYOUT_TOKENS.inspectorWidth, 280);
  assert.equal(LAYOUT_TOKENS.toolbarHeight, 52);
});
