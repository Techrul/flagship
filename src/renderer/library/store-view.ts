// The Store: a front page (daily spotlight, weekly recommended mix, tag shelves, new games, the All games
// "folder") and a Browse page with search, tags and sorting. Data comes from Techrul/flagship-store.
// Everything shown here came from the internet, so it only ever goes onto the page as text, never as HTML.
import { api } from '../shared/api';
import { fillIcons, icon, setIcon, withIcon } from '../shared/icons';
import { parseProjectInput } from '../../shared/project-input';
import { aboutMessage, renderAbout } from '../shared/about';
import { onDownloads, statusLine } from './downloads-view';
import { isActive } from '../../shared/downloads';
import type { DownloadItem } from '../../shared/downloads';
import { getSettings } from './settings-view';
import type { StoreGame, StoreResult } from '../../shared/store';
import type { PlayerSettings } from '../../shared/settings';
import {
  BROWSE_SORTS, BrowseOptions, BrowseSort, browse, dayNumber, newInStore, pickSurprise, recommendedThisWeek, seededShuffle, spotlight, tagCounts,
  tagShelvesThisWeek,
} from '../../shared/store-browse';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

export interface StoreViewHooks {
  /** Adds a game with the Store's preset; resolves true if it worked. */
  addGame(id: string, profile: string | null, overrides: Partial<PlayerSettings>, hint?: { title?: string; author?: string }): Promise<boolean>;
  openDownloads(): void;
  libraryIds(): Promise<Set<string>>;
}

let hooks: StoreViewHooks;
let last: StoreResult | null = null;
let owned = new Set<string>();
let mode: 'home' | 'browse' = 'home';
const options: BrowseOptions = { query: '', tag: null, sort: 'loves', author: null };

const thumb = (id: string) => `flagship-media://store-thumb/${id}`;
const compact = (n: number) =>
  n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`
  : n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(/\.0$/, '')}k` : String(n);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

function tagChips(container: Element, tags: string[]): void {
  container.replaceChildren(...tags.map((tag) => {
    const chip = document.createElement('span');
    chip.textContent = tag;
    return chip;
  }));
}

/** "by <creator>" where the name is a link to all their games in the Store, plus any extra bits. */
function byline(container: Element, game: StoreGame, extras: (string | false)[] = []): void {
  const parts: (string | Node)[] = [];
  if (game.author) {
    const link = document.createElement('button');
    link.type = 'button';
    link.className = 'author-link';
    link.textContent = game.author;
    link.title = `All games by ${game.author}`;
    link.addEventListener('click', (event) => {
      event.stopPropagation();
      const details = $<HTMLDialogElement>('store-details');
      if (details.open) details.close();
      openBrowse({ author: game.author, tag: null, query: '' });
    });
    parts.push('by ', link);
  }
  for (const extra of extras.filter(Boolean) as string[]) parts.push(parts.length ? ` · ${extra}` : extra);
  container.replaceChildren(...parts);
}

// Downloads that are queued, running or paused, by game ID (from the download manager).
let downloading = new Map<string, DownloadItem>();

function showDownloadProgress(button: HTMLElement, item: DownloadItem): void {
  const compact = button.dataset.compact === 'true';
  withIcon(button, item.status === 'paused' ? 'pause' : 'download', compact || item.status !== 'downloading' ? statusLine(item, true) : `Downloading… ${Math.round(item.fraction * 100)}%`);
  button.style.setProperty('--pct', `${Math.round((item.status === 'saving' ? 1 : item.fraction) * 100)}%`);
  button.title = `${statusLine(item)}. Click to see your downloads`;
}

