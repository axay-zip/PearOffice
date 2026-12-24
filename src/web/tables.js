// PearOffice Tables (Numbers alternative) UI controller.
import { OnlyOfficeCellAdapter } from "/packages/engine-onlyoffice/cell-adapter.mjs";
import { TABLES_CATEGORIES, TABLES_TEMPLATES } from "/packages/templates/tables-templates.mjs";
import { showContextMenu } from "/packages/ui-kit/context-menu.mjs";
import { hydrateIcons } from "/packages/ui-kit/icons.mjs";
import { applyTheme } from "/packages/ui-tokens/index.mjs";

const $ = (id) => document.getElementById(id);
const engine = new OnlyOfficeCellAdapter();
const workbookId = new URLSearchParams(location.search).get("workbook");

let activeCategory = "All";
let activePanel = "format";
let currentTheme = localStorage.getItem("pearoffice.theme") || "system";

function setTheme(theme) {
  currentTheme = applyTheme(theme);
  localStorage.setItem("pearoffice.theme", currentTheme);
  $("theme-select").value = currentTheme;
  $("chooser-theme-btn").textContent = `Theme: ${currentTheme[0].toUpperCase()}${currentTheme.slice(1)}`;
}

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

function enableControls(enabled) {
  for (const id of ["add-sheet", "save", "panel-format", "panel-organize"]) {
    $(id).disabled = !enabled;
  }
}

function setPanel(panel) {
  const inspector = $("inspector");
  if (!inspector.hidden && activePanel === panel) {
    inspector.hidden = true;
    $("panel-format").setAttribute("aria-pressed", "false");
    $("panel-organize").setAttribute("aria-pressed", "false");
    engine.resize();
    return;
  }
  activePanel = panel;
  inspector.hidden = false;
  $("tables-panel-format").hidden = panel !== "format";
  $("tables-panel-organize").hidden = panel !== "organize";
  $("panel-format").setAttribute("aria-pressed", String(panel === "format"));
  $("panel-organize").setAttribute("aria-pressed", String(panel === "organize"));
  engine.resize();
}

function renderSheets() {
  const bar = $("sheet-tabs-bar");
  bar.innerHTML = "";
  const sheets = engine.getSheets();
  for (const [i, sheet] of sheets.entries()) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "sheet-tab";
    btn.setAttribute("aria-selected", String(sheet.active ?? i === 0));
    btn.textContent = sheet.name;
    btn.addEventListener("click", () => {
      engine.selectSheet(sheet.index);
      for (const el of bar.querySelectorAll(".sheet-tab")) el.setAttribute("aria-selected", "false");
      btn.setAttribute("aria-selected", "true");
    });
    btn.addEventListener("dblclick", () => {
      const name = window.prompt("Rename sheet:", sheet.name);
      if (name?.trim()) {
        engine.renameSheet(name.trim());
        setTimeout(renderSheets, 120);
      }
    });
    bar.append(btn);
  }
}

function renderTemplateChooser() {
  const nav = $("chooser-categories");
  nav.innerHTML = "";
  for (const cat of TABLES_CATEGORIES) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "cat-btn";
    btn.setAttribute("aria-selected", String(cat === activeCategory));
    btn.textContent = cat;
    btn.addEventListener("click", () => {
      activeCategory = cat;
      renderTemplateChooser();
    });
    nav.append(btn);
  }

  const grid = $("template-grid");
  grid.innerHTML = "";
  const items = activeCategory === "All"
    ? TABLES_TEMPLATES
    : TABLES_TEMPLATES.filter((t) => t.category === activeCategory);

  for (const tpl of items) {
    const card = document.createElement("button");
    card.type = "button";
    card.className = "template-card";
    card.innerHTML = `
      <div class="sheet-preview">
        <div class="sheet-preview-head" style="background:${tpl.accent};"></div>
        <div class="sheet-preview-grid">
          <div class="sheet-preview-cell header"></div>
          <div class="sheet-preview-cell header"></div>
          <div class="sheet-preview-cell header"></div>
          <div class="sheet-preview-cell"></div>
          <div class="sheet-preview-cell"></div>
          <div class="sheet-preview-cell"></div>
          <div class="sheet-preview-cell"></div>
          <div class="sheet-preview-cell"></div>
          <div class="sheet-preview-cell"></div>
        </div>
      </div>
      <div class="template-name">${tpl.name}</div>
      <div class="template-desc">${tpl.description}</div>
    `;
    card.addEventListener("click", () => {
      withStatus(`Creating ${tpl.name}…`, async () => {
        const res = await request(`/workbooks/from-template?id=${encodeURIComponent(tpl.id)}`, { method: "POST" });
        const { id } = await res.json();
        location.search = `?workbook=${id}`;
      });
    });
    grid.append(card);
  }
}

