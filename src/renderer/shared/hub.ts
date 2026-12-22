// A row of tabs with one screen under it: the overlay in a game (Notes, Screenshots, Game details) and the
// library's "Notes & screenshots" dialog.
import { withIcon } from './icons';
import { el } from './hub-parts';

export interface HubTab {
  id: string;
  label: string;
  icon: string;
  element: HTMLElement;
  /** Called every time the tab comes up, to load what's new. */
  show(): void | Promise<void>;
}

export interface Hub {
  tabs: HTMLElement; // the tab row
  body: HTMLElement; // the screens
  select(id: string): Promise<void>;
  readonly current: string;
}

export function createHub(tabs: HubTab[], onSelect: (id: string) => void = () => {}): Hub {
  const row = el('div', 'hub-tabs');
  row.setAttribute('role', 'tablist');
  const body = el('div', 'hub-body');
  let current = tabs[0].id;
  const buttons = new Map<string, HTMLButtonElement>();

  for (const tab of tabs) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'hub-tab';
    b.dataset.tab = tab.id;
    b.setAttribute('role', 'tab');
    withIcon(b, tab.icon, tab.label);
    b.addEventListener('click', () => { void select(tab.id); });
    buttons.set(tab.id, b);
    row.append(b);
    tab.element.hidden = true;
    tab.element.setAttribute('role', 'tabpanel');
    body.append(tab.element);
  }

  async function select(id: string): Promise<void> {
    const tab = tabs.find((t) => t.id === id) ?? tabs[0];
    current = tab.id;
    for (const t of tabs) {
      t.element.hidden = t !== tab;
      buttons.get(t.id)!.setAttribute('aria-selected', String(t === tab));
    }
    onSelect(tab.id);
    await tab.show();
  }

  return { tabs: row, body, select, get current() { return current; } };
}
