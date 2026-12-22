import { api } from '../shared/api';
import { applyTheme } from '../shared/theme-runtime';
import { fillIcons } from '../shared/icons';
import { fillMascots, mascot } from '../shared/mascot';
import { createOverlay } from './overlay';
import { createLoadStack } from './load-blocks';
import type { PlayerSettings } from '../../shared/settings';

// TurboWarp's player and its addons are loaded by <script> tags.
declare const Scaffolding: any;
declare const ScaffoldingAddons: any;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const state = (value: string) => { (window as any).__flagshipState = value; }; // read by the smoke test

const id = new URLSearchParams(location.search).get('id') ?? '';
const overlay = $<HTMLDivElement>('overlay');
const loading = $<HTMLDivElement>('loading');
const loadingText = $<HTMLSpanElement>('loading-text');
const playButton = document.querySelector<HTMLButtonElement>('.click-to-play')!;
const errorText = $<HTMLParagraphElement>('error');
fillMascots();
fillIcons();

// ----- the overlay (Shift+Tab) -----
// Works from the start, also while a game loads. Once the game runs, it's paused for as long as the overlay is open.
let heldByOverlay = false;                  // paused by the overlay, not by the player
let holdGame: () => void = () => {};        // set once there's a game to pause
let releaseGame: () => void = () => {};
let stageArea: () => DOMRect | null = () => null;
const hub = createOverlay(id, { onOpen: () => holdGame(), onClose: () => releaseGame(), stage: () => stageArea() });

/** detail: the technical reason, shown small underneath for bug reports. */
function showError(message: string, detail?: string) {
  state(`error: ${message}${detail ? ` (${detail})` : ''}`);
  $('error-detail').hidden = !detail;
  $('error-detail').textContent = detail ?? '';
  loading.hidden = true;
  playButton.hidden = true;
  $('error-box').hidden = false;
  errorText.textContent = message;
  overlay.hidden = false;
}

/** Settings that can be changed while the game runs. */
let settingsTurbo: boolean | null = null; // what the settings last said, so a Shift+click toggle isn't undone by unrelated changes

function applyLiveSettings(scaffolding: any, s: PlayerSettings, username: string) {
  const vm = scaffolding.vm;
  vm.setFramerate(s.framerate);
  vm.setInterpolation(s.interpolation);
  if (s.turbo !== settingsTurbo) {
    settingsTurbo = s.turbo;
    vm.setTurboMode(s.turbo);
  }
  scaffolding.renderer.setUseHighQualityRender(s.highQualityPen);
  vm.setRuntimeOptions({
    maxClones: s.infiniteClones ? Infinity : 300,
    fencing: !s.removeFencing,
    miscLimits: !s.removeMiscLimits,
  });
  scaffolding.setUsername(username);
  $('pause').hidden = !s.pauseButton;
  // Turning the pause button off while paused would leave the game stuck, so resume first.
  if (!s.pauseButton && vm.isPaused?.() && !heldByOverlay) vm.setPaused(false);
  (window as any).__flagshipSettings = { ...s, username }; // read by the smoke test
}

// ----- Quit and fullscreen -----
// Hooked up before anything loads, so they work while a game is loading or after it failed to load.
let gameReady = false; // once true, the game's own handlers manage the fullscreen top bar

