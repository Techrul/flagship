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
  /** Plays well on a touchscreen (its own on-screen buttons, or tap controls). Set by the curator. */
  touch: boolean;
  unavailable: boolean; // unshared or deleted on Scratch
  preset: { profile: 'enhanced' | 'vanilla'; settings: Partial<PlayerSettings> } | null;
}

export interface StoreData {
  verified: string[];
  recommended: string[];
  /** Chosen by the Store's curator, newest first: [0] is the current staff pick, the rest are past picks. */
  staffPicks: { id: string; message: string; signed: string }[];
  games: Record<string, StoreGame>;
}

export interface StoreResult {
  data: StoreData;
  fetchedAt: number; // 0 = never downloaded
  offline: boolean;  // true = showing the saved copy because GitHub couldn't be reached
  error: string | null;
}

/** A game's own text from its Scratch page, shown in the Store's details ("About this game"). */
export interface StoreAbout {
  instructions: string;
  description: string; // "Notes and Credits" on Scratch
  /** True when this came from the saved copy because Scratch couldn't be reached. */
  offline: boolean;
  /** Set when there's nothing to show because it couldn't be loaded. */
  error: string | null;
}

export const ABOUT_MAX = 2000;

/**
 * Cleans a creator's multi-line text for showing as plain text: keeps line breaks, drops control and
 * direction-override characters (which can disguise text), squeezes long runs of blank lines, and caps the length.
 */
export function aboutText(value: unknown, max = ABOUT_MAX): string {
  if (typeof value !== 'string') return '';
  let out = value
    .replace(/\r\n?/g, '\n')
    .replace(/\t/g, ' ')
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '')
    .replace(/[ \u00a0]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (out.length > max) out = `${out.slice(0, max).trimEnd()}…`;
  return out;
}

/** A Store tag: lowercase letters, numbers, dashes and dots (like "2.5d"), up to 24 characters; no dot at the start
 *  or end and no two in a row. The Store's form script (flagship-store) uses the same rule. */
export const STORE_TAG = /^(?!.*\.\.)[a-z0-9][a-z0-9.-]{0,23}(?<!\.)$/;
