import { api, Game } from '../shared/api';
import { resolveProfile } from '../../shared/settings';
import { LIBRARY_SORTS, LibrarySort, moveInOrder, sortGames } from '../../shared/library-sort';
import { initStoreCurator, openAddToStore } from './store-curator';
import { initStoreView, showStore, storeGameFor, viewInStore } from './store-view';
import { fillIcons } from '../shared/icons';
import { fillMascots, mascot } from '../shared/mascot';
import { createHub } from '../shared/hub';
import { createNotesPanel } from '../shared/notes-panel';
import { createShotsPanel } from '../shared/shots-panel';
import { filterByCollection, initCollections, openCollection, openPicker } from './collections-view';
import { initTour, startTour } from './tour';
import { ask } from '../shared/dialogs';
import { currentDownload, currentDownloads, downloadActions, initDownloadsView, onDownloads, statusLine } from './downloads-view';
import { formatBytes, isActive } from '../../shared/downloads';
import type { DownloadItem } from '../../shared/downloads';
import { parseProjectInput } from '../../shared/project-input';
import { renderAbout } from '../shared/about';
import {
  GameConfig, checkForUpdates, chooseNewGameSettings, fillProfileSelect, getSettings, initSettings, openGameSettings, renderSettingsPage,
} from './settings-view';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
fillIcons(); // the line icons written into the page's HTML
fillMascots(); // and Penny, the mascot, in the empty pages

const grid = $<HTMLDivElement>('grid');
const empty = $<HTMLDivElement>('empty');
const count = $<HTMLSpanElement>('count');
const form = $<HTMLFormElement>('add-form');
const input = $<HTMLInputElement>('add-input');
const addProfile = $<HTMLSelectElement>('add-profile');
const addButton = $<HTMLButtonElement>('add-button');
const status = $<HTMLDivElement>('status');
const statusText = $<HTMLSpanElement>('status-text');
const progressBar = $<HTMLDivElement>('progress-bar');
const template = $<HTMLTemplateElement>('card-template');

// ---------- navigation ----------
const libraryView = $<HTMLElement>('library-view');
const settingsView = $<HTMLElement>('settings-view');
const storeView = $<HTMLElement>('store-view');
const downloadsView = $<HTMLElement>('downloads-view');
const settingsButton = $<HTMLButtonElement>('nav-settings');
type MainView = 'library' | 'store' | 'downloads';
let lastMainView: MainView = 'library'; // where closing Settings goes back to

function showView(view: MainView | 'settings') {
  libraryView.hidden = view !== 'library';
  settingsView.hidden = view !== 'settings';
  storeView.hidden = view !== 'store';
  downloadsView.hidden = view !== 'downloads';
  settingsButton.classList.toggle('active', view === 'settings');
  $('tab-library').classList.toggle('active', view === 'library');
  $('tab-store').classList.toggle('active', view === 'store');
  $('tab-downloads').classList.toggle('active', view === 'downloads');
  if (view !== 'settings') lastMainView = view;
  if (view === 'settings') renderSettingsPage();
  if (view === 'store') showStore();
  window.scrollTo(0, 0);
}
settingsButton.addEventListener('click', () => showView(settingsView.hidden ? 'settings' : lastMainView));
$('nav-library').addEventListener('click', () => showView('library'));
$('tab-library').addEventListener('click', () => showView('library'));
$('tab-store').addEventListener('click', () => showView('store'));
$('tab-downloads').addEventListener('click', () => showView('downloads'));
initTour({
  showView,
  currentView: () => (!settingsView.hidden ? 'settings' : !storeView.hidden ? 'store' : !downloadsView.hidden ? 'downloads' : 'library'),
});
$('tour-replay').addEventListener('click', startTour);
document.addEventListener('keydown', (event) => {
  const dialogOpen = document.querySelector('dialog[open]');
  if (event.key === 'Escape' && !settingsView.hidden && !dialogOpen) showView(lastMainView);
});

