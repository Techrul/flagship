// Keyboard shortcuts the player can choose: how they're written down ("F12", "Ctrl+Shift+KeyS"), read and shown.
// The key's place on the keyboard (event.code) is used where there is one, so layouts don't matter.

export const DEFAULT_SCREENSHOT_KEY = 'F12';

export interface KeyPress { code: string; key: string; ctrlKey: boolean; altKey: boolean; shiftKey: boolean; metaKey: boolean }

const NAME = /^[A-Za-z0-9]{1,40}$/;
const CHORD = /^(Ctrl\+)?(Alt\+)?(Shift\+)?(Meta\+)?([A-Za-z0-9]{1,40})$/;
const MODIFIER = /^(Control|Alt|AltGraph|Shift|Meta|OS|Fn|FnLock|CapsLock|NumLock|ScrollLock|Hyper|Super)(Left|Right)?$/;
// Games and typing need these, so on their own (or with only Shift) they can't be a shortcut.
const PLAIN = /^(Key[A-Z]|Digit\d|Numpad.*|Arrow.*|Space|Enter|Tab|Backspace|Delete|Insert|Home|End|PageUp|PageDown|Backquote|Minus|Equal|Bracket.*|Backslash|Semicolon|Quote|Comma|Period|Slash|Intl.*|ContextMenu)$/;

/** What was pressed, or null for a modifier on its own or a key the system doesn't name. */
export function chordOf(press: KeyPress): string | null {
  const name = [press.code, press.key].find((n) => n && n !== 'Unidentified' && n !== 'Dead' && NAME.test(n));
  if (!name || MODIFIER.test(name) || MODIFIER.test(press.key)) return null;
  return `${press.ctrlKey ? 'Ctrl+' : ''}${press.altKey ? 'Alt+' : ''}${press.shiftKey ? 'Shift+' : ''}${press.metaKey ? 'Meta+' : ''}${name}`;
}

/** Why a chord can't be the screenshot key, or null if it can. */
export function chordProblem(chord: unknown): string | null {
  const parts = typeof chord === 'string' ? CHORD.exec(chord) : null;
  if (!parts || MODIFIER.test(parts[5])) return "That key can't be used.";
  const [, ctrl, alt, , meta, name] = parts;
  if (name === 'Escape' || name === 'F11' || (name === 'Tab' && parts[3]) || ((ctrl || meta) && /^(KeyW|KeyC|KeyV|KeyX|KeyA|KeyZ)$/.test(name))) {
    return `${chordLabel(chord as string)} already does something else. Try another one.`;
  }
  if (PLAIN.test(name) && !ctrl && !alt && !meta) return `Games and notes need ${chordLabel(chord as string)}. Add Ctrl or Alt, or use something like F9.`;
  return null;
}

export const cleanChord = (chord: unknown, fallback: string): string => (chordProblem(chord) === null ? chord as string : fallback);

/** "Ctrl+Shift+KeyS" → "Ctrl+Shift+S" */
export function chordLabel(chord: string): string {
  return chord.replace(/(^|\+)(?:Key|Digit)([A-Z0-9])$/, '$1$2').replace(/(^|\+)PrintScreen$/, '$1Print Screen');
}
