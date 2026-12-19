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
  onSettingsChanged: on('settings:changed'),
  onGameSettingsChanged: on('game:settings-changed'),
});
