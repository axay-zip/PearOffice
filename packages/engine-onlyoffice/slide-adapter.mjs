// ONLYOFFICE sdkjs/slide implementation of OfficeEngineAdapter for PearOffice Stage.
import { OfficeEngineAdapter } from "/packages/engine-adapter/index.mjs";
import { reportEngineError, tryEngine, verifyEngineMethods } from "./errors.mjs";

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
  #smartGuides = true;
  #gridlines = false;
  #bold = false;
  #italic = false;
  #underline = false;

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
    on("asc_onBold", (v) => { this.#bold = Boolean(v); this.updateSelection({ bold: this.#bold }); });
    on("asc_onItalic", (v) => { this.#italic = Boolean(v); this.updateSelection({ italic: this.#italic }); });
    on("asc_onUnderline", (v) => { this.#underline = Boolean(v); this.updateSelection({ underline: this.#underline }); });
    on("asc_onChangeCurrentSlide", (index) => {
      if (Number.isInteger(index)) this.#activeSlide = index;
      emit("slide-change", this.#activeSlide);
    });
    // slide/api.js triggers asc_onDocumentModifiedChanged with no payload, so query isDocumentModified().
    on("asc_onDocumentModifiedChanged", () => {
      const mod = typeof api.isDocumentModified === "function" ? Boolean(api.isDocumentModified()) : true;
      this.setModified(mod);
    });
    on("asc_onDocumentModified", (detail) => {
      const mod = detail === undefined && typeof api.isDocumentModified === "function"
        ? Boolean(api.isDocumentModified())
        : Boolean(detail);
      this.setModified(mod);
    });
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
    verifyEngineMethods(api, "Stage", [
      "openDocument", "Undo", "Redo", "Copy", "Paste",
      "getCountPages", "goToPage", "AddSlide", "DublicateSlide", "DeleteSlide",
      "SetSlideProps", "StartDemonstration", "DemonstrationNextSlide",
      "DemonstrationPrevSlide", "EndDemonstration",
      "AddShapeOnCurrentPage", "AddTextArt", "asc_addChartDrawingObject", "AddImage",
      "isDocumentModified", "SetUnchangedDocument",
    ]);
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
    // Matches slide/api.js asc_nativeGetFile: raw binary bytes (NOT base64 WriteDocument3).
    const doc = this.#api?.WordControl?.m_oLogicDocument;
    if (!doc) throw new Error("Presentation is not loaded.");
    doc.CalculateComments?.();
    return new window.AscCommon.CBinaryFileWriter().WriteDocument(doc);
  }

  markSaved() {
    this.#api?.SetUnchangedDocument?.();
    this.setModified(false);
  }

  getSlideCount() {
    return tryEngine(this, "Stage.getSlideCount", () => {
      const count = this.#api?.getCountPages?.() ?? this.#api?.WordControl?.m_oLogicDocument?.GetSlidesCount?.();
      return Number.isFinite(count) && count > 0 ? count : 1;
    }, 1);
  }

  get activeSlide() {
    return this.#activeSlide;
  }

  selectSlide(index) {
    const count = this.getSlideCount();
    this.#activeSlide = Math.max(0, Math.min(count - 1, Number(index) || 0));
    tryEngine(this, "Stage.selectSlide", () => {
      this.#api?.goToPage?.(this.#activeSlide);
    });
    this.dispatchEvent(new CustomEvent("slide-change", { detail: this.#activeSlide }));
  }

  addSlide(layoutIndex = 1) {
    tryEngine(this, "Stage.addSlide", () => this.#api?.AddSlide?.(layoutIndex));
    this.dispatchEvent(new CustomEvent("slides-updated"));
  }

  duplicateSlide() {
    tryEngine(this, "Stage.duplicateSlide", () => {
      // ONLYOFFICE spells this method DublicateSlide (with a 'b').
      this.#api?.DublicateSlide?.();
    });
    this.dispatchEvent(new CustomEvent("slides-updated"));
  }

  deleteSlide() {
    tryEngine(this, "Stage.deleteSlide", () => this.#api?.DeleteSlide?.());
    this.dispatchEvent(new CustomEvent("slides-updated"));
  }

  setSlideBackground(hex) {
    tryEngine(this, "Stage.setSlideBackground", () => {
      const { Asc } = window;
      const api = this.#api;
      if (!api?.SetSlideProps || !Asc?.CAscSlideProps || !Asc?.asc_CColor) return;
      const clean = String(hex || "").replace("#", "");
      if (!/^[0-9a-f]{6}$/i.test(clean)) return;
      const color = new Asc.asc_CColor();
      color.put_r(parseInt(clean.slice(0, 2), 16));
      color.put_g(parseInt(clean.slice(2, 4), 16));
      color.put_b(parseInt(clean.slice(4, 6), 16));

      // Real sdkjs/slide API uses asc_CShapeFill + asc_CFillSolid (slide/api.js:4911, common/apiCommon.js:4566).
      const props = new Asc.CAscSlideProps();
      const fill = new Asc.asc_CShapeFill();
      const solid = new Asc.asc_CFillSolid();
      solid.asc_putColor(color);
      fill.asc_putType(Asc.c_oAscFill?.FILL_TYPE_SOLID ?? 1);
      fill.asc_putFill(solid);
      props.put_background(fill);
      api.SetSlideProps(props);
    });
  }

  setSlideTransition(name, durationSec = 1.0) {
    tryEngine(this, "Stage.setSlideTransition", () => {
      const { Asc } = window;
      const api = this.#api;
      if (!api?.SetSlideProps || !Asc?.CAscSlideProps || !Asc?.CAscSlideTransition) return;
      const props = new Asc.CAscSlideProps();
      const tr = new Asc.CAscSlideTransition();
      // Enum is c_oAscSlideTransitionTypes (plural) with PascalCase keys (slide/apiDefines.js:109).
      const typeMap = Asc.c_oAscSlideTransitionTypes || {};
      const keyMap = { none: "None", dissolve: "Dissolve", push: "Push", fade: "Fade", slide: "Cover", morph: "Morph" };
      const enumKey = keyMap[String(name || "none").toLowerCase()] || "None";
      tr.put_TransitionType(typeMap[enumKey] ?? 0);
      tr.put_TransitionDuration(Math.round(Number(durationSec) * 1000));
      props.put_transition(tr);
      api.SetSlideProps(props);
    });
  }

  selectAll() {
    tryEngine(this, "Stage.selectAll", () => this.#api?.asc_EditSelectAll?.());
  }

  // Native slideshow playback inside a visible container (isNoFullScreen=true keeps controls visible).
  startSlideshow(divId, startIndex = this.#activeSlide) {
    return tryEngine(this, "Stage.startSlideshow", () => {
      this.#api?.StartDemonstration?.(divId, startIndex, undefined, true);
      return true;
    }, false);
  }
  nextSlide() { tryEngine(this, "Stage.nextSlide", () => this.#api?.DemonstrationNextSlide?.()); }
  prevSlide() { tryEngine(this, "Stage.prevSlide", () => this.#api?.DemonstrationPrevSlide?.()); }
  endSlideshow() { tryEngine(this, "Stage.endSlideshow", () => this.#api?.EndDemonstration?.(false)); }

  setShowSnapLines(show) { tryEngine(this, "Stage.snapLines", () => this.#api?.put_ShowSnapLines?.(Boolean(show))); }
  setShowParaMarks(show) { tryEngine(this, "Stage.paraMarks", () => this.#api?.put_ShowParaMarks?.(Boolean(show))); }
  toggleSmartGuides() {
    this.#smartGuides = !this.#smartGuides;
    tryEngine(this, "Stage.smartGuides", () => this.#api?.asc_setShowSmartGuides?.(this.#smartGuides));
    return this.#smartGuides;
  }
  toggleGridlines() {
    this.#gridlines = !this.#gridlines;
    tryEngine(this, "Stage.gridlines", () => this.#api?.asc_setShowGridlines?.(this.#gridlines));
    return this.#gridlines;
  }
  addSlideNumber() { tryEngine(this, "Stage.slideNumber", () => this.#api?.asc_addSlideNumber?.()); }
  copy() { tryEngine(this, "Stage.copy", () => this.#api?.Copy?.()); }
  cut() { tryEngine(this, "Stage.cut", () => this.#api?.asc_SelectionCut?.() ?? this.#api?.Cut?.()); }
  paste() { tryEngine(this, "Stage.paste", () => this.#api?.Paste?.()); }
  onContextMenuShow() { tryEngine(this, "Stage.ctxShow", () => this.#api?.asc_OnShowContextMenu?.()); }
  onContextMenuHide() { tryEngine(this, "Stage.ctxHide", () => this.#api?.asc_OnHideContextMenu?.()); }
  insertTable(rows = 3, cols = 3) {
    tryEngine(this, "Stage.insertTable", () => this.#api?.put_Table?.(Number(cols) || 3, Number(rows) || 3));
  }
  insertShape(preset = "rect") {
    tryEngine(this, "Stage.insertShape", () => this.#api?.AddShapeOnCurrentPage?.(preset));
  }
  insertImage() { tryEngine(this, "Stage.insertImage", () => this.#api?.AddImage?.()); }
  insertChart() {
    tryEngine(this, "Stage.insertChart", () => this.#api?.asc_addChartDrawingObject?.(0, undefined, false));
  }
  insertComment(text = "") {
    if (!text) return;
    tryEngine(this, "Stage.insertComment", () => {
      if (this.#api?.asc_addComment && window.Asc?.asc_CCommentDataSlide) {
        const d = new window.Asc.asc_CCommentDataSlide();
        d.asc_putText?.(text);
        this.#api.asc_addComment(d);
      } else {
        reportEngineError(this, "Stage.insertComment", new Error("Comment API unavailable"), "Comments are not available in this engine build.");
      }
    });
  }
  clearFormatting() { tryEngine(this, "Stage.clearFormatting", () => this.#api?.ClearFormating?.()); }
  toggleBold() { this.#bold = !this.#bold; this.#api?.put_TextPrBold?.(this.#bold); }
  toggleItalic() { this.#italic = !this.#italic; this.#api?.put_TextPrItalic?.(this.#italic); }
  toggleUnderline() { this.#underline = !this.#underline; this.#api?.put_TextPrUnderline?.(this.#underline); }
  setBold(v) { this.#bold = Boolean(v); this.#api?.put_TextPrBold?.(this.#bold); }
  setItalic(v) { this.#italic = Boolean(v); this.#api?.put_TextPrItalic?.(this.#italic); }
  setUnderline(v) { this.#underline = Boolean(v); this.#api?.put_TextPrUnderline?.(this.#underline); }
  zoomIn() { tryEngine(this, "Stage.zoomIn", () => this.#api?.zoomIn?.()); }
  zoomOut() { tryEngine(this, "Stage.zoomOut", () => this.#api?.zoomOut?.()); }
  zoomReset() { tryEngine(this, "Stage.zoomReset", () => this.#api?.zoom100?.()); }
  setSkin(mode = "light") {
    const skin = mode === "dark" ? "theme-dark" : "theme-light";
    tryEngine(this, "Stage.setSkin", () => this.#api?.asc_setSkin?.(skin));
  }
  addTextBox() { tryEngine(this, "Stage.addTextBox", () => this.#api?.AddTextArt?.(0)); }
  undo() { this.#api?.Undo?.(); }
  redo() { this.#api?.Redo?.(); }
  resize() { this.#api?.Resize?.(); }
  async dispose() {
    this.#api = null;
    this.#started = false;
  }
}
