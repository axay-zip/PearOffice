// PearOffice Write UI controller — connects ui-tokens, ui-kit, capability-map, templates,
// and OnlyOfficeWordAdapter (engine-adapter contract).
import { loadCommands, searchCommands } from "/packages/capability-map/index.mjs";
import { OnlyOfficeWordAdapter } from "/packages/engine-onlyoffice/adapter.mjs";
import { TEMPLATE_CATEGORIES, WRITE_TEMPLATES } from "/packages/templates/index.mjs";
import { mountUnifiedAppMenu, mountUndoRedoShortcuts } from "/packages/ui-kit/app-menu.mjs";
import { mountAppSwitcher } from "/packages/ui-kit/app-switcher.mjs";
import { showContextMenu } from "/packages/ui-kit/context-menu.mjs";
import { hydrateIcons } from "/packages/ui-kit/icons.mjs";
import { loadSettings, mountSettingsDialog, saveSettings } from "/packages/ui-kit/settings-dialog.mjs";
import { applyTheme, resolveTheme } from "/packages/ui-tokens/index.mjs";

const $ = (id) => document.getElementById(id);
const engine = new OnlyOfficeWordAdapter();
const documentId = new URLSearchParams(location.search).get("document");

let commands = [];
let activePanel = "format";
let activeNavTab = "pages";
let activeCategory = "All";
let currentTheme = loadSettings().theme;

function setTheme(theme) {
  currentTheme = applyTheme(theme);
  saveSettings({ theme: currentTheme });
  $("theme-select").value = currentTheme;
  $("chooser-theme-btn").textContent = `Theme: ${currentTheme[0].toUpperCase()}${currentTheme.slice(1)}`;
  window.pearofficeShell?.setTheme?.(currentTheme);
  if (documentId) engine.setSkin(resolveTheme(currentTheme));
}

const settingsDialog = mountSettingsDialog({
  app: "write",
  appName: "PearOffice Write",
  getTheme: () => currentTheme,
  setTheme,
  onSettingsChange: (settings, patch) => {
    if ("showRulers" in patch && documentId) {
      engine.setRulers(Boolean(settings.showRulers));
      $("toggle-rulers")?.setAttribute("aria-pressed", String(Boolean(settings.showRulers)));
      if ($("toggle-rulers")) $("toggle-rulers").textContent = settings.showRulers ? "Hide Rulers" : "Show Rulers";
    }
    if ("defaultZoom" in patch && documentId) {
      $("zoom-readout").textContent = `${engine.setZoom(Number(settings.defaultZoom) || 100)}%`;
    }
  },
  openAbout: () => $("about-dialog").showModal(),
});
window.matchMedia?.("(prefers-color-scheme: dark)")?.addEventListener?.("change", () => {
  if (currentTheme === "system" && documentId) engine.setSkin(resolveTheme("system"));
});

async function request(path, options) {
  const response = await fetch(path, options);
  if (response.ok) return response;
  const { error } = await response.json().catch(() => ({}));
  throw new Error(error || "Something went wrong");
}

async function withStatus(message, work) {
  $("status").textContent = message;
  try {
    await work();
    $("status").textContent = "";
  } catch (error) {
    console.error(error);
    $("status").textContent = error.message;
  }
}

function importFile(file) {
  return withStatus("Opening…", async () => {
    const response = await request(`/documents?name=${encodeURIComponent(file.name)}`, {
      method: "POST",
      body: file,
    });
    location.search = `?document=${(await response.json()).id}`;
  });
}

function saveCopy() {
  if (!documentId) return;
  return withStatus("Saving…", async () => {
    const response = await request(`/documents/${documentId}/save`, {
      method: "POST",
      body: engine.serialize(),
    });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(await response.blob());
    link.download = ($("title").textContent || "Document.docx").replace(/(\.docx)?$/i, " copy.docx");
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
    engine.markSaved();
  });
}

