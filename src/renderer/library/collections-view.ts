// Collections in the library: the row of chips above the games, the editor (name + which games), and the
// per-game "Collections…" checklist.
import { api, Game } from '../shared/api';
import { el } from '../shared/hub-parts';
import { icon } from '../shared/icons';
import { ask } from '../shared/dialogs';
import { Collection, MAX_COLLECTION_NAME } from '../../shared/collections';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const row = $('collections');
const editor = $<HTMLDialogElement>('collection-dialog');
const nameInput = $<HTMLInputElement>('collection-name');
const search = $<HTMLInputElement>('collection-search');
const checklist = $('collection-games');
const editorError = $('collection-error');
const picker = $<HTMLDialogElement>('pick-dialog');
const pickList = $('pick-list');
const pickName = $<HTMLInputElement>('pick-name');
const pickError = $('pick-error');

let collections: Collection[] = [];
let games: Game[] = [];
let openId: string | null = null; // the collection being looked at; null = all games
let rerender: () => void = () => {};
let draggedGame: () => string | null = () => null;
let announce: (text: string) => void = () => {};

export const openCollection = (): Collection | null => collections.find((c) => c.id === openId) ?? null;

/** The games to show: all of them, or the open collection's. Call with every game before drawing the grid. */
export async function filterByCollection(all: Game[]): Promise<Game[]> {
  collections = await api.listCollections();
  games = all;
  const open = openCollection();
  if (!open) openId = null; // it was deleted
  drawRow();
  if (!open) return all;
  const inside = new Set(open.games);
  return all.filter((g) => inside.has(g.id));
}

function show(id: string | null): void {
  openId = id;
  rerender();
}

// ---------- the row of chips ----------
function chip(label: string, onClick: () => void, className = ''): HTMLButtonElement {
  const button = el('button', `tag-chip ${className}`.trim());
  button.type = 'button';
  const text = el('span', 'chip-name');
  text.textContent = label;
  button.append(text);
  button.addEventListener('click', onClick);
  return button;
}

/** Dropping a game from the grid on this chip. */
function takesGames(target: HTMLElement, onDrop: (gameId: string) => void, accepts: (gameId: string) => boolean = () => true): void {
  target.addEventListener('dragover', (event) => {
    const id = draggedGame();
    if (!id || !accepts(id)) return;
    event.preventDefault();
    event.dataTransfer!.dropEffect = 'copy';
    target.classList.add('drop-here');
  });
  target.addEventListener('dragleave', (event) => {
    if (!target.contains(event.relatedTarget as Node)) target.classList.remove('drop-here');
  });
  target.addEventListener('drop', (event) => {
    const id = draggedGame();
    target.classList.remove('drop-here');
    if (!id || !accepts(id)) return;
    event.preventDefault();
    onDrop(id);
  });
}

function drawRow(): void {
  const focused = row.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.chip : undefined;
  row.hidden = games.length === 0 && collections.length === 0;
  const chips: HTMLButtonElement[] = [];
  if (collections.length) {
    const all = chip('All games', () => show(null));
    all.dataset.chip = 'all';
    all.classList.toggle('active', !openId);
    all.setAttribute('aria-pressed', String(!openId));
    chips.push(all);
  }
  for (const c of collections) {
    const active = c.id === openId;
    const button = chip(c.name, () => show(active ? null : c.id));
    button.dataset.chip = c.id;
    button.title = c.name;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
    const count = el('b');
    count.textContent = String(c.games.length);
    button.append(count);
    button.addEventListener('contextmenu', (event) => { event.preventDefault(); openEditor(c); });
    takesGames(button, async (gameId) => {
      await api.setInCollection(c.id, gameId, true);
      announce(`Added "${games.find((g) => g.id === gameId)?.title ?? 'the game'}" to ${c.name} ✓`);
    }, (gameId) => !c.games.includes(gameId));
    chips.push(button);
  }
  const open = openCollection();
  if (open) {
    const edit = chip('Edit collection', () => openEditor(open), 'chip-plain');
    edit.dataset.chip = 'edit';
    edit.prepend(icon('edit'));
    chips.push(edit);
  }
  const add = chip('New collection', () => openEditor(null), 'chip-plain');
  add.dataset.chip = 'new';
  add.prepend(icon('plus'));
  takesGames(add, (gameId) => openEditor(null, [gameId]));
  chips.push(add);
  row.replaceChildren(...chips);
  if (focused) chips.find((c) => c.dataset.chip === focused)?.focus();
}

// ---------- a list of checkboxes ----------
function checkRow(label: string, checked: boolean, onChange: (on: boolean) => void, picture?: Node): HTMLLabelElement {
  const line = el('label', 'check-row');
  const box = el('input');
  box.type = 'checkbox';
  box.checked = checked;
  box.addEventListener('change', () => onChange(box.checked));
  const text = el('span');
  text.textContent = label;
  line.append(box, ...(picture ? [picture] : []), text);
  return line;
}

