// Collections: your own groups of games in the library. A game can be in as many as you like.

export interface Collection {
  id: string;
  name: string;
  games: string[]; // Scratch project ids
}

export const MAX_COLLECTIONS = 100;
export const MAX_COLLECTION_NAME = 40;

const byName = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
export const sortCollections = (list: readonly Collection[]): Collection[] => [...list].sort((a, b) => byName.compare(a.name, b.name));

export const cleanCollectionName = (name: unknown): string =>
  (typeof name === 'string' ? name.replace(/\s+/g, ' ').trim().slice(0, MAX_COLLECTION_NAME).trim() : '');