// ---------- status bar ----------
let hideTimer: number | undefined;
let pillShowsDownload = false;
const statusMascot = $<HTMLSpanElement>('status-mascot');
/** Penny in the status pill: cheering for good news, sad for errors, gone otherwise. */
function setStatusMascot(mood: 'cheer' | 'sad' | null) {
  statusMascot.hidden = !mood;
  statusMascot.replaceChildren(...(mood ? [mascot(mood)] : []));
}
function showStatus(text: string, opts: { error?: boolean; progress?: number; autoHide?: boolean } = {}) {
  window.clearTimeout(hideTimer);
  pillShowsDownload = false;
  setStatusMascot(opts.error ? 'sad' : opts.autoHide && opts.progress === 1 ? 'cheer' : null);
  $('status-actions').replaceChildren();
  status.classList.remove('clickable');
  status.hidden = false;
  status.classList.toggle('error', !!opts.error);
  statusText.textContent = text;
  progressBar.style.width = `${Math.round((opts.progress ?? 0) * 100)}%`;
  if (opts.autoHide) hideTimer = window.setTimeout(() => { status.hidden = true; }, 4000);
}

// While something downloads, the pill shows it with Pause / Cancel; clicking its text opens the Downloads page.
function showDownloadPill(items: DownloadItem[]): void {
  const active = items.filter(isActive);
  const current = currentDownload(active);
  if (!current) {
    if (pillShowsDownload) { status.hidden = true; pillShowsDownload = false; $('status-actions').replaceChildren(); }
    return;
  }
  window.clearTimeout(hideTimer);
  if (!pillShowsDownload) setStatusMascot(null);
  pillShowsDownload = true;
  status.hidden = false;
  status.classList.remove('error');
  status.classList.add('clickable');
  const more = active.length - 1;
  statusText.textContent = `${current.title}: ${statusLine(current, false, true)}${more > 0 ? ` · ${more} more queued` : ''}`;
  progressBar.style.width = `${Math.round((current.status === 'saving' ? 1 : current.fraction) * 100)}%`;
  $('status-actions').replaceChildren(...downloadActions(current));
}
statusText.addEventListener('click', () => { if (pillShowsDownload) showView('downloads'); });

