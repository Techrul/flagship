// The Store page: shelves of verified and recommended games from Techrul/flagship-store.
// Everything shown here came from the internet, so it's only ever put on the page as text (never as HTML).
import { api } from '../shared/api';
import type { StoreGame, StoreResult } from '../../shared/store';
import type { PlayerSettings } from '../../shared/settings';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

export interface StoreViewHooks {
  /** Adds a game with the Store's preset; resolves true if it worked. */
  addGame(id: string, profile: string | null, overrides: Partial<PlayerSettings>): Promise<boolean>;
  libraryIds(): Promise<Set<string>>;
}

let hooks: StoreViewHooks;
let last: StoreResult | null = null;
const adding = new Set<string>();

const compact = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(/\.0$/, '')}k` : String(n));

function renderCard(game: StoreGame, owned: boolean): HTMLElement {
  const card = ($<HTMLTemplateElement>('store-card-template').content.firstElementChild as HTMLElement).cloneNode(true) as HTMLElement;
  card.dataset.id = game.id;
  const img = card.querySelector('img')!;
  img.src = `flagship-media://store-thumb/${game.id}`;
  img.addEventListener('error', () => img.classList.add('missing'));
  card.querySelector<HTMLElement>('.store-badge')!.hidden = !game.verified;
  card.querySelector('.card-title')!.textContent = game.title;
  card.querySelector<HTMLElement>('.card-title')!.title = game.title;
  card.querySelector('.card-meta')!.textContent =
    [game.author && `by ${game.author}`, game.loves && `♥ ${compact(game.loves)}`].filter(Boolean).join(' · ');
  const note = card.querySelector<HTMLElement>('.store-note')!;
  note.textContent = game.note;
  note.hidden = !game.note;
  card.querySelector('.store-tags')!.replaceChildren(...game.tags.map((tag) => {
    const chip = document.createElement('span');
    chip.textContent = tag;
    return chip;
  }));

  const button = card.querySelector<HTMLButtonElement>('.store-add')!;
  if (game.unavailable) {
    button.textContent = 'Unavailable on Scratch';
    button.disabled = true;
  } else if (owned) {
    button.textContent = '▶ Play';
    button.classList.add('owned');
    button.title = 'Already in your library';
    button.addEventListener('click', () => api.playGame(game.id));
  } else if (adding.has(game.id)) {
    button.textContent = 'Adding…';
    button.disabled = true;
  } else {
    button.textContent = 'Add to library';
    button.title = game.preset ? 'Adds it with settings tuned for this game' : 'Adds it with your default settings';
    button.addEventListener('click', async () => {
      adding.add(game.id);
      button.textContent = 'Adding…';
      button.disabled = true;
      try {
        await hooks.addGame(game.id, game.preset?.profile ?? null, game.preset?.settings ?? {});
      } finally {
        adding.delete(game.id);
        await render(); // turns into ▶ Play once it's in the library
      }
    });
  }
  card.querySelector('.store-scratch')!.addEventListener('click', () => api.openOnScratch(game.id));
  return card;
}

function shelf(title: string, ids: string[], result: StoreResult, owned: Set<string>): HTMLElement | null {
  const games = ids.map((id) => result.data.games[id]).filter((g): g is StoreGame => !!g);
  if (!games.length) return null;
  const section = document.createElement('section');
  section.className = 'shelf';
  const heading = document.createElement('h2');
  heading.className = 'shelf-title';
  heading.textContent = title;
  const grid = document.createElement('div');
  grid.className = 'grid';
  grid.append(...games.map((g) => renderCard(g, owned.has(g.id))));
  section.append(heading, grid);
  return section;
}

async function render(): Promise<void> {
  if (!last) return;
  const owned = await hooks.libraryIds();
  const shelves = [
    shelf('⭐ Recommended', last.data.recommended, last, owned),
    shelf('✅ Verified', last.data.verified, last, owned),
  ].filter((s): s is HTMLElement => !!s);
  $('store-shelves').replaceChildren(...shelves);
  const total = Object.keys(last.data.games).length;
  $('store-count').textContent = total ? `${total} game${total === 1 ? '' : 's'}` : '';
  $('store-empty').hidden = shelves.length > 0;
  $('store-empty-title').textContent = last.error && !total ? "Can't reach the Store" : 'The Store is empty';
  $('store-empty-text').textContent = last.error && !total
    ? `${last.error} Check your connection and try Refresh.`
    : 'No games here yet. Check back soon!';
  $('store-status').textContent = last.offline && total ? 'Offline: showing the last saved Store' : '';
}

/** Shows the Store, downloading a fresh copy if the saved one is old (or `force`). */
export async function showStore(force = false): Promise<void> {
  const refresh = $<HTMLButtonElement>('store-refresh');
  refresh.disabled = true;
  if (!last) $('store-status').textContent = 'Loading…';
  try {
    last = await api.getStore(force);
    await render();
  } finally {
    refresh.disabled = false;
  }
}

export function initStoreView(h: StoreViewHooks): void {
  hooks = h;
  $('store-refresh').addEventListener('click', () => showStore(true));
  api.onLibraryChanged(() => { if (!$('store-view').hidden) render(); });
}
