// Shared PearOffice Settings / Preferences dialog (Ctrl+,).
// Tucks Appearance (Match System / Light / Dark), Editor defaults, and Version/Update info
// out of the top App Menu so the menu stays compact and never clips vertically.
import { applyTheme, THEMES } from "/packages/ui-tokens/index.mjs";

const STORAGE_KEY = "pearoffice.settings";

export const DEFAULT_SETTINGS = Object.freeze({
  theme: "system",
  defaultZoom: 100,
  showRulers: false,
  showHeadings: true,
  showGridlines: true,
  showFormulas: false,
  showZeros: true,
});

export function loadSettings() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    const legacyTheme = localStorage.getItem("pearoffice.theme");
    return {
      ...DEFAULT_SETTINGS,
      ...(legacyTheme && THEMES.includes(legacyTheme) ? { theme: legacyTheme } : {}),
      ...raw,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(patch) {
  const next = { ...loadSettings(), ...patch };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  if (patch.theme) {
    localStorage.setItem("pearoffice.theme", next.theme);
  }
  return next;
}

let cachedVersion = null;
async function fetchAppVersion() {
  if (cachedVersion) return cachedVersion;
  try {
    const r = await fetch("/__health");
    if (r.ok) {
      const data = await r.json();
      if (data?.version) {
        cachedVersion = String(data.version);
        return cachedVersion;
      }
    }
  } catch {
    // Offline fallback if health endpoint is unreachable.
  }
  return "0.2.0";
}

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "className") node.className = v;
    else if (k === "textContent") node.textContent = v;
    else if (k.startsWith("on") && typeof v === "function") {
      node.addEventListener(k.slice(2).toLowerCase(), v);
    } else if (v !== undefined && v !== null) {
      node.setAttribute(k, String(v));
    }
  }
  for (const c of children) if (c != null) node.append(c);
  return node;
}

/**
 * Installs a shared Settings dialog and Ctrl+, shortcut for Write, Stage, or Tables.
 * Returns { open(), close() }.
 */
