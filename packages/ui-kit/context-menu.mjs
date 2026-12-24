// Shared calm pre-2026 iWork-style right-click context menu component.
// Used by PearOffice Write, Stage, and Tables when sdkjs emits asc_onContextMenu.

let activeMenu = null;
let activeCleanup = null;

export function hideContextMenu(onHide) {
  if (!activeMenu) return;
  activeCleanup?.();
  activeCleanup = null;
  activeMenu.remove();
  activeMenu = null;
  onHide?.();
}

/**
 * Displays a styled context menu at (x, y), clamped to the viewport.
 * items: Array of { label, shortcut?, disabled?, danger?, separator?, onClick? }
 */
export function showContextMenu({ x, y, items, onHide }) {
  hideContextMenu();
  if (!items || !items.length) return;

  const menu = document.createElement("div");
  menu.className = "ctx-menu";
  menu.setAttribute("role", "menu");

  for (const item of items) {
    if (item.separator) {
      const sep = document.createElement("div");
      sep.className = "menu-sep";
      sep.setAttribute("role", "separator");
      menu.append(sep);
      continue;
    }
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `menu-item${item.danger ? " danger" : ""}`;
    btn.setAttribute("role", "menuitem");
    btn.disabled = Boolean(item.disabled);
    const label = document.createElement("span");
    label.textContent = item.label;
    btn.append(label);
    if (item.shortcut) {
      const sc = document.createElement("span");
      sc.className = "menu-shortcut";
      sc.textContent = item.shortcut;
      btn.append(sc);
    }
    btn.addEventListener("mousedown", (e) => e.preventDefault());
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      hideContextMenu(onHide);
      item.onClick?.();
    });
    menu.append(btn);
  }

  document.body.append(menu);
  activeMenu = menu;

  // Clamp within viewport so the menu never clips off-screen.
  const rect = menu.getBoundingClientRect();
  const maxX = window.innerWidth - rect.width - 8;
  const maxY = window.innerHeight - rect.height - 8;
  menu.style.left = `${Math.max(8, Math.min(x, maxX))}px`;
  menu.style.top = `${Math.max(8, Math.min(y, maxY))}px`;

  const close = () => hideContextMenu(onHide);
  const onDown = (e) => {
    if (!menu.contains(e.target)) close();
  };
  const onKey = (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      close();
    }
  };
  const timer = setTimeout(() => {
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("blur", close);
  }, 0);
  activeCleanup = () => {
    clearTimeout(timer);
    document.removeEventListener("mousedown", onDown);
    document.removeEventListener("keydown", onKey);
    window.removeEventListener("blur", close);
  };
}
