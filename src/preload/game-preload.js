'use strict';

const { ipcRenderer, webFrame } = require('electron');

function buildWindowsSpoofScript(chromeVersion) {
  const fullVersion = String(chromeVersion || '134.0.0.0');
  const major = fullVersion.split('.')[0] || '134';
  const payload = JSON.stringify({ fullVersion, major });

  return `(() => {
    if (window.__cloudGameBoxWinSpoofApplied) return;
    window.__cloudGameBoxWinSpoofApplied = true;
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
        get: () => 'Win32',
        configurable: true
      });
    } catch {}

    try {
      Object.defineProperty(Navigator.prototype, 'oscpu', {
        get: () => 'Windows NT 10.0; Win64; x64',
        configurable: true
      });
    } catch {}

    try {
      const highEntropy = {
        architecture: 'x86',
        bitness: '64',
        brands,
        fullVersionList,
        mobile: false,
        model: '',
        platform: 'Windows',
        platformVersion: '15.0.0',
        uaFullVersion: cfg.fullVersion,
        wow64: false
      };

      const fakeUAData = {
        brands: brands.map((item) => ({ ...item })),
        mobile: false,
        platform: 'Windows',
        getHighEntropyValues(hints) {
          const result = {
            brands: brands.map((item) => ({ ...item })),
            mobile: false,
            platform: 'Windows'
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
            platform: 'Windows'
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
  if (hints && hints.uaMode === 'windows') {
    webFrame.executeJavaScript(buildWindowsSpoofScript(hints.chromeVersion)).catch(() => {});
  }
} catch {
  // Never interfere with game page bootstrap if runtime hints are unavailable.
}
