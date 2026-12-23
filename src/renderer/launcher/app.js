'use strict';

const state = {
  snapshot: null,
  drawer: null, // null | { type: 'game', gameId } | { type: 'global' } | { type: 'diagnostics' }
  diagnostics: null,
  toastTimer: null
};

const els = {
  appVersion: document.getElementById('app-version'),
  powerPill: document.getElementById('power-pill'),
  powerPillText: document.getElementById('power-pill-text'),
  btnDiagnostics: document.getElementById('btn-diagnostics'),
  diagCount: document.getElementById('diag-count'),
  btnGlobalSettings: document.getElementById('btn-global-settings'),
  gamesGrid: document.getElementById('games-grid'),
  footerShortcuts: document.getElementById('footer-shortcuts'),
  runtimeMeta: document.getElementById('runtime-meta'),
  drawerBackdrop: document.getElementById('drawer-backdrop'),
  drawerTitle: document.getElementById('drawer-title'),
  drawerSubtitle: document.getElementById('drawer-subtitle'),
  drawerBody: document.getElementById('drawer-body'),
  drawerClose: document.getElementById('drawer-close'),
  toast: document.getElementById('toast')
};

const ICONS = {
  volumeOn: `<svg viewBox="0 0 20 20" fill="none"><path d="M3.5 7.5h3.2L11 4v12l-4.3-3.5H3.5a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1Z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M14 7.5a3.8 3.8 0 0 1 0 5M16 5.5a6.6 6.6 0 0 1 0 9" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>`,
  volumeOff: `<svg viewBox="0 0 20 20" fill="none"><path d="M3.5 7.5h3.2L11 4v12l-4.3-3.5H3.5a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1Z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M14 8l4 4m0-4-4 4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>`,
  pin: `<svg viewBox="0 0 20 20" fill="none"><path d="M7.5 3.5h5l-1 4.8 2.5 2.2v1.2H6v-1.2l2.5-2.2-1-4.8ZM10 11.7v5.3" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  shield: `<svg viewBox="0 0 20 20" fill="none"><path d="M10 2.7 16 5v4.7c0 3.7-2.5 6.3-6 7.6-3.5-1.3-6-3.9-6-7.6V5l6-2.3Z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="m7.6 10 1.6 1.6 3.3-3.3" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  close: `<svg viewBox="0 0 20 20" fill="none"><path d="M5.5 5.5l9 9m0-9-9 9" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>`,
  sliders: `<svg viewBox="0 0 20 20" fill="none"><path d="M4 6h12M4 10h12M4 14h12" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><circle cx="7.5" cy="6" r="1.7" fill="#0f1420" stroke="currentColor" stroke-width="1.5"/><circle cx="13" cy="10" r="1.7" fill="#0f1420" stroke="currentColor" stroke-width="1.5"/><circle cx="9" cy="14" r="1.7" fill="#0f1420" stroke="currentColor" stroke-width="1.5"/></svg>`
};

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function showToast(message) {
  els.toast.textContent = message;
  els.toast.classList.remove('hidden');
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => {
    els.toast.classList.add('hidden');
  }, 2400);
}

function getPlatformInfo() {
  const platform = state.snapshot?.platform || 'darwin';
  const isMac = platform === 'darwin';
  return {
    platform,
    isMac,
    osLabel: isMac ? 'macOS' : platform === 'win32' ? 'Windows' : platform,
    mod: isMac ? '⌥⌘' : 'Ctrl+Alt+',
    primary: isMac ? '⌘' : 'Ctrl+',
    altName: isMac ? 'Option' : 'Alt',
    fullscreenKey: isMac ? '<kbd>⌃⌘F</kbd> / <kbd>F11</kbd>' : '<kbd>F11</kbd>',
    fileManagerName: isMac ? 'Finder' : '资源管理器',
    blockedFocusKeys: isMac ? '⌘R / F5 / ⌘H' : 'Ctrl+R / F5',
    closeQuitKeys: isMac ? '⌘W / ⌘Q' : 'Alt+F4 / 窗口关闭'
  };
}