// Fullscreen is the window's (main process). The page follows along: html.fullscreen, and a
// "flagship-fullscreen" event for the parts below that react to it.
let isFullscreen = false;
const setFullscreenState = (on: boolean) => {
  if (on === isFullscreen) return;
  isFullscreen = on;
  document.documentElement.classList.toggle('fullscreen', on);
  window.dispatchEvent(new Event('flagship-fullscreen'));
};
api.onFullscreenChanged(setFullscreenState);
api.onFullscreenPending((pending) => { $('fs-pending').hidden = !pending; });
// The note follows F11 / Esc straight away (the main process decides; its word arrives a bit later and agrees).
// Only on desktops where main makes fullscreen wait (it says so with the first "pending" message).
let fullscreenWaits = new URLSearchParams(location.search).get('fswait') === '1';
api.onFullscreenPending(() => { fullscreenWaits = true; });
const flipNote = () => {
  if (fullscreenWaits && !isFullscreen && !gameReady && !loading.hidden) $('fs-pending').hidden = !$('fs-pending').hidden;
};
document.addEventListener('keydown', (event) => {
  if (event.key === 'F11') event.preventDefault(); // main handles F11; this stops Electron's own F11 shortcut doing it twice
  if (event.repeat) return;
  if (event.key === 'F11') flipNote();
  if (event.key === 'Escape') $('fs-pending').hidden = true;
});
void api.isFullscreen().then(setFullscreenState); // "Start in fullscreen" opens it that way
// Same as F11: the main process decides (on, off, wait for loading, or cancel the wait).
const toggleFullscreen = () => {
  flipNote();
  api.toggleFullscreen();
};
$('quit').addEventListener('click', () => window.close());
$('paused-quit').addEventListener('click', () => window.close());
$('error-quit').addEventListener('click', () => window.close());
$('fullscreen').addEventListener('click', toggleFullscreen);
document.addEventListener('keydown', (event) => {
  // F11 and Esc are handled by the main process, so they work even while a big game keeps this page busy.
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'w') {
    event.preventDefault();
    window.close();
  }
});
window.addEventListener('flagship-fullscreen', () => {
  $('fullscreen').textContent = isFullscreen ? '⛶ Exit fullscreen' : '⛶ Fullscreen';
  // Still loading (or failed): keep the top bar visible so Quit stays reachable.
  if (!gameReady) document.body.classList.toggle('show-controls', isFullscreen);
});

// How long each loading step took (ms since the window started), for testing load speed.
const loadTimes: Record<string, number> = {};
(window as unknown as { __flagshipLoadTimes: typeof loadTimes }).__flagshipLoadTimes = loadTimes;
const mark = (step: string) => { loadTimes[step] = Math.round(performance.now()); };

