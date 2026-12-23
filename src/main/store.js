'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { GAMES, getGameById, getDefaultUaMode } = require('./games');

const DEFAULT_GLOBAL_SETTINGS = Object.freeze({
  preventSleep: true,
  confirmClose: true,
  hideLauncherOnLaunch: false,
  disableTrackpadSwipe: true
});

function createDefaultGameSettings(game, defaultUaMode = getDefaultUaMode()) {
  const resolvedUaMode =
    game?.defaultUaMode === 'windows' || game?.defaultUaMode === 'macos'
      ? game.defaultUaMode
      : defaultUaMode;
  return {
    uaMode: resolvedUaMode,
    focusMode: true,
    alwaysOnTopDefault: false,
    mutedDefault: false,
    zoomLevel: 0,
    windowBounds: null
  };
}

function clampZoom(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 0;
  return Math.max(-3, Math.min(3, Math.round(numeric * 2) / 2));
}

function sanitizeBounds(bounds) {
  if (!bounds || typeof bounds !== 'object') return null;
  const width = Math.round(Number(bounds.width));
  const height = Math.round(Number(bounds.height));
  const x = bounds.x === undefined || bounds.x === null ? undefined : Math.round(Number(bounds.x));
  const y = bounds.y === undefined || bounds.y === null ? undefined : Math.round(Number(bounds.y));

  if (!Number.isFinite(width) || !Number.isFinite(height)) return null;
  if (width < 800 || height < 520 || width > 6000 || height > 4000) return null;

  const clean = { width, height };
  if (Number.isFinite(x) && Number.isFinite(y)) {
    clean.x = x;
    clean.y = y;
  }
  return clean;
}

function sanitizeGlobalSettings(input, base = DEFAULT_GLOBAL_SETTINGS) {
  const src = input && typeof input === 'object' ? input : {};
  return {
    preventSleep: typeof src.preventSleep === 'boolean' ? src.preventSleep : base.preventSleep,
    confirmClose: typeof src.confirmClose === 'boolean' ? src.confirmClose : base.confirmClose,
    hideLauncherOnLaunch:
      typeof src.hideLauncherOnLaunch === 'boolean'
        ? src.hideLauncherOnLaunch
        : base.hideLauncherOnLaunch,
    disableTrackpadSwipe:
      typeof src.disableTrackpadSwipe === 'boolean'
        ? src.disableTrackpadSwipe
        : base.disableTrackpadSwipe
  };
}

function sanitizeGameSettings(game, input, base) {
  const defaults = base || createDefaultGameSettings(game);
  const src = input && typeof input === 'object' ? input : {};
  return {
    uaMode: src.uaMode === 'windows' || src.uaMode === 'macos' ? src.uaMode : defaults.uaMode,
    focusMode: typeof src.focusMode === 'boolean' ? src.focusMode : defaults.focusMode,
    alwaysOnTopDefault:
      typeof src.alwaysOnTopDefault === 'boolean'
        ? src.alwaysOnTopDefault
        : defaults.alwaysOnTopDefault,
    mutedDefault: typeof src.mutedDefault === 'boolean' ? src.mutedDefault : defaults.mutedDefault,
    zoomLevel: src.zoomLevel !== undefined ? clampZoom(src.zoomLevel) : defaults.zoomLevel,
    windowBounds:
      src.windowBounds === null
        ? null
        : src.windowBounds !== undefined
          ? sanitizeBounds(src.windowBounds)
          : defaults.windowBounds
  };
}

class SettingsStore {
  constructor(userDataDir, options = {}) {
    this.userDataDir = userDataDir;
    this.defaultUaMode = getDefaultUaMode(options.platform || process.platform);
    this.filePath = path.join(userDataDir, 'settings.json');
    this.data = this._createInitialState();
    this._load();
  }

  _createInitialState() {
    const games = {};
    for (const game of GAMES) {
      games[game.id] = createDefaultGameSettings(game, this.defaultUaMode);
    }
    return {
      version: 1,
      global: { ...DEFAULT_GLOBAL_SETTINGS },
      games
    };
  }

  _load() {
    try {
      if (!fs.existsSync(this.filePath)) return;
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return;

      this.data.global = sanitizeGlobalSettings(parsed.global, DEFAULT_GLOBAL_SETTINGS);
      const parsedGames = parsed.games && typeof parsed.games === 'object' ? parsed.games : {};
      for (const game of GAMES) {
        this.data.games[game.id] = sanitizeGameSettings(
          game,
          parsedGames[game.id],
          createDefaultGameSettings(game, this.defaultUaMode)
        );
      }
    } catch {
      // Fall back safely to defaults if settings file is corrupted.
      this.data = this._createInitialState();
    }
  }

  _save() {
    fs.mkdirSync(this.userDataDir, { recursive: true });
    const tempPath = `${this.filePath}.${process.pid}.tmp`;
    fs.writeFileSync(tempPath, `${JSON.stringify(this.data, null, 2)}\n`, 'utf8');
    fs.renameSync(tempPath, this.filePath);
  }

  getGlobalSettings() {
    return { ...this.data.global };
  }

  updateGlobalSettings(patch) {
    this.data.global = sanitizeGlobalSettings(patch, this.data.global);
    this._save();
    return this.getGlobalSettings();
  }

  getGameSettings(gameId) {
    const game = getGameById(gameId);
    if (!game) return null;
    if (!this.data.games[gameId]) {
      this.data.games[gameId] = createDefaultGameSettings(game, this.defaultUaMode);
    }
    return {
      ...this.data.games[gameId],
      windowBounds: this.data.games[gameId].windowBounds
        ? { ...this.data.games[gameId].windowBounds }
        : null
    };
  }

  updateGameSettings(gameId, patch) {
    const game = getGameById(gameId);
    if (!game) return null;
    const current = this.getGameSettings(gameId);
    this.data.games[gameId] = sanitizeGameSettings(game, patch, current);
    this._save();
    return this.getGameSettings(gameId);
  }

  getAllSettings() {
    const games = {};
    for (const game of GAMES) {
      games[game.id] = this.getGameSettings(game.id);
    }
    return {
      global: this.getGlobalSettings(),
      games
    };
  }
}

module.exports = {
  DEFAULT_GLOBAL_SETTINGS,
  createDefaultGameSettings,
  clampZoom,
  sanitizeBounds,
  SettingsStore
};
