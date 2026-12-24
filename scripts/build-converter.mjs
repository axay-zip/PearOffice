// Builds ONLYOFFICE's x2t converter for 64-bit Windows from public source.
//
// Everything is downloaded as source, at a pinned version, into vendor/. Finished steps are
// skipped, so the script can be run again after a failure.
//
// Three parts that DOCX editing doesn't use are left out: the V8 JavaScript engine, HEIC
// images (libheif, x265) and file signing (OpenSSL). See converter/ for the stand-ins.
import { execFile, execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync, cpSync, createReadStream, createWriteStream, existsSync, mkdirSync,
  readFileSync, readdirSync, renameSync, writeFileSync,
} from "node:fs";
import { availableParallelism } from "node:os";
import { basename, dirname, join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const CORE_TAG = "v10.0.0.176";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const vendor = join(root, "vendor");
const core = join(vendor, "core");
const buildTools = join(vendor, "build_tools");
const thirdParty = join(core, "Common", "3dParty");
const sources = join(vendor, "converter-src");
const logs = join(vendor, "converter-logs");
const output = join(vendor, "converter");

if (process.platform !== "win32") throw new Error("This script only supports Windows.");
if (existsSync(join(root, ".env"))) process.loadEnvFile(join(root, ".env"));
const python = process.env.PYTHON || "python";
const workers = Number(process.env.BUILD_JOBS) || Math.max(1, Math.floor(availableParallelism() * 0.75));

// Git settings for every clone, including the ones ONLYOFFICE's own scripts make.
const gitEnv = {
  GIT_CONFIG_COUNT: "2",
  GIT_CONFIG_KEY_0: "core.longpaths", GIT_CONFIG_VALUE_0: "true",
  GIT_CONFIG_KEY_1: "core.autocrlf", GIT_CONFIG_VALUE_1: "false",
};

const GIT_SOURCES = [
  { url: "https://github.com/ONLYOFFICE/core", ref: CORE_TAG, commit: "76af764fcb777291098c73728044249b6893af6a", dir: core },
  { url: "https://github.com/ONLYOFFICE/build_tools", ref: CORE_TAG, commit: "8cccb383182f45f5171a7c6d62f49ebf37aab400", dir: buildTools },
  { url: "https://github.com/unicode-org/icu", ref: "release-74-2", commit: "2d029329c82c7792b985024b2bdab5fc7278fbc8", dir: join(sources, "icu") },
  { url: "https://github.com/hunspell/hyphen", commit: "fe407bbb325b27ebad75a198ca7c74c84388b582", dir: join(thirdParty, "hyphen", "hyphen") },
];

const ARCHIVES = [
  {
    url: "https://archives.boost.io/release/1.72.0/source/boost_1_72_0.tar.bz2",
    sha256: "59c9b274bc451cf91a9ba1dd2c7fdcaf5d60b1b3aa83f2c9fa143417cc660722",
    dir: join(sources, "boost_1_72_0"),
  },
  {
    url: "https://download.qt.io/archive/qt/5.15/5.15.2/submodules/qtbase-everywhere-src-5.15.2.tar.xz",
    sha256: "909fad2591ee367993a75d7e2ea50ad4db332f05e1c38dd7a5a274e156a4e0f8",
    dir: join(sources, "qtbase-everywhere-src-5.15.2"),
  },
];

// ONLYOFFICE's own scripts, which fetch these libraries at pinned commits and patch them.
const FETCH_SCRIPTS = [
  ["html", "fetch.py", "katana-parser"],
  ["md", "fetch.py", "md4c"],
  ["libxml", "fetch.py", "libxml2"],
  ["apple", "fetch.py", "libetonyek"],
  ["brotli", "make.py", "brotli"],
  ["harfbuzz", "make.py", "harfbuzz"],
];

// In dependency order.
const PROJECTS = [
  "Common/3dParty/cryptopp/project/cryptopp.pro",
  "Common/cfcpp/cfcpp.pro",
  "UnicodeConverter/UnicodeConverter.pro",
  "Common/kernel.pro",
  "Common/Network/network.pro",
  "OdfFile/Reader/Converter/StarMath2OOXML/StarMath2OOXML.pro",
  "DesktopEditor/graphics/pro/graphics.pro",
  "PdfFile/PdfFile.pro",
  "DjVuFile/DjVuFile.pro",
  "XpsFile/XpsFile.pro",
  "OFDFile/OFDFile.pro",
  "HtmlFile2/HtmlFile2.pro",
  "Fb2File/Fb2File.pro",
  "EpubFile/CEpubFile.pro",
  "HwpFile/HWPFile.pro",
  "Apple/IWork.pro",
  "DocxRenderer/DocxRenderer.pro",
  "OOXML/Projects/Linux/DocxFormatLib/DocxFormatLib.pro",
  "OOXML/Projects/Linux/PPTXFormatLib/PPTXFormatLib.pro",
  "OOXML/Projects/Linux/XlsbFormatLib/XlsbFormatLib.pro",
  "MsBinaryFile/Projects/DocFormatLib/Linux/DocFormatLib.pro",
  "MsBinaryFile/Projects/PPTFormatLib/Linux/PPTFormatLib.pro",
  "MsBinaryFile/Projects/XlsFormatLib/Linux/XlsFormatLib.pro",
  "MsBinaryFile/Projects/VbaFormatLib/Linux/VbaFormatLib.pro",
  "TxtFile/Projects/Linux/TxtXmlFormatLib.pro",
  "RtfFile/Projects/Linux/RtfFormatLib.pro",
  "OdfFile/Projects/Linux/OdfFormatLib.pro",
  "OOXML/Projects/Linux/BinDocument/BinDocument.pro",
].map((path) => join(core, path)).concat(
  join(root, "converter", "doctrenderer", "doctrenderer.pro"),
  join(root, "converter", "ooxmlsignature", "ooxmlsignature.pro"),
  join(core, "X2tConverter", "build", "Qt", "X2tConverter.pro"),
);

/** Runs a command, writing its output to a log file. */
function run(name, command, args, { cwd = root, env = {} } = {}) {
  return new Promise((resolve, reject) => {
    const file = join(logs, `${name}.log`);
    const log = createWriteStream(file);
    const child = spawn(command, args, { cwd, env: { ...process.env, ...gitEnv, ...env }, windowsHide: true });
    child.stdout.pipe(log, { end: false });
    child.stderr.pipe(log, { end: false });
    child.on("error", reject);
    child.on("close", (code) => {
      log.end();
      if (code === 0) resolve();
      else reject(new Error(`${name} failed. See ${file}`));
    });
  });
}

const step = (text) => console.log(text);

async function fetchGit({ url, ref, commit, dir }) {
  const name = `fetch-${basename(dir)}`;
  if (!existsSync(dir)) {
    step(`Downloading ${url}`);
    await run(name, "git", ["clone", ...(ref ? ["--depth", "1", "--branch", ref] : []), url, dir]);
    if (!ref) await run(name, "git", ["checkout", "--quiet", commit], { cwd: dir });
  }
  const actual = execFileSync("git", ["rev-parse", "HEAD"], { cwd: dir, encoding: "utf8" }).trim();
  if (actual !== commit) throw new Error(`Expected ${url} at ${commit} but found ${actual} in ${dir}.`);
}

async function fetchArchive({ url, sha256, dir }) {
  if (existsSync(dir)) return;
  const file = join(sources, basename(url));
  if (!existsSync(file)) {
    step(`Downloading ${url}`);
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url} returned ${response.status}.`);
    await pipeline(Readable.fromWeb(response.body), createWriteStream(file));
  }
  const hash = createHash("sha256");
  await pipeline(createReadStream(file), hash);
  if (hash.digest("hex") !== sha256) throw new Error(`${file} doesn't match its published checksum.`);

  // Extract to one side first, so an interrupted run isn't mistaken for a finished one.
  const partial = `${dir}.partial`;
  mkdirSync(partial, { recursive: true });
  const tar = join(process.env.SystemRoot, "System32", "tar.exe");
  await run(`extract-${basename(dir)}`, tar, ["-xf", file, "-C", partial]);
  renameSync(join(partial, basename(dir)), dir);
}

async function fetchWithScript([name, script, result]) {
  const cwd = join(thirdParty, name);
  if (existsSync(join(cwd, result))) return;
  step(`Downloading ${name} libraries`);
  await run(`fetch-${name}`, python, [script], { cwd });
}

function applyPatch() {
  const patch = join(root, "converter", "core.patch");
  const git = (...args) => execFileSync("git", ["apply", "--ignore-whitespace", ...args, patch], { cwd: core, stdio: "pipe" });
  try {
    git("--reverse", "--check");
  } catch {
    git();
  }
}

/** Returns the environment that Visual Studio's 64-bit command prompt would have. */
function visualStudioEnvironment() {
  const installer = join(process.env["ProgramFiles(x86)"], "Microsoft Visual Studio", "Installer");
  const path = execFileSync(join(installer, "vswhere.exe"), [
    "-latest", "-products", "*", "-requires", "Microsoft.VisualStudio.Component.VC.Tools.x86.x64",
    "-property", "installationPath",
  ], { encoding: "utf8" }).trim();
  if (!path) throw new Error("Install Visual Studio 2022 with the C++ desktop tools first.");

  const setup = join(path, "VC", "Auxiliary", "Build", "vcvars64.bat");
  const text = execFileSync("cmd.exe", ["/d", "/s", "/c", `"call "${setup}" >nul 2>&1 && set"`], {
    encoding: "utf8", windowsVerbatimArguments: true,
  });
  const env = {};
  for (const line of text.split(/\r?\n/)) {
    const at = line.indexOf("=");
    if (at > 0) env[line.slice(0, at)] = line.slice(at + 1);
  }
  return env;
}

async function buildQmake() {
  const dir = join(sources, "qt-build");
  const qmake = join(dir, "bin", "qmake.exe");
  if (existsSync(qmake) && existsSync(join(dir, "mkspecs", "qconfig.pri"))) return qmake;
  step("Building qmake");
  mkdirSync(dir, { recursive: true });
  await run("qmake", "cmd.exe", ["/d", "/c", join(sources, "qtbase-everywhere-src-5.15.2", "configure.bat"),
    "-opensource", "-confirm-license", "-release", "-platform", "win32-msvc", "-no-gui", "-no-opengl",
    "-no-openssl", "-no-feature-sql", "-nomake", "examples", "-nomake", "tests", "-nomake", "tools",
  ], { cwd: dir });
  return qmake;
}

async function buildIcu() {
  const icu = join(sources, "icu", "icu4c");
  const target = join(thirdParty, "icu", "win_64", "build");
  if (!existsSync(join(thirdParty, "icu", "icu", "include"))) {
    cpSync(join(icu, "source", "common", "unicode"), join(thirdParty, "icu", "icu", "include", "unicode"), { recursive: true });
  }
  if (existsSync(join(target, "icuuc.lib"))) return;
  step("Building ICU");
  await run("icu", "MSBuild.exe", ["allinone.sln", "/t:common;makedata", "/p:Configuration=Release", "/p:Platform=x64",
    "/p:PlatformToolset=v143", "/p:SkipUWP=true", "/m:4", "/v:m", "/nologo",
  ], { cwd: join(icu, "source", "allinone") });
  mkdirSync(target, { recursive: true });
  for (const file of ["icudt74.dll", "icuuc74.dll"]) copyFileSync(join(icu, "bin64", file), join(target, file));
  for (const file of ["icudt.lib", "icuuc.lib"]) copyFileSync(join(icu, "lib64", file), join(target, file));
}

async function buildBoost() {
  const source = join(sources, "boost_1_72_0");
  const target = join(thirdParty, "boost", "build", "win_64");
  mkdirSync(join(target, "lib"), { recursive: true });
  if (!existsSync(join(target, "include", "boost"))) {
    cpSync(join(source, "boost"), join(target, "include", "boost"), { recursive: true });
  }
  const libraries = { filesystem: "src", date_time: "src/gregorian", regex: "src", system: "src" };
  await Promise.all(Object.entries(libraries).map(async ([name, folder]) => {
    // Boost 1.72 calls every compiler from Visual Studio 2019 onwards "vc142".
    const library = join(target, "lib", `libboost_${name}-vc142-mt-x64-1_72.lib`);
    if (existsSync(library)) return;
    step(`Building Boost ${name}`);
    const objects = join(sources, "boost-obj", name);
    mkdirSync(objects, { recursive: true });
    const files = readdirSync(join(source, "libs", name, folder)).filter((file) => file.endsWith(".cpp"));
    await run(`boost-${name}`, "cl.exe", ["/nologo", "/c", "/MD", "/O2", "/EHsc", "/MP2", "/W0", "/DNDEBUG",
      "/DBOOST_ALL_NO_LIB", "/DBOOST_FILESYSTEM_STATIC_LINK=1", "/DBOOST_SYSTEM_STATIC_LINK=1",
      "/D_SILENCE_ALL_CXX17_DEPRECATION_WARNINGS", `/I${source}`,
      ...files.map((file) => join(source, "libs", name, folder, file)),
    ], { cwd: objects });
    await run(`boost-${name}-lib`, "lib.exe", ["/nologo", `/out:${library}`,
      ...files.map((file) => file.replace(/\.cpp$/, ".obj")),
    ], { cwd: objects });
  }));
}

/** Reads a list such as OBJECTS from a generated Makefile. */
function makefileList(text, name) {
  const match = text.match(new RegExp(`^${name}\\s*=((?:.*\\\\\\r?\\n)*.*)$`, "m"));
  return match ? match[1].replace(/\\\r?\n/g, " ").trim().split(/\s+/).filter(Boolean) : [];
}

async function buildProject(qmake, project) {
  const name = basename(project, ".pro");
  const cwd = dirname(project);
  const done = join(sources, "done", name);
  if (existsSync(done)) return;

  const makefile = `Makefile.${name}.win_64`;
  const env = {
    CORE_ROOT_DIR: core.replaceAll("\\", "/"),
    CONVERTER_OBJECTS_DIR: join(sources, "obj").replaceAll("\\", "/"),
    DEST_MAKEFILE_NAME: `./${makefile}`,
  };
  await run(`${name}-qmake`, qmake, ["-nocache", project, "CONFIG+=no_heif no_local_ipc"], { cwd, env });

  // nmake compiles one file at a time, so give each worker its own share of the files.
  const objects = makefileList(readFileSync(join(cwd, makefile), "utf8"), "OBJECTS");
  step(`Building ${name} (${objects.length} files)`);
  const nmake = (label, targets) => run(label, "nmake.exe", ["/nologo", "/f", makefile, ...targets], { cwd, env });

  // The first file also creates the output folders and any precompiled header.
  await nmake(`${name}-first`, objects.splice(0, 1));
  const size = Math.min(12, Math.max(1, Math.ceil(objects.length / workers / 4)));
  let part = 0;
  await Promise.all(Array.from({ length: workers }, async () => {
    while (objects.length) await nmake(`${name}-${++part}`, objects.splice(0, size));
  }));
  await nmake(`${name}-link`, []);

  mkdirSync(dirname(done), { recursive: true });
  writeFileSync(done, "");
}

async function collect() {
  const built = join(core, "build");
  mkdirSync(output, { recursive: true });
  copyFileSync(join(built, "bin", "win_64", "x2t.exe"), join(output, "x2t.exe"));
  const libraries = join(built, "lib", "win_64");
  for (const file of readdirSync(libraries).filter((name) => name.endsWith(".dll"))) {
    copyFileSync(join(libraries, file), join(output, file));
  }
  for (const file of ["icudt74.dll", "icuuc74.dll"]) {
    copyFileSync(join(thirdParty, "icu", "win_64", "build", file), join(output, file));
  }
  // Prints its version and usage when run without arguments.
  const { stdout } = await promisify(execFile)(join(output, "x2t.exe"), []).catch((error) => error);
  step(stdout.split(/\r?\n/).filter(Boolean)[1]?.trim() ?? "x2t gave no version.");
}

mkdirSync(logs, { recursive: true });
mkdirSync(sources, { recursive: true });
await Promise.all(GIT_SOURCES.slice(0, 2).map(fetchGit));
await Promise.all([
  ...GIT_SOURCES.slice(2).map(fetchGit),
  ...ARCHIVES.map(fetchArchive),
  ...FETCH_SCRIPTS.map(fetchWithScript),
]);
applyPatch();

// Windows treats "Path" and "PATH" as one variable, but a plain object doesn't.
const developer = visualStudioEnvironment();
for (const key of Object.keys(process.env)) delete process.env[key];
Object.assign(process.env, developer);

const [qmake] = await Promise.all([buildQmake(), buildIcu(), buildBoost()]);
for (const project of PROJECTS) await buildProject(qmake, project);
await collect();
step(`Done. Set X2T_PATH to ${join(output, "x2t.exe")}`);
