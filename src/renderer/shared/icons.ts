// A small set of line icons, drawn here so nothing is loaded from the internet. 24×24, stroked with the text
// colour. Built with DOM calls (no innerHTML), so they're safe to drop anywhere.

const PATHS: Record<string, string[]> = {
  plus: ['M12 5v14', 'M5 12h14'],
  note: ['M6 3.5h8.5L19 8v11.5a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-15a1 1 0 0 1 1-1z', 'M14 3.5V8.5h5', 'M8.5 12.5h7', 'M8.5 16h5'],
  camera: ['M4.5 7.5h3l1.6-2.5h5.8l1.6 2.5h3a1 1 0 0 1 1 1V18a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1V8.5a1 1 0 0 1 1-1z', 'M12 9.8a3.4 3.4 0 1 1 0 6.8 3.4 3.4 0 0 1 0-6.8z'],
  keyboard: ['M4 6.5h16a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1z', 'M7 10h.01', 'M10.3 10h.01', 'M13.7 10h.01', 'M17 10h.01', 'M8 14h8'],
  edit: ['M4.5 19.5l1-4L16 5a1.8 1.8 0 0 1 2.6 0l.4.4a1.8 1.8 0 0 1 0 2.6L8.5 18.5z', 'M14 7l3 3'],
  copy: ['M9 8.5h9.5a1 1 0 0 1 1 1V19a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V9.5a1 1 0 0 1 1-1z', 'M5 15.5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h9.5a1 1 0 0 1 1 1'],
  trash: ['M5 7h14', 'M9.5 7V4.5h5V7', 'M6.5 7l.8 12a1 1 0 0 0 1 1h7.4a1 1 0 0 0 1-1l.8-12', 'M10 11v5', 'M14 11v5'],
  layers: ['M12 4l8.5 4.5L12 13 3.5 8.5z', 'M3.5 12.5L12 17l8.5-4.5', 'M3.5 16L12 20.5 20.5 16'],
  'chevron-left': ['M14.5 5.5L8 12l6.5 6.5'],
  'chevron-right': ['M9.5 5.5L16 12l-6.5 6.5'],
  'arrow-right': ['M4.5 12h14', 'M13 6.5l5.5 5.5-5.5 5.5'],
  touch: ['M10 12.5V6a1.5 1.5 0 0 1 3 0v6', 'M13 11a1.5 1.5 0 0 1 3 0v1.5', 'M16 12a1.5 1.5 0 0 1 3 0v3a6 6 0 0 1-6 6h-1a6 6 0 0 1-4.6-2.2L5 16.2a1.5 1.5 0 0 1 2.3-1.9l2.7 2.2', 'M6.5 6.5a5 5 0 0 1 10 0'],
  pause: ['M8 5v14', 'M16 5v14'],
  x: ['M6 6l12 12', 'M18 6L6 18'],
  // Two books standing (with a band on each spine) and one leaning, all closed shapes.
  library: [
    'M5 4h2a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z', 'M4 8h4',
    'M11 7h2a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1h-2a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1z', 'M10 11h4',
    'M15.9 8.1l2.4-.6a1 1 0 0 1 1.2.7l2.7 10.1a1 1 0 0 1-.7 1.2l-2.4.6a1 1 0 0 1-1.2-.7L15.2 9.3a1 1 0 0 1 .7-1.2z',
  ],
  store: ['M4 8h16l-1.2 11.2a1 1 0 0 1-1 .8H6.2a1 1 0 0 1-1-.8z', 'M9 8V6.5a3 3 0 0 1 6 0V8'],
  download: ['M12 4v11', 'M7.5 10.5L12 15l4.5-4.5', 'M5 19h14'],
  play: ['M8 5.5v13l10.5-6.5z'],
  dice: ['M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z', 'M8.5 8.5h.01', 'M15.5 8.5h.01', 'M12 12h.01', 'M8.5 15.5h.01', 'M15.5 15.5h.01'],
  search: ['M10.5 4a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13z', 'M15.5 15.5L20 20'],
  code: ['M8.5 7L3.5 12l5 5', 'M15.5 7l5 5-5 5', 'M13.5 5l-3 14'],
  external: ['M14 4h6v6', 'M20 4l-9 9', 'M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5'],
  // Two arrows chasing each other (one arrow alone read like an "e").
  refresh: ['M4 12a8 8 0 0 1 13.7-5.6L20 8.5', 'M20 4v4.5h-4.5', 'M20 12a8 8 0 0 1-13.7 5.6L4 15.5', 'M4 20v-4.5h4.5'],
  trophy: ['M8 4h8v5a4 4 0 0 1-8 0z', 'M8 6H5a3 3 0 0 0 3 4', 'M16 6h3a3 3 0 0 1-3 4', 'M12 13v4', 'M8.5 20h7', 'M10 17h4v3h-4z'],
  sparkle: ['M12 3.5l1.9 5.6 5.6 1.9-5.6 1.9L12 18.5l-1.9-5.6L4.5 11l5.6-1.9z'],
  star: ['M12 4l2.4 5 5.4.7-4 3.7 1 5.4L12 16.2 7.2 18.8l1-5.4-4-3.7 5.4-.7z'],
  new: ['M12 4v4', 'M12 16v4', 'M4 12h4', 'M16 12h4', 'M6.3 6.3l2.5 2.5', 'M15.2 15.2l2.5 2.5', 'M17.7 6.3l-2.5 2.5', 'M8.8 15.2l-2.5 2.5'],
  tag: ['M4 4h7l9 9-7 7-9-9z', 'M8 8h.01'],
  folder: ['M3.5 6a1 1 0 0 1 1-1H9l2 2h8.5a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1z'],
  book: ['M4 5.5c2.7-1 5.3-1 8 .8 2.7-1.8 5.3-1.8 8-.8v13c-2.7-1-5.3-1-8 .8-2.7-1.8-5.3-1.8-8-.8z', 'M12 6.3v13.5'],
  info: ['M12 3.5a8.5 8.5 0 1 1 0 17 8.5 8.5 0 0 1 0-17z', 'M12 11v5', 'M12 7.8h.01'],
  bug: ['M9 7a3 3 0 0 1 6 0', 'M7.5 9h9v5a4.5 4.5 0 0 1-9 0z', 'M12 9v9.5', 'M4 12h3.5', 'M16.5 12H20', 'M5 18l2.8-1.5', 'M19 18l-2.8-1.5', 'M5 7l2.8 1.5', 'M19 7l-2.8 1.5'],
  scale: ['M12 4v16', 'M7 20h10', 'M5 8h14', 'M5 8l-2.5 6a3 3 0 0 0 5 0z', 'M19 8l-2.5 6a3 3 0 0 0 5 0z'],
  gamepad: ['M7 8h10a4 4 0 0 1 4 4.5l-.5 3a2.5 2.5 0 0 1-4.3 1.2L14.5 15h-5l-1.7 1.7a2.5 2.5 0 0 1-4.3-1.2l-.5-3A4 4 0 0 1 7 8z', 'M8 10.5v3', 'M6.5 12h3', 'M15.5 11h.01', 'M17.5 13h.01'],
};

