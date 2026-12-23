'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  GAMES,
  getGameById,
  getDefaultUaMode,
  isHttpsUrl,
  matchesDomainList,
  isAllowedGamePermission,
  buildUserAgent,
  applyHeaderOverrides
} = require('../src/main/games');
const { SettingsStore, clampZoom, sanitizeBounds } = require('../src/main/store');
const { DiagnosticsLogger, sanitizeUrlForLog } = require('../src/main/diagnostics');

test('game catalog has unique ids, partitions, and HTTPS URLs', () => {
  assert.equal(GAMES.length, 4);
  const ids = new Set();
  const partitions = new Set();

  for (const game of GAMES) {
    assert.ok(!ids.has(game.id), `duplicate game id: ${game.id}`);
    assert.ok(!partitions.has(game.partition), `duplicate partition: ${game.partition}`);
    assert.ok(game.partition.startsWith('persist:'), 'partition must persist login state');
    assert.ok(isHttpsUrl(game.url), `game url must be https: ${game.url}`);
    ids.add(game.id);
    partitions.add(game.partition);
  }

  assert.equal(getGameById('mingchao')?.name, '云·鸣潮');
  assert.equal(getGameById('genshin')?.name, '云·原神');
  assert.equal(getGameById('starrail')?.name, '云·星穹铁道');
  assert.equal(getGameById('zzz')?.name, '云·绝区零');
  assert.equal(getGameById('unknown'), null);
});

test('URL and domain match guards enforce HTTPS and subdomain boundaries', () => {
  assert.equal(isHttpsUrl('https://mc.kurogames.com/cloud/#/'), true);
  assert.equal(isHttpsUrl('http://mc.kurogames.com/cloud/#/'), false);
  assert.equal(isHttpsUrl('file:///etc/passwd'), false);
  assert.equal(isHttpsUrl('javascript:alert(1)'), false);
  assert.equal(isHttpsUrl('about:blank'), false);
  assert.equal(isHttpsUrl('about:blank', { allowAboutBlank: true }), true);

  assert.equal(matchesDomainList('mc.kurogames.com', ['kurogames.com']), true);
  assert.equal(matchesDomainList('kurogames.com', ['kurogames.com']), true);
  assert.equal(matchesDomainList('evil-kurogames.com', ['kurogames.com']), false);
  assert.equal(matchesDomainList('ys.mihoyo.com', ['mihoyo.com', 'hoyoverse.com']), true);
});

test('permission policy allows game permissions only on trusted HTTPS origins', () => {
  const mingchao = getGameById('mingchao');
  const genshin = getGameById('genshin');

  assert.equal(
    isAllowedGamePermission(
      mingchao,
      'pointerLock',
      'https://mc.kurogames.com/cloud/#/',
      'https://mc.kurogames.com/'
    ),
    true
  );
  assert.equal(
    isAllowedGamePermission(
      genshin,
      'clipboard-sanitized-write',
      'https://ys.mihoyo.com/cloud/#/',
      'https://ys.mihoyo.com/cloud/'
    ),
    true
  );
  assert.equal(
    isAllowedGamePermission(
      genshin,
      'notifications',
      'https://ys.mihoyo.com/cloud/#/',
      'https://sdk.hoyoverse.com/'
    ),
    true
  );

  // Untrusted requesting origin or wrong protocol must be denied.
  assert.equal(
    isAllowedGamePermission(
      mingchao,
      'pointerLock',
      'https://mc.kurogames.com/cloud/#/',
      'https://evil.example.com/'
    ),
    false
  );
  assert.equal(
    isAllowedGamePermission(
      mingchao,
      'pointerLock',
      'http://mc.kurogames.com/cloud/#/',
      'http://mc.kurogames.com/'
    ),
    false
  );
  // Sensitive non-game permissions must be denied even on official origins.
  assert.equal(
    isAllowedGamePermission(
      mingchao,
      'media',
      'https://mc.kurogames.com/cloud/#/',
      'https://mc.kurogames.com/'
    ),
    false
  );
});

test('User-Agent and Client Hints headers cleanly reflect macOS and Windows Chrome modes', () => {
  const macUa = buildUserAgent('macos', '136.0.7103.48');
  const winUa = buildUserAgent('windows', '136.0.7103.48');

  assert.ok(macUa.includes('Macintosh; Intel Mac OS X 10_15_7'));
  assert.ok(macUa.includes('Chrome/136.0.7103.48'));
  assert.ok(!macUa.includes('Electron'));

  assert.ok(winUa.includes('Windows NT 10.0; Win64; x64'));
  assert.ok(winUa.includes('Chrome/136.0.7103.48'));
  assert.ok(!winUa.includes('Electron'));

  const overridden = applyHeaderOverrides(
    {
      'user-agent': 'Electron/45.0',
      'sec-ch-ua-platform': '"macOS"',
      'sec-ch-ua-arch': '"arm"',
      Accept: '*/*'
    },
    'windows',
    '136.0.7103.48'
  );

  assert.equal(overridden['User-Agent'], winUa);
  assert.equal(overridden['user-agent'], undefined);
  assert.equal(overridden['Sec-CH-UA-Platform'], '"Windows"');
  assert.equal(overridden['Sec-CH-UA-Arch'], '"x86"');
  assert.equal(overridden['Sec-CH-UA-Mobile'], '?0');
  assert.equal(overridden.Accept, '*/*');
});