function renderTopStatus() {
  const snap = state.snapshot;
  if (!snap) return;

  const info = getPlatformInfo();
  document.documentElement.dataset.platform = info.platform;

  els.appVersion.textContent = `v${snap.version}`;
  if (snap.powerSaveActive) {
    els.powerPill.classList.add('active');
    els.powerPillText.textContent = `防休眠生效中 · ${snap.runningCount} 款运行`;
  } else if (snap.globalSettings.preventSleep) {
    els.powerPill.classList.remove('active');
    els.powerPillText.textContent = '防休眠待命';
  } else {
    els.powerPill.classList.remove('active');
    els.powerPillText.textContent = '防休眠已关闭';
  }

  els.footerShortcuts.innerHTML = `
    <span>${info.fullscreenKey} 全屏</span>
    <span><kbd>${info.mod}T</kbd> 置顶</span>
    <span><kbd>${info.mod}M</kbd> 静音</span>
    <span><kbd>${info.mod}L</kbd> 专注模式</span>
    <span><kbd>${info.mod}1~4</kbd> 切换游戏</span>
  `;

  els.runtimeMeta.textContent = `Chromium ${snap.chromeVersion} · ${info.osLabel} 独立内核`;
}

function renderGames() {
  const snap = state.snapshot;
  if (!snap) return;
  const info = getPlatformInfo();

  els.gamesGrid.innerHTML = snap.games
    .map((game) => {
      const rt = game.runtime;
      const cfg = game.settings;
      const tags = [];
      if (rt.isRunning) tags.push('<span class="pill pill-running">运行中</span>');
      if (info.isMac && cfg.uaMode === 'windows') tags.push('<span class="pill pill-win">Win UA</span>');
      if (!info.isMac && cfg.uaMode === 'macos') tags.push('<span class="pill pill-win">Mac UA</span>');
      if (rt.isRunning && rt.isMuted) tags.push('<span class="pill pill-muted">已静音</span>');
      if (rt.isRunning && rt.isAlwaysOnTop) tags.push('<span class="pill pill-pinned">置顶中</span>');

      const liveControls = rt.isRunning
        ? `
          <button
            class="tool-btn ${rt.isMuted ? 'warn-active' : ''}"
            data-action="mute"
            data-game-id="${game.id}"
            title="${rt.isMuted ? `取消静音 (${info.mod}M)` : `一键静音 (${info.mod}M)`}"
          >${rt.isMuted ? ICONS.volumeOff : ICONS.volumeOn}</button>
          <button
            class="tool-btn ${rt.isAlwaysOnTop ? 'active' : ''}"
            data-action="pin"
            data-game-id="${game.id}"
            title="${rt.isAlwaysOnTop ? `取消窗口置顶 (${info.mod}T)` : `小窗置顶 (${info.mod}T)`}"
          >${ICONS.pin}</button>
          <button
            class="tool-btn ${rt.focusMode ? 'active' : ''}"
            data-action="focus-mode"
            data-game-id="${game.id}"
            title="${rt.focusMode ? `专注防误触已开启 (${info.mod}L)` : `开启专注防误触 (${info.mod}L)`}"
          >${ICONS.shield}</button>
          <button
            class="tool-btn danger"
            data-action="close"
            data-game-id="${game.id}"
            title="关闭游戏窗口（按住 ${info.altName} 点击可跳过确认强制关闭）"
          >${ICONS.close}</button>
        `
        : '';

      return `
        <article
          class="game-card ${rt.isRunning ? 'running' : ''}"
          style="--game-accent:${escapeHtml(game.accent)};--game-accent-secondary:${escapeHtml(game.accentSecondary)};"
        >
          <div>
            <div class="card-top">
              <div class="card-identity">
                <div class="game-emblem">${escapeHtml(game.badge)}</div>
                <div class="card-title-group">
                  <div class="card-title-row">
                    <span class="card-title">${escapeHtml(game.name)}</span>
                    <span class="shortcut-hint">${escapeHtml(info.mod)}${game.shortcutIndex}</span>
                  </div>
                  <div class="card-subtitle">${escapeHtml(game.englishName)} · ${escapeHtml(game.publisher)}</div>
                </div>
              </div>
              <div class="card-tags">${tags.join('')}</div>
            </div>
            <p class="card-tip">${escapeHtml(game.tips)}</p>
          </div>
          <div class="card-actions">
            <button
              class="primary-btn ${rt.isRunning ? 'is-running' : ''}"
              data-action="${rt.isRunning ? 'focus' : 'launch'}"
              data-game-id="${game.id}"
              type="button"
            >
              ${rt.isRunning ? '切到前台' : '启动游戏'}
            </button>
            <div class="card-controls">
              ${liveControls}
              <button
                class="tool-btn"
                data-action="settings"
                data-game-id="${game.id}"
                title="游戏独立设置（UA / 缓存 / 窗口）"
                type="button"
              >${ICONS.sliders}</button>
            </div>
          </div>
        </article>
      `;
    })
    .join('');
}

