'use strict';

const ALLOWED_PERMISSIONS = new Set([
  'pointerLock',
  'clipboard-sanitized-write',
  'fullscreen',
  'notifications'
]);

const GAMES = Object.freeze([
  Object.freeze({
    id: 'mingchao',
    name: '云·鸣潮',
    englishName: 'Wuthering Waves Cloud',
    publisher: '库洛游戏',
    url: 'https://mc.kurogames.com/cloud/#/',
    partition: 'persist:cloudbox-mingchao',
    allowedPermissionDomains: Object.freeze(['kurogames.com']),
    diagnosticsDomains: Object.freeze(['kurogames.com', 'aki-game.com', 'aki-game2.com']),
    accent: '#38bdf8',
    accentSecondary: '#0284c7',
    badge: '鸣',
    shortcutIndex: 1,
    tips: '支持指针锁定与按住 Alt/Option 显示指针，Esc 留给游戏不退出全屏'
  }),
  Object.freeze({
    id: 'genshin',
    name: '云·原神',
    englishName: 'Genshin Impact Cloud',
    publisher: '米哈游',
    url: 'https://ys.mihoyo.com/cloud/#/',
    partition: 'persist:cloudbox-genshin',
    allowedPermissionDomains: Object.freeze(['mihoyo.com', 'hoyoverse.com']),
    diagnosticsDomains: Object.freeze(['mihoyo.com', 'hoyoverse.com', 'yuanshen.com']),
    accent: '#f59e0b',
    accentSecondary: '#d97706',
    badge: '原',
    shortcutIndex: 2,
    tips: '若网页提示浏览器受限，可在设置中一键切换 Windows / macOS Chrome UA'
  }),
  Object.freeze({
    id: 'starrail',
    name: '云·星穹铁道',
    englishName: 'Honkai: Star Rail Cloud',
    publisher: '米哈游',
    url: 'https://sr.mihoyo.com/cloud/#/',
    partition: 'persist:cloudbox-starrail',
    allowedPermissionDomains: Object.freeze(['mihoyo.com', 'hoyoverse.com']),
    diagnosticsDomains: Object.freeze(['mihoyo.com', 'hoyoverse.com']),
    accent: '#818cf8',
    accentSecondary: '#4f46e5',
    badge: '铁',
    shortcutIndex: 3,
    tips: '支持后台不断连保活、小窗置顶与一键静音，适合排队与自动刷本'
  }),
  Object.freeze({
    id: 'zzz',
    name: '云·绝区零',
    englishName: 'Zenless Zone Zero Cloud',
    publisher: '米哈游',
    url: 'https://zzz.mihoyo.com/cloud-feat/#/',
    partition: 'persist:cloudbox-zzz',
    allowedPermissionDomains: Object.freeze(['mihoyo.com', 'hoyoverse.com']),
    diagnosticsDomains: Object.freeze(['mihoyo.com', 'hoyoverse.com']),
    accent: '#a3e635',
    accentSecondary: '#65a30d',
    badge: '绝',
    shortcutIndex: 4,
    tips: '高速动作战斗推荐配合专注防误触与原生全屏，屏蔽手势与快捷键误返回'
  })
]);

const GAME_MAP = new Map(GAMES.map((game) => [game.id, game]));

function getGameById(id) {
  return GAME_MAP.get(id) || null;
}

