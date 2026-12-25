// Semantic token constants mirrored from tokens.css for JS consumers and tests.

export const THEMES = Object.freeze(["system", "light", "dark"]);

export const APP_ACCENTS = Object.freeze({
  write: { light: "#0a66d6", dark: "#4c9dff" },
  stage: { light: "#b86a00", dark: "#f5a623" },
  tables: { light: "#1f7a44", dark: "#4cd080" },
});

export const LAYOUT_TOKENS = Object.freeze({
  toolbarHeight: 52,
  toolbarHeightCompact: 44,
  navigatorWidth: 216,
  navigatorMinWidth: 160,
  navigatorMaxWidth: 320,
  inspectorWidth: 280,
  controlHeight: 28,
  controlHeightTouch: 36,
});

export const PALETTE = Object.freeze({
  light: {
    workspace: "#e9e9ec",
    panel: "#f6f6f7",
    pageSurface: "#ffffff",
    text: "#1d1d1f",
    textSecondary: "#5f6066",
    hairline: "#d8d8dd",
    accent: "#0a66d6",
  },
  dark: {
    workspace: "#1b1b1e",
    panel: "#242427",
    pageSurface: "#ffffff",
    text: "#f2f2f4",
    textSecondary: "#a6a6ad",
    hairline: "#3a3a40",
    accent: "#4c9dff",
  },
});

export function resolveTheme(theme = "system") {
  if (theme === "dark" || theme === "light") return theme;
  return globalThis.matchMedia?.("(prefers-color-scheme: dark)")?.matches ? "dark" : "light";
}

export function applyTheme(theme = "system", doc = globalThis.document) {
  const normalized = THEMES.includes(theme) ? theme : "system";
  doc?.documentElement?.setAttribute("data-theme", normalized);
  return normalized;
}

export function applyAppAccent(app = "write", doc = globalThis.document) {
  const normalized = Object.hasOwn(APP_ACCENTS, app) ? app : "write";
  doc?.documentElement?.setAttribute("data-app", normalized);
  return normalized;
}
