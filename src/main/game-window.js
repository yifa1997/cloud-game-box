'use strict';

const path = require('node:path');
const { app, BrowserWindow, dialog, screen } = require('electron');
const { GAMES, getGameById, isHttpsUrl, buildUserAgent } = require('./games');

const SIZE_PRESETS = {
  compact: { width: 1120, height: 630, label: '1120 × 630 排队小窗' },
  hd: { width: 1280, height: 720, label: '1280 × 720 标准 16:9' },
  standard: { width: 1440, height: 900, label: '1440 × 900 默认大窗' },
  fhd: { width: 1920, height: 1080, label: '1920 × 1080 全高清' }
};

function isBoundsVisibleOnAnyDisplay(bounds) {
  if (!bounds || typeof bounds.x !== 'number' || typeof bounds.y !== 'number') {
    return false;
  }
  const displays = screen.getAllDisplays();
  return displays.some((display) => {
    const area = display.workArea;
    const overlapX =
      Math.min(bounds.x + bounds.width, area.x + area.width) - Math.max(bounds.x, area.x);
    const overlapY =
      Math.min(bounds.y + bounds.height, area.y + area.height) - Math.max(bounds.y, area.y);
    return overlapX >= 120 && overlapY >= 80;
  });
}

function buildToastScript(message) {
  const safeMessage = JSON.stringify(String(message));
  return `(() => {
    try {
      const hostId = '__cloud_game_box_toast_host__';
      let host = document.getElementById(hostId);
      if (!host) {
        host = document.createElement('div');
        host.id = hostId;
        host.style.cssText = 'position:fixed;top:20px;left:50%;transform:translateX(-50%);z-index:2147483647;pointer-events:none;user-select:none;';
        const shadow = host.attachShadow({ mode: 'open' });
        const pill = document.createElement('div');
        pill.id = 'pill';
        pill.style.cssText = [
          'font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","PingFang SC",sans-serif',
          'font-size:13px',
          'font-weight:500',
          'letter-spacing:0.01em',
          'color:#f8fafc',
          'background:rgba(15,23,42,0.88)',
          'backdrop-filter:blur(16px)',
          '-webkit-backdrop-filter:blur(16px)',
          'border:1px solid rgba(255,255,255,0.16)',
          'box-shadow:0 12px 32px rgba(0,0,0,0.42)',
          'padding:8px 16px',
          'border-radius:999px',
          'white-space:nowrap',
          'opacity:0',
          'transform:translateY(-6px)',
          'transition:opacity 180ms ease,transform 180ms ease'
        ].join(';');
        shadow.appendChild(pill);
        (document.documentElement || document.body).appendChild(host);
      }
      const pill = host.shadowRoot && host.shadowRoot.getElementById('pill');
      if (!pill) return;
      pill.textContent = ${safeMessage};
      requestAnimationFrame(() => {
        pill.style.opacity = '1';
        pill.style.transform = 'translateY(0)';
      });
      clearTimeout(window.__cloudGameBoxToastTimer);
      window.__cloudGameBoxToastTimer = setTimeout(() => {
        pill.style.opacity = '0';
        pill.style.transform = 'translateY(-6px)';
      }, 1700);
    } catch {}
  })();`;
}

function isWindowInteractive(win) {
  return Boolean(win && !win.isDestroyed() && win.isVisible() && !win.isMinimized());
}

function showMessageBoxSafe(preferredWin, options) {
  if (isWindowInteractive(preferredWin) && preferredWin.isFocused()) {
    return dialog.showMessageBox(preferredWin, options);
  }
  if (process.platform === 'darwin') {
    app.focus({ steal: true });
  }
  return dialog.showMessageBox(options);
}

function releasePointerLock(win) {
  if (!win || win.isDestroyed() || !win.webContents || win.webContents.isDestroyed()) return;
  win.webContents
    .executeJavaScript('if (document.pointerLockElement) document.exitPointerLock();')
    .catch(() => {});
}

class GameWindowManager {
  constructor({ store, sessionManager, chromeVersion, onStateChange, onForceQuit, onShowLauncher }) {
    this.store = store;
    this.sessionManager = sessionManager;
    this.chromeVersion = chromeVersion;
    this.onStateChange = onStateChange || (() => {});
    this.onForceQuit = onForceQuit || (() => {});
    this.onShowLauncher = onShowLauncher || (() => {});
    this.windows = new Map();
    this.contentsToGameId = new Map();
    this.preloadPath = path.join(__dirname, '..', 'preload', 'game-preload.js');
    this.iconPath = path.join(
      __dirname,
      '..',
      '..',
      'assets',
      process.platform === 'win32' ? 'icon.ico' : 'icon.png'
    );
  }

