// Electron main process with strict security baseline (Section 10.2).
// Launches the existing loopback local host and opens PearOffice Write in a sandboxed window.
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { app, BrowserWindow, dialog, ipcMain, nativeTheme } from "electron";
import { createApp } from "../../src/server/app.mjs";
import { loadConfig } from "../../src/server/config.mjs";
import { listRecoveryDrafts } from "./file-safety.mjs";
import { IPC_CHANNELS, validateIpcPayload } from "./ipc-schema.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, "..", "..");
if (existsSync(join(repoRoot, ".env"))) process.loadEnvFile(join(repoRoot, ".env"));

const draftDir = join(app.getPath("userData"), "recovery-drafts");
let localHost = null;
let localOrigin = "";

function registerIpc(channel, handler) {
  ipcMain.handle(channel, async (event, rawPayload) => {
    const check = validateIpcPayload(channel, rawPayload);
    if (!check.ok) throw new Error(check.error);
    return handler(event, check.value);
  });
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 760,
    minHeight: 520,
    backgroundColor: nativeTheme.shouldUseDarkColors ? "#1b1b1e" : "#e9e9ec",
    title: "PearOffice Write",
    titleBarStyle: process.platform === "darwin" ? "hiddenInset" : "default",
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(here, "preload.mjs"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      allowRunningInsecureContent: false,
    },
  });

  // Block navigation and popups outside our loopback origin.
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (event, url) => {
    if (!url.startsWith(localOrigin)) event.preventDefault();
  });

  win.loadURL(localOrigin);
  return win;
}

app.whenReady().then(async () => {
  const config = loadConfig();
  localHost = await createApp(config);
  localOrigin = await localHost.listen(0);

  registerIpc(IPC_CHANNELS.GET_APP_INFO, () => ({
    name: "PearOffice Write",
    version: app.getVersion(),
    shell: "electron",
  }));
  registerIpc(IPC_CHANNELS.SET_WINDOW_TITLE, (event, title) => {
    BrowserWindow.fromWebContents(event.sender)?.setTitle(title);
  });
  registerIpc(IPC_CHANNELS.SET_THEME, (_event, theme) => {
    nativeTheme.themeSource = theme;
  });
  registerIpc(IPC_CHANNELS.OPEN_FILE_DIALOG, async () => {
    const result = await dialog.showOpenDialog({
      properties: ["openFile"],
      filters: [{ name: "Word Documents", extensions: ["docx"] }],
    });
    return result.canceled ? null : result.filePaths[0];
  });
  registerIpc(IPC_CHANNELS.SAVE_FILE_DIALOG, async (_event, options) => {
    const result = await dialog.showSaveDialog({
      defaultPath: options.defaultName,
      filters: [{ name: "Word Documents", extensions: ["docx"] }],
    });
    return result.canceled ? null : result.filePath;
  });
  registerIpc(IPC_CHANNELS.LIST_DRAFTS, () => listRecoveryDrafts(draftDir));

  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", async () => {
  await localHost?.close();
  if (process.platform !== "darwin") app.quit();
});
