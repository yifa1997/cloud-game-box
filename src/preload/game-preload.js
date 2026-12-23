'use strict';

const { ipcRenderer, webFrame } = require('electron');

function buildPlatformSpoofScript(uaMode, chromeVersion) {
  const fullVersion = String(chromeVersion || '134.0.0.0');
  const major = fullVersion.split('.')[0] || '134';
  const isWindows = uaMode === 'windows';
  const payload = JSON.stringify({
    fullVersion,
    major,
    navPlatform: isWindows ? 'Win32' : 'MacIntel',
    oscpu: isWindows ? 'Windows NT 10.0; Win64; x64' : 'Intel Mac OS X 10_15_7',
    uaDataPlatform: isWindows ? 'Windows' : 'macOS',
    platformVersion: isWindows ? '15.0.0' : '15.3.0',
    architecture: isWindows ? 'x86' : 'arm'
  });

  return `(() => {
    if (window.__cloudGameBoxPlatformSpoofApplied) return;
    window.__cloudGameBoxPlatformSpoofApplied = true;
    const cfg = ${payload};
    const brands = [
      { brand: 'Chromium', version: cfg.major },
      { brand: 'Google Chrome', version: cfg.major },
      { brand: 'Not:A-Brand', version: '24' }
    ];
    const fullVersionList = [
      { brand: 'Chromium', version: cfg.fullVersion },
      { brand: 'Google Chrome', version: cfg.fullVersion },
      { brand: 'Not:A-Brand', version: '24.0.0.0' }
    ];

    try {
      Object.defineProperty(Navigator.prototype, 'platform', {
        get: () => cfg.navPlatform,
        configurable: true
      });
    } catch {}

    try {
      Object.defineProperty(Navigator.prototype, 'oscpu', {
        get: () => cfg.oscpu,
        configurable: true
      });
    } catch {}

    try {
      const highEntropy = {
        architecture: cfg.architecture,
        bitness: '64',
        brands,
        fullVersionList,
        mobile: false,
        model: '',
        platform: cfg.uaDataPlatform,
        platformVersion: cfg.platformVersion,
        uaFullVersion: cfg.fullVersion,
        wow64: false
      };

      const fakeUAData = {
        brands: brands.map((item) => ({ ...item })),
        mobile: false,
        platform: cfg.uaDataPlatform,
        getHighEntropyValues(hints) {
          const result = {
            brands: brands.map((item) => ({ ...item })),
            mobile: false,
            platform: cfg.uaDataPlatform
          };
          if (Array.isArray(hints)) {
            for (const hint of hints) {
              if (Object.prototype.hasOwnProperty.call(highEntropy, hint)) {
                result[hint] = highEntropy[hint];
              }
            }
          }
          return Promise.resolve(result);
        },
        toJSON() {
          return {
            brands: brands.map((item) => ({ ...item })),
            mobile: false,
            platform: cfg.uaDataPlatform
          };
        }
      };

      Object.defineProperty(Navigator.prototype, 'userAgentData', {
        get: () => fakeUAData,
        configurable: true
      });
    } catch {}
  })();`;
}

try {
  const hints = ipcRenderer.sendSync('game:get-runtime-hints');
  if (hints && hints.disableTrackpadSwipe) {
    webFrame.insertCSS('html, body { overscroll-behavior-x: none !important; }');
  }
  if (hints && (hints.uaMode === 'windows' || hints.uaMode === 'macos')) {
    const hostPlatform = hints.hostPlatform || process.platform;
    const needsSpoof =
      (hints.uaMode === 'windows' && hostPlatform !== 'win32') ||
      (hints.uaMode === 'macos' && hostPlatform !== 'darwin');
    if (needsSpoof) {
      webFrame
        .executeJavaScript(buildPlatformSpoofScript(hints.uaMode, hints.chromeVersion))
        .catch(() => {});
    }
  }
} catch {
  // Never interfere with game page bootstrap if runtime hints are unavailable.
}
