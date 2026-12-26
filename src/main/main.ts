import { app, BrowserWindow, clipboard, ClipboardItem, dialog, ipcMain, nativeImage, net, protocol, session, shell } from 'electron';
import * as path from 'node:path';
import * as fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { Library } from './library';
import { downloadProject, downloadThumbnail, fetchMetadata, parseProjectInput, ScratchError, setDownloadsPaused } from './scratch';
import { DownloadManager } from './downloads';
import { runSmokeTest } from './smoke';
import { SettingsStore } from './settings-store';
import { CustomThemes } from './custom-themes';
import { scoopSwitch, scoopUpdate } from '../shared/scoop';
import { UI_SCALES, effectiveChannel, effectiveSettings, resolveProfile } from '../shared/settings';
import { Updater, UpdateError, checkReleases, ReleaseCheck } from './updater';
import { AutoUpdater, InstallInfo, currentInstall } from './auto-update';
import { DesktopEntry } from './desktop-entry';
import { performUninstall, uninstallPlan } from './uninstall';
import { backupData, canGoBackTo } from './downgrade';
import { Rgb, parseColor, themedIcon } from './theme-icon';
import { STORE_ADD_FORM, STORE_REPO } from '../shared/store-entry';
import { StoreClient } from './store';
import { deviceWords, installPermissions } from './permissions';
import { CollectionsStore } from './collections';
import { NotesStore } from './notes';
import { Screenshots } from './screenshots';

// Serves cached thumbnails to the UI as flagship-media://thumb/<id>
protocol.registerSchemesAsPrivileged([
  { scheme: 'flagship-media', privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

const RENDERER_DIR = path.join(__dirname, '..', 'renderer');
let library: Library;
let settings: SettingsStore;
let customThemes: CustomThemes;
let store: StoreClient;
let downloads: DownloadManager;
let updater: Updater;
let desktopEntry: DesktopEntry;
const ICON = path.join(app.getAppPath(), 'assets', 'icon.png');

// Windows groups taskbar windows by this id; it must match the Start Menu shortcut.
if (process.platform === 'win32') app.setAppUserModelId('com.techrul.flagship');
let updating = false;
let install: InstallInfo;
let autoUpdate: AutoUpdater | null = null;
const channel = () => effectiveChannel(settings.get().updateChannel, app.getVersion()); // set for appimage / nsis / system installs
let collections: CollectionsStore;
let notes: NotesStore;
let screenshots: Screenshots;
let libraryWindow: BrowserWindow | null = null;
const playerWindows = new Map<string, BrowserWindow>();

// KDE Plasma (and other desktops) on Wayland: a game window that goes fullscreen while a big game is loading
// can stay laid out at its old size until loading ends. There, a fullscreen request during loading waits
// for the game to finish loading, then happens. "Start in fullscreen" opens fullscreen from the start, so it
// never needs this. Elsewhere fullscreen is instant.
const deferFullscreenWhileLoading =
  (process.platform === 'linux' && (process.env.XDG_SESSION_TYPE === 'wayland' || !!process.env.WAYLAND_DISPLAY)) ||
  !!process.env.FLAGSHIP_DEFER_FULLSCREEN; // lets the smoke test try it anywhere
const overlayOpen = new WeakSet<BrowserWindow>(); // game windows showing the overlay (Shift+Tab)
const playerLoad = new WeakMap<BrowserWindow, { loaded: boolean; pending: boolean }>();

function setPending(win: BrowserWindow, pending: boolean): void {
  const state = playerLoad.get(win);
  if (!state || state.pending === pending) return;
  state.pending = pending;
  if (!win.isDestroyed()) win.webContents.send('player:fullscreen-pending', pending);
}

/** F11 and the Fullscreen button: on, off, or (while it's waiting for loading) cancel the wait. */
function togglePlayerFullscreen(win: BrowserWindow): void {
  setPlayerFullscreen(win, !win.isFullScreen() && !playerLoad.get(win)?.pending);
}

/** Fullscreen on or off for a game window, waiting until the game has loaded where that's needed. */
function setPlayerFullscreen(win: BrowserWindow, on: boolean): void {
  const state = playerLoad.get(win);
  if (on && deferFullscreenWhileLoading && state && !state.loaded && !win.isFullScreen()) return setPending(win, true);
  setPending(win, false);
  win.setFullScreen(on);
}

/** How the Store downloads. Smoke test only: a local sample Store (FLAGSHIP_STORE_FIXTURE folder) instead of GitHub. */
function storeFetch(): ConstructorParameters<typeof StoreClient>[1] {
  const fixture = process.env.FLAGSHIP_SMOKE && process.env.FLAGSHIP_STORE_FIXTURE;
  if (!fixture) return (url, init) => net.fetch(url, init);
  return async (url) => {
    const thumb = /\/project\/(\d+)_480x360\.png$/.exec(url);
    const about = /api\.scratch\.mit\.edu\/projects\/(\d+)$/.exec(url);
    if (about) {
      const aboutFile = path.join(fixture, 'about', `${about[1]}.json`);
      return fs.existsSync(aboutFile) ? new Response(fs.readFileSync(aboutFile)) : new Response('', { status: 404 });
    }
    const file = thumb ? path.join(fixture, 'thumbs', `${thumb[1]}.png`) : path.join(fixture, 'store.json');
    if (!fs.existsSync(file)) return new Response('', { status: 404 });
    return new Response(fs.readFileSync(file));
  };
}

// ----- app icon that follows the theme -----
let iconAccent: Rgb | null = null; // reported by the windows once the theme is applied
let iconCache: { key: string; image: Electron.NativeImage } | null = null;

function currentIcon(): Electron.NativeImage | string {
  if (!settings.get().themedIcon || !iconAccent) return ICON;
  const key = iconAccent.join(',');
  if (iconCache?.key !== key) {
    try {
      iconCache = { key, image: themedIcon(ICON, iconAccent) };
    } catch {
      return ICON;
    }
  }
  return iconCache.image;
}

function refreshIcons(): void {
  const icon = currentIcon();
  const image = typeof icon === 'string' ? nativeImage.createFromPath(icon) : icon;
  for (const win of BrowserWindow.getAllWindows()) win.setIcon(image);
  if (process.platform === 'darwin') app.dock?.setIcon(image);
  if (process.platform === 'linux') themeMenuIcon(typeof icon === 'string' ? null : icon);
}

/** Linux: a theme-coloured icon file for Flagship's own app menu entry (named by colour so KDE notices). */
function themeMenuIcon(image: Electron.NativeImage | null): void {
  if (!desktopEntry) return;
  try {
    const dir = path.join(app.getPath('userData'), 'icons');
    const name = image && iconAccent ? `flagship-${iconAccent.map((c) => c.toString(16).padStart(2, '0')).join('')}.png` : null;
    fs.mkdirSync(dir, { recursive: true });
    for (const old of fs.readdirSync(dir)) if (old !== name) fs.rmSync(path.join(dir, old), { force: true });
    if (image && name) fs.writeFileSync(path.join(dir, name), image.toPNG());
    desktopEntry.useIcon(name ? path.join(dir, name) : null);
  } catch {
    // The menu just keeps the normal icon.
  }
}

function createLibraryWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1200,
    height: 780,
    minWidth: 720,
    minHeight: 480,
    backgroundColor: '#000000',
    title: 'Flagship',
    icon: currentIcon(),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      spellcheck: false, // Chromium's spell checker downloads dictionaries from Google; game titles and links don't need it
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.loadFile(path.join(RENDERER_DIR, 'library', 'index.html'));
  // Links in game descriptions etc. open in the real browser, never inside Flagship.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.on('closed', () => { libraryWindow = null; });

  // Interface size: a saved setting applied as the window's zoom. Ctrl +/−/0 and Ctrl+scroll change the
  // setting (instead of Chromium's own zoom, which wouldn't be remembered).
  const applyScale = () => win.webContents.setZoomFactor(settings.get().uiScale);
  win.webContents.on('did-finish-load', applyScale);
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || !(input.control || input.meta) || input.alt) return;
    const step = input.key === '=' || input.key === '+' ? 1 : input.key === '-' || input.key === '_' ? -1 : input.key === '0' ? 0 : null;
    if (step === null) return;
    event.preventDefault();
    stepScale(step);
  });
  win.webContents.on('zoom-changed', (_event, direction) => stepScale(direction === 'in' ? 1 : -1));
  return win;
}

