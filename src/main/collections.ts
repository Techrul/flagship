// The library's collections: library/collections.json. Only ids and names; the games themselves stay in library.json.
// In the library folder, so the "back to stable" backup includes it.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { randomBytes } from 'node:crypto';
import { Collection, MAX_COLLECTIONS, cleanCollectionName, sortCollections } from '../shared/collections';

const GAME_ID = /^\d{1,12}$/;
const COLLECTION_ID = /^[a-z0-9-]{1,40}$/;
const cleanGames = (games: unknown): string[] =>
  (Array.isArray(games) ? [...new Set(games.filter((g): g is string => typeof g === 'string' && GAME_ID.test(g)))] : []);

export class CollectionsStore {
  private readonly file: string;
  private collections: Collection[] = [];

  /** inLibrary: whether a game is in the library right now. */
  constructor(root: string, private readonly inLibrary: (gameId: string) => boolean) {
    this.file = path.join(root, 'collections.json');
    this.load();
  }

  private load(): void {
    if (!fs.existsSync(this.file)) return;
    try {
      const saved = JSON.parse(fs.readFileSync(this.file, 'utf8')).collections;
      if (!Array.isArray(saved)) throw new Error('not a collections file');
      for (const c of saved) {
        const name = cleanCollectionName(c?.name);
        if (!name || typeof c.id !== 'string' || !COLLECTION_ID.test(c.id) || this.collections.some((x) => x.id === c.id)) continue;
        this.collections.push({ id: c.id, name, games: cleanGames(c.games) });
      }
    } catch {
      // Never silently destroy it: keep the unreadable file and start fresh.
      this.collections = [];
      fs.renameSync(this.file, `${this.file}.corrupt-${Date.now()}`);
    }
  }

  private save(): void {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(`${this.file}.tmp`, JSON.stringify({ version: 1, collections: this.collections }, null, 2));
    fs.renameSync(`${this.file}.tmp`, this.file); // atomic, so a crash can't leave half a file
  }

  /** By name, with only games that are in the library. */
  list(): Collection[] {
    return sortCollections(this.collections).map((c) => ({ ...c, games: c.games.filter(this.inLibrary) }));
  }

  /** Makes a collection (id null) or changes one: its name and exactly which games are in it. */
  put(id: unknown, name: unknown, games: unknown): Collection {
    const clean = cleanCollectionName(name);
    if (!clean) throw new Error('Give the collection a name.');
    const existing = this.collections.find((c) => c.id === id);
    if (id !== null && !existing) throw new Error("This collection doesn't exist anymore.");
    const same = clean.toLocaleLowerCase();
    if (this.collections.some((c) => c !== existing && c.name.toLocaleLowerCase() === same)) {
      throw new Error(`You already have a collection called "${clean}".`);
    }
    if (!existing && this.collections.length >= MAX_COLLECTIONS) throw new Error(`You can have up to ${MAX_COLLECTIONS} collections.`);
    const collection = existing ?? { id: randomBytes(8).toString('hex'), name: clean, games: [] };
    collection.name = clean;
    collection.games = cleanGames(games).filter(this.inLibrary);
    if (!existing) this.collections.push(collection);
    this.save();
    return structuredClone(collection);
  }

  /** Puts one game in a collection or takes it out. */
  setGame(id: unknown, gameId: string, inside: boolean): void {
    const collection = this.collections.find((c) => c.id === id);
    if (!collection || (inside && !this.inLibrary(gameId)) || collection.games.includes(gameId) === inside) return;
    collection.games = inside ? [...collection.games, gameId] : collection.games.filter((g) => g !== gameId);
    this.save();
  }

  /** Deletes the collection only; its games stay in the library. */
  remove(id: unknown): void {
    const left = this.collections.filter((c) => c.id !== id);
    if (left.length === this.collections.length) return;
    this.collections = left;
    this.save();
  }

  /** The game left the library. */
  forgetGame(gameId: string): void {
    if (!this.collections.some((c) => c.games.includes(gameId))) return;
    for (const c of this.collections) c.games = c.games.filter((g) => g !== gameId);
    this.save();
  }
}
