// The Store: downloads the game list from Techrul/flagship-store, checks every field, and keeps a copy so the
// Store still works offline. Flagship only downloads here; nothing is sent back.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { sanitizePlayerSettings } from '../shared/settings';
import { aboutText } from '../shared/store';
import type { StoreAbout, StoreData, StoreGame, StoreResult } from '../shared/store';

// Always fresh, but GitHub allows 60 of these an hour per internet connection without an account.
export const STORE_API_URL = 'https://api.github.com/repos/Techrul/flagship-store/contents/store.json?ref=main';
// No limit, but GitHub caches it for up to 5 minutes. Used when the API says no.
export const STORE_JSON_URL = 'https://raw.githubusercontent.com/Techrul/flagship-store/main/store.json';
const REFRESH_AFTER_MS = 10 * 60 * 1000; // GitHub caches the file for ~5 minutes anyway
const ID = /^\d{1,12}$/;
const ABOUT_FRESH_MS = 24 * 60 * 60 * 1000;
const ABOUT_KEEP = 300;

type FetchLike = (url: string, init?: { headers?: Record<string, string> }) => Promise<{
  ok: boolean; status: number; json(): Promise<unknown>; arrayBuffer(): Promise<ArrayBuffer>;
  headers?: { get(name: string): string | null };
}>;

const text = (value: unknown, max: number): string =>
  typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max) : '';
const count = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0);

/** Turns whatever came from the internet into clean Store data. Bad games are dropped, not trusted. */
export function parseStore(raw: unknown): StoreData {
  const data = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const gamesIn = (data.games && typeof data.games === 'object' ? data.games : {}) as Record<string, unknown>;
  const games: Record<string, StoreGame> = {};
  for (const [id, value] of Object.entries(gamesIn)) {
    if (!ID.test(id) || !value || typeof value !== 'object') continue;
    const g = value as Record<string, unknown>;
    const stats = (g.stats && typeof g.stats === 'object' ? g.stats : {}) as Record<string, unknown>;
    const presetIn = (g.preset && typeof g.preset === 'object' ? g.preset : null) as Record<string, unknown> | null;
    const profile = presetIn?.profile === 'vanilla' ? 'vanilla' : presetIn?.profile === 'enhanced' ? 'enhanced' : null;
    games[id] = {
      id,
      title: text(g.title, 200) || `Project ${id}`,
      author: text(g.author, 60),
      note: text(g.note, 200),
      tags: Array.isArray(g.tags) ? g.tags.filter((t): t is string => typeof t === 'string' && /^[a-z0-9][a-z0-9-]{0,23}$/.test(t)).slice(0, 8) : [],
      loves: count(stats.loves),
      favorites: count(stats.favorites),
      views: count(stats.views),
      verified: g.verified === true,
      recommended: g.recommended === true,
      touch: g.touch === true,
      unavailable: g.unavailable === true,
      preset: presetIn
        ? { profile: profile ?? 'enhanced', settings: sanitizePlayerSettings(presetIn.settings, true) }
        : null,
    };
  }
  const list = (value: unknown) =>
    Array.isArray(value) ? [...new Set(value.filter((id): id is string => typeof id === 'string' && id in games))] : [];
  const staffPicks: StoreData['staffPicks'] = [];
  for (const pick of Array.isArray(data.staffPicks) ? data.staffPicks.slice(0, 20) : []) {
    const id = pick && typeof pick === 'object' ? (pick as Record<string, unknown>).id : null;
    if (typeof id !== 'string' || !(id in games) || staffPicks.some((p) => p.id === id)) continue;
    const p = pick as Record<string, unknown>;
    staffPicks.push({ id, message: text(p.message, 200), signed: text(p.signed, 40) });
  }
  return { verified: list(data.verified), recommended: list(data.recommended), staffPicks, games };
}