export function mountSettingsDialog({
  app = "write",
  appName = "PearOffice",
  getTheme,
  setTheme,
  onSettingsChange,
  openAbout,
}) {
  let dialog = document.getElementById("settings-dialog");
  if (!dialog) {
    dialog = el("dialog", {
      id: "settings-dialog",
      className: "modal-dialog settings-dialog",
      "aria-labelledby": "settings-title",
    });
    document.body.append(dialog);
  }

  let activeTab = "appearance";

  function render() {
    const settings = loadSettings();
    const currentTheme = getTheme ? getTheme() : settings.theme;
    dialog.innerHTML = "";

    const header = el("div", { className: "settings-header" },
      el("h2", { id: "settings-title", textContent: `${appName} Settings` }),
      el("button", {
        type: "button",
        className: "btn subtle",
        textContent: "Done",
        onClick: () => dialog.close(),
      }),
    );

    const tabs = [
      { id: "appearance", label: "Appearance" },
      { id: "editor", label: "Editor" },
      { id: "general", label: "Version & Updates" },
    ];
    const tabBar = el("div", { className: "segmented settings-tabs", role: "tablist" },
      ...tabs.map((t) => el("button", {
        type: "button",
        role: "tab",
        "aria-selected": String(t.id === activeTab),
        textContent: t.label,
        onClick: () => { activeTab = t.id; render(); },
      })),
    );

    const body = el("div", { className: "settings-body" });

    if (activeTab === "appearance") {
      const themeGroup = el("div", { className: "settings-row" },
        el("div", { className: "settings-label-block" },
          el("div", { className: "settings-label", textContent: "Theme" }),
          el("div", { className: "settings-desc", textContent: "Changes window chrome and canvas surround. Document pages stay crisp white." }),
        ),
        el("div", { className: "segmented settings-theme-seg", role: "group", "aria-label": "Theme" },
          ...[
            { id: "system", label: "System" },
            { id: "light", label: "Light" },
            { id: "dark", label: "Dark" },
          ].map((opt) => el("button", {
            type: "button",
            "aria-selected": String(currentTheme === opt.id),
            textContent: opt.label,
            onClick: () => {
              const applied = applyTheme(opt.id);
              saveSettings({ theme: applied });
              setTheme?.(applied);
              render();
            },
          })),
        ),
      );
      body.append(themeGroup);
    } else if (activeTab === "editor") {
      const zoomSelect = el("select", {
        className: "select-input settings-select",
        "aria-label": "Default zoom",
        onChange: (e) => {
          const val = Number(e.target.value);
          const next = saveSettings({ defaultZoom: val });
          onSettingsChange?.(next, { defaultZoom: val });
        },
      }, ...[75, 100, 115, 125, 150].map((pct) => {
        const opt = el("option", { value: String(pct), textContent: `${pct}%` });
        if (Number(settings.defaultZoom) === pct) opt.selected = true;
        return opt;
      }));

      body.append(
        el("div", { className: "settings-row" },
          el("div", { className: "settings-label-block" },
            el("div", { className: "settings-label", textContent: "Default zoom" }),
            el("div", { className: "settings-desc", textContent: "Applied when opening a document." }),
          ),
          zoomSelect,
        ),
      );

      if (app === "write") {
        const cb = el("input", {
          type: "checkbox",
          onChange: (e) => {
            const next = saveSettings({ showRulers: e.target.checked });
            onSettingsChange?.(next, { showRulers: e.target.checked });
          },
        });
        cb.checked = Boolean(settings.showRulers);
        body.append(
          el("label", { className: "settings-check-row" },
            cb,
            el("span", {},
              el("strong", { textContent: "Show rulers" }),
              el("span", { className: "settings-desc", textContent: "Display page rulers in Write." }),
            ),
          ),
        );
      }

      if (app === "tables") {
        const makeToggle = (key, title, desc) => {
          const cb = el("input", {
            type: "checkbox",
            onChange: (e) => {
              const next = saveSettings({ [key]: e.target.checked });
              onSettingsChange?.(next, { [key]: e.target.checked });
            },
          });
          cb.checked = Boolean(settings[key]);
          return el("label", { className: "settings-check-row" },
            cb,
            el("span", {},
              el("strong", { textContent: title }),
              el("span", { className: "settings-desc", textContent: desc }),
            ),
          );
        };
        body.append(
          makeToggle("showHeadings", "Show row & column headings", "Display A, B, C and 1, 2, 3 headers."),
          makeToggle("showGridlines", "Show grid lines", "Toggle subtle sheet grid lines."),
          makeToggle("showFormulas", "Show formulas", "Display formulas instead of calculated values."),
          makeToggle("showZeros", "Show zero values", "Display 0 in zero-valued cells."),
        );
      }

      body.append(
        el("div", { className: "settings-row" },
          el("div", { className: "settings-label-block" },
            el("div", { className: "settings-label", textContent: "Reset preferences" }),
            el("div", { className: "settings-desc", textContent: "Restore default theme and editor options." }),
          ),
          el("button", {
            type: "button",
            className: "btn",
            textContent: "Reset",
            onClick: () => {
              localStorage.removeItem(STORAGE_KEY);
              const next = saveSettings(DEFAULT_SETTINGS);
              setTheme?.(DEFAULT_SETTINGS.theme);
              onSettingsChange?.(next, DEFAULT_SETTINGS);
              render();
            },
          }),
        ),
      );
    } else {
      const versionBadge = el("span", { className: "settings-version-badge", textContent: "Loading…" });
      fetchAppVersion().then((v) => { versionBadge.textContent = `v${v}`; });
      body.append(
        el("div", { className: "settings-row" },
          el("div", { className: "settings-label-block" },
            el("div", { className: "settings-label", textContent: "Installed version" }),
            el("div", { className: "settings-desc", textContent: "Local-first offline desktop suite (Tauri v2 + ONLYOFFICE engine)." }),
          ),
          versionBadge,
        ),
        el("div", { className: "settings-row" },
          el("div", { className: "settings-label-block" },
            el("div", { className: "settings-label", textContent: "In-place updates" }),
            el("div", { className: "settings-desc", textContent: "Run a newer PearOffice-Setup installer to automatically replace old app files while keeping your preferences." }),
          ),
        ),
        el("div", { className: "settings-row" },
          el("div", { className: "settings-label-block" },
            el("div", { className: "settings-label", textContent: "Licences & attribution" }),
            el("div", { className: "settings-desc", textContent: "MIT app code + ONLYOFFICE sdkjs / x2t (AGPLv3)." }),
          ),
          el("button", {
            type: "button",
            className: "btn",
            textContent: "About & Licences…",
            onClick: () => { dialog.close(); openAbout?.(); },
          }),
        ),
      );
    }

    dialog.append(header, tabBar, body);
  }

  function open(tab = "appearance") {
    activeTab = tab;
    render();
    if (!dialog.open) dialog.showModal();
  }

  function close() {
    if (dialog.open) dialog.close();
  }

  // Click backdrop to close.
  dialog.addEventListener("click", (e) => {
    if (e.target === dialog) close();
  });

  // Ctrl+, opens Settings across all apps.
  window.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key === ",") {
      e.preventDefault();
      open(activeTab);
    }
  });

  return { open, close, getVersion: fetchAppVersion };
}
