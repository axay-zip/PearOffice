// Preload bridge with contextIsolation on and zero raw Node exposure.
import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("pearofficeShell", Object.freeze({
  getAppInfo: () => ipcRenderer.invoke("app:getInfo"),
  setWindowTitle: (title) => ipcRenderer.invoke("window:setTitle", title),
  setTheme: (theme) => ipcRenderer.invoke("window:setTheme", theme),
  openFileDialog: () => ipcRenderer.invoke("file:openDialog"),
  saveFileDialog: (options) => ipcRenderer.invoke("file:saveDialog", options),
  listDrafts: () => ipcRenderer.invoke("recovery:listDrafts"),
}));
