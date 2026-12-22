// The overlay's floating windows: drag them by the title bar, resize them by their edges, toggle them from the
// dock at the bottom. Where they are, how big and which are open is remembered (the same for every game).
import { icon } from '../shared/icons';
import { el } from '../shared/hub-parts';

/** What's remembered about a window. x and y are fractions of the free space (0 = left/top edge, 1 = right/bottom),
 *  so a window in a corner stays in that corner when the game window changes size or goes fullscreen. */
export interface Place { x: number; y: number; w: number; h: number; open: boolean }

export interface WindowSpec {
  id: string;
  label: string;
  icon: string;
  element: HTMLElement;
  place: Place; // until the player moves it
  minWidth: number;
  minHeight: number;
  /** Called every time the window comes up, to load what's new. */
  show(): void | Promise<void>;
  /** Called when it closes, on its own or with the whole overlay. */
  hide?(): void;
  /** Where typing goes when it comes to the front. */
  focus?(): void;
}

export interface Windows {
  dock: HTMLElement;
  isOpen(id: string): boolean;
  /** The one in front, if any. */
  readonly front: string | null;
  /** The overlay came up: shows the windows that were open last time. */
  showAll(): Promise<void>;
  hideAll(): void;
}

const KEY = 'flagship:overlay-windows';
const EDGES = ['e', 'w', 's', 'se', 'sw'] as const;
const DOCK_SPACE = 80; // kept free at the bottom, so the dock never covers a window's buttons
const STEP = 20; // arrow keys on a title bar

const finite = (v: unknown, min: number, max: number, or: number) =>
  (typeof v === 'number' && Number.isFinite(v) ? Math.min(Math.max(v, min), max) : or);

function remembered(): Record<string, Partial<Place>> {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return saved && typeof saved === 'object' ? saved : {};
  } catch { return {}; }
}

interface Win { spec: WindowSpec; place: Place; root: HTMLElement; toggle: HTMLButtonElement }