  releaseAllPointerLocks() {
    for (const entry of this.windows.values()) {
      releasePointerLock(entry.win);
    }
  }

  getRunningCount() {
    return this.windows.size;
  }

  getRunningGameNames() {
    return Array.from(this.windows.values()).map((entry) => entry.game.name);
  }

  getGameIdForWebContents(webContentsId) {
    return this.contentsToGameId.get(webContentsId) || null;
  }

  getFocusedGameState() {
    const focused = BrowserWindow.getFocusedWindow();
    if (!focused) return null;
    for (const entry of this.windows.values()) {
      if (entry.win === focused && !entry.win.isDestroyed()) {
        return entry;
      }
    }
    return null;
  }

  getRuntimeSnapshot() {
    const result = {};
    for (const [gameId, entry] of this.windows.entries()) {
      const win = entry.win;
      if (!win || win.isDestroyed()) continue;
      result[gameId] = {
        isRunning: true,
        isFocused: win.isFocused(),
        isFullScreen: win.isFullScreen(),
        isAlwaysOnTop: win.isAlwaysOnTop(),
        isMuted: win.webContents.isAudioMuted(),
        focusMode: entry.focusMode,
        zoomLevel: win.webContents.getZoomLevel()
      };
    }
    return result;
  }

  _buildWindowTitle(entry) {
    const tags = [];
    const settings = this.store.getGameSettings(entry.game.id);
    if (entry.win && !entry.win.isDestroyed()) {
      if (entry.win.webContents.isAudioMuted()) tags.push('静音');
      if (entry.win.isAlwaysOnTop()) tags.push('置顶');
    }
    if (entry.focusMode) tags.push('专注');
    if (settings) {
      const hostIsMac = process.platform === 'darwin';
      if (hostIsMac && settings.uaMode === 'windows') tags.push('Win UA');
      if (!hostIsMac && settings.uaMode === 'macos') tags.push('Mac UA');
    }
    return tags.length > 0 ? `${entry.game.name} · ${tags.join(' / ')}` : entry.game.name;
  }

  _syncWindowTitle(entry) {
    if (!entry || !entry.win || entry.win.isDestroyed()) return;
    entry.win.setTitle(this._buildWindowTitle(entry));
  }

  _showToast(entry, text) {
    if (!entry || !entry.win || entry.win.isDestroyed()) return;
    entry.win.webContents.executeJavaScript(buildToastScript(text)).catch(() => {});
  }

  _makeWindowOptions(game, settings, isPopup = false) {
    const saved = !isPopup ? settings.windowBounds : null;
    const width = isPopup ? 1080 : saved?.width || 1440;
    const height = isPopup ? 760 : saved?.height || 900;

    const options = {
      title: isPopup ? `${game.name} · 登录` : game.name,
      width,
      height,
      minWidth: isPopup ? 680 : 860,
      minHeight: isPopup ? 520 : 540,
      show: false,
      autoHideMenuBar: true,
      backgroundColor: '#08090d',
      icon: this.iconPath,
      fullscreenable: true,
      webPreferences: {
        partition: game.partition,
        preload: this.sessionManager.usesSessionPreload ? undefined : this.preloadPath,
        nodeIntegration: false,
        // Allows the sandboxed preload to also apply UA spoofing / swipe lock inside subframes.
        nodeIntegrationInSubFrames: true,
        contextIsolation: true,
        sandbox: true,
        webSecurity: true,
        allowRunningInsecureContent: false,
        webviewTag: false,
        backgroundThrottling: false,
        // Keep native fullscreen active when the user presses Esc in game.
        disableHtmlFullscreenWindowResize: true,
        devTools: true
      }
    };

    if (!isPopup && saved && isBoundsVisibleOnAnyDisplay(saved)) {
      options.x = saved.x;
      options.y = saved.y;
    }

    return options;
  }