/** One step bigger (1), smaller (-1) or back to 100% (0). */
function stepScale(step: 1 | -1 | 0): void {
  const current = settings.get().uiScale;
  const next = step === 0 ? 1
    : step > 0 ? UI_SCALES.find((s) => s > current + 0.001) ?? current
    : [...UI_SCALES].reverse().find((s) => s < current - 0.001) ?? current;
  if (next !== current) broadcast('settings:changed', settings.update({ uiScale: next }));
  libraryWindow?.webContents.setZoomFactor(settings.get().uiScale);
}

// ---- Who may ask for what ----
// Game windows get a small bridge (preload-player.ts), and on top of that the main process only answers them on
// these channels, and only about their own game. Everything else is for the library window alone, so even if
// something inside a game page escaped Scratch's rules, it couldn't remove games, change settings or uninstall.
const GAME_WINDOW_CHANNELS = new Set([
  'game:get', 'game:project', 'game:effective-settings', 'settings:get', 'theme:accent',
  'player:loaded', 'player:toggle-fullscreen', 'player:is-fullscreen', 'player:overlay', 'game:open-on-scratch',
  'notes:list', 'notes:save', 'notes:delete',
  'shots:list', 'shots:take', 'shots:delete', 'shots:copy', 'shots:show', 'shots:set-key',
]);
const GAME_SCOPED = new Set([
  'game:get', 'game:project', 'game:effective-settings', 'game:open-on-scratch',
  'notes:list', 'notes:save', 'notes:delete',
  'shots:list', 'shots:take', 'shots:delete', 'shots:copy', 'shots:show',
]);

function gameIdOf(sender: Electron.WebContents): string | null {
  for (const [id, win] of playerWindows) if (!win.isDestroyed() && win.webContents === sender) return id;
  return null;
}

/** Throws (or, for one-way messages, says no) unless this window may use this channel with these arguments. */
function allowed(sender: Electron.WebContents, channel: string, args: unknown[]): boolean {
  if (libraryWindow && !libraryWindow.isDestroyed() && sender === libraryWindow.webContents) return true;
  const gameId = gameIdOf(sender);
  if (gameId === null || !GAME_WINDOW_CHANNELS.has(channel)) return false;
  return !GAME_SCOPED.has(channel) || String(args[0]) === gameId;
}

function handle(channel: string, listener: (event: Electron.IpcMainInvokeEvent, ...args: any[]) => unknown): void {
  ipcMain.handle(channel, (event, ...args) => {
    if (!allowed(event.sender, channel, args)) throw new Error(`"${channel}" isn't available to this window`);
    return listener(event, ...args);
  });
}