function renderGameDrawer(gameId) {
  const game = state.snapshot?.games.find((item) => item.id === gameId);
  if (!game) {
    closeDrawer();
    return;
  }
  const cfg = game.settings;
  const rt = game.runtime;
  const presets = state.snapshot.sizePresets || {};
  const info = getPlatformInfo();

  els.drawerTitle.textContent = `${game.name} · 独立设置`;
  els.drawerSubtitle.textContent = game.url;

  const presetButtons = Object.entries(presets)
    .map(
      ([key, preset]) => `
        <button
          class="secondary-btn"
          type="button"
          data-drawer-action="resize"
          data-game-id="${game.id}"
          data-preset="${key}"
          ${rt.isRunning ? '' : 'disabled'}
        >${escapeHtml(preset.label)}</button>
      `
    )
    .join('');

  els.drawerBody.innerHTML = `
    <div class="setting-section">
      <div class="section-label">浏览器标识（UA 伪装）</div>
      <div class="setting-card">
        <div class="segmented">
          <button
            type="button"
            class="${cfg.uaMode === 'macos' ? 'active' : ''}"
            data-drawer-action="set-ua"
            data-game-id="${game.id}"
            data-ua="macos"
          >macOS Chrome</button>
          <button
            type="button"
            class="${cfg.uaMode === 'windows' ? 'active' : ''}"
            data-drawer-action="set-ua"
            data-game-id="${game.id}"
            data-ua="windows"
          >Windows Chrome</button>
        </div>
        <p class="setting-desc">
          若云游戏提示当前浏览器受限或画质/键鼠模式异常，可切换 <strong>Windows Chrome</strong> 或 <strong>macOS Chrome</strong>，同步伪装 HTTP User-Agent、Client Hints 及 <code>navigator.platform</code>。窗口运行中切换会自动刷新生效。
        </p>
      </div>
    </div>

    <div class="setting-section">
      <div class="section-label">防误触与启动偏好</div>
      <div class="setting-card">
        <div class="setting-row">
          <div class="setting-copy">
            <span class="setting-title">专注防误触模式</span>
            <span class="setting-desc">屏蔽 ${info.blockedFocusKeys} 与误返回键，Esc 始终留给游戏</span>
          </div>
          <label class="switch">
            <input type="checkbox" data-drawer-toggle="focusMode" data-game-id="${game.id}" ${cfg.focusMode ? 'checked' : ''} />
            <span class="switch-track"></span>
          </label>
        </div>
        <div class="setting-row">
          <div class="setting-copy">
            <span class="setting-title">启动时默认置顶</span>
            <span class="setting-desc">适合挂机排队时浮在其他窗口上方</span>
          </div>
          <label class="switch">
            <input type="checkbox" data-drawer-toggle="alwaysOnTopDefault" data-game-id="${game.id}" ${cfg.alwaysOnTopDefault ? 'checked' : ''} />
            <span class="switch-track"></span>
          </label>
        </div>
        <div class="setting-row">
          <div class="setting-copy">
            <span class="setting-title">启动时默认静音</span>
            <span class="setting-desc">后台排队不打扰，排到后按 ${escapeHtml(info.mod)}M 恢复声音</span>
          </div>
          <label class="switch">
            <input type="checkbox" data-drawer-toggle="mutedDefault" data-game-id="${game.id}" ${cfg.mutedDefault ? 'checked' : ''} />
            <span class="switch-track"></span>
          </label>
        </div>
      </div>
    </div>

    <div class="setting-section">
      <div class="section-label">窗口快捷控制${rt.isRunning ? '（运行中）' : '（启动后可用）'}</div>
      <div class="setting-card">
        <div class="action-grid">
          <button class="secondary-btn" type="button" data-drawer-action="fullscreen" data-game-id="${game.id}" ${rt.isRunning ? '' : 'disabled'}>
            ${rt.isFullScreen ? '退出全屏' : '进入全屏'}
          </button>
          <button class="secondary-btn" type="button" data-drawer-action="reload" data-game-id="${game.id}" ${rt.isRunning ? '' : 'disabled'}>
            刷新页面
          </button>
          <button class="secondary-btn" type="button" data-drawer-action="reset-zoom" data-game-id="${game.id}" ${rt.isRunning ? '' : 'disabled'}>
            重置缩放 (100%)
          </button>
          <button class="secondary-btn" type="button" data-drawer-action="pin" data-game-id="${game.id}" ${rt.isRunning ? '' : 'disabled'}>
            ${rt.isAlwaysOnTop ? '取消置顶' : '窗口置顶'}
          </button>
        </div>
        <div class="action-grid">${presetButtons}</div>
        <button class="secondary-btn danger-btn" type="button" data-drawer-action="force-close" data-game-id="${game.id}" ${rt.isRunning ? '' : 'disabled'}>
          强制关闭游戏窗口 (${escapeHtml(info.mod)}W)
        </button>
      </div>
    </div>

    <div class="setting-section">
      <div class="section-label">独立会话与缓存维护</div>
      <div class="setting-card">
        <div class="action-grid">
          <button class="secondary-btn" type="button" data-drawer-action="clear-cache" data-game-id="${game.id}">
            清理网页缓存
          </button>
          <button class="secondary-btn danger-btn" type="button" data-drawer-action="reset-login" data-game-id="${game.id}">
            重置登录状态
          </button>
        </div>
        <p class="setting-desc">
          “清理网页缓存”会保留当前账号登录态；“重置登录状态”仅清除本游戏独立分区的 Cookie 与本地存储，不影响其他游戏。
        </p>
        <div class="meta-box">会话分区：${escapeHtml(game.partition)}</div>
      </div>
    </div>
  `;
}