/** The Download / Play / Downloading… / Unavailable button, shared by cards, the spotlight and details. */
function setupAddButton(button: HTMLButtonElement, game: StoreGame, labels: { add: string; play: string } = { add: 'Download', play: 'Play' }): void {
  const fresh = button.cloneNode(false) as HTMLButtonElement; // drop old listeners
  button.replaceWith(fresh);
  fresh.classList.remove('owned');
  delete fresh.dataset.downloading; // the copy keeps the old button's attributes
  fresh.style.removeProperty('--pct');
  fresh.disabled = false;
  if (game.unavailable) {
    fresh.textContent = 'Unavailable';
    fresh.title = 'This game is no longer shared on Scratch';
    fresh.disabled = true;
  } else if (owned.has(game.id)) {
    withIcon(fresh, 'play', labels.play);
    fresh.title = 'In your library';
    fresh.classList.add('owned');
    fresh.addEventListener('click', (event) => { event.stopPropagation(); api.playGame(game.id); });
  } else if (downloading.has(game.id)) {
    fresh.dataset.downloading = game.id;
    fresh.dataset.compact = String(fresh.classList.contains('scard-add'));
    showDownloadProgress(fresh, downloading.get(game.id)!);
    fresh.addEventListener('click', (event) => { event.stopPropagation(); hooks.openDownloads(); });
  } else {
    withIcon(fresh, 'download', labels.add);
    fresh.title = game.preset ? 'Downloads it to your library, with settings tuned for this game' : 'Downloads it to your library, with your default settings';
    fresh.addEventListener('click', (event) => {
      event.stopPropagation();
      // Queued with the download manager; its updates redraw this button (see applyDownloads).
      void hooks.addGame(game.id, game.preset?.profile ?? null, game.preset?.settings ?? {}, { title: game.title, author: game.author });
    });
  }
}

function renderCard(game: StoreGame): HTMLElement {
  const card = ($<HTMLTemplateElement>('store-card-template').content.firstElementChild as HTMLElement).cloneNode(true) as HTMLElement;
  card.dataset.id = game.id;
  const img = card.querySelector('img')!;
  img.src = thumb(game.id);
  img.addEventListener('error', () => img.classList.add('missing'));
  card.querySelector('.scard-loves')!.textContent = `♥ ${compact(game.loves)}`;
  const starBadge = card.querySelector<HTMLElement>('.scard-recommended')!;
  starBadge.hidden = !game.recommended;
  if (game.recommended) starBadge.replaceChildren(icon('star'));
  const touchBadge = card.querySelector<HTMLElement>('.scard-touch')!;
  touchBadge.hidden = !game.touch;
  if (game.touch) touchBadge.replaceChildren(icon('touch'));
  card.querySelector('.scard-title')!.textContent = game.title;
  card.querySelector<HTMLElement>('.scard-title')!.title = game.title;
  byline(card.querySelector('.scard-author')!, game);
  tagChips(card.querySelector('.store-tags')!, game.tags.slice(0, 3));
  setupAddButton(card.querySelector<HTMLButtonElement>('.scard-add')!, game);
  card.querySelector('.scard-art')!.addEventListener('click', () => openDetails(game));
  return card;
}

const arrowIcon = () => icon('arrow-right'); // (some functions below name a local `icon`)
const rowWatchers: ResizeObserver[] = []; // one per Store row on screen, for its arrows

function row(title: string, sub: string, games: StoreGame[], seeAll?: () => void): HTMLElement | null {
  if (!games.length) return null;
  const section = ($<HTMLTemplateElement>('store-row-template').content.firstElementChild as HTMLElement).cloneNode(true) as HTMLElement;
  section.querySelector('.srow-title')!.textContent = title;
  section.querySelector('.srow-sub')!.textContent = sub;
  const all = section.querySelector<HTMLButtonElement>('.srow-all')!;
  if (seeAll) {
    all.hidden = false;
    all.addEventListener('click', seeAll);
  }
  const track = section.querySelector<HTMLElement>('.srow-track')!;
  track.append(...games.map(renderCard));
  const step = () => track.clientWidth * 0.8;
  const left = section.querySelector<HTMLButtonElement>('.srow-left')!;
  const right = section.querySelector<HTMLButtonElement>('.srow-right')!;
  fillIcons(section);
  left.addEventListener('click', () => track.scrollBy({ left: -step() }));
  right.addEventListener('click', () => track.scrollBy({ left: step() }));
  // Arrows only when there's something to scroll to; each one greys out at its end, and the row's edge
  // fades where more games are hiding.
  const update = () => {
    const max = track.scrollWidth - track.clientWidth;
    section.querySelector<HTMLElement>('.srow-arrows')!.hidden = max <= 4;
    left.disabled = track.scrollLeft <= 4;
    right.disabled = track.scrollLeft >= max - 4;
    section.classList.toggle('more-left', !left.disabled && max > 4);
    section.classList.toggle('more-right', !right.disabled && max > 4);
  };
  track.addEventListener('scroll', update, { passive: true });
  const watcher = new ResizeObserver(update);
  watcher.observe(track);
  rowWatchers.push(watcher);
  requestAnimationFrame(update);
  return section;
}

