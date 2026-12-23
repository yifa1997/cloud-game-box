<img src="assets/icon.svg" width="64" height="64" alt="">

# 云游戏盒子（macOS）

面向 macOS 的轻量化 Electron 云游戏桌面客户端壳子，参考 [TimekeeperXY/yun-mingchao-desktop](https://github.com/TimekeeperXY/yun-mingchao-desktop) 思路并针对多游戏与 macOS 网页端痛点做了深度增强。

内置游戏库：
- **云·鸣潮**（`https://mc.kurogames.com/cloud/#/`）
- **云·原神**（`https://ys.mihoyo.com/cloud/#/`）
- **云·星穹铁道**（`https://sr.mihoyo.com/cloud/#/`）
- **云·绝区零**（`https://zzz.mihoyo.com/cloud-feat/#/`）

## 解决的 macOS 网页端核心痛点

- **盒子大厅 + 独立游戏窗口多开**：每个游戏在独立窗口和独立持久化会话分区（`persist:cloudbox-*`）中运行，登录态互不干扰，支持同时多开排队。
- **Esc 留给游戏，不再误退全屏**：开启 `disableHtmlFullscreenWindowResize`，原生全屏（`⌃⌘F` / `F11`）与网页内部全屏解耦，游戏内按 `Esc` 呼出菜单不会退出全屏。
- **鼠标锁定与官方登录兼容**：放行官方域名的 `pointerLock` / 剪贴板写入 / 桌面通知权限，登录弹窗留在客户端内完成；清除 Electron 默认 UA 避免官方 SDK 兼容报错。
- **按游戏切换 Windows Chrome UA 伪装**：支持针对单款游戏一键切换为 `Windows Chrome`，同步伪装 HTTP `User-Agent`、`Sec-CH-UA-*` Client Hints 与 `navigator.platform` / `navigator.userAgentData`。
- **防误触与触控板保护**：关闭 Chromium 触控板双指左右滑返回手势；提供专注防误触模式（屏蔽 `⌘R` / `F5` / `⌘H` 与 `Option/Alt+方向键` 误返回）及关闭/退出二次确认。
- **后台不断连与防休眠保活**：禁用 Chromium 后台降频/冻结（切窗口看攻略不掉排队）；游戏窗口运行期间自动启用 `powerSaveBlocker` 防止手柄游玩或挂机排队时熄屏断连。
- **排队 / 挂机辅助**：支持一键静音（`⌥⌘M`）、小窗置顶（`⌥⌘T`）、预设窗口尺寸，以及单游戏“清理网页缓存（保留登录）”与“重置登录状态”。

## 快捷键

| 快捷键 | 功能 |
| --- | --- |
| `⌃⌘F` / `F11` | 进入 / 退出客户端原生全屏（`Esc` 留给游戏处理） |
| `⌥⌘T` | 当前游戏窗口置顶 / 取消置顶 |
| `⌥⌘M` | 当前游戏一键静音 / 恢复声音 |
| `⌥⌘L` | 切换专注防误触模式 |
| `⌥⌘1` ~ `⌥⌘4` | 快速启动或切到对应游戏窗口 |
| `⌥⌘0` | 唤出盒子大厅 |
| `⌥⌘W` | 强制关闭当前游戏窗口（跳过确认，卡死或无法关闭时使用） |
| `⌥⌘Q` | 强制退出云游戏盒子（跳过确认，立即退出全部窗口） |
| `⌘+` / `⌘-` / `⌘0` | 调整 / 重置当前游戏画面缩放 |

## 开发与打包

需要 macOS 13+ 及 Node.js 20+：

```bash
# 安装依赖
npm install

# 启动客户端
npm start

# 运行核心单元测试
npm test

# 构建 macOS Apple Silicon (arm64) DMG
npm run dist:mac:arm64

# 构建 macOS Intel (x64) DMG
npm run dist:mac:x64
```

本地配置、登录会话及隐私脱敏后的网络诊断日志位于：
`~/Library/Application Support/CloudGameBox/`

### 首次打开未公证包说明

本地构建或 GitHub Actions 构建的 DMG 采用临时签名（ad-hoc），未经过 Apple Developer ID 公证。如果 macOS 提示“无法验证开发者”或“已损坏”，将应用拖入「应用程序」后执行以下命令即可正常启动：

```bash
xattr -cr /Applications/云游戏盒子.app
```

### GitHub Actions 自动构建

工作流位于 [`.github/workflows/macos-release.yml`](.github/workflows/macos-release.yml)：

- 推送 `main` 或发起 PR：自动运行单元测试。
- 推送 `v*` 标签：在 macOS `arm64` 与 `x64` Runner 上自动打包 DMG 与 SHA-256 校验文件并发布到 GitHub Releases。
- Actions → `CI & macOS Release` → `Run workflow`：手动触发构建并下载 Artifacts。

## 致谢与免责声明

- 本项目参考了 [TimekeeperXY/yun-mingchao-desktop](https://github.com/TimekeeperXY/yun-mingchao-desktop)（MIT License）的 Electron 桌面封装思路。
- 本项目为个人开源的非官方桌面外壳，仅加载各游戏官方云游戏网页，与库洛游戏、米哈游（HoYoverse）均无隶属或授权关系；所有游戏商标、美术与云游戏服务均归对应官方所有。
- 本项目原创代码采用 [MIT License](LICENSE) 开源。