function listen(channel: string, listener: (event: Electron.IpcMainEvent, ...args: any[]) => void): void {
  ipcMain.on(channel, (event, ...args) => {
    if (allowed(event.sender, channel, args)) listener(event, ...args);
  });
}

/** A picture of part of a window. If the system never hands one over, that's an error instead of waiting forever. */
async function capture(contents: Electron.WebContents, area: Electron.Rectangle): Promise<Electron.NativeImage> {
  let timer: NodeJS.Timeout | undefined;
  const tooLong = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error("your system didn't hand over the picture in time.")), 5000);
  });
  try { return await Promise.race([contents.capturePage(area), tooLong]); } finally { clearTimeout(timer); }
}

/** Waits until captures show the page as it is now. A capture can hand back a frame from a moment ago, which would
 *  put the overlay that was just hidden into the picture. So a tiny marker is shown until a capture has it, then
 *  taken away until a capture doesn't: every capture after that is newer than the hiding. */
async function freshFrame(contents: Electron.WebContents, x: number, y: number, zoom: number): Promise<void> {
  const seen = async (): Promise<boolean> => {
    const pixels = (await capture(contents, { x, y, width: 4, height: 4 })).toBitmap(); // BGRA
    const near = (i: number, value: number) => Math.abs((pixels[i] ?? 0) - value) < 24;
    return near(0, 254) && near(1, 1) && near(2, 253);
  };
  const until = async (wanted: boolean) => {
    const giveUp = Date.now() + 3000; // a stuck picture shouldn't mean no picture
    while (Date.now() < giveUp && (await seen()) !== wanted) await new Promise((done) => { setTimeout(done, 10); });
  };
  const marker = await contents.insertCSS(`html::after { content: '' !important; position: fixed !important; z-index: 2147483647 !important; left: ${x / zoom - 1}px !important; top: ${y / zoom - 1}px !important; width: 8px !important; height: 8px !important; background: rgb(253, 1, 254) !important; }`);
  try { await until(true); } finally { await contents.removeInsertedCSS(marker); }
  await until(false);
}

function openPlayer(id: string): BrowserWindow {
  const game = library.get(id);
  if (!game) throw new Error(`Game ${id} is not in the library`);

  const existing = playerWindows.get(id);
  if (existing && !existing.isDestroyed()) {
    existing.focus();
    return existing;
  }

  // "Start in fullscreen" opens the window fullscreen from the start, so it never resizes mid-load.
  const startFullscreen = effectiveSettings(resolveProfile(settings.get(), game.profile).settings, game.settings).startFullscreen;
  const win = new BrowserWindow({
    width: 960,
    height: 760,
    fullscreen: startFullscreen,
    backgroundColor: '#000000',
    title: game.title,
    icon: currentIcon(),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload-player.js'),
      contextIsolation: true,
      spellcheck: false, // Chromium's spell checker downloads dictionaries from Google; game titles and links don't need it
      nodeIntegration: false,
      sandbox: true,
      // Keep loading at full speed even if the window is in the background; turned back on once loaded.
      backgroundThrottling: false,
    },
  });
  // fswait: this desktop makes fullscreen wait for loading (see deferFullscreenWhileLoading), so the page's note can show at once.
  win.loadFile(path.join(RENDERER_DIR, 'player', 'player.html'), { query: { id, ...(deferFullscreenWhileLoading ? { fswait: '1' } : {}) } });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  // ----- Quitting must always work, even if the game's page is busy or frozen -----
  // A frozen page can't run its own Quit button, so closing is backed up from here.
  let forceTimer: NodeJS.Timeout | undefined;
  win.on('close', () => {
    // The window's X, Quit and Ctrl+W all end up here. If the page doesn't let go quickly, force it.
    if (!forceTimer) forceTimer = setTimeout(() => { if (!win.isDestroyed()) win.destroy(); }, 1500);
  });
  win.webContents.on('before-input-event', (event, input) => {
    // Ctrl+W / Cmd+W is handled here, before the page, so it works even when the page can't respond.
    if (input.type === 'keyDown' && (input.control || input.meta) && !input.alt && input.key.toLowerCase() === 'w') {
      event.preventDefault();
      win.close();
    }
    // Same for F11 (fullscreen on/off, or cancel a waiting one), and Esc leaves fullscreen. Esc still reaches the game too.
    // F11 also reaches the page (it does nothing there by default), so the "going fullscreen once it's loaded" note
    // can flip the moment the key is pressed, even while loading keeps the page slow to hear from main.
    if (input.type === 'keyDown' && input.key === 'F11' && !input.isAutoRepeat) togglePlayerFullscreen(win);
    // With the overlay open, Esc closes that instead (the page does it).
    if (input.type === 'keyDown' && input.key === 'Escape' && !overlayOpen.has(win) && (win.isFullScreen() || playerLoad.get(win)?.pending)) setPlayerFullscreen(win, false);
  });
  const tellFullscreen = () => { if (!win.isDestroyed()) win.webContents.send('player:fullscreen-changed', win.isFullScreen()); };
  win.on('enter-full-screen', tellFullscreen);
  win.on('leave-full-screen', tellFullscreen);
  let askingAboutHang = false;
  win.on('unresponsive', async () => {
    if (askingAboutHang || win.isDestroyed()) return;
    askingAboutHang = true;
    const { response } = await dialog.showMessageBox(win, {
      type: 'warning',
      buttons: ['Quit game', 'Wait'],
      defaultId: 0,
      cancelId: 1,
      title: 'Not responding',
      message: `${game.title} isn't responding`,
      detail: "Big games can take a while to load. You can wait, or quit it (your other games and the library aren't affected).",
    });
    askingAboutHang = false;
    if (response === 0 && !win.isDestroyed()) win.destroy();
  });

  // Playtime = how long the player window was open.
  const openedAt = Date.now();
  playerWindows.set(id, win);
  playerLoad.set(win, { loaded: false, pending: false });
  win.on('closed', () => {
    clearTimeout(forceTimer);
    playerWindows.delete(id);
    library.recordSession(id, (Date.now() - openedAt) / 1000);
    libraryWindow?.webContents.send('library:changed');
  });
  return win;
}

