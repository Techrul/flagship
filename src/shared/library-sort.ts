// How the library grid is ordered. Shared so it can be unit-tested without a window.

export type LibrarySort = 'added' | 'played' | 'title' | 'title-desc' | 'playtime' | 'size' | 'custom';

export const LIBRARY_SORTS: { id: LibrarySort; label: string }[] = [
  { id: 'added', label: 'Recently added' },
  { id: 'played', label: 'Recently played' },
  { id: 'title', label: 'Name (A–Z)' },
  { id: 'title-desc', label: 'Name (Z–A)' },
  { id: 'playtime', label: 'Most played' },
  { id: 'size', label: 'Size (largest first)' },
  { id: 'custom', label: 'Custom (drag to reorder)' },
];

export interface Sortable {
  id: string;
  title: string;
  addedAt: string;
  lastPlayedAt: string | null;
  playtimeSeconds: number;
  favorite?: boolean;
  sizeBytes?: number;
}

const byName = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' }); // "Game 2" before "Game 10", case-insensitive

export function sortGames<T extends Sortable>(
  games: readonly T[], sort: LibrarySort, favoritesFirst: boolean, customOrder: readonly string[] = [],
): T[] {
  // Custom: your dragged order. Games you haven't placed yet (just added) go first, newest first.
  const position = new Map(customOrder.map((id, i) => [id, i]));
  const compare = (a: T, b: T): number => {
    switch (sort) {
      case 'custom': {
        const pa = position.get(a.id) ?? -1;
        const pb = position.get(b.id) ?? -1;
        return pa - pb || b.addedAt.localeCompare(a.addedAt);
      }
      case 'title': return byName.compare(a.title, b.title);
      case 'title-desc': return byName.compare(b.title, a.title);
      case 'playtime': return b.playtimeSeconds - a.playtimeSeconds || byName.compare(a.title, b.title);
      case 'size': return (b.sizeBytes ?? 0) - (a.sizeBytes ?? 0) || byName.compare(a.title, b.title);
      case 'played':
        // Never-played games go after played ones, newest-added first.
        if (!a.lastPlayedAt !== !b.lastPlayedAt) return a.lastPlayedAt ? -1 : 1;
        return (b.lastPlayedAt ?? b.addedAt).localeCompare(a.lastPlayedAt ?? a.addedAt);
      case 'added':
      default: return b.addedAt.localeCompare(a.addedAt);
    }
  };
  return [...games].sort((a, b) => {
    if (favoritesFirst && !!a.favorite !== !!b.favorite) return a.favorite ? -1 : 1;
    return compare(a, b);
  });
}

/** Moves `id` to just before (or after) `target` in `order`, which is the full list as currently shown. */
export function moveInOrder(order: readonly string[], id: string, target: string, after: boolean): string[] {
  if (id === target) return [...order];
  const rest = order.filter((x) => x !== id);
  const at = rest.indexOf(target);
  if (at === -1) return [...order];
  rest.splice(after ? at + 1 : at, 0, id);
  return rest;
}