function renderHero(game: StoreGame | null): void {
  const hero = $('store-hero');
  hero.hidden = !game;
  if (!game) return;
  hero.querySelector<HTMLElement>('.hero-bg')!.style.backgroundImage = `url("${thumb(game.id)}")`;
  const heroImg = hero.querySelector<HTMLImageElement>('.hero-art img')!;
  heroImg.classList.remove('missing');
  heroImg.onerror = () => heroImg.classList.add('missing'); // no broken-image icon if the thumbnail can't load
  heroImg.src = thumb(game.id);
  hero.querySelector('.hero-title')!.textContent = game.title;
  byline(hero.querySelector('.hero-author')!, game, [game.touch && '👆 Works with touch']);
  const note = hero.querySelector<HTMLElement>('.hero-note')!;
  note.querySelector('.note-text')!.textContent = game.note;
  note.hidden = !game.note;
  tagChips(hero.querySelector('.hero-tags')!, game.tags);
  hero.querySelector('.hero-stats')!.textContent =
    `♥ ${compact(game.loves)} loves · ★ ${compact(game.favorites)} favorites · 👁 ${compact(game.views)} views`;
  setupAddButton(hero.querySelector<HTMLButtonElement>('.hero-add')!, game);
  hero.querySelector<HTMLButtonElement>('.hero-more')!.onclick = () => openDetails(game);
  renderHeroSide(game);
  hero.querySelector<HTMLButtonElement>('.hero-art')!.onclick = () => openDetails(game);
}

/** "Also worth a look": up to 4 other picks beside the spotlight (wide windows only), changing daily with it. */
function renderHeroSide(spot: StoreGame): void {
  const data = last!.data;
  const now = Date.now();
  // Prefer verified games that aren't already in the Recommended row below (a different set each day), and
  // only fall back to that row when the Store is small.
  const inRow = new Set(recommendedThisWeek(data, now, 8, spot.id).map((g) => g.id));
  const others = seededShuffle(data.verified, dayNumber(now)).filter((id) => !inRow.has(id));
  const seen = new Set([spot.id]);
  const picks: StoreGame[] = [];
  for (const id of [...others, ...inRow]) {
    const g = data.games[id];
    if (picks.length === 4) break;
    if (!g || g.unavailable || seen.has(id)) continue;
    seen.add(id);
    picks.push(g);
  }
  const side = $('store-hero').querySelector<HTMLElement>('.hero-side')!;
  side.hidden = picks.length === 0;
  side.querySelector('.hero-side-list')!.replaceChildren(...picks.map((g) => {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'side-item';
    const img = document.createElement('img');
    img.alt = '';
    img.loading = 'lazy';
    img.addEventListener('error', () => img.classList.add('missing'));
    img.src = thumb(g.id);
    const text = document.createElement('span');
    text.className = 'side-text';
    const title = document.createElement('b');
    title.textContent = g.title;
    const meta = document.createElement('span');
    meta.textContent = [g.author && `by ${g.author}`, `♥ ${compact(g.loves)}`].filter(Boolean).join(' · ');
    text.append(title, meta);
    item.append(img, text);
    item.title = g.title;
    item.addEventListener('click', () => openDetails(g));
    return item;
  }));
}

