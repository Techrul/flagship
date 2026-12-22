// Per-game notes: library/games/<id>/notes.json. Kept out of library.json because save codes can be huge and
// that file is read and rewritten all the time. Living in the game's folder, they go when the game is removed,
// survive a re-download, and are included in the "back to stable" backup.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { MAX_NOTES, MAX_NOTE_TEXT, MAX_NOTE_TITLE, Note } from '../shared/notes';

const NOTE_ID = /^[a-z0-9-]{8,40}$/;

export class NotesStore {
  /** folder(id): the game's folder, or null if the game isn't in the library. */
  constructor(private readonly folder: (gameId: string) => string | null) {}

  /** Newest first. */
  list(gameId: string): Note[] {
    return this.read(gameId).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  /** Creates or updates one note (other notes are left alone, so two windows can't overwrite each other's). */
  save(gameId: string, input: unknown, now = new Date()): Note {
    const raw = input && typeof input === 'object' ? (input as Record<string, unknown>) : {};
    if (typeof raw.id !== 'string' || !NOTE_ID.test(raw.id)) throw new Error('Invalid note.');
    const title = typeof raw.title === 'string' ? raw.title.slice(0, MAX_NOTE_TITLE) : '';
    const text = typeof raw.text === 'string' ? raw.text : '';
    // Refuse instead of cutting it short: half a save code is worse than an error.
    if (text.length > MAX_NOTE_TEXT) throw new Error('This note is too long to save.');
    const notes = this.read(gameId);
    const note: Note = { id: raw.id, title, text, updatedAt: now.toISOString() };
    const at = notes.findIndex((n) => n.id === note.id);
    if (at >= 0) notes[at] = note;
    else if (notes.length >= MAX_NOTES) throw new Error(`A game can have up to ${MAX_NOTES} notes.`);
    else notes.push(note);
    this.write(gameId, notes);
    return note;
  }

  remove(gameId: string, noteId: unknown): void {
    const notes = this.read(gameId);
    const left = notes.filter((n) => n.id !== noteId);
    if (left.length !== notes.length) this.write(gameId, left);
  }

  private file(gameId: string): string {
    const dir = this.folder(gameId);
    if (!dir) throw new Error("This game isn't in your library anymore.");
    return path.join(dir, 'notes.json');
  }

  private read(gameId: string): Note[] {
    const file = this.file(gameId);
    if (!fs.existsSync(file)) return [];
    try {
      const notes = JSON.parse(fs.readFileSync(file, 'utf8')).notes;
      if (!Array.isArray(notes)) throw new Error('not a notes file');
      return notes.filter((n: any) => n && typeof n.id === 'string' && typeof n.text === 'string').map((n: any) => ({
        id: n.id, title: typeof n.title === 'string' ? n.title : '', text: n.text,
        updatedAt: typeof n.updatedAt === 'string' ? n.updatedAt : '',
      }));
    } catch {
      // Never silently destroy someone's notes: keep the unreadable file and start fresh.
      fs.renameSync(file, `${file}.corrupt-${Date.now()}`);
      return [];
    }
  }

  private write(gameId: string, notes: Note[]): void {
    const file = this.file(gameId);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(`${file}.tmp`, JSON.stringify({ version: 1, notes }, null, 2));
    fs.renameSync(`${file}.tmp`, file); // atomic, so a crash can't leave half a file
  }
}