/** area: the element the windows float in (it fills the page). */
export function createWindows(area: HTMLElement, specs: WindowSpec[]): Windows {
  const saved = remembered();
  const order: Win[] = []; // back to front
  const dock = el('nav', 'dock');
  dock.setAttribute('aria-label', 'Overlay windows');

  const save = () => {
    try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(order.map((w) => [w.spec.id, w.place])))); } catch { /* only a convenience */ }
  };

  const space = () => [window.innerWidth, window.innerHeight - DOCK_SPACE];
  /** Where a window is on the page right now: always fully inside, however small the page is. */
  function rect({ place, spec }: Win) {
    const [W, H] = space();
    const w = Math.min(Math.max(place.w, spec.minWidth), W);
    const h = Math.min(Math.max(place.h, spec.minHeight), H);
    return { x: Math.round(place.x * (W - w)), y: Math.round(place.y * (H - h)), w, h };
  }
  function draw(win: Win): void {
    const r = rect(win);
    Object.assign(win.root.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
  }
  /** Puts a window somewhere, kept inside the page. */
  function put(win: Win, x: number, y: number, w: number, h: number): void {
    const [W, H] = space();
    const fraction = (at: number, free: number, before: number) => (free > 0 ? Math.min(Math.max(at / free, 0), 1) : before);
    Object.assign(win.place, { w, h, x: fraction(x, W - w, win.place.x), y: fraction(y, H - h, win.place.y) });
    draw(win);
  }

  function raise(win: Win): void {
    order.splice(order.indexOf(win), 1);
    order.push(win);
    order.forEach((w, i) => { w.root.style.zIndex = String(i + 1); });
    order.forEach((w) => w.root.classList.toggle('front', w === win));
  }
  const front = () => [...order].reverse().find((w) => w.place.open) ?? null;

  async function show(win: Win): Promise<void> {
    win.root.hidden = false;
    win.toggle.setAttribute('aria-pressed', 'true');
    draw(win);
    await win.spec.show();
  }
  function hide(win: Win): void {
    if (win.root.hidden) return;
    win.spec.hide?.();
    win.root.hidden = true;
  }
  function open(win: Win): void {
    win.place.open = true;
    raise(win);
    save();
    void show(win).then(() => { if (front() === win) win.spec.focus?.(); });
  }
  function shut(win: Win): void {
    win.place.open = false;
    win.toggle.setAttribute('aria-pressed', 'false');
    hide(win);
    save();
    const next = front();
    if (next) raise(next);
    win.toggle.focus();
  }

  /** Follows the mouse from a press on `grip` until it's let go. */
  function follow(win: Win, grip: HTMLElement, move: (start: ReturnType<typeof rect>, dx: number, dy: number) => void): void {
    grip.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || (event.target as Element).closest('button')) return;
      const start = rect(win);
      const { clientX, clientY, pointerId } = event;
      const onMove = (e: PointerEvent) => { if (e.pointerId === pointerId) move(start, e.clientX - clientX, e.clientY - clientY); };
      const done = () => {
        grip.removeEventListener('pointermove', onMove);
        area.classList.remove('dragging');
        save();
      };
      grip.setPointerCapture(pointerId);
      area.classList.add('dragging'); // no text selection on the way
      grip.addEventListener('pointermove', onMove);
      grip.addEventListener('lostpointercapture', done, { once: true });
    });
  }

  function resize(win: Win, edge: string, from: ReturnType<typeof rect>, dx: number, dy: number): void {
    const { minWidth, minHeight } = win.spec;
    let { x, w, h } = from;
    if (edge.includes('e')) w = Math.min(Math.max(from.w + dx, minWidth), space()[0] - from.x);
    if (edge.includes('w')) {
      w = Math.min(Math.max(from.w - dx, minWidth), from.x + from.w);
      x = from.x + from.w - w; // the right edge stays where it is
    }
    if (edge.includes('s')) h = Math.min(Math.max(from.h + dy, minHeight), space()[1] - from.y);
    put(win, x, from.y, w, h);
  }

  for (const spec of specs) {
    const old = saved[spec.id] ?? {};
    const place: Place = {
      x: finite(old.x, 0, 1, spec.place.x),
      y: finite(old.y, 0, 1, spec.place.y),
      w: finite(old.w, spec.minWidth, 10_000, spec.place.w),
      h: finite(old.h, spec.minHeight, 10_000, spec.place.h),
      open: typeof old.open === 'boolean' ? old.open : spec.place.open,
    };

    const root = el('section', 'win');
    root.dataset.window = spec.id;
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', spec.label);
    root.hidden = true;

    const bar = el('header', 'win-bar');
    bar.tabIndex = 0;
    bar.title = 'Drag to move. With the keyboard: arrow keys move it, Shift + arrow keys resize it';
    const name = el('h3');
    name.textContent = spec.label;
    const closeButton = document.createElement('button');
    closeButton.type = 'button';
    closeButton.className = 'win-close';
    closeButton.setAttribute('aria-label', `Close ${spec.label}`);
    closeButton.append(icon('x'));
    bar.append(icon(spec.icon), name, closeButton);
    const body = el('div', 'win-body');
    body.append(spec.element);
    root.append(bar, body);

    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'dock-button';
    toggle.dataset.window = spec.id;
    toggle.setAttribute('aria-label', spec.label);
    toggle.setAttribute('aria-pressed', 'false');
    const tip = el('span', 'dock-tip');
    tip.textContent = spec.label;
    toggle.append(icon(spec.icon), tip);

    const win: Win = { spec, place, root, toggle };
    order.push(win);
    toggle.addEventListener('click', () => (win.place.open ? shut(win) : open(win)));
    closeButton.addEventListener('click', () => shut(win));
    root.addEventListener('pointerdown', () => raise(win), true);
    root.addEventListener('focusin', () => raise(win));
    follow(win, bar, (from, dx, dy) => put(win, from.x + dx, from.y + dy, from.w, from.h));
    for (const edge of EDGES) {
      const grip = el('div', `win-edge win-edge-${edge}`);
      follow(win, grip, (from, dx, dy) => resize(win, edge, from, dx, dy));
      root.append(grip);
    }
    bar.addEventListener('keydown', (event) => {
      if (event.target !== bar) return;
      const [dx, dy] = ({ ArrowLeft: [-STEP, 0], ArrowRight: [STEP, 0], ArrowUp: [0, -STEP], ArrowDown: [0, STEP] } as Record<string, number[]>)[event.key] ?? [0, 0];
      if (!dx && !dy) return;
      event.preventDefault();
      const r = rect(win);
      if (event.shiftKey) resize(win, 'se', r, dx, dy);
      else put(win, r.x + dx, r.y + dy, r.w, r.h);
      save();
    });

    dock.append(toggle);
    area.append(root);
  }

  window.addEventListener('resize', () => order.forEach((win) => { if (!win.root.hidden) draw(win); }));

  return {
    dock,
    isOpen: (id) => order.some((w) => w.spec.id === id && w.place.open),
    get front() { return front()?.spec.id ?? null; },
    async showAll() {
      const top = front();
      if (top) raise(top);
      await Promise.all(order.filter((w) => w.place.open).map(show));
      top?.spec.focus?.();
    },
    hideAll() { order.forEach(hide); },
  };
}
