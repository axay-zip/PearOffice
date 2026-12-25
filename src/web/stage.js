// PearOffice Stage (Keynote alternative) UI controller.
import { OnlyOfficeSlideAdapter } from "/packages/engine-onlyoffice/slide-adapter.mjs";
import { STAGE_CATEGORIES, STAGE_THEMES } from "/packages/templates/stage-themes.mjs";
import { mountUnifiedAppMenu, mountUndoRedoShortcuts } from "/packages/ui-kit/app-menu.mjs";
import { mountAppSwitcher } from "/packages/ui-kit/app-switcher.mjs";
import { showContextMenu } from "/packages/ui-kit/context-menu.mjs";
import { hydrateIcons } from "/packages/ui-kit/icons.mjs";
import { loadSettings, mountSettingsDialog, saveSettings } from "/packages/ui-kit/settings-dialog.mjs";
import { applyTheme, resolveTheme } from "/packages/ui-tokens/index.mjs";

const $ = (id) => document.getElementById(id);
const engine = new OnlyOfficeSlideAdapter();
const deckId = new URLSearchParams(location.search).get("presentation");

let activeCategory = "All";
let activePanel = "format";
let currentTheme = loadSettings().theme;
let notesBySlide = new Map();
let timerInterval = null;
let timerSeconds = 0;

function setTheme(theme) {
  currentTheme = applyTheme(theme);
  saveSettings({ theme: currentTheme });
  $("theme-select").value = currentTheme;
  $("chooser-theme-btn").textContent = `Theme: ${currentTheme[0].toUpperCase()}${currentTheme.slice(1)}`;
  if (deckId) engine.setSkin(resolveTheme(currentTheme));
}

