// "Add to Store…" (Store curator tools): turns a game in your library into the one line the Store's
// Add to Store form accepts. The Store checks everything again on its side; this just gets it right first time.
import { AppSettings, BUILT_IN_PROFILES, PlayerSettings, effectiveSettings, resolveProfile } from './settings';
import { STORE_TAG } from './store';

export const STORE_REPO = 'https://github.com/Techrul/flagship-store';
export const STORE_ADD_FORM = `${STORE_REPO}/actions/workflows/add.yml`;
export const MAX_STORE_TAGS = 8;
export const MAX_STORE_NOTE = 200;

export interface StoreEntryChoices {
  recommended: boolean;
  touch: boolean;
  tags: string;            // as typed: "Platformer, controller"
  note: string;
  includeSettings: boolean; // the game's tuned settings become its Store preset
}

export interface StorePreset {
  profile: 'enhanced' | 'vanilla';
  settings?: Partial<PlayerSettings>;
}

/** Same rules as the Store: lowercase words and dashes, up to 8, no repeats. Returns [tags, problem]. */
export function parseStoreTags(text: string): [string[], string | null] {
  const tags = [...new Set(text.split(',').map((t) => t.trim().toLowerCase().replace(/\s+/g, '-')).filter(Boolean))];
  const bad = tags.find((t) => !STORE_TAG.test(t));
  if (bad) return [tags, `"${bad}" isn't a valid tag: letters, numbers, dashes and dots (like 2.5d) only.`];
  if (tags.length > MAX_STORE_TAGS) return [tags, `At most ${MAX_STORE_TAGS} tags.`];
  return [tags, null];
}

/**
 * The game's preset as the Store understands it: a built-in profile plus only the settings that differ from it.
 * A game on one of your own profiles (which only exist on your computer) is described as Enhanced + differences.
 */
export function storePreset(game: { profile: string | null; settings: Partial<PlayerSettings> }, app: AppSettings): StorePreset {
  const profile = resolveProfile(app, game.profile);
  const effective = effectiveSettings(profile.settings, game.settings);
  const base = (BUILT_IN_PROFILES.find((p) => p.id === profile.id) ?? BUILT_IN_PROFILES.find((p) => p.id === 'enhanced')!);
  const settings: Partial<PlayerSettings> = {};
  for (const key of Object.keys(effective) as (keyof PlayerSettings)[]) {
    if (effective[key] !== base.settings[key]) (settings as Record<string, unknown>)[key] = effective[key];
  }
  return { profile: base.id as StorePreset['profile'], ...(Object.keys(settings).length ? { settings } : {}) };
}

/** The pasteable line. Throws with a readable message if something won't be accepted. */
export function storeEntryLine(
  game: { id: string; profile: string | null; settings: Partial<PlayerSettings> },
  app: AppSettings,
  choices: StoreEntryChoices,
): string {
  if (!/^\d{1,12}$/.test(game.id)) throw new Error('This game has no Scratch project ID.');
  const [tags, problem] = parseStoreTags(choices.tags);
  if (problem) throw new Error(problem);
  const note = choices.note.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (note.length > MAX_STORE_NOTE) throw new Error(`The note is too long (${note.length}/${MAX_STORE_NOTE}).`);
  return JSON.stringify({
    id: game.id,
    verified: true, // every Store game; kept for older copies of the Store's form script
    recommended: choices.recommended,
    touch: choices.touch,
    ...(tags.length ? { tags } : {}),
    ...(note ? { note } : {}),
    ...(choices.includeSettings ? { preset: storePreset(game, app) } : {}),
  });
}
