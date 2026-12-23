'use strict';

const path = require('node:path');
const {
  app,
  BrowserWindow,
  Menu,
  ipcMain,
  powerSaveBlocker,
  shell
} = require('electron');
const { GAMES, getGameById, getDefaultUaMode, buildUserAgent } = require('./games');
const { SettingsStore } = require('./store');
const { DiagnosticsLogger } = require('./diagnostics');
const { SessionManager } = require('./session');
const {
  GameWindowManager,
  SIZE_PRESETS,
  showMessageBoxSafe
} = require('./game-window');
const { LauncherWindowManager } = require('./launcher');
const { buildAppMenu } = require('./menu');

const APP_DATA_DIR_NAME = 'CloudGameBox';
const APP_ID = 'com.local.cloudgamebox.desktop';
const CHROME_VERSION = process.versions.chrome || '134.0.0.0';

// Set clean standard Chrome UA fallback before creating any windows or login subframes.
// Avoids Electron's default UA containing the Chinese productName, which breaks official SDKs.
app.userAgentFallback = buildUserAgent(getDefaultUaMode(process.platform), CHROME_VERSION);

// Dedicated userData folder under ~/Library/Application Support/CloudGameBox or %APPDATA%\CloudGameBox
app.setPath('userData', path.join(app.getPath('appData'), APP_DATA_DIR_NAME));

if (process.platform === 'win32') {
  app.setAppUserModelId(APP_ID);
}

// Cloud-gaming stability & anti-accidental-navigation Chromium switches
app.commandLine.appendSwitch('disable-features', 'OverscrollHistoryNavigation');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

let store = null;
let diagnostics = null;
let sessionManager = null;
let gameWindowManager = null;
let launcherManager = null;
let powerBlockerId = null;
let isQuittingConfirmed = false;
let isQuitConfirmOpen = false;

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (launcherManager) {
      launcherManager.createOrShow();
    }
  });
}

function syncPowerSaveBlocker() {
  if (!store || !gameWindowManager) return;
  const shouldPrevent =
    store.getGlobalSettings().preventSleep && gameWindowManager.getRunningCount() > 0;

  if (shouldPrevent && powerBlockerId === null) {
    powerBlockerId = powerSaveBlocker.start('prevent-display-sleep');
  } else if (!shouldPrevent && powerBlockerId !== null) {
    if (powerSaveBlocker.isStarted(powerBlockerId)) {
      powerSaveBlocker.stop(powerBlockerId);
    }
    powerBlockerId = null;
  }
}

function isPowerSaveActive() {
  return powerBlockerId !== null && powerSaveBlocker.isStarted(powerBlockerId);
}

function getAppStateSnapshot() {
  const settings = store.getAllSettings();
  const runtime = gameWindowManager.getRuntimeSnapshot();
  return {
    version: app.getVersion(),
    chromeVersion: CHROME_VERSION,
    platform: process.platform,
    userDataDir: app.getPath('userData'),
    powerSaveActive: isPowerSaveActive(),
    runningCount: gameWindowManager.getRunningCount(),
    globalSettings: settings.global,
    sizePresets: SIZE_PRESETS,
    games: GAMES.map((game) => ({
      ...game,
      settings: settings.games[game.id],
      runtime: runtime[game.id] || {
        isRunning: false,
        isFocused: false,
        isFullScreen: false,
        isAlwaysOnTop: false,
        isMuted: false,
        focusMode: settings.games[game.id].focusMode,
        zoomLevel: settings.games[game.id].zoomLevel
      }
    }))
  };
}

function stopPowerSaveBlocker() {
  if (powerBlockerId !== null && powerSaveBlocker.isStarted(powerBlockerId)) {
    powerSaveBlocker.stop(powerBlockerId);
  }
  powerBlockerId = null;
}

function prepareForceQuit() {
  isQuittingConfirmed = true;
  isQuitConfirmOpen = false;
  stopPowerSaveBlocker();
  if (gameWindowManager) {
    gameWindowManager.forceCloseAll();
  }
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) {
      win.destroy();
    }
  }
  const fallbackTimer = setTimeout(() => app.exit(0), 1200);
  fallbackTimer.unref();
}