const settingsDialog = mountSettingsDialog({
  app: "stage",
  appName: "PearOffice Stage",
  getTheme: () => currentTheme,
  setTheme,
  onSettingsChange: (settings, patch) => {
    if ("defaultZoom" in patch && deckId && Number(settings.defaultZoom) === 100) {
      engine.zoomReset();
    }
  },
  openAbout: () => $("about-dialog").showModal(),
});
window.matchMedia?.("(prefers-color-scheme: dark)")?.addEventListener?.("change", () => {
  if (currentTheme === "system" && deckId) engine.setSkin(resolveTheme("system"));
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

function enableControls(enabled) {
  const ids = [
    "toggle-navigator", "toggle-light-table", "add-slide",
    "add-table", "add-chart", "add-text", "add-shape", "add-media",
    "play-btn", "save", "panel-format", "panel-animate", "panel-document",
  ];
  for (const id of ids) {
    const el = $(id);
    if (el) el.disabled = !enabled;
  }
}

function setPanel(panel) {
  const inspector = $("inspector");
  if (!inspector.hidden && activePanel === panel) {
    inspector.hidden = true;
    for (const p of ["format", "animate", "document"]) $(`panel-${p}`).setAttribute("aria-pressed", "false");
    engine.resize();
    return;
  }
  activePanel = panel;
  inspector.hidden = false;
  for (const p of ["format", "animate", "document"]) {
    $(`stage-panel-${p}`).hidden = p !== panel;
    $(`panel-${p}`).setAttribute("aria-pressed", String(p === panel));
  }
  engine.resize();
}

function renderSlides() {
  const count = engine.getSlideCount();
  const active = engine.activeSlide;
  $("slide-count-label").textContent = String(count);
  const statusBar = $("status-bar");
  if (statusBar) statusBar.textContent = `Slide ${Math.min(active + 1, count)} of ${count}`;

  const list = $("slide-list");
  list.innerHTML = "";
  const lightTable = $("light-table");
  lightTable.innerHTML = "";

  for (let i = 0; i < count; i += 1) {
    const thumb = document.createElement("div");
    thumb.className = `slide-thumb${i === active ? " active" : ""}`;
    thumb.innerHTML = `
      <span class="slide-thumb-index">${i + 1}</span>
      <div class="slide-thumb-card">
        <div class="slide-thumb-bar title"></div>
        <div class="slide-thumb-bar short"></div>
      </div>
    `;
    thumb.addEventListener("click", () => {
      engine.selectSlide(i);
      renderSlides();
    });
    list.append(thumb);

    const card = document.createElement("div");
    card.className = `light-table-item${i === active ? " active" : ""}`;
    card.innerHTML = `
      <div class="slide-thumb-card">
        <div class="slide-thumb-bar title"></div>
        <div class="slide-thumb-bar"></div>
        <div class="slide-thumb-bar short"></div>
      </div>
      <span style="font-size:12px;color:var(--text-secondary);">Slide ${i + 1}</span>
    `;
    card.addEventListener("click", () => {
      engine.selectSlide(i);
      $("light-table").hidden = true;
      $("toggle-light-table").setAttribute("aria-pressed", "false");
      renderSlides();
    });
    lightTable.append(card);
  }

  const notesEl = $("slide-notes");
  if (notesEl) notesEl.value = notesBySlide.get(active) || "";
}

function updatePresenterView() {
  const count = engine.getSlideCount();
  const current = engine.activeSlide + 1;
  $("presenter-slide-pos").textContent = `Slide ${current} of ${count}`;
  $("presenter-notes-text").value = notesBySlide.get(engine.activeSlide) || "";
}

function startPresenterView() {
  $("presenter-overlay").hidden = false;
  timerSeconds = 0;
  $("presenter-timer").textContent = "00:00";
  updatePresenterView();
  const mount = $("presenter-demo-mount");
  if (mount) mount.innerHTML = "";
  engine.startSlideshow("presenter-demo-mount", engine.activeSlide);
  clearInterval(timerInterval);
  timerInterval = setInterval(() => {
    timerSeconds += 1;
    const m = String(Math.floor(timerSeconds / 60)).padStart(2, "0");
    const s = String(timerSeconds % 60).padStart(2, "0");
    $("presenter-timer").textContent = `${m}:${s}`;
  }, 1000);
}

function endPresenterView() {
  engine.endSlideshow();
  const mount = $("presenter-demo-mount");
  if (mount) mount.innerHTML = "";
  $("presenter-overlay").hidden = true;
  clearInterval(timerInterval);
}

function renderThemeChooser() {
  const nav = $("chooser-categories");
  nav.innerHTML = "";
  for (const cat of STAGE_CATEGORIES) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "cat-btn";
    btn.setAttribute("aria-selected", String(cat === activeCategory));
    btn.textContent = cat;
    btn.addEventListener("click", () => {
      activeCategory = cat;
      renderThemeChooser();
    });
    nav.append(btn);
  }

  const grid = $("theme-grid");
  grid.innerHTML = "";
  const query = ($("chooser-search")?.value || "").trim().toLowerCase();
  const items = STAGE_THEMES.filter((t) => {
    if (activeCategory !== "All" && t.category !== activeCategory) return false;
    if (!query) return true;
    return t.name.toLowerCase().includes(query) || t.description.toLowerCase().includes(query) || t.category.toLowerCase().includes(query);
  });

  for (const theme of items) {
    const card = document.createElement("button");
    card.type = "button";
    card.className = "template-card";
    card.innerHTML = `
      <div class="stage-preview" style="background:${theme.bg};color:${theme.ink};">
        <div class="stage-preview-title">Title</div>
        <div class="stage-preview-sub" style="color:${theme.muted};">Subtitle text</div>
        <div class="stage-preview-accent" style="background:${theme.accent};"></div>
      </div>
      <div class="template-name">${theme.name}</div>
      <div class="template-desc">${theme.description}</div>
    `;
    card.addEventListener("click", () => {
      withStatus(`Creating ${theme.name}…`, async () => {
        const res = await request(`/presentations/from-theme?id=${encodeURIComponent(theme.id)}`, { method: "POST" });
        const { id } = await res.json();
        location.search = `?presentation=${id}`;
      });
    });
    grid.append(card);
  }
}

function importFile(file) {
  return withStatus("Opening…", async () => {
    const res = await request(`/presentations?name=${encodeURIComponent(file.name)}`, { method: "POST", body: file });
    location.search = `?presentation=${(await res.json()).id}`;
  });
}

function saveCopy() {
  if (!deckId) return;
  return withStatus("Saving…", async () => {
    const res = await request(`/presentations/${deckId}/save`, { method: "POST", body: engine.serialize() });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(await res.blob());
    link.download = ($("doc-meta-name").textContent || "Presentation.pptx").replace(/(\.pptx)?$/i, " copy.pptx");
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
    engine.markSaved();
  });
}

async function openCurrentPresentation() {
  return withStatus("Opening…", async () => {
    const info = await (await request(`/presentations/${deckId}`)).json();
    const [content] = await Promise.all([
      request(`/presentations/${deckId}/content`),
      engine.start("editor_sdk"),
    ]);
    await engine.open({ ...info, data: new Uint8Array(await content.arrayBuffer()) });
    engine.setSkin(resolveTheme(currentTheme));
    $("doc-meta-name").textContent = info.name;
    document.title = `${info.name} – PearOffice Stage`;
    enableControls(true);
    const wide = window.innerWidth >= 960;
    $("inspector").hidden = !wide;
    $("panel-format")?.setAttribute("aria-pressed", String(wide));
    // Let ONLYOFFICE's live rendered thumbnail strip serve as the single clean slide navigator.
    $("navigator").hidden = true;
    $("toggle-navigator").setAttribute("aria-pressed", "false");
    requestAnimationFrame(() => engine.resize());
    setTimeout(() => engine.resize(), 150);
    renderSlides();
  });
}

function openStageContextMenu(clientX, clientY) {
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
      { label: "New Slide", onClick: () => { engine.addSlide(); renderSlides(); } },
      { label: "Duplicate Slide", onClick: () => { engine.duplicateSlide(); renderSlides(); } },
      { label: "Delete Slide", danger: true, onClick: () => { engine.deleteSlide(); renderSlides(); } },
      { separator: true },
      { label: "Add Text Box", onClick: () => engine.addTextBox() },
      { label: "Add Slide Number", onClick: () => engine.addSlideNumber() },
      { label: "Toggle Smart Guides", onClick: () => engine.toggleSmartGuides() },
      { label: "Toggle Gridlines", onClick: () => engine.toggleGridlines() },
      { separator: true },
      { label: "Present Slideshow", onClick: startPresenterView },
    ],
  });
}
let stageLastRC = { x: 260, y: 200 };
$("editor_sdk").addEventListener("contextmenu", (e) => {
  e.preventDefault();
  stageLastRC = { x: e.clientX, y: e.clientY };
  openStageContextMenu(e.clientX, e.clientY);
});
engine.addEventListener("context-menu", ({ detail }) => {
  const rect = $("editor_sdk").getBoundingClientRect();
  openStageContextMenu(detail?.x ? rect.left + detail.x : stageLastRC.x, detail?.y ? rect.top + detail.y : stageLastRC.y);
});

