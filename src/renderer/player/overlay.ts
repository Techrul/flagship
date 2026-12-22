// The overlay: Shift+Tab over a running game dims it and brings up floating windows (notes, screenshots, the game's
// details) with a dock to toggle them at the bottom, laid out like the overlay people know from Steam.
// The game is paused behind it (player.ts does that through onOpen / onClose), and no key pressed while it's
// open reaches the game.
import { api, Game } from '../shared/api';
import { renderAbout } from '../shared/about';
import { button, el } from '../shared/hub-parts';
import { createNotesPanel } from '../shared/notes-panel';
import { createShotsPanel, shotUrl } from '../shared/shots-panel';
import { icon } from '../shared/icons';
import { isPicking } from '../shared/key-picker';
import { DEFAULT_SCREENSHOT_KEY, chordOf } from '../../shared/keys';
import { createWindows } from './windows';
import { formatBytes } from '../../shared/downloads';
import { resolveProfile } from '../../shared/settings';

function hours(seconds: number): string {
  if (seconds < 60) return 'Less than a minute';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  const h = seconds / 3600;
  return `${h < 10 ? h.toFixed(1) : Math.round(h)} hours`;
}
const sessionSeconds = () => (Date.now() - performance.timeOrigin) / 1000;
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { dateStyle: 'medium' }) : 'First time!');

export interface Overlay {
  readonly isOpen: boolean;
  open(): void;
  close(): void;
}

