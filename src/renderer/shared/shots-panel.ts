// The Screenshots screen: a grid of a game's screenshots, and one of them big.
import { api } from './api';
import { withIcon } from './icons';
import { mascot } from './mascot';
import type { Screenshot } from '../../shared/notes';
import { chordLabel, pickKey } from './key-picker';
import { button, confirmingButton, el, reloadOnChange } from './hub-parts';

const watch = reloadOnChange((callback) => api.onScreenshotsChanged(callback));

export interface ShotsPanel {
  element: HTMLElement;
  show(): Promise<void>;
  /** Back from the big picture to the grid. False if there was nothing to go back from. */
  back(): boolean;
}

export const shotUrl = (gameId: string, file: string) => `flagship-media://shot/${gameId}/${file}`;

/** take: takes a new screenshot (only while the game is open). */
export function createShotsPanel(gameId: string, take?: () => Promise<unknown>): ShotsPanel {
  const root = el('div', 'shots');
  let shots: Screenshot[] = [];
  let big: number | null = null; // index of the one being looked at

  const bar = el('div', 'shots-bar');
  const count = el('span', 'shots-count');
  const hint = el('p', 'shots-hint');
  hint.setAttribute('role', 'status');
  hint.hidden = true;
  const say = (message: string) => { hint.textContent = message; hint.hidden = !message; };
  const takeButton = button('Take screenshot', 'primary', 'camera', () => { void take?.(); });
  const changeKey = button('Change key', '', 'keyboard', async () => {
    const key = await pickKey(say);
    if (!key) return;
    await api.setScreenshotKey(key);
    say(`Done. ${chordLabel(key)} takes a screenshot now.`);
  });
  if (take) bar.append(takeButton);
  const folder = button('Open folder', '', 'folder', () => { void api.showScreenshots(gameId); });
  bar.append(folder);
  if (take) bar.append(changeKey);
  bar.append(count);

  const grid = el('div', 'shots-grid');

  const viewer = el('div', 'shot-viewer');
  const picture = document.createElement('img');
  picture.className = 'shot-big';
  const tools = el('div', 'shot-tools');
  const when = el('span', 'shot-when');
  const previous = button('', '', 'chevron-left', () => look((big ?? 0) - 1));
  previous.setAttribute('aria-label', 'Newer screenshot');
  const next = button('', '', 'chevron-right', () => look((big ?? 0) + 1));
  next.setAttribute('aria-label', 'Older screenshot');
  const copy = button('Copy image', '', 'copy', async () => {
    const shot = shots[big ?? -1];
    const ok = shot && await api.copyScreenshot(gameId, shot.file).catch(() => false);
    withIcon(copy, 'copy', ok ? 'Copied ✓' : "Couldn't copy");
    window.setTimeout(() => withIcon(copy, 'copy', 'Copy image'), 1500);
  });
  const reveal = button('Show in folder', '', 'folder', () => { const shot = shots[big ?? -1]; if (shot) void api.showScreenshots(gameId, shot.file); });
  const remove = confirmingButton('Delete', 'Really delete?', 'trash', async () => {
    const at = big;
    const shot = at === null ? undefined : shots[at];
    if (at === null || !shot) return;
    await api.deleteScreenshot(gameId, shot.file);
    shots = shots.filter((s) => s !== shot);
    big = shots.length ? Math.min(at, shots.length - 1) : null;
    render();
  });
  const backButton = button('Back', '', 'library', () => { back(); });
  withIcon(backButton, 'chevron-left', 'All screenshots');
  tools.append(backButton, when, previous, next, copy, reveal, remove);
  viewer.append(tools, picture);

  const empty = el('div', 'hub-empty');
  const emptyTitle = el('b');
  emptyTitle.textContent = 'No screenshots yet';
  const emptyText = el('p');
  empty.append(mascot('sleepy', 'hub-mascot'), emptyTitle, emptyText);

  const showKey = (key: string) => {
    withIcon(takeButton, 'camera', `Take screenshot (${chordLabel(key)})`);
    emptyText.textContent = `Press ${chordLabel(key)} while playing to save a picture of the game.`;
  };
  void api.getSettings().then((s) => showKey(s.screenshotKey));
  if (take) api.onSettingsChanged((s) => { showKey(s.screenshotKey); say(''); });

  root.append(bar, hint, grid, viewer, empty);

  const dateText = (shot: Screenshot) => new Date(shot.takenAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

  function render(): void {
    if (big !== null && !shots[big]) big = null;
    const looking = big !== null;
    empty.hidden = shots.length > 0;
    folder.hidden = shots.length === 0;
    count.textContent = shots.length ? `${shots.length} screenshot${shots.length === 1 ? '' : 's'}` : '';
    bar.hidden = looking || (shots.length === 0 && !take);
    grid.hidden = looking || shots.length === 0;
    viewer.hidden = !looking;
    if (looking) {
      const shot = shots[big!];
      picture.src = shotUrl(gameId, shot.file);
      picture.alt = `Screenshot from ${dateText(shot)}`;
      when.textContent = dateText(shot);
      previous.disabled = big === 0;
      next.disabled = big === shots.length - 1;
      return;
    }
    grid.replaceChildren(...shots.map((shot, i) => {
      const item = el('button', 'shot') as HTMLButtonElement;
      item.type = 'button';
      const img = document.createElement('img');
      img.loading = 'lazy';
      img.src = shotUrl(gameId, shot.file);
      img.alt = '';
      const label = el('span');
      label.textContent = dateText(shot);
      item.append(img, label);
      item.addEventListener('click', () => look(i));
      return item;
    }));
  }

  function look(index: number): void { big = index; render(); }

  function back(): boolean {
    if (big === null) return false;
    big = null;
    render();
    return true;
  }

  async function show(): Promise<void> {
    const current = big === null ? undefined : shots[big]?.file;
    shots = await api.listScreenshots(gameId);
    const at = shots.findIndex((s) => s.file === current);
    big = at >= 0 ? at : null;
    render();
  }
  watch(gameId, root, () => { void show(); }); // taken or deleted in another window
  render();

  return { element: root, show, back };
}