function isHttpsUrl(value, { allowAboutBlank = false } = {}) {
  if (typeof value !== 'string' || !value.trim()) return false;
  if (allowAboutBlank && value === 'about:blank') return true;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function matchesDomainList(hostname, domains) {
  if (typeof hostname !== 'string' || !hostname || !Array.isArray(domains)) {
    return false;
  }
  const normalizedHost = hostname.toLowerCase();
  return domains.some((domain) => {
    const normalizedDomain = String(domain).toLowerCase();
    return normalizedHost === normalizedDomain || normalizedHost.endsWith(`.${normalizedDomain}`);
  });
}

function isAllowedGamePermission(game, permission, pageUrl, requestingUrl) {
  if (!game || !ALLOWED_PERMISSIONS.has(permission)) return false;
  try {
    const page = new URL(pageUrl);
    const requester = new URL(requestingUrl || pageUrl);
    if (page.protocol !== 'https:' || requester.protocol !== 'https:') {
      return false;
    }
    return (
      matchesDomainList(page.hostname, game.allowedPermissionDomains) &&
      matchesDomainList(requester.hostname, game.allowedPermissionDomains)
    );
  } catch {
    return false;
  }
}

function getDefaultUaMode(platform = process.platform) {
  return platform === 'darwin' ? 'macos' : 'windows';
}

function normalizeChromeVersion(chromeVersion) {
  if (typeof chromeVersion === 'string' && /^\d+(\.\d+){0,3}$/.test(chromeVersion.trim())) {
    return chromeVersion.trim();
  }
  return '134.0.0.0';
}

function getChromeMajorVersion(chromeVersion) {
  return normalizeChromeVersion(chromeVersion).split('.')[0];
}

function buildUserAgent(uaMode, chromeVersion) {
  const version = normalizeChromeVersion(chromeVersion);
  const platformToken =
    uaMode === 'windows' ? 'Windows NT 10.0; Win64; x64' : 'Macintosh; Intel Mac OS X 10_15_7';
  return `Mozilla/5.0 (${platformToken}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${version} Safari/537.36`;
}

function buildClientHints(uaMode, chromeVersion) {
  const fullVersion = normalizeChromeVersion(chromeVersion);
  const major = getChromeMajorVersion(fullVersion);
  const isWindows = uaMode === 'windows';
  const brands = `"Chromium";v="${major}", "Google Chrome";v="${major}", "Not:A-Brand";v="24"`;
  const fullBrands = `"Chromium";v="${fullVersion}", "Google Chrome";v="${fullVersion}", "Not:A-Brand";v="24.0.0.0"`;

  return {
    'Sec-CH-UA': brands,
    'Sec-CH-UA-Full-Version-List': fullBrands,
    'Sec-CH-UA-Mobile': '?0',
    'Sec-CH-UA-Platform': isWindows ? '"Windows"' : '"macOS"',
    'Sec-CH-UA-Platform-Version': isWindows ? '"15.0.0"' : '"15.3.0"',
    'Sec-CH-UA-Arch': isWindows ? '"x86"' : '"arm"',
    'Sec-CH-UA-Bitness': '"64"',
    'Sec-CH-UA-Model': '""'
  };
}

function setHeaderCaseInsensitive(headers, targetName, value) {
  const lower = targetName.toLowerCase();
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === lower && key !== targetName) {
      delete headers[key];
    }
  }
  headers[targetName] = value;
}

function applyHeaderOverrides(requestHeaders, uaMode, chromeVersion) {
  const nextHeaders = { ...(requestHeaders || {}) };
  setHeaderCaseInsensitive(nextHeaders, 'User-Agent', buildUserAgent(uaMode, chromeVersion));

  const hints = buildClientHints(uaMode, chromeVersion);
  const existingLowerKeys = new Set(Object.keys(nextHeaders).map((k) => k.toLowerCase()));

  // Always keep basic low-entropy CH headers consistent, and rewrite any high-entropy CH headers Chromium sends.
  const alwaysSet = new Set(['sec-ch-ua', 'sec-ch-ua-mobile', 'sec-ch-ua-platform']);
  for (const [headerName, headerValue] of Object.entries(hints)) {
    const lower = headerName.toLowerCase();
    if (alwaysSet.has(lower) || existingLowerKeys.has(lower)) {
      setHeaderCaseInsensitive(nextHeaders, headerName, headerValue);
    }
  }

  return nextHeaders;
}

module.exports = {
  ALLOWED_PERMISSIONS,
  GAMES,
  getGameById,
  isHttpsUrl,
  matchesDomainList,
  isAllowedGamePermission,
  getDefaultUaMode,
  normalizeChromeVersion,
  getChromeMajorVersion,
  buildUserAgent,
  buildClientHints,
  applyHeaderOverrides
};