function forceQuitApp() {
  prepareForceQuit();
  app.quit();
}

function handleStateChange() {
  if (isQuittingConfirmed) return;
  syncPowerSaveBlocker();
  if (process.platform === 'darwin') {
    buildAppMenu({
      gameWindowManager,
      store,
      showLauncher: () => launcherManager.createOrShow(),
      openDataFolder: () => shell.openPath(app.getPath('userData')),
      openDiagnosticsLog: () => shell.openPath(diagnostics.getLogPath()),
      onForceQuit: forceQuitApp
    });
  }
  if (launcherManager) {
    launcherManager.sendState(getAppStateSnapshot());
  }
}

function registerIpcHandlers() {
  ipcMain.on('game:get-runtime-hints', (event) => {
    const gameId = gameWindowManager.getGameIdForWebContents(event.sender.id);
    const gameSettings = gameId ? store.getGameSettings(gameId) : null;
    const globalSettings = store.getGlobalSettings();
    event.returnValue = {
      uaMode: gameSettings ? gameSettings.uaMode : getDefaultUaMode(process.platform),
      hostPlatform: process.platform,
      chromeVersion: CHROME_VERSION,
      disableTrackpadSwipe: globalSettings.disableTrackpadSwipe
    };
  });

  ipcMain.handle('app:get-state', () => getAppStateSnapshot());

  ipcMain.handle('game:launch', (_event, gameId) => {
    const win = gameWindowManager.launchOrFocus(gameId);
    if (win && store.getGlobalSettings().hideLauncherOnLaunch) {
      launcherManager.hide();
    }
    return getAppStateSnapshot();
  });

  ipcMain.handle('game:focus', (_event, gameId) => {
    gameWindowManager.focusGame(gameId);
    return getAppStateSnapshot();
  });

  ipcMain.handle('game:close', (event, { gameId, force }) => {
    const parentWindow = BrowserWindow.fromWebContents(event.sender);
    gameWindowManager.closeGame(gameId, { force: Boolean(force), parentWindow });
    return getAppStateSnapshot();
  });

  ipcMain.handle('game:reload', (_event, { gameId, ignoreCache }) => {
    gameWindowManager.reloadGame(gameId, Boolean(ignoreCache));
    return getAppStateSnapshot();
  });

  ipcMain.handle('game:toggle-mute', (_event, gameId) => {
    gameWindowManager.toggleMute(gameId);
    return getAppStateSnapshot();
  });

  ipcMain.handle('game:toggle-always-on-top', (_event, gameId) => {
    gameWindowManager.toggleAlwaysOnTop(gameId);
    return getAppStateSnapshot();
  });

  ipcMain.handle('game:toggle-focus-mode', (_event, gameId) => {
    gameWindowManager.toggleFocusMode(gameId);
    return getAppStateSnapshot();
  });

  ipcMain.handle('game:toggle-fullscreen', (_event, gameId) => {
    gameWindowManager.toggleFullScreen(gameId);
    return getAppStateSnapshot();
  });

  ipcMain.handle('game:resize-preset', (_event, { gameId, preset }) => {
    gameWindowManager.resizePreset(gameId, preset);
    return getAppStateSnapshot();
  });

  ipcMain.handle('game:reset-zoom', (_event, gameId) => {
    gameWindowManager.resetZoom(gameId);
    return getAppStateSnapshot();
  });

  ipcMain.handle('settings:update-game', (_event, { gameId, patch }) => {
    if (!getGameById(gameId)) return getAppStateSnapshot();
    store.updateGameSettings(gameId, patch || {});
    gameWindowManager.applySettingsUpdate(gameId, patch || {});
    return getAppStateSnapshot();
  });

  ipcMain.handle('settings:update-global', (_event, patch) => {
    store.updateGlobalSettings(patch || {});
    handleStateChange();
    return getAppStateSnapshot();
  });

  ipcMain.handle('session:clear-cache', async (_event, gameId) => {
    const game = getGameById(gameId);
    if (!game) return { ok: false, message: '未找到游戏配置' };
    await sessionManager.clearGameCache(gameId);
    gameWindowManager.reloadGame(gameId, true);
    return {
      ok: true,
      message: `已清理「${game.name}」的网页缓存（已保留登录状态）`
    };
  });

  ipcMain.handle('session:reset-login', async (_event, gameId) => {
    const game = getGameById(gameId);
    if (!game) return { ok: false, message: '未找到游戏配置' };
    const parentWin = launcherManager.getWindow() || BrowserWindow.getFocusedWindow();
    const { response } = await showMessageBoxSafe(parentWin, {
      type: 'warning',
      buttons: ['取消', '确认重置登录'],
      defaultId: 0,
      cancelId: 0,
      title: `重置 ${game.name} 登录状态`,
      message: `确定要清除「${game.name}」的所有登录态与本地数据吗？`,
      detail: '此操作仅影响该游戏的独立会话，不会影响其他云游戏。重置后需要重新登录账号。'
    });
    if (response !== 1) {
      return { ok: false, cancelled: true };
    }
    await sessionManager.resetGameLogin(gameId);
    gameWindowManager.reloadGame(gameId, true);
    return {
      ok: true,
      message: `已重置「${game.name}」的登录状态与缓存`
    };
  });

  ipcMain.handle('diagnostics:get', () => ({
    logPath: diagnostics.getLogPath(),
    userDataDir: app.getPath('userData'),
    entries: diagnostics.getRecentEntries()
  }));

  ipcMain.handle('diagnostics:open-data-dir', () => shell.openPath(app.getPath('userData')));
  ipcMain.handle('diagnostics:open-log', () => shell.openPath(diagnostics.getLogPath()));
}

