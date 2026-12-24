import assert from "node:assert/strict";
import { test } from "node:test";
import { loadCommands, searchCommands, validateCapabilityMap } from "../packages/capability-map/index.mjs";

test("capability map passes all Section 5 validation rules", async () => {
  const commands = await loadCommands();
  assert.ok(commands.length >= 25, "expected at least 25 mapped Write commands");
  const result = validateCapabilityMap(commands);
  assert.deepEqual(result.errors, []);
  assert.equal(result.ok, true);
});

test("capability validator catches missing fallback reason and excess other ratio", () => {
  const bad = [
    { engineCommand: "a", app: "write", tier: "fallback", targetSurface: "inspector.format.style" },
    { engineCommand: "b", app: "write", tier: "other", targetSurface: "menu.other" },
  ];
  const result = validateCapabilityMap(bad, { maxOtherRatio: 0.15 });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((e) => e.includes("fallback must explain reason")));
  assert.ok(result.errors.some((e) => e.includes("limit 15%")));
});

test("command search matches plain labels and Office aliases", async () => {
  const commands = await loadCommands();
  assert.equal(searchCommands(commands, "clear formatting")[0].engineCommand, "text.clearFormatting");
  assert.equal(searchCommands(commands, "mail merge")[0].engineCommand, "review.mailMergeInfo");
  assert.equal(searchCommands(commands, "dark")[0].engineCommand, "view.themeDark");
  assert.equal(searchCommands(commands, "page setup")[0].engineCommand, "view.toggleDocumentInspector");
});
