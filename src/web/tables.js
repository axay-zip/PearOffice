// PearOffice Tables (Numbers alternative) UI controller.
import { OnlyOfficeCellAdapter } from "/packages/engine-onlyoffice/cell-adapter.mjs";
import { TABLES_CATEGORIES, TABLES_TEMPLATES } from "/packages/templates/tables-templates.mjs";
import { mountUnifiedAppMenu } from "/packages/ui-kit/app-menu.mjs";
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
  for (const id of [
    "add-sheet", "btn-table", "btn-chart", "btn-text", "btn-shape",
    "save", "panel-format", "panel-organize",
    "formula-ref", "formula-fx-btn", "formula-input", "formula-apply",
  ]) {
    const el = $(id);
    if (el) el.disabled = !enabled;
  }
}

function refreshColumnSelects() {
  const cols = engine.getSheetColumns();
  for (const id of ["sort-col-select", "filter-col-select"]) {
    const sel = $(id);
    if (!sel) continue;
    const prev = sel.value;
    sel.innerHTML = "";
    for (const col of cols) {
      const opt = document.createElement("option");
      opt.value = String(col.index);
      opt.textContent = `${col.letter} — ${col.label}`;
      sel.append(opt);
    }
    if (prev && [...sel.options].some((o) => o.value === prev)) sel.value = prev;
  }
}

// Curated Apple Numbers-style Function Library (merged with live sdkjs catalog when open).
const CURATED_FUNCTIONS = [
  { name: "SUM", cat: "Math", syntax: "SUM(range)", desc: "Adds all numbers in a range of cells." },
  { name: "AVERAGE", cat: "Statistical", syntax: "AVERAGE(range)", desc: "Returns the arithmetic mean." },
  { name: "MEDIAN", cat: "Statistical", syntax: "MEDIAN(range)", desc: "Returns the middle value." },
  { name: "MIN", cat: "Statistical", syntax: "MIN(range)", desc: "Returns the smallest number." },
  { name: "MAX", cat: "Statistical", syntax: "MAX(range)", desc: "Returns the largest number." },
  { name: "COUNT", cat: "Statistical", syntax: "COUNT(range)", desc: "Counts cells containing numbers." },
  { name: "COUNTA", cat: "Statistical", syntax: "COUNTA(range)", desc: "Counts non-empty cells." },
  { name: "COUNTIF", cat: "Statistical", syntax: "COUNTIF(range, criteria)", desc: "Counts cells matching a condition." },
  { name: "SUMIF", cat: "Math", syntax: "SUMIF(range, criteria, [sum_range])", desc: "Sums cells matching a condition." },
  { name: "SUMIFS", cat: "Math", syntax: "SUMIFS(sum_range, range1, crit1)", desc: "Sums cells matching multiple conditions." },
  { name: "PRODUCT", cat: "Math", syntax: "PRODUCT(range)", desc: "Multiplies all numbers together." },
  { name: "ROUND", cat: "Math", syntax: "ROUND(number, digits)", desc: "Rounds to a given number of digits." },
  { name: "ABS", cat: "Math", syntax: "ABS(number)", desc: "Returns the absolute value." },
  { name: "IF", cat: "Logical", syntax: "IF(test, if_true, if_false)", desc: "Returns one value if true, another if false." },
  { name: "IFS", cat: "Logical", syntax: "IFS(test1, val1, ...)", desc: "Evaluates multiple conditions in order." },
  { name: "AND", cat: "Logical", syntax: "AND(cond1, cond2, ...)", desc: "Returns TRUE if all arguments are true." },
  { name: "OR", cat: "Logical", syntax: "OR(cond1, cond2, ...)", desc: "Returns TRUE if any argument is true." },
  { name: "IFERROR", cat: "Logical", syntax: "IFERROR(value, fallback)", desc: "Returns fallback when a formula errors." },
  { name: "VLOOKUP", cat: "Lookup", syntax: "VLOOKUP(key, table, col, [exact])", desc: "Looks up a value in the first column." },
  { name: "XLOOKUP", cat: "Lookup", syntax: "XLOOKUP(key, lookup, return)", desc: "Modern flexible lookup in any direction." },
  { name: "INDEX", cat: "Lookup", syntax: "INDEX(array, row, [col])", desc: "Returns value at row and column." },
  { name: "MATCH", cat: "Lookup", syntax: "MATCH(key, range, [mode])", desc: "Finds position of an item in a range." },
  { name: "CONCAT", cat: "Text", syntax: "CONCAT(text1, text2, ...)", desc: "Joins text strings together." },
  { name: "LEFT", cat: "Text", syntax: "LEFT(text, [count])", desc: "Extracts leftmost characters." },
  { name: "RIGHT", cat: "Text", syntax: "RIGHT(text, [count])", desc: "Extracts rightmost characters." },
  { name: "LEN", cat: "Text", syntax: "LEN(text)", desc: "Returns the character length." },
  { name: "TRIM", cat: "Text", syntax: "TRIM(text)", desc: "Removes extra whitespace." },
  { name: "UPPER", cat: "Text", syntax: "UPPER(text)", desc: "Converts text to uppercase." },
  { name: "LOWER", cat: "Text", syntax: "LOWER(text)", desc: "Converts text to lowercase." },
  { name: "TODAY", cat: "Date & Time", syntax: "TODAY()", desc: "Returns today's date." },
  { name: "NOW", cat: "Date & Time", syntax: "NOW()", desc: "Returns the current date and time." },
  { name: "DATEDIF", cat: "Date & Time", syntax: "DATEDIF(start, end, unit)", desc: "Difference between two dates." },
  { name: "PMT", cat: "Financial", syntax: "PMT(rate, nper, pv)", desc: "Periodic loan payment amount." },
  { name: "PV", cat: "Financial", syntax: "PV(rate, nper, pmt)", desc: "Present value of an investment." },
  { name: "FV", cat: "Financial", syntax: "FV(rate, nper, pmt)", desc: "Future value of an investment." },
  { name: "NPV", cat: "Financial", syntax: "NPV(rate, val1, ...)", desc: "Net present value of cash flows." },
  { name: "IRR", cat: "Financial", syntax: "IRR(values)", desc: "Internal rate of return." },
];

