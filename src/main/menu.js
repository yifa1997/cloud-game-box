'use strict';

const { Menu, app, BrowserWindow } = require('electron');
const { GAMES } = require('./games');
const { SIZE_PRESETS } = require('./game-window');

function buildAppMenu({
  gameWindowManager,
  store,
  showLauncher,
  openDataFolder,
  openDiagnosticsLog,
  onForceQuit
}) {
  const focusedGame = gameWindowManager.getFocusedGameState();
  const focusedGameId = focusedGame ? focusedGame.game.id : null;
  const focusModeActive = Boolean(focusedGame && focusedGame.focusMode);
  const globalSettings = store.getGlobalSettings();

  const gameMenuItems = GAMES.map((game) => {
    const snapshot = gameWindowManager.getRuntimeSnapshot()[game.id];
    const suffix = snapshot?.isRunning ? ' ● 运行中' : '';
    return {
      label: `${game.name}${suffix}`,
      accelerator: `Option+Command+${game.shortcutIndex}`,
      click: () => gameWindowManager.launchOrFocus(game.id)
    };
  });

  const focusedWindow = BrowserWindow.getFocusedWindow();
  const isMuted = focusedGame ? focusedGame.win.webContents.isAudioMuted() : false;
  const isPinned = focusedGame ? focusedGame.win.isAlwaysOnTop() : false;
  const isFullScreen = focusedWindow ? focusedWindow.isFullScreen() : false;

  const template = [
    {
      label: app.name,
      submenu: [
        { role: 'about', label: '关于云游戏盒子' },
        { type: 'separator' },
        {
          label: '打开盒子大厅',
          accelerator: 'Option+Command+0',
          click: () => showLauncher()
        },
        { type: 'separator' },
        { role: 'services', label: '服务' },
        { type: 'separator' },
        {
          label: '隐藏云游戏盒子',
          // Omit Cmd+H accelerator during Focus Mode to prevent accidental hiding.
          accelerator: focusModeActive ? undefined : 'Command+H',
          click: () => app.hide()
        },
        { role: 'hideOthers', label: '隐藏其他' },
        { role: 'unhide', label: '全部显示' },
        { type: 'separator' },
        { role: 'quit', label: '退出云游戏盒子' },
        {
          label: '强制退出云游戏盒子',
          accelerator: 'Option+Command+Q',
          click: () => {
            if (onForceQuit) onForceQuit();
            else app.exit(0);
          }
        }
      ]
    },
    {
      label: '游戏',
      submenu: [
        ...gameMenuItems,
        { type: 'separator' },
        {
          label: '专注防误触模式',
          type: 'checkbox',
          checked: focusModeActive,
          enabled: Boolean(focusedGameId),
          accelerator: 'Option+Command+L',
          click: () => {
            if (focusedGameId) gameWindowManager.toggleFocusMode(focusedGameId);
          }
        },
        {
          label: '当前游戏静音',
          type: 'checkbox',
          checked: isMuted,
          enabled: Boolean(focusedGameId),
          accelerator: 'Option+Command+M',
          click: () => {
            if (focusedGameId) gameWindowManager.toggleMute(focusedGameId);
          }
        },
        {
          label: '当前游戏窗口置顶',
          type: 'checkbox',
          checked: isPinned,
          enabled: Boolean(focusedGameId),
          accelerator: 'Option+Command+T',
          click: () => {
            if (focusedGameId) gameWindowManager.toggleAlwaysOnTop(focusedGameId);
          }
        },
        { type: 'separator' },
        {
          label: '刷新当前游戏页面',
          enabled: Boolean(focusedGameId),
          accelerator: focusModeActive ? undefined : 'Command+R',
          click: () => {
            if (focusedGameId) gameWindowManager.reloadGame(focusedGameId, false);
          }
        },
        {
          label: '忽略缓存强制刷新',
          enabled: Boolean(focusedGameId),
          accelerator: focusModeActive ? undefined : 'Shift+Command+R',
          click: () => {
            if (focusedGameId) gameWindowManager.reloadGame(focusedGameId, true);
          }
        },
        {
          label: '强制关闭当前游戏',
          enabled: Boolean(focusedGameId),
          accelerator: 'Option+Command+W',
          click: () => {
            if (focusedGameId) gameWindowManager.closeGame(focusedGameId, { force: true });
          }
        },
        { type: 'separator' },
        {
          label: '防休眠保活（游戏运行时）',
          type: 'checkbox',
          checked: globalSettings.preventSleep,
          click: () => {
            store.updateGlobalSettings({ preventSleep: !globalSettings.preventSleep });
            gameWindowManager.onStateChange();
          }
        },
        {
          label: '关闭 / 退出二次确认',
          type: 'checkbox',
          checked: globalSettings.confirmClose,
          click: () => {
            store.updateGlobalSettings({ confirmClose: !globalSettings.confirmClose });
            gameWindowManager.onStateChange();
          }
        }
      ]
    },
    {
      label: '编辑',
      submenu: [
        { role: 'undo', label: '撤销' },
        { role: 'redo', label: '重做' },
        { type: 'separator' },
        { role: 'cut', label: '剪切' },
        { role: 'copy', label: '拷贝' },
        { role: 'paste', label: '粘贴' },
        { role: 'selectAll', label: '全选' }
      ]
    },
    {
      label: '显示',
      submenu: [
        {
          label: isFullScreen ? '退出全屏' : '进入全屏（Esc 留给游戏）',
          accelerator: 'Control+Command+F',
          click: () => {
            const win = BrowserWindow.getFocusedWindow();
            if (win) win.setFullScreen(!win.isFullScreen());
          }
        },
        { type: 'separator' },
        {
          label: '窗口预设尺寸',
          enabled: Boolean(focusedGameId),
          submenu: Object.entries(SIZE_PRESETS).map(([presetKey, preset]) => ({
            label: preset.label,
            enabled: Boolean(focusedGameId),
            click: () => {
              if (focusedGameId) gameWindowManager.resizePreset(focusedGameId, presetKey);
            }
          }))
        },
        { type: 'separator' },
        {
          label: '放大画面',
          enabled: Boolean(focusedGameId),
          accelerator: 'Command+=',
          click: () => {
            if (focusedGameId) gameWindowManager.adjustZoom(focusedGameId, 0.5);
          }
        },
        {
          label: '缩小画面',
          enabled: Boolean(focusedGameId),
          accelerator: 'Command+-',
          click: () => {
            if (focusedGameId) gameWindowManager.adjustZoom(focusedGameId, -0.5);
          }
        },
        {
          label: '重置缩放为 100%',
          enabled: Boolean(focusedGameId),
          accelerator: 'Command+0',
          click: () => {
            if (focusedGameId) gameWindowManager.resetZoom(focusedGameId);
          }
        },
        { type: 'separator' },
        {
          label: '打开网络诊断日志',
          click: () => openDiagnosticsLog()
        },
        {
          label: '在 Finder 中打开数据目录',
          click: () => openDataFolder()
        }
      ]
    },
    {
      label: '窗口',
      role: 'windowMenu'
    }
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

module.exports = {
  buildAppMenu
};
