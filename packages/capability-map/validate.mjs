// Validates the declarative command registry against Section 5 rules.

export const KNOWN_TIERS = new Set(["exact", "fallback", "other"]);

export const KNOWN_SURFACES = new Set([
  "toolbar.left",
  "toolbar.center",
  "toolbar.right",
  "menu.file",
  "menu.edit",
  "menu.insert",
  "menu.format",
  "menu.arrange",
  "menu.view",
  "menu.window",
  "menu.help",
  "menu.other",
  "inspector.format.style",
  "inspector.format.layout",
  "inspector.format.more",
  "inspector.format.text",
  "inspector.format.image",
  "inspector.format.table",
  "inspector.format.cell",
  "inspector.format.arrange",
  "inspector.document",
]);

export function validateCapabilityMap(entries, { maxOtherRatio = 0.15 } = {}) {
  const errors = [];
  const seen = new Set();
  const byApp = new Map();

  for (const [index, entry] of entries.entries()) {
    const label = entry?.engineCommand || `entry[${index}]`;
    if (!entry?.engineCommand) errors.push(`${label}: missing engineCommand`);
    if (seen.has(`${entry.app}:${entry.engineCommand}`)) errors.push(`${label}: duplicate command for ${entry.app}`);
    seen.add(`${entry.app}:${entry.engineCommand}`);

    if (!KNOWN_TIERS.has(entry.tier)) errors.push(`${label}: invalid tier "${entry.tier}"`);
    if (!KNOWN_SURFACES.has(entry.targetSurface)) errors.push(`${label}: unknown targetSurface "${entry.targetSurface}"`);
    if (entry.tier === "fallback" && !entry.reason) errors.push(`${label}: fallback must explain reason`);
    if (entry.tier === "other" && entry.targetSurface !== "menu.other") errors.push(`${label}: other must target menu.other`);

    const stats = byApp.get(entry.app) || { total: 0, other: 0 };
    stats.total += 1;
    if (entry.tier === "other") stats.other += 1;
    byApp.set(entry.app, stats);
  }

  for (const [app, stats] of byApp.entries()) {
    const ratio = stats.total ? stats.other / stats.total : 0;
    if (ratio > maxOtherRatio) {
      errors.push(`${app}: ${(ratio * 100).toFixed(1)}% of commands are in "other" (limit ${(maxOtherRatio * 100).toFixed(0)}%)`);
    }
  }

  return { ok: errors.length === 0, errors };
}
