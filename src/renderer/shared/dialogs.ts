// The system's own dialogs (KDE/GNOME on Linux, Windows, macOS) instead of the browser's confirm() and alert().
import { api } from './api';

/** Asks a yes/no question. For anything that deletes or can't be undone, pass danger: Cancel is then the default. */
export function ask(message: string, options: { detail?: string; confirm?: string; danger?: boolean } = {}): Promise<boolean> {
  return api.showDialog({ kind: 'confirm', message, detail: options.detail ?? '', confirm: options.confirm ?? 'OK', danger: !!options.danger });
}

/** Tells you something went wrong. */
export async function tell(message: string, detail = ''): Promise<void> {
  await api.showDialog({ kind: 'error', message, detail, confirm: 'OK', danger: false });
}