/** 🏆 Staff pick: the curator's current pick, with their message. Past picks get their own row. */
function staffSection(): HTMLElement | null {
  const pick = last!.data.staffPicks[0];
  const game = pick && last!.data.games[pick.id];
  if (!game || game.unavailable) return null;
  const section = document.createElement('section');
  section.className = 'staff';
  const heading = document.createElement('h2');
  heading.className = 'srow-title';
  heading.textContent = '🏆 Staff pick';
  const head = document.createElement('div');
  head.className = 'srow-head';
  head.append(heading);

  const card = document.createElement('div');
  card.className = 'staff-card';
  const art = document.createElement('button');
  art.type = 'button';
  art.className = 'staff-art';
  art.title = 'Details';
  const img = document.createElement('img');
  img.alt = '';
  img.addEventListener('error', () => img.classList.add('missing'));
  img.src = thumb(game.id);
  art.append(img);
  art.addEventListener('click', () => openDetails(game));

  const info = document.createElement('div');
  info.className = 'staff-info';
  const title = document.createElement('h3');
  title.textContent = game.title;
  const author = document.createElement('p');
  author.className = 'dim';
  byline(author, game, [game.touch && '👆 Works with touch']);
  info.append(title, author);
  if (pick.message) {
    const quote = document.createElement('blockquote');
    quote.className = 'staff-quote';
    quote.textContent = `“${pick.message}”`;
    if (pick.signed) {
      const signed = document.createElement('span');
      signed.className = 'staff-signed';
      signed.textContent = `— ${pick.signed}`;
      quote.append(signed);
    }
    info.append(quote);
  }
  const tags = document.createElement('div');
  tags.className = 'store-tags';
  tagChips(tags, game.tags);
  const stats = document.createElement('p');
  stats.className = 'hero-stats';
  stats.textContent = `♥ ${compact(game.loves)} loves · ★ ${compact(game.favorites)} favorites · 👁 ${compact(game.views)} views`;
  const actions = document.createElement('div');
  actions.className = 'hero-actions';
  const add = document.createElement('button');
  add.type = 'button';
  add.className = 'store-add';
  const more = document.createElement('button');
  more.type = 'button';
  more.className = 'secondary-button';
  more.textContent = 'Details';
  more.addEventListener('click', () => openDetails(game));
  actions.append(add, more);
  info.append(tags, stats, actions);
  setupAddButton(add, game);
  card.append(art, info);
  section.append(head, card);
  return section;
}

function folderTile(count: number): HTMLElement {
  const folder = document.createElement('button');
  folder.type = 'button';
  folder.className = 'folder-tile';
  const icon = document.createElement('span');
  icon.className = 'folder-icon';
  icon.textContent = '🗂️';
  const text = document.createElement('span');
  text.className = 'folder-text';
  const b = document.createElement('b');
  b.textContent = `All games (${count})`;
  const s = document.createElement('span');
  s.textContent = 'Every game in the Store, each one tested in Flagship.';
  text.append(b, s);
  const go = document.createElement('span');
  go.className = 'folder-go go-link';
  const goText = document.createElement('span');
  goText.textContent = 'Browse all';
  go.append(goText, arrowIcon());
  folder.append(icon, text, go);
  folder.addEventListener('click', () => openBrowse({ tag: null, query: '' }));
  return folder;
}

function tagSection(tags: { tag: string; count: number }[]): HTMLElement | null {
  if (!tags.length) return null;
  const section = document.createElement('section');
  section.className = 'srow';
  const head = document.createElement('div');
  head.className = 'srow-head';
  const h = document.createElement('h2');
  h.className = 'srow-title';
  h.textContent = '🏷️ Browse by tag';
  head.append(h);
  const chips = document.createElement('div');
  chips.className = 'tag-chips';
  chips.append(...tags.slice(0, 24).map(({ tag, count }) => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'tag-chip';
    const n = document.createElement('b');
    n.textContent = String(count);
    chip.append(tag, ' ', n);
    chip.addEventListener('click', () => openBrowse({ tag, query: '' }));
    return chip;
  }));
  section.append(head, chips);
  return section;
}