// ---------- formatting ----------
function formatPlaytime(seconds: number): string {
  if (seconds < 60) return seconds > 0 ? 'Played < 1 min' : 'Never played';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min played`;
  const hours = seconds / 3600;
  return `${hours < 10 ? hours.toFixed(1) : Math.round(hours)} hrs played`;
}

// ---------- grid ----------
function closeAllMenus() {
  document.querySelectorAll<HTMLElement>('.card-dropdown').forEach((m) => { m.hidden = true; });
}
document.addEventListener('click', closeAllMenus);

function renderCard(game: Game): HTMLElement {
  const card = (template.content.cloneNode(true) as DocumentFragment).firstElementChild as HTMLElement;
  card.dataset.id = game.id;

  const img = card.querySelector('img')!;
  if (game.hasThumbnail) {
    // Cache-bust so a re-download shows the fresh thumbnail.
    img.src = `flagship-media://thumb/${game.id}?t=${encodeURIComponent(game.addedAt)}`;
    img.onerror = () => img.classList.add('missing');
  } else {
    img.classList.add('missing');
  }

  card.querySelector('.card-title')!.textContent = game.title;
  (card.querySelector('.card-title') as HTMLElement).title = game.title;
  // Line 1: who made it. Line 2: playtime and how much space it takes.
  const meta = card.querySelector<HTMLElement>('.card-meta')!;
  meta.textContent = `by ${game.author}`;
  meta.title = meta.textContent; // full text on hover if it gets cut off
  const stats = card.querySelector<HTMLElement>('.card-stats')!;
  stats.textContent = [formatPlaytime(game.playtimeSeconds), game.sizeBytes ? formatBytes(game.sizeBytes) : ''].filter(Boolean).join(' · ');
  stats.title = game.sizeBytes ? `${stats.textContent} on this computer` : stats.textContent;

  const customCount = Object.keys(game.settings ?? {}).length + (game.username ? 1 : 0);
  // Badge: the profile, if the game picked one other than the default, plus how many tweaks it has.
  const settings = getSettings();
  const explicit = game.profile && settings.profiles.some((p) => p.id === game.profile) && game.profile !== settings.defaultProfile;
  const parts: string[] = [];
  if (explicit) parts.push(resolveProfile(settings, game.profile).name);
  if (customCount) parts.push(explicit ? `+${customCount}` : `${customCount} tweak${customCount === 1 ? '' : 's'}`);
  const badge = card.querySelector<HTMLElement>('.card-badge')!;
  badge.hidden = parts.length === 0;
  badge.textContent = parts.join(' ');
  badge.title = `Profile: ${resolveProfile(settings, game.profile).name}${customCount ? `, ${customCount} setting${customCount === 1 ? '' : 's'} changed for this game` : ''}`;

  card.querySelector('.card-art')!.addEventListener('click', () => api.playGame(game.id));
  enableDrag(card, game.id);

  const fav = card.querySelector<HTMLButtonElement>('.card-fav')!;
  const favLabel = game.favorite ? 'Remove from favorites' : 'Add to favorites';
  fav.setAttribute('aria-pressed', String(game.favorite));
  fav.title = favLabel;
  fav.setAttribute('aria-label', favLabel);
  fav.addEventListener('click', () => api.setFavorite(game.id, !game.favorite)); // library:changed re-renders
  card.querySelector<HTMLElement>('[data-action="favorite"]')!.textContent = favLabel;
  const collection = openCollection();
  const leave = card.querySelector<HTMLElement>('[data-action="leave-collection"]')!;
  leave.hidden = !collection;
  leave.textContent = collection ? `Remove from ${collection.name}` : '';
  card.querySelector<HTMLElement>('[data-action="store"]')!.hidden = !getSettings().storeCurator;

  const menu = card.querySelector<HTMLElement>('.card-dropdown')!;
  card.querySelector('.card-menu')!.addEventListener('click', (event) => {
    event.stopPropagation();
    const wasHidden = menu.hidden;
    closeAllMenus();
    menu.hidden = !wasHidden;
    // "View in Store" only for games that are in the Store.
    if (wasHidden) void storeGameFor(game.id).then((g) => { menu.querySelector<HTMLElement>('[data-action="view-store"]')!.hidden = !g; });
  });

  menu.addEventListener('click', async (event) => {
    const action = (event.target as HTMLElement).dataset.action;
    if (action === 'favorite') api.setFavorite(game.id, !game.favorite);
    if (action === 'store') openAddToStore(game);
    if (action === 'collections') openPicker(game);
    if (action === 'leave-collection' && collection) void api.setInCollection(collection.id, game.id, false);
    if (action === 'about') openAbout(game);
    if (action === 'notes') openHub(game);
    if (action === 'view-store') void viewInStore(game.id, () => showView('store'));
    if (action === 'settings') openGameSettings(game);
    if (action === 'scratch') api.openOnScratch(game.id);
    if (action === 'redownload') await addGame(game.id, game.profile);
    if (action === 'remove') {
      // Notes live with the game, so removal is a real loss; confirm first.
      if (await ask(`Remove "${game.title}" from your library?`, { detail: 'Its notes and downloaded files will be deleted. Screenshots are kept.', confirm: 'Remove', danger: true })) {
        await api.removeGame(game.id);
        await refresh();
      }
    }
  });

  return card;
}