function enableEditorControls(enabled) {
  const ids = [
    "toggle-navigator", "zoom-out", "zoom-in", "add-page", "save",
    "insert-table-btn", "insert-chart-btn", "insert-text-btn", "insert-shape-btn", "insert-media-btn", "insert-comment-btn",
    "panel-format", "panel-document", "font-family", "font-size",
    "bold", "italic", "underline", "strike", "text-color",
    "line-spacing", "list-bullet", "list-number", "indent-less",
    "indent-more", "layout-page-break", "clear-formatting", "toggle-rulers",
  ];
  for (const id of ids) {
    const el = $(id);
    if (el) el.disabled = !enabled;
  }
  for (const btn of document.querySelectorAll("[data-align]")) btn.disabled = !enabled;
}

function closePopovers() {
  $("app-menu").hidden = true;
  $("menu-btn").setAttribute("aria-expanded", "false");
  $("style-popover").hidden = true;
  $("table-popover").hidden = true;
}

function renderNavigator() {
  const pageCount = engine.getPageCount();
  const statusBar = $("status-bar");
  if (statusBar) statusBar.textContent = `Page 1 of ${pageCount}`;
  const body = $("nav-body");
  body.innerHTML = "";
  if (activeNavTab === "pages") {
    const count = pageCount;
    for (let i = 1; i <= count; i += 1) {
      const thumb = document.createElement("div");
      thumb.className = `page-thumb${i === 1 ? " active" : ""}`;
      thumb.innerHTML = `
        <div class="page-thumb-paper">
          <div class="page-thumb-line heading"></div>
          <div class="page-thumb-line"></div>
          <div class="page-thumb-line"></div>
          <div class="page-thumb-line short"></div>
          <div class="page-thumb-line"></div>
          <div class="page-thumb-line short"></div>
        </div>
        <span class="page-thumb-num">${i}</span>
      `;
      body.append(thumb);
    }
    return;
  }
  if (activeNavTab === "toc") {
    const headings = engine.getOutline();
    if (!headings.length) {
      body.innerHTML = `<div class="nav-empty">Apply Title or Heading styles to build a table of contents.</div>`;
      return;
    }
    for (const h of headings) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `outline-item${/2/.test(h.level) ? " level-2" : /3/.test(h.level) ? " level-3" : ""}`;
      btn.textContent = h.text;
      btn.addEventListener("click", () => engine.goToParagraph(h.index));
      body.append(btn);
    }
    return;
  }
  body.innerHTML = `<div class="nav-empty">Comments in this document will appear here.</div>`;
}

function populateFontDropdown() {
  fetch("/fonts/list")
    .then((r) => (r.ok ? r.json() : []))
    .then((families) => {
      if (!Array.isArray(families) || !families.length) return;
      const select = $("font-family");
      const current = select.value;
      select.innerHTML = "";
      for (const family of families) select.add(new Option(family, family));
      if ([...select.options].some((o) => o.value === current)) select.value = current;
    })
    .catch(() => {});
}

function buildTableGridPicker() {
  const grid = $("table-grid-picker");
  const label = $("table-grid-label");
  grid.innerHTML = "";
  const cells = [];
  for (let r = 1; r <= 6; r += 1) {
    for (let c = 1; c <= 6; c += 1) {
      const cell = document.createElement("button");
      cell.type = "button";
      cell.className = "table-grid-cell";
      cell.setAttribute("aria-label", `Insert ${r} by ${c} table`);
      cell.addEventListener("mouseenter", () => {
        label.textContent = `${r} × ${c} Table`;
        for (const item of cells) {
          item.el.classList.toggle("active", item.r <= r && item.c <= c);
        }
      });
      cell.addEventListener("click", () => {
        closePopovers();
        engine.insertTable(r, c);
      });
      cells.push({ r, c, el: cell });
      grid.append(cell);
    }
  }
}

function renderSelection(sel) {
  $("bold").setAttribute("aria-pressed", String(sel.bold));
  $("italic").setAttribute("aria-pressed", String(sel.italic));
  $("underline").setAttribute("aria-pressed", String(sel.underline));
  $("strike").setAttribute("aria-pressed", String(sel.strike));
  $("undo").disabled = !sel.canUndo;
  $("redo").disabled = !sel.canRedo;
  $("style-preset-name").textContent = sel.paragraphStyle || "Body";
  $("override-banner").hidden = !sel.styleOverridden;
  if (sel.fontSizePt && document.activeElement !== $("font-size")) {
    $("font-size").value = String(sel.fontSizePt);
  }
  if (sel.fontFamily) {
    const select = $("font-family");
    if (![...select.options].some((o) => o.value === sel.fontFamily)) {
      const opt = new Option(sel.fontFamily, sel.fontFamily);
      select.add(opt);
    }
    select.value = sel.fontFamily;
  }
  for (const btn of document.querySelectorAll("[data-align]")) {
    btn.setAttribute("aria-pressed", String(btn.dataset.align === sel.align));
  }
  if (sel.selectedText) {
    $("a11y-mirror").textContent = sel.selectedText;
  }
}