function renderHome(): void {
  const data = last!.data;
  const now = Date.now();
  const spot = spotlight(data, now);
  renderHero(spot);
  const gameCount = Object.values(data.games).filter((g) => !g.unavailable).length;
  const touchGames = Object.values(data.games).filter((g) => g.touch && !g.unavailable).sort((a, b) => b.loves - a.loves);
  const pastPicks = data.staffPicks.slice(1).map((p) => data.games[p.id]).filter((g) => g && !g.unavailable);
  const rows: (HTMLElement | null)[] = [
    staffSection(),
    row('⭐ Recommended this week', data.recommended.length > 8 ? 'A new mix every Monday' : '', recommendedThisWeek(data, now, 8, spot?.id),
      () => openBrowse({ recommendedOnly: true, tag: null, query: '' })),
    folderTile(gameCount),
    row('🆕 New in the Store', '', newInStore(data, 12), () => openBrowse({ sort: 'newest', tag: null, query: '' })),
    touchGames.length >= 3
      ? row('👆 Works with touch', 'Play these on a touchscreen', touchGames.slice(0, 12), () => openBrowse({ touchOnly: true, tag: null, query: '' }))
      : null,
    row('🏆 Past staff picks', '', pastPicks),
    tagSection(tagCounts(data)),
    ...tagShelvesThisWeek(data, now, 2, 3).map(({ tag, games }) =>
      row(`🎮 ${tag[0].toUpperCase()}${tag.slice(1)}`, 'Picked this week', games, () => openBrowse({ tag, query: '' }))),
  ];
  $('store-rows').replaceChildren(...rows.filter((r): r is HTMLElement => !!r));
  // Rows from the previous render are gone; stop watching their sizes.
  for (const w of rowWatchers.splice(0, rowWatchers.length - rows.filter(Boolean).length)) w.disconnect();
}

function renderBrowse(): void {
  const data = last!.data;
  const results = browse(data, options);
  $('browse-title').textContent = options.author ? `Games by ${options.author}`
    : options.query ? `Results for "${options.query}"`
    : options.tag ? `Tagged "${options.tag}"`
    : options.recommendedOnly && options.touchOnly ? 'Recommended, works with touch'
    : options.recommendedOnly ? 'Recommended' : options.touchOnly ? 'Works with touch' : 'All games';
  $<HTMLInputElement>('browse-touch').checked = !!options.touchOnly;
  $<HTMLInputElement>('browse-recommended').checked = !!options.recommendedOnly;
  $('browse-count').textContent = plural(results.length, 'game');
  $<HTMLSelectElement>('browse-sort').value = options.sort;
  // On a creator's page or with "Works with touch" on, the tags (and counts) are for just those games.
  const inScope = (g: StoreGame) =>
    (!options.author || g.author.toLowerCase() === options.author.toLowerCase()) && (!options.touchOnly || g.touch)
    && (!options.recommendedOnly || g.recommended);
  const scope = options.author || options.touchOnly || options.recommendedOnly
    ? { ...data, games: Object.fromEntries(Object.entries(data.games).filter(([, g]) => inScope(g))) }
    : data;
  $('browse-tags').replaceChildren(...[{ tag: null as string | null, count: 0 }, ...tagCounts(scope)].map(({ tag, count }) => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = `tag-chip${options.tag === tag ? ' active' : ''}`;
    chip.append(tag ?? 'All tags');
    if (tag) {
      const n = document.createElement('b');
      n.textContent = String(count);
      chip.append(' ', n);
    }
    chip.addEventListener('click', () => { options.tag = options.tag === tag ? null : tag; render(); });
    return chip;
  }));
  $('browse-grid').replaceChildren(...results.map(renderCard));
  // Searched for a game by ID or link that isn't in the Store: say so, and offer to download it anyway.
  const ref = parseProjectInput(options.query);
  const outside = !!ref && !data.games[ref];
  $('browse-none-text').textContent = outside
    ? `Project ${ref} isn't in the Store. You can still download it from Scratch.`
    : 'No games match that. Try fewer words, or another tag.';
  const get = $<HTMLButtonElement>('browse-none-get');
  get.hidden = !outside || results.length > 0;
  get.disabled = false;
  get.textContent = owned.has(ref ?? '') ? 'Already in your library' : 'Download from Scratch';
  if (owned.has(ref ?? '')) get.disabled = true;
  get.onclick = async () => {
    if (!ref) return;
    get.disabled = true;
    get.textContent = 'Downloading…';
    const ok = await hooks.addGame(ref, null, {});
    get.textContent = ok ? 'Downloaded ✓' : 'Download from Scratch';
    get.disabled = ok;
  };
  $('browse-none').hidden = results.length > 0;
}