// ---------- Notes & screenshots (the same screens as the overlay in a game) ----------
const hubDialog = $<HTMLDialogElement>('hub-dialog');
let hubBack: () => boolean = () => false;
let hubFlush: () => void = () => {};
function openHub(game: Game): void {
  const notes = createNotesPanel(game.id);
  const shots = createShotsPanel(game.id);
  const hub = createHub([
    { id: 'notes', label: 'Notes', icon: 'note', element: notes.element, show: notes.show },
    { id: 'shots', label: 'Screenshots', icon: 'camera', element: shots.element, show: shots.show },
  ], notes.flush);
  hubBack = () => hub.current === 'shots' && shots.back();
  hubFlush = notes.flush;
  $('hub-title').textContent = game.title;
  $('hub-content').replaceChildren(hub.tabs, hub.body);
  hubDialog.showModal();
  void hub.select('notes');
}
$('hub-close').addEventListener('click', () => hubDialog.close());
hubDialog.addEventListener('cancel', (event) => { if (hubBack()) event.preventDefault(); }); // Esc: big picture → grid → closed
hubDialog.addEventListener('close', () => { hubFlush(); $('hub-content').replaceChildren(); });
window.addEventListener('pagehide', () => hubFlush());

// ---------- About & controls (the creator's instructions and notes, saved when the game was added) ----------
const aboutDialog = $<HTMLDialogElement>('about-dialog');
let aboutGame: Game | null = null;
function openAbout(game: Game): void {
  aboutGame = game;
  $('about-title').textContent = game.title;
  renderAbout($('about-body'), game, "The creator didn't write instructions or notes for this game.");
  aboutDialog.showModal();
}
$('about-close').addEventListener('click', () => aboutDialog.close());
$('about-done').addEventListener('click', () => aboutDialog.close());
$('about-scratch').addEventListener('click', () => { if (aboutGame) api.openOnScratch(aboutGame.id); });

// ---------- sorting ----------
const sortSelect = $<HTMLSelectElement>('library-sort');
sortSelect.replaceChildren(...LIBRARY_SORTS.map((s) => new Option(s.label, s.id)));
sortSelect.addEventListener('change', () => api.setSettings({ librarySort: sortSelect.value as LibrarySort }));

// Card size: moves live while dragging, saved when let go.
const scaleSlider = $<HTMLInputElement>('library-scale');
const shelves = $<HTMLElement>('shelves');
const scaleText = $<HTMLInputElement>('library-scale-value');
const setCardScale = (value: number) => {
  shelves.style.setProperty('--library-scale', String(value));
  if (document.activeElement !== scaleText) scaleText.value = String(Math.round(value * 100));
};

// The percentage is also a little text box: type a number, Enter (or click away) applies, Escape cancels.
const applyTypedScale = () => {
  const typed = parseFloat(scaleText.value.replace(',', '.'));
  const current = getSettings().libraryScale;
  const value = Number.isFinite(typed) ? Math.min(200, Math.max(50, Math.round(typed))) / 100 : current;
  scaleText.value = String(Math.round(value * 100));
  scaleSlider.value = String(value);
  setCardScale(value);
  if (value !== current) api.setSettings({ libraryScale: value });
};
scaleText.addEventListener('focus', () => scaleText.select());
scaleText.addEventListener('input', () => { scaleText.value = scaleText.value.replace(/[^\d.,]/g, ''); });
scaleText.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') scaleText.blur(); // blur applies
  if (event.key === 'Escape') {
    scaleText.value = String(Math.round(getSettings().libraryScale * 100));
    scaleText.blur();
  }
  if (event.key === 'ArrowUp' || event.key === 'ArrowDown') { // nudge by 5%
    event.preventDefault();
    const now = parseFloat(scaleText.value) || 100;
    scaleText.value = String(Math.min(200, Math.max(50, now + (event.key === 'ArrowUp' ? 5 : -5))));
    applyTypedScale();
    scaleText.select();
  }
});
scaleText.addEventListener('blur', applyTypedScale);
scaleSlider.addEventListener('input', () => setCardScale(Number(scaleSlider.value)));
scaleSlider.addEventListener('change', () => api.setSettings({ libraryScale: Number(scaleSlider.value) }));
scaleSlider.addEventListener('dblclick', () => { scaleSlider.value = '1'; setCardScale(1); api.setSettings({ libraryScale: 1 }); });

let refreshTurn = 0;
let fullOrder: string[] = []; // every game as sorted now, also those the open collection leaves out

