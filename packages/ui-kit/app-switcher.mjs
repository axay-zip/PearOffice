// Shared PearOffice Home Screen app switcher + suite branding for Write, Stage, and Tables.

const APPS = [
  {
    id: "write",
    name: "Write",
    subtitle: "Documents",
    href: "/",
    gradient: "linear-gradient(145deg, #2d8cff, #0a66d6)",
    svg: '<path d="M7 4h7l4 4v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M14 4v4h4M9 12h6M9 16h4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  },
  {
    id: "stage",
    name: "Stage",
    subtitle: "Presentations",
    href: "/stage",
    gradient: "linear-gradient(145deg, #f5a623, #b86a00)",
    svg: '<rect x="3.5" y="5" width="17" height="11.5" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 16.5v3.5M8.5 20h7M10 8.5l5 2.5-5 2.5z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"/>',
  },
  {
    id: "tables",
    name: "Tables",
    subtitle: "Spreadsheets",
    href: "/tables",
    gradient: "linear-gradient(145deg, #34c772, #1f7a44)",
    svg: '<rect x="4" y="5" width="16" height="14" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M4 10h16M4 14.5h16M9.5 10v9M14.5 10v9" fill="none" stroke="currentColor" stroke-width="1.6"/>',
  },
];

/**
 * Prepends the unified PearOffice suite switcher (Write / Stage / Tables)
 * above the category list on the Home Screen / Template Chooser sidebar.
 */
export function mountAppSwitcher(sidebarEl, activeApp) {
  if (!sidebarEl) return;
  let wrap = sidebarEl.previousElementSibling;
  if (wrap?.classList?.contains("suite-switcher")) return;

  wrap = document.createElement("div");
  wrap.className = "suite-switcher";
  wrap.setAttribute("role", "navigation");
  wrap.setAttribute("aria-label", "PearOffice apps");

  const brand = document.createElement("div");
  brand.className = "suite-brand";
  brand.innerHTML = `<span class="suite-brand-mark" aria-hidden="true"></span><span>PearOffice</span>`;
  wrap.append(brand);

  for (const app of APPS) {
    const link = document.createElement("a");
    link.href = app.href;
    link.className = "suite-app-link";
    if (app.id === activeApp) link.setAttribute("aria-current", "page");
    link.innerHTML = `
      <span class="suite-app-badge" style="background:${app.gradient};" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="16" height="16">${app.svg}</svg>
      </span>
      <span class="suite-app-meta">
        <span class="suite-app-name">${app.name}</span>
        <span class="suite-app-sub">${app.subtitle}</span>
      </span>
    `;
    wrap.append(link);
  }

  const label = document.createElement("div");
  label.className = "suite-section-label";
  label.textContent = "Templates";
  wrap.append(label);

  sidebarEl.parentNode.insertBefore(wrap, sidebarEl);
  const col = document.createElement("div");
  col.className = "chooser-sidebar-col";
  wrap.parentNode.insertBefore(col, wrap);
  col.append(wrap, sidebarEl);
}