function setInspectorPanel(panel) {
  const inspector = $("inspector");
  if (!inspector.hidden && activePanel === panel) {
    inspector.hidden = true;
    $("panel-format").setAttribute("aria-pressed", "false");
    $("panel-document").setAttribute("aria-pressed", "false");
    engine.resize();
    return;
  }
  activePanel = panel;
  inspector.hidden = false;
  $("inspector-format-panel").hidden = panel !== "format";
  $("inspector-document-panel").hidden = panel !== "document";
  $("panel-format").setAttribute("aria-pressed", String(panel === "format"));
  $("panel-document").setAttribute("aria-pressed", String(panel === "document"));
  engine.resize();
}

function openCommandPalette() {
  const dialog = $("palette-dialog");
  const input = $("palette-input");
  input.value = "";
  renderPaletteResults("");
  dialog.showModal();
  input.focus();
}

function renderPaletteResults(query) {
  const list = $("palette-results");
  const matches = searchCommands(commands, query, { app: "write" });
  list.innerHTML = "";
  if (!matches.length) {
    const empty = document.createElement("div");
    empty.style.cssText = "padding:16px;text-align:center;color:var(--text-secondary);font-size:12px;";
    empty.textContent = "No matching commands";
    list.append(empty);
    return;
  }
  for (const [i, cmd] of matches.entries()) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "palette-item";
    btn.role = "option";
    btn.setAttribute("aria-selected", String(i === 0));
    const labelEl = document.createElement("span");
    labelEl.textContent = cmd.label;
    const metaEl = document.createElement("span");
    metaEl.className = "palette-meta";
    metaEl.textContent = cmd.shortcut || "";
    btn.append(labelEl, metaEl);
    btn.addEventListener("click", () => {
      $("palette-dialog").close();
      runCommand(cmd.engineCommand);
    });
    list.append(btn);
  }
}

function runCommand(id) {
  switch (id) {
    case "file.open": return $("file").click();
    case "file.saveCopy": return saveCopy();
    case "file.about": return $("about-dialog").showModal();
    case "view.toggleNavigator": return $("toggle-navigator").click();
    case "view.toggleInspector": return setInspectorPanel("format");
    case "view.toggleDocumentInspector": return setInspectorPanel("document");
    case "view.commandSearch": return openCommandPalette();
    case "view.themeSystem": return setTheme("system");
    case "view.themeLight": return setTheme("light");
    case "view.themeDark": return setTheme("dark");
    case "view.zoomIn":
      $("zoom-readout").textContent = `${engine.zoomIn()}%`;
      return;
    case "view.zoomOut":
      $("zoom-readout").textContent = `${engine.zoomOut()}%`;
      return;
    case "view.toggleRulers":
      engine.setRulers(!engine.rulersVisible);
      $("toggle-rulers").setAttribute("aria-pressed", String(engine.rulersVisible));
      $("toggle-rulers").textContent = engine.rulersVisible ? "Hide Rulers" : "Show Rulers";
      return;
    default:
      return engine.applyCommand(id);
  }
}

