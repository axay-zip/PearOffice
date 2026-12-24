// ONLYOFFICE sdkjs/cell implementation of OfficeEngineAdapter for Tables (Numbers alternative).
import { OfficeEngineAdapter } from "/packages/engine-adapter/index.mjs";

const ENGINE_ROOT = "/engine/";

function loadScript(src) {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) return resolve();
    const script = document.createElement("script");
    script.src = src;
    script.onload = resolve;
    script.onerror = () => reject(new Error(`Could not load ${src}`));
    document.head.append(script);
  });
}

async function waitFor(check, what, timeout = 30_000) {
  const deadline = performance.now() + timeout;
  while (!check()) {
    if (performance.now() > deadline) throw new Error(`${what} took too long`);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

export class OnlyOfficeCellAdapter extends OfficeEngineAdapter {
  #api = null;
  #started = false;

  async start(elementId) {
    if (this.#started) return;
    window.AscCommon = { ...window.AscCommon, RELATIVE_SDKJS_PATH: ENGINE_ROOT };
    await loadScript("/engine-vendor/jquery.min.js");
    await loadScript("/engine-vendor/xregexp-all-min.js");
    await loadScript("/fonts.js");
    await loadScript(`${ENGINE_ROOT}cell/sdk-all-min.js`);

    const api = new window.AscCommon.SpreadsheetEditorApi({ "id-view": elementId });
    this.#api = api;

    const emit = (name, detail) => this.dispatchEvent(new CustomEvent(name, { detail }));
    const on = (engineEvent, handler) => api.asc_registerCallback(engineEvent, handler);

    on("asc_onDocumentContentReady", () => emit("ready"));
    on("asc_onError", (detail) => emit("engine-error", detail));
    on("asc_onCoAuthoringDisconnect", () => emit("stopped"));
    on("asc_onCanUndo", (detail) => {
      this.updateSelection({ canUndo: Boolean(detail) });
      emit("can-undo", Boolean(detail));
    });
    on("asc_onCanRedo", (detail) => {
      this.updateSelection({ canRedo: Boolean(detail) });
      emit("can-redo", Boolean(detail));
    });
    on("asc_onDocumentModified", (detail) => this.setModified(Boolean(detail)));
    on("asc_onStatusBar", (info) => emit("stats", info));

    await waitFor(() => api.isLoadFullApi && api._isLoadedModules(), "Starting the spreadsheet editor");
    window.AscCommon.g_font_loader.fontFilesPath = "/fonts/";
    api.SpellCheckApi.checkDictionary = () => false;
    this.updateSelection({ kind: "cell" });
    this.#started = true;
  }

  async open({ id, name, media = [], data }) {
    const { Asc, AscCommon } = window;
    const api = this.#api;

    const user = new Asc.asc_CUserInfo();
    user.put_Id("local");
    user.put_FullName("Local user");
    const info = new Asc.asc_CDocInfo();
    info.put_Id(id);
    info.put_Title(name);
    info.put_Format("xlsx");
    info.put_UserInfo(user);
    api.asc_setDocInfo(info);

    if (media.length) {
      AscCommon.g_oDocumentUrls.addUrls(
        Object.fromEntries(media.map((file) => [`media/${file}`, `/workbooks/${id}/media/${encodeURIComponent(file)}`])),
      );
    }

    const file = new AscCommon.OpenFileResult();
    file.data = data;
    file.bSerFormat = AscCommon.checkStreamSignature(data, AscCommon.c_oSerFormat.Signature);

    const ready = new Promise((resolve, reject) => {
      this.addEventListener("ready", resolve, { once: true });
      this.addEventListener("engine-error", ({ detail }) => reject(new Error(`Editor error ${detail}`)), { once: true });
    });

    api.openDocument(file);
    api.asyncServerIdEndLoaded();
    await ready;
    api.asc_enableKeyEvents(true);
    this.setModified(false);
    return { compatibilityIssues: [] };
  }

  serialize() {
    const writer = new window.AscCommonExcel.BinaryFileWriter(this.#api.wb);
    return writer.Write(true).slice();
  }

  markSaved() {
    this.#api?.SetUnchangedDocument?.();
    this.setModified(false);
  }

  getSheets() {
    try {
      const sheets = this.#api?.wb?.aWorksheets || [];
      return sheets.map((ws, i) => ({ index: i, name: ws?.getName?.() || `Sheet ${i + 1}` }));
    } catch {
      return [{ index: 0, name: "Sheet 1" }];
    }
  }

  selectSheet(index) {
    try {
      this.#api?.asc_showWorksheet?.(index);
    } catch {}
  }

  addSheet() {
    try {
      this.#api?.asc_addWorksheet?.();
    } catch {}
  }

  setDisplayGridlines(value) { try { this.#api?.asc_setDisplayGridlines?.(Boolean(value)); } catch {} }
  setDisplayHeadings(value) { try { this.#api?.asc_setDisplayHeadings?.(Boolean(value)); } catch {} }
  setShowFormulas(value) { try { this.#api?.asc_setShowFormulas?.(Boolean(value)); } catch {} }
  setShowZeros(value) { try { this.#api?.asc_setShowZeros?.(Boolean(value)); } catch {} }
  sortSelection() { try { this.#api?.asc_sortCellsRangeExpand?.(); } catch {} }
  setZoom(scale) { try { this.#api?.asc_setZoom?.(Number(scale) || 100); } catch {} }
  setBold(v) { try { this.#api?.asc_setFontBold?.(Boolean(v)); } catch {} }
  setItalic(v) { try { this.#api?.asc_setFontItalic?.(Boolean(v)); } catch {} }
  setUnderline(v) { try { this.#api?.asc_setFontUnderline?.(Boolean(v)); } catch {} }
  setAlign(mode) {
    try {
      const map = { left: 0, center: 1, right: 2 };
      this.#api?.asc_setHorizontalAlignment?.(map[mode] ?? 0);
    } catch {}
  }
  undo() { this.#api?.Undo?.(); }
  redo() { this.#api?.Redo?.(); }
  resize() { this.#api?.Resize?.(); }
  async dispose() {
    this.#api = null;
    this.#started = false;
  }
}
