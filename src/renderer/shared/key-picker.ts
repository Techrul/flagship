// "Press the key you want": used for the screenshot key, in the overlay and in Settings.
import { chordLabel, chordOf, chordProblem } from '../../shared/keys';

let picking = false;
/** While a key is being chosen, other shortcuts leave the keyboard alone. */
export const isPicking = () => picking;

const WAIT = 8000;

/** Waits for a key press. `say` shows what's going on; resolves to the chord, or null if nothing was chosen. */
export function pickKey(say: (message: string) => void): Promise<string | null> {
  if (picking) return Promise.resolve(null);
  picking = true;
  say('Press the key you want now. Esc cancels.');
  return new Promise((resolve) => {
    let timer: number | undefined;
    const done = (chord: string | null) => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('blur', onBlur);
      window.setTimeout(() => { picking = false; }, 0); // after every listener has seen this key press
      resolve(chord);
    };
    const wait = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        say("No key reached Flagship. If you did press one, your keyboard or another program is catching it first. Try a different one.");
        done(null);
      }, WAIT);
    };
    const onKey = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.repeat) return;
      if (event.key === 'Escape') { say(''); return done(null); }
      const chord = chordOf(event);
      if (!chord) return; // Ctrl, Alt… on the way to a combination
      const problem = chordProblem(chord);
      if (problem) { say(problem); return wait(); }
      say('');
      done(chord);
    };
    const onBlur = () => {
      say('Another window came up instead, so something else on your computer uses that key. Try a different one.');
      done(null);
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('blur', onBlur);
    wait();
  });
}

export { chordLabel };