  _attachWebContents(game, contents, entry, isPopup = false) {
    const settings = this.store.getGameSettings(game.id);
    contents.setUserAgent(buildUserAgent(settings.uaMode, this.chromeVersion));
    this.contentsToGameId.set(contents.id, game.id);

    contents.once('destroyed', () => {
      this.contentsToGameId.delete(contents.id);
    });

    // Cloud game pages register beforeunload handlers that silently cancel close/quit/reload
    // in Electron unless prevented here. Accidental exits are guarded by confirmClose & Focus Mode.
    contents.on('will-prevent-unload', (event) => {
      event.preventDefault();
    });

    contents.setWindowOpenHandler(({ url }) => {
      if (!isHttpsUrl(url, { allowAboutBlank: true })) {
        return { action: 'deny' };
      }
      const latestSettings = this.store.getGameSettings(game.id);
      return {
        action: 'allow',
        overrideBrowserWindowOptions: this._makeWindowOptions(game, latestSettings, true)
      };
    });

    contents.on('will-navigate', (event, url) => {
      if (!isHttpsUrl(url, { allowAboutBlank: isPopup })) {
        event.preventDefault();
      }
    });

    contents.on('will-redirect', (event, url) => {
      if (!isHttpsUrl(url, { allowAboutBlank: isPopup })) {
        event.preventDefault();
      }
    });

    contents.on('did-create-window', (childWindow) => {
      if (entry && entry.popups) {
        entry.popups.add(childWindow);
        childWindow.once('closed', () => {
          entry.popups.delete(childWindow);
        });
      }
      childWindow.setMenuBarVisibility(false);
      childWindow.once('ready-to-show', () => childWindow.show());
      this._attachWebContents(game, childWindow.webContents, entry, true);
    });

    if (isPopup) return;

    contents.on('did-finish-load', () => {
      const latestSettings = this.store.getGameSettings(game.id);
      if (latestSettings && typeof latestSettings.zoomLevel === 'number') {
        contents.setZoomLevel(latestSettings.zoomLevel);
      }
    });

    contents.on('before-input-event', (event, input) => {
      if (input.type !== 'keyDown') return;

      const win = BrowserWindow.fromWebContents(contents);
      if (!win || win.isDestroyed()) return;

      const isMac = process.platform === 'darwin';
      const key = (input.key || '').toLowerCase();
      const code = input.code || '';
      const hasPrimary = isMac ? input.meta : input.control;
      const hasActionCombo = isMac
        ? input.meta && input.alt && !input.shift && !input.control
        : input.control && input.alt && !input.shift && !input.meta;
      const modLabel = isMac ? '⌥⌘' : 'Ctrl+Alt+';

      // F11 toggles native fullscreen; Esc is deliberately untouched so games handle it.
      if (input.key === 'F11') {
        if (!input.isAutoRepeat) {
          this.toggleFullScreen(game.id);
        }
        event.preventDefault();
        return;
      }

      // Platform action shortcuts: Option+Command on macOS, Ctrl+Alt on Windows/Linux.
      if (hasActionCombo) {
        if (code === 'KeyT') {
          if (!input.isAutoRepeat) this.toggleAlwaysOnTop(game.id);
          event.preventDefault();
          return;
        }
        if (code === 'KeyM') {
          if (!input.isAutoRepeat) this.toggleMute(game.id);
          event.preventDefault();
          return;
        }
        if (code === 'KeyL') {
          if (!input.isAutoRepeat) this.toggleFocusMode(game.id);
          event.preventDefault();
          return;
        }
        if (code === 'KeyW') {
          if (!input.isAutoRepeat) this.closeGame(game.id, { force: true });
          event.preventDefault();
          return;
        }
        if (code === 'KeyQ') {
          if (!input.isAutoRepeat) this.onForceQuit();
          event.preventDefault();
          return;
        }
        if (code === 'Digit0') {
          if (!input.isAutoRepeat) this.onShowLauncher();
          event.preventDefault();
          return;
        }
        if (/^Digit[1-9]$/.test(code)) {
          const targetIdx = Number(code.slice(5));
          const targetGame = GAMES.find((item) => item.shortcutIndex === targetIdx);
          if (targetGame) {
            if (!input.isAutoRepeat) this.launchOrFocus(targetGame.id);
            event.preventDefault();
            return;
          }
        }
      }

      // Block accidental browser back/forward history keys (especially Alt/Option + Arrow).
      if (
        (input.alt && (input.key === 'ArrowLeft' || input.key === 'ArrowRight')) ||
        (hasPrimary &&
          (input.key === 'ArrowLeft' || input.key === 'ArrowRight' || key === '[' || key === ']'))
      ) {
        event.preventDefault();
        return;
      }

      // Zoom controls
      if (hasPrimary && !input.alt && key === '0') {
        this.resetZoom(game.id);
        event.preventDefault();
        return;
      }
      if (hasPrimary && !input.alt && (key === '+' || key === '=' || key === '-')) {
        const delta = key === '-' ? -0.5 : 0.5;
        this.adjustZoom(game.id, delta);
        event.preventDefault();
        return;
      }

      // Focus Mode protects against accidental reload or app hide during gameplay.
      if (entry.focusMode) {
        if (input.key === 'F5' || (hasPrimary && !input.alt && key === 'r')) {
          if (!input.isAutoRepeat) {
            this._showToast(
              entry,
              isMac
                ? `专注防误触已拦截刷新（可按 ${modLabel}L 关闭或从顶部菜单刷新）`
                : `专注防误触已拦截刷新（可按 ${modLabel}L 关闭）`
            );
          }
          event.preventDefault();
          return;
        }
        if (isMac && input.meta && !input.alt && key === 'h') {
          if (!input.isAutoRepeat) {
            this._showToast(entry, `专注防误触已拦截隐藏窗口（按 ${modLabel}L 切换）`);
          }
          event.preventDefault();
          return;
        }
      } else {
        if (input.key === 'F5') {
          contents.reload();
          event.preventDefault();
        } else if (hasPrimary && !input.alt && key === 'r') {
          if (input.shift) contents.reloadIgnoringCache();
          else contents.reload();
          event.preventDefault();
        }
      }
    });
  }

