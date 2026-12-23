<img src="assets/icon.svg" width="64" height="64" alt="">

# 云游戏盒子（Windows / macOS）

面向 **Windows 与 macOS** 的轻量化 Electron 云游戏桌面客户端壳子，参考 [TimekeeperXY/yun-mingchao-desktop](https://github.com/TimekeeperXY/yun-mingchao-desktop) 思路并针对多游戏与桌面网页端痛点做了深度增强。

内置游戏库：
- **云·鸣潮**（`https://mc.kurogames.com/cloud/#/`）
- **云·原神**（`https://ys.mihoyo.com/cloud/#/`）
- **云·星穹铁道**（`https://sr.mihoyo.com/cloud/#/`）
- **云·绝区零**（`https://zzz.mihoyo.com/cloud-feat/#/`）

## 解决的网页端核心痛点

- **盒子大厅 + 独立游戏窗口多开**：每个游戏在独立窗口和独立持久化会话分区（`persist:cloudbox-*`）中运行，登录态互不干扰，支持同时多开排队。
- **Esc 留给游戏，不再误退全屏**：开启 `disableHtmlFullscreenWindowResize`，原生全屏（`F11` / macOS `⌃⌘F`）与网页内部全屏解耦，游戏内按 `Esc` 呼出菜单不会退出全屏。
- **鼠标锁定与官方登录兼容**：放行官方域名的 `pointerLock` / 剪贴板写入 / 桌面通知权限，登录弹窗留在客户端内完成；清除 Electron 默认 UA 避免官方 SDK 兼容报错。
- **按游戏切换 Windows / macOS Chrome UA 伪装**：默认匹配当前系统，也支持针对单款游戏一键切换为 `Windows Chrome` 或 `macOS Chrome`，同步伪装 HTTP `User-Agent`、`Sec-CH-UA-*` Client Hints 及 `navigator.platform` / `navigator.userAgentData`。
- **防误触与触控板保护**：关闭 Chromium 触控板双指左右滑返回手势；提供专注防误触模式（屏蔽误刷新、误隐藏与 `Alt/Option+方向键` 误返回）及关闭/退出二次确认。
- **可靠退出与强制退出**：正确接管云游戏网页 `beforeunload` 防止静默卡死无法关闭，提供一键强制关闭当前游戏与强制退出客户端。
- **后台不断连与防休眠保活**：禁用 Chromium 后台降频/冻结（切窗口看攻略不掉排队）；游戏窗口运行期间自动启用 `powerSaveBlocker` 防止手柄游玩或挂机排队时熄屏断连。
- **排队 / 挂机辅助**：支持一键静音、小窗置顶、预设窗口尺寸，以及单游戏“清理网页缓存（保留登录）”与“重置登录状态”。

## 快捷键

| 功能 | macOS | Windows |
| --- | --- | --- |
| 进入 / 退出原生全屏（`Esc` 留给游戏） | `⌃⌘F` / `F11` | `F11` |
| 当前游戏窗口置顶 / 取消置顶 | `⌥⌘T` | `Ctrl+Alt+T` |
| 当前游戏一键静音 / 恢复声音 | `⌥⌘M` | `Ctrl+Alt+M` |
| 切换专注防误触模式 | `⌥⌘L` | `Ctrl+Alt+L` |
| 快速启动 / 切到对应游戏 | `⌥⌘1` ~ `⌥⌘4` | `Ctrl+Alt+1` ~ `Ctrl+Alt+4` |
| 唤出盒子大厅 | `⌥⌘0` | `Ctrl+Alt+0` |
| 强制关闭当前游戏（跳过确认） | `⌥⌘W` | `Ctrl+Alt+W` |
| 强制退出云游戏盒子（跳过确认） | `⌥⌘Q` | `Ctrl+Alt+Q` |
| 调整 / 重置当前游戏画面缩放 | `⌘+` / `⌘-` / `⌘0` | `Ctrl++` / `Ctrl+-` / `Ctrl+0` |

## 下载与安装

可在 [GitHub Releases](https://github.com/yifa1997/cloud-game-box/releases) 下载预构建安装包：

- **Windows (x64)**：
  - `CloudGameBox-Setup-*-win-x64.exe`：标准 NSIS 安装包（可创建桌面与开始菜单快捷方式，卸载保留登录数据）
  - `CloudGameBox-Portable-*-win-x64.exe`：免安装便携版
- **macOS (macOS 13+)**：
  - `CloudGameBox-*-mac-arm64.dmg`：Apple Silicon（M 系列芯片）
  - `CloudGameBox-*-mac-x64.dmg`：Intel 芯片

> 当前构建未做商业代码签名 / Apple Developer ID 公证：
> - **Windows**：首次运行如触发 SmartScreen 未知发布者提示，点击「更多信息 → 仍要运行」即可。
> - **macOS**：将应用拖入「应用程序」后，如提示“无法验证开发者”或“已损坏”，请右键「打开」或在终端执行：
>   ```bash
>   xattr -cr /Applications/云游戏盒子.app
>   ```

## 开发与本地打包

需要 Node.js 20+（支持 Windows 10/11 与 macOS 13+）：

```bash
# 安装依赖
npm install

# 启动客户端（Windows & macOS 通用）
npm start

# 运行核心单元测试
npm test

# Windows 本地打包（同时生成 NSIS 安装包与 Portable 便携版）
npm run dist:win

# macOS 本地打包（Apple Silicon / Intel DMG）
npm run dist:mac:arm64
npm run dist:mac:x64
```

本地配置、登录会话及隐私脱敏后的网络诊断日志位于：
- **macOS**：`~/Library/Application Support/CloudGameBox/`
- **Windows**：`%APPDATA%\CloudGameBox\`

### GitHub Actions 云端自动构建

工作流位于 [`.github/workflows/release.yml`](.github/workflows/release.yml)：

- 推送 `main` 或发起 PR：自动运行单元测试。
- 推送 `v*` 标签：同时在 Windows x64、macOS arm64、macOS x64 Runner 上打包安装程序与 SHA-256 校验文件，并自动发布到 GitHub Releases。
- Actions → `CI & Cross-Platform Release` → `Run workflow`：手动触发双端构建并下载 Artifacts。

## 致谢与免责声明

- 本项目参考了 [TimekeeperXY/yun-mingchao-desktop](https://github.com/TimekeeperXY/yun-mingchao-desktop)（MIT License）的 Electron 桌面封装思路。
- 本项目为个人开源的非官方桌面外壳，仅加载各游戏官方云游戏网页，与库洛游戏、米哈游（HoYoverse）均无隶属或授权关系；所有游戏商标、美术与云游戏服务均归对应官方所有。
- 本项目原创代码采用 [MIT License](LICENSE) 开源。