function renderTemplateChooser() {
  const catNav = $("chooser-categories");
  catNav.innerHTML = "";
  for (const cat of TEMPLATE_CATEGORIES) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "cat-btn";
    btn.setAttribute("aria-selected", String(cat === activeCategory));
    btn.textContent = cat;
    btn.addEventListener("click", () => {
      activeCategory = cat;
      renderTemplateChooser();
    });
    catNav.append(btn);
  }

  const grid = $("template-grid");
  grid.innerHTML = "";
  const query = ($("chooser-search")?.value || "").trim().toLowerCase();
  const items = WRITE_TEMPLATES.filter((t) => {
    if (activeCategory !== "All" && t.category !== activeCategory) return false;
    if (!query) return true;
    return t.name.toLowerCase().includes(query) || t.description.toLowerCase().includes(query) || t.category.toLowerCase().includes(query);
  });

  for (const tpl of items) {
    const card = document.createElement("button");
    card.type = "button";
    card.className = "template-card";
    const band = tpl.layout === "newsletter" || tpl.layout === "report"
      ? `<div class="tpl-band" style="background:${tpl.accent}"></div>`
      : "";
    const content = tpl.layout === "blank"
      ? ""
      : `${band}<div class="tpl-bar title" style="background:${tpl.accent}"></div><div class="tpl-bar sub"></div><div class="tpl-bar"></div><div class="tpl-bar"></div><div class="tpl-bar short"></div><div class="tpl-bar"></div><div class="tpl-bar short"></div>`;
    card.innerHTML = `
      <div class="template-preview">${content}</div>
      <div class="template-name">${tpl.name}</div>
      <div class="template-desc">${tpl.description}</div>
    `;
    card.addEventListener("click", () => {
      withStatus(`Creating ${tpl.name}…`, async () => {
        const response = await request(`/documents/from-template?id=${encodeURIComponent(tpl.id)}`, { method: "POST" });
        const { id } = await response.json();
        location.search = `?document=${id}`;
      });
    });
    grid.append(card);
  }
}

async function openCurrentDocument() {
  return withStatus("Opening…", async () => {
    const info = await (await request(`/documents/${documentId}`)).json();
    const [content] = await Promise.all([
      request(`/documents/${documentId}/content`),
      engine.start("editor_sdk"),
    ]);
    await engine.open({ ...info, data: new Uint8Array(await content.arrayBuffer()) });
    const prefs = loadSettings();
    engine.setSkin(resolveTheme(currentTheme));
    if (prefs.defaultZoom && Number(prefs.defaultZoom) !== 100) {
      $("zoom-readout").textContent = `${engine.setZoom(Number(prefs.defaultZoom))}%`;
    }
    if (prefs.showRulers) {
      engine.setRulers(true);
      $("toggle-rulers")?.setAttribute("aria-pressed", "true");
      if ($("toggle-rulers")) $("toggle-rulers").textContent = "Hide Rulers";
    }
    $("title").textContent = info.name;
    $("doc-meta-name").textContent = info.name;
    document.title = `${info.name} – PearOffice Write`;
    window.pearofficeShell?.setWindowTitle?.(`${info.name} – PearOffice Write`);
    enableEditorControls(true);
    const wide = window.innerWidth >= 960;
    $("inspector").hidden = !wide;
    $("panel-format")?.setAttribute("aria-pressed", String(wide));
    populateFontDropdown();
    renderNavigator();
  });
}

// Keep text selection alive when clicking toolbar/inspector buttons.
for (const btn of document.querySelectorAll(".format-btn, .tool-btn")) {
  btn.addEventListener("mousedown", (event) => event.preventDefault());
}

