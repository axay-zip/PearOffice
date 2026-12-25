// Original monoline SVG icon set for PearOffice (1.5px stroke, rounded caps/joins).
// Authored specifically for this project; no Apple SF Symbols or ONLYOFFICE icons.

const PATHS = {
  menu: '<line x1="3.5" y1="6" x2="16.5" y2="6"/><line x1="3.5" y1="10" x2="16.5" y2="10"/><line x1="3.5" y1="14" x2="16.5" y2="14"/>',
  sidebar: '<rect x="2.5" y="3.5" width="15" height="13" rx="2"/><line x1="7.5" y1="3.5" x2="7.5" y2="16.5"/>',
  addPage: '<path d="M5 2.5h7l4 4V17a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V3.5a1 1 0 0 1 1-1z"/><line x1="10" y1="9" x2="10" y2="14"/><line x1="7.5" y1="11.5" x2="12.5" y2="11.5"/>',
  undo: '<path d="M6.5 8.5L3.5 5.5l3-3"/><path d="M4 5.5h7a5 5 0 0 1 0 10H8"/>',
  redo: '<path d="M13.5 8.5l3-3-3-3"/><path d="M16 5.5H9a5 5 0 0 0 0 10h3"/>',
  table: '<rect x="2.5" y="3.5" width="15" height="13" rx="1.5"/><line x1="2.5" y1="8" x2="17.5" y2="8"/><line x1="7.5" y1="8" x2="7.5" y2="16.5"/><line x1="12.5" y1="8" x2="12.5" y2="16.5"/>',
  chart: '<line x1="3.5" y1="16.5" x2="16.5" y2="16.5"/><rect x="5" y="10" width="2.5" height="6.5" rx="0.5"/><rect x="9" y="6.5" width="2.5" height="10" rx="0.5"/><rect x="13" y="4" width="2.5" height="12.5" rx="0.5"/>',
  textBox: '<rect x="3" y="3.5" width="14" height="13" rx="1.5"/><path d="M7 7.5h6M10 7.5v6"/>',
  shape: '<rect x="3.5" y="4" width="8.5" height="8.5" rx="1.5"/><circle cx="12.5" cy="12.5" r="4"/>',
  media: '<rect x="2.5" y="3.5" width="15" height="13" rx="1.5"/><circle cx="7" cy="7.5" r="1.4"/><path d="M3 14.5l4-4 3 3 2.5-2.5 4.5 3.5"/>',
  comment: '<path d="M3.5 5a1.5 1.5 0 0 1 1.5-1.5h10A1.5 1.5 0 0 1 16.5 5v7a1.5 1.5 0 0 1-1.5 1.5H9l-3.5 3v-3H5A1.5 1.5 0 0 1 3.5 12V5z"/>',
  share: '<path d="M10 12.5V3.5"/><path d="M6.5 6.5L10 3l3.5 3.5"/><path d="M4.5 10.5v5A1.5 1.5 0 0 0 6 17h8a1.5 1.5 0 0 0 1.5-1.5v-5"/>',
  format: '<path d="M13.5 3.5l3 3-7.5 7.5-3.5.5.5-3.5 7.5-7.5z"/><path d="M11.5 5.5l3 3"/><line x1="3.5" y1="17" x2="16.5" y2="17"/>',
  document: '<path d="M5.5 2.5h6.5l4 4V17a1 1 0 0 1-1 1h-9.5a1 1 0 0 1-1-1V3.5a1 1 0 0 1 1-1z"/><line x1="7" y1="10" x2="13" y2="10"/><line x1="7" y1="13.5" x2="13" y2="13.5"/>',
  alignLeft: '<line x1="3" y1="5" x2="17" y2="5"/><line x1="3" y1="9" x2="12.5" y2="9"/><line x1="3" y1="13" x2="16" y2="13"/><line x1="3" y1="17" x2="11" y2="17"/>',
  alignCenter: '<line x1="3" y1="5" x2="17" y2="5"/><line x1="5.5" y1="9" x2="14.5" y2="9"/><line x1="4" y1="13" x2="16" y2="13"/><line x1="6.5" y1="17" x2="13.5" y2="17"/>',
  alignRight: '<line x1="3" y1="5" x2="17" y2="5"/><line x1="7.5" y1="9" x2="17" y2="9"/><line x1="4" y1="13" x2="17" y2="13"/><line x1="9" y1="17" x2="17" y2="17"/>',
  alignJustify: '<line x1="3" y1="5" x2="17" y2="5"/><line x1="3" y1="9" x2="17" y2="9"/><line x1="3" y1="13" x2="17" y2="13"/><line x1="3" y1="17" x2="17" y2="17"/>',
  bulletList: '<circle cx="4" cy="5.5" r="1"/><circle cx="4" cy="10" r="1"/><circle cx="4" cy="14.5" r="1"/><line x1="7.5" y1="5.5" x2="16.5" y2="5.5"/><line x1="7.5" y1="10" x2="16.5" y2="10"/><line x1="7.5" y1="14.5" x2="16.5" y2="14.5"/>',
  numberList: '<line x1="7.5" y1="5.5" x2="16.5" y2="5.5"/><line x1="7.5" y1="10" x2="16.5" y2="10"/><line x1="7.5" y1="14.5" x2="16.5" y2="14.5"/><path d="M3.5 4.2l1-.7v3.8M3.3 9.3c0-.7 1.7-.7 1.7.2 0 .6-1.7 1.4-1.7 2h1.8M3.3 13.7h1.6l-.8 1.2c1 0 1 1.6-.8 1.4"/>',
  indentMore: '<line x1="3" y1="5" x2="17" y2="5"/><line x1="8" y1="9.5" x2="17" y2="9.5"/><line x1="8" y1="13.5" x2="17" y2="13.5"/><path d="M3 8.5l2.8 2.5L3 13.5"/>',
  indentLess: '<line x1="3" y1="5" x2="17" y2="5"/><line x1="8" y1="9.5" x2="17" y2="9.5"/><line x1="8" y1="13.5" x2="17" y2="13.5"/><path d="M5.8 8.5L3 11l2.8 2.5"/>',
  search: '<circle cx="8.8" cy="8.8" r="5"/><line x1="12.6" y1="12.6" x2="16.5" y2="16.5"/>',
  open: '<path d="M2.5 6.5a1.5 1.5 0 0 1 1.5-1.5h4l1.5 2h6.5a1.5 1.5 0 0 1 1.5 1.5v7a1.5 1.5 0 0 1-1.5 1.5H4a1.5 1.5 0 0 1-1.5-1.5v-9z"/>',
  close: '<line x1="5" y1="5" x2="15" y2="15"/><line x1="15" y1="5" x2="5" y2="15"/>',
  chevronDown: '<path d="M6 8l4 4 4-4"/>',
  minus: '<line x1="4.5" y1="10" x2="15.5" y2="10"/>',
  plus: '<line x1="10" y1="4.5" x2="10" y2="15.5"/><line x1="4.5" y1="10" x2="15.5" y2="10"/>',
  play: '<polygon points="6.5 4.5 16 10 6.5 15.5 6.5 4.5" fill="currentColor" stroke="currentColor"/>',
};

export function iconSvg(name, size = 16) {
  const body = PATHS[name] || "";
  return `<svg width="${size}" height="${size}" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

export function hydrateIcons(root = document) {
  for (const el of root.querySelectorAll("[data-icon]")) {
    const size = Number(el.dataset.iconSize) || 16;
    el.innerHTML = iconSvg(el.dataset.icon, size);
  }
}
