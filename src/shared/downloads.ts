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
  error: string | null;
  /** When it was added to the list, and when it finished (ms since 1970). */
  addedAt: number;
  finishedAt: number | null;
}

export const ACTIVE_STATUSES: DownloadStatus[] = ['queued', 'starting', 'downloading', 'paused', 'saving'];

export function isActive(item: DownloadItem): boolean {
  return ACTIVE_STATUSES.includes(item.status);
}