async function main() {
  mark('start');
  state('loading');
  // Start reading the game file right away, while the player sets itself up.
  const projectFile = api.getProject(id);
  projectFile.catch(() => {}); // handled where it's awaited
  const [game, appSettings, settings] = await Promise.all([
    api.getGame(id), api.getSettings(), api.getEffectiveSettings(id),
  ]);
  applyTheme(appSettings);
  api.onSettingsChanged((s) => applyTheme(s));
  if (!game) return showError("This game isn't in your library anymore.");
  document.title = `${game.title} — Flagship`;
  $('title').textContent = game.title;

  const scaffolding = new Scaffolding.Scaffolding();
  scaffolding.width = settings.stageWidth;
  scaffolding.height = settings.stageHeight;
  scaffolding.resizeMode = 'preserve-ratio';
  scaffolding.editableLists = false;
  scaffolding.setup();
  scaffolding.appendTo($('stage'));
  mark('playerReady');

  // Must be set before the project loads, since it decides how scripts get compiled.
  scaffolding.vm.setCompilerOptions({ enabled: settings.compiler, warpTimer: settings.warpTimer });
  // This game's own username if it has one, else the one from Settings.
  let globalUsername = appSettings.username;
  let username = game.username ?? globalUsername;
  applyLiveSettings(scaffolding, settings, username);

  // Many Scratch games keep their saves in cloud variables; this keeps them on this computer, per game.
  if (settings.cloudSaves) {
    scaffolding.addCloudProvider(new Scaffolding.Cloud.LocalStorageProvider(`flagship:cloud:${id}`));
  }
  scaffolding.setAccentColor(getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#2ee6c8');

  ScaffoldingAddons.run(scaffolding, {
    gamepad: settings.gamepad,
    pointerlock: settings.pointerLock,
    specialCloudBehaviors: false,
    unsafeCloudBehaviors: false, // never let a game run arbitrary JavaScript
    pause: true, // adds vm.setPaused(); the button only shows if the profile's "Pause button" is on
  });

  // Settings edited in the library while this game is open.
  const refresh = async () => {
    const [effective, latest] = await Promise.all([api.getEffectiveSettings(id), api.getGame(id)]);
    username = latest?.username ?? globalUsername;
    applyLiveSettings(scaffolding, effective, username);
  };
  api.onSettingsChanged((s) => { globalUsername = s.username; refresh(); });
  api.onGameSettingsChanged((p) => { if (p.id === id) refresh(); });

  // Progress bar (and the stack of code blocks): TurboWarp counts the game's images and sounds as it gets them ready.
  const stack = createLoadStack($('load-stack'));
  let cheered = false;
  stack(0);
  const bar = $<HTMLDivElement>('load-bar');
  const barFill = $<HTMLDivElement>('load-bar-fill');
  let lastPaint = 0;
  scaffolding.vm.on('ASSET_PROGRESS', (finished: number, total: number) => {
    if (!loadTimes.firstAsset) mark('firstAsset');
    if (total <= 0) return;
    const done = finished >= total;
    if (done) mark('allAssets');
    const now = performance.now();
    if (!done && now - lastPaint < 50) return; // big games fire this hundreds of times
    lastPaint = now;
    bar.hidden = false;
    barFill.style.width = `${(finished / total) * 100}%`;
    stack(finished / total);
    if (done && !cheered) { cheered = true; document.querySelector('.load-mascot')?.replaceWith(mascot('cheer', 'load-mascot')); } // all snapped together!
    loadingText.textContent = done ? 'Starting…' : `Loading images and sounds… ${finished} / ${total}`;
  });
  try {
    loadingText.textContent = 'Reading game…';
    const data = await projectFile;
    mark('fileRead');
    loadingText.textContent = 'Unpacking…';
    await scaffolding.loadProject(data);
    mark('loaded');
    scaffolding.relayout(); // in case the window changed size while loading kept the page busy
    api.loadFinished();
  } catch (error) {
    api.loadFinished();
    return showError("Couldn't load this game. Its file might be damaged, so try re-downloading it from the library.", (error as Error).message);
  }

  let started = false;
  const pausedPanel = $<HTMLDivElement>('paused');
  const pauseButton = $<HTMLButtonElement>('pause');
  const vm = scaffolding.vm;
  (window as any).__flagshipVm = vm; // for debugging in DevTools and the smoke test

  const start = () => {
    if (started) return;
    started = true;
    // Started while fullscreen (e.g. "Start in fullscreen"): the bar goes away and the hint says how to get it back.
    if (isFullscreen) { revealControls(false, 0); showHint(); }
    overlay.hidden = true;
    overlay.classList.remove('solid');
    playButton.hidden = true;
    pauseButton.disabled = false;
    document.removeEventListener('keydown', startKeys);
    scaffolding.start(); // starts the VM and runs "when flag clicked" scripts
    state('running');
    if (hub.isOpen) holdGame(); // it finished loading behind the overlay ("Skip click to play")
  };

  holdGame = () => {
    // The game never sees these keys let go, so let go of them for it (Shift, and anything held while pressing it).
    vm.runtime.ioDevices.keyboard._keysPressed = [];
    vm.postIOData('mouse', { isDown: false });
    if (!started || vm.isPaused()) return; // already paused by the player: stays that way afterwards
    heldByOverlay = true;
    vm.setPaused(true);
  };
  releaseGame = () => {
    if (!heldByOverlay) return;
    heldByOverlay = false;
    vm.setPaused(false);
  };
  stageArea = () => (started ? document.querySelector('#stage canvas')?.getBoundingClientRect() ?? null : null);
  const startKeys = (event: KeyboardEvent) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      start();
    }
  };

  // ----- pause -----
  // The UI follows the VM's own events, so anything that unpauses (like the green flag) updates it too.
  const showPaused = (paused: boolean) => {
    if (paused && heldByOverlay) return state('paused by overlay'); // the overlay is what's on screen
    pausedPanel.hidden = !paused;
    overlay.hidden = !paused;
    pauseButton.classList.toggle('active', paused);
    pauseButton.title = paused ? 'Resume' : 'Pause';
    pauseButton.setAttribute('aria-label', paused ? 'Resume' : 'Pause');
    if (started) state(paused ? 'paused' : 'running');
  };
  vm.runtime.on('RUNTIME_PAUSED', () => showPaused(true));
  vm.runtime.on('RUNTIME_UNPAUSED', () => showPaused(false));
  pauseButton.disabled = true; // nothing to pause until the game starts
  pauseButton.addEventListener('click', () => {
    if (started) vm.setPaused(!vm.isPaused());
  });
  $('resume').addEventListener('click', () => vm.setPaused(false));

  $('flag').addEventListener('click', (event) => {
    // Shift+click toggles turbo mode, like on Scratch (without starting the game).
    if (event.shiftKey) return vm.setTurboMode(!vm.runtime.turboMode);
    if (!started) return start();
    scaffolding.greenFlag(); // also unpauses
  });
  // "⚡ Turbo" shows in the top bar while turbo mode is on; clicking it turns it off.
  const turbo = $<HTMLButtonElement>('turbo');
  const showTurbo = () => { turbo.hidden = !vm.runtime.turboMode; };
  vm.on('TURBO_MODE_ON', showTurbo);
  vm.on('TURBO_MODE_OFF', showTurbo);
  showTurbo();
  turbo.addEventListener('click', () => vm.setTurboMode(false));
  $('stop').addEventListener('click', () => {
    if (vm.isPaused()) vm.setPaused(false); // stopping a paused game shouldn't leave it frozen
    scaffolding.stopAll();
  });

  // Fullscreen top bar: shows while paused, before the game starts, and when the mouse is pushed against the
  // very top edge for a moment. It covers the top of the game, so it stays out of the way of anything the game
  // has up there: just passing near the top doesn't open it, and it hides once the mouse moves off it.
  const controls = document.querySelector<HTMLElement>('.controls')!;
  let hideControls: number | undefined;
  let edgeTimer: number | undefined;
  const revealControls = (show: boolean, delay = 350) => {
    window.clearTimeout(hideControls);
    if (show) document.body.classList.add('show-controls');
    else hideControls = window.setTimeout(() => {
      if (!started || vm.isPaused() || controls.matches(':hover') || controls.contains(document.activeElement)) return;
      document.body.classList.remove('show-controls');
    }, delay);
  };
  document.addEventListener('mousemove', (event) => {
    if (!isFullscreen) return;
    if (document.body.classList.contains('show-controls')) {
      revealControls(event.clientY <= controls.getBoundingClientRect().height + 12);
    } else if (event.clientY <= 2) {
      edgeTimer ??= window.setTimeout(() => { edgeTimer = undefined; revealControls(true); }, 180);
    } else {
      window.clearTimeout(edgeTimer);
      edgeTimer = undefined;
    }
  });
  // Clicking the game puts the bar away straight away.
  $('stage-wrap').addEventListener('pointerdown', () => {
    if (isFullscreen && started && !vm.isPaused()) revealControls(false, 0);
  });
  // When going fullscreen mid-game, say once where the buttons went.
  const hint = $<HTMLDivElement>('fs-hint');
  let hintTimer: number | undefined;
  const showHint = () => {
    hint.hidden = false;
    hint.classList.remove('fade');
    window.clearTimeout(hintTimer);
    hintTimer = window.setTimeout(() => hint.classList.add('fade'), 2600);
  };
  hint.addEventListener('transitionend', () => { if (hint.classList.contains('fade')) hint.hidden = true; });
  vm.runtime.on('RUNTIME_PAUSED', () => { if (!heldByOverlay) revealControls(true); });
  vm.runtime.on('RUNTIME_UNPAUSED', () => revealControls(false));
  gameReady = true;
  // Scaffolding only re-measures on window resize; fullscreen changes need a nudge.
  window.addEventListener('flagship-fullscreen', () => {
    revealControls(isFullscreen && (!started || vm.isPaused()), 0);
    if (!isFullscreen) { document.body.classList.remove('show-controls'); hint.hidden = true; }
    else if (started && !vm.isPaused()) showHint();
    scaffolding.relayout();
  });

  // Last, once everything above is hooked up.
  if (settings.autoplay) {
    start();
  } else {
    // Browsers only allow sound after a click, so wait for one before starting, like Scratch does.
    state('ready');
    loading.hidden = true;
    overlay.classList.remove('solid'); // the game's first frame shows, dimmed, behind Click to play
    playButton.hidden = false;
    playButton.addEventListener('click', start, { once: true });
    document.addEventListener('keydown', startKeys); // Enter/Space also start, without a focus box
  }
}

main().catch((error) => showError('Something went wrong while starting this game.', (error as Error).message));
