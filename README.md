# PearOffice

A calm, local-first desktop office suite inspired by the classic pre-2026 iWork aesthetic, built with a lightweight **Tauri v2 (Rust + WebView2)** shell over the offline **ONLYOFFICE `sdkjs` + `x2t`** engine (no Electron, no Docker, no cloud account, zero telemetry).

PearOffice ships three integrated apps sharing a unified frosted Light/Dark design system and Home Screen:

| App | File Format | Focus | Starter Templates |
|---|---|---|---|
| **PearOffice Write** | `.docx` | Word processing, styles, tables, charts, shapes, comments, footnotes | 18 original templates |
| **PearOffice Stage** | `.pptx` | Presentations, slide navigator, Light Table, transitions, Presenter View | 14 original themes |
| **PearOffice Tables** | `.xlsx` | Spreadsheets, Formula Bar (`fx`), Function Browser, Sort/Filter/Data ops, charts | 12 original formula-backed templates |

## Highlights

- **100% Local & Offline:** Documents stay on your computer. Strict CSP (`connect-src 'self'`) prevents network connections from the editor page and engine.
- **Unified Home Screen & App Switcher:** Frosted sidebar switching cleanly between **Write**, **Stage**, and **Tables**, category filters, live template search, and Light / Dark / Match System themes (pages stay crisp `#ffffff` in Dark Mode).
- **Consistent Menus, Settings & Shortcuts:**
  - Compact top App Menu (never clips vertically) & styled right-click context menus across all three apps.
  - Shared **Settings…** (`Ctrl+,`) dialog with **Appearance** (`System` / `Light` / `Dark` synced to the engine canvas via `asc_setSkin` while pages stay white), **Editor** defaults (default zoom, rulers, grid lines, headings, formulas, zeros), and **Version & Updates**.
  - Keyboard shortcuts: `Ctrl+Z` (Undo), `Ctrl+Y` / `Ctrl+Shift+Z` (Redo), `Ctrl+S` (Save a Copy), `Ctrl+O` (Open), `Ctrl+P` (Export as PDF / Print), `Ctrl+,` (Settings), `Ctrl+F` (Find in Write), `Ctrl+Shift+P` (Command Search in Write), `Delete` / `Backspace` (clear cells or remove selected shapes/charts in Tables), `F6` (pane cycling).
- **Tables Power Features:**
  - Live **Formula Bar (`fx`)** with editable cell/range jump box (e.g. `B2:B6`), live formula/value commit, and searchable 8-category **Function Browser** merged with the engine's formula catalog.
  - **In-grid AutoFilter `▼` popover** with `Sort A → Z` / `Z → A`, search, `Select All` / `Clear`, value checkboxes, `Apply`, and `Clear Filter`.
  - **Organize inspector:** header-aware `Sort`, rule-based `Filter` builder (10 operators, native row hiding/undo), and 15 `Data` operations (insert/delete rows & columns, merge/unmerge, wrap text, remove duplicates, freeze panes, recalculate, clear values/format, show formulas/zeros).
  - Live bottom quick-stats strip (`Sum`, `Average`, `Min`, `Max`, `Count`).
- **System Fonts:** Uses fonts already installed on your computer.
- **Fast Native Shell:** Tauri v2 (Rust + WebView2, ~7 MB binary) automatically starts and stops the local loopback host with no console window flash.

### Current Limits

- Password-protected files are not supported.
- Direct `x2t.exe` PDF export is unavailable without V8; use **Export as PDF / Print…** (`Ctrl+P`) to save PDFs via the native print dialog completely offline.
- Spell checking is off (no external dictionary service is used).
- Characters missing from a document's font may show as empty boxes.
- In Tables, toggling **Show grid lines** currently leaves faint grid lines visible on the canvas (known limitation pending live DevTools inspection), and Tables uses a classic single-grid spreadsheet model per sheet rather than a Numbers-style free multi-table canvas.
- Installer and full QA are currently Windows x64 only. Full Microsoft Office desktop round-trip testing and clean-VM install testing are still recommended before wide release.

## Windows Installer (End Users & Developers)

PearOffice includes a self-contained **Inno Setup 6** Windows installer (`npm run installer`) that bundles:

- `pearoffice-tauri.exe` (Tauri v2 native shell)
- Bundled `node.exe` runtime (end users do **not** need Node.js installed)
- Local server, UI, workspace packages, and `fflate`
- Offline ONLYOFFICE `sdkjs` (`word`, `slide`, `cell`, `common`)
- Self-built `x2t.exe` converter and DLLs
- `LICENSE`, `THIRD-PARTY-NOTICES.md`, `LICENSE-COMBINED.txt` (MIT + ONLYOFFICE AGPLv3 shown on the installer licence page), and `licenses/ONLYOFFICE-sdkjs-LICENSE.txt`

The installer runs per-user by default (`%LOCALAPPDATA%\Programs\PearOffice`, no admin UAC prompt required unless overridden), adds Start Menu & optional Desktop shortcuts, and registers a standard Windows uninstaller. Running a newer `PearOffice-Setup-X.Y.Z-win-x64.exe` performs an **in-place upgrade** (same `AppId`, closes running PearOffice, clears obsolete app directories, preserves user preferences, and updates the version displayed in **Settings → Version & Updates** and `GET /__health`).

### Building the Installer