function render(): void {
  if (!last) return;
  const total = Object.keys(last.data.games).length;
  const empty = total === 0;
  $('store-empty').hidden = !empty;
  $('store-home').hidden = empty || mode !== 'home';
  $('store-browse').hidden = empty || mode !== 'browse';
  $('store-empty-title').textContent = last.error && empty ? "Can't reach the Store" : 'The Store is empty';
  $('store-empty-text').textContent = last.error && empty
    ? `${last.error} Check your connection and try ↻.`
    : 'No games here yet. Check back soon!';
  $('store-status').textContent = last.offline && !empty ? 'Offline: showing the last saved Store' : '';
  if (empty) return;
  if (mode === 'home') renderHome();
  else renderBrowse();
}

function openBrowse(next: Partial<BrowseOptions>): void {
  Object.assign(options, { author: null, touchOnly: false, recommendedOnly: false }, next); // a new browse starts without the creator / touch filters unless asked
  if (next.query === '') $<HTMLInputElement>('store-search').value = '';
  mode = 'browse';
  render();
  window.scrollTo(0, 0);
}

function backToStore(): void {
  mode = 'home';
  options.query = '';
  options.tag = null;
  options.author = null;
  options.touchOnly = false;
  options.recommendedOnly = false;
  $<HTMLInputElement>('store-search').value = '';
  render();
  window.scrollTo(0, 0);
}

let aboutFor = ''; // which game the About box is loading for, so a slow answer for another game is ignored

/** Loads the game's instructions and notes from Scratch into the details (cached for a day in the app). */
async function loadAbout(game: StoreGame): Promise<void> {
  const box = $('details-about');
  const note = $('details-about-note');
  if (aboutFor === game.id) return; // already showing (or loading) this game's
  aboutFor = game.id;
  note.hidden = true;
  aboutMessage(box, 'Loading from Scratch…');
  const about = await api.getStoreAbout(game.id);
  if (aboutFor !== game.id) return;
  if (about.error) {
    aboutFor = ''; // try again next time it's opened
    aboutMessage(box, about.error);
    return;
  }
  note.textContent = about.offline ? "Couldn't reach Scratch, so this is the copy saved earlier." : '';
  note.hidden = !about.offline;
  renderAbout(box, about, "The creator didn't write instructions or notes for this game.");
}

let surpriseLabel: string | false = false; // the 🎲 badge on the details now showing, if it came from Try something new
const surpriseSeen = new Set<string>(); // games Try something new already showed this session

let detailsGame: StoreGame | null = null;

/**
 * Keeps the Store's buttons in step with the download manager: progress updates redraw the buttons in place;
 * a game starting or finishing redraws the page (it may now be in your library).
 */
function applyDownloads(items: DownloadItem[]): void {
  const before = downloading;
  downloading = new Map(items.filter(isActive).map((i) => [i.id, i]));
  const startedOrEnded = [...before.keys()].some((id) => !downloading.has(id)) || [...downloading.keys()].some((id) => !before.has(id));
  if (!startedOrEnded) {
    for (const b of document.querySelectorAll<HTMLElement>('[data-downloading]')) {
      const item = downloading.get(b.dataset.downloading!);
      if (item) showDownloadProgress(b, item);
    }
    return;
  }
  void refreshOwned().then(() => {
    if (!last) return;
    render();
    if ($<HTMLDialogElement>('store-details').open && detailsGame) openDetails(detailsGame, surpriseLabel);
  });
}