// Wire controls
$("open").addEventListener("click", () => $("file").click());
$("start-open").addEventListener("click", () => $("file").click());
$("file").addEventListener("change", ({ target }) => target.files[0] && importFile(target.files[0]));
$("save").addEventListener("click", saveCopy);
$("chooser-about").addEventListener("click", () => $("about-dialog").showModal());
$("cmd-search-btn").addEventListener("click", openCommandPalette);
$("palette-input").addEventListener("input", ({ target }) => renderPaletteResults(target.value));
$("undo").addEventListener("click", () => runCommand("edit.undo"));
$("redo").addEventListener("click", () => runCommand("edit.redo"));
$("bold").addEventListener("click", () => runCommand("text.bold"));
$("italic").addEventListener("click", () => runCommand("text.italic"));
$("underline").addEventListener("click", () => runCommand("text.underline"));
$("strike").addEventListener("click", () => runCommand("text.strike"));
$("text-color").addEventListener("input", ({ target }) => engine.setTextColor(target.value));
$("capitalization")?.addEventListener("change", ({ target }) => {
  if (target.value === "upper") engine.setCaps(true);
  else if (target.value === "none") { engine.setCaps(false); engine.setSmallCaps(false); }
});
for (const btn of document.querySelectorAll("[data-orient]")) {
  btn.addEventListener("click", () => {
    for (const b of document.querySelectorAll("[data-orient]")) {
      b.setAttribute("aria-pressed", String(b === btn));
    }
    engine.setOrientation(btn.dataset.orient === "portrait");
  });
}
$("status")?.addEventListener("click", () => { $("status").textContent = ""; });
engine.addEventListener("engine-notice", ({ detail }) => {
  $("status").textContent = String(detail || "");
});
$("open-stats-refresh")?.addEventListener("click", renderNavigator);
document.querySelector('#inspector-format-panel select[aria-label="Document language"]')?.addEventListener("change", ({ target }) => {
  engine.setLanguage(target.value);
});
$("font-family").addEventListener("change", ({ target }) => engine.setFontFamily(target.value));
$("font-size").addEventListener("change", ({ target }) => engine.setFontSize(target.value));
$("line-spacing").addEventListener("change", ({ target }) => engine.setLineSpacing(target.value));
$("list-bullet").addEventListener("click", () => runCommand("paragraph.listBullet"));
$("list-number").addEventListener("click", () => runCommand("paragraph.listNumber"));
$("indent-less").addEventListener("click", () => runCommand("paragraph.indentLess"));
$("indent-more").addEventListener("click", () => runCommand("paragraph.indentMore"));
$("add-page").addEventListener("click", () => runCommand("insert.pageBreak"));
$("layout-page-break").addEventListener("click", () => runCommand("insert.pageBreak"));
$("clear-formatting").addEventListener("click", () => runCommand("text.clearFormatting"));
$("clear-override").addEventListener("click", () => runCommand("text.clearFormatting"));
$("zoom-in").addEventListener("click", () => runCommand("view.zoomIn"));
$("zoom-out").addEventListener("click", () => runCommand("view.zoomOut"));
$("toggle-rulers").addEventListener("click", () => runCommand("view.toggleRulers"));
$("panel-format").addEventListener("click", () => setInspectorPanel("format"));
$("panel-document").addEventListener("click", () => setInspectorPanel("document"));
$("theme-select").addEventListener("change", ({ target }) => setTheme(target.value));
$("chooser-theme-btn").addEventListener("click", () => {
  const order = ["system", "light", "dark"];
  setTheme(order[(order.indexOf(currentTheme) + 1) % order.length]);
});

for (const btn of document.querySelectorAll("[data-align]")) {
  btn.addEventListener("click", () => engine.setAlign(btn.dataset.align));
}

$("toggle-navigator").addEventListener("click", ({ currentTarget }) => {
  const show = $("navigator").hidden;
  $("navigator").hidden = !show;
  currentTarget.setAttribute("aria-pressed", String(show));
  if (show) renderNavigator();
  engine.resize();
});

for (const navTab of document.querySelectorAll("[data-nav-tab]")) {
  navTab.addEventListener("click", () => {
    activeNavTab = navTab.dataset.navTab;
    for (const t of document.querySelectorAll("[data-nav-tab]")) {
      t.setAttribute("aria-selected", String(t.dataset.navTab === activeNavTab));
    }
    renderNavigator();
  });
}

// Style preset popover
$("style-preset-btn").addEventListener("click", (event) => {
  event.stopPropagation();
  const pop = $("style-popover");
  const open = pop.hidden;
  closePopovers();
  if (open) {
    const rect = event.currentTarget.getBoundingClientRect();
    pop.style.top = `${rect.bottom + 4}px`;
    pop.style.left = `${rect.left}px`;
    pop.hidden = false;
  }
});
for (const opt of document.querySelectorAll("#style-popover [data-style]")) {
  opt.addEventListener("click", () => {
    closePopovers();
    engine.setParagraphStyle(opt.dataset.style);
    renderNavigator();
  });
}

// Table grid picker popover
$("insert-table-btn").addEventListener("click", (event) => {
  event.stopPropagation();
  const pop = $("table-popover");
  const open = pop.hidden;
  closePopovers();
  if (open) {
    const rect = event.currentTarget.getBoundingClientRect();
    pop.style.top = `${rect.bottom + 6}px`;
    pop.style.left = `${Math.max(12, rect.left - 56)}px`;
    pop.hidden = false;
  }
});