export class StoreClient {
  private memory: { data: StoreData; fetchedAt: number } | null = null;
  private inflight: Promise<StoreResult> | null = null;
  private apiBlockedUntil = 0; // GitHub's hourly API limit was hit: skip the API until it resets
  /** Where the last download came from (for tests and troubleshooting). */
  lastSource: 'api' | 'raw' | null = null;

  constructor(private readonly dir: string, private readonly fetchImpl: FetchLike) {}

  private get cacheFile(): string {
    return path.join(this.dir, 'store.json');
  }

  /**
   * The saved copy is store.json exactly as downloaded (`raw`), checked again on every read. (Older versions
   * saved the already-checked data, and checking that a second time lost the stats, so those copies are ignored
   * and the Store is simply downloaded again.)
   */
  private readCache(): { data: StoreData; fetchedAt: number } | null {
    try {
      const saved = JSON.parse(fs.readFileSync(this.cacheFile, 'utf8'));
      if (!saved || typeof saved !== 'object' || !('raw' in saved)) return null;
      return { data: parseStore(saved.raw), fetchedAt: Number(saved.fetchedAt) || 0 };
    } catch {
      return null;
    }
  }

  /** The Store. Fresh if possible; the saved copy (with an error message) if GitHub can't be reached. */
  get(force = false): Promise<StoreResult> {
    this.memory ??= this.readCache();
    if (!force && this.memory && Date.now() - this.memory.fetchedAt < REFRESH_AFTER_MS) {
      return Promise.resolve({ data: this.memory.data, fetchedAt: this.memory.fetchedAt, offline: false, error: null });
    }
    this.inflight ??= this.download().finally(() => { this.inflight = null; });
    return this.inflight;
  }

  /** The newest store.json: GitHub's API first (always fresh), the cached file address if the API says no. */
  private async fetchStoreJson(): Promise<unknown> {
    if (Date.now() >= this.apiBlockedUntil) {
      try {
        const res = await this.fetchImpl(STORE_API_URL, {
          headers: { accept: 'application/vnd.github.raw+json', 'x-github-api-version': '2022-11-28', 'user-agent': 'Flagship' },
        });
        if (res.ok) {
          this.lastSource = 'api';
          return await res.json();
        }
        if (res.status === 403 || res.status === 429) {
          // Out of free requests: GitHub says when they come back (seconds since 1970). Default to an hour.
          const reset = Number(res.headers?.get('x-ratelimit-reset')) * 1000;
          const retryAfter = Number(res.headers?.get('retry-after')) * 1000;
          this.apiBlockedUntil = reset > Date.now() ? reset : Date.now() + (retryAfter > 0 ? retryAfter : 60 * 60 * 1000);
        }
      } catch {
        // API unreachable: try the other address below.
      }
    }
    const res = await this.fetchImpl(STORE_JSON_URL, { headers: { 'cache-control': 'no-cache' } });
    if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
    this.lastSource = 'raw';
    return res.json();
  }

  private async download(): Promise<StoreResult> {
    try {
      const raw = await this.fetchStoreJson();
      const data = parseStore(raw);
      const fetchedAt = Date.now();
      this.memory = { data, fetchedAt };
      fs.mkdirSync(this.dir, { recursive: true });
      fs.writeFileSync(this.cacheFile, JSON.stringify({ fetchedAt, raw }));
      return { data, fetchedAt, offline: false, error: null };
    } catch (error) {
      const message = `Couldn't reach the Store (${(error as Error).message}).`;
      if (this.memory) return { data: this.memory.data, fetchedAt: this.memory.fetchedAt, offline: true, error: message };
      return { data: { verified: [], recommended: [], staffPicks: [], games: {} }, fetchedAt: 0, offline: true, error: message };
    }
  }

