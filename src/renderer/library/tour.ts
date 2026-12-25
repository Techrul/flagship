// The welcome tour: a few steps that spotlight parts of the app, with the mascot explaining each.
// Shown once on first launch, and any time from Settings. Esc skips, arrow keys and Enter move along.
import { api } from '../shared/api';
import { Mood, mascot } from '../shared/mascot';

export type TourView = 'library' | 'store' | 'downloads' | 'settings';

interface Step {
  title: string;
  text: string;
  target?: string;   // element id to spotlight; none = a centered card
  view?: TourView;   // switch to this page first
  mood?: Mood;
  askUsername?: boolean; // shows a box for the default username, saved when moving on
}

const STEPS: Step[] = [
  {
    title: 'Hey, welcome to Flagship! 👋',
    text: "I'm Penny, the flag that makes this a flagship. Want a quick tour? It takes about 30 seconds.",
    mood: 'wave',
  },
  {
    title: 'What should games call you?',
    text: 'Some Scratch games greet you by name or keep saves per player. Totally optional, and you can change it in Settings or for each game.',
    mood: 'curious',
    askUsername: true,
  },
  {
    view: 'store', target: 'tab-store',
    title: 'The Store',
    text: 'Hand-picked Scratch games that run great. Download one and it lives in your library, offline too.',
  },
  {
    view: 'store', target: 'store-surprise',
    title: "Can't decide?",
    text: "Roll the dice for a random game you don't have yet.",
    mood: 'curious',
  },
  {
    target: 'add-form',
    title: 'Got a link?',
    text: "Paste any Scratch project link or ID here to download it, even if it isn't in the Store. The dropdown picks how it runs.",
  },
  {
    view: 'downloads', target: 'tab-downloads',
    title: 'Downloads',
    text: 'Watch your downloads here. You can pause, cancel, or retry them.',
  },
  {
    view: 'library', target: 'tab-library',
    title: 'Your library',
    text: 'Click a game to play it. The ⋯ on each game has its settings, controls and notes. Got a lot of games? Group them into collections.',
  },
  {
    title: 'While you play',
    text: 'Shift+Tab opens the overlay for notes and screenshots, F11 goes fullscreen, and Ctrl+W quits the game.',
    mood: 'curious',
  },
  {
    target: 'nav-settings',
    title: 'Make it yours',
    text: 'Themes, colors and player settings live in Settings. You can replay this tour from there, too.',
  },
  {
    title: "You're all set! 🎉",
    text: 'Have fun, and go find something awesome to play.',
    mood: 'cheer',
  },
];

const PAD = 6;   // space around the spotlighted element
const GAP = 14;  // space between the spotlight and the card

let showView: (view: TourView) => void = () => {};
let currentView: () => TourView = () => 'library';
let running: { root: HTMLElement; hole: HTMLElement; card: HTMLElement; index: number; returnTo: TourView; cleanup(): void } | null = null;
let savedUsername = ''; // what Settings says, so the box starts with it

/** Saves whatever is in the username box (if this step has one and it changed). */
function saveUsername(): void {
  const box = running?.card.querySelector<HTMLInputElement>('.tour-username');
  if (!box) return;
  const name = box.value.trim().slice(0, 32);
  if (name === savedUsername) return;
  savedUsername = name;
  api.setSettings({ username: name });
}

export function initTour(opts: { showView(view: TourView): void; currentView(): TourView }): void {
  showView = opts.showView;
  currentView = opts.currentView;
}

export const tourRunning = () => running !== null;

export function startTour(): void {
  if (running) return;
  const returnTo = currentView();
  const root = document.createElement('div');
  root.className = 'tour';
  const hole = document.createElement('div');
  hole.className = 'tour-hole';
  const card = document.createElement('div');
  card.className = 'tour-card';
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-modal', 'true');
  card.setAttribute('aria-labelledby', 'tour-title');
  card.setAttribute('aria-describedby', 'tour-text');
  root.append(hole, card);
  // Clicks outside the card do nothing, so a stray click can't leave the tour half-finished.
  root.addEventListener('mousedown', (event) => { if (!card.contains(event.target as Node)) event.preventDefault(); });

  const onKey = (event: KeyboardEvent) => {
    if (!running) return;
    const typing = (event.target as HTMLElement)?.tagName === 'INPUT';
    if (typing && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) return; // move the text cursor instead
    if (event.key === 'Escape') finish();
    else if (typing && event.key === 'Enter') go(running.index + 1);
    else if (event.key === 'ArrowRight') go(running.index + 1);
    else if (event.key === 'ArrowLeft') go(running.index - 1);
    else if (event.key === 'Tab') {
      // Keep focus inside the card.
      const buttons = [...card.querySelectorAll<HTMLElement>('input, button')];
      const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
      const next = event.shiftKey ? (at <= 0 ? buttons.length - 1 : at - 1) : (at + 1) % buttons.length;
      buttons[next]?.focus();
    } else return;
    event.preventDefault();
    event.stopPropagation();
  };
  const onResize = () => running && place(STEPS[running.index]);
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('resize', onResize);

  document.body.append(root);
  void api.getSettings().then((s) => {
    savedUsername = s.username;
    const box = card.querySelector<HTMLInputElement>('.tour-username');
    if (box && !box.value) box.value = s.username;
  });
  running = {
    root, hole, card, index: 0, returnTo,
    cleanup() {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('resize', onResize);
      root.remove();
    },
  };
  go(0);
}