test('SettingsStore persists updates atomically, respects host platform default UA, and recovers from corrupt JSON', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cloudbox-store-'));
  const winTmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cloudbox-store-win-'));
  try {
    assert.equal(getDefaultUaMode('darwin'), 'macos');
    assert.equal(getDefaultUaMode('win32'), 'windows');

    const winStore = new SettingsStore(winTmpDir, { platform: 'win32' });
    assert.equal(winStore.getGameSettings('mingchao').uaMode, 'windows');
    assert.equal(winStore.getGameSettings('genshin').uaMode, 'windows');

    const store = new SettingsStore(tmpDir, { platform: 'darwin' });
    assert.equal(store.getGlobalSettings().preventSleep, true);
    assert.equal(store.getGameSettings('genshin').uaMode, 'macos');

    store.updateGlobalSettings({ preventSleep: false, hideLauncherOnLaunch: true });
    store.updateGameSettings('genshin', {
      uaMode: 'windows',
      focusMode: false,
      zoomLevel: 99,
      windowBounds: { width: 1280, height: 720, x: 100, y: 80 }
    });

    const reloaded = new SettingsStore(tmpDir, { platform: 'darwin' });
    assert.equal(reloaded.getGlobalSettings().preventSleep, false);
    assert.equal(reloaded.getGlobalSettings().hideLauncherOnLaunch, true);
    assert.equal(reloaded.getGameSettings('genshin').uaMode, 'windows');
    assert.equal(reloaded.getGameSettings('genshin').focusMode, false);
    assert.equal(reloaded.getGameSettings('genshin').zoomLevel, 3);
    assert.deepEqual(reloaded.getGameSettings('genshin').windowBounds, {
      width: 1280,
      height: 720,
      x: 100,
      y: 80
    });
    assert.equal(reloaded.getGameSettings('mingchao').uaMode, 'macos');

    // Corrupt settings file should recover safely to defaults.
    fs.writeFileSync(path.join(tmpDir, 'settings.json'), '{not-valid-json', 'utf8');
    const recovered = new SettingsStore(tmpDir, { platform: 'darwin' });
    assert.equal(recovered.getGlobalSettings().preventSleep, true);
    assert.equal(recovered.getGameSettings('genshin').uaMode, 'macos');

    assert.equal(clampZoom(-10), -3);
    assert.equal(sanitizeBounds({ width: 200, height: 100 }), null);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    fs.rmSync(winTmpDir, { recursive: true, force: true });
  }
});

test('DiagnosticsLogger strips query tokens and filters unrelated domains and ERR_ABORTED', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cloudbox-diag-'));
  try {
    const logger = new DiagnosticsLogger(tmpDir, '1.0.0');
    const genshin = getGameById('genshin');

    const sanitized = sanitizeUrlForLog(
      'https://api-cloudgame.mihoyo.com/hk4e_cn/cg/wallet/list?token=SECRET123&phone=13800138000'
    );
    assert.equal(sanitized.sanitized, 'https://api-cloudgame.mihoyo.com/hk4e_cn/cg/wallet/list');

    // Benign abort should be skipped
    assert.equal(
      logger.recordFailure(genshin, {
        url: 'https://ys.mihoyo.com/cloud/chunk.js',
        method: 'GET',
        error: 'net::ERR_ABORTED'
      }),
      null
    );

    // Unrelated domain should be skipped
    assert.equal(
      logger.recordFailure(genshin, {
        url: 'https://analytics.thirdparty.example/track',
        method: 'POST',
        statusCode: 500
      }),
      null
    );

    // Matching game domain failure should be logged without query string
    const entry = logger.recordFailure(genshin, {
      url: 'https://api-cloudgame.mihoyo.com/hk4e_cn/cg/login?code=999999',
      method: 'POST',
      statusCode: 502
    });
    assert.ok(entry);
    assert.equal(entry.endpoint, 'https://api-cloudgame.mihoyo.com/hk4e_cn/cg/login');
    assert.equal(entry.result, 'HTTP 502');
    assert.equal(logger.getRecentEntries().length, 1);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
