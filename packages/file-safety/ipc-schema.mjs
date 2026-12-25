// Strict allowlist schema validator for renderer <-> main IPC messages (Section 10.2).

export const IPC_CHANNELS = Object.freeze({
  GET_APP_INFO: "app:getInfo",
  OPEN_FILE_DIALOG: "file:openDialog",
  SAVE_FILE_DIALOG: "file:saveDialog",
  SET_WINDOW_TITLE: "window:setTitle",
  SET_THEME: "window:setTheme",
  LIST_DRAFTS: "recovery:listDrafts",
});

const THEMES = new Set(["system", "light", "dark"]);

export function validateIpcPayload(channel, payload) {
  switch (channel) {
    case IPC_CHANNELS.GET_APP_INFO:
    case IPC_CHANNELS.OPEN_FILE_DIALOG:
    case IPC_CHANNELS.LIST_DRAFTS:
      return { ok: true, value: undefined };

    case IPC_CHANNELS.SET_WINDOW_TITLE: {
      if (typeof payload !== "string" || payload.length > 260) {
        return { ok: false, error: "Title must be a string up to 260 characters" };
      }
      return { ok: true, value: payload };
    }

    case IPC_CHANNELS.SET_THEME: {
      if (!THEMES.has(payload)) {
        return { ok: false, error: "Theme must be system, light, or dark" };
      }
      return { ok: true, value: payload };
    }

    case IPC_CHANNELS.SAVE_FILE_DIALOG: {
      if (payload !== undefined && (typeof payload !== "object" || payload === null)) {
        return { ok: false, error: "Save dialog options must be an object" };
      }
      const defaultName = typeof payload?.defaultName === "string"
        ? payload.defaultName.slice(0, 200)
        : "Document.docx";
      return { ok: true, value: { defaultName } };
    }

    default:
      return { ok: false, error: `Unknown IPC channel: ${channel}` };
  }
}