// ---------- the editor ----------
let editing: Collection | null = null;
let chosen = new Set<string>();

function drawChecklist(): void {
  const words = search.value.trim().toLocaleLowerCase();
  const shown = [...games].sort((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' }))
    .filter((g) => !words || g.title.toLocaleLowerCase().includes(words) || g.author.toLocaleLowerCase().includes(words));
  checklist.replaceChildren(...shown.map((g) => {
    const picture = el('span', 'check-thumb');
    if (g.hasThumbnail) {
      const img = el('img');
      img.alt = '';
      img.src = `flagship-media://thumb/${g.id}?t=${encodeURIComponent(g.addedAt)}`;
      img.onerror = () => img.remove();
      picture.append(img);
    }
    return checkRow(g.title, chosen.has(g.id), (on) => {
      if (on) chosen.add(g.id);
      else chosen.delete(g.id);
      drawChosen();
    }, picture);
  }));
  if (!shown.length) {
    const none = el('p', 'dim');
    none.textContent = games.length ? 'No games match that.' : 'Your library is empty.';
    checklist.append(none);
  }
}
function drawChosen(): void {
  $('collection-chosen').textContent = `${chosen.size} game${chosen.size === 1 ? '' : 's'} picked`;
}

export function openEditor(collection: Collection | null, startWith: string[] = []): void {
  editing = collection;
  chosen = new Set(collection?.games ?? startWith);
  $('collection-kicker').textContent = collection ? 'Edit collection' : 'New collection';
  $('collection-title').textContent = collection?.name ?? 'Group some games';
  $('collection-save').textContent = collection ? 'Save' : 'Create';
  $('collection-delete').hidden = !collection;
  nameInput.value = collection?.name ?? '';
  search.value = '';
  search.hidden = games.length < 9;
  editorError.hidden = true;
  drawChecklist();
  drawChosen();
  editor.showModal();
  checklist.scrollTop = 0;
  if (!collection) nameInput.focus();
}

$('collection-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const result = await api.saveCollection(editing?.id ?? null, nameInput.value, [...chosen]);
  if (!result.ok) {
    editorError.textContent = result.error;
    editorError.hidden = false;
    nameInput.focus();
    return;
  }
  editor.close();
  show(result.result.id);
});
nameInput.addEventListener('input', () => { editorError.hidden = true; });
search.addEventListener('input', drawChecklist);
search.addEventListener('keydown', (event) => { if (event.key === 'Enter') event.preventDefault(); }); // searching, not saving
$('collection-close').addEventListener('click', () => editor.close());
$('collection-cancel').addEventListener('click', () => editor.close());
$('collection-delete').addEventListener('click', async () => {
  const target = editing;
  if (!target || !(await ask(`Delete the collection "${target.name}"?`, { detail: 'Its games stay in your library.', confirm: 'Delete', danger: true }))) return;
  await api.deleteCollection(target.id);
  editor.close();
});
$('collection-empty-add').addEventListener('click', () => { const open = openCollection(); if (open) openEditor(open); });

// ---------- "Collections…" on a game ----------
let picking: Game | null = null;

function drawPicker(): void {
  const game = picking;
  if (!game) return;
  pickList.replaceChildren(...collections.map((c) =>
    checkRow(c.name, c.games.includes(game.id), (on) => { void api.setInCollection(c.id, game.id, on); })));
  if (!collections.length) {
    const none = el('p', 'dim');
    none.textContent = 'No collections yet. Name your first one below.';
    pickList.append(none);
  }
}

export function openPicker(game: Game): void {
  picking = game;
  $('pick-title').textContent = game.title;
  pickName.value = '';
  pickError.hidden = true;
  drawPicker();
  picker.showModal();
  if (!collections.length) pickName.focus();
}
$('pick-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!picking) return;
  const result = await api.saveCollection(null, pickName.value, [picking.id]);
  pickError.hidden = result.ok;
  if (!result.ok) { pickError.textContent = result.error; return; }
  pickName.value = '';
  collections = await api.listCollections();
  drawPicker();
});
pickName.addEventListener('input', () => { pickError.hidden = true; });
$('pick-close').addEventListener('click', () => picker.close());
$('pick-done').addEventListener('click', () => picker.close());

export function initCollections(options: { rerender: () => void; draggedGame: () => string | null; announce: (text: string) => void }): void {
  ({ rerender, draggedGame, announce } = options);
  nameInput.maxLength = MAX_COLLECTION_NAME;
  pickName.maxLength = MAX_COLLECTION_NAME;
}
