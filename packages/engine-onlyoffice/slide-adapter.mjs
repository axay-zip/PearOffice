// ONLYOFFICE sdkjs/slide implementation of OfficeEngineAdapter for Stage (Keynote alternative).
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

export class OnlyOfficeSlideAdapter extends OfficeEngineAdapter {
  #api = null;
  #started = false;
  #activeSlide = 0;

  async start(elementId) {
    if (this.#started) return;
    window.AscCommon = { ...window.AscCommon, RELATIVE_SDKJS_PATH: ENGINE_ROOT };
    await loadScript("/engine-vendor/jquery.min.js");
    await loadScript("/engine-vendor/xregexp-all-min.js");
    await loadScript("/fonts.js");
    await loadScript(`${ENGINE_ROOT}slide/sdk-all-min.js`);

    const api = new window.Asc.asc_docs_api({ "id-view": elementId });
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
    on("asc_onChangeCurrentSlide", (index) => {
      if (Number.isInteger(index)) this.#activeSlide = index;
      emit("slide-change", this.#activeSlide);
    });
    on("asc_onDocumentModified", (detail) => this.setModified(Boolean(detail)));
    on("asc_onDocumentModifiedChanged", (detail) => this.setModified(Boolean(detail)));
    on("asc_onContextMenu", (data) => {
      emit("context-menu", {
        type: data?.get_Type?.() ?? 0,
        x: data?.get_X?.() ?? 0,
        y: data?.get_Y?.() ?? 0,
      });
    });

    await waitFor(() => api.isLoadFullApi && api._isLoadedModules(), "Starting the presentation editor");
    window.AscCommon.g_font_loader.fontFilesPath = "/fonts/";
    api.SpellCheckApi.checkDictionary = () => false;
    this.updateSelection({ kind: "slide" });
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
    info.put_Format("pptx");
    info.put_UserInfo(user);
    api.asc_setDocInfo(info);

    if (media.length) {
      AscCommon.g_oDocumentUrls.addUrls(
        Object.fromEntries(media.map((file) => [`media/${file}`, `/presentations/${id}/media/${encodeURIComponent(file)}`])),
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
    const writer = new window.AscCommonSlide.BinaryFileWriter(this.#api.PresentationControl.m_oLogicDocument);
    return writer.Write(true).slice();
  }

  markSaved() {
    this.#api?.SetUnchangedDocument?.();
    this.setModified(false);
  }

  getSlideCount() {
    try {
      const count = this.#api?.asc_GetSlidesCount?.() ?? this.#api?.PresentationControl?.m_oLogicDocument?.GetSlidesCount?.();
      return Number.isFinite(count) && count > 0 ? count : 1;
    } catch {
      return 1;
    }
  }

  get activeSlide() {
    return this.#activeSlide;
  }

  selectSlide(index) {
    this.#activeSlide = Math.max(0, index);
    try {
      this.#api?.asc_SelectSlide?.(this.#activeSlide);
    } catch {
      // Safe no-op if unavailable.
    }
    this.dispatchEvent(new CustomEvent("slide-change", { detail: this.#activeSlide }));
  }

  addSlide(layoutIndex = 1) {
    try {
      if (this.#api?.AddSlide) this.#api.AddSlide(layoutIndex);
      else this.#api?.asc_AddSlide?.();
    } catch {}
    this.dispatchEvent(new CustomEvent("slides-updated"));
  }

  duplicateSlide() {
    try {
      // ONLYOFFICE spells this method DublicateSlide (with a 'b').
      if (this.#api?.DublicateSlide) this.#api.DublicateSlide();
      else if (this.#api?.DuplicateSlide) this.#api.DuplicateSlide();
    } catch (err) {
      console.error("[Stage] duplicateSlide failed:", err);
    }
    this.dispatchEvent(new CustomEvent("slides-updated"));
  }
  selectAll() {
    try {
      this.#api?.SelectAllSlides?.();
    } catch (err) {
      console.error("[Stage] selectAll failed:", err);
    }
  }

  deleteSlide() {
    try {
      if (this.#api?.DeleteSlide) this.#api.DeleteSlide();
      else this.#api?.asc_DeleteSlide?.();
    } catch {}
    this.dispatchEvent(new CustomEvent("slides-updated"));
  }

  setSlideBackground(hex) {
    try {
      const api = this.#api;
      if (!api || !window.Asc?.CAscSlideProps) return;
      const clean = String(hex || "").replace("#", "");
      if (!/^[0-9a-f]{6}$/i.test(clean)) return;
      const props = new window.Asc.CAscSlideProps();
      const fill = new window.Asc.asc_CColor();
      fill.put_r(parseInt(clean.slice(0, 2), 16));
      fill.put_g(parseInt(clean.slice(2, 4), 16));
      fill.put_b(parseInt(clean.slice(4, 6), 16));
      props.put_background?.(fill);
      api.asc_SetSlideProps?.(props);
    } catch {}
  }

  setSlideTransition(name, durationSec = 1.0) {
    try {
      const api = this.#api;
      if (!api || !window.Asc?.CAscSlideProps) return;
      const props = new window.Asc.CAscSlideProps();
      props.put_transition?.({ type: name, duration: Math.round(Number(durationSec) * 1000) });
      api.asc_SetSlideProps?.(props);
    } catch {}
  }

  setShowSnapLines(show) { try { this.#api?.put_ShowSnapLines?.(Boolean(show)); } catch {} }
  setShowParaMarks(show) { try { this.#api?.put_ShowParaMarks?.(Boolean(show)); } catch {} }
  setShowSmartGuides(show) { try { this.#api?.asc_setShowSmartGuides?.(Boolean(show)); } catch {} }
  setShowGridlines(show) { try { this.#api?.asc_setShowGridlines?.(Boolean(show)); } catch {} }
  addSlideNumber() { try { this.#api?.asc_addSlideNumber?.(); } catch {} }
  copy() { try { this.#api?.Copy?.(); } catch {} }
  cut() { try { this.#api?.asc_SelectionCut?.() ?? this.#api?.Cut?.(); } catch {} }
  paste() { try { this.#api?.Paste?.(); } catch {} }
  onContextMenuShow() { try { this.#api?.asc_OnShowContextMenu?.(); } catch {} }
  onContextMenuHide() { try { this.#api?.asc_OnHideContextMenu?.(); } catch {} }
  insertTable(rows = 3, cols = 3) {
    try { this.#api?.put_Table?.(Number(cols) || 3, Number(rows) || 3); } catch {}
  }
  insertShape(preset = "rect") {
    try {
      if (this.#api?.AddShapeOnCurrentPage) this.#api.AddShapeOnCurrentPage(preset);
      else this.#api?.StartAddShape?.(preset, true);
    } catch {}
  }
  insertImage() { try { this.#api?.AddImage?.(); } catch {} }
  insertChart() {
    try {
      if (this.#api?.asc_addChartDrawingObject) this.#api.asc_addChartDrawingObject(0, undefined, false);
      else this.#api?.ChartApply?.();
    } catch (err) {
      console.error("[Stage] insertChart failed:", err);
    }
  }
  insertComment(text = "") {
    if (!text) return;
    try {
      if (this.#api?.asc_addComment && window.Asc?.asc_CCommentDataSlide) {
        const d = new window.Asc.asc_CCommentDataSlide();
        d.asc_putText?.(text);
        this.#api.asc_addComment(d);
      }
    } catch {}
  }
  clearFormatting() { try { this.#api?.ClearFormating?.(); } catch {} }
  setBold(v) { try { this.#api?.put_TextPrBold?.(Boolean(v)); } catch {} }
  setItalic(v) { try { this.#api?.put_TextPrItalic?.(Boolean(v)); } catch {} }
  setUnderline(v) { try { this.#api?.put_TextPrUnderline?.(Boolean(v)); } catch {} }
  zoomIn() { try { this.#api?.zoomIn?.(); } catch {} }
  zoomOut() { try { this.#api?.zoomOut?.(); } catch {} }
  zoomReset() { try { this.#api?.zoom100?.(); } catch {} }
  addTextBox() {
    try {
      if (this.#api?.AddTextArt) this.#api.AddTextArt(0);
      else this.#api?.asc_AddTextBox?.();
    } catch (err) {
      console.error("[Stage] addTextBox failed:", err);
    }
  }
  undo() { this.#api?.Undo?.(); }
  redo() { this.#api?.Redo?.(); }
  resize() { this.#api?.Resize?.(); }
  async dispose() {
    this.#api = null;
    this.#started = false;
  }
}
