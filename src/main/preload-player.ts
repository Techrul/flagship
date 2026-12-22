// The game window's bridge to the rest of the app: only what the player needs (its own game, settings,
// fullscreen and theme). The library has the full bridge (preload.ts). The main process also refuses
// library-only requests from game windows (see guardIpc in main.ts), so this is one of two locks.
import { contextBridge, ipcRenderer } from 'electron';

const on = (channel: string) => (callback: (payload: any) => void) => {
  ipcRenderer.on(channel, (_event, payload) => callback(payload));
};

contextBridge.exposeInMainWorld('flagship', {
  getGame: (id: string) => ipcRenderer.invoke('game:get', id),
  getProject: (id: string) => ipcRenderer.invoke('game:project', id),
  getEffectiveSettings: (id: string) => ipcRenderer.invoke('game:effective-settings', id),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  reportAccent: (color: string) => ipcRenderer.send('theme:accent', color),
  loadFinished: () => ipcRenderer.send('player:loaded'),
  toggleFullscreen: () => ipcRenderer.send('player:toggle-fullscreen'),
  isFullscreen: () => ipcRenderer.invoke('player:is-fullscreen'),
  onFullscreenChanged: on('player:fullscreen-changed'),
  onFullscreenPending: on('player:fullscreen-pending'),
  // Notes and screenshots of a game (from a game window: only its own).
  listNotes: (id: string) => ipcRenderer.invoke('notes:list', id),
  saveNote: (id: string, note: unknown) => ipcRenderer.invoke('notes:save', id, note),
  deleteNote: (id: string, noteId: string) => ipcRenderer.invoke('notes:delete', id, noteId),
  onNotesChanged: on('notes:changed'),
  listScreenshots: (id: string) => ipcRenderer.invoke('shots:list', id),
  deleteScreenshot: (id: string, file: string) => ipcRenderer.invoke('shots:delete', id, file),
  copyScreenshot: (id: string, file: string) => ipcRenderer.invoke('shots:copy', id, file),
  showScreenshots: (id: string, file?: string) => ipcRenderer.invoke('shots:show', id, file),
  onScreenshotsChanged: on('shots:changed'),
  takeScreenshot: (id: string, area: unknown, covered: boolean) => ipcRenderer.invoke('shots:take', id, area, covered),
  setScreenshotKey: (key: string) => ipcRenderer.invoke('shots:set-key', key),
  setOverlayOpen: (open: boolean) => ipcRenderer.send('player:overlay', open),
  openOnScratch: (id: string) => ipcRenderer.invoke('game:open-on-scratch', id),
  onSettingsChanged: on('settings:changed'),
  onGameSettingsChanged: on('game:settings-changed'),
});