function go(index: number): void {
  if (!running) return;
  saveUsername();
  if (index >= STEPS.length) return finish();
  index = Math.max(0, index);
  running.index = index;
  const step = STEPS[index];
  if (step.view) showView(step.view);
  render(step, index);
  // The page may have just changed, so measure on the next frame.
  requestAnimationFrame(() => running && place(step));
}

function render(step: Step, index: number): void {
  const { card } = running!;
  const last = index === STEPS.length - 1;
  const button = (label: string, cls: string, onClick: () => void) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = cls;
    b.textContent = label;
    b.addEventListener('click', onClick);
    return b;
  };

  const title = document.createElement('h2');
  title.id = 'tour-title';
  title.textContent = step.title;
  const text = document.createElement('p');
  text.id = 'tour-text';
  text.textContent = step.text;
  const body = document.createElement('div');
  body.className = 'tour-body';
  body.append(title, text);
  let box: HTMLInputElement | null = null;
  if (step.askUsername) {
    box = document.createElement('input');
    box.className = 'text-input tour-username';
    box.type = 'text';
    box.maxLength = 32;
    box.spellcheck = false;
    box.autocomplete = 'off';
    box.placeholder = 'Your Scratch username';
    box.value = savedUsername;
    box.setAttribute('aria-label', 'Username');
    body.append(box);
  }

  const dots = document.createElement('div');
  dots.className = 'tour-dots';
  dots.setAttribute('aria-label', `Step ${index + 1} of ${STEPS.length}`);
  for (let i = 0; i < STEPS.length; i++) {
    const dot = document.createElement('span');
    if (i === index) dot.className = 'on';
    dots.append(dot);
  }

  const actions = document.createElement('div');
  actions.className = 'tour-actions';
  const next = index === 0
    ? button('Show me', 'primary-button', () => go(1))
    : button(last ? "Let's go!" : 'Next', 'primary-button', () => go(index + 1));
  if (index === 0) actions.append(button('No thanks', 'link-button', finish));
  else if (!last) actions.append(button('Skip tour', 'link-button', finish));
  if (index > 0) actions.append(button('Back', 'secondary-button', () => go(index - 1)));
  actions.append(next);

  const foot = document.createElement('div');
  foot.className = 'tour-foot';
  foot.append(dots, actions);

  const row = document.createElement('div');
  row.className = 'tour-row';
  row.append(mascot(step.mood ?? 'wave', 'tour-mascot'), body);

  card.replaceChildren(row, foot);
  card.classList.remove('tour-in');
  void card.offsetWidth; // restart the pop-in animation
  card.classList.add('tour-in');
  (box ?? next).focus({ preventScroll: true });
}

/** Moves the spotlight onto the step's element and puts the card next to it (or in the middle). */
function place(step: Step): void {
  const { hole, card } = running!;
  const target = step.target ? document.getElementById(step.target) : null;
  const rect = target?.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const cw = card.offsetWidth;
  const ch = card.offsetHeight;

  if (!rect || rect.width === 0 || rect.height === 0) {
    // Nothing to point at: a dimmed screen with the card in the middle.
    Object.assign(hole.style, { left: `${vw / 2}px`, top: `${vh / 2}px`, width: '0px', height: '0px' });
    hole.classList.add('tour-hole-none');
    Object.assign(card.style, { left: `${Math.round((vw - cw) / 2)}px`, top: `${Math.round((vh - ch) / 2)}px` });
    card.dataset.side = 'center';
    return;
  }

  hole.classList.remove('tour-hole-none');
  const left = rect.left - PAD;
  const top = rect.top - PAD;
  const width = rect.width + PAD * 2;
  const height = rect.height + PAD * 2;
  Object.assign(hole.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });

  // Below the element if it fits, else above; lined up with it but kept on screen.
  const below = top + height + GAP + ch <= vh - 8 || top < vh / 2;
  const cardTop = below ? top + height + GAP : top - GAP - ch;
  const cardLeft = Math.min(Math.max(8, left + width / 2 - cw / 2), vw - cw - 8);
  Object.assign(card.style, { left: `${Math.round(cardLeft)}px`, top: `${Math.round(Math.max(8, cardTop))}px` });
  card.dataset.side = below ? 'below' : 'above';
  // The little pointer on the card aims at the middle of the element.
  card.style.setProperty('--tour-arrow', `${Math.round(Math.min(Math.max(22, left + width / 2 - cardLeft), cw - 22))}px`);
}

function finish(): void {
  if (!running) return;
  saveUsername();
  const { returnTo } = running;
  running.cleanup();
  running = null;
  showView(returnTo);
  api.setSettings({ tourSeen: true });
}
