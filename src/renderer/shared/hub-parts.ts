// Small building blocks shared by the Notes, Screenshots and Details screens.
import { withIcon } from './icons';

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  return node;
}

export function button(label: string, kind: '' | 'primary', iconName: string, onClick: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = `hub-button ${kind}`.trim();
  withIcon(b, iconName, label);
  b.addEventListener('click', onClick);
  return b;
}

/** A delete button that asks in place: the first click changes its text, a second one within 3 seconds does it. */
export function confirmingButton(label: string, sure: string, iconName: string, onConfirm: () => void): HTMLButtonElement {
  let timer: number | undefined;
  const reset = () => { window.clearTimeout(timer); timer = undefined; b.classList.remove('sure'); withIcon(b, iconName, label); };
  const b = button(label, '', iconName, () => {
    if (timer !== undefined) { reset(); onConfirm(); return; }
    b.classList.add('sure');
    withIcon(b, iconName, sure);
    timer = window.setTimeout(reset, 3000);
  });
  b.classList.add('danger');
  b.addEventListener('blur', () => { if (timer !== undefined) reset(); });
  return b;
}

/** Reloads whichever screen for that game is on the page when `subscribe` reports a change. Screens come and go
 *  (the library makes new ones each time), so there's one subscription, and screens no longer on the page are dropped. */
export function reloadOnChange(subscribe: (callback: (p: { id: string }) => void) => void) {
  const screens = new Set<{ gameId: string; root: HTMLElement; reload: () => void }>();
  let subscribed = false;
  return (gameId: string, root: HTMLElement, reload: () => void): void => {
    for (const s of screens) if (!s.root.isConnected) screens.delete(s);
    screens.add({ gameId, root, reload });
    if (subscribed) return;
    subscribed = true;
    subscribe((p) => { for (const s of screens) if (s.gameId === p.id && s.root.isConnected) s.reload(); });
  };
}
