// Reads settings from environment variables. Nothing here is machine specific.
import { homedir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

function defaultFontDirs() {
  if (process.platform === "win32") {
    return [
      join(process.env.WINDIR || "C:/Windows", "Fonts"),
      join(process.env.LOCALAPPDATA || homedir(), "Microsoft", "Windows", "Fonts"),
    ];
  }
  if (process.platform === "darwin") {
    return ["/System/Library/Fonts", "/System/Library/Fonts/Supplemental", "/Library/Fonts"];
  }
  return ["/usr/share/fonts", "/usr/local/share/fonts", join(homedir(), ".local/share/fonts")];
}

export function loadConfig(env = process.env) {
  if (!env.X2T_PATH) {
    throw new Error("X2T_PATH is not set. Point it at the ONLYOFFICE x2t converter; see README.md.");
  }
  const port = Number(env.PORT || 4870);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error("PORT must be a valid port number.");
  return {
    port,
    converterPath: env.X2T_PATH,
    fontDirs: env.FONT_DIRS ? env.FONT_DIRS.split(delimiter).filter(Boolean) : defaultFontDirs(),
    engineDir: join(root, "vendor", "sdkjs", "deploy", "sdkjs"),
    engineVendorDir: join(root, "vendor", "sdkjs", "vendor"),
    webDir: join(root, "src", "web"),
    packagesDir: join(root, "packages"),
    licensesDir: join(root, "licenses"),
  };
}
