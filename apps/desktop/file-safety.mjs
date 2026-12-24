// File safety primitives (Section 10.1):
// - Atomic writes (write to temp file, verify bytes, rename over target)
// - External change detection via mtime/size fingerprint
// - Recovery draft storage (separate from the user's original file)
import { randomUUID } from "node:crypto";
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";

/**
 * Writes data to a sibling temp file, verifies the written size, then atomically replaces target.
 * Leaves the original file untouched if writing fails.
 */
export async function atomicWriteFile(targetPath, data) {
  const bytes = Buffer.isBuffer(data) ? data : Buffer.from(data);
  const dir = dirname(targetPath);
  await mkdir(dir, { recursive: true });
  const tempPath = join(dir, `.${basename(targetPath)}.${randomUUID()}.tmp`);
  try {
    await writeFile(tempPath, bytes);
    const info = await stat(tempPath);
    if (info.size !== bytes.length) {
      throw new Error(`Temp file verification failed: expected ${bytes.length} bytes, got ${info.size}`);
    }
    await rename(tempPath, targetPath);
    return { size: info.size, mtimeMs: (await stat(targetPath)).mtimeMs };
  } catch (error) {
    await rm(tempPath, { force: true }).catch(() => {});
    throw error;
  }
}

/**
 * Captures a lightweight fingerprint so we can detect external edits on disk before overwriting.
 */
export async function captureFileFingerprint(filePath) {
  const info = await stat(filePath);
  return { size: info.size, mtimeMs: info.mtimeMs };
}

export async function hasFileChangedExternally(filePath, expectedFingerprint) {
  if (!expectedFingerprint) return false;
  try {
    const current = await captureFileFingerprint(filePath);
    return current.size !== expectedFingerprint.size || current.mtimeMs !== expectedFingerprint.mtimeMs;
  } catch {
    return true;
  }
}

/**
 * Stores a recovery draft inside draftDir without modifying the user's original document.
 */
export async function writeRecoveryDraft(draftDir, docId, name, data) {
  if (!/^[a-zA-Z0-9_-]+$/.test(docId)) throw new Error("Invalid document id for recovery draft");
  await mkdir(draftDir, { recursive: true });
  const draftPath = join(draftDir, `${docId}.draft`);
  const metaPath = join(draftDir, `${docId}.json`);
  await atomicWriteFile(draftPath, data);
  await atomicWriteFile(
    metaPath,
    JSON.stringify({ docId, name, updatedAt: new Date().toISOString() }, null, 2),
  );
  return draftPath;
}

export async function listRecoveryDrafts(draftDir) {
  const files = await readdir(draftDir).catch(() => []);
  const metas = [];
  for (const file of files) {
    if (!file.endsWith(".json")) continue;
    try {
      metas.push(JSON.parse(await readFile(join(draftDir, file), "utf8")));
    } catch {
      // Skip corrupt metadata rather than blocking recovery.
    }
  }
  return metas.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
}

export async function removeRecoveryDraft(draftDir, docId) {
  if (!/^[a-zA-Z0-9_-]+$/.test(docId)) return;
  await Promise.all([
    rm(join(draftDir, `${docId}.draft`), { force: true }),
    rm(join(draftDir, `${docId}.json`), { force: true }),
  ]);
}
