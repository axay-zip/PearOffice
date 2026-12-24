// Loads and searches the declarative command registry.
import { validateCapabilityMap } from "./validate.mjs";

export { validateCapabilityMap, KNOWN_SURFACES, KNOWN_TIERS } from "./validate.mjs";

let cachedCommands = null;

export async function loadCommands() {
  if (cachedCommands) return cachedCommands;
  // Works both in Node (ESM file import) and browser (fetch relative to package root).
  if (typeof globalThis.fetch === "function" && typeof globalThis.window !== "undefined") {
    const response = await fetch(new URL("./commands.json", import.meta.url));
    cachedCommands = await response.json();
  } else {
    const { readFile } = await import("node:fs/promises");
    cachedCommands = JSON.parse(await readFile(new URL("./commands.json", import.meta.url), "utf8"));
  }
  return cachedCommands;
}

export function searchCommands(commands, query, { app = "write" } = {}) {
  const q = String(query || "").trim().toLowerCase();
  const scoped = commands.filter((cmd) => cmd.app === app);
  if (!q) return scoped;
  return scoped
    .map((cmd) => {
      const label = (cmd.label || "").toLowerCase();
      const terms = (cmd.searchTerms || []).map((t) => t.toLowerCase());
      let score = 0;
      if (label === q) score = 100;
      else if (label.startsWith(q)) score = 80;
      else if (label.includes(q)) score = 60;
      else if (terms.some((t) => t === q)) score = 50;
      else if (terms.some((t) => t.startsWith(q))) score = 40;
      else if (terms.some((t) => t.includes(q))) score = 20;
      else if (cmd.engineCommand.toLowerCase().includes(q)) score = 10;
      return { cmd, score };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || a.cmd.label.localeCompare(b.cmd.label))
    .map((item) => item.cmd);
}
