// What the Downloads page shows. The download manager in the main process keeps these up to date.

export type DownloadStatus =
  | 'queued'      // waiting for the one before it
  | 'starting'    // looking the project up on Scratch
  | 'downloading'
  | 'paused'
  | 'saving'      // downloaded; packing the game file and saving it to the library
  | 'done'
  | 'failed'
  | 'cancelled';

export interface DownloadItem {
  id: string;
  title: string;
  author: string;
  status: DownloadStatus;
  /** 0–1 while downloading the game's files. */
  fraction: number;
  /** Bytes downloaded so far, and the current speed (bytes per second, averaged over the last few seconds). */
  bytes: number;
  speed: number;
  /** Rough time left, once there's enough to go on; null otherwise. */
  etaSeconds: number | null;
  /** Time spent downloading (pauses not counted). */
  elapsedMs: number;
  error: string | null;
  /** When it was added to the list, and when it finished (ms since 1970). */
  addedAt: number;
  finishedAt: number | null;
}

export const ACTIVE_STATUSES: DownloadStatus[] = ['queued', 'starting', 'downloading', 'paused', 'saving'];

export function isActive(item: DownloadItem): boolean {
  return ACTIVE_STATUSES.includes(item.status);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1048576).toFixed(bytes < 10 * 1048576 ? 1 : 0)} MB`;
  return `${(bytes / 1073741824).toFixed(1)} GB`;
}

export function formatDuration(seconds: number): string {
  if (seconds < 1) return 'under a second';
  if (seconds < 60) return `${Math.round(seconds)} s`;
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return s ? `${m} min ${s} s` : `${m} min`;
}