// Insert media / chart / text / shape / footnote actions
$("insert-chart-btn")?.addEventListener("click", () => engine.insertChart(0));
$("insert-text-btn")?.addEventListener("click", () => engine.insertTextBox());
$("insert-shape-btn")?.addEventListener("click", () => engine.insertShape("rect"));
$("insert-media-btn")?.addEventListener("click", () => engine.addImageDialog());
$("insert-comment-btn").addEventListener("click", () => {
  const text = window.prompt("Add a comment:");
  if (text?.trim()) engine.insertComment(text.trim());
});

// Floating Find bar (Ctrl+F)
function openFindBar() {
  $("find-bar").hidden = false;
  $("find-input").focus();
  $("find-input").select();
}
$("find-next")?.addEventListener("click", () => engine.findText($("find-input").value, true));
$("find-prev")?.addEventListener("click", () => engine.findText($("find-input").value, false));
$("find-close")?.addEventListener("click", () => { $("find-bar").hidden = true; });
$("find-input")?.addEventListener("keydown", (e) => {
  if (e.key === "Enter") engine.findText($("find-input").value, !e.shiftKey);
  if (e.key === "Escape") $("find-bar").hidden = true;
});

// Right-click context menu (Apple Pages-style)
function openWriteContextMenu(clientX, clientY) {
  const sel = engine.selection;
  engine.onContextMenuShow();
  showContextMenu({
    x: clientX,
    y: clientY,
    onHide: () => engine.onContextMenuHide(),
    items: [
      { label: "Cut", shortcut: "Ctrl+X", onClick: () => engine.cut() },
      { label: "Copy", shortcut: "Ctrl+C", onClick: () => engine.copy() },
      { label: "Paste", shortcut: "Ctrl+V", onClick: () => engine.paste() },
      { separator: true },
      { label: sel.bold ? "Remove Bold" : "Bold", shortcut: "Ctrl+B", onClick: () => engine.setBold(!sel.bold) },
      { label: sel.italic ? "Remove Italic" : "Italic", shortcut: "Ctrl+I", onClick: () => engine.setItalic(!sel.italic) },
      { label: sel.underline ? "Remove Underline" : "Underline", shortcut: "Ctrl+U", onClick: () => engine.setUnderline(!sel.underline) },
      { label: "Strikethrough", onClick: () => engine.setStrike(!sel.strike) },
      { separator: true },
      { label: "Align Left", shortcut: "Ctrl+L", onClick: () => engine.setAlign("left") },
      { label: "Align Centre", shortcut: "Ctrl+E", onClick: () => engine.setAlign("center") },
      { label: "Align Right", shortcut: "Ctrl+R", onClick: () => engine.setAlign("right") },
      { label: "Justify", shortcut: "Ctrl+J", onClick: () => engine.setAlign("justify") },
      { separator: true },
      { label: "Add Comment…", onClick: () => $("insert-comment-btn").click() },
      { label: "Insert Footnote…", onClick: () => {
        const text = window.prompt("Footnote text:");
        if (text?.trim()) engine.addFootnote(text.trim());
      } },
      { label: "Insert Horizontal Line", onClick: () => engine.addHorizontalRule() },
      { label: "Insert Page Break", shortcut: "Ctrl+Enter", onClick: () => engine.insertPageBreak() },
      { separator: true },
      { label: "Clear Formatting", onClick: () => engine.clearFormatting() },
    ],
  });
}

let lastRightClick = { x: 240, y: 200 };
$("editor_sdk").addEventListener("contextmenu", (event) => {
  event.preventDefault();
  lastRightClick = { x: event.clientX, y: event.clientY };
  openWriteContextMenu(event.clientX, event.clientY);
});
engine.addEventListener("context-menu", ({ detail }) => {
  const rect = $("editor_sdk").getBoundingClientRect();
  const x = detail?.x ? rect.left + detail.x : lastRightClick.x;
  const y = detail?.y ? rect.top + detail.y : lastRightClick.y;
  openWriteContextMenu(x, y);
});

