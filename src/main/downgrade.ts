// "Back to stable now": leaving a beta build for the last stable release.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { compareVersions } from './updater';

/** The first release that can update itself. Going back to anything older would strand the user. */
export const FIRST_SELF_UPDATING = '0.5.0';

export function canGoBackTo(stable: string): boolean {
  return compareVersions(stable, FIRST_SELF_UPDATING) >= 0;
}

/**
 * Copies the small data files (settings, library list, per-game settings, themes) into
 * <data>/backups/<time>-<label>/, so an older version can't lose anything a newer one saved.
 * Game files and pictures are skipped (they're big and older versions don't change them).
 */
export function backupData(dataDir: string, label: string, now = new Date()): string {
  const stamp = now.toISOString().slice(0, 19).replace(/[:T]/g, '-');
  const dest = path.join(dataDir, 'backups', `${stamp}-${label.replace(/[^\w.-]+/g, '_')}`);
  const walk = (rel: string): void => {
    const dir = path.join(dataDir, rel);
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const relPath = path.join(rel, entry.name);
      if (entry.isDirectory()) {
        if (rel === '' && entry.name !== 'library' && entry.name !== 'themes') continue; // caches, backups, Chromium stuff
        walk(relPath);
      } else if (entry.isFile() && /\.(json|css)$/i.test(entry.name)) {
        const target = path.join(dest, relPath);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.copyFileSync(path.join(dataDir, relPath), target);
      }
    }
  };
  walk('');
  fs.mkdirSync(dest, { recursive: true });
  return dest;
}
