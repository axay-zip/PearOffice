// Engine-neutral adapter contract (Section 9.5).
// Frontend UI talks only to this interface, never directly to ONLYOFFICE or Electron/Tauri.

import { createDefaultSelection, mergeSelection, tabsForSelection } from "./selection.mjs";

export { createDefaultSelection, mergeSelection, tabsForSelection, SELECTION_KINDS } from "./selection.mjs";

export class OfficeEngineAdapter extends EventTarget {
  #selection = createDefaultSelection();
  #modified = false;
  #transactionDepth = 0;

  get selection() {
    return this.#selection;
  }

  get isModified() {
    return this.#modified;
  }

  get inTransaction() {
    return this.#transactionDepth > 0;
  }

  setModified(value) {
    const next = Boolean(value);
    if (this.#modified === next) return;
    this.#modified = next;
    this.dispatchEvent(new CustomEvent("document-change", { detail: { modified: next } }));
  }

  updateSelection(patch) {
    const { next, changed } = mergeSelection(this.#selection, patch);
    if (!changed) return;
    this.#selection = next;
    this.dispatchEvent(new CustomEvent("selection-change", { detail: next }));
  }

  onSelectionChange(listener) {
    const handler = (event) => listener(event.detail);
    this.addEventListener("selection-change", handler);
    return () => this.removeEventListener("selection-change", handler);
  }

  onDocumentChange(listener) {
    const handler = (event) => listener(event.detail);
    this.addEventListener("document-change", handler);
    return () => this.removeEventListener("document-change", handler);
  }

  async transaction(label, run) {
    this.#transactionDepth += 1;
    this.dispatchEvent(new CustomEvent("transaction-start", { detail: { label } }));
    try {
      return await run();
    } finally {
      this.#transactionDepth -= 1;
      this.dispatchEvent(new CustomEvent("transaction-end", { detail: { label } }));
    }
  }

  // Subclasses implement these methods:
  async open() { throw new Error("open() not implemented"); }
  async save() { throw new Error("save() not implemented"); }
  async export() { throw new Error("export() not implemented"); }
  async checkCompatibility() { return []; }
  listCapabilities() { return []; }
  getCommandState() { return { enabled: false, active: false, mixed: false, value: undefined }; }
  async applyCommand() { throw new Error("applyCommand() not implemented"); }
  undo() { throw new Error("undo() not implemented"); }
  redo() { throw new Error("redo() not implemented"); }
  getAccessibleText() { return ""; }
  async dispose() {}
}