app.on('before-quit', (event) => {
  if (isQuittingConfirmed) return;
  if (!store || !gameWindowManager) return;

  const runningCount = gameWindowManager.getRunningCount();
  if (runningCount === 0 || !store.getGlobalSettings().confirmClose) {
    prepareForceQuit();
    return;
  }

  event.preventDefault();
  if (isQuitConfirmOpen) {
    if (process.platform === 'darwin') {
      app.focus({ steal: true });
    }
    return;
  }
  isQuitConfirmOpen = true;
  gameWindowManager.releaseAllPointerLocks();

  const names = gameWindowManager.getRunningGameNames().join('、');

  showMessageBoxSafe(BrowserWindow.getFocusedWindow(), {
    type: 'question',
    buttons: ['取消', '退出云游戏盒子'],
    defaultId: 0,
    cancelId: 0,
    title: '退出云游戏盒子',
    message: `当前有 ${runningCount} 个云游戏窗口正在运行，确定要退出吗？`,
    detail: `运行中：${names}。退出后会关闭全部游戏窗口，当前云游戏连接或排队进度可能会中断。`
  })
    .then(({ response }) => {
      isQuitConfirmOpen = false;
      if (response === 1) {
        setImmediate(() => forceQuitApp());
      }
    })
    .catch(() => {
      isQuitConfirmOpen = false;
    });
});

app.on('will-quit', () => {
  stopPowerSaveBlocker();
});

app.whenReady().then(() => {
  if (!gotSingleInstanceLock) return;

  const userDataDir = app.getPath('userData');
  store = new SettingsStore(userDataDir);
  diagnostics = new DiagnosticsLogger(userDataDir, app.getVersion());
  sessionManager = new SessionManager({
    store,
    diagnostics,
    chromeVersion: CHROME_VERSION
  });
  gameWindowManager = new GameWindowManager({
    store,
    sessionManager,
    chromeVersion: CHROME_VERSION,
    onStateChange: handleStateChange,
    onForceQuit: forceQuitApp,
    onShowLauncher: () => launcherManager.createOrShow()
  });
  launcherManager = new LauncherWindowManager({
    onStateChange: handleStateChange,
    onLaunchGame: (gameId) => gameWindowManager.launchOrFocus(gameId),
    onForceQuit: forceQuitApp
  });

  if (process.platform !== 'darwin') {
    Menu.setApplicationMenu(null);
  }

  registerIpcHandlers();
  handleStateChange();
  launcherManager.createOrShow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      launcherManager.createOrShow();
    } else if (gameWindowManager.getRunningCount() === 0) {
      launcherManager.createOrShow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