function importFile(file) {
  return withStatus("Opening…", async () => {
    const res = await request(`/workbooks?name=${encodeURIComponent(file.name)}`, { method: "POST", body: file });
    location.search = `?workbook=${(await res.json()).id}`;
  });
}

function saveCopy() {
  if (!workbookId) return;
  return withStatus("Saving…", async () => {
    const res = await request(`/workbooks/${workbookId}/save`, { method: "POST", body: engine.serialize() });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(await res.blob());
    link.download = ($("doc-meta-name").textContent || "Workbook.xlsx").replace(/(\.xlsx)?$/i, " copy.xlsx");
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
    engine.markSaved();
  });
}

async function openCurrentWorkbook() {
  return withStatus("Opening…", async () => {
    const info = await (await request(`/workbooks/${workbookId}`)).json();
    const [content] = await Promise.all([
      request(`/workbooks/${workbookId}/content`),
      engine.start("editor_sdk"),
    ]);
    await engine.open({ ...info, data: new Uint8Array(await content.arrayBuffer()) });
    $("doc-meta-name").textContent = info.name;
    document.title = `${info.name} – PearOffice Tables`;
    enableControls(true);
    $("inspector").hidden = false;
    renderSheets();
    setTimeout(renderSheets, 400);
  });
}

// Wire controls
$("open").addEventListener("click", () => $("file").click());
$("start-open").addEventListener("click", () => $("file").click());
$("file").addEventListener("change", ({ target }) => target.files[0] && importFile(target.files[0]));
$("save").addEventListener("click", saveCopy);
$("chooser-about").addEventListener("click", () => $("about-dialog").showModal());
$("add-sheet").addEventListener("click", () => { engine.addSheet(); setTimeout(renderSheets, 120); });
$("undo").addEventListener("click", () => engine.undo());
$("redo").addEventListener("click", () => engine.redo());
$("t-bold").addEventListener("click", () => engine.setBold(true));
$("t-italic").addEventListener("click", () => engine.setItalic(true));
$("t-underline").addEventListener("click", () => engine.setUnderline(true));
for (const btn of document.querySelectorAll("[data-t-align]")) {
  btn.addEventListener("click", () => engine.setAlign(btn.dataset.tAlign));
}
$("sort-now-btn")?.addEventListener("click", () => engine.sortSelection());
$("filter-toggle-btn")?.addEventListener("click", () => engine.toggleAutoFilter());
$("toggle-formulas-chk")?.addEventListener("change", ({ target }) => engine.setShowFormulas(target.checked));
$("toggle-zeros-chk")?.addEventListener("change", ({ target }) => engine.setShowZeros(target.checked));

for (const orgTab of document.querySelectorAll("[data-org-tab]")) {
  orgTab.addEventListener("click", () => {
    const target = orgTab.dataset.orgTab;
    for (const t of document.querySelectorAll("[data-org-tab]")) {
      t.setAttribute("aria-selected", String(t.dataset.orgTab === target));
    }
    for (const p of document.querySelectorAll("[data-org-pane]")) {
      p.hidden = p.dataset.orgPane !== target;
    }
  });
}

