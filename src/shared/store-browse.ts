// What the Store shows and in which order: the daily spotlight, the weekly recommended mix and tag shelves,
// and searching/sorting for Browse. Rotation is worked out from the date, so everyone sees the same picks
// without any server, and the Store's curator only ever has to add games.
import { parseProjectInput } from './project-input';
import type { StoreData, StoreGame } from './store';

const DAY = 24 * 60 * 60 * 1000;

/** Days since 1970 (UTC). Changes at midnight UTC. */
export function dayNumber(now: number): number {
  return Math.floor(now / DAY);
}

/** Weeks since 1970, starting on Mondays (UTC). 1 Jan 1970 was a Thursday, hence the +3. */
export function weekNumber(now: number): number {
  return Math.floor((dayNumber(now) + 3) / 7);
}

/** A shuffle that always gives the same order for the same seed (so "this week's picks" are stable all week). */
export function seededShuffle<T>(items: readonly T[], seed: number): T[] {
  let s = (seed * 2654435761) >>> 0 || 1;
  const random = () => {
    // mulberry32
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const playable = (data: StoreData) => (id: string) => !!data.games[id] && !data.games[id].unavailable;

/** Today's spotlight: one recommended game (or any Store game, if nothing's recommended), changing every day. */
export function spotlight(data: StoreData, now: number): StoreGame | null {
  const pool = data.recommended.filter(playable(data));
  const ids = pool.length ? pool : data.verified.filter(playable(data));
  if (!ids.length) return null;
  // Walk through a shuffled order (reshuffled each round) instead of picking at random, so no game repeats
  // until every one has had its day.
  const day = dayNumber(now);
  const round = Math.floor(day / ids.length);
  return data.games[seededShuffle(ids, round)[day % ids.length]];
}

/** This week's recommended row: everything if there are only a few, otherwise a weekly mix of `size`. */
export function recommendedThisWeek(data: StoreData, now: number, size = 8, skip?: string): StoreGame[] {
  const ids = data.recommended.filter(playable(data)).filter((id) => id !== skip);
  const picked = ids.length <= size ? ids : seededShuffle(ids, weekNumber(now)).slice(0, size);
  return picked.map((id) => data.games[id]);
}

/** Every tag and how many games have it, most common first. */
export function tagCounts(data: StoreData): { tag: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const game of Object.values(data.games)) {
    if (game.unavailable) continue;
    for (const tag of game.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  }
  return [...counts].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

/** This week's tag shelves: `count` tags with at least `min` games each, different every week. */
export function tagShelvesThisWeek(data: StoreData, now: number, count = 2, min = 3, size = 10): { tag: string; games: StoreGame[] }[] {
  const tags = tagCounts(data).filter((t) => t.count >= min).map((t) => t.tag);
  return seededShuffle(tags, weekNumber(now) + 7919).slice(0, count).map((tag) => ({
    tag,
    games: seededShuffle(
      Object.values(data.games).filter((g) => !g.unavailable && g.tags.includes(tag)).map((g) => g.id),
      weekNumber(now),
    ).slice(0, size).map((id) => data.games[id]),
  }));
}

/** Newest additions first (the Store keeps its lists newest-first). */
export function newInStore(data: StoreData, size = 10): StoreGame[] {
  const seen = new Set<string>();
  const ids: string[] = [];
  for (const id of [...data.verified, ...data.recommended]) {
    if (seen.has(id) || !playable(data)(id)) continue;
    seen.add(id);
    ids.push(id);
  }
  return ids.slice(0, size).map((id) => data.games[id]);
}

export type BrowseSort = 'loves' | 'views' | 'newest' | 'title';
export const BROWSE_SORTS: { id: BrowseSort; label: string }[] = [
  { id: 'loves', label: 'Most loved' },
  { id: 'views', label: 'Most viewed' },
  { id: 'newest', label: 'Newest in the Store' },
  { id: 'title', label: 'Name (A–Z)' },
];

export interface BrowseOptions {
  query: string;
  tag: string | null;
  sort: BrowseSort;
  /** Only games by this creator (from clicking their name). Matched exactly, ignoring case. */
  author?: string | null;
  /** Only games that work with touch. */
  touchOnly?: boolean;
  /** Only recommended games. */
  recommendedOnly?: boolean;
}

const fold = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');

/** Browse: every word of the search must appear in the title, author, tags or note. */
export function browse(data: StoreData, options: BrowseOptions): StoreGame[] {
  // A pasted link finds exactly that game; a plain number finds that ID or titles containing it.
  const ref = parseProjectInput(options.query);
  const isLink = !!ref && !/^\d+$/.test(options.query.trim());
  const words = isLink ? [] : fold(options.query).split(/\s+/).filter(Boolean);
  const order = newInStore(data, Infinity).map((g) => g.id);
  const position = new Map(order.map((id, i) => [id, i]));
  const byName = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
  return Object.values(data.games)
    .filter((g) => !options.tag || g.tags.includes(options.tag))
    .filter((g) => !options.author || g.author.toLowerCase() === options.author.toLowerCase())
    .filter((g) => !options.touchOnly || g.touch)
    .filter((g) => !options.recommendedOnly || g.recommended)
    .filter((g) => {
      if (isLink) return g.id === ref;
      if (ref && g.id === ref) return true;
      if (!words.length) return true;
      const haystack = fold([g.title, g.author, g.note, ...g.tags].join(' '));
      return words.every((w) => haystack.includes(w));
    })
    .sort((a, b) => {
      if (a.unavailable !== b.unavailable) return a.unavailable ? 1 : -1; // gone-from-Scratch games last
      switch (options.sort) {
        case 'views': return b.views - a.views;
        case 'newest': return (position.get(a.id) ?? 1e9) - (position.get(b.id) ?? 1e9);
        case 'title': return byName.compare(a.title, b.title);
        case 'loves':
        default: return b.loves - a.loves;
      }
    });
}

/**
 * "Try something new": a truly random game you don't have yet (any game if you have them all), never the one
 * you're looking at, so "Another one" always changes.
 */
export function pickSurprise(
  data: StoreData,
  owned: Set<string>,
  options: { current?: string; seen?: Set<string>; random?: () => number } = {},
): { game: StoreGame; kind: 'new' | 'only-one' | 'have-all' } | null {
  const { current, seen = new Set<string>(), random = Math.random } = options;
  const playable = Object.values(data.games).filter((g) => !g.unavailable);
  const fresh = playable.filter((g) => !owned.has(g.id));
  const pool = fresh.length ? fresh : playable;
  if (!pool.length) return null;
  // Like a shuffled deck: every game comes up once before any repeats (and never the one on screen, if there's another).
  let candidates = pool.filter((g) => !seen.has(g.id) && g.id !== current);
  if (!candidates.length) {
    for (const g of pool) seen.delete(g.id); // went through them all: start a new round
    candidates = pool.filter((g) => g.id !== current);
  }
  if (!candidates.length) candidates = pool;
  const game = candidates[Math.floor(random() * candidates.length)];
  seen.add(game.id);
  return { game, kind: fresh.length === 0 ? 'have-all' : fresh.length === 1 ? 'only-one' : 'new' };
}