  launchOrFocus(gameId) {
    const game = getGameById(gameId);
    if (!game) return null;

    const existing = this.windows.get(gameId);
    if (existing && !existing.win.isDestroyed()) {
      if (existing.win.isMinimized()) existing.win.restore();
      existing.win.show();
      existing.win.focus();
      return existing.win;
    }

    // Ensure isolated per-game session is configured before creating the window.
    this.sessionManager.getSessionForGame(gameId);
    const settings = this.store.getGameSettings(gameId);

    const win = new BrowserWindow(this._makeWindowOptions(game, settings, false));
    win.setMenuBarVisibility(false);

    const entry = {
      game,
      win,
      focusMode: Boolean(settings.focusMode),
      forceClosing: false,
      confirmingClose: false,
      destroyed: false,
      pendingCloseParent: null,
      popups: new Set(),
      showTimer: null,
      boundsTimer: null
    };

    this.windows.set(gameId, entry);

    if (settings.alwaysOnTopDefault) {
      win.setAlwaysOnTop(true, 'floating');
    }
    if (settings.mutedDefault) {
      win.webContents.setAudioMuted(true);
    }

    this._attachWebContents(game, win.webContents, entry, false);
    this._syncWindowTitle(entry);

    entry.showTimer = setTimeout(() => {
      if (!win.isDestroyed() && !win.isVisible()) win.show();
    }, 4000);

    win.once('ready-to-show', () => {
      clearTimeout(entry.showTimer);
      if (!win.isDestroyed()) {
        win.show();
        win.focus();
      }
    });

    const persistBounds = () => {
      if (win.isDestroyed() || win.isFullScreen() || win.isMinimized()) return;
      clearTimeout(entry.boundsTimer);
      entry.boundsTimer = setTimeout(() => {
        if (win.isDestroyed() || win.isFullScreen() || win.isMinimized()) return;
        this.store.updateGameSettings(gameId, { windowBounds: win.getBounds() });
      }, 450);
    };

    win.on('resize', persistBounds);
    win.on('move', persistBounds);
    win.on('focus', () => this.onStateChange());
    win.on('blur', () => this.onStateChange());
    win.on('enter-full-screen', () => this.onStateChange());
    win.on('leave-full-screen', () => this.onStateChange());
    win.on('swipe', () => {
      // Deliberately ignore macOS trackpad swipe navigation on game windows.
    });

    win.on('close', (event) => {
      if (entry.forceClosing) return;
      if (!this.store.getGlobalSettings().confirmClose) return;

      event.preventDefault();
      if (entry.confirmingClose) {
        if (process.platform === 'darwin') {
          app.focus({ steal: true });
        }
        return;
      }
      entry.confirmingClose = true;
      releasePointerLock(win);

      const preferredParent = entry.pendingCloseParent || win;
      entry.pendingCloseParent = null;

      showMessageBoxSafe(preferredParent, {
        type: 'question',
        buttons: ['继续游玩', '确认关闭'],
        defaultId: 0,
        cancelId: 0,
        title: `关闭 ${game.name}`,
        message: `确定要关闭「${game.name}」吗？`,
        detail: '关闭窗口后，当前的云游戏连接或排队进度可能会中断。'
      })
        .then(({ response }) => {
          entry.confirmingClose = false;
          if (response === 1) {
            entry.forceClosing = true;
            // Destroy after the sheet callback unwinds so beforeunload or hung renderers cannot block closing.
            setImmediate(() => this._destroyEntry(entry));
          }
        })
        .catch(() => {
          entry.confirmingClose = false;
        });
    });

    win.on('closed', () => {
      clearTimeout(entry.showTimer);
      clearTimeout(entry.boundsTimer);
      this._destroyPopups(entry);
      if (this.windows.get(gameId) === entry) {
        this.windows.delete(gameId);
      }
      entry.destroyed = true;
      this.onStateChange();
    });

    win.loadURL(game.url);
    this.onStateChange();
    return win;
  }