// Live quick-stats strip listener
engine.addEventListener("stats", ({ detail }) => {
  if (!detail) return;
  const set = (id, v) => { $(id).textContent = v !== undefined && v !== null && v !== "" ? String(v) : "—"; };
  set("stat-sum", detail.sum ?? detail.Sum);
  set("stat-avg", detail.average ?? detail.avg ?? detail.Average);
  set("stat-min", detail.min ?? detail.Min);
  set("stat-max", detail.max ?? detail.Max);
  set("stat-count", detail.count ?? detail.Count);
});

// Right-click context menu (Apple Numbers-style)
function openTablesContextMenu(clientX, clientY) {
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
      { label: "Insert Cells…", onClick: () => engine.insertCells() },
      { label: "Delete Cells…", onClick: () => engine.deleteCells() },
      { separator: true },
      { label: "Sort Selected Range", onClick: () => engine.sortSelection() },
      { label: "Toggle AutoFilter", onClick: () => engine.toggleAutoFilter() },
      { separator: true },
      { label: "Add Sheet", onClick: () => { engine.addSheet(); setTimeout(renderSheets, 150); } },
      { label: "Rename Sheet…", onClick: () => {
        const name = window.prompt("Sheet name:");
        if (name?.trim()) { engine.renameSheet(name.trim()); setTimeout(renderSheets, 120); }
      } },
      { label: "Delete Sheet", danger: true, onClick: () => { engine.deleteActiveSheet(); setTimeout(renderSheets, 150); } },
    ],
  });
}
let tablesLastRC = { x: 260, y: 200 };
$("editor_sdk").addEventListener("contextmenu", (e) => {
  e.preventDefault();
  tablesLastRC = { x: e.clientX, y: e.clientY };
  openTablesContextMenu(e.clientX, e.clientY);
});
engine.addEventListener("context-menu", ({ detail }) => {
  const rect = $("editor_sdk").getBoundingClientRect();
  openTablesContextMenu(detail?.x ? rect.left + detail.x : tablesLastRC.x, detail?.y ? rect.top + detail.y : tablesLastRC.y);
});

const tableCheckboxes = document.querySelectorAll('[data-tbl-pane="table"] input[type="checkbox"]');
tableCheckboxes[4]?.addEventListener("change", ({ target }) => engine.setDisplayGridlines(target.checked));
tableCheckboxes[0]?.addEventListener("change", ({ target }) => engine.setDisplayHeadings(target.checked));
$("panel-format").addEventListener("click", () => setPanel("format"));
$("panel-organize").addEventListener("click", () => setPanel("organize"));

for (const tab of document.querySelectorAll("[data-tbl-tab]")) {
  tab.addEventListener("click", () => {
    const target = tab.dataset.tblTab;
    for (const t of document.querySelectorAll("[data-tbl-tab]")) {
      t.setAttribute("aria-selected", String(t.dataset.tblTab === target));
    }
    for (const p of document.querySelectorAll("[data-tbl-pane]")) {
      p.hidden = p.dataset.tblPane !== target;
    }
  });
}

$("theme-select").addEventListener("change", ({ target }) => setTheme(target.value));
$("chooser-theme-btn").addEventListener("click", () => {
  const order = ["system", "light", "dark"];
  setTheme(order[(order.indexOf(currentTheme) + 1) % order.length]);
});

engine.addEventListener("can-undo", ({ detail }) => { $("undo").disabled = !detail; });
engine.addEventListener("can-redo", ({ detail }) => { $("redo").disabled = !detail; });
addEventListener("resize", () => engine.resize());

hydrateIcons(document);
setTheme(currentTheme);
renderTemplateChooser();
$("chooser").hidden = Boolean(workbookId);
$("inspector").hidden = !workbookId;
if (workbookId) openCurrentWorkbook();
