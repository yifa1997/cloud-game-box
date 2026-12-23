'use strict';

const path = require('node:path');
const { session } = require('electron');
const {
  getGameById,
  isAllowedGamePermission,
  buildUserAgent,
  applyHeaderOverrides
} = require('./games');

class SessionManager {
  constructor({ store, diagnostics, chromeVersion }) {
    this.store = store;
    this.diagnostics = diagnostics;
    this.chromeVersion = chromeVersion;
    this.configuredSessions = new Map();
    this.gamePreloadPath = path.join(__dirname, '..', 'preload', 'game-preload.js');
    this.usesSessionPreload = false;
  }

  getSessionForGame(gameId) {
    const game = getGameById(gameId);
    if (!game) {
      throw new Error(`Unknown game id: ${gameId}`);
    }

    if (this.configuredSessions.has(gameId)) {
      return this.configuredSessions.get(gameId);
    }

    const appSession = session.fromPartition(game.partition);
    this._configureSession(game, appSession);
    this.configuredSessions.set(gameId, appSession);
    return appSession;
  }

  syncUserAgent(gameId) {
    const game = getGameById(gameId);
    if (!game) return null;
    const appSession = this.getSessionForGame(gameId);
    const settings = this.store.getGameSettings(gameId);
    const ua = buildUserAgent(settings.uaMode, this.chromeVersion);
    appSession.setUserAgent(ua);
    return ua;
  }

  _configureSession(game, appSession) {
    const initialSettings = this.store.getGameSettings(game.id);
    appSession.setUserAgent(buildUserAgent(initialSettings.uaMode, this.chromeVersion));

    if (typeof appSession.registerPreloadScript === 'function') {
      try {
        appSession.registerPreloadScript({
          id: `cloudbox-game-preload-${game.id}`,
          type: 'frame',
          filePath: this.gamePreloadPath
        });
        this.usesSessionPreload = true;
      } catch {
        // Fallback to BrowserWindow webPreferences.preload if registration fails.
      }
    }

    appSession.webRequest.onBeforeSendHeaders((details, callback) => {
      const currentSettings = this.store.getGameSettings(game.id);
      const requestHeaders = applyHeaderOverrides(
        details.requestHeaders,
        currentSettings.uaMode,
        this.chromeVersion
      );
      callback({ requestHeaders });
    });

    appSession.webRequest.onErrorOccurred((details) => {
      this.diagnostics.recordFailure(game, details);
    });

    appSession.webRequest.onCompleted((details) => {
      if (details.statusCode >= 400) {
        this.diagnostics.recordFailure(game, details);
      }
    });

    appSession.setPermissionCheckHandler((contents, permission, requestingOrigin, details) => {
      if (!contents || contents.isDestroyed()) return false;
      return isAllowedGamePermission(
        game,
        permission,
        contents.getURL(),
        details?.requestingUrl || requestingOrigin
      );
    });

    appSession.setPermissionRequestHandler((contents, permission, callback, details) => {
      if (!contents || contents.isDestroyed()) {
        callback(false);
        return;
      }
      const allowed = isAllowedGamePermission(
        game,
        permission,
        contents.getURL(),
        details?.requestingUrl
      );
      callback(allowed);
    });
  }

  async clearGameCache(gameId) {
    const appSession = this.getSessionForGame(gameId);
    await appSession.clearCache();
    await appSession.clearCodeCaches({});
  }

  async resetGameLogin(gameId) {
    const appSession = this.getSessionForGame(gameId);
    await appSession.clearStorageData();
    await appSession.clearCache();
    await appSession.clearCodeCaches({});
    appSession.flushStorageData();
  }
}

module.exports = {
  SessionManager
};