async function refresh() {
  const turn = ++refreshTurn;
  const settings = getSettings();
  sortSelect.value = settings.librarySort;
  if (document.activeElement !== scaleSlider) scaleSlider.value = String(settings.libraryScale);
  setCardScale(settings.libraryScale);
  const all = sortGames(await api.listGames(), settings.librarySort, false, settings.customOrder);
  const games = await filterByCollection(all);
  if (turn !== refreshTurn) return; // a newer refresh is on its way
  const collection = openCollection();
  fullOrder = [...all.filter((g) => g.favorite), ...all.filter((g) => !g.favorite)].map((g) => g.id);
  const favorites = games.filter((g) => g.favorite);
  const others = games.filter((g) => !g.favorite);
  $('library-tools').hidden = all.length === 0;
  // Favorites live on their own shelf only; the rest go under "Other games" (heading only when there are favorites).
  $('favorites-shelf').hidden = favorites.length === 0;
  $('other-shelf').hidden = others.length === 0 && favorites.length > 0;
  $('all-title').hidden = favorites.length === 0;
  $('favorites-count').textContent = String(favorites.length);
  $('other-count').textContent = String(others.length);
  $('favorites-grid').replaceChildren(...favorites.map(renderCard));
  grid.replaceChildren(...others.map(renderCard));
  empty.hidden = all.length > 0;
  $('collection-empty').hidden = !collection || games.length > 0;
  if (collection) $('collection-empty-title').textContent = `Nothing in ${collection.name} yet`;
  const totalBytes = games.reduce((sum, g) => sum + (g.sizeBytes ?? 0), 0);
  count.textContent = games.length ? `${games.length} game${games.length === 1 ? '' : 's'} · ${formatBytes(totalBytes)}` : '';
  count.title = games.length ? `${collection ? 'These' : 'Your'} games take up ${formatBytes(totalBytes)} on this computer` : '';
}

// ---------- drag to reorder ----------
// Dragging a card puts the library in Custom order, starting from whatever order you were looking at.
let dragging: { id: string; shelf: Element | null } | null = null;

function clearDropMarks(): void {
  document.querySelectorAll('.card.drop-before, .card.drop-after').forEach((c) => c.classList.remove('drop-before', 'drop-after'));
}

function enableDrag(card: HTMLElement, id: string): void {
  card.addEventListener('dragstart', (event) => {
    dragging = { id, shelf: card.closest('.grid') };
    event.dataTransfer!.effectAllowed = 'copyMove'; // move in the grid, copy onto a collection
    event.dataTransfer!.setData('text/plain', id);
    closeAllMenus();
    requestAnimationFrame(() => { card.classList.add('dragging'); document.body.classList.add('dragging-game'); });
  });
  card.addEventListener('dragend', () => {
    card.classList.remove('dragging');
    document.body.classList.remove('dragging-game');
    clearDropMarks();
    dragging = null;
  });
  card.addEventListener('dragover', (event) => {
    // Only within the same shelf (moving between Favorites and Other games is what the star is for).
    if (!dragging || dragging.id === id || card.closest('.grid') !== dragging.shelf) return;
    event.preventDefault();
    event.dataTransfer!.dropEffect = 'move';
    const box = card.getBoundingClientRect();
    const after = event.clientX > box.left + box.width / 2;
    clearDropMarks();
    card.classList.add(after ? 'drop-after' : 'drop-before');
  });
  card.addEventListener('dragleave', (event) => {
    if (!card.contains(event.relatedTarget as Node)) card.classList.remove('drop-before', 'drop-after');
  });
  card.addEventListener('drop', async (event) => {
    if (!dragging) return;
    event.preventDefault();
    const after = card.classList.contains('drop-after');
    const moved = dragging.id;
    clearDropMarks();
    // The whole library's order, so rearranging inside a collection doesn't forget where the other games go.
    const wasCustom = getSettings().librarySort === 'custom';
    await api.setSettings({ customOrder: moveInOrder(fullOrder, moved, id, after), librarySort: 'custom' });
    if (!wasCustom) showStatus('Sorted by Custom now. Drag games around to arrange them.', { progress: 1, autoHide: true });
  });
}