const FN_CATEGORIES = ["All", "Math", "Statistical", "Logical", "Lookup", "Text", "Date & Time", "Financial"];
let activeFnCat = "All";

function renderFnBrowser() {
  const cats = $("fn-cats");
  cats.innerHTML = "";
  for (const cat of FN_CATEGORIES) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "fn-cat-btn";
    b.setAttribute("role", "tab");
    b.setAttribute("aria-selected", String(cat === activeFnCat));
    b.textContent = cat;
    b.addEventListener("click", () => {
      activeFnCat = cat;
      renderFnBrowser();
    });
    cats.append(b);
  }
  const q = ($("fn-search").value || "").trim().toLowerCase();
  const list = $("fn-list");
  list.innerHTML = "";
  const seen = new Set(CURATED_FUNCTIONS.map((f) => f.name));
  const extra = engine.getFormulasCatalog()
    .filter((item) => item?.name && !seen.has(String(item.name).toUpperCase()))
    .slice(0, 120)
    .map((item) => ({
      name: String(item.name).toUpperCase(),
      cat: "All",
      syntax: `${String(item.name).toUpperCase()}(...)`,
      desc: String(item.description || item.hint || "Spreadsheet formula"),
    }));
  const items = [...CURATED_FUNCTIONS, ...extra].filter((f) => {
    if (activeFnCat !== "All" && f.cat !== activeFnCat) return false;
    if (!q) return true;
    return f.name.toLowerCase().includes(q) || f.desc.toLowerCase().includes(q) || f.cat.toLowerCase().includes(q);
  });
  for (const fn of items) {
    const row = document.createElement("button");
    row.type = "button";
    row.className = "fn-row";
    row.innerHTML = `
      <div class="fn-row-top">
        <span class="fn-name">${fn.name}</span>
        <span class="fn-syntax">${fn.syntax}</span>
      </div>
      <span class="fn-desc">${fn.desc}</span>
    `;
    row.addEventListener("click", () => {
      $("fn-dialog").close();
      $("formula-input").value = `=${fn.name}(`;
      $("formula-input").focus();
      engine.insertFormula(fn.name);
    });
    list.append(row);
  }
}

function openFnBrowser() {
  renderFnBrowser();
  $("fn-dialog").showModal();
  $("fn-search").focus();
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
  if (panel === "organize") refreshColumnSelects();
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
      setTimeout(() => {
        refreshColumnSelects();
        const snap = engine.getSelectionSnapshot();
        if (document.activeElement !== $("formula-ref")) $("formula-ref").value = snap.ref;
        if (document.activeElement !== $("formula-input")) $("formula-input").value = snap.text;
      }, 40);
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
    refreshColumnSelects();
    const snap = engine.getSelectionSnapshot();
    $("formula-ref").value = snap.ref;
    $("formula-input").value = snap.text;
    setTimeout(() => { renderSheets(); refreshColumnSelects(); }, 250);
  });
}

