// How the library grid is ordered. Shared so it can be unit-tested without a window.

export type LibrarySort = 'added' | 'played' | 'title' | 'title-desc' | 'playtime';

export const LIBRARY_SORTS: { id: LibrarySort; label: string }[] = [
  { id: 'added', label: 'Recently added' },
  { id: 'played', label: 'Recently played' },
  { id: 'title', label: 'Name (A–Z)' },
  { id: 'title-desc', label: 'Name (Z–A)' },
  { id: 'playtime', label: 'Most played' },
];

export interface Sortable {
  title: string;
  addedAt: string;
  lastPlayedAt: string | null;
  playtimeSeconds: number;
  favorite?: boolean;
}

const byName = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' }); // "Game 2" before "Game 10", case-insensitive

export function sortGames<T extends Sortable>(games: readonly T[], sort: LibrarySort, favoritesFirst: boolean): T[] {
  const compare = (a: T, b: T): number => {
    switch (sort) {
      case 'title': return byName.compare(a.title, b.title);
      case 'title-desc': return byName.compare(b.title, a.title);
      case 'playtime': return b.playtimeSeconds - a.playtimeSeconds || byName.compare(a.title, b.title);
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