// ---------- adding ----------
// The profile dropdown in the add bar: every profile, plus "Customize…" to pick settings before downloading.
const CUSTOM = '__custom__';
const customizeButton = $<HTMLButtonElement>('add-customize');
let customAdd: GameConfig | null = null; // settings picked with Customize…, used for the next game added
let lastProfileChoice = '';

function renderAddProfile(): void {
  fillProfileSelect(addProfile, customAdd ? customAdd.profile : (lastProfileChoice || null), true);
  if (customAdd) {
    const changes = Object.keys(customAdd.overrides).length;
    const base = resolveProfile(getSettings(), customAdd.profile).name;
    addProfile.append(new Option('⚙ Custom', CUSTOM, false, true));
    addProfile.value = CUSTOM;
    addProfile.title = `Custom settings for the next game: ${base}${changes ? ` + ${changes} change${changes === 1 ? '' : 's'}` : ''}`;
  } else {
    addProfile.title = 'Settings profile for this game';
  }
  customizeButton.classList.toggle('active', !!customAdd);
  customizeButton.title = customAdd ? `${addProfile.title} (click to edit)` : 'Customize settings for this game';
}

addProfile.addEventListener('change', () => {
  if (addProfile.value === CUSTOM) return;
  customAdd = null; // picked a plain profile
  lastProfileChoice = addProfile.value;
  renderAddProfile();
});

customizeButton.addEventListener('click', async () => {
  const start = customAdd ?? { profile: addProfile.value && addProfile.value !== CUSTOM ? addProfile.value : null, overrides: {} };
  const projectId = input.value.match(/\d{3,12}/)?.[0];
  const chosen = await chooseNewGameSettings(start, projectId ? `Scratch project ${projectId}` : '');
  if (chosen) customAdd = chosen;
  renderAddProfile(); // cancelled: back to whatever was picked before
});

/** Queues a download. More can be queued while one is running; they go one at a time (see the Downloads page). */
async function addGame(text: string, profile: string | null, overrides?: GameConfig['overrides'], fromStore = false, hint?: { title?: string; author?: string }): Promise<boolean> {
  if (!text.trim()) return false;
  if (!parseProjectInput(text)) {
    showStatus("That doesn't look like a Scratch project link or ID.", { error: true });
    return false;
  }
  if (!fromStore) {
    input.value = ''; // it's in the queue now
    if (overrides) { customAdd = null; renderAddProfile(); } // custom settings were for that game
  }
  const result = await api.addGame(text, profile, overrides, hint);
  if (result.ok) {
    await refresh();
    // The pill keeps showing the queue while more are downloading.
    if (!currentDownload(currentDownloads().filter(isActive))) {
      showStatus(`Added "${result.game.title}" ✓${fromStore ? " It's in your Library." : ''}`, { progress: 1, autoHide: true });
    }
    return true;
  }
  if (!result.cancelled) showStatus(result.error, { error: true });
  return false;
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  if (customAdd) addGame(input.value, customAdd.profile, customAdd.overrides);
  else addGame(input.value, addProfile.value || null);
});

api.onLibraryChanged(refresh);
api.onGameSettingsChanged(refresh);
initStoreCurator();
initCollections({
  rerender: () => { void refresh(); },
  draggedGame: () => dragging?.id ?? null,
  announce: (text) => showStatus(text, { progress: 1, autoHide: true }),
});
initDownloadsView(() => showView('store'));
onDownloads(showDownloadPill);
initStoreView({
  addGame: (id, profile, overrides, hint) => addGame(id, profile, overrides, true, hint),
  openDownloads: () => showView('downloads'),
  libraryIds: async () => new Set((await api.listGames()).map((g) => g.id)),
});
initSettings({
  onClose: () => showView(lastMainView),
  onChange: () => {
    renderAddProfile();
    refresh();
  },
}).then(() => {
  renderAddProfile();
  refresh();
  checkForUpdates(true); // quiet: only shows a banner if there's something new
  if (!getSettings().tourSeen) startTour(); // first launch: say hi
});