  /**
   * A game's thumbnail as a local file, downloaded from Scratch once and kept. The address is built from the ID
   * here (never taken from store.json), so the Store can't point Flagship at anything else.
   */
  // ----- "About this game": the instructions and notes from the game's Scratch page -----
  private aboutMemory: Record<string, { fetchedAt: number; instructions: string; description: string }> | null = null;
  private aboutInflight = new Map<string, Promise<StoreAbout>>();

  private get aboutFile(): string {
    return path.join(this.dir, 'about.json');
  }

  private aboutCache(): Record<string, { fetchedAt: number; instructions: string; description: string }> {
    if (!this.aboutMemory) {
      this.aboutMemory = {};
      try {
        const saved = JSON.parse(fs.readFileSync(this.aboutFile, 'utf8'));
        for (const [id, entry] of Object.entries(saved && typeof saved === 'object' ? saved : {})) {
          const e = entry as Record<string, unknown>;
          if (ID.test(id) && e && typeof e === 'object') {
            this.aboutMemory[id] = { fetchedAt: Number(e.fetchedAt) || 0, instructions: aboutText(e.instructions), description: aboutText(e.description) };
          }
        }
      } catch { /* no saved copy yet */ }
    }
    return this.aboutMemory;
  }

  /**
   * A game's instructions and notes, fetched from Scratch's public API when you open its details (only the
   * project ID is sent), then kept for a day. If Scratch can't be reached, the saved copy is used.
   */
  about(id: string): Promise<StoreAbout> {
    if (!ID.test(id)) return Promise.resolve({ instructions: '', description: '', offline: false, error: 'Not a Scratch project.' });
    const cache = this.aboutCache();
    const saved = cache[id];
    if (saved && Date.now() - saved.fetchedAt < ABOUT_FRESH_MS) {
      return Promise.resolve({ instructions: saved.instructions, description: saved.description, offline: false, error: null });
    }
    const running = this.aboutInflight.get(id);
    if (running) return running;
    const job = (async (): Promise<StoreAbout> => {
      try {
        const res = await this.fetchImpl(`https://api.scratch.mit.edu/projects/${id}`);
        if (res.status === 404) throw new Error("This game isn't shared on Scratch anymore.");
        if (!res.ok) throw new Error(`Scratch returned an error (HTTP ${res.status}).`);
        const data = (await res.json()) as Record<string, unknown>;
        const entry = { fetchedAt: Date.now(), instructions: aboutText(data?.instructions), description: aboutText(data?.description) };
        cache[id] = entry;
        // Keep the newest few hundred.
        const keep = Object.entries(cache).sort((a, b) => b[1].fetchedAt - a[1].fetchedAt).slice(0, ABOUT_KEEP);
        this.aboutMemory = Object.fromEntries(keep);
        try {
          fs.mkdirSync(this.dir, { recursive: true });
          fs.writeFileSync(this.aboutFile, JSON.stringify(this.aboutMemory));
        } catch { /* the cache is only a nice-to-have */ }
        return { instructions: entry.instructions, description: entry.description, offline: false, error: null };
      } catch (error) {
        if (saved) return { instructions: saved.instructions, description: saved.description, offline: true, error: null };
        const message = error instanceof Error && /Scratch/.test(error.message) ? error.message : "Couldn't reach Scratch. Check your internet connection.";
        return { instructions: '', description: '', offline: false, error: message };
      } finally {
        this.aboutInflight.delete(id);
      }
    })();
    this.aboutInflight.set(id, job);
    return job;
  }

  async thumbnail(id: string): Promise<string | null> {
    if (!ID.test(id)) return null;
    const file = path.join(this.dir, 'thumbs', `${id}.png`);
    if (fs.existsSync(file)) return file;
    try {
      const res = await this.fetchImpl(`https://cdn2.scratch.mit.edu/get_image/project/${id}_480x360.png`);
      if (!res.ok) return null;
      const bytes = Buffer.from(await res.arrayBuffer());
      if (bytes.length > 5 * 1024 * 1024) return null;
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, bytes);
      return file;
    } catch {
      return null;
    }
  }
}
