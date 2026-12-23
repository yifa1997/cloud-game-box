'use strict';

const path = require('node:path');
const { BrowserWindow } = require('electron');

class LauncherWindowManager {
  constructor({ onStateChange }) {
    this.win = null;
    this.onStateChange = onStateChange || (() => {});
    this.preloadPath = path.join(__dirname, '..', 'preload', 'launcher-preload.js');
    this.htmlPath = path.join(__dirname, '..', 'renderer', 'launcher', 'index.html');
    this.iconPath = path.join(__dirname, '..', '..', 'assets', 'icon.png');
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