// ----- Fake downloads, for the UI smoke test only (it can't reach Scratch) -----
const fakeDownloads = !!process.env.FLAGSHIP_SMOKE && !!process.env.FLAGSHIP_FAKE_DOWNLOADS;
let fakePaused = false;
async function fakeLookUp(id: string) {
  return { id, title: `Test game ${id}`, author: 'tester', instructions: '', description: '', thumbnailUrl: '' };
}
async function fakeDownload(onProgress: (f: number) => void, signal: AbortSignal, onBytes: (n: number) => void): Promise<{ data: Uint8Array; type: string }> {
  for (let step = 1; step <= 40; ) {
    if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');
    await new Promise((r) => setTimeout(r, 100));
    if (fakePaused) continue; // paused: no progress
    onBytes(150_000 + Math.round(Math.random() * 50_000)); // ~1.75 MB/s
    onProgress(step / 40);
    step++;
  }
  return { data: new Uint8Array(fs.readFileSync(process.env.FLAGSHIP_FAKE_DOWNLOADS!)), type: 'sb3' };
}

function registerIpc(): void {
  // Sizes are measured fresh each time (a handful of files per game), so they're never out of date.
  handle('library:list', () => library.list().map((g) => ({ ...g, sizeBytes: library.sizeOf(g.id) })));

  handle('library:add', async (_event, input: string, profile: string | null = null, overrides: unknown = {}, hint: unknown = {}) => {
    const id = parseProjectInput(String(input));
    if (!id) {
      return { ok: false, error: "That doesn't look like a Scratch project link or ID." };
    }
    const h = hint && typeof hint === 'object' ? (hint as Record<string, unknown>) : {};
    const text = (v: unknown) => (typeof v === 'string' ? v.slice(0, 120) : undefined);
    return downloads.enqueue(id, typeof profile === 'string' ? profile : null, overrides, { title: text(h.title), author: text(h.author) });
  });

  // ----- the Downloads page -----
  handle('downloads:list', () => downloads.list());
  handle('downloads:pause', (_event, id: unknown) => downloads.pause(String(id)));
  handle('downloads:resume', (_event, id: unknown) => downloads.resume(String(id)));
  handle('downloads:cancel', (_event, id: unknown) => downloads.cancel(String(id)));
  handle('downloads:clear', () => downloads.clearFinished());
  handle('downloads:retry', (_event, id: unknown) => { void downloads.retry(String(id)); });

  // Store curator tools: opens the Store repo or its Add to Store form. Fixed addresses, so nothing else can be opened this way.
  handle('store:get', (_event, force: unknown) => store.get(force === true));
  handle('store:about', (_event, id: unknown) => store.about(String(id)));
  handle('store:open', (_event, which: unknown) => shell.openExternal(which === 'form' ? STORE_ADD_FORM : STORE_REPO));

  handle('library:favorite', (_event, id: string, favorite: boolean) => {
    const game = library.setFavorite(String(id), favorite === true);
    libraryWindow?.webContents.send('library:changed');
    return game ?? null;
  });

  handle('library:remove', (_event, id: string) => {
    playerWindows.get(id)?.close();
    library.remove(String(id));
    collections.forgetGame(String(id));
  });

  handle('collections:list', () => collections.list());
  handle('collections:save', (_event, id: unknown, name: unknown, games: unknown) => {
    try {
      const saved = collections.put(id, name, games);
      libraryWindow?.webContents.send('library:changed');
      return { ok: true, result: saved };
    } catch (error) {
      return { ok: false, error: (error as Error).message };
    }
  });
  handle('collections:set-game', (_event, id: unknown, gameId: unknown, inside: unknown) => {
    collections.setGame(id, String(gameId), inside === true);
    libraryWindow?.webContents.send('library:changed');
  });
  handle('collections:delete', (_event, id: unknown) => {
    collections.remove(id);
    libraryWindow?.webContents.send('library:changed');
  });

  handle('game:play', (_event, id: string) => { openPlayer(String(id)); });

  handle('game:get', (_event, id: string) => {
    const game = library.get(String(id));
    return game ? { ...game, sizeBytes: library.sizeOf(game.id) } : null;
  });

  // ----- notes and screenshots (the overlay, and the library's "Notes & screenshots") -----
  // Other windows showing the same game's notes hear about changes; the one that made them already knows.
  const tellOthers = (sender: Electron.WebContents, channel: string, id: string) => {
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed() && win.webContents !== sender) win.webContents.send(channel, { id });
    }
  };
  handle('notes:list', (_event, id: string) => notes.list(String(id)));
  handle('notes:save', (event, id: string, note: unknown) => {
    try {
      const saved = notes.save(String(id), note);
      tellOthers(event.sender, 'notes:changed', String(id));
      return { ok: true, result: saved };
    } catch (error) {
      return { ok: false, error: (error as Error).message };
    }
  });
  handle('notes:delete', (event, id: string, noteId: unknown) => {
    notes.remove(String(id), noteId);
    tellOthers(event.sender, 'notes:changed', String(id));
  });
  handle('shots:list', (_event, id: string) => screenshots.list(String(id)));
  handle('shots:take', async (event, id: string, area: any, covered: unknown) => {
    try {
      const win = playerWindowOf(event.sender);
      if (!win) throw new Error('Screenshots are taken from a game window.');
      // The page's measurements are in its own pixels, so its zoom has to be counted in. The page keeps them inside
      // itself: the window's own idea of its size can be out of date in fullscreen.
      const zoom = event.sender.getZoomFactor();
      const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(Math.max(0, Math.round(v * zoom)), 16384) : 0);
      const [x, y, width, height] = [num(area?.x), num(area?.y), num(area?.width), num(area?.height)];
      if (width < 1 || height < 1) throw new Error("There's nothing to take a picture of yet.");
      if (covered) await freshFrame(event.sender, x, y, zoom);
      const image = await capture(event.sender, { x, y, width, height });
      if (image.isEmpty()) throw new Error('The picture came out empty. Try again.');
      const shot = screenshots.save(String(id), image.toPNG());
      tellOthers(event.sender, 'shots:changed', String(id));
      return { ok: true, result: shot };
    } catch (error) {
      return { ok: false, error: (error as Error).message };
    }
  });
  // The one setting a game window may change, because the overlay lets you pick the key right there.
  handle('shots:set-key', (_event, key: unknown) => {
    broadcast('settings:changed', settings.update({ screenshotKey: String(key) }));
  });
  handle('shots:delete', (event, id: string, file: unknown) => {
    screenshots.remove(String(id), file);
    tellOthers(event.sender, 'shots:changed', String(id));
  });
  handle('shots:copy', async (_event, id: string, file: unknown) => {
    const full = screenshots.resolve(String(id), file);
    if (!full) return false;
    await clipboard.write([new ClipboardItem({ 'image/png': new Blob([fs.readFileSync(full)], { type: 'image/png' }) })]);
    return true;
  });
  handle('shots:show', async (_event, id: string, file: unknown) => {
    const full = screenshots.resolve(String(id), file);
    if (full) return shell.showItemInFolder(full);
    const dir = screenshots.dir(String(id));
    fs.mkdirSync(dir, { recursive: true });
    await shell.openPath(dir);
  });

  // The player asks for its project file; it comes back as raw bytes.
  handle('game:project', (_event, id: string) => library.readProjectAsync(String(id)));

  // ----- settings -----
  handle('settings:get', () => settings.get());

  // A game finished loading (or failed to): background windows can be slowed down again to save power.
  // Fullscreen is the window's own (like F11 in any app), not the page's: on some Linux desktops the page's
  // fullscreen left a big game laid out at the old window size while it was busy loading.
  const playerWindowOf = (sender: Electron.WebContents) => {
    const win = BrowserWindow.fromWebContents(sender);
    return win && [...playerWindows.values()].includes(win) ? win : null;
  };
  listen('player:toggle-fullscreen', (event) => {
    const win = playerWindowOf(event.sender);
    if (win) togglePlayerFullscreen(win);
  });
  listen('player:overlay', (event, open: unknown) => {
    const win = playerWindowOf(event.sender);
    if (win) { if (open === true) overlayOpen.add(win); else overlayOpen.delete(win); }
  });
  handle('player:is-fullscreen', (event) => playerWindowOf(event.sender)?.isFullScreen() ?? false);
  listen('player:loaded', (event) => {
    if (!event.sender.isDestroyed()) event.sender.setBackgroundThrottling(true);
    const win = playerWindowOf(event.sender);
    const state = win && playerLoad.get(win);
    if (win && state && !state.loaded) {
      state.loaded = true;
      if (state.pending) setPlayerFullscreen(win, true); // the F11 pressed while it was loading
    }
  });

  listen('theme:accent', (_event, color: unknown) => {
    const rgb = parseColor(color);
    if (!rgb || rgb.join(',') === iconAccent?.join(',')) return;
    iconAccent = rgb;
    refreshIcons();
    // Smoke test: save each generated icon so it can be looked at.
    const icon = currentIcon();
    if (process.env.FLAGSHIP_SMOKE && typeof icon !== 'string') {
      fs.writeFileSync(path.join(process.env.FLAGSHIP_SMOKE, `icon-${rgb.join('-')}.png`), icon.toPNG());
    }
  });

  handle('settings:set', (_event, patch: unknown) => {
    const before = channel();
    const iconBefore = settings.get().themedIcon;
    const updated = settings.update(patch);
    broadcast('settings:changed', updated);
    libraryWindow?.webContents.setZoomFactor(updated.uiScale);
    if (updated.themedIcon !== iconBefore) refreshIcons();
    autoUpdate?.setAutoDownload(updated.autoDownloadUpdates);
    if (channel() !== before && autoUpdate) {
      autoUpdate.setBeta(channel() === 'beta');
      autoUpdate.check().catch(() => {}); // state arrives via updates:state
    }
    return updated;
  });

  // ----- setting profiles -----
  const profileAction = (fn: () => unknown) => {
    try {
      const result = fn();
      broadcast('settings:changed', settings.get());
      return { ok: true, result };
    } catch (error) {
      return { ok: false, error: (error as Error).message };
    }
  };
  handle('profiles:create', (_event, name: unknown, copyFrom: unknown) =>
    profileAction(() => settings.createProfile(name, copyFrom)));
  handle('profiles:update', (_event, id: unknown, patch: unknown) =>
    profileAction(() => settings.updateProfile(id, patch)));
  handle('profiles:delete', (_event, id: unknown) =>
    profileAction(() => settings.deleteProfile(id)));

  /** config = { profile?: id | null, overrides?: {...} } */
  handle('game:set-config', (_event, id: string, config: any) => {
    const game = library.setConfig(String(id), { profile: config?.profile, overrides: config?.overrides, username: config?.username });
    if (game) broadcast('game:settings-changed', { id: game.id });
    return game ?? null;
  });

  /** The game's profile merged with its overrides: what the player actually uses. */
  handle('game:effective-settings', (_event, id: string) => {
    const game = library.get(String(id));
    return effectiveSettings(resolveProfile(settings.get(), game?.profile).settings, game?.settings);
  });

  // ----- updates -----
  // git clone → git updater · AppImage / Windows installer / .pacman .deb .rpm → electron-updater
  // everything else → check GitHub Releases and say how to update that install.
  let lastReleaseUrl: string | null = null;
  handle('updates:check', async () => {
    try {
      if (autoUpdate) return { ok: true, result: { supported: true, kind: 'auto', state: await autoUpdate.check() } };
      if (install.kind === 'manual') {
        const result = await checkReleases(app.getVersion(), undefined, undefined, channel() === 'beta');
        lastReleaseUrl = result.url;
        const how = install.scoop ? scoopUpdate(install.scoop, channel() === 'beta') : { hint: install.hint };
        return { ok: true, result: { ...result, ...how } };
      }
      return { ok: true, result: await updater.check() };
    } catch (error) {
      return { ok: false, error: error instanceof UpdateError ? error.message : `Update check failed: ${(error as Error).message}` };
    }
  });

  handle('updates:state', () => autoUpdate?.snapshot ?? null);

  // Git clones: the update channel is the branch (main = stable, beta = beta).
  handle('updates:switch-branch', async (event, branch: unknown) => {
    if (install.kind !== 'git') return { ok: false, error: 'Only copies running from git can switch branches.' };
    if (branch !== 'main' && branch !== 'beta') return { ok: false, error: 'Unknown branch.' };
    if (updating) return { ok: false, error: 'An update is already running.' };
    updating = true;
    try {
      const result = await updater.switchBranch(branch, (stage) => event.sender.send('updates:progress', stage));
      event.sender.send('updates:progress', 'Restarting');
      setTimeout(() => { app.relaunch(); app.exit(0); }, 800);
      return { ok: true, result };
    } catch (error) {
      return { ok: false, error: error instanceof UpdateError ? error.message : `Switching failed: ${(error as Error).message}` };
    } finally {
      updating = false;
    }
  });
  handle('updates:install-kind', () => install.kind);

  // "Back to stable now" (beta builds only): back up the data, switch to Stable, install the last stable release.
  handle('updates:downgrade', async () => {
    const current = app.getVersion();
    if (install.kind === 'git') return { ok: false, error: 'Pick Stable under Update channel to switch to the main branch.' };
    if (!current.includes('-')) return { ok: false, error: "You're already on a stable release." };
    let stable: ReleaseCheck;
    try {
      stable = await checkReleases(current, undefined, undefined, false);
    } catch (error) {
      return { ok: false, error: `Couldn't find the last stable release: ${(error as Error).message}` };
    }
    if (!canGoBackTo(stable.latest)) {
      return { ok: false, error: `The last stable release (v${stable.latest}) can't update itself, so going back to it would leave you stuck on it. This works once v0.5.0 is released. If you really need it, it's at ${stable.url}` };
    }
    const backup = backupData(app.getPath('userData'), `before-v${current}-to-v${stable.latest}`);
    broadcast('settings:changed', settings.update({ updateChannel: 'stable' }));

    if (install.scoop) {
      const command = install.scoop === 'flagship-beta' ? scoopSwitch('flagship') : scoopUpdate('flagship', false).command;
      return { ok: true, result: { mode: 'scoop', version: stable.latest, backup, command } };
    }
    if (autoUpdate && install.packageType !== 'rpm') {
      autoUpdate.downgradeToStable().catch(() => {}); // progress arrives via updates:state
      return { ok: true, result: { mode: 'auto', version: stable.latest, backup } };
    }
    // .rpm (dnf/zypper won't install an older package for us), portable copies, Homebrew…: point to it.
    await shell.openExternal(stable.url);
    const rpmArch = process.arch === 'arm64' ? 'aarch64' : 'x86_64';
    const command = install.packageType === 'rpm'
      ? `sudo rpm -Uvh --oldpackage ~/Downloads/Flagship-${stable.latest}-linux-${rpmArch}.rpm`
      : undefined;
    return { ok: true, result: { mode: 'manual', version: stable.latest, backup, command } };
  });

  handle('updates:apply', async (event) => {
    if (updating) return { ok: false, error: 'An update is already running.' };
    if (autoUpdate) {
      // First click downloads (progress via updates:state); once it's downloaded, the next one installs.
      if (autoUpdate.snapshot.phase === 'available') {
        autoUpdate.download();
        return { ok: true, result: { downloading: true } };
      }
      autoUpdate.installNow(); // quits, installs (system packages ask for your password), reopens
      return { ok: true, result: { installing: true } };
    }
    if (install.scoop) {
      await clipboard.writeText(scoopUpdate(install.scoop, channel() === 'beta').command);
      return { ok: true, result: { copied: true } };
    }
    if (install.kind === 'manual') {
      await shell.openExternal(lastReleaseUrl ?? 'https://github.com/Techrul/flagship/releases');
      return { ok: true, result: { opened: true } };
    }
    updating = true;
    try {
      const result = await updater.apply((stage) => event.sender.send('updates:progress', stage));
      event.sender.send('updates:progress', 'Restarting');
      setTimeout(() => { app.relaunch(); app.exit(0); }, 800);
      return { ok: true, result };
    } catch (error) {
      return { ok: false, error: error instanceof UpdateError ? error.message : `Update failed: ${(error as Error).message}` };
    } finally {
      updating = false;
    }
  });

  handle('app:version', () => app.getVersion());

  // The system's own dialog boxes (instead of the browser's confirm/alert), attached to the window that asked.
  handle('dialog:show', async (event, raw: unknown) => {
    const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
    const text = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
    const win = BrowserWindow.fromWebContents(event.sender);
    const confirmLabel = text(r.confirm, 40) || 'OK';
    const options: Electron.MessageBoxOptions = r.kind === 'error'
      ? { type: 'error', buttons: ['OK'], title: 'Flagship', message: text(r.message, 300), detail: text(r.detail, 1000) || undefined }
      : {
        type: r.danger ? 'warning' : 'question',
        buttons: [confirmLabel, 'Cancel'],
        defaultId: r.danger ? 1 : 0, // for anything destructive, Enter means Cancel
        cancelId: 1,
        noLink: true,
        title: 'Flagship',
        message: text(r.message, 300),
        detail: text(r.detail, 1000) || undefined,
      };
    const { response } = win ? await dialog.showMessageBox(win, options) : await dialog.showMessageBox(options);
    return r.kind === 'error' ? true : response === 0;
  });

  // ----- app menu shortcut -----
  const menuAction = (fn: () => unknown) => {
    try {
      return { ok: true, result: fn() };
    } catch (error) {
      return { ok: false, error: `Couldn't change the app menu shortcut: ${(error as Error).message}` };
    }
  };
  // ----- uninstall -----
  const planUninstall = () => {
    const exeDir = path.dirname(process.execPath);
    const self =
      install.kind === 'appimage' ? process.env.APPIMAGE! :
      install.kind === 'nsis' ? path.join(exeDir, 'Uninstall Flagship.exe') :
      install.kind === 'git' ? app.getAppPath() :
      exeDir;
    return { ...uninstallPlan(install, process.platform, self), dataFolder: app.getPath('userData') };
  };
  handle('uninstall:plan', () => planUninstall());
  handle('uninstall:run', async (_event, deleteData: boolean) => {
    autoUpdate?.cancelInstallOnQuit();
    const error = await performUninstall(planUninstall(), Boolean(deleteData), () => desktopEntry.remove());
    return error ? { ok: false, error } : { ok: true, result: null };
  });
  // Testing only: uninstall right away ("keep" or "delete-data").
  if (process.env.FLAGSHIP_UNINSTALL_NOW) {
    performUninstall(planUninstall(), process.env.FLAGSHIP_UNINSTALL_NOW === 'delete-data', () => desktopEntry.remove())
      .then((error) => { if (error) { console.error('[uninstall]', error); app.exit(1); } });
  }
  handle('uninstall:show-data', () => shell.openPath(app.getPath('userData')));

  handle('menu:status', () => menuAction(() => desktopEntry.status()));
  handle('menu:install', () => menuAction(() => desktopEntry.install()));
  handle('menu:remove', () => menuAction(() => desktopEntry.remove()));

  // ----- custom themes -----
  handle('themes:list', () => customThemes.list());
  handle('themes:open-folder', () => shell.openPath(customThemes.dir));

  handle('game:open-on-scratch', (_event, id: string) => {
    if (/^\d+$/.test(String(id))) shell.openExternal(`https://scratch.mit.edu/projects/${id}/`);
  });
}