function renderGlobalDrawer() {
  const g = state.snapshot.globalSettings;
  const info = getPlatformInfo();
  els.drawerTitle.textContent = '全局设置与快捷键';
  els.drawerSubtitle.textContent = `本地数据目录：${state.snapshot.userDataDir}`;

  els.drawerBody.innerHTML = `
    <div class="setting-section">
      <div class="section-label">保活与防误触</div>
      <div class="setting-card">
        <div class="setting-row">
          <div class="setting-copy">
            <span class="setting-title">游戏运行时防休眠 / 防熄屏</span>
            <span class="setting-desc">排队或使用手柄游玩时不触发系统自动息屏断连</span>
          </div>
          <label class="switch">
            <input type="checkbox" data-global-toggle="preventSleep" ${g.preventSleep ? 'checked' : ''} />
            <span class="switch-track"></span>
          </label>
        </div>
        <div class="setting-row">
          <div class="setting-copy">
            <span class="setting-title">关闭窗口与退出二次确认</span>
            <span class="setting-desc">防止打本或排队时误按 ${info.closeQuitKeys} 导致掉线</span>
          </div>
          <label class="switch">
            <input type="checkbox" data-global-toggle="confirmClose" ${g.confirmClose ? 'checked' : ''} />
            <span class="switch-track"></span>
          </label>
        </div>
        <div class="setting-row">
          <div class="setting-copy">
            <span class="setting-title">禁用触控板左右滑动返回</span>
            <span class="setting-desc">防止触控板双指轻扫触发网页后退</span>
          </div>
          <label class="switch">
            <input type="checkbox" data-global-toggle="disableTrackpadSwipe" ${g.disableTrackpadSwipe ? 'checked' : ''} />
            <span class="switch-track"></span>
          </label>
        </div>
        <div class="setting-row">
          <div class="setting-copy">
            <span class="setting-title">启动游戏后自动隐藏大厅</span>
            <span class="setting-desc">随时可通过 ${escapeHtml(info.mod)}0 重新打开盒子大厅</span>
          </div>
          <label class="switch">
            <input type="checkbox" data-global-toggle="hideLauncherOnLaunch" ${g.hideLauncherOnLaunch ? 'checked' : ''} />
            <span class="switch-track"></span>
          </label>
        </div>
      </div>
    </div>

    <div class="setting-section">
      <div class="section-label">${info.osLabel} 快捷键速查</div>
      <div class="setting-card">
        <div class="shortcut-list">
          <div class="shortcut-item"><span>进入 / 退出原生全屏（Esc 留给游戏）</span><span>${info.fullscreenKey}</span></div>
          <div class="shortcut-item"><span>当前游戏窗口置顶</span><span><kbd>${info.mod}T</kbd></span></div>
          <div class="shortcut-item"><span>当前游戏一键静音</span><span><kbd>${info.mod}M</kbd></span></div>
          <div class="shortcut-item"><span>切换专注防误触模式</span><span><kbd>${info.mod}L</kbd></span></div>
          <div class="shortcut-item"><span>快速启动 / 切到指定游戏</span><span><kbd>${info.mod}1</kbd> ~ <kbd>${info.mod}4</kbd></span></div>
          <div class="shortcut-item"><span>唤出盒子大厅</span><span><kbd>${info.mod}0</kbd></span></div>
          <div class="shortcut-item"><span>强制关闭当前游戏</span><span><kbd>${info.mod}W</kbd></span></div>
          <div class="shortcut-item"><span>强制退出云游戏盒子</span><span><kbd>${info.mod}Q</kbd></span></div>
          <div class="shortcut-item"><span>调整 / 重置画面缩放</span><span><kbd>${info.primary}+</kbd> / <kbd>${info.primary}-</kbd> / <kbd>${info.primary}0</kbd></span></div>
        </div>
      </div>
    </div>

    <div class="setting-section">
      <div class="section-label">本地数据与故障排查</div>
      <div class="setting-card">
        <div class="action-grid">
          <button class="secondary-btn" type="button" data-drawer-action="open-data-dir">在${info.fileManagerName}打开目录</button>
          <button class="secondary-btn" type="button" data-drawer-action="open-log">查看诊断日志文件</button>
        </div>
      </div>
    </div>
  `;
}