function openDetails(game: StoreGame, surprise: string | false = false): void {
  detailsGame = game;
  surpriseLabel = surprise;
  const dialog = $<HTMLDialogElement>('store-details');
  loadAbout(game);
  // From "Try something new": say so, and offer another roll.
  $('details-another').hidden = !surprise;
  $('details-another').onclick = () => surpriseMe(game.id, $('details-another'));
  const detailsImg = $<HTMLImageElement>('details-img');
  detailsImg.classList.remove('missing');
  detailsImg.onerror = () => detailsImg.classList.add('missing');
  detailsImg.src = thumb(game.id);
  $<HTMLImageElement>('details-img-bg').src = thumb(game.id);
  const isStaffPick = last?.data.staffPicks[0]?.id === game.id;
  $('details-badges').textContent = [
    surprise, isStaffPick && '🏆 Staff pick', game.recommended && '⭐ Recommended', game.touch && '👆 Works with touch',
  ].filter(Boolean).join('   ');
  $('details-title').textContent = game.title;
  byline($('details-author'), game);
  $('details-note').querySelector('.note-text')!.textContent = game.note;
  $('details-note').hidden = !game.note;
  tagChips($('details-tags'), game.tags);
  $('details-loves').textContent = game.loves.toLocaleString();
  $('details-favorites').textContent = game.favorites.toLocaleString();
  $('details-views').textContent = game.views.toLocaleString();
  const changes = Object.keys(game.preset?.settings ?? {}).length;
  $('details-preset').textContent = game.preset
    ? `Comes with settings tuned for it: ${game.preset.profile === 'vanilla' ? 'Vanilla' : 'Enhanced'}${changes ? ` + ${plural(changes, 'change')}` : ''}.`
    : 'Uses your default settings.';
  setupAddButton($<HTMLButtonElement>('details-add'), game);
  $('details-scratch').onclick = () => api.openOnScratch(game.id);
  // Curator tool: the ID for the Store forms (Staff pick, edits), without a trip to Scratch.
  const copyId = $<HTMLButtonElement>('details-copy-id');
  copyId.hidden = !getSettings().storeCurator;
  copyId.textContent = 'Copy ID';
  copyId.onclick = async () => {
    await navigator.clipboard.writeText(game.id);
    copyId.textContent = `Copied ${game.id} ✓`;
  };
  if (!dialog.open) dialog.showModal();
}

/** 🎲 Try something new: a random game you don't have yet. */
const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let rolling = false;

/** The dice on the button tumbles, its face changing as it goes, and lands on a random face. */
async function rollDice(button: HTMLElement): Promise<void> {
  const svg = button.querySelector<SVGSVGElement>('svg.icon');
  if (!svg || reduceMotion()) return;
  const face = () => `dice${1 + Math.floor(Math.random() * 6)}`;
  svg.classList.remove('rolling');
  void svg.getBoundingClientRect(); // restart the animation if it's clicked again quickly
  svg.classList.add('rolling');
  const flips = setInterval(() => setIcon(svg, face()), 70);
  await sleep(560);
  clearInterval(flips);
  setIcon(svg, face()); // where it landed
  svg.classList.remove('rolling');
}

/** Plays an entrance animation on the details: a pop when it opens, a shuffle when it changes to another game. */
function animateDetails(kind: 'pop' | 'shuffle'): void {
  if (reduceMotion()) return;
  const el = kind === 'pop' ? $('store-details') : $('store-details').querySelector<HTMLElement>('.details-body-wrap') ?? $('store-details');
  const cls = kind === 'pop' ? 'surprise-pop' : 'surprise-shuffle';
  el.classList.remove(cls);
  void el.getBoundingClientRect();
  el.classList.add(cls);
  el.addEventListener('animationend', () => el.classList.remove(cls), { once: true });
}

/** 🎲 Try something new: roll the dice, then show a random game you don't have yet. */
async function surpriseMe(current?: string, button?: HTMLElement): Promise<void> {
  if (!last || rolling) return;
  const pick = pickSurprise(last.data, owned, { current, seen: surpriseSeen });
  if (!pick) return;
  const labels = {
    'new': '🎲 Something new for you',
    'only-one': "🎲 The only Store game you don't have yet",
    'have-all': '🎲 You have every Store game! Here\'s one you own',
  };
  rolling = true;
  try {
    if (button) await rollDice(button);
    const wasOpen = $<HTMLDialogElement>('store-details').open;
    openDetails(pick.game, labels[pick.kind]);
    animateDetails(wasOpen ? 'shuffle' : 'pop');
  } finally {
    rolling = false;
  }
}

async function refreshOwned(): Promise<void> {
  owned = await hooks.libraryIds();
}

/** Shows the Store, downloading a fresh copy if the saved one is old (or `force`). */
/** The Store's entry for a game, if it's in the Store (loads the Store list if it hasn't been yet; it's cached). */
export async function storeGameFor(id: string): Promise<StoreGame | undefined> {
  if (!last) {
    try { last = await api.getStore(false); } catch { return undefined; }
  }
  const game = last?.data.games[id];
  return game && !game.unavailable ? game : undefined;
}

