'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('cloudBox', {
  getInitialState: () => ipcRenderer.invoke('app:get-state'),
  launchGame: (gameId) => ipcRenderer.invoke('game:launch', gameId),
  focusGame: (gameId) => ipcRenderer.invoke('game:focus', gameId),
  closeGame: (gameId, force = false) => ipcRenderer.invoke('game:close', { gameId, force }),
  reloadGame: (gameId, ignoreCache = false) =>
    ipcRenderer.invoke('game:reload', { gameId, ignoreCache }),
  toggleMute: (gameId) => ipcRenderer.invoke('game:toggle-mute', gameId),
  toggleAlwaysOnTop: (gameId) => ipcRenderer.invoke('game:toggle-always-on-top', gameId),
  toggleFocusMode: (gameId) => ipcRenderer.invoke('game:toggle-focus-mode', gameId),
  toggleFullScreen: (gameId) => ipcRenderer.invoke('game:toggle-fullscreen', gameId),
  resizeGameWindow: (gameId, preset) => ipcRenderer.invoke('game:resize-preset', { gameId, preset }),
  resetZoom: (gameId) => ipcRenderer.invoke('game:reset-zoom', gameId),
  updateGameSettings: (gameId, patch) =>
    ipcRenderer.invoke('settings:update-game', { gameId, patch }),
  updateGlobalSettings: (patch) => ipcRenderer.invoke('settings:update-global', patch),
  clearGameCache: (gameId) => ipcRenderer.invoke('session:clear-cache', gameId),
  resetGameLogin: (gameId) => ipcRenderer.invoke('session:reset-login', gameId),
  getDiagnostics: () => ipcRenderer.invoke('diagnostics:get'),
  openDataFolder: () => ipcRenderer.invoke('diagnostics:open-data-dir'),
  openDiagnosticsLog: () => ipcRenderer.invoke('diagnostics:open-log'),
  onStateUpdated: (listener) => {
    const handler = (_event, state) => listener(state);
    ipcRenderer.on('state:updated', handler);
    return () => ipcRenderer.removeListener('state:updated', handler);
  }
});