// The six faces of the dice (for the "Try something new" roll).
const DICE_BOX = 'M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z';
const PIP: Record<string, [number, number]> = { tl: [8.5, 8.5], tr: [15.5, 8.5], ml: [8.5, 12], c: [12, 12], mr: [15.5, 12], bl: [8.5, 15.5], br: [15.5, 15.5] };
const FACES = [['c'], ['tl', 'br'], ['tl', 'c', 'br'], ['tl', 'tr', 'bl', 'br'], ['tl', 'tr', 'c', 'bl', 'br'], ['tl', 'tr', 'ml', 'mr', 'bl', 'br']];
FACES.forEach((pips, i) => {
  PATHS[`dice${i + 1}`] = [DICE_BOX, ...pips.map((p) => `M${PIP[p][0]} ${PIP[p][1]}h.01`)];
});

const NS = 'http://www.w3.org/2000/svg';

/** Redraws an icon in place (used to change the dice's face while it rolls). */
export function setIcon(svg: SVGSVGElement, name: string): void {
  svg.replaceChildren(...(PATHS[name] ?? []).map((d) => {
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', d);
    return path;
  }));
}

export function icon(name: keyof typeof PATHS | string, className = 'icon'): SVGSVGElement {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', className);
  for (const d of PATHS[name] ?? []) {
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

/** Puts an icon in front of a button's (or heading's) text. */
export function withIcon(el: Element, name: string, text: string): void {
  const span = document.createElement('span');
  span.textContent = text;
  el.replaceChildren(icon(name), span);
}

/** Fills every `<i data-icon="name"></i>` in the page (for icons written straight into the HTML). */
export function fillIcons(root: ParentNode = document): void {
  for (const slot of root.querySelectorAll<HTMLElement>('i[data-icon]')) {
    if (!slot.firstChild) slot.append(icon(slot.dataset.icon!));
  }
}
