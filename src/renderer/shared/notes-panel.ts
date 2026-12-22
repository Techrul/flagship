// The Notes screen: a list of notes on the left, the open one on the right. Everything saves by itself.
// Used in the overlay (Shift+Tab in a game) and in the library's "Notes & screenshots".
import { api } from './api';
import { icon, withIcon } from './icons';
import { mascot } from './mascot';
import { MAX_NOTE_TEXT, MAX_NOTE_TITLE, Note, noteTitle } from '../../shared/notes';
import { button, confirmingButton, el, reloadOnChange } from './hub-parts';

const SAVE_DELAY = 400;
const watch = reloadOnChange((callback) => api.onNotesChanged(callback));

export interface NotesPanel {
  element: HTMLElement;
  /** Loads the notes again and opens the last used one. */
  show(): Promise<void>;
  /** Saves anything typed but not saved yet. */
  flush(): void;
  focus(): void;
}

export function createNotesPanel(gameId: string): NotesPanel {
  const root = el('div', 'notes');
  let notes: Note[] = [];
  let open: Note | null = null;
  let dirty = false;
  let timer: number | undefined;

  // ----- left: the list -----
  const side = el('div', 'notes-side');
  const add = button('New note', 'primary', 'plus', () => { newNote(); });
  const list = el('div', 'notes-list');
  side.append(add, list);

  // ----- right: the open note -----
  const editor = el('div', 'note-editor');
  const title = document.createElement('input');
  title.className = 'note-title';
  title.type = 'text';
  title.maxLength = MAX_NOTE_TITLE;
  title.placeholder = 'Title (optional)';
  title.setAttribute('aria-label', 'Note title');
  const text = document.createElement('textarea');
  text.className = 'note-text-box';
  text.maxLength = MAX_NOTE_TEXT;
  text.placeholder = 'Save codes, tips, where you left off…';
  text.setAttribute('aria-label', 'Note');
  for (const box of [title, text]) { box.spellcheck = false; box.autocomplete = 'off'; }
  const saved = el('span', 'note-saved');
  saved.setAttribute('role', 'status');
  const copy = button('Copy text', '', 'copy', async () => {
    try {
      await navigator.clipboard.writeText(text.value);
      withIcon(copy, 'copy', 'Copied ✓');
    } catch {
      withIcon(copy, 'copy', "Couldn't copy");
    }
    window.setTimeout(() => withIcon(copy, 'copy', 'Copy text'), 1500);
  });
  const remove = confirmingButton('Delete', 'Really delete?', 'trash', () => { void deleteOpen(); });
  const foot = el('div', 'note-foot');
  foot.append(saved, copy, remove);
  editor.append(title, text, foot);

  // ----- nothing yet -----
  const empty = el('div', 'hub-empty');
  const emptyTitle = el('b');
  emptyTitle.textContent = 'No notes for this game yet';
  const emptyText = el('p');
  emptyText.textContent = 'Lots of Scratch games give you a save code to copy. Paste it here and it stays with the game.';
  empty.append(mascot('curious', 'hub-mascot'), emptyTitle, emptyText, button('New note', 'primary', 'plus', () => { newNote(); }));

  root.append(side, editor, empty);

  function render(): void {
    const none = notes.length === 0;
    empty.hidden = !none;
    side.hidden = none;
    editor.hidden = none || !open;
    list.replaceChildren(...notes.map((note) => {
      const item = el('button', 'note-item') as HTMLButtonElement;
      item.type = 'button';
      if (note.id === open?.id) item.setAttribute('aria-current', 'true');
      const name = el('span', 'note-item-title');
      name.textContent = noteTitle(note);
      const when = el('span', 'note-item-date');
      when.textContent = note.updatedAt ? new Date(note.updatedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : 'New';
      item.append(icon('note'), name, when);
      item.addEventListener('click', () => { flush(); openNote(note); text.focus(); });
      return item;
    }));
  }

  function openNote(note: Note | null): void {
    open = note;
    dirty = false;
    title.value = note?.title ?? '';
    text.value = note?.text ?? '';
    text.scrollTop = 0;
    saved.textContent = '';
    saved.classList.remove('error');
    render();
  }

  function newNote(): void {
    flush();
    // Only on screen for now; it's saved once something is written in it.
    const blank = notes.find((n) => !n.updatedAt && !n.title && !n.text);
    const note = blank ?? { id: crypto.randomUUID(), title: '', text: '', updatedAt: '' };
    if (!blank) notes = [note, ...notes];
    openNote(note);
    text.focus();
  }

  async function save(): Promise<void> {
    window.clearTimeout(timer);
    if (!open || !dirty) return;
    dirty = false;
    const note = open;
    const result = await api.saveNote(gameId, { id: note.id, title: note.title, text: note.text })
      .catch((error: Error) => ({ ok: false as const, error: error.message }));
    if (result.ok) note.updatedAt = result.result.updatedAt;
    if (open !== note) return;
    if (!result.ok) dirty = true; // tried again on the next change or when closing
    saved.classList.toggle('error', !result.ok);
    saved.textContent = result.ok ? (dirty ? '' : 'Saved ✓') : `Not saved: ${result.error}`;
    render();
  }

  function flush(): void { void save(); }

  function changed(): void {
    if (!open) return;
    open.title = title.value;
    open.text = text.value;
    dirty = true;
    saved.classList.remove('error');
    saved.textContent = 'Saving…';
    window.clearTimeout(timer);
    timer = window.setTimeout(flush, SAVE_DELAY);
  }
  title.addEventListener('input', changed);
  text.addEventListener('input', changed);
  title.addEventListener('keydown', (event) => { if (event.key === 'Enter') { event.preventDefault(); text.focus(); } });

  async function deleteOpen(): Promise<void> {
    if (!open) return;
    const gone = open;
    window.clearTimeout(timer);
    dirty = false;
    if (gone.updatedAt) await api.deleteNote(gameId, gone.id);
    notes = notes.filter((n) => n.id !== gone.id);
    openNote(notes[0] ?? null);
  }

  async function load(): Promise<void> {
    const fresh = await api.listNotes(gameId);
    const keep = open;
    // The open note wins over what's on disk while it's being typed in, or while it's new and not saved yet.
    if (keep && (dirty || !keep.updatedAt)) {
      notes = fresh.map((n) => (n.id === keep.id ? keep : n));
      if (!notes.includes(keep)) notes.unshift(keep);
      return render();
    }
    notes = fresh;
    openNote(notes.find((n) => n.id === keep?.id) ?? notes[0] ?? null);
  }
  watch(gameId, root, () => { void load(); }); // changed in another window

  return {
    element: root,
    show: load,
    flush,
    focus: () => { if (open) text.focus(); },
  };
}