// Wire controls
$("open").addEventListener("click", () => $("file").click());
$("start-open").addEventListener("click", () => $("file").click());
$("file").addEventListener("change", ({ target }) => target.files[0] && importFile(target.files[0]));
$("save").addEventListener("click", saveCopy);
$("chooser-about").addEventListener("click", () => $("about-dialog").showModal());
$("add-slide").addEventListener("click", () => { engine.addSlide(); renderSlides(); });
$("dup-slide").addEventListener("click", () => { engine.duplicateSlide(); renderSlides(); });
$("del-slide").addEventListener("click", () => { engine.deleteSlide(); renderSlides(); });
$("add-table")?.addEventListener("click", () => engine.insertTable(3, 3));
$("add-chart")?.addEventListener("click", () => engine.insertChart());
$("add-text").addEventListener("click", () => engine.addTextBox());
$("add-shape")?.addEventListener("click", () => engine.insertShape("rect"));
$("add-media")?.addEventListener("click", () => engine.insertImage());
$("undo").addEventListener("click", () => engine.undo());
$("redo").addEventListener("click", () => engine.redo());
$("play-btn").addEventListener("click", startPresenterView);
$("presenter-close").addEventListener("click", endPresenterView);
$("presenter-prev").addEventListener("click", () => {
  engine.selectSlide(Math.max(0, engine.activeSlide - 1));
  updatePresenterView();
  renderSlides();
});
$("presenter-next").addEventListener("click", () => {
  engine.selectSlide(Math.min(engine.getSlideCount() - 1, engine.activeSlide + 1));
  updatePresenterView();
  renderSlides();
});
$("slide-notes")?.addEventListener("input", ({ target }) => notesBySlide.set(engine.activeSlide, target.value));
$("presenter-notes-text")?.addEventListener("input", ({ target }) => {
  notesBySlide.set(engine.activeSlide, target.value);
  const sn = $("slide-notes");
  if (sn) sn.value = target.value;
});
$("status")?.addEventListener("click", () => { $("status").textContent = ""; });
engine.addEventListener("engine-notice", ({ detail }) => { $("status").textContent = String(detail || ""); });
document.addEventListener("keydown", (event) => {
  const tag = event.target?.tagName;
  const typing = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || event.target?.isContentEditable;
  if (!$("presenter-overlay").hidden) {
    if (event.key === "Escape") { event.preventDefault(); endPresenterView(); return; }
    // Allow Space and Arrow keys when typing inside Presenter Notes.
    if (typing) return;
    if (event.key === "ArrowRight" || event.key === " ") {
      event.preventDefault();
      engine.nextSlide();
      engine.selectSlide(Math.min(engine.getSlideCount() - 1, engine.activeSlide + 1));
      updatePresenterView();
      return;
    }
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      engine.prevSlide();
      engine.selectSlide(Math.max(0, engine.activeSlide - 1));
      updatePresenterView();
      return;
    }
  }
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
  const key = event.key.toLowerCase();
  if (key === "s" && deckId) { event.preventDefault(); saveCopy(); }
  else if (key === "o") { event.preventDefault(); $("file").click(); }
});
addEventListener("beforeunload", (event) => { if (engine.isModified) event.preventDefault(); });