function renderDiagnosticsDrawer() {
  const diag = state.diagnostics || { entries: [], logPath: '' };
  els.drawerTitle.textContent = '网络诊断日志';
  els.drawerSubtitle.textContent = diag.logPath || '';

  const listHtml =
    diag.entries.length === 0
      ? '<div class="empty-state">本次启动暂无云游戏域名请求失败记录</div>'
      : `<div class="diag-list">${diag.entries
          .map(
            (entry) => `
              <div class="diag-item">
                <div class="diag-head">
                  <span>${escapeHtml(entry.gameName)} · ${escapeHtml(entry.method)}</span>
                  <span class="diag-result">${escapeHtml(entry.result)}</span>
                </div>
                <div class="diag-endpoint">${escapeHtml(entry.endpoint)}</div>
              </div>
            `
          )
          .join('')}</div>`;

  els.drawerBody.innerHTML = `
    <div class="setting-section">
      <div class="setting-card">
        <p class="setting-desc">
          仅记录官方云游戏域名的失败请求路径与状态码，绝不记录手机号、验证码、Token、Query 参数或响应体。
        </p>
        <div class="action-grid">
          <button class="secondary-btn" type="button" data-drawer-action="refresh-diag">刷新列表</button>
          <button class="secondary-btn" type="button" data-drawer-action="open-log">打开日志文件</button>
        </div>
      </div>
    </div>
    <div class="setting-section">
      <div class="section-label">最近失败记录（最多 60 条）</div>
      ${listHtml}
    </div>
  `;
}

function renderDrawer() {
  if (!state.drawer || !state.snapshot) {
    els.drawerBackdrop.classList.add('hidden');
    return;
  }
  const prevScrollTop = els.drawerBody.scrollTop;
  els.drawerBackdrop.classList.remove('hidden');
  if (state.drawer.type === 'game') {
    renderGameDrawer(state.drawer.gameId);
  } else if (state.drawer.type === 'global') {
    renderGlobalDrawer();
  } else if (state.drawer.type === 'diagnostics') {
    renderDiagnosticsDrawer();
  }
  els.drawerBody.scrollTop = prevScrollTop;
}

function renderAll() {
  renderTopStatus();
  renderGames();
  renderDrawer();
}

function openDrawer(drawer) {
  state.drawer = drawer;
  renderDrawer();
}

function closeDrawer() {
  state.drawer = null;
  renderDrawer();
}

async function refreshDiagnostics() {
  state.diagnostics = await window.cloudBox.getDiagnostics();
  const count = state.diagnostics.entries.length;
  els.diagCount.textContent = String(count);
  els.diagCount.classList.toggle('hidden', count === 0);
  if (state.drawer?.type === 'diagnostics') {
    renderDiagnosticsDrawer();
  }
}

