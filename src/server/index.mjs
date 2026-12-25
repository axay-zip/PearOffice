import { existsSync } from "node:fs";
import { readdir, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "./app.mjs";
import { loadConfig } from "./config.mjs";

if (existsSync(".env")) process.loadEnvFile(".env");

function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err?.code === "EPERM";
  }
}

// Clean up only orphaned temp folders from dead/crashed sessions.
// Never delete a folder whose owner PID is still running, even after 6+ hours.
async function cleanupStaleTempFolders() {
  const legacyMaxAgeMs = 24 * 60 * 60 * 1000;
  const now = Date.now();
  const base = tmpdir();
  const entries = await readdir(base).catch(() => []);
  for (const name of entries) {
    if (!name.startsWith("pearoffice-")) continue;
    const full = join(base, name);
    try {
      const info = await stat(full);
      if (!info.isDirectory()) continue;
      const pidText = await readFile(join(full, ".pearoffice-pid"), "utf8").catch(() => null);
      if (pidText !== null) {
        const ownerPid = Number.parseInt(pidText.trim(), 10);
        if (isPidAlive(ownerPid)) continue;
        await rm(full, { recursive: true, force: true });
      } else if (now - info.mtimeMs > legacyMaxAgeMs) {
        await rm(full, { recursive: true, force: true });
      }
    } catch {
      // Skip folders locked by another active instance.
    }
  }
}

await cleanupStaleTempFolders();

const config = loadConfig();
if (!existsSync(config.converterPath)) throw new Error("X2T_PATH does not point to an existing file.");
if (!existsSync(config.engineDir)) throw new Error("The engine has not been built. Run: npm run engine");

let app;
const shutdown = async () => {
  try {
    await app?.close();
  } finally {
    process.exit(0);
  }
};

app = await createApp({
  ...config,
  shutdownToken: process.env.PEAROFFICE_SHUTDOWN_TOKEN || "",
  onShutdown: shutdown,
});
console.log(`Ready at ${await app.listen(config.port)} with ${app.fontFamilies.length} font families`);

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, shutdown);
}
