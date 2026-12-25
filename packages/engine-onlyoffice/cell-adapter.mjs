// ONLYOFFICE sdkjs/cell implementation of OfficeEngineAdapter for Tables (Numbers alternative).
import { OfficeEngineAdapter } from "/packages/engine-adapter/index.mjs";
import { tryEngine, verifyEngineMethods } from "./errors.mjs";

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

    // Pass id-input so sdkjs/cell wires keyboard cell editing and the formula bar natively.
    const api = new window.AscCommon.SpreadsheetEditorApi({ "id-view": elementId, "id-input": "formula-input" });
    this.#api = api;

    const emit = (name, detail) => this.dispatchEvent(new CustomEvent(name, { detail }));
    const on = (engineEvent, handler) => api.asc_registerCallback(engineEvent, handler);

    on("asc_onDocumentContentReady", () => emit("ready"));
    on("asc_onError", (detail) => emit("engine-error", detail));
    on("asc_onCoAuthoringDisconnect", () => emit("stopped"));
    const onUndo = (detail) => {
      this.updateSelection({ canUndo: Boolean(detail) });
      emit("can-undo", Boolean(detail));
    };
    const onRedo = (detail) => {
      this.updateSelection({ canRedo: Boolean(detail) });
      emit("can-redo", Boolean(detail));
    };
    on("asc_onCanUndoChanged", onUndo);
    on("asc_onCanRedoChanged", onRedo);
    on("asc_onDocumentModifiedChanged", (detail) => {
      const mod = detail === undefined && typeof api.isDocumentModified === "function"
        ? Boolean(api.isDocumentModified())
        : Boolean(detail);
      this.setModified(mod);
    });
    on("asc_onSelectionMathChanged", (info) => {
      emit("stats", info);
      emit("selection-info", this.getSelectionSnapshot());
    });
    on("asc_onSheetsChanged", () => emit("sheets-changed"));
    on("asc_onSetAFDialog", (filterObj) => emit("autofilter-menu", filterObj));
    on("asc_onSelectionChanged", (info) => {
      if (info) {
        this.updateSelection({
          bold: Boolean(info.bold ?? info.b),
          italic: Boolean(info.italic ?? info.i),
          underline: Boolean(info.underline ?? info.u),
        });
      }
      emit("selection-info", this.getSelectionSnapshot(info));
    });
    on("asc_onContextMenu", (data) => {
      emit("context-menu", {
        type: data?.get_Type?.() ?? 0,
        x: data?.get_X?.() ?? 0,
        y: data?.get_Y?.() ?? 0,
      });
    });

    await waitFor(() => api.isLoadFullApi && api._isLoadedModules(), "Starting the spreadsheet editor");
    window.AscCommon.g_font_loader.fontFilesPath = "/fonts/";
    api.SpellCheckApi.checkDictionary = () => false;
    verifyEngineMethods(api, "Tables", [
      "openDocument", "Undo", "Redo", "asc_Copy", "asc_Cut", "asc_Paste",
      "asc_addAutoFilter", "asc_applyAutoFilter", "asc_clearFilter",
      "asc_getChartData", "asc_addChartSpace", "asc_addTextArt", "asc_addShapeOnSheet",
      "asc_setCellBold", "asc_setCellItalic", "asc_setCellUnderline", "asc_setCellAlign",
      "asc_setCellFormat", "asc_setZoom", "asc_getZoom",
      "asc_EditSelectAll", "asc_sortCells", "asc_mergeCells", "asc_freezePane",
      "asc_showRows", "SetDocumentModified", "isDocumentModified",
    ]);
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
    // BinaryFileWriter expects the data model (wbModel), NOT the view (wb).
    const model = this.#api?.wbModel;
    if (!model) throw new Error("Workbook model is not loaded.");
    const writer = new window.AscCommonExcel.BinaryFileWriter(model);
    return writer.Write(true).slice();
  }

  markSaved() {
    this.#api?.SetDocumentModified?.(false);
    this.setModified(false);
  }

  getSheets() {
    try {
      const api = this.#api;
      if (api?.asc_getWorksheetsCount && api?.asc_getWorksheetName) {
        const count = api.asc_getWorksheetsCount();
        const active = api.asc_getActiveWorksheetIndex?.() ?? 0;
        const list = [];
        for (let i = 0; i < count; i += 1) {
          list.push({ index: i, name: api.asc_getWorksheetName(i) || `Sheet ${i + 1}`, active: i === active });
        }
        if (list.length) return list;
      }
      const sheets = api?.wb?.aWorksheets || [];
      return sheets.map((ws, i) => ({ index: i, name: ws?.getName?.() || `Sheet ${i + 1}`, active: i === 0 }));
    } catch (err) {
      console.error("[Tables] getSheets failed:", err);
      return [{ index: 0, name: "Sheet 1", active: true }];
    }
  }

  selectSheet(index) { tryEngine(this, "Tables.selectSheet", () => this.#api?.asc_showWorksheet?.(index)); }
  addSheet(name) {
    try {
      const api = this.#api;
      if (!api) return null;
      const count = this.getSheets().length;
      const targetName = name || `Sheet ${count + 1}`;
      // Use direct local creation to avoid collaborative lock latency; append at end so Sheet 1 | 2 | 3 stay ordered.
      if (api._addWorksheetsWithoutLock && api.wbModel) {
        api._addWorksheetsWithoutLock([targetName], count);
      } else {
        api.asc_addWorksheet?.(targetName);
      }
      const sheets = this.getSheets();
      this.dispatchEvent(new CustomEvent("sheets-changed", { detail: sheets }));
      return sheets;
    } catch (err) {
      console.error("[Tables] addSheet failed:", err);
      return null;
    }
  }
  renameSheet(name) { tryEngine(this, "Tables.renameSheet", () => { if (name) this.#api?.asc_renameWorksheet?.(name); }); }
  deleteActiveSheet() {
    tryEngine(this, "Tables.deleteActiveSheet", () => {
      const id = this.#api?.asc_getActiveWorksheetId?.();
      if (id !== undefined) this.#api?.asc_deleteWorksheet?.([id]);
    });
  }
  copy() { tryEngine(this, "Tables.copy", () => this.#api?.asc_Copy?.()); }
  cut() { tryEngine(this, "Tables.cut", () => this.#api?.asc_Cut?.()); }
  paste() { tryEngine(this, "Tables.paste", () => this.#api?.asc_Paste?.()); }
  toggleAutoFilter() {
    try {
      this.#api?.asc_addAutoFilter?.();
      this.#api?.wb?.getWorksheet?.()?.draw?.();
    } catch (err) {
      console.error("[Tables] toggleAutoFilter failed:", err);
    }
  }
  clearFilters() {
    try {
      this.#api?.asc_clearFilter?.();
      const ws = this.#api?.wb?.getWorksheet?.();
      const model = ws?.model;
      if (model) {
        const rowCount = Math.max(1, model.getRowsCount?.() ?? 1);
        this.#api?.asc_showRows?.(0, rowCount - 1);
      }
      this.dispatchEvent(new CustomEvent("engine-notice", { detail: "Filters cleared." }));
    } catch (err) {
      console.error("[Tables] clearFilters failed:", err);
    }
  }
  reapplyFilter() {
    try {
      this.#api?.asc_reapplyAutoFilter?.();
      this.#api?.wb?.getWorksheet?.()?.draw?.();
    } catch (err) {
      console.error("[Tables] reapplyFilter failed:", err);
    }
  }
  getSheetColumns() {
    try {
      const ws = this.#api?.wb?.getWorksheet?.();
      const model = ws?.model;
      if (!model) return [];
      const colCount = model.getColsCount?.() ?? 6;
      const maxCol = Math.min(25, Math.max(3, colCount - 1));
      const cols = [];
      for (let c = 0; c <= maxCol; c += 1) {
        const letter = this.#colToLetter(c);
        let label = "";
        try {
          label = String(ws._getVisibleCell?.(c, 0)?.getValueForEdit?.(true) ?? model.getRange3?.(0, c, 0, c)?.getText?.() ?? "").trim();
        } catch (err) {
          console.warn("[Tables] column header read failed:", err);
        }
        cols.push({ index: c, letter, label: label || `Column ${letter}` });
      }
      return cols;
    } catch (err) {
      console.error("[Tables] getSheetColumns failed:", err);
      return [{ index: 0, letter: "A", label: "Column A" }];
    }
  }
  #colToLetter(col) {
    let n = col + 1;
    let out = "";
    while (n > 0) {
      const r = (n - 1) % 26;
      out = String.fromCharCode(65 + r) + out;
      n = Math.floor((n - 1) / 26);
    }
    return out;
  }
  #letterToCol(letters) {
    let col = 0;
    const upper = String(letters || "").toUpperCase();
    for (let i = 0; i < upper.length; i += 1) {
      col = col * 26 + (upper.charCodeAt(i) - 64);
    }
    return col - 1;
  }
  #formatRef(r1, c1, r2 = r1, c2 = c1) {
    const start = `${this.#colToLetter(c1)}${r1 + 1}`;
    return r1 === r2 && c1 === c2 ? start : `${start}:${this.#colToLetter(c2)}${r2 + 1}`;
  }
  getSelectionSnapshot(info) {
    try {
      const api = this.#api;
      const cellInfo = info || api?.asc_getCellInfo?.();
      const ws = api?.wb?.getWorksheet?.();
      const sr = ws?.model?.selectionRange;
      const last = sr?.getLast?.();
      const active = sr?.activeCell;
      const ref = last
        ? this.#formatRef(last.r1, last.c1, last.r2, last.c2)
        : active
          ? this.#formatRef(active.row, active.col)
          : "A1";
      let text = cellInfo?.text ?? "";
      if (!text && active && ws?._getVisibleCell) {
        try {
          text = ws._getVisibleCell(active.col, active.row)?.getValueForEdit?.(true) ?? "";
        } catch (err) {
          console.warn("[Tables] cell text read failed:", err);
        }
      }
      return { ref, text: String(text), raw: cellInfo };
    } catch (err) {
      console.warn("[Tables] getSelectionSnapshot failed:", err);
      return { ref: "A1", text: "", raw: info };
    }
  }
  selectRef(refStr) {
    try {
      const match = String(refStr || "").trim().toUpperCase().match(/^([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?$/);
      if (!match) return false;
      const c1 = Math.max(0, this.#letterToCol(match[1]));
      const r1 = Math.max(0, parseInt(match[2], 10) - 1);
      const c2 = match[3] ? Math.max(0, this.#letterToCol(match[3])) : c1;
      const r2 = match[4] ? Math.max(0, parseInt(match[4], 10) - 1) : r1;
      const ws = this.#api?.wb?.getWorksheet?.();
      const sr = ws?.model?.selectionRange;
      if (!sr) return false;
      ws.cleanSelection?.();
      sr.activeCell.row = Math.min(r1, r2);
      sr.activeCell.col = Math.min(c1, c2);
      const last = sr.getLast?.();
      last?.assign?.(Math.min(c1, c2), Math.min(r1, r2), Math.max(c1, c2), Math.max(r1, r2));
      ws._drawSelection?.();
      ws._updateSelectionNameAndInfo?.();
      this.dispatchEvent(new CustomEvent("selection-info", { detail: this.getSelectionSnapshot() }));
      return true;
    } catch (err) {
      console.error("[Tables] selectRef failed:", err);
      return false;
    }
  }
  selectAll() {
    try {
      this.#api?.asc_EditSelectAll?.();
      this.dispatchEvent(new CustomEvent("selection-info", { detail: this.getSelectionSnapshot() }));
    } catch (err) {
      console.error("[Tables] selectAll failed:", err);
    }
  }
  selectRow() {
    try {
      this.#api?.wb?.getWorksheet?.()?._selectRowsByRange?.();
      this.dispatchEvent(new CustomEvent("selection-info", { detail: this.getSelectionSnapshot() }));
    } catch (err) {
      console.error("[Tables] selectRow failed:", err);
    }
  }
  selectColumn() {
    try {
      this.#api?.wb?.getWorksheet?.()?._selectColumnsByRange?.();
      this.dispatchEvent(new CustomEvent("selection-info", { detail: this.getSelectionSnapshot() }));
    } catch (err) {
      console.error("[Tables] selectColumn failed:", err);
    }
  }
  selectTable() {
    try {
      const ws = this.#api?.wb?.getWorksheet?.();
      if (!ws) return;
      if (ws._selectAllByRange) {
        ws._selectAllByRange();
      } else {
        this.#api?.asc_EditSelectAll?.();
      }
      this.dispatchEvent(new CustomEvent("selection-info", { detail: this.getSelectionSnapshot() }));
    } catch (err) {
      console.error("[Tables] selectTable failed:", err);
    }
  }
  clearSelection() {
    tryEngine(this, "Tables.clearSelection", () => this.#api?.asc_cleanSelection?.());
  }
  setCellValue(value) {
    try {
      const api = this.#api;
      const ws = api?.wb?.getWorksheet?.();
      if (!ws) return;
      ws.setSelectionInfo?.("value", value);
      api.wb?.restoreFocus?.();
      ws.draw?.();
      this.dispatchEvent(new CustomEvent("selection-info", { detail: this.getSelectionSnapshot() }));
    } catch (err) {
      console.error("[Tables] setCellValue failed:", err);
    }
  }
  insertFormula(fnName) {
    try {
      const api = this.#api;
      if (!api) return;
      const clean = String(fnName || "").replace(/^=/, "").replace(/\(.*$/, "").toUpperCase();
      if (!clean) return;
      if (api.asc_insertInCell) {
        api.asc_insertInCell(clean, 1, false);
      } else {
        this.setCellValue(`=${clean}()`);
      }
    } catch (err) {
      console.error("[Tables] insertFormula failed:", err);
    }
  }
  getFormulasCatalog() {
    try {
      const raw = this.#api?.asc_getFormulasInfo?.();
      if (Array.isArray(raw) && raw.length) return raw;
    } catch (err) {
      console.warn("[Tables] getFormulasCatalog failed:", err);
    }
    return [];
  }
  applyQuickFilter({ colIndex = 0, operator = "contains", value = "", hasHeader = true }) {
    try {
      const api = this.#api;
      const ws = api?.wb?.getWorksheet?.();
      const model = ws?.model;
      const sr = model?.selectionRange;
      if (!api || !ws || !model || !sr) return { shown: 0, hidden: 0 };
      const startRow = hasHeader ? 1 : 0;
      const rowCount = model.getRowsCount?.() ?? 0;
      const lastRow = Math.min(5000, rowCount - 1);
      if (lastRow < startRow) {
        this.dispatchEvent(new CustomEvent("engine-notice", { detail: "No data rows found to filter." }));
        return { shown: 0, hidden: 0 };
      }
      // Save current selection so we can restore it after calling native show/hideRows.
      const prev = sr.getLast?.();
      const saved = prev ? { c1: prev.c1, r1: prev.r1, c2: prev.c2, r2: prev.r2 } : null;
      const savedActive = { row: sr.activeCell.row, col: sr.activeCell.col };

      // First unhide all data rows so re-filtering always evaluates the full table.
      api.asc_showRows?.(startRow, lastRow);

      const needle = String(value ?? "").trim().toLowerCase();
      const needleNum = Number(String(value ?? "").replace(/[$,%\s,]/g, ""));
      const hideRows = [];
      let shown = 0;
      for (let r = startRow; r <= lastRow; r += 1) {
        let rawText = "";
        try {
          rawText = String(ws._getVisibleCell?.(colIndex, r)?.getValueForEdit?.(true) ?? model.getRange3?.(r, colIndex, r, colIndex)?.getText?.() ?? "").trim();
        } catch (err) {
          console.warn("[Tables] filter cell read failed:", err);
        }
        const low = rawText.toLowerCase();
        const cellNum = Number(rawText.replace(/[$,%\s,]/g, ""));
        let match = true;
        if (operator === "contains") match = !needle || low.includes(needle);
        else if (operator === "not_contains") match = !needle || !low.includes(needle);
        else if (operator === "equals") match = low === needle || (rawText !== "" && Number.isFinite(needleNum) && Number.isFinite(cellNum) && cellNum === needleNum);
        else if (operator === "not_equals") match = low !== needle;
        else if (operator === "gt") match = rawText !== "" && Number.isFinite(cellNum) && Number.isFinite(needleNum) && cellNum > needleNum;
        else if (operator === "gte") match = rawText !== "" && Number.isFinite(cellNum) && Number.isFinite(needleNum) && cellNum >= needleNum;
        else if (operator === "lt") match = rawText !== "" && Number.isFinite(cellNum) && Number.isFinite(needleNum) && cellNum < needleNum;
        else if (operator === "lte") match = rawText !== "" && Number.isFinite(cellNum) && Number.isFinite(needleNum) && cellNum <= needleNum;
        else if (operator === "blank") match = rawText === "";
        else if (operator === "not_blank") match = rawText !== "";
        if (match) shown += 1;
        else hideRows.push(r);
      }

      // Collapse contiguous hidden rows into ranges and hide via native changeWorksheet("hideRows").
      let i = 0;
      while (i < hideRows.length) {
        const start = hideRows[i];
        let end = start;
        while (i + 1 < hideRows.length && hideRows[i + 1] === end + 1) {
          i += 1;
          end = hideRows[i];
        }
        ws.cleanSelection?.();
        sr.activeCell.row = start;
        sr.activeCell.col = 0;
        sr.getLast?.()?.assign?.(0, start, 0, end);
        ws.changeWorksheet?.("hideRows");
        i += 1;
      }

      if (saved) {
        ws.cleanSelection?.();
        sr.activeCell.row = savedActive.row;
        sr.activeCell.col = savedActive.col;
        sr.getLast?.()?.assign?.(saved.c1, saved.r1, saved.c2, saved.r2);
        ws._drawSelection?.();
      }
      this.dispatchEvent(new CustomEvent("engine-notice", { detail: `Filter applied: ${shown} shown, ${hideRows.length} hidden.` }));
      return { shown, hidden: hideRows.length };
    } catch (err) {
      console.error("[Tables] applyQuickFilter failed:", err);
      this.dispatchEvent(new CustomEvent("engine-notice", { detail: "Could not apply filter rule." }));
      return { shown: 0, hidden: 0 };
    }
  }
  sortColumn(colIndex, direction = "asc", hasHeader = true) {
    try {
      const api = this.#api;
      const ws = api?.wb?.getWorksheet?.();
      if (!api || !ws) return;
      const sr = ws.model?.selectionRange;
      const last = sr?.getLast?.();
      const isSingleCell = !last || (last.r1 === last.r2 && last.c1 === last.c2);
      if (sr && isSingleCell) {
        // Expand single-cell selection to the contiguous table range before sorting.
        const rowCount = ws.model?.getRowsCount?.() ?? 0;
        const colCount = ws.model?.getColsCount?.() ?? 0;
        if (rowCount > 1 && colCount > 0) {
          const targetCol = Number.isInteger(colIndex) ? colIndex : (sr.activeCell?.col ?? 0);
          ws.cleanSelection?.();
          sr.activeCell.row = hasHeader ? 1 : 0;
          sr.activeCell.col = targetCol;
          sr.getLast?.()?.assign?.(0, 0, colCount - 1, rowCount - 1);
          ws._drawSelection?.();
        }
      }
      if (sr && Number.isInteger(colIndex)) {
        sr.activeCell.col = colIndex;
      }
      const sortOpts = window.Asc?.c_oAscSortOptions;
      const type = direction === "desc" ? (sortOpts?.Descending ?? 2) : (sortOpts?.Ascending ?? 1);
      api.asc_sortCells?.({ type, guessHeader: Boolean(hasHeader) });
      ws.draw?.();
      this.dispatchEvent(new CustomEvent("engine-notice", { detail: `Sorted ${direction === "desc" ? "Z → A" : "A → Z"}.` }));
    } catch (err) {
      console.error("[Tables] sortColumn failed:", err);
    }
  }
  insertRows() {
    try {
      const opt = window.Asc?.c_oAscInsertOptions?.InsertRows ?? 4;
      this.#api?.asc_insertCells?.(opt);
    } catch (err) { console.error("[Tables] insertRows failed:", err); }
  }
  deleteRows() {
    try {
      const opt = window.Asc?.c_oAscDeleteOptions?.DeleteRows ?? 4;
      this.#api?.asc_deleteCells?.(opt);
    } catch (err) { console.error("[Tables] deleteRows failed:", err); }
  }
  insertColumns() {
    try {
      const opt = window.Asc?.c_oAscInsertOptions?.InsertColumns ?? 3;
      this.#api?.asc_insertCells?.(opt);
    } catch (err) { console.error("[Tables] insertColumns failed:", err); }
  }
  deleteColumns() {
    try {
      const opt = window.Asc?.c_oAscDeleteOptions?.DeleteColumns ?? 3;
      this.#api?.asc_deleteCells?.(opt);
    } catch (err) { console.error("[Tables] deleteColumns failed:", err); }
  }
  mergeCells(mode = "center") {
    try {
      const m = window.Asc?.c_oAscMergeOptions;
      const val = mode === "none" ? (m?.None ?? 0)
        : mode === "merge" ? (m?.Merge ?? 1)
          : mode === "across" ? (m?.MergeAcross ?? 3)
            : (m?.MergeCenter ?? 2);
      this.#api?.asc_mergeCells?.(val);
    } catch (err) { console.error("[Tables] mergeCells failed:", err); }
  }
  setWrapText(wrapped = true) {
    try { this.#api?.asc_setCellTextWrap?.(Boolean(wrapped)); }
    catch (err) { console.error("[Tables] setWrapText failed:", err); }
  }
  freezePane(mode = "row") {
    try {
      const f = window.Asc?.c_oAscFrozenPaneAddType;
      if (mode === "none") this.#api?.asc_freezePane?.(null, 0, 0);
      else if (mode === "col") this.#api?.asc_freezePane?.(f?.firstCol ?? 2);
      else this.#api?.asc_freezePane?.(f?.firstRow ?? 1);
      this.dispatchEvent(new CustomEvent("engine-notice", {
        detail: mode === "none" ? "Panes unfrozen." : mode === "col" ? "Header column frozen." : "Header row frozen.",
      }));
    } catch (err) { console.error("[Tables] freezePane failed:", err); }
  }
  removeDuplicates() {
    try {
      const api = this.#api;
      const props = api?.asc_getRemoveDuplicates?.(true);
      if (props) {
        api.asc_setRemoveDuplicates?.(props, false);
        this.dispatchEvent(new CustomEvent("engine-notice", { detail: "Duplicate rows removed." }));
      } else {
        this.dispatchEvent(new CustomEvent("engine-notice", { detail: "Select a table range with rows to remove duplicates." }));
      }
    } catch (err) {
      console.error("[Tables] removeDuplicates failed:", err);
      this.dispatchEvent(new CustomEvent("engine-notice", { detail: "Could not remove duplicates." }));
    }
  }
  applyNativeAutoFilter(filterObj) {
    try {
      const filtersType = window.Asc?.c_oAscAutoFilterTypes?.Filters ?? 4;
      const inner = filterObj?.asc_getFilterObj?.() ?? filterObj?.filter;
      // Columns with no prior filter arrive with type = None (5); FilterColumn.createFilter ignores None.
      if (inner) {
        if (typeof inner.asc_setType === "function") inner.asc_setType(filtersType);
        else inner.type = filtersType;
      }
      this.#api?.asc_applyAutoFilter?.(filterObj);
      this.#api?.wb?.getWorksheet?.()?.draw?.();
    } catch (err) {
      console.error("[Tables] applyNativeAutoFilter failed:", err);
    }
  }
  clearAutoFilterColumn(cellId, displayName) {
    try {
      this.#api?.asc_clearFilterColumn?.(cellId, displayName);
      this.#api?.wb?.getWorksheet?.()?.draw?.();
    } catch (err) {
      console.error("[Tables] clearAutoFilterColumn failed:", err);
    }
  }
  isEditingCell() {
    try {
      return Boolean(this.#api?.asc_getCellEditMode?.());
    } catch (err) {
      console.warn("[Tables] isEditingCell check failed:", err);
      return false;
    }
  }
  enableKeys() {
    tryEngine(this, "Tables.enableKeys", () => this.#api?.asc_enableKeyEvents?.(true));
  }
  clearContents() {
    try {
      const api = this.#api;
      const ws = api?.wb?.getWorksheet?.();
      if (!api || !ws) return;
      if (ws.objectRender?.selectedGraphicObjectsExists?.()) {
        api.asc_Remove?.();
        return;
      }
      const cleanText = window.Asc?.c_oAscCleanOptions?.Text ?? 1;
      if (typeof ws.emptySelection === "function") {
        ws.emptySelection(cleanText);
      } else {
        api.asc_emptyCells?.(cleanText);
      }
      ws.draw?.();
      this.dispatchEvent(new CustomEvent("selection-info", { detail: this.getSelectionSnapshot() }));
    } catch (err) {
      console.error("[Tables] clearContents failed:", err);
    }
  }
  recalculate() {
    try {
      this.#api?.asc_calculate?.();
      this.dispatchEvent(new CustomEvent("engine-notice", { detail: "Formulas recalculated." }));
    } catch (err) { console.error("[Tables] recalculate failed:", err); }
  }
  setDataFormat(key, decimals = 2) {
    const d = Math.max(0, Math.min(10, Math.round(Number(decimals) || 0)));
    const dec = d > 0 ? `.${"0".repeat(d)}` : "";
    const formats = {
      auto: "General",
      number: `#,##0${dec}`,
      currency: `$#,##0${dec}`,
      percent: `0${dec}%`,
      scientific: `0${dec}E+00`,
      date: "yyyy-mm-dd",
      text: "@",
    };
    const fmt = formats[key];
    if (!fmt) return;
    try {
      this.#api?.asc_setCellFormat?.(fmt);
    } catch (err) {
      console.error("[Tables] setDataFormat failed:", err);
    }
  }
  insertCells() { tryEngine(this, "Tables.insertCells", () => this.#api?.asc_insertCells?.()); }
  deleteCells() { tryEngine(this, "Tables.deleteCells", () => this.#api?.asc_deleteCells?.()); }
  onContextMenuShow() { tryEngine(this, "Tables.ctxShow", () => this.#api?.asc_OnShowContextMenu?.()); }
  onContextMenuHide() { tryEngine(this, "Tables.ctxHide", () => this.#api?.asc_OnHideContextMenu?.()); }

  setDisplayGridlines(value) { tryEngine(this, "Tables.gridlines", () => this.#api?.asc_setDisplayGridlines?.(Boolean(value))); }
  setDisplayHeadings(value) { tryEngine(this, "Tables.headings", () => this.#api?.asc_setDisplayHeadings?.(Boolean(value))); }
  setShowFormulas(value) { tryEngine(this, "Tables.showFormulas", () => this.#api?.asc_setShowFormulas?.(Boolean(value))); }
  setShowZeros(value) { tryEngine(this, "Tables.showZeros", () => this.#api?.asc_setShowZeros?.(Boolean(value))); }
  setSkin(mode = "light") {
    const skin = mode === "dark" ? "theme-dark" : "theme-light";
    tryEngine(this, "Tables.setSkin", () => this.#api?.asc_setSkin?.(skin));
  }
  sortSelection() { this.sortColumn(undefined, "asc", true); }
  setZoom(scale) {
    try {
      const num = Number(scale);
      if (!Number.isFinite(num) || num <= 0) return;
      const factor = num > 5 ? num / 100 : num;
      this.#api?.asc_setZoom?.(Math.max(0.25, Math.min(4, factor)));
    } catch (err) {
      console.error("[Tables] setZoom failed:", err);
    }
  }
  insertTable() {
    try {
      this.#api?.asc_addAutoFilter?.();
    } catch (err) {
      console.error("[Tables] insertTable failed:", err);
      this.dispatchEvent(new CustomEvent("engine-notice", { detail: "Select cells with data to convert into a table." }));
    }
  }
  insertChart() {
    try {
      const api = this.#api;
      if (!api) return;
      // c_oAscChartTypeSettings.barNormal = 0. getChartData returns CChartSpace[] or numeric error code or null.
      const chartType = window.Asc?.c_oAscChartTypeSettings?.barNormal ?? 0;
      let chartList = api.asc_getChartData?.(chartType);
      if (!Array.isArray(chartList) || !chartList.length) {
        const rec = api.asc_getRecommendedChartData?.();
        if (Array.isArray(rec) && rec.length) chartList = rec;
      }
      const chartSpace = Array.isArray(chartList) ? chartList[0] : null;
      if (chartSpace && api.asc_addChartSpace) {
        api.asc_addChartSpace(chartSpace);
        return;
      }
      this.dispatchEvent(new CustomEvent("engine-notice", { detail: "Select a cell range with data first to insert a chart." }));
    } catch (err) {
      console.error("[Tables] insertChart failed:", err);
      this.dispatchEvent(new CustomEvent("engine-notice", { detail: "Could not insert chart for the current selection." }));
    }
  }
  insertTextBox() {
    try {
      this.#api?.asc_addTextArt?.(0);
    } catch (err) {
      console.error("[Tables] insertTextBox failed:", err);
    }
  }
  insertShape(preset = "rect") {
    try {
      this.#api?.asc_addShapeOnSheet?.(preset);
    } catch (err) {
      console.error("[Tables] insertShape failed:", err);
    }
  }
  insertImage() {
    try {
      this.#api?.asc_showImageFileDialog?.();
    } catch (err) {
      console.error("[Tables] insertImage failed:", err);
    }
  }
  insertComment(text) {
    try {
      const msg = typeof text === "string" && text.trim() ? text.trim() : window.prompt("Add a comment:");
      if (!msg) return;
      const api = this.#api;
      const CommentCtor = window.Asc?.asc_CCommentData;
      if (!api?.asc_addComment || !CommentCtor) return;
      const comment = new CommentCtor();
      const active = api.asc_getActiveCell?.() || api.wb?.getWorksheet?.()?.model?.selectionRange?.activeCell || { row: 0, col: 0 };
      comment.asc_putRow?.(active.row ?? 0);
      comment.asc_putCol?.(active.col ?? 0);
      comment.asc_putText?.(msg);
      comment.asc_putUserName?.("Local user");
      comment.asc_putUserId?.("local");
      comment.asc_putDocumentFlag?.(false);
      api.asc_addComment(comment);
    } catch (err) {
      console.error("[Tables] insertComment failed:", err);
    }
  }
  clearFormatting() {
    try {
      const api = this.#api;
      if (!api) return;
      api.asc_setCellBold?.(false);
      api.asc_setCellItalic?.(false);
      api.asc_setCellUnderline?.(false);
      api.asc_setCellStrikeout?.(false);
      api.asc_setCellBackgroundColor?.(null);
      api.asc_setCellFormat?.("General");
    } catch (err) {
      console.error("[Tables] clearFormatting failed:", err);
    }
  }
  zoomIn() {
    try {
      const cur = Number(this.#api?.asc_getZoom?.());
      const base = Number.isFinite(cur) && cur > 0 ? cur : 1;
      const next = Math.min(4, Math.round((base + 0.15) * 100) / 100);
      this.#api?.asc_setZoom?.(next);
    } catch (err) {
      console.error("[Tables] zoomIn failed:", err);
    }
  }
  zoomOut() {
    try {
      const cur = Number(this.#api?.asc_getZoom?.());
      const base = Number.isFinite(cur) && cur > 0 ? cur : 1;
      const next = Math.max(0.25, Math.round((base - 0.15) * 100) / 100);
      this.#api?.asc_setZoom?.(next);
    } catch (err) {
      console.error("[Tables] zoomOut failed:", err);
    }
  }
  zoomReset() {
    try {
      this.#api?.asc_setZoom?.(1);
    } catch (err) {
      console.error("[Tables] zoomReset failed:", err);
    }
  }
  setBold(v) {
    try {
      this.#api?.asc_setCellBold?.(Boolean(v));
      this.updateSelection({ bold: Boolean(v) });
    } catch (err) {
      console.error("[Tables] setBold failed:", err);
    }
  }
  toggleBold() {
    const info = this.#api?.asc_getCellInfo?.();
    const cur = Boolean(info?.bold ?? info?.b ?? this.selection.bold);
    this.setBold(!cur);
  }
  setItalic(v) {
    try {
      this.#api?.asc_setCellItalic?.(Boolean(v));
      this.updateSelection({ italic: Boolean(v) });
    } catch (err) {
      console.error("[Tables] setItalic failed:", err);
    }
  }
  toggleItalic() {
    const info = this.#api?.asc_getCellInfo?.();
    const cur = Boolean(info?.italic ?? info?.i ?? this.selection.italic);
    this.setItalic(!cur);
  }
  setUnderline(v) {
    try {
      this.#api?.asc_setCellUnderline?.(Boolean(v));
      this.updateSelection({ underline: Boolean(v) });
    } catch (err) {
      console.error("[Tables] setUnderline failed:", err);
    }
  }
  toggleUnderline() {
    const info = this.#api?.asc_getCellInfo?.();
    const cur = Boolean(info?.underline ?? info?.u ?? this.selection.underline);
    this.setUnderline(!cur);
  }
  setAlign(mode) {
    try {
      // AscCommon: align_Right = 0, align_Left = 1, align_Center = 2
      const map = { right: 0, left: 1, center: 2 };
      const val = window.AscCommon
        ? { right: window.AscCommon.align_Right, left: window.AscCommon.align_Left, center: window.AscCommon.align_Center }[mode]
        : map[mode];
      this.#api?.asc_setCellAlign?.(val ?? map[mode] ?? 1);
    } catch (err) {
      console.error("[Tables] setAlign failed:", err);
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