/** Opens a game's Store page (from the library's ⋯ menu). */
export async function viewInStore(id: string, show: () => void): Promise<void> {
  const game = await storeGameFor(id);
  if (!game) return;
  show(); // switches to the Store tab (which redraws it)
  openDetails(game);
}

let statusTimer: ReturnType<typeof setTimeout> | undefined;

/** A short note next to the Store's ↻ (e.g. "Up to date ✓"), fading after a few seconds. */
function storeNote(text: string, kind: 'ok' | 'warn' = 'ok'): void {
  const el = $('store-status');
  clearTimeout(statusTimer);
  el.textContent = text;
  el.classList.toggle('store-note-warn', kind === 'warn');
  el.classList.remove('store-note-show', 'store-note-fade');
  void el.getBoundingClientRect();
  el.classList.add('store-note-show');
  if (kind === 'ok') {
    statusTimer = setTimeout(() => {
      el.classList.add('store-note-fade');
      statusTimer = setTimeout(() => { el.textContent = ''; el.classList.remove('store-note-show', 'store-note-fade'); }, 400);
    }, 4000);
  }
}

export async function showStore(force = false): Promise<void> {
  const refresh = $<HTMLButtonElement>('store-refresh');
  refresh.disabled = true;
  if (!last) $('store-status').textContent = 'Loading…';
  const before = last ? new Set(Object.keys(last.data.games)) : null;
  if (force) refresh.classList.add('spinning');
  const started = Date.now();
  try {
    [last] = await Promise.all([api.getStore(force), refreshOwned()]);
    render();
    if (force) {
      // Let the ↻ turn at least once, so a quick check still looks like it did something.
      await new Promise((r) => setTimeout(r, Math.max(0, 650 - (Date.now() - started))));
      const added = before ? Object.keys(last.data.games).filter((id) => !before.has(id)).length : 0;
      if (last.offline) storeNote("Couldn't reach the Store, so this is the copy saved earlier", 'warn');
      else if (added) storeNote(`Updated ✓ ${added} new game${added === 1 ? '' : 's'}`);
      else storeNote('Up to date ✓');
    }
  } finally {
    refresh.disabled = false;
    refresh.classList.remove('spinning');
  }
}

export function initStoreView(h: StoreViewHooks): void {
  // Download progress on the buttons themselves (one game downloads at a time).
  onDownloads(applyDownloads);

  hooks = h;
  $('store-refresh').addEventListener('click', () => showStore(true));
  $('store-surprise').addEventListener('click', () => surpriseMe(undefined, $('store-surprise')));
  $<HTMLSelectElement>('browse-sort').replaceChildren(...BROWSE_SORTS.map((s) => new Option(s.label, s.id)));
  $('browse-sort').addEventListener('change', () => { options.sort = $<HTMLSelectElement>('browse-sort').value as BrowseSort; render(); });
  $('browse-touch').addEventListener('change', () => { options.touchOnly = $<HTMLInputElement>('browse-touch').checked; render(); });
  $('browse-recommended').addEventListener('change', () => { options.recommendedOnly = $<HTMLInputElement>('browse-recommended').checked; render(); });
  $('browse-back').addEventListener('click', backToStore);

  // Search: results appear as you type; clearing the box (or Escape) goes back to the front page.
  const search = $<HTMLInputElement>('store-search');
  search.addEventListener('input', () => {
    options.query = search.value.trim();
    if (options.query) openBrowse({ query: options.query });
    else if (mode === 'browse') render();
  });
  search.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && search.value) { event.stopPropagation(); backToStore(); }
  });
  $('store-search-form').addEventListener('submit', (event) => event.preventDefault());

  const details = $<HTMLDialogElement>('store-details');
  $('details-close').addEventListener('click', () => details.close());
  details.addEventListener('click', (event) => { if (event.target === details) details.close(); }); // click outside

  api.onLibraryChanged(async () => {
    if ($('store-view').hidden) return;
    await refreshOwned();
    render();
  });
}
