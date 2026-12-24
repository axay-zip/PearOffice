// Downloads the pinned ONLYOFFICE engine source and builds the document editor bundle.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPOSITORY = "https://github.com/ONLYOFFICE/sdkjs";
const TAG = "v10.0.0.176";
const COMMIT = "c1a29cc83824661d799711be14ef12b6125302f3";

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
