// Screenshots of games: <data folder>/screenshots/<game id>/<date and time>.png. Outside the game's own folder,
// so removing a game from the library keeps them.
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { Screenshot } from '../shared/notes';

const GAME_ID = /^\d{1,12}$/;
const FILE = /^\d{4}-\d\d-\d\d_\d\d-\d\d-\d\d(_\d{1,3})?\.png$/;
const two = (n: number) => String(n).padStart(2, '0');

export class Screenshots {
  constructor(private readonly root: string) {}

  dir(gameId: string): string {
    if (!GAME_ID.test(gameId)) throw new Error('Invalid project ID.');
    return path.join(this.root, gameId);
  }

  /** The full path of one screenshot, or null if there's no such file (names are checked, so no "../"). */
  resolve(gameId: string, file: unknown): string | null {
    if (!GAME_ID.test(gameId) || typeof file !== 'string' || !FILE.test(file)) return null;
    const full = path.join(this.root, gameId, file);
    return fs.existsSync(full) ? full : null;
  }

  /** Newest first. */
  list(gameId: string): Screenshot[] {
    let names: string[] = [];
    try { names = fs.readdirSync(this.dir(gameId)).filter((n) => FILE.test(n)); } catch { return []; }
    return names.flatMap((file) => {
      try {
        const stat = fs.statSync(path.join(this.dir(gameId), file));
        return [{ file, takenAt: stat.mtime.toISOString(), bytes: stat.size }];
      } catch { return []; } // gone meanwhile
    }).sort((a, b) => b.takenAt.localeCompare(a.takenAt) || b.file.localeCompare(a.file));
  }

  save(gameId: string, png: Uint8Array, now = new Date()): Screenshot {
    const dir = this.dir(gameId);
    fs.mkdirSync(dir, { recursive: true });
    const stamp = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}_${two(now.getHours())}-${two(now.getMinutes())}-${two(now.getSeconds())}`;
    let file = `${stamp}.png`;
    for (let n = 2; fs.existsSync(path.join(dir, file)); n++) file = `${stamp}_${n}.png`; // several in one second
    fs.writeFileSync(path.join(dir, file), png);
    return { file, takenAt: now.toISOString(), bytes: png.length };
  }

  remove(gameId: string, file: unknown): void {
    const full = this.resolve(gameId, file);
    if (full) fs.rmSync(full, { force: true });
  }
}