/** Clones: shortcut runs Electron on the folder. AppImages: shortcut runs the AppImage file.
 *  Installers (exe, deb, rpm, pacman, dmg) add their own menu entry, so the button is hidden. */
function createDesktopEntry(): DesktopEntry {
  if (!app.isPackaged) return DesktopEntry.forClone(app.getAppPath(), process.execPath);
  if (process.platform === 'linux' && process.env.APPIMAGE) {
    // The icon lives inside the AppImage, which the menu can't read, so keep a copy next to the settings.
    const icon = path.join(app.getPath('userData'), 'flagship-icon.png');
    try { fs.writeFileSync(icon, fs.readFileSync(ICON)); } catch { /* menu entry still works without it */ }
    return new DesktopEntry({ exec: process.env.APPIMAGE, args: [], iconPng: icon, iconIco: '' });
  }
  return new DesktopEntry(null);
}

function broadcast(channel: string, payload: unknown): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send(channel, payload);
  }
}

function registerMediaProtocol(): void {
  protocol.handle('flagship-media', (request) => {
    const url = new URL(request.url);
    if (url.host === 'theme') {
      const file = customThemes.resolve(decodeURIComponent(url.pathname.replace(/^\//, '')));
      if (!file) return new Response('', { status: 404, headers: { 'content-type': 'text/css' } });
      return new Response(fs.readFileSync(file), { headers: { 'content-type': 'text/css', 'cache-control': 'no-store' } });
    }
    const id = url.pathname.replace(/^\//, '');
    if (url.host === 'store-thumb') {
      // Store thumbnails: downloaded from Scratch by the main process and cached, so the page itself never
      // loads anything from the internet.
      return store.thumbnail(id).then((file) =>
        file ? net.fetch(pathToFileURL(file).toString()) : new Response('Not found', { status: 404 }));
    }
    if (url.host === 'shot') {
      const [gameId, file] = id.split('/');
      const full = screenshots.resolve(gameId, file);
      return full ? net.fetch(pathToFileURL(full).toString()) : new Response('Not found', { status: 404 });
    }
    if (url.host !== 'thumb' || !/^\d{1,12}$/.test(id)) {
      return new Response('Not found', { status: 404 });
    }
    const file = path.join(library.gameDir(id), 'thumbnail.png');
    if (!fs.existsSync(file)) return new Response('Not found', { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });
}

// No spell checker anywhere, so nothing downloads dictionaries from Google's servers. This has to happen as the
// session is created: by the time the app is ready, Chromium may already have started the download.
app.on('session-created', (created) => {
  created.setSpellCheckerEnabled(false);
  try { created.setSpellCheckerLanguages([]); } catch { /* macOS uses the system spell checker and has no list */ }
});

app.whenReady().then(async () => {
  // Microphone / webcam: a game asks first; everything but mouse lock and fullscreen is refused (permissions.ts).
  installPermissions(session.defaultSession, {
    gameTitle: (contents) => {
      for (const [id, win] of playerWindows) if (!win.isDestroyed() && win.webContents === contents) return library.get(id)?.title ?? 'This game';
      return null;
    },
    ask: async (contents, title, devices) => {
      const what = deviceWords(devices);
      const answer = process.env.FLAGSHIP_SMOKE && process.env.FLAGSHIP_MEDIA_ANSWER; // the smoke test can't click
      if (answer) { console.log(`[smoke] asked: "${title}" wants your ${what} → ${answer}`); return answer === 'allow'; }
      const win = BrowserWindow.fromWebContents(contents);
      const options = {
        type: 'question' as const,
        buttons: ["Don't allow", 'Allow'],
        defaultId: 0,
        cancelId: 0,
        noLink: true,
        message: `"${title}" wants to use your ${what}`,
        detail: `Some Scratch games react to sound (the "loudness" block) or use the webcam (video sensing). If you allow it, it lasts until you close the game.`,
      };
      const { response } = win ? await dialog.showMessageBox(win, options) : await dialog.showMessageBox(options);
      return response === 1;
    },
  });
  library = new Library(path.join(app.getPath('userData'), 'library'));
  collections = new CollectionsStore(path.join(app.getPath('userData'), 'library'), (id) => library.has(id));
  notes = new NotesStore((id) => (library.has(id) ? library.gameDir(id) : null));
  screenshots = new Screenshots(path.join(app.getPath('userData'), 'screenshots'));
  settings = new SettingsStore(app.getPath('userData'));
  customThemes = new CustomThemes(path.join(app.getPath('userData'), 'themes'));
  store = new StoreClient(path.join(app.getPath('userData'), 'store-cache'), storeFetch());

  // Games download one at a time through here (pause / resume / cancel on the Downloads page).
  const friendly = (error: unknown, signal: AbortSignal) =>
    signal.aborted || error instanceof ScratchError ? error : new Error(`Something went wrong: ${(error as Error).message}`);
  downloads = new DownloadManager({
    lookUp: (id, signal) => (fakeDownloads ? fakeLookUp(id) : fetchMetadata(id, signal)).catch((e: unknown) => { throw friendly(e, signal); }),
    download: (id, onProgress, signal, onBytes) => (fakeDownloads ? fakeDownload(onProgress, signal, onBytes) : downloadProject(id, onProgress, signal, onBytes))
      .catch((e: unknown) => { throw friendly(e, signal); }),
    thumbnail: (url) => downloadThumbnail(url),
    save: (meta, project, thumbnail, profile, overrides) => {
      const game = library.add(meta as never, project, thumbnail, profile, overrides);
      libraryWindow?.webContents.send('library:changed'); // also for downloads retried from the Downloads page
      return game;
    },
    setPaused: (paused) => { fakePaused = paused; setDownloadsPaused(paused); },
  }, (items) => libraryWindow?.webContents.send('downloads:changed', items));
  updater = new Updater(app.getAppPath());
  install = currentInstall();
  if (install.kind === 'appimage' || install.kind === 'nsis' || install.kind === 'system') {
    autoUpdate = new AutoUpdater(install, (state) => {
      broadcast('updates:state', state);
      if (state.phase !== 'downloading') console.log('[updater] phase:', state.phase, state.version ?? '');
      // Testing only: quit as soon as an update is downloaded, which triggers the install-on-quit.
      if (process.env.FLAGSHIP_QUIT_WHEN_UPDATE_READY && state.phase === 'ready') app.quit();
    });
  }
  // A beta build follows the beta channel by default. Save that as a real choice, so updating to a stable
  // release (which beats its own betas) doesn't quietly drop you off the beta channel.
  if (settings.get().updateChannel === null && app.getVersion().includes('-')) settings.update({ updateChannel: 'beta' });
  autoUpdate?.setBeta(channel() === 'beta');
  autoUpdate?.setAutoDownload(settings.get().autoDownloadUpdates || Boolean(process.env.FLAGSHIP_QUIT_WHEN_UPDATE_READY));
  // Testing only: run "Back to stable now" against FLAGSHIP_UPDATE_FEED (skips the GitHub lookup and backup).
  if (process.env.FLAGSHIP_DOWNGRADE_NOW && autoUpdate) app.whenReady().then(() => autoUpdate!.downgradeToStable());
  desktopEntry = createDesktopEntry();
  registerIpc();
  registerMediaProtocol();
  libraryWindow = createLibraryWindow();

  if (process.env.FLAGSHIP_SMOKE) {
    try {
      await runSmokeTest({ library, libraryWindow, openPlayer, outDir: process.env.FLAGSHIP_SMOKE });
    } catch (error) {
      console.log('[smoke] FAILED:', error);
      process.exitCode = 1;
    }
    app.quit();
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) libraryWindow = createLibraryWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