for (const tab of document.querySelectorAll("[data-format-tab]")) {
  tab.addEventListener("click", () => {
    const target = tab.dataset.formatTab;
    for (const t of document.querySelectorAll("[data-format-tab]")) {
      t.setAttribute("aria-selected", String(t.dataset.formatTab === target));
    }
    for (const p of document.querySelectorAll("[data-format-pane]")) {
      p.hidden = p.dataset.formatPane !== target;
    }
  });
}

// Unified top App Menu (identical across Write, Stage, and Tables)
mountUnifiedAppMenu($("menu-btn"), {
  newDoc: () => { location.search = ""; },
  open: () => $("file").click(),
  save: saveCopy,
  undo: () => engine.undo(),
  redo: () => engine.redo(),
  cut: () => engine.cut(),
  copy: () => engine.copy(),
  paste: () => engine.paste(),
  selectAll: () => engine.selectAll(),
  addPage: () => engine.insertPageBreak(),
  addPageLabel: "Add Page Break",
  insertTable: () => engine.insertTable(3, 3),
  insertChart: () => engine.insertChart(0),
  insertText: () => engine.insertTextBox(),
  insertShape: () => engine.insertShape("rect"),
  insertMedia: () => engine.addImageDialog(),
  insertComment: () => $("insert-comment-btn").click(),
  bold: () => engine.setBold(!engine.selection.bold),
  italic: () => engine.setItalic(!engine.selection.italic),
  underline: () => engine.setUnderline(!engine.selection.underline),
  clearFormatting: () => engine.clearFormatting(),
  zoomIn: () => { $("zoom-readout").textContent = `${engine.zoomIn()}%`; },
  zoomOut: () => { $("zoom-readout").textContent = `${engine.zoomOut()}%`; },
  zoomReset: () => { $("zoom-readout").textContent = `${engine.zoomReset()}%`; },
  openSettings: () => settingsDialog.open(),
  about: () => $("about-dialog").showModal(),
});
document.addEventListener("click", closePopovers);

// Keyboard shortcuts (Windows standards + F6 pane cycling)
document.addEventListener("keydown", (event) => {
  if (event.ctrlKey && event.shiftKey && event.key.toLowerCase() === "p") {
    event.preventDefault();
    openCommandPalette();
  } else if (event.ctrlKey && event.key.toLowerCase() === "f" && documentId) {
    event.preventDefault();
    openFindBar();
  } else if (event.ctrlKey && event.key.toLowerCase() === "s" && documentId) {
    event.preventDefault();
    saveCopy();
  } else if (event.ctrlKey && event.key.toLowerCase() === "o") {
    event.preventDefault();
    $("file").click();
  } else if (event.key === "F6" && documentId) {
    event.preventDefault();
    const targets = [
      document.querySelector(".toolbar button:enabled"),
      !$("navigator").hidden ? document.querySelector("#navigator button") : null,
      $("editor_sdk"),
      !$("inspector").hidden ? document.querySelector("#inspector button:enabled, #inspector select:enabled") : null,
    ].filter(Boolean);
    const activeIdx = targets.findIndex((el) => el === document.activeElement || el.contains(document.activeElement));
    targets[(activeIdx + 1) % targets.length]?.focus?.();
  } else if (event.key === "Escape") {
    closePopovers();
  }
});

// Engine events
engine.onSelectionChange(renderSelection);
engine.addEventListener("stopped", () => {
  enableEditorControls(false);
  $("save").disabled = false;
  $("status").textContent = "Editing has stopped after an error. Save a copy, then open it again.";
});

addEventListener("resize", () => engine.resize());
addEventListener("beforeunload", (event) => { if (engine.isModified) event.preventDefault(); });

// Boot
hydrateIcons(document);
setTheme(currentTheme);
buildTableGridPicker();
mountAppSwitcher($("chooser-categories"), "write");
$("chooser-search")?.addEventListener("input", renderTemplateChooser);
mountUndoRedoShortcuts({
  isActive: () => Boolean(documentId),
  onUndo: () => engine.undo(),
  onRedo: () => engine.redo(),
});
renderTemplateChooser();
$("chooser").hidden = Boolean(documentId);
$("inspector").hidden = !documentId;
loadCommands().then((data) => { commands = data; }).catch(() => {});
if (documentId) openCurrentDocument();