  focusGame(gameId) {
    const entry = this.windows.get(gameId);
    if (!entry || entry.win.isDestroyed()) return false;
    if (entry.win.isMinimized()) entry.win.restore();
    entry.win.show();
    entry.win.focus();
    return true;
  }

  _destroyPopups(entry) {
    if (!entry || !entry.popups) return;
    for (const popup of Array.from(entry.popups)) {
      if (!popup.isDestroyed()) {
        popup.destroy();
      }
    }
    entry.popups.clear();
  }

  _destroyEntry(entry) {
    if (!entry || entry.destroyed) return;
    entry.destroyed = true;
    entry.forceClosing = true;
    entry.confirmingClose = false;
    entry.pendingCloseParent = null;
    clearTimeout(entry.showTimer);
    clearTimeout(entry.boundsTimer);

    if (this.windows.get(entry.game.id) === entry) {
      this.windows.delete(entry.game.id);
    }

    this._destroyPopups(entry);

    if (entry.win && !entry.win.isDestroyed()) {
      try {
        if (!entry.win.webContents.isDestroyed()) {
          entry.win.webContents.session.flushStorageData();
        }
      } catch {}
      entry.win.destroy();
    }

    this.onStateChange();
  }

  closeGame(gameId, options = false) {
    const entry = this.windows.get(gameId);
    if (!entry || entry.win.isDestroyed()) return false;
    const force = typeof options === 'boolean' ? options : Boolean(options?.force);
    const parentWindow = typeof options === 'object' && options ? options.parentWindow : null;

    if (force) {
      this._destroyEntry(entry);
      return true;
    }

    entry.pendingCloseParent = parentWindow || null;
    entry.win.close();
    return true;
  }

  forceCloseAll() {
    for (const entry of Array.from(this.windows.values())) {
      this._destroyEntry(entry);
    }
  }

  reloadGame(gameId, ignoreCache = false) {
    const entry = this.windows.get(gameId);
    if (!entry || entry.win.isDestroyed()) return false;
    if (ignoreCache) {
      entry.win.webContents.reloadIgnoringCache();
    } else {
      entry.win.webContents.reload();
    }
    return true;
  }

  toggleMute(gameId) {
    const entry = this.windows.get(gameId);
    if (!entry || entry.win.isDestroyed()) return null;
    const mod = process.platform === 'darwin' ? '⌥⌘' : 'Ctrl+Alt+';
    const nextMuted = !entry.win.webContents.isAudioMuted();
    entry.win.webContents.setAudioMuted(nextMuted);
    this._syncWindowTitle(entry);
    this._showToast(entry, nextMuted ? `🔇 已静音（按 ${mod}M 恢复声音）` : '🔊 已恢复声音');
    this.onStateChange();
    return nextMuted;
  }