// Wire controls
$("open").addEventListener("click", () => $("file").click());
$("start-open").addEventListener("click", () => $("file").click());
$("file").addEventListener("change", ({ target }) => target.files[0] && importFile(target.files[0]));
$("save").addEventListener("click", saveCopy);
$("chooser-about").addEventListener("click", () => $("about-dialog").showModal());
$("add-sheet").addEventListener("click", () => {
  engine.addSheet();
  renderSheets();
  refreshColumnSelects();
});
$("undo").addEventListener("click", () => engine.undo());
$("redo").addEventListener("click", () => engine.redo());
$("t-bold").addEventListener("click", () => engine.toggleBold());
$("t-italic").addEventListener("click", () => engine.toggleItalic());
$("t-underline").addEventListener("click", () => engine.toggleUnderline());
const applyCellFmt = () => engine.setDataFormat($("cell-data-format").value, $("cell-decimals")?.value ?? 2);
$("cell-data-format")?.addEventListener("change", applyCellFmt);
$("cell-decimals")?.addEventListener("change", applyCellFmt);
engine.addEventListener("sheets-changed", () => { renderSheets(); refreshColumnSelects(); });
engine.addEventListener("selection-info", ({ detail }) => {
  if (!detail) return;
  if (document.activeElement !== $("formula-ref")) $("formula-ref").value = detail.ref || "A1";
  if (document.activeElement !== $("formula-input")) $("formula-input").value = detail.text ?? "";
});

// Formula bar events
const commitFormula = () => {
  const val = $("formula-input").value;
  engine.setCellValue(val);
};
$("formula-apply").addEventListener("click", commitFormula);
$("formula-input").addEventListener("keydown", (e) => {
  if (e.key === "Enter") { e.preventDefault(); commitFormula(); }
  else if (e.key === "Escape") {
    const snap = engine.getSelectionSnapshot();
    $("formula-input").value = snap.text;
    $("formula-input").blur();
  }
});
$("formula-ref").addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    if (engine.selectRef($("formula-ref").value)) $("formula-ref").blur();
  }
});
$("formula-fx-btn").addEventListener("click", openFnBrowser);
$("open-fn-browser-btn")?.addEventListener("click", openFnBrowser);
$("fn-close").addEventListener("click", () => $("fn-dialog").close());
$("fn-search").addEventListener("input", renderFnBrowser);

for (const btn of document.querySelectorAll("[data-t-align]")) {
  btn.addEventListener("click", () => engine.setAlign(btn.dataset.tAlign));
}
// Sort & Quick Select controls
const runSort = (dir) => {
  const col = Number($("sort-col-select")?.value);
  const hasHeader = Boolean($("sort-header-chk")?.checked);
  engine.sortColumn(Number.isFinite(col) ? col : undefined, dir, hasHeader);
};
$("sort-asc-btn")?.addEventListener("click", () => runSort("asc"));
$("sort-desc-btn")?.addEventListener("click", () => runSort("desc"));
$("sort-now-btn")?.addEventListener("click", () => engine.sortSelection());
$("sel-table-btn")?.addEventListener("click", () => engine.selectTable());
$("sel-all-btn")?.addEventListener("click", () => engine.selectAll());
$("sel-row-btn")?.addEventListener("click", () => engine.selectRow());
$("sel-col-btn")?.addEventListener("click", () => engine.selectColumn());

// Filter controls
$("filter-toggle-btn")?.addEventListener("click", () => engine.toggleAutoFilter());
$("filter-reapply-btn")?.addEventListener("click", () => engine.reapplyFilter());
$("filter-clear-btn")?.addEventListener("click", () => engine.clearFilters());
$("filter-apply-btn")?.addEventListener("click", () => {
  engine.applyQuickFilter({
    colIndex: Number($("filter-col-select")?.value) || 0,
    operator: $("filter-op-select")?.value || "contains",
    value: $("filter-val-input")?.value || "",
    hasHeader: Boolean($("filter-header-chk")?.checked),
  });
});

