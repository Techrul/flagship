// Store data as Flagship uses it (after checking). Shared by the main process and the Store page.
import type { PlayerSettings } from './settings';

export interface StoreGame {
  id: string;
  title: string;
  author: string;
  note: string;
  tags: string[];
  loves: number;
  favorites: number;
  views: number;
  verified: boolean;
  recommended: boolean;
  unavailable: boolean; // unshared or deleted on Scratch
  preset: { profile: 'enhanced' | 'vanilla'; settings: Partial<PlayerSettings> } | null;
}

export interface StoreData {
  verified: string[];
  recommended: string[];
  /** Chosen by the Store's curator, newest first: [0] is the current staff pick, the rest are past picks. */
  staffPicks: { id: string; message: string }[];
  games: Record<string, StoreGame>;
}

export interface StoreResult {
  data: StoreData;
  fetchedAt: number; // 0 = never downloaded
  offline: boolean;  // true = showing the saved copy because GitHub couldn't be reached
  error: string | null;
}
