// The only file that talks to the ONLYOFFICE engine. The rest of the interface uses this class.
// It drives the engine's own classes and does not load ONLYOFFICE's standard interface.

const ENGINE_ROOT = "/engine/";

function loadScript(src) {
  return new Promise((resolve, reject) => {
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

export class EngineAdapter extends EventTarget {
  #api;

  // Events: "ready", "bold" (detail: boolean), "can-undo", "can-redo", "engine-error", "stopped".
  async start(elementId) {
    window.AscCommon = { ...window.AscCommon, RELATIVE_SDKJS_PATH: ENGINE_ROOT };
    // The engine expects these to be loaded in this order.
    await loadScript("/engine-vendor/jquery.min.js");
    await loadScript("/engine-vendor/xregexp-all-min.js");
    await loadScript("/fonts.js");
    await loadScript(`${ENGINE_ROOT}word/sdk-all-min.js`);

    const api = new window.Asc.asc_docs_api({ "id-view": elementId });
    this.#api = api;
    const forward = (engineEvent, name) =>
      api.asc_registerCallback(engineEvent, (detail) => this.dispatchEvent(new CustomEvent(name, { detail })));
    forward("asc_onDocumentContentReady", "ready");
    forward("asc_onBold", "bold");
    forward("asc_onCanUndo", "can-undo");
    forward("asc_onCanRedo", "can-redo");
    forward("asc_onError", "engine-error");
    // The engine makes the document read-only after an unexpected error.
    forward("asc_onCoAuthoringDisconnect", "stopped");

    await waitFor(() => api.isLoadFullApi && api._isLoadedModules(), "Starting the editor");
    window.AscCommon.g_font_loader.fontFilesPath = "/fonts/";
    // Spelling normally relies on a separate service. Reporting no dictionaries turns it off.
    api.SpellCheckApi.checkDictionary = () => false;
  }

  async open({ id, name, media, data }) {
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

    AscCommon.g_oDocumentUrls.addUrls(
      Object.fromEntries(media.map((file) => [`media/${file}`, `/documents/${id}/media/${encodeURIComponent(file)}`])),
    );

    const file = new AscCommon.OpenFileResult();
    file.data = data;
    file.bSerFormat = AscCommon.checkStreamSignature(data, AscCommon.c_oSerFormat.Signature);
    const ready = new Promise((resolve, reject) => {
      this.addEventListener("ready", resolve, { once: true });
      this.addEventListener("engine-error", ({ detail }) => reject(new Error(`Editor error ${detail}`)), { once: true });
    });
    api.openDocument(file);
    // Normally sent by the collaboration server. There isn't one, so report that nothing is pending.
    api.asyncServerIdEndLoaded();
    await ready;
    api.asc_SetViewRulers(false);
    api.asc_enableKeyEvents(true);
  }

  // Returns the document in the engine's binary format, ready for conversion to DOCX.
  serialize() {
    const writer = new window.AscCommonWord.BinaryFileWriter(this.#api.WordControl.m_oLogicDocument);
    return writer.Write(true).slice();
  }

  setBold(value) { this.#api.put_TextPrBold(value); }
  undo() { this.#api.Undo(); }
  redo() { this.#api.Redo(); }
  resize() { this.#api?.Resize(); }
  get isModified() { return Boolean(this.#api?.isDocumentModify); }
  markSaved() { this.#api.SetUnchangedDocument(); }
}