els.gamesGrid.addEventListener('click', async (event) => {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const action = button.dataset.action;
  const gameId = button.dataset.gameId;

  if (action === 'launch') {
    state.snapshot = await window.cloudBox.launchGame(gameId);
    renderAll();
  } else if (action === 'focus') {
    state.snapshot = await window.cloudBox.focusGame(gameId);
    renderAll();
  } else if (action === 'mute') {
    state.snapshot = await window.cloudBox.toggleMute(gameId);
    renderAll();
  } else if (action === 'pin') {
    state.snapshot = await window.cloudBox.toggleAlwaysOnTop(gameId);
    renderAll();
  } else if (action === 'focus-mode') {
    state.snapshot = await window.cloudBox.toggleFocusMode(gameId);
    renderAll();
  } else if (action === 'close') {
    state.snapshot = await window.cloudBox.closeGame(gameId, Boolean(event.altKey));
    renderAll();
  } else if (action === 'settings') {
    openDrawer({ type: 'game', gameId });
  }
});

els.drawerBody.addEventListener('click', async (event) => {
  const btn = event.target.closest('button[data-drawer-action]');
  if (!btn) return;
  const action = btn.dataset.drawerAction;
  const gameId = btn.dataset.gameId;

  if (action === 'set-ua') {
    const uaMode = btn.dataset.ua;
    state.snapshot = await window.cloudBox.updateGameSettings(gameId, { uaMode });
    renderAll();
    showToast(uaMode === 'windows' ? '已切换为 Windows Chrome UA' : '已切换为 macOS Chrome UA');
  } else if (action === 'fullscreen') {
    state.snapshot = await window.cloudBox.toggleFullScreen(gameId);
    renderAll();
  } else if (action === 'reload') {
    state.snapshot = await window.cloudBox.reloadGame(gameId, false);
    showToast('已刷新游戏页面');
  } else if (action === 'reset-zoom') {
    state.snapshot = await window.cloudBox.resetZoom(gameId);
    showToast('已重置缩放为 100%');
  } else if (action === 'pin') {
    state.snapshot = await window.cloudBox.toggleAlwaysOnTop(gameId);
    renderAll();
  } else if (action === 'resize') {
    await window.cloudBox.resizeGameWindow(gameId, btn.dataset.preset);
    showToast('已调整游戏窗口尺寸');
  } else if (action === 'force-close') {
    state.snapshot = await window.cloudBox.closeGame(gameId, true);
    renderAll();
    showToast('已强制关闭游戏窗口');
  } else if (action === 'clear-cache') {
    const res = await window.cloudBox.clearGameCache(gameId);
    if (res?.message) showToast(res.message);
  } else if (action === 'reset-login') {
    const res = await window.cloudBox.resetGameLogin(gameId);
    if (res?.message) showToast(res.message);
  } else if (action === 'open-data-dir') {
    await window.cloudBox.openDataFolder();
  } else if (action === 'open-log') {
    await window.cloudBox.openDiagnosticsLog();
  } else if (action === 'refresh-diag') {
    await refreshDiagnostics();
    showToast('诊断记录已刷新');
  }
});

els.drawerBody.addEventListener('change', async (event) => {
  const input = event.target;
  if (!(input instanceof HTMLInputElement)) return;

  if (input.dataset.drawerToggle) {
    const key = input.dataset.drawerToggle;
    const gameId = input.dataset.gameId;
    state.snapshot = await window.cloudBox.updateGameSettings(gameId, { [key]: input.checked });
    renderAll();
  } else if (input.dataset.globalToggle) {
    const key = input.dataset.globalToggle;
    state.snapshot = await window.cloudBox.updateGlobalSettings({ [key]: input.checked });
    renderAll();
  }
});

els.btnGlobalSettings.addEventListener('click', () => {
  openDrawer({ type: 'global' });
});

els.btnDiagnostics.addEventListener('click', async () => {
  await refreshDiagnostics();
  openDrawer({ type: 'diagnostics' });
});

els.drawerClose.addEventListener('click', closeDrawer);
els.drawerBackdrop.addEventListener('click', (event) => {
  if (event.target === els.drawerBackdrop) closeDrawer();
});

window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && state.drawer) {
    closeDrawer();
  }
});

async function init() {
  window.cloudBox.onStateUpdated((snapshot) => {
    state.snapshot = snapshot;
    renderAll();
  });

  state.snapshot = await window.cloudBox.getInitialState();
  renderAll();
  await refreshDiagnostics();
}

init();
