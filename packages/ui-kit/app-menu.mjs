// Unified Apple-style top menu bar popover shared identically across Write, Stage, and Tables.
import { showContextMenu } from "./context-menu.mjs";

/**
 * Attaches the unified PearOffice top menu (File, Edit, Insert, Format, View, Help)
 * to a menu button element, routing every item to the active app's action map.
 */
export function mountUnifiedAppMenu(buttonEl, actions) {
  if (!buttonEl) return;
  buttonEl.addEventListener("mousedown", (e) => e.preventDefault());
  buttonEl.addEventListener("click", (event) => {
    event.stopPropagation();
    const rect = buttonEl.getBoundingClientRect();
    buttonEl.setAttribute("aria-expanded", "true");
    showContextMenu({
      x: rect.left,
      y: rect.bottom + 4,
      onHide: () => buttonEl.setAttribute("aria-expanded", "false"),
      items: [
        { label: "New from Template…", onClick: actions.newDoc },
        { label: "Open…", shortcut: "Ctrl+O", onClick: actions.open },
        { label: "Save a Copy", shortcut: "Ctrl+S", onClick: actions.save },
        { label: "Print…", shortcut: "Ctrl+P", onClick: () => window.print() },
        { separator: true },
        { label: "Undo", shortcut: "Ctrl+Z", onClick: actions.undo },
        { label: "Redo", shortcut: "Ctrl+Y", onClick: actions.redo },
        { label: "Cut", shortcut: "Ctrl+X", onClick: actions.cut },
        { label: "Copy", shortcut: "Ctrl+C", onClick: actions.copy },
        { label: "Paste", shortcut: "Ctrl+V", onClick: actions.paste },
        ...(actions.selectAll ? [
          { label: "Select All", shortcut: "Ctrl+A", onClick: actions.selectAll },
        ] : []),
        ...(actions.selectTable ? [
          { label: "Select Table", onClick: actions.selectTable },
        ] : []),
        ...(actions.selectRow ? [
          { label: "Select Row", onClick: actions.selectRow },
        ] : []),
        ...(actions.selectColumn ? [
          { label: "Select Column", onClick: actions.selectColumn },
        ] : []),
        { separator: true },
        ...(actions.addPage ? [
          { label: actions.addPageLabel || "Add Page", onClick: actions.addPage },
        ] : []),
        { label: "Insert Table", onClick: actions.insertTable },
        { label: "Insert Chart", onClick: actions.insertChart },
        { label: "Insert Text Box", onClick: actions.insertText },
        { label: "Insert Shape", onClick: actions.insertShape },
        { label: "Insert Image / Media…", onClick: actions.insertMedia },
        { label: "Insert Comment…", onClick: actions.insertComment },
        { separator: true },
        { label: "Bold", shortcut: "Ctrl+B", onClick: actions.bold },
        { label: "Italic", shortcut: "Ctrl+I", onClick: actions.italic },
        { label: "Underline", shortcut: "Ctrl+U", onClick: actions.underline },
        { label: "Clear Formatting", onClick: actions.clearFormatting },
        { separator: true },
        { label: "Zoom In", shortcut: "Ctrl++", onClick: actions.zoomIn },
        { label: "Zoom Out", shortcut: "Ctrl+-", onClick: actions.zoomOut },
        { label: "Actual Size (100%)", onClick: actions.zoomReset },
        { separator: true },
        { label: "Theme: Match System", onClick: () => actions.setTheme?.("system") },
        { label: "Theme: Light", onClick: () => actions.setTheme?.("light") },
        { label: "Theme: Dark", onClick: () => actions.setTheme?.("dark") },
        { separator: true },
        { label: "About and Licences", onClick: actions.about },
      ],
    });
  });
}

/**
 * Registers capture-phase Ctrl+Z (Undo) and Ctrl+Y / Ctrl+Shift+Z (Redo)
 * shortcuts so Undo/Redo always works even when focus leaves the engine canvas.
 */
export function mountUndoRedoShortcuts({ isActive, isEditingText, onUndo, onRedo }) {
  window.addEventListener("keydown", (event) => {
    if (!isActive?.()) return;
    if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
    // Allow Ctrl+Z / Ctrl+Y even when sdkjs focuses its hidden textarea/contentEditable inside #editor_sdk.
    const inEditor = Boolean(document.getElementById("editor_sdk")?.contains(event.target));
    const tag = event.target?.tagName;
    if (!inEditor && (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || event.target?.isContentEditable)) return;
    if (isEditingText?.()) return;

    const key = event.key.toLowerCase();
    const code = event.code;
    if ((key === "z" || code === "KeyZ") && !event.shiftKey) {
      event.preventDefault();
      event.stopPropagation();
      onUndo?.();
    } else if (key === "y" || code === "KeyY" || ((key === "z" || code === "KeyZ") && event.shiftKey)) {
      event.preventDefault();
      event.stopPropagation();
      onRedo?.();
    }
  }, true);
}
