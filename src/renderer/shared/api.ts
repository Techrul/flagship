// Types for window.flagship (see src/main/preload.ts).
import type { AppSettings, PlayerSettings } from '../../shared/settings';
import type { UpdateCheck } from '../../main/updater';
import type { InstallKind, UninstallPlan, UpdateState } from '../../shared/updates';
import type { StoreAbout, StoreResult } from '../../shared/store';
import type { DownloadItem } from '../../shared/downloads';
import type { MenuStatus } from '../../main/desktop-entry';
import type { CustomThemeInfo } from '../../shared/themes';
import type { Collection } from '../../shared/collections';
import type { Note, Screenshot } from '../../shared/notes';

export interface Game {
  id: string;
  title: string;
  author: string;
  instructions: string;
  description: string;
  projectFile: string;
  hasThumbnail: boolean;
  addedAt: string;
  lastPlayedAt: string | null;
  playtimeSeconds: number;
  notes: string;
  profile: string | null;
  settings: Partial<PlayerSettings>;
  favorite: boolean;
  /** What this game sees as your Scratch username; null = the one in Settings. */
  username: string | null;
  /** Disk space the game takes (project file + thumbnail). */
  sizeBytes: number;
}

export type Result<T> = { ok: true; result: T } | { ok: false; error: string };

export type AddResult = { ok: true; game: Game } | { ok: false; error: string; cancelled?: boolean };

export interface FlagshipApi {
  listGames(): Promise<Game[]>;
  /** Queues a download (hint: title and creator to show until Scratch answers). Resolves when it's done, failed or cancelled. */
  addGame(input: string, profile: string | null, overrides?: Partial<PlayerSettings>, hint?: { title?: string; author?: string }): Promise<AddResult>;
  listDownloads(): Promise<DownloadItem[]>;
  pauseDownload(id: string): Promise<void>;
  resumeDownload(id: string): Promise<void>;
  cancelDownload(id: string): Promise<void>;
  retryDownload(id: string): Promise<void>;
  clearDownloads(): Promise<void>;
  onDownloadsChanged(callback: (items: DownloadItem[]) => void): void;
  setFavorite(id: string, favorite: boolean): Promise<Game | null>;
  openStore(which: 'repo' | 'form'): Promise<void>;
  getStore(force?: boolean): Promise<StoreResult>;
  /** A Store game's instructions and notes from its Scratch page (cached for a day). */
  getStoreAbout(id: string): Promise<StoreAbout>;
  /** A system dialog box (see shared/dialogs.ts). */
  showDialog(options: { kind: 'confirm' | 'error'; message: string; detail: string; confirm: string; danger: boolean }): Promise<boolean>;
  listCollections(): Promise<Collection[]>;
  /** id null makes a new one. `games` is exactly which games are in it. */
  saveCollection(id: string | null, name: string, games: string[]): Promise<Result<Collection>>;
  setInCollection(id: string, gameId: string, inside: boolean): Promise<void>;
  deleteCollection(id: string): Promise<void>;
  removeGame(id: string): Promise<void>;
  playGame(id: string): Promise<void>;
  getGame(id: string): Promise<Game | null>;
  getProject(id: string): Promise<Uint8Array>;
  openOnScratch(id: string): Promise<void>;
  setGameConfig(id: string, config: { profile?: string | null; overrides?: Partial<PlayerSettings>; username?: string | null }): Promise<Game | null>;
  getEffectiveSettings(id: string): Promise<PlayerSettings>;
  getSettings(): Promise<AppSettings>;
  setSettings(patch: Partial<Pick<AppSettings, 'theme' | 'accent' | 'username' | 'defaultProfile' | 'updateChannel' | 'autoDownloadUpdates' | 'librarySort' | 'favoritesFirst' | 'uiScale' | 'themedIcon' | 'libraryScale' | 'customOrder' | 'storeCurator' | 'tourSeen' | 'screenshotKey'>>): Promise<AppSettings>;
  createProfile(name: string, copyFrom: string): Promise<Result<string>>;
  updateProfile(id: string, patch: { name?: string; settings?: Partial<PlayerSettings> }): Promise<Result<AppSettings>>;
  deleteProfile(id: string): Promise<Result<AppSettings>>;
  checkForUpdates(): Promise<Result<UpdateCheck>>;
  applyUpdate(): Promise<Result<{ from: string; to: string } | { opened: true } | { installing: true } | { downloading: true }>>;
  getVersion(): Promise<string>;
  getMenuStatus(): Promise<Result<MenuStatus>>;
  addToMenu(): Promise<Result<MenuStatus>>;
  removeFromMenu(): Promise<Result<MenuStatus>>;
  onUpdateProgress(callback: (stage: string) => void): void;
  getUpdateState(): Promise<UpdateState | null>;
  switchBranch(branch: 'main' | 'beta'): Promise<Result<{ from: string; to: string }>>;
  installKind(): Promise<InstallKind>;
  reportAccent(color: string): void;
  /** Tells the app this game window finished loading (or failed to), so it can save power again in the background. */
  loadFinished(): void;
  /** Like pressing F11: on, off, or cancel a wait for loading. */
  toggleFullscreen(): void;
  isFullscreen(): Promise<boolean>;
  onFullscreenChanged(callback: (on: boolean) => void): void;
  /** Fullscreen was asked for while loading and will happen once the game has loaded (some Linux desktops). */
  onFullscreenPending(callback: (pending: boolean) => void): void;
  downgrade(): Promise<Result<{ mode: 'auto' | 'manual' | 'scoop'; version: string; backup: string; command?: string }>>;
  uninstallPlan(): Promise<UninstallPlan & { dataFolder: string }>;
  uninstall(deleteData: boolean): Promise<Result<null>>;
  showDataFolder(): Promise<string>;
  onUpdateState(callback: (state: UpdateState) => void): void;
  listCustomThemes(): Promise<CustomThemeInfo[]>;
  openThemesFolder(): Promise<void>;
  listNotes(id: string): Promise<Note[]>;
  saveNote(id: string, note: Pick<Note, 'id' | 'title' | 'text'>): Promise<Result<Note>>;
  deleteNote(id: string, noteId: string): Promise<void>;
  /** Another window changed this game's notes. */
  onNotesChanged(callback: (p: { id: string }) => void): void;
  listScreenshots(id: string): Promise<Screenshot[]>;
  deleteScreenshot(id: string, file: string): Promise<void>;
  copyScreenshot(id: string, file: string): Promise<boolean>;
  /** Opens the game's screenshots folder (with one of them selected). */
  showScreenshots(id: string, file?: string): Promise<void>;
  onScreenshotsChanged(callback: (p: { id: string }) => void): void;
  /** Game windows only: saves a picture of this part of the window. */
  /** covered: something was just hidden from in front of the game, so wait until that shows. */
  takeScreenshot(id: string, area: { x: number; y: number; width: number; height: number }, covered: boolean): Promise<Result<Screenshot>>;
  /** Game windows only (the library uses setSettings). */
  setScreenshotKey(key: string): Promise<void>;
  /** Game windows only: tells the app the overlay is open, so Esc closes it instead of leaving fullscreen. */
  setOverlayOpen(open: boolean): void;
  onLibraryChanged(callback: () => void): void;
  onSettingsChanged(callback: (settings: AppSettings) => void): void;
  onGameSettingsChanged(callback: (p: { id: string }) => void): void;
}

export const api = (window as unknown as { flagship: FlagshipApi }).flagship;
