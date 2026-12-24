import assert from "node:assert/strict";
import { test } from "node:test";
import {
  OfficeEngineAdapter,
  createDefaultSelection,
  mergeSelection,
  tabsForSelection,
} from "../packages/engine-adapter/index.mjs";

test("tabsForSelection matches Section 4.2 inspector specification", () => {
  assert.deepEqual(tabsForSelection("text"), ["style", "layout", "more"]);
  assert.deepEqual(tabsForSelection("shape"), ["style", "text", "arrange"]);
  assert.deepEqual(tabsForSelection("image"), ["style", "image", "arrange"]);
  assert.deepEqual(tabsForSelection("table"), ["table", "cell", "text", "arrange"]);
  assert.deepEqual(tabsForSelection("cell"), ["table", "cell", "text", "arrange"]);
  assert.deepEqual(tabsForSelection("chart"), ["chart", "axis", "series", "arrange"]);
  assert.deepEqual(tabsForSelection("multi-mixed"), ["style", "arrange"]);
  assert.deepEqual(tabsForSelection("slide"), ["slide"]);
  assert.deepEqual(tabsForSelection("none"), ["sheet"]);
});

test("mergeSelection detects real changes and preserves untouched fields", () => {
  const initial = createDefaultSelection();
  const same = mergeSelection(initial, { bold: false });
  assert.equal(same.changed, false);

  const updated = mergeSelection(initial, { bold: true, fontSizePt: 14 });
  assert.equal(updated.changed, true);
  assert.equal(updated.next.bold, true);
  assert.equal(updated.next.fontSizePt, 14);
  assert.equal(updated.next.paragraphStyle, "Body");
});

test("OfficeEngineAdapter emits selection-change, document-change, and transaction events", async () => {
  const adapter = new OfficeEngineAdapter();
  const seen = [];
  const off = adapter.onSelectionChange((s) => seen.push(s.bold));
  adapter.updateSelection({ bold: true });
  adapter.updateSelection({ bold: true }); // duplicate should not re-emit
  off();
  adapter.updateSelection({ bold: false });
  assert.deepEqual(seen, [true]);

  let txStart = 0;
  let txEnd = 0;
  adapter.addEventListener("transaction-start", () => { txStart += 1; });
  adapter.addEventListener("transaction-end", () => { txEnd += 1; });
  const value = await adapter.transaction("format", async () => {
    assert.equal(adapter.inTransaction, true);
    return 42;
  });
  assert.equal(value, 42);
  assert.equal(adapter.inTransaction, false);
  assert.equal(txStart, 1);
  assert.equal(txEnd, 1);
});
