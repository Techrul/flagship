// Store curator tools: "Add to Store…" in a game's ⋯ menu. Builds the line for the Store's Add to Store
// form (lists, tags, note and the game's tuned settings as its preset), copies it and opens the form.
import { api, Game } from '../shared/api';
import { MAX_STORE_NOTE, StoreEntryChoices, parseStoreTags, storeEntryLine, storePreset } from '../../shared/store-entry';
import { getSettings } from './settings-view';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

let current: Game | null = null;

function choices(): StoreEntryChoices {
  return {
    verified: $<HTMLInputElement>('store-verified').checked,
    recommended: $<HTMLInputElement>('store-recommended').checked,
    tags: $<HTMLInputElement>('store-tags').value,
    note: $<HTMLInputElement>('store-note').value,
    includeSettings: $<HTMLInputElement>('store-include-settings').checked,
  };
}

/** Live checks while typing, so mistakes show before anything is copied. */
function validate(): void {
  const note = $<HTMLInputElement>('store-note').value;
  $('store-note-count').textContent = String(note.length);
  const [, tagProblem] = parseStoreTags($<HTMLInputElement>('store-tags').value);
  const c = choices();
  const problem = tagProblem ?? (!c.verified && !c.recommended ? 'Tick Verified and/or Recommended.' : null)
    ?? (note.length > MAX_STORE_NOTE ? 'The note is too long.' : null);
  $('store-error').textContent = problem ?? '';
  $('store-error').hidden = !problem;
  $<HTMLButtonElement>('store-copy').disabled = !!problem;
}

export function openAddToStore(game: Game): void {
  current = game;
  const preset = storePreset(game, getSettings());
  const changes = Object.keys(preset.settings ?? {}).length;
  $('store-dialog-title').textContent = game.title;
  $('store-preset-summary').textContent =
    `(${preset.profile === 'enhanced' ? 'Enhanced' : 'Vanilla'}${changes ? ` + ${changes} change${changes === 1 ? '' : 's'}` : ''})`;
  $<HTMLInputElement>('store-verified').checked = true;
  $<HTMLInputElement>('store-recommended').checked = false;
  $<HTMLInputElement>('store-tags').value = '';
  $<HTMLInputElement>('store-note').value = '';
  $<HTMLInputElement>('store-include-settings').checked = true;
  $('store-copy').textContent = 'Copy & open the form';
  validate();
  $<HTMLDialogElement>('store-dialog').showModal();
}

export function initStoreCurator(): void {
  const dialog = $<HTMLDialogElement>('store-dialog');
  for (const id of ['store-verified', 'store-recommended', 'store-tags', 'store-note', 'store-include-settings']) {
    $(id).addEventListener('input', validate);
  }
  $('store-close').addEventListener('click', () => dialog.close());
  $('store-cancel').addEventListener('click', () => dialog.close());
  $('store-copy').addEventListener('click', async () => {
    if (!current) return;
    try {
      const line = storeEntryLine(current, getSettings(), choices());
      await navigator.clipboard.writeText(line);
      await api.openStore('form');
      $('store-copy').textContent = 'Copied ✓ (paste it into the first box)';
      setTimeout(() => dialog.close(), 1800);
    } catch (error) {
      $('store-error').textContent = (error as Error).message;
      $('store-error').hidden = false;
    }
  });
}
