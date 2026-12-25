// Builds the self-contained PearOffice Windows installer using Inno Setup 6 (ISCC).
// Stages the release Tauri binary, Node.js runtime, server, UI, packages,
// fflate, licences, sdkjs (word/slide/cell/common), and x2t.exe into dist/stage/.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, rmSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const stageDir = join(root, "dist", "stage");
const outDir = join(root, "dist");
const tauriDir = join(root, "apps", "desktop-tauri", "src-tauri");
const exePath = join(tauriDir, "target", "release", "pearoffice-tauri.exe");
const iconPath = join(tauriDir, "icons", "icon.ico");
const issPath = join(root, "installer", "PearOffice.iss");
const version = process.env.PEAROFFICE_VERSION || "0.1.0";

function findIscc() {
  const candidates = [
    join(process.env.LOCALAPPDATA || "", "Programs", "Inno Setup 6", "ISCC.exe"),
    "C:\\Program Files (x86)\\Inno Setup 6\\ISCC.exe",
    "C:\\Program Files\\Inno Setup 6\\ISCC.exe",
  ];
  for (const path of candidates) {
    if (path && existsSync(path)) return path;
  }
  return null;
}

function mustExist(path, hint) {
  if (!existsSync(path)) {
    throw new Error(`Missing required file/directory: ${path}\n${hint}`);
  }
}

mustExist(join(root, "vendor", "converter", "x2t.exe"), "Run: npm run converter");
mustExist(join(root, "vendor", "sdkjs", "deploy", "sdkjs", "word"), "Run: npm run engine");
mustExist(join(root, "vendor", "sdkjs", "deploy", "sdkjs", "slide"), "Run: npm run engine");
mustExist(join(root, "vendor", "sdkjs", "deploy", "sdkjs", "cell"), "Run: npm run engine");
mustExist(join(root, "vendor", "sdkjs", "deploy", "sdkjs", "common"), "Run: npm run engine");

if (!existsSync(exePath) || process.argv.includes("--rebuild-exe")) {
  console.log("Building PearOffice release executable…");
  execFileSync("cargo", ["build", "--release"], { cwd: tauriDir, stdio: "inherit" });
}
mustExist(exePath, "Run: cargo build --release in apps/desktop-tauri/src-tauri");

const iscc = findIscc();
if (!iscc) {
  throw new Error("Inno Setup 6 (ISCC.exe) not found. Install with: winget install JRSoftware.InnoSetup");
}

console.log("Staging runtime payload into dist/stage/…");
rmSync(stageDir, { recursive: true, force: true });
mkdirSync(stageDir, { recursive: true });

const copy = (src, dest) => cpSync(src, dest, { recursive: true });

// Native shell & icon
copy(exePath, join(stageDir, "pearoffice-tauri.exe"));
copy(iconPath, join(stageDir, "icon.ico"));

// Bundled Node.js runtime (so end users need zero external installs)
mkdirSync(join(stageDir, "runtime"), { recursive: true });
copy(process.execPath, join(stageDir, "runtime", "node.exe"));

// Server, UI, workspace packages, runtime dependency, licences
copy(join(root, "src"), join(stageDir, "src"));
copy(join(root, "packages"), join(stageDir, "packages"));
mkdirSync(join(stageDir, "node_modules"), { recursive: true });
copy(join(root, "node_modules", "fflate"), join(stageDir, "node_modules", "fflate"));
copy(join(root, "licenses"), join(stageDir, "licenses"));
copy(join(root, "LICENSE"), join(stageDir, "LICENSE"));
copy(join(root, "THIRD-PARTY-NOTICES.md"), join(stageDir, "THIRD-PARTY-NOTICES.md"));
copy(join(root, "README.md"), join(stageDir, "README.md"));

// Offline ONLYOFFICE engine (word, slide, cell, common only — omit unused pdf bundle)
const sdkDst = join(stageDir, "vendor", "sdkjs", "deploy", "sdkjs");
mkdirSync(sdkDst, { recursive: true });
for (const product of ["word", "slide", "cell", "common"]) {
  copy(join(root, "vendor", "sdkjs", "deploy", "sdkjs", product), join(sdkDst, product));
}
copy(join(root, "vendor", "sdkjs", "vendor"), join(stageDir, "vendor", "sdkjs", "vendor"));

// Self-built x2t converter + runtime DLLs
copy(join(root, "vendor", "converter"), join(stageDir, "vendor", "converter"));

console.log("Compiling Inno Setup installer…");
execFileSync(
  iscc,
  [
    `/DAppVersion=${version}`,
    `/DStageDir=${stageDir}`,
    `/DOutputDir=${outDir}`,
    issPath,
  ],
  { stdio: "inherit" },
);

const installerPath = join(outDir, `PearOffice-Setup-${version}-win-x64.exe`);
mustExist(installerPath, "Inno Setup failed to produce installer executable.");
const sizeMB = (statSync(installerPath).size / (1024 * 1024)).toFixed(2);
console.log(`\nBuilt installer: ${installerPath} (${sizeMB} MB)`);