  toggleAlwaysOnTop(gameId) {
    const entry = this.windows.get(gameId);
    if (!entry || entry.win.isDestroyed()) return null;
    const mod = process.platform === 'darwin' ? '⌥⌘' : 'Ctrl+Alt+';
    const nextPinned = !entry.win.isAlwaysOnTop();
    entry.win.setAlwaysOnTop(nextPinned, 'floating');
    this._syncWindowTitle(entry);
    this._showToast(entry, nextPinned ? `📌 窗口已置顶（按 ${mod}T 取消）` : '取消窗口置顶');
    this.onStateChange();
    return nextPinned;
  }

  toggleFocusMode(gameId, explicitValue) {
    const entry = this.windows.get(gameId);
    const currentSettings = this.store.getGameSettings(gameId);
    if (!currentSettings) return null;

    const nextValue =
      typeof explicitValue === 'boolean'
        ? explicitValue
        : entry
          ? !entry.focusMode
          : !currentSettings.focusMode;

    this.store.updateGameSettings(gameId, { focusMode: nextValue });
    if (entry && !entry.win.isDestroyed()) {
      const blockedKeys =
        process.platform === 'darwin' ? '⌘R / F5 / ⌘H / 误返回' : 'Ctrl+R / F5 / 误返回';
      entry.focusMode = nextValue;
      this._syncWindowTitle(entry);
      this._showToast(
        entry,
        nextValue ? `🛡️ 专注防误触已开启（屏蔽 ${blockedKeys}）` : '专注防误触已关闭'
      );
    }
    this.onStateChange();
    return nextValue;
  }

  toggleFullScreen(gameId) {
    const entry = this.windows.get(gameId);
    if (!entry || entry.win.isDestroyed()) return null;
    const nextFullScreen = !entry.win.isFullScreen();
    entry.win.setFullScreen(nextFullScreen);
    this.onStateChange();
    return nextFullScreen;
  }

  adjustZoom(gameId, delta) {
    const entry = this.windows.get(gameId);
    if (!entry || entry.win.isDestroyed()) return null;
    const primary = process.platform === 'darwin' ? '⌘' : 'Ctrl+';
    const nextZoom = Math.max(-3, Math.min(3, entry.win.webContents.getZoomLevel() + delta));
    entry.win.webContents.setZoomLevel(nextZoom);
    this.store.updateGameSettings(gameId, { zoomLevel: nextZoom });
    const pct = Math.round(Math.pow(1.2, nextZoom) * 100);
    this._showToast(entry, `画面缩放：${pct}%（按 ${primary}0 重置）`);
    this.onStateChange();
    return nextZoom;
  }

  resetZoom(gameId) {
    const entry = this.windows.get(gameId);
    this.store.updateGameSettings(gameId, { zoomLevel: 0 });
    if (!entry || entry.win.isDestroyed()) {
      this.onStateChange();
      return 0;
    }
    entry.win.webContents.setZoomLevel(0);
    this._showToast(entry, '画面缩放已重置为 100%');
    this.onStateChange();
    return 0;
  }

  resizePreset(gameId, presetKey) {
    const preset = SIZE_PRESETS[presetKey];
    const entry = this.windows.get(gameId);
    if (!preset || !entry || entry.win.isDestroyed()) return false;
    if (entry.win.isFullScreen()) {
      entry.win.setFullScreen(false);
    }
    entry.win.setSize(preset.width, preset.height, true);
    entry.win.center();
    this.store.updateGameSettings(gameId, { windowBounds: entry.win.getBounds() });
    this._showToast(entry, `已切换窗口尺寸：${preset.label}`);
    return true;
  }

  applySettingsUpdate(gameId, patch) {
    const entry = this.windows.get(gameId);
    if (patch.uaMode !== undefined) {
      const nextUa = this.sessionManager.syncUserAgent(gameId);
      if (entry && !entry.win.isDestroyed() && nextUa) {
        entry.win.webContents.setUserAgent(nextUa);
        this._syncWindowTitle(entry);
        entry.win.webContents.reloadIgnoringCache();
        this._showToast(
          entry,
          patch.uaMode === 'windows'
            ? '已切换为 Windows Chrome UA，正在刷新页面…'
            : '已切换为 macOS Chrome UA，正在刷新页面…'
        );
      }
    }
    if (patch.focusMode !== undefined && entry && !entry.win.isDestroyed()) {
      entry.focusMode = Boolean(patch.focusMode);
      this._syncWindowTitle(entry);
    }
    this.onStateChange();
  }
}

module.exports = {
  SIZE_PRESETS,
  GameWindowManager,
  showMessageBoxSafe,
  releasePointerLock
};
