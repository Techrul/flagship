// Notes and screenshots that belong to a game (the overlay's Notes and Screenshots tabs).

export interface Note {
  id: string;        // made by whoever creates the note
  title: string;     // may be empty: noteTitle() falls back to the first line
  text: string;      // save codes, tips, anything
  updatedAt: string; // ISO timestamp
}

export interface Screenshot {
  file: string;      // e.g. "2026-12-21_14-03-22.png"
  takenAt: string;   // ISO timestamp
  bytes: number;
}

export const MAX_NOTES = 200;
export const MAX_NOTE_TITLE = 80;
export const MAX_NOTE_TEXT = 1_000_000; // some games' save codes are enormous

/** What to call a note in lists: its title, else its first line, else "Untitled note". */
export function noteTitle(note: Pick<Note, 'title' | 'text'>): string {
  const first = note.title.trim() || note.text.trimStart().slice(0, 200).split('\n')[0].trim();
  return first ? (first.length > 60 ? `${first.slice(0, 59)}…` : first) : 'Untitled note';
}