export function createOverlay(gameId: string, hooks: {
  onOpen(): void;
  onClose(): void;
  /** The game's picture on the page, or null while there's nothing to take a picture of. */
  stage(): DOMRect | null;
}): Overlay {
  let isOpen = false;

  // ----- screenshots -----
  const toast = document.getElementById('toast')!;
  let toastTimer: number | undefined;
  let uncoveredAt = -Infinity; // when something of Flagship's last stopped covering the game
  function showToast(message: string, file?: string): void {
    const text = el('span');
    text.textContent = message;
    toast.replaceChildren(text);
    if (file) {
      const img = document.createElement('img');
      img.src = shotUrl(gameId, file);
      img.alt = '';
      toast.prepend(img);
    }
    toast.hidden = false;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => { toast.hidden = true; uncoveredAt = performance.now(); }, 2600);
  }

  let taking = false;
  async function takeScreenshot(): Promise<void> {
    if (taking) return;
    const area = hooks.stage();
    if (!area) return showToast('Start the game first, then take a screenshot.');
    taking = true;
    // With nothing in front of the game, the picture is of the moment the key was pressed.
    const controls = document.documentElement.classList.contains('fullscreen') && document.body.classList.contains('show-controls');
    const coveredNow = isOpen || controls || !toast.hidden || !document.getElementById('fs-hint')!.hidden;
    const covered = coveredNow || performance.now() - uncoveredAt < 2000; // what just closed can still be on screen
    // Everything of Flagship's that sits over the game steps aside for the picture; main waits for that to show.
    document.body.classList.add('taking-shot');
    try {
      const x = Math.max(0, area.left);
      const y = Math.max(0, area.top);
      const result = await api.takeScreenshot(gameId, {
        x, y, width: Math.min(area.right, window.innerWidth) - x, height: Math.min(area.bottom, window.innerHeight) - y,
      }, covered);
      document.body.classList.remove('taking-shot');
      if (!result.ok) return showToast(`Couldn't save the screenshot: ${result.error}`);
      if (isOpen && windows.isOpen('shots')) await shots.show();
      showToast('Screenshot saved', result.result.file);
    } catch (error) {
      showToast(`Couldn't save the screenshot: ${(error as Error).message}`);
    } finally {
      document.body.classList.remove('taking-shot');
      taking = false;
    }
  }

  // ----- game details -----
  const details = el('div', 'details');
  async function showDetails(): Promise<void> {
    const [game, settings] = await Promise.all([api.getGame(gameId), api.getSettings()]);
    if (!game) return;
    const side = el('div', 'details-side');
    if (game.hasThumbnail) {
      const img = document.createElement('img');
      img.className = 'details-art';
      img.src = `flagship-media://thumb/${game.id}`;
      img.alt = '';
      side.append(img);
    }
    side.append(facts(game, settings.profiles.length ? resolveProfile(settings, game.profile).name : '', settings.username));
    side.append(button('View on Scratch', '', 'external', () => { void api.openOnScratch(game.id); }));
    const about = el('div', 'details-about');
    renderAbout(about, game, "The creator didn't write instructions or notes for this game.");
    details.replaceChildren(side, about);
  }
  function facts(game: Game, profile: string, username: string): HTMLElement {
    const tweaks = Object.keys(game.settings ?? {}).length;
    const rows: [string, string][] = [
      ['Creator', game.author],
      ['Total playtime', hours(game.playtimeSeconds + sessionSeconds())],
      ['Last played', day(game.lastPlayedAt)],
      ['Added', day(game.addedAt)],
      ['Settings', `${profile}${tweaks ? ` + ${tweaks} change${tweaks === 1 ? '' : 's'}` : ''}`],
      ['Username', game.username ?? (username || 'Not set')],
      ['Size', formatBytes(game.sizeBytes)],
    ];
    const list = el('dl', 'details-facts');
    for (const [name, value] of rows) {
      const dt = el('dt'); dt.textContent = name;
      const dd = el('dd'); dd.textContent = value;
      list.append(dt, dd);
    }
    return list;
  }

  // ----- what's over the game: clock and Exit top left, the game's name, Back to game top right, the dock, the windows -----
  const root = document.getElementById('hub')!;
  const notes = createNotesPanel(gameId);
  const shots = createShotsPanel(gameId, takeScreenshot);
  const windows = createWindows(root, [
    { id: 'details', label: 'Game details', icon: 'info', element: details, show: showDetails,
      place: { x: 0.02, y: 0.58, w: 300, h: 460, open: true }, minWidth: 240, minHeight: 180 },
    { id: 'notes', label: 'Notes', icon: 'note', element: notes.element, show: notes.show, hide: notes.flush, focus: notes.focus,
      place: { x: 0.95, y: 0.5, w: 540, h: 380, open: true }, minWidth: 280, minHeight: 300 },
    { id: 'shots', label: 'Screenshots', icon: 'camera', element: shots.element, show: shots.show,
      place: { x: 0.6, y: 0.85, w: 640, h: 420, open: false }, minWidth: 300, minHeight: 260 },
  ]);

  const time = el('b', 'hub-time');
  const date = el('span');
  const session = el('span');
  const exit = button('Exit game', '', 'x', () => window.close());
  const status = el('div', 'hub-status');
  status.append(time, date, session, exit);
  const title = el('h2', 'hub-title');
  const back = document.createElement('button');
  back.type = 'button';
  back.className = 'hub-back';
  const backText = el('span', 'hub-back-text');
  const backLabel = el('b');
  backLabel.textContent = 'Back to game';
  const backKey = el('small');
  backKey.textContent = '(Shift+Tab)';
  backText.append(backLabel, backKey);
  const backIcon = el('span', 'hub-back-x');
  backIcon.append(icon('x'));
  back.append(backText, backIcon);
  back.addEventListener('click', () => close());
  const head = el('header', 'hub-head');
  head.append(status, title, back);
  root.prepend(head);
  root.append(windows.dock);

  let clockTimer: number | undefined;
  const tick = () => {
    const now = new Date();
    const minutes = Math.floor(sessionSeconds() / 60);
    time.textContent = now.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
    date.textContent = now.toLocaleDateString(undefined, { weekday: 'short', month: 'long', day: 'numeric', year: 'numeric' });
    session.textContent = `${minutes < 60 ? `${minutes} minute${minutes === 1 ? '' : 's'}` : hours(sessionSeconds())} this session`;
  };
  const behind = () => document.querySelectorAll<HTMLElement>('.controls, #stage-wrap');

  function open(): void {
    if (isOpen) return;
    isOpen = true;
    api.setOverlayOpen(true);
    if (document.pointerLockElement) document.exitPointerLock();
    hooks.onOpen();
    title.textContent = document.getElementById('title')!.textContent;
    tick();
    clockTimer = window.setInterval(tick, 10_000);
    behind().forEach((part) => { part.inert = true; }); // Tab stays inside the overlay
    document.body.classList.add('overlay-open');
    root.hidden = false;
    root.focus(); // until a window takes it
    void windows.showAll();
  }

  function close(): void {
    if (!isOpen) return;
    isOpen = false;
    uncoveredAt = performance.now();
    windows.hideAll();
    document.body.classList.remove('overlay-open');
    window.clearInterval(clockTimer);
    root.hidden = true;
    behind().forEach((part) => { part.inert = false; });
    (document.activeElement as HTMLElement | null)?.blur?.(); // keys go to the game again, not a hidden text box
    api.setOverlayOpen(false);
    hooks.onClose();
  }

  // ----- keys -----
  // On the window and first in line, so these win over the game and over whatever has focus.
  let screenshotKey = DEFAULT_SCREENSHOT_KEY;
  void api.getSettings().then((s) => { screenshotKey = s.screenshotKey; });
  api.onSettingsChanged((s) => { screenshotKey = s.screenshotKey; });
  window.addEventListener('keydown', (event) => {
    if (isPicking()) return; // that key press is the answer to "Press the key you want"
    if (event.key === 'Tab' && event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!event.repeat) { if (isOpen) close(); else open(); }
      return;
    }
    if (chordOf(event) === screenshotKey) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!event.repeat) void takeScreenshot();
      return;
    }
    if (!isOpen) return;
    if (event.key === 'F11') return event.preventDefault(); // main switches fullscreen; this stops Electron doing it again
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!event.repeat && !(windows.front === 'shots' && shots.back())) close();
    }
  }, true);
  // While it's open, nothing typed reaches the game (which listens on the document).
  for (const type of ['keydown', 'keyup', 'keypress'] as const) {
    root.addEventListener(type, (event) => event.stopPropagation());
    window.addEventListener(type, (event) => {
      if (isOpen && !isPicking() && !root.contains(event.target as Node)) event.stopImmediatePropagation();
    }, true);
  }
  // Closing the window right after typing still saves.
  window.addEventListener('pagehide', () => notes.flush());

  document.getElementById('overlay-button')!.addEventListener('click', open);

  return { get isOpen() { return isOpen; }, open, close };
}
