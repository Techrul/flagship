import { api } from '../shared/api';
import { applyTheme } from '../shared/theme-runtime';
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

function showError(message: string) {
  state(`error: ${message}`);
  loading.hidden = true;
  playButton.hidden = true;
  errorText.hidden = false;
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
  if (!s.pauseButton && vm.isPaused?.()) vm.setPaused(false);
  (window as any).__flagshipSettings = { ...s, username }; // read by the smoke test
}

// ----- Quit and fullscreen -----
// Hooked up before anything loads, so they work while a game is loading or after it failed to load.
let gameReady = false; // once true, the game's own handlers manage the fullscreen top bar

const toggleFullscreen = () => {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen(); // whole window, so the top bar can slide in
};
$('quit').addEventListener('click', () => window.close());
$('paused-quit').addEventListener('click', () => window.close());
$('fullscreen').addEventListener('click', toggleFullscreen);
document.addEventListener('keydown', (event) => {
  if (event.key === 'F11') {
    event.preventDefault();
    toggleFullscreen();
  }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'w') {
    event.preventDefault();
    window.close();
  }
});
document.addEventListener('fullscreenchange', () => {
  $('fullscreen').textContent = document.fullscreenElement ? '⛶ Exit fullscreen' : '⛶ Fullscreen';
  // Still loading (or failed): keep the top bar visible so Quit stays reachable.
  if (!gameReady) document.body.classList.toggle('show-controls', !!document.fullscreenElement);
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
  let username = appSettings.username;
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
  const refresh = async () => applyLiveSettings(scaffolding, await api.getEffectiveSettings(id), username);
  api.onSettingsChanged((s) => { username = s.username; refresh(); });
  api.onGameSettingsChanged((p) => { if (p.id === id) refresh(); });

  // Progress bar: TurboWarp counts the game's images and sounds as it gets them ready.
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
    loadingText.textContent = done ? 'Starting…' : `Loading images and sounds… ${finished} / ${total}`;
  });
  try {
    loadingText.textContent = 'Reading game…';
    const data = await projectFile;
    mark('fileRead');
    loadingText.textContent = 'Unpacking…';
    await scaffolding.loadProject(data);
    mark('loaded');
    api.loadFinished();
  } catch (error) {
    api.loadFinished();
    return showError(`Couldn't load this game: ${(error as Error).message}. Try re-downloading it from the library.`);
  }

  let started = false;
  const pausedPanel = $<HTMLDivElement>('paused');
  const pauseButton = $<HTMLButtonElement>('pause');
  const vm = scaffolding.vm;
  (window as any).__flagshipVm = vm; // for debugging in DevTools and the smoke test

  const start = () => {
    if (started) return;
    started = true;
    overlay.hidden = true;
    overlay.classList.remove('solid');
    playButton.hidden = true;
    pauseButton.disabled = false;
    document.removeEventListener('keydown', startKeys);
    scaffolding.start(); // starts the VM and runs "when flag clicked" scripts
    state('running');
  };
  const startKeys = (event: KeyboardEvent) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      start();
    }
  };

  // ----- pause -----
  // The UI follows the VM's own events, so anything that unpauses (like the green flag) updates it too.
  const showPaused = (paused: boolean) => {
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

  // Fullscreen top bar: shows near the top edge, while paused, and before the game starts.
  let hideControls: number | undefined;
  const revealControls = (show: boolean) => {
    window.clearTimeout(hideControls);
    if (show) document.body.classList.add('show-controls');
    else hideControls = window.setTimeout(() => {
      if (!started || vm.isPaused() || document.querySelector('.controls:hover')) return;
      document.body.classList.remove('show-controls');
    }, 900);
  };
  document.addEventListener('mousemove', (event) => {
    if (document.fullscreenElement) revealControls(event.clientY < 56 || !!document.querySelector('.controls:hover'));
  });
  vm.runtime.on('RUNTIME_PAUSED', () => revealControls(true));
  vm.runtime.on('RUNTIME_UNPAUSED', () => revealControls(false));
  gameReady = true;
  // Scaffolding only re-measures on window resize; fullscreen changes need a nudge.
  document.addEventListener('fullscreenchange', () => {
    revealControls(!!document.fullscreenElement && (!started || vm.isPaused()));
    if (!document.fullscreenElement) document.body.classList.remove('show-controls');
    scaffolding.relayout();
  });
}

main().catch((error) => showError(`Something went wrong: ${(error as Error).message}`));