// Data Operations controls
$("data-ins-row")?.addEventListener("click", () => engine.insertRows());
$("data-del-row")?.addEventListener("click", () => engine.deleteRows());
$("data-ins-col")?.addEventListener("click", () => engine.insertColumns());
$("data-del-col")?.addEventListener("click", () => engine.deleteColumns());
$("data-merge-center")?.addEventListener("click", () => engine.mergeCells("center"));
$("data-unmerge")?.addEventListener("click", () => engine.mergeCells("none"));
$("data-wrap")?.addEventListener("click", () => engine.setWrapText(true));
$("data-dedupe")?.addEventListener("click", () => engine.removeDuplicates());
$("freeze-row-btn")?.addEventListener("click", () => engine.freezePane("row"));
$("freeze-col-btn")?.addEventListener("click", () => engine.freezePane("col"));
$("unfreeze-btn")?.addEventListener("click", () => engine.freezePane("none"));
$("data-recalc")?.addEventListener("click", () => engine.recalculate());
$("data-clear-contents")?.addEventListener("click", () => engine.clearContents());
$("data-clear-fmt")?.addEventListener("click", () => engine.clearFormatting());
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
      { label: "Select Table", onClick: () => engine.selectTable() },
      { label: "Select Row", onClick: () => engine.selectRow() },
      { label: "Select Column", onClick: () => engine.selectColumn() },
      { label: "Select All", shortcut: "Ctrl+A", onClick: () => engine.selectAll() },
      { separator: true },
      { label: "Insert Row", onClick: () => engine.insertRows() },
      { label: "Delete Row", onClick: () => engine.deleteRows() },
      { label: "Insert Column", onClick: () => engine.insertColumns() },
      { label: "Delete Column", onClick: () => engine.deleteColumns() },
      { separator: true },
      { label: "Sort A → Z", onClick: () => engine.sortColumn(undefined, "asc", true) },
      { label: "Sort Z → A", onClick: () => engine.sortColumn(undefined, "desc", true) },
      { label: "Toggle AutoFilter", onClick: () => engine.toggleAutoFilter() },
      { label: "Clear Filters", onClick: () => engine.clearFilters() },
      { label: "Insert Function (fx)…", onClick: openFnBrowser },
      { separator: true },
      { label: "Add Sheet", onClick: () => { engine.addSheet(); renderSheets(); refreshColumnSelects(); } },
      { label: "Rename Sheet…", onClick: () => {
        const name = window.prompt("Sheet name:");
        if (name?.trim()) { engine.renameSheet(name.trim()); renderSheets(); }
      } },
      { label: "Delete Sheet", danger: true, onClick: () => { engine.deleteActiveSheet(); setTimeout(() => { renderSheets(); refreshColumnSelects(); }, 40); } },
    ],
  });
}
let tablesLastRC = { x: 260, y: 200 };
const syncFormulaBar = () => {
  setTimeout(() => {
    const snap = engine.getSelectionSnapshot();
    if (document.activeElement !== $("formula-ref")) $("formula-ref").value = snap.ref;
    if (document.activeElement !== $("formula-input")) $("formula-input").value = snap.text;
  }, 15);
};
$("editor_sdk").addEventListener("mouseup", syncFormulaBar);
$("editor_sdk").addEventListener("keyup", syncFormulaBar);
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
engine.addEventListener("engine-notice", ({ detail }) => {
  $("status").textContent = String(detail || "");
  setTimeout(() => { if ($("status").textContent === String(detail || "")) $("status").textContent = ""; }, 3500);
});
addEventListener("resize", () => engine.resize());

$("btn-table")?.addEventListener("click", () => engine.insertTable());
$("btn-chart")?.addEventListener("click", () => engine.insertChart());
$("btn-text")?.addEventListener("click", () => engine.insertTextBox());
$("btn-shape")?.addEventListener("click", () => engine.insertShape("rect"));
hydrateIcons(document);
setTheme(currentTheme);
renderTemplateChooser();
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
  selectTable: () => engine.selectTable(),
  selectRow: () => engine.selectRow(),
  selectColumn: () => engine.selectColumn(),
  addPage: () => { engine.addSheet(); renderSheets(); refreshColumnSelects(); },
  addPageLabel: "New Sheet",
  insertTable: () => engine.insertTable(),
  insertChart: () => engine.insertChart(),
  insertText: () => engine.insertTextBox(),
  insertShape: () => engine.insertShape("rect"),
  insertMedia: () => engine.insertImage(),
  insertComment: () => engine.insertComment(),
  bold: () => engine.toggleBold(),
  italic: () => engine.toggleItalic(),
  underline: () => engine.toggleUnderline(),
  clearFormatting: () => engine.clearFormatting(),
  zoomIn: () => engine.zoomIn(),
  zoomOut: () => engine.zoomOut(),
  zoomReset: () => engine.zoomReset(),
  setTheme,
  about: () => $("about-dialog").showModal(),
});
$("chooser").hidden = Boolean(workbookId);
$("inspector").hidden = !workbookId;
if (workbookId) openCurrentWorkbook();
