'use strict';

const path = require('node:path');
const { BrowserWindow } = require('electron');
const { GAMES } = require('./games');

class LauncherWindowManager {
  constructor({ onStateChange, onLaunchGame, onForceQuit }) {
    this.win = null;
    this.onStateChange = onStateChange || (() => {});
    this.onLaunchGame = onLaunchGame || (() => {});
    this.onForceQuit = onForceQuit || (() => {});
    this.preloadPath = path.join(__dirname, '..', 'preload', 'launcher-preload.js');
    this.htmlPath = path.join(__dirname, '..', 'renderer', 'launcher', 'index.html');
    this.iconPath = path.join(
      __dirname,
      '..',
      '..',
      'assets',
      process.platform === 'win32' ? 'icon.ico' : 'icon.png'
    );
  }

  getWindow() {
    if (this.win && !this.win.isDestroyed()) return this.win;
    return null;
  }

  createOrShow() {
    const existing = this.getWindow();
    if (existing) {
      if (existing.isMinimized()) existing.restore();
      existing.show();
      existing.focus();
      return existing;
    }

    const isMac = process.platform === 'darwin';
    const win = new BrowserWindow({
      title: '云游戏盒子',
      width: 1020,
      height: 700,
      minWidth: 840,
      minHeight: 580,
      show: false,
      autoHideMenuBar: !isMac,
      backgroundColor: '#0b0f17',
      icon: this.iconPath,
      titleBarStyle: isMac ? 'hiddenInset' : 'default',
      trafficLightPosition: isMac ? { x: 18, y: 18 } : undefined,
      vibrancy: isMac ? 'under-window' : undefined,
      visualEffectState: isMac ? 'active' : undefined,
      webPreferences: {
        preload: this.preloadPath,
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
        webSecurity: true,
        allowRunningInsecureContent: false,
        webviewTag: false,
        devTools: true
      }
    });

    if (!isMac) {
      win.setMenuBarVisibility(false);
    }

    this.win = win;

    win.once('ready-to-show', () => {
      if (!win.isDestroyed()) {
        win.show();
        win.focus();
      }
    });

    win.on('focus', () => this.onStateChange());
    win.on('blur', () => this.onStateChange());
    win.on('closed', () => {
      if (this.win === win) this.win = null;
      this.onStateChange();
    });

    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (event) => event.preventDefault());

    if (!isMac) {
      win.webContents.on('before-input-event', (event, input) => {
        if (input.type !== 'keyDown' || input.isAutoRepeat) return;
        if (!input.control || !input.alt || input.shift || input.meta) return;
        const code = input.code || '';
        if (code === 'KeyQ') {
          this.onForceQuit();
          event.preventDefault();
          return;
        }
        if (/^Digit[1-9]$/.test(code)) {
          const targetIdx = Number(code.slice(5));
          const targetGame = GAMES.find((item) => item.shortcutIndex === targetIdx);
          if (targetGame) {
            this.onLaunchGame(targetGame.id);
            event.preventDefault();
          }
        }
      });
    }

    win.loadFile(this.htmlPath);
    return win;
  }

  hide() {
    const existing = this.getWindow();
    if (existing) existing.hide();
  }

  sendState(snapshot) {
    const existing = this.getWindow();
    if (!existing) return;
    if (existing.webContents.isLoading()) return;
    existing.webContents.send('state:updated', snapshot);
  }
}

module.exports = {
  LauncherWindowManager
};