$("toggle-navigator").addEventListener("click", ({ currentTarget }) => {
  const show = $("navigator").hidden;
  $("navigator").hidden = !show;
  currentTarget.setAttribute("aria-pressed", String(show));
  engine.resize();
});
$("toggle-light-table").addEventListener("click", ({ currentTarget }) => {
  const show = $("light-table").hidden;
  $("light-table").hidden = !show;
  currentTarget.setAttribute("aria-pressed", String(show));
  if (show) renderSlides();
});

for (const p of ["format", "animate", "document"]) {
  $(`panel-${p}`).addEventListener("click", () => setPanel(p));
}
for (const btn of document.querySelectorAll("[data-transition]")) {
  btn.addEventListener("click", () => {
    for (const b of document.querySelectorAll("[data-transition]")) {
      b.setAttribute("aria-pressed", String(b === btn));
    }
    engine.setSlideTransition(btn.dataset.transition, $("transition-duration").value);
  });
}
$("transition-duration").addEventListener("input", ({ target }) => {
  $("transition-duration-label").textContent = `${Number(target.value).toFixed(1)}s`;
});
for (const sw of document.querySelectorAll(".bg-swatch")) {
  sw.addEventListener("click", () => {
    const bg = sw.style.backgroundColor;
    const match = bg.match(/\d+/g);
    if (match && match.length >= 3) {
      const hex = `#${match.slice(0, 3).map((n) => Number(n).toString(16).padStart(2, "0")).join("")}`;
      engine.setSlideBackground(hex);
    }
  });
}
document.querySelector('#stage-panel-format input[type="color"]')?.addEventListener("input", ({ target }) => {
  engine.setSlideBackground(target.value);
});

$("theme-select").addEventListener("change", ({ target }) => setTheme(target.value));
$("chooser-theme-btn").addEventListener("click", () => {
  const order = ["system", "light", "dark"];
  setTheme(order[(order.indexOf(currentTheme) + 1) % order.length]);
});

engine.addEventListener("can-undo", ({ detail }) => { $("undo").disabled = !detail; });
engine.addEventListener("can-redo", ({ detail }) => { $("redo").disabled = !detail; });
engine.addEventListener("slide-change", renderSlides);
engine.addEventListener("slides-updated", () => requestAnimationFrame(renderSlides));
addEventListener("resize", () => engine.resize());

hydrateIcons(document);
setTheme(currentTheme);
mountAppSwitcher($("chooser-categories"), "stage");
$("chooser-search")?.addEventListener("input", renderThemeChooser);
mountUndoRedoShortcuts({
  isActive: () => Boolean(deckId),
  onUndo: () => engine.undo(),
  onRedo: () => engine.redo(),
});
renderThemeChooser();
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
  addPage: () => { engine.addSlide(); renderSlides(); },
  addPageLabel: "New Slide",
  insertTable: () => engine.insertTable(3, 3),
  insertChart: () => engine.insertChart(),
  insertText: () => engine.addTextBox(),
  insertShape: () => engine.insertShape("rect"),
  insertMedia: () => engine.insertImage(),
  insertComment: () => { const t = window.prompt("Add a comment:"); if (t?.trim()) engine.insertComment(t.trim()); },
  bold: () => engine.toggleBold(),
  italic: () => engine.toggleItalic(),
  underline: () => engine.toggleUnderline(),
  clearFormatting: () => engine.clearFormatting(),
  zoomIn: () => engine.zoomIn(),
  zoomOut: () => engine.zoomOut(),
  zoomReset: () => engine.zoomReset(),
  openSettings: () => settingsDialog.open(),
  about: () => $("about-dialog").showModal(),
});
$("chooser").hidden = Boolean(deckId);
$("navigator").hidden = !deckId;
$("inspector").hidden = !deckId;
if (deckId) openCurrentPresentation();
