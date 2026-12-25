import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  atomicWriteFile,
  captureFileFingerprint,
  hasFileChangedExternally,
  listRecoveryDrafts,
  removeRecoveryDraft,
  writeRecoveryDraft,
} from "../packages/file-safety/file-safety.mjs";
import { IPC_CHANNELS, validateIpcPayload } from "../packages/file-safety/ipc-schema.mjs";

test("atomicWriteFile writes verified bytes and detects external edits", async () => {
  const dir = await mkdtemp(join(tmpdir(), "pearoffice-safety-"));
  try {
    const file = join(dir, "doc.docx");
    await atomicWriteFile(file, Buffer.from("version-1"));
    assert.equal(await readFile(file, "utf8"), "version-1");

    const fp = await captureFileFingerprint(file);
    assert.equal(await hasFileChangedExternally(file, fp), false);

    await atomicWriteFile(file, Buffer.from("version-2-longer"));
    assert.equal(await hasFileChangedExternally(file, fp), true);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("recovery drafts write, list, and clean up safely", async () => {
  const dir = await mkdtemp(join(tmpdir(), "pearoffice-drafts-"));
  try {
    await writeRecoveryDraft(dir, "doc-1", "Report.docx", Buffer.from("draft-bytes"));
    const drafts = await listRecoveryDrafts(dir);
    assert.equal(drafts.length, 1);
    assert.equal(drafts[0].name, "Report.docx");

    await removeRecoveryDraft(dir, "doc-1");
    assert.equal((await listRecoveryDrafts(dir)).length, 0);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("IPC schema validator enforces strict channel and payload rules", () => {
  assert.equal(validateIpcPayload(IPC_CHANNELS.SET_THEME, "dark").ok, true);
  assert.equal(validateIpcPayload(IPC_CHANNELS.SET_THEME, "neon").ok, false);
  assert.equal(validateIpcPayload(IPC_CHANNELS.SET_WINDOW_TITLE, "Report – Write").ok, true);
  assert.equal(validateIpcPayload(IPC_CHANNELS.SET_WINDOW_TITLE, 123).ok, false);
  assert.equal(validateIpcPayload("shell:exec", "calc.exe").ok, false);
});
