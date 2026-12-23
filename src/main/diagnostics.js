'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { matchesDomainList } = require('./games');

const MAX_RECENT_ENTRIES = 60;

function sanitizeUrlForLog(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return {
      hostname: parsed.hostname,
      sanitized: `${parsed.origin}${parsed.pathname}`
    };
  } catch {
    return null;
  }
}

class DiagnosticsLogger {
  constructor(userDataDir, appVersion = '1.0.0') {
    this.userDataDir = userDataDir;
    this.logPath = path.join(userDataDir, 'network-diagnostics.log');
    this.recentEntries = [];

    fs.mkdirSync(userDataDir, { recursive: true });
    fs.writeFileSync(
      this.logPath,
      `CloudGameBox ${appVersion} · Started ${new Date().toISOString()}\n`,
      'utf8'
    );
  }

  recordFailure(game, details) {
    if (!game || !details || !details.url) return null;

    // Ignore benign aborted requests from SPA navigation or cancelled image fetches.
    if (details.error === 'net::ERR_ABORTED') return null;

    const parsed = sanitizeUrlForLog(details.url);
    if (!parsed) return null;
    if (!matchesDomainList(parsed.hostname, game.diagnosticsDomains)) {
      return null;
    }

    const result = details.error || `HTTP ${details.statusCode}`;
    const entry = {
      timestamp: new Date().toISOString(),
      gameId: game.id,
      gameName: game.name,
      method: details.method || 'GET',
      endpoint: parsed.sanitized,
      result
    };

    this.recentEntries.unshift(entry);
    if (this.recentEntries.length > MAX_RECENT_ENTRIES) {
      this.recentEntries.length = MAX_RECENT_ENTRIES;
    }

    const line = `${entry.timestamp} [${entry.gameId}] ${entry.method} ${entry.endpoint} ${entry.result}\n`;
    fs.appendFile(this.logPath, line, () => {});
    return entry;
  }

  getRecentEntries() {
    return this.recentEntries.map((item) => ({ ...item }));
  }

  getLogPath() {
    return this.logPath;
  }
}

module.exports = {
  sanitizeUrlForLog,
  DiagnosticsLogger
};
