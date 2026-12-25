// ONLYOFFICE sdkjs/word implementation of OfficeEngineAdapter for PearOffice Write.
// This is the ONLY frontend module for Write that touches window.Asc / AscCommon / AscCommonWord.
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

export class OnlyOfficeWordAdapter extends OfficeEngineAdapter {
  #api = null;
  #started = false;
  #rulersVisible = false;
  #zoom = 100;

  async start(elementId) {
    if (this.#started) return;
    window.AscCommon = { ...window.AscCommon, RELATIVE_SDKJS_PATH: ENGINE_ROOT };
    await loadScript("/engine-vendor/jquery.min.js");
    await loadScript("/engine-vendor/xregexp-all-min.js");
    await loadScript("/fonts.js");
    await loadScript(`${ENGINE_ROOT}word/sdk-all-min.js`);

    const api = new window.Asc.asc_docs_api({ "id-view": elementId });
    this.#api = api;

    const emit = (name, detail) => this.dispatchEvent(new CustomEvent(name, { detail }));
    const on = (engineEvent, handler) => api.asc_registerCallback(engineEvent, handler);

    on("asc_onDocumentContentReady", () => emit("ready"));
    on("asc_onError", (detail) => emit("engine-error", detail));
    on("asc_onCoAuthoringDisconnect", () => emit("stopped"));
    on("asc_onContextMenu", (data) => {
      emit("context-menu", {
        type: data?.get_Type?.() ?? 0,
        x: data?.get_X?.() ?? 0,
        y: data?.get_Y?.() ?? 0,
        raw: data,
      });
    });

    on("asc_onBold", (detail) => {
      this.updateSelection({ bold: Boolean(detail) });
      emit("bold", Boolean(detail));
    });
    on("asc_onItalic", (detail) => this.updateSelection({ italic: Boolean(detail) }));
    on("asc_onUnderline", (detail) => this.updateSelection({ underline: Boolean(detail) }));
    on("asc_onStrikeout", (detail) => this.updateSelection({ strike: Boolean(detail) }));
    const handleFontName = (detail) => {
      const name = typeof detail === "string"
        ? detail
        : detail?.get_Name?.() || detail?.Name || detail?.name || detail?.FontName || "";
      if (name && typeof name === "string") this.updateSelection({ fontFamily: name });
    };
    on("asc_onFontName", handleFontName);
    on("asc_onFontFamily", handleFontName);
    on("asc_onFontSize", (detail) => {
      const n = Number(detail);
      if (Number.isFinite(n) && n > 0) this.updateSelection({ fontSizePt: n });
    });
    // sdkjs alignment enum: right = 0, left = 1, center = 2, justify = 3 (commonDefines.js).
    // word/api.js emits asc_onPrAlign (line 5080), not asc_onTextAlign.
    on("asc_onPrAlign", (detail) => {
      const map = { 0: "right", 1: "left", 2: "center", 3: "justify" };
      if (map[detail] !== undefined) this.updateSelection({ align: map[detail] });
    });
    on("asc_onParaStyleName", (name) => {
      if (typeof name === "string" && name) {
        const display = name === "Normal" ? "Body" : name;
        this.updateSelection({ paragraphStyle: display, styleOverridden: false });
      }
    });
    on("asc_onCanUndo", (detail) => {
      this.updateSelection({ canUndo: Boolean(detail) });
      emit("can-undo", Boolean(detail));
    });
    on("asc_onCanRedo", (detail) => {
      this.updateSelection({ canRedo: Boolean(detail) });
      emit("can-redo", Boolean(detail));
    });
    on("asc_onSelectionChanged", () => {
      const text = this.getSelectedText();
      this.updateSelection({ hasTextSelection: text.length > 0, selectedText: text });
    });
    // word/api.js triggers asc_onDocumentModifiedChanged with no payload, so query isDocumentModified().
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

    await waitFor(() => api.isLoadFullApi && api._isLoadedModules(), "Starting the editor");
    window.AscCommon.g_font_loader.fontFilesPath = "/fonts/";
    api.SpellCheckApi.checkDictionary = () => false;
    verifyEngineMethods(api, "Write", [
      "openDocument", "Undo", "Redo", "Copy", "Cut", "Paste",
      "put_TextPrBold", "put_TextPrItalic", "put_TextPrUnderline", "put_TextPrStrikeout",
      "put_TextPrFontName", "put_TextPrFontSize", "put_TextColor", "put_PrAlign",
      "put_PrLineSpacing", "put_Style", "put_Table", "put_AddPageBreak",
      "AddShapeOnCurrentPage", "AddTextArt", "asc_addChartDrawingObject", "AddImage",
      "change_PageOrient", "zoom", "zoomIn", "zoomOut", "zoom100",
      "isDocumentModified", "SetUnchangedDocument",
    ]);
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
    info.put_Format("docx");
    info.put_UserInfo(user);
    api.asc_setDocInfo(info);

    if (media.length) {
      AscCommon.g_oDocumentUrls.addUrls(
        Object.fromEntries(media.map((file) => [`media/${file}`, `/documents/${id}/media/${encodeURIComponent(file)}`])),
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

    api.asc_SetViewRulers(this.#rulersVisible);
    api.asc_enableKeyEvents(true);
    this.setModified(false);
    return { compatibilityIssues: [] };
  }

  async save() {
    return this.serialize();
  }

  serialize() {
    const doc = this.#api?.WordControl?.m_oLogicDocument;
    if (!doc) throw new Error("Document is not loaded.");
    const writer = new window.AscCommonWord.BinaryFileWriter(doc);
    return writer.Write(true).slice();
  }

  markSaved() {
    this.#api?.SetUnchangedDocument?.();
    this.setModified(false);
  }

  getSelectedText() {
    return tryEngine(this, "Write.getSelectedText", () => (
      this.#api?.WordControl?.m_oLogicDocument?.GetSelectedText?.() || ""
    ), "");
  }

  getAccessibleText() {
    return this.getSelectedText();
  }

  // Formatting commands
  setBold(value) { this.#api?.put_TextPrBold?.(Boolean(value)); }
  setItalic(value) { this.#api?.put_TextPrItalic?.(Boolean(value)); }
  setUnderline(value) { this.#api?.put_TextPrUnderline?.(Boolean(value)); }
  setStrike(value) { this.#api?.put_TextPrStrikeout?.(Boolean(value)); }

  setFontFamily(family) {
    if (!family) return;
    this.#api?.put_TextPrFontName?.(family);
  }

  setCaps(allCaps) { this.#api?.put_TextPrCaps?.(Boolean(allCaps)); }
  setSmallCaps(smallCaps) { this.#api?.put_TextPrSmallCaps?.(Boolean(smallCaps)); }

  setCharSpacing(value) {
    const n = Number(value);
    if (Number.isFinite(n)) this.#api?.put_TextPrSpacing?.(n);
  }

  setLanguage(lang) {
    if (lang) this.#api?.put_TextPrLang?.(lang);
  }

  setBaseline(mode) { this.#api?.put_TextPrBaseline?.(Number(mode) || 0); }
  setRtl(isRtl) { this.#api?.asc_setRtlTextDirection?.(Boolean(isRtl)); }

  copy() { tryEngine(this, "Write.copy", () => this.#api?.Copy?.()); }
  cut() { tryEngine(this, "Write.cut", () => this.#api?.Cut?.()); }
  paste() { tryEngine(this, "Write.paste", () => this.#api?.Paste?.()); }
  addHorizontalRule() { tryEngine(this, "Write.horizontalRule", () => this.#api?.asc_addHorizontalRule?.()); }
  addFootnote(text = "") { tryEngine(this, "Write.footnote", () => this.#api?.asc_AddFootnote?.(text)); }
  addEndnote(text = "") { tryEngine(this, "Write.endnote", () => this.#api?.asc_AddEndnote?.(text)); }
  addDropCap(inText = true) { tryEngine(this, "Write.dropCap", () => this.#api?.asc_addDropCap?.(Boolean(inText))); }
  addSpaceBefore() { tryEngine(this, "Write.spaceBefore", () => this.#api?.asc_addSpaceBeforeParagraph?.()); }
  addSpaceAfter() { tryEngine(this, "Write.spaceAfter", () => this.#api?.asc_addSpaceAfterParagraph?.()); }
  addImageDialog() { tryEngine(this, "Write.addImage", () => this.#api?.AddImage?.()); }
  onContextMenuShow() { tryEngine(this, "Write.ctxShow", () => this.#api?.asc_OnShowContextMenu?.()); }
  onContextMenuHide() { tryEngine(this, "Write.ctxHide", () => this.#api?.asc_OnHideContextMenu?.()); }

  findText(query, next = true) {
    if (!query || !this.#api?.asc_findText) return;
    tryEngine(this, "Write.findText", () => {
      const FindProps = window.Asc?.asc_CFindTextProperties;
      const props = FindProps ? new FindProps() : {};
      if (props.put_Text) props.put_Text(query);
      else props.SetText?.(query);
      this.#api.asc_findText(props, Boolean(next));
    });
  }

  setFontSize(sizePt) {
    const n = Number(sizePt);
    if (!Number.isFinite(n) || n <= 0) return;
    this.#api?.put_TextPrFontSize?.(n);
  }

  setTextColor(hex) {
    if (!hex) return;
    const clean = hex.replace("#", "");
    if (!/^[0-9a-f]{6}$/i.test(clean)) return;
    tryEngine(this, "Write.setTextColor", () => {
      const color = new window.Asc.asc_CColor();
      color.put_r(parseInt(clean.slice(0, 2), 16));
      color.put_g(parseInt(clean.slice(2, 4), 16));
      color.put_b(parseInt(clean.slice(4, 6), 16));
      this.#api?.put_TextColor?.(color);
    });
  }

  setAlign(mode) {
    // sdkjs alignment enum: right = 0, left = 1, center = 2, justify = 3 (commonDefines.js).
    const map = { right: 0, left: 1, center: 2, justify: 3 };
    if (map[mode] === undefined) return;
    tryEngine(this, "Write.setAlign", () => {
      this.#api?.put_PrAlign?.(map[mode]);
    });
  }

  setLineSpacing(multiple) {
    const n = Number(multiple);
    if (!Number.isFinite(n) || n <= 0) return;
    tryEngine(this, "Write.setLineSpacing", () => {
      // Rule 1 = auto multiplier (e.g. 1.0, 1.15, 1.5, 2.0). Rule 0 is "at least" in mm.
      this.#api?.put_PrLineSpacing?.(1, n);
    });
  }

  setOrientation(isPortrait) {
    tryEngine(this, "Write.setOrientation", () => {
      this.#api?.change_PageOrient?.(Boolean(isPortrait));
    });
  }

  toggleBulletList() { tryEngine(this, "Write.bulletList", () => this.#api?.put_ListType?.(1, 0)); }
  toggleNumberList() { tryEngine(this, "Write.numberList", () => this.#api?.put_ListType?.(2, 0)); }
  indent() { tryEngine(this, "Write.indent", () => this.#api?.IncreaseIndent?.()); }
  outdent() { tryEngine(this, "Write.outdent", () => this.#api?.DecreaseIndent?.()); }

  insertPageBreak() {
    tryEngine(this, "Write.insertPageBreak", () => {
      this.#api?.put_AddPageBreak?.();
    });
  }

  selectAll() {
    tryEngine(this, "Write.selectAll", () => {
      this.#api?.WordControl?.m_oLogicDocument?.SelectAll?.();
    });
  }

  clearFormatting() {
    tryEngine(this, "Write.clearFormatting", () => {
      // ONLYOFFICE spells ClearFormating with one 't'.
      this.#api?.ClearFormating?.();
    });
  }

  insertShape(preset = "rect") {
    tryEngine(this, "Write.insertShape", () => this.#api?.AddShapeOnCurrentPage?.(preset));
  }
  insertTextBox() {
    tryEngine(this, "Write.insertTextBox", () => this.#api?.AddTextArt?.(0));
  }
  insertChart(type = 0) {
    tryEngine(this, "Write.insertChart", () => this.#api?.asc_addChartDrawingObject?.(type, undefined, true));
  }
  insertTableOfContents() {
    tryEngine(this, "Write.insertTOC", () => this.#api?.asc_AddTableOfContents?.());
  }

  setParagraphStyle(styleName) {
    const styleMap = {
      Title: "Title",
      Subtitle: "Subtitle",
      "Heading 1": "Heading 1",
      "Heading 2": "Heading 2",
      "Heading 3": "Heading 3",
      Body: "Normal",
      Caption: "Caption",
    };
    const target = styleMap[styleName] || "Normal";
    tryEngine(this, "Write.setParagraphStyle", () => {
      this.#api?.put_Style?.(target);
    });
  }

  insertTable(rows = 3, cols = 3) {
    const r = Math.max(1, Math.min(20, Number(rows) || 3));
    const c = Math.max(1, Math.min(12, Number(cols) || 3));
    tryEngine(this, "Write.insertTable", () => this.#api?.put_Table?.(c, r));
  }

  insertComment(text = "") {
    if (!text) return;
    tryEngine(this, "Write.insertComment", () => {
      if (this.#api?.asc_addComment && window.Asc?.asc_CCommentDataWord) {
        const data = new window.Asc.asc_CCommentDataWord();
        data.asc_putText?.(text);
        data.asc_putUserName?.("Local user");
        data.asc_putUserId?.("local");
        this.#api.asc_addComment(data);
      } else {
        reportEngineError(this, "Write.insertComment", new Error("Comment API unavailable"), "Comments are not available in this engine build.");
      }
    });
  }

  getPageCount() {
    return tryEngine(this, "Write.getPageCount", () => {
      const n = this.#api?.WordControl?.m_oLogicDocument?.GetPagesCount?.();
      return Number.isFinite(n) && n > 0 ? n : 1;
    }, 1);
  }

  goToParagraph(index) {
    tryEngine(this, "Write.goToParagraph", () => {
      const doc = this.#api?.WordControl?.m_oLogicDocument;
      const para = doc?.GetAllParagraphs?.()?.[index];
      if (!para) return;
      para.MoveCursorToStartPos?.(false);
      doc.Recalculate?.();
      this.#api?.WordControl?.OnScroll?.();
    });
  }

  getOutline() {
    return tryEngine(this, "Write.getOutline", () => {
      const doc = this.#api?.WordControl?.m_oLogicDocument;
      if (!doc?.GetAllParagraphs) return [];
      const styles = doc.GetStyles?.();
      const paras = doc.GetAllParagraphs();
      const headings = [];
      for (let i = 0; i < paras.length; i += 1) {
        const p = paras[i];
        const styleId = p?.GetParagraphStyle?.();
        let styleName = "";
        let headingLvl = -1;
        if (styleId && styles) {
          headingLvl = styles.GetHeadingLevelById?.(styleId) ?? -1;
          const styleObj = styles.Get?.(styleId);
          styleName = String(styleObj?.GetName?.() || styleId || "");
        }
        if (headingLvl >= 0 || /heading|title/i.test(styleName)) {
          const text = String(p?.GetText?.() || "").trim();
          if (text) {
            const label = headingLvl >= 0 ? `Heading ${headingLvl + 1}` : styleName;
            headings.push({ level: label, text, index: i });
          }
        }
      }
      return headings;
    }, []);
  }

  setRulers(visible) {
    this.#rulersVisible = Boolean(visible);
    this.#api?.asc_SetViewRulers?.(this.#rulersVisible);
    this.resize();
  }

  setSkin(mode = "light") {
    const skin = mode === "dark" ? "theme-dark" : "theme-light";
    tryEngine(this, "Write.setSkin", () => this.#api?.asc_setSkin?.(skin));
  }

  get rulersVisible() { return this.#rulersVisible; }

  setZoom(percent) {
    const clamped = Math.max(50, Math.min(300, Math.round(percent)));
    this.#zoom = clamped;
    tryEngine(this, "Write.setZoom", () => this.#api?.zoom?.(clamped));
    return clamped;
  }
  zoomIn() {
    tryEngine(this, "Write.zoomIn", () => {
      this.#api?.zoomIn?.();
      this.#zoom = Math.min(300, this.#zoom + 15);
    });
    return this.#zoom;
  }
  zoomOut() {
    tryEngine(this, "Write.zoomOut", () => {
      this.#api?.zoomOut?.();
      this.#zoom = Math.max(50, this.#zoom - 15);
    });
    return this.#zoom;
  }
  zoomReset() {
    this.#zoom = 100;
    tryEngine(this, "Write.zoomReset", () => this.#api?.zoom100?.());
    return 100;
  }

  get zoom() { return this.#zoom; }

  undo() { this.#api?.Undo?.(); }
  redo() { this.#api?.Redo?.(); }
  resize() { this.#api?.Resize?.(); }

  async applyCommand(id, args) {
    const s = this.selection;
    switch (id) {
      case "edit.undo": return this.undo();
      case "edit.redo": return this.redo();
      case "text.bold": return this.setBold(args ?? !s.bold);
      case "text.italic": return this.setItalic(args ?? !s.italic);
      case "text.underline": return this.setUnderline(args ?? !s.underline);
      case "text.strike": return this.setStrike(args ?? !s.strike);
      case "text.fontFamily": return this.setFontFamily(args);
      case "text.fontSize": return this.setFontSize(args);
      case "text.color": return this.setTextColor(args);
      case "text.clearFormatting": return this.clearFormatting();
      case "paragraph.alignLeft": return this.setAlign("left");
      case "paragraph.alignCenter": return this.setAlign("center");
      case "paragraph.alignRight": return this.setAlign("right");
      case "paragraph.alignJustify": return this.setAlign("justify");
      case "paragraph.lineSpacing": return this.setLineSpacing(args);
      case "paragraph.listBullet": return this.toggleBulletList();
      case "paragraph.listNumber": return this.toggleNumberList();
      case "paragraph.indentMore": return this.indent();
      case "paragraph.indentLess": return this.outdent();
      case "insert.pageBreak": return this.insertPageBreak();
      case "view.toggleRulers": return this.setRulers(!this.#rulersVisible);
      case "view.zoomIn": return this.setZoom(this.#zoom + 15);
      case "view.zoomOut": return this.setZoom(this.#zoom - 15);
      default: return undefined;
    }
  }

  async dispose() {
    this.#api = null;
    this.#started = false;
  }
}
