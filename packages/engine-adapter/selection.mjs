// Canonical SelectionContext schema that drives the contextual Format/Document inspector.

export const SELECTION_KINDS = Object.freeze([
  "none",
  "text",
  "shape-text",
  "shape",
  "image",
  "table",
  "cell",
  "chart",
  "multi-same",
  "multi-mixed",
  "slide",
]);

/**
 * Returns the inspector tabs specified by Section 4.2 for a given selection kind.
 * @param {string} kind
 * @returns {string[]}
 */
export function tabsForSelection(kind) {
  switch (kind) {
    case "text":
      return ["style", "layout", "more"];
    case "shape-text":
      return ["style", "text", "arrange"];
    case "shape":
      return ["style", "text", "arrange"];
    case "image":
      return ["style", "image", "arrange"];
    case "table":
    case "cell":
      return ["table", "cell", "text", "arrange"];
    case "chart":
      return ["chart", "axis", "series", "arrange"];
    case "multi-mixed":
      return ["style", "arrange"];
    case "slide":
      return ["slide"];
    default:
      return ["sheet"];
  }
}

/**
 * Creates a normalized default SelectionContext for Write body text.
 */
export function createDefaultSelection(overrides = {}) {
  return {
    kind: "text",
    count: 1,
    hasTextSelection: false,
    selectedText: "",
    paragraphStyle: "Body",
    styleOverridden: false,
    fontFamily: "Segoe UI",
    fontSizePt: 11,
    bold: false,
    italic: false,
    underline: false,
    strike: false,
    textColor: "#1d1d1f",
    highlightColor: "",
    align: "left",
    lineSpacing: 1.15,
    listType: "none",
    indentLeftPt: 0,
    canUndo: false,
    canRedo: false,
    mixed: {},
    ...overrides,
  };
}

/**
 * Merges a partial selection update and reports whether any inspector-visible field changed.
 */
export function mergeSelection(current, patch = {}) {
  const next = {
    ...current,
    ...patch,
    mixed: { ...(current?.mixed ?? {}), ...(patch?.mixed ?? {}) },
  };
  let changed = false;
  for (const key of Object.keys(next)) {
    if (key === "mixed") {
      if (JSON.stringify(current?.mixed ?? {}) !== JSON.stringify(next.mixed)) changed = true;
    } else if (current?.[key] !== next[key]) {
      changed = true;
    }
  }
  return { next, changed };
}
