// ONLYOFFICE sdkjs implementation of OfficeEngineAdapter.
// This is the ONLY frontend module that touches window.Asc / AscCommon / AscCommonWord.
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

function rgbToHex(color) {
  if (!color) return "#1d1d1f";
  if (typeof color === "string") return color.startsWith("#") ? color : `#${color}`;
  if (typeof color.get_r === "function") {
    const hex = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
    return `#${hex(color.get_r())}${hex(color.get_g())}${hex(color.get_b())}`;
  }
  return "#1d1d1f";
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
    on("asc_onTextAlign", (detail) => {
      const map = { 0: "left", 1: "right", 2: "center", 3: "justify" };
      if (map[detail] !== undefined) this.updateSelection({ align: map[detail] });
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
    on("asc_onDocumentModified", (detail) => this.setModified(Boolean(detail)));
    on("asc_onDocumentModifiedChanged", (detail) => this.setModified(Boolean(detail)));

    await waitFor(() => api.isLoadFullApi && api._isLoadedModules(), "Starting the editor");
    window.AscCommon.g_font_loader.fontFilesPath = "/fonts/";
    // Turn off spellcheck because no external dictionary service is used.
    api.SpellCheckApi.checkDictionary = () => false;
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
    const writer = new window.AscCommonWord.BinaryFileWriter(this.#api.WordControl.m_oLogicDocument);
    return writer.Write(true).slice();
  }

  markSaved() {
    this.#api?.SetUnchangedDocument();
    this.setModified(false);
  }

  getSelectedText() {
    try {
      return this.#api?.WordControl?.m_oLogicDocument?.GetSelectedText?.() || "";
    } catch {
      return "";
    }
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
    if (this.#api?.put_TextPrFontName) this.#api.put_TextPrFontName(family);
    else if (this.#api?.put_TextPrFontFamily) this.#api.put_TextPrFontFamily(family);
    this.updateSelection({ fontFamily: family });
  }

  setCaps(allCaps) {
    this.#api?.put_TextPrCaps?.(Boolean(allCaps));
  }

  setSmallCaps(smallCaps) {
    this.#api?.put_TextPrSmallCaps?.(Boolean(smallCaps));
  }

  setCharSpacing(value) {
    const n = Number(value);
    if (Number.isFinite(n)) this.#api?.put_TextPrSpacing?.(n);
  }

  setLanguage(lang) {
    if (lang) this.#api?.put_TextPrLang?.(lang);
  }

  setBaseline(mode) {
    // 0 = normal, 1 = superscript, 2 = subscript
    this.#api?.put_TextPrBaseline?.(Number(mode) || 0);
  }

  setRtl(isRtl) {
    this.#api?.asc_setRtlTextDirection?.(Boolean(isRtl));
  }

  copy() { try { this.#api?.Copy?.(); } catch {} }
  cut() { try { this.#api?.Cut?.(); } catch {} }
  paste() { try { this.#api?.Paste?.(); } catch {} }
  addHorizontalRule() { try { this.#api?.asc_addHorizontalRule?.(); } catch {} }
  addFootnote(text = "") { try { this.#api?.asc_AddFootnote?.(text); } catch {} }
  addEndnote(text = "") { try { this.#api?.asc_AddEndnote?.(text); } catch {} }
  addDropCap(inText = true) { try { this.#api?.asc_addDropCap?.(Boolean(inText)); } catch {} }
  addSpaceBefore() { try { this.#api?.asc_addSpaceBeforeParagraph?.(); } catch {} }
  addSpaceAfter() { try { this.#api?.asc_addSpaceAfterParagraph?.(); } catch {} }
  addImageDialog() { try { this.#api?.AddImage?.(); } catch {} }
  onContextMenuShow() { try { this.#api?.asc_OnShowContextMenu?.(); } catch {} }
  onContextMenuHide() { try { this.#api?.asc_OnHideContextMenu?.(); } catch {} }

  findText(query, next = true) {
    if (!query || !this.#api?.asc_findText) return;
    try {
      const FindProps = window.Asc?.asc_CFindTextProperties;
      const props = FindProps ? new FindProps() : {};
      if (props.put_Text) props.put_Text(query);
      else props.SetText?.(query);
      this.#api.asc_findText(props, Boolean(next));
    } catch {}
  }

  syncSkin(isDark) {
    try {
      this.#api?.asc_setSkin?.(isDark ? "dark" : "light");
    } catch {}
  }

  setFontSize(sizePt) {
    const n = Number(sizePt);
    if (!Number.isFinite(n) || n <= 0 || !this.#api?.put_TextPrFontSize) return;
    this.#api.put_TextPrFontSize(n);
    this.updateSelection({ fontSizePt: n });
  }

  setTextColor(hex) {
    if (!hex) return;
    const clean = hex.replace("#", "");
    if (!/^[0-9a-f]{6}$/i.test(clean)) return;
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    try {
      const color = new window.Asc.asc_CColor();
      color.put_r(r);
      color.put_g(g);
      color.put_b(b);
      if (this.#api?.put_TextColor) this.#api.put_TextColor(color);
      else if (this.#api?.put_TextPrColor) this.#api.put_TextPrColor(color);
      this.updateSelection({ textColor: rgbToHex(color) });
    } catch {}
  }

  setAlign(mode) {
    const map = { left: 0, right: 1, center: 2, justify: 3 };
    if (map[mode] === undefined) return;
    try {
      if (this.#api?.put_PrAlign) this.#api.put_PrAlign(map[mode]);
      else if (this.#api?.put_ParaPrJc) this.#api.put_ParaPrJc(map[mode]);
      this.updateSelection({ align: mode });
    } catch {}
  }

  setLineSpacing(multiple) {
    const n = Number(multiple);
    if (!Number.isFinite(n) || n <= 0) return;
    try {
      // ONLYOFFICE Word uses LineRule=0 (auto/multiple), Line in 240ths or float multiplier.
      if (this.#api?.put_PrLineSpacing) this.#api.put_PrLineSpacing(0, Math.round(n * 240));
      else if (this.#api?.put_ParaPrSpacingLine) this.#api.put_ParaPrSpacingLine(n);
      this.updateSelection({ lineSpacing: n });
    } catch {}
  }

  toggleBulletList() {
    try {
      if (this.#api?.put_ListType) this.#api.put_ListType(1, 0);
      else this.#api?.put_ParaPrBullets?.();
    } catch {}
  }
  toggleNumberList() {
    try {
      if (this.#api?.put_ListType) this.#api.put_ListType(2, 0);
      else this.#api?.put_ParaPrNumbering?.();
    } catch {}
  }
  indent() { try { this.#api?.IncreaseIndent?.(); } catch {} }
  outdent() { try { this.#api?.DecreaseIndent?.(); } catch {} }
  insertPageBreak() {
    try {
      // put_AddPageBreak inserts an immediate page break run; put_PageBreak only toggles pageBreakBefore.
      if (this.#api?.put_AddPageBreak) this.#api.put_AddPageBreak();
      else if (this.#api?.put_PageBreak) this.#api.put_PageBreak(true);
    } catch (err) {
      console.error("[Write] insertPageBreak failed:", err);
    }
  }
  selectAll() {
    try {
      this.#api?.WordControl?.m_oLogicDocument?.SelectAll?.();
    } catch (err) {
      console.error("[Write] selectAll failed:", err);
    }
  }
  clearFormatting() {
    try {
      // ONLYOFFICE spells ClearFormating with one 't'.
      if (this.#api?.ClearFormating) this.#api.ClearFormating();
      else this.#api?.ClearFormatting?.();
    } catch {}
  }
  insertShape(preset = "rect") {
    try { this.#api?.AddShapeOnCurrentPage?.(preset); } catch {}
  }
  insertTextBox() {
    try { this.#api?.AddTextArt?.(0); } catch {}
  }
  insertChart(type = 0) {
    try { this.#api?.asc_addChartDrawingObject?.(type, undefined, true); } catch {}
  }
  insertTableOfContents() {
    try { this.#api?.asc_AddTableOfContents?.(); } catch {}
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
    try {
      if (this.#api?.SetStyle) this.#api.SetStyle(target);
      else if (this.#api?.put_ParaPrStyle) this.#api.put_ParaPrStyle(target);
    } catch {
      // Fallback safely if engine style API signature differs.
    }
    this.updateSelection({ paragraphStyle: styleName, styleOverridden: false });
  }

  insertTable(rows = 3, cols = 3) {
    const r = Math.max(1, Math.min(20, Number(rows) || 3));
    const c = Math.max(1, Math.min(12, Number(cols) || 3));
    try {
      if (this.#api?.put_Table) this.#api.put_Table(c, r);
      else if (this.#api?.InsertTable) this.#api.InsertTable(r, c);
      else if (this.#api?.asc_InsertTable) this.#api.asc_InsertTable(r, c);
    } catch {}
  }

  insertComment(text = "") {
    if (!text) return;
    try {
      if (this.#api?.asc_addComment && window.Asc?.asc_CCommentDataWord) {
        const data = new window.Asc.asc_CCommentDataWord();
        data.asc_putText?.(text);
        data.asc_putUserName?.("Local user");
        data.asc_putUserId?.("local");
        this.#api.asc_addComment(data);
      } else {
        this.#api?.AddComment?.(text);
      }
    } catch {}
  }

  getPageCount() {
    try {
      const n = this.#api?.WordControl?.m_oLogicDocument?.GetPagesCount?.();
      return Number.isFinite(n) && n > 0 ? n : 1;
    } catch {
      return 1;
    }
  }

  getOutline() {
    try {
      const doc = this.#api?.WordControl?.m_oLogicDocument;
      if (!doc?.GetAllParagraphs) return [];
      const paras = doc.GetAllParagraphs();
      const headings = [];
      for (const p of paras) {
        const style = String(p?.GetStyle?.()?.GetName?.() || "");
        if (/heading|title/i.test(style)) {
          const text = String(p?.GetText?.() || "").trim();
          if (text) headings.push({ level: style, text });
        }
      }
      return headings;
    } catch {
      return [];
    }
  }

  setRulers(visible) {
    this.#rulersVisible = Boolean(visible);
    this.#api?.asc_SetViewRulers?.(this.#rulersVisible);
    this.resize();
  }

  get rulersVisible() { return this.#rulersVisible; }

  setZoom(percent) {
    const clamped = Math.max(50, Math.min(300, Math.round(percent)));
    this.#zoom = clamped;
    try {
      if (this.#api?.zoom) this.#api.zoom(clamped);
      else this.#api?.asc_SetZoom?.(clamped);
    } catch {}
    return clamped;
  }
  zoomIn() {
    try { if (this.#api?.zoomIn) { this.#api.zoomIn(); this.#zoom = Math.min(300, this.#zoom + 15); return this.#zoom; } } catch {}
    return this.setZoom(this.#zoom + 15);
  }
  zoomOut() {
    try { if (this.#api?.zoomOut) { this.#api.zoomOut(); this.#zoom = Math.max(50, this.#zoom - 15); return this.#zoom; } } catch {}
    return this.setZoom(this.#zoom - 15);
  }
  zoomReset() {
    this.#zoom = 100;
    try { if (this.#api?.zoom100) this.#api.zoom100(); else this.setZoom(100); } catch {}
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