Prerequisite: [Inno Setup 6](https://jrsoftware.org/isinfo.php) (`winget install JRSoftware.InnoSetup`), Rust toolchain, and built `vendor/sdkjs` + `vendor/converter` (see below).

```bash
npm run installer
```

Output: `dist/PearOffice-Setup-0.2.0-win-x64.exe` (version read automatically from `package.json`; ignored by Git). Pass `--rebuild-exe` to recompile `pearoffice-tauri.exe` before staging, or set `PEAROFFICE_VERSION` to override the version.

## Development Setup

### Requirements

- [Node.js](https://nodejs.org) 22.12 or later
- [Python](https://www.python.org) 3 (to build the `sdkjs` engine)
- [Git](https://git-scm.com)
- [Rust](https://rustup.rs) (to build the Tauri v2 desktop shell)
- The ONLYOFFICE `x2t` converter v10.0 (`npm run converter` on Windows with Visual Studio 2022 C++ Build Tools, or point `X2T_PATH` at an existing copy)

### Install & Build

```bash
npm ci
npm run engine
npm run converter
```

Copy `.env.example` to `.env` and set `X2T_PATH` to the full path of `vendor/converter/x2t.exe`.

### Run

```bash
npm start
```

Open `http://127.0.0.1:4870` (Write), `/stage` (Stage), or `/tables` (Tables). Press `Ctrl+C` to stop.

Or run the native Tauri shell directly from `apps/desktop-tauri/src-tauri/`:

```bash
cargo run --release
```

## Configuration

| Variable | Required | Purpose |
|---|---|---|
| `X2T_PATH` | Yes (auto-set by installed app) | Full path to the `x2t` converter |
| `PORT` | No | Local loopback port (default `4870`) |
| `FONT_DIRS` | No | Font folders separated by `;` on Windows or `:` elsewhere |
| `PYTHON` | No | Python command used by build scripts (default `python`) |
| `BUILD_JOBS` | No | Parallel jobs for `npm run converter` |

## Testing

```bash
npm test
```

Runs **38 automated tests** covering:

- Capability map validation & Office alias command search
- Engine adapter selection/transaction state
- Safe atomic file writes, recovery drafts, and IPC schema validation
- DOCX round-trip preservation (styles, italic, colour, tables, images, comments, tracked changes, footnotes, headers)
- Local host security (CSP, CSRF/Origin checks, Host validation, path traversal blocking, MIME types, `/__health`, token-protected `/__shutdown`, image upload validation, unknown template `404`s)
- Generation & `x2t` conversion of all **18 Write**, **14 Stage**, and **12 Tables** templates (44 total)
- Design tokens (Light/Dark theme, white page surface preservation)

## Repository Layout

| Path | Purpose |
|---|---|
| `apps/desktop-tauri/` | Primary Tauri v2 native desktop shell (Rust + WebView2) |
| `packages/file-safety/` | Atomic writes, recovery drafts, and IPC payload schema validators |
| `packages/ui-tokens/` | Semantic Light/Dark/System/Forced-Colors design tokens |
| `packages/ui-kit/` | Shared icons, frosted chrome CSS, App Menu, Context Menu, Settings Dialog, App Switcher |
| `packages/engine-adapter/` | Engine-agnostic adapter interface & selection model |
| `packages/engine-onlyoffice/` | ONLYOFFICE `sdkjs` adapters for Write, Stage, and Tables |
| `packages/templates/` | 44 original MIT templates + OOXML `.docx`/`.pptx`/`.xlsx` builders |
| `packages/capability-map/` | Mapped commands, Office aliases, and validator |
| `src/server/` | Local loopback host, `x2t` converter bridge, and font index |
| `src/web/` | Write (`index.html`/`app.js`), Stage (`stage.html`/`stage.js`), Tables (`tables.html`/`tables.js`) |
| `installer/` | Inno Setup 6 Windows installer script (`PearOffice.iss`) |
| `scripts/` | Engine, converter, sample, and installer build scripts |
| `tests/` | Automated Node test suite (`38` tests) |
| `converter/` | Build patches and stand-ins for omitted `x2t` components |
| `licenses/` | Third-party licence texts |
| `vendor/` | Engine and converter sources/builds (ignored by Git) |
| `dist/` | Staged bundle & compiled Windows installer (ignored by Git) |

## Licence

PearOffice's own code is licensed under the [MIT licence](LICENSE), except `converter/core.patch`, which modifies ONLYOFFICE's source under the same AGPL terms.

The bundled ONLYOFFICE `sdkjs` engine and `x2t` converter are licensed under the **GNU AGPL version 3 with additional terms**. When distributing PearOffice together with them, the AGPL applies to the combined work, including offering complete source code and keeping ONLYOFFICE attribution visible (**About and Licences**). See [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

PearOffice is not affiliated with or endorsed by Ascensio System SIA. ONLYOFFICE is its trademark.

## Acknowledgements

- [ONLYOFFICE sdkjs](https://github.com/ONLYOFFICE/sdkjs) — editing engine
- [ONLYOFFICE core](https://github.com/ONLYOFFICE/core) — `x2t` document converter
- [Tauri v2](https://tauri.app) — native desktop shell
- [Inno Setup](https://jrsoftware.org/isinfo.php) — Windows installer builder
- [jQuery](https://jquery.com) 3.7.1 (upgraded from `sdkjs`'s vendored 3.2.1 with SHA-256 verification) and [XRegExp](https://xregexp.com) — used inside `sdkjs`
- [fflate](https://github.com/101arrowz/fflate) — OOXML ZIP generation and test inspection
- [Node.js](https://nodejs.org) and [Python](https://www.python.org)
