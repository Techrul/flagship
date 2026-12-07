// The only bridge between the web UI and the rest of the app. Keep it small.
import { contextBridge, ipcRenderer } from 'electron';

const on = (channel: string) => (callback: (payload: any) => void) => {
  ipcRenderer.on(channel, (_event, payload) => callback(payload));
};

contextBridge.exposeInMainWorld('flagship', {
  listGames: () => ipcRenderer.invoke('library:list'),
  addGame: (input: string, profile: string | null, overrides?: unknown) => ipcRenderer.invoke('library:add', input, profile, overrides ?? {}),
  setFavorite: (id: string, favorite: boolean) => ipcRenderer.invoke('library:favorite', id, favorite),
  openStore: (which: 'repo' | 'form') => ipcRenderer.invoke('store:open', which),
  getStore: (force = false) => ipcRenderer.invoke('store:get', force),
  removeGame: (id: string) => ipcRenderer.invoke('library:remove', id),
  playGame: (id: string) => ipcRenderer.invoke('game:play', id),
  getGame: (id: string) => ipcRenderer.invoke('game:get', id),
  getProject: (id: string) => ipcRenderer.invoke('game:project', id),
  openOnScratch: (id: string) => ipcRenderer.invoke('game:open-on-scratch', id),
  setGameConfig: (id: string, config: unknown) => ipcRenderer.invoke('game:set-config', id, config),
  getEffectiveSettings: (id: string) => ipcRenderer.invoke('game:effective-settings', id),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: (patch: unknown) => ipcRenderer.invoke('settings:set', patch),
  createProfile: (name: string, copyFrom: string) => ipcRenderer.invoke('profiles:create', name, copyFrom),
  updateProfile: (id: string, patch: unknown) => ipcRenderer.invoke('profiles:update', id, patch),
  deleteProfile: (id: string) => ipcRenderer.invoke('profiles:delete', id),
  checkForUpdates: () => ipcRenderer.invoke('updates:check'),
  applyUpdate: () => ipcRenderer.invoke('updates:apply'),
  getVersion: () => ipcRenderer.invoke('app:version'),
  getMenuStatus: () => ipcRenderer.invoke('menu:status'),
  addToMenu: () => ipcRenderer.invoke('menu:install'),
  removeFromMenu: () => ipcRenderer.invoke('menu:remove'),
  onUpdateProgress: on('updates:progress'),
  getUpdateState: () => ipcRenderer.invoke('updates:state'),
  switchBranch: (branch: string) => ipcRenderer.invoke('updates:switch-branch', branch),
  installKind: () => ipcRenderer.invoke('updates:install-kind'),
  reportAccent: (color: string) => ipcRenderer.send('theme:accent', color),
  loadFinished: () => ipcRenderer.send('player:loaded'),
  downgrade: () => ipcRenderer.invoke('updates:downgrade'),
  uninstallPlan: () => ipcRenderer.invoke('uninstall:plan'),
  uninstall: (deleteData: boolean) => ipcRenderer.invoke('uninstall:run', deleteData),
  showDataFolder: () => ipcRenderer.invoke('uninstall:show-data'),
  onUpdateState: on('updates:state'),
  listCustomThemes: () => ipcRenderer.invoke('themes:list'),
  openThemesFolder: () => ipcRenderer.invoke('themes:open-folder'),
  onAddProgress: on('library:add-progress'),
  onLibraryChanged: on('library:changed'),
  onSettingsChanged: on('settings:changed'),
  onGameSettingsChanged: on('game:settings-changed'),
});
