// Downloads the pinned ONLYOFFICE engine source and builds the document editor bundle.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPOSITORY = "https://github.com/ONLYOFFICE/sdkjs";
const TAG = "v10.0.0.176";
const COMMIT = "c1a29cc83824661d799711be14ef12b6125302f3";
const JQUERY_URL = "https://code.jquery.com/jquery-3.7.1.min.js";
const JQUERY_SHA256 = "fc9a93dd241f6b045cbff0481cf4e1901becd0e12fb45166a8f17f95823f0b1a";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const target = join(root, "vendor", "sdkjs");
if (existsSync(join(root, ".env"))) process.loadEnvFile(join(root, ".env"));
const run = (command, args, cwd = root) => execFileSync(command, args, { cwd, stdio: "inherit" });

if (!existsSync(target)) {
  mkdirSync(dirname(target), { recursive: true });
  run("git", [
    "-c", "core.longpaths=true", "-c", "core.autocrlf=false",
    "clone", "--depth", "1", "--branch", TAG, REPOSITORY, target,
  ]);
}

// A tag can be moved, so check the commit as well.
const actual = execFileSync("git", ["rev-parse", "HEAD"], { cwd: target, encoding: "utf8" }).trim();
if (actual !== COMMIT) {
  throw new Error(`Expected engine commit ${COMMIT} but found ${actual}. Remove vendor/sdkjs and try again.`);
}

run(process.env.PYTHON || "python", [
  "build/build.py", "--product", "word", "--product", "slide", "--product", "cell",
], target);

// Replace vendored jQuery 3.2.1 with SHA-256-verified jQuery 3.7.1 to patch legacy XSS/prototype issues.
const jqueryPath = join(target, "vendor", "jquery.min.js");
const currentHash = existsSync(jqueryPath)
  ? createHash("sha256").update(readFileSync(jqueryPath)).digest("hex")
  : "";
if (currentHash !== JQUERY_SHA256) {
  const res = await fetch(JQUERY_URL);
  if (!res.ok) throw new Error(`Failed to fetch jQuery 3.7.1: HTTP ${res.status}`);
  const bytes = Buffer.from(await res.arrayBuffer());
  const hash = createHash("sha256").update(bytes).digest("hex");
  if (hash !== JQUERY_SHA256) throw new Error(`jQuery SHA-256 mismatch: ${hash}`);
  writeFileSync(jqueryPath, bytes);
  console.log("Updated vendor/sdkjs/vendor/jquery.min.js to jQuery 3.7.1 (SHA-256 verified).");
}
