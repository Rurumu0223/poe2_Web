# Tauri 2 桌面托盘壳构建方案与宿主契约规范

> **协作定位与硬边界**：
> - **Tauri 2 壳子侧（Codex 负责）**：只负责 Windows 安装包、系统托盘与右键菜单、便携 Node.js 运行时托管、`server.mjs` 生命周期守护、本地 `pob4agents2` 路径探测与引导、以及本体/资源包/汉化包与客户端更新管理。
> - **`poe2_Web` 业务侧（Gemini / 核心业务团队负责）**：负责全部配装解析、编年史三语词缀、面板分类、技能/天赋/宝珠对比、配装库、以及**双层解耦智能体协议层与可插拔适配器（重点兼容 Codex / DSH / Antigravity）**。
> - **禁止越界**：Tauri 壳子**不得**在 Rust 侧重写任何 PoB2 调用、词缀解析、配装存储或智能体协议逻辑；所有业务状态均以 `poe2_Web` 本地 HTTP API 为唯一真源。

---

## 1. 总体分层架构

```mermaid
flowchart TB
    subgraph Shell["Tauri 2 桌面托盘壳（Rust · 仅系统与分发层）"]
        Tray["Windows 系统托盘菜单<br/>打开查看器 / 状态 / 更新 / 退出"]
        Mgr["Sidecar 进程守护<br/>便携 node.exe + server.mjs"]
        Detect["pob4agents2 探测与引导<br/>不捆绑 GPL-3.0 二进制"]
        Updater["三包与客户端更新检查<br/>app / assets / l10n"]
    end

    subgraph Core["poe2_Web 核心业务服务（Node.js · 零构建）"]
        HTTP["server.mjs (127.0.0.1:PORT)"]
        Biz["配装库 / 编年史三语词缀 / 面板来源 / 图标加速"]
        AgentLayer["双层解耦智能体层<br/>统一分析协议 + 适配器 (Codex / DSH / Antigravity)"]
    end

    subgraph UI["现有纯原生 Web 前端（dist/）"]
        Browser["默认浏览器打开（第一阶段）<br/>未来可直接切 Tauri WebView2 窗口"]
    end

    Engine["本机 pob4agents2 (pob2.exe)"]

    Mgr -->|"环境变量 + 启动/优雅关闭"| HTTP
    Tray -->|"打开 http://127.0.0.1:PORT/"| Browser
    Browser <-->|"同源 HTTP / JSON"| HTTP
    HTTP --> Biz
    HTTP --> AgentLayer
    Biz --> Engine
    AgentLayer --> Engine
```

---

## 2. 仓库与目录隔离规范（同仓隔离，最终打包合并）

1. **同仓子目录隔离（`poe2_Web/desktop/`）**：
   - Tauri 2 全部构建工程与打包工具统一放在 **`poe2_Web/desktop/`** 子目录内（包含 `desktop/src-tauri/`、`desktop/package.json` 等）；
   - **严禁**向 `poe2_Web` 根目录写入 `package.json`、`Cargo.toml`、`Cargo.lock`、`node_modules/` 或构建产物；
   - `.gitignore` 已忽略 `/desktop/node_modules/`、`/desktop/src-tauri/target/` 与 `/desktop/src-tauri/gen/`。
2. **保持 `poe2_Web` 零构建可独立运行**：`poe2_Web` 的便携模式（双击 `start.cmd` 或 `node server.mjs`）必须永远保持独立可用，不依赖 `desktop/` 也能开发与调试；`scripts/build-releases.mjs` 打包纯网页版时自动跳过 `desktop/`。
3. **打包时自动合并**：Tauri 在 `desktop/` 内构建 Windows 安装包时，直接向上级目录读取 `poe2_Web` 的业务文件（`*.mjs`、`dist/`、`assets/`、`l10n/`、`scripts/`）+ 一份便携版单文件 `node.exe`（Windows x64 官方包提取，无需整套 npm），合并打入最终安装包。

---

## 3. 壳子 ↔ `server.mjs` 硬契约（防不兼容核心条款）

以下 6 条契约由双方共同遵守，任何一方改动前必须同步更新本文档：

### 3.1 环境变量契约（壳子启动 `node.exe server.mjs` 时传入）

| 环境变量 | 必填 | 默认值（独立运行时） | 壳子侧职责与语义 |
| --- | --- | --- | --- |
| `POB_GUIDE_PORT` | 建议传 | `4387` | 壳子可优先检测 `4387` 是否空闲，若被非本服务占用则分配一个空闲端口并传入。 |
| `POE2_WEB_DATA_DIR` | **安装版必传** | `poe2_Web` 根目录 | **防 `Program Files` 只读报错关键项**：壳子必须传入用户可写目录（如 `%LOCALAPPDATA%\poe2_Web`）。`server.mjs` 将 `.art-cache/`、`.l10n-cache/`、`.assets-cache/`、`.server-state-<port>.json` 与未来分析工区全部写入此目录，只读安装目录绝不写文件。 |
| `POE2_SHUTDOWN_TOKEN` | 建议传 | 随机生成 | 壳子生成一次性随机口令传入，退出托盘时用该口令调用 `POST /api/shutdown` 优雅停服。 |
| `POB4AGENTS2_DIR` | 可选 | 自动探测 | 若用户在托盘里手动指定了 `pob4agents2` 安装目录，则通过此变量传入。 |
| `POB2_RUNTIME_DIR` | 可选 | 自动探测 | 仅当用户自定义独立 PoB2 运行目录时传入；历史配装库 `<runtime>/guide-history/` 自动跟随此目录。 |
| `POE2_L10N_URL` | 可选 | `l10n-latest` Release | 若启用自定义镜像或公开数据仓库，壳子可统一注入。 |

> **启动参数约定**：壳子启动 `node.exe server.mjs` 时**不要传 `--open`**，由 Tauri 托盘自己决定何时打开默认浏览器（或未来的 WebView 窗口）。

### 3.2 就绪握手与健康检查契约

- **就绪探测**：
  - `server.mjs` 监听成功后会向 `stdout` 输出标准单行就绪信号：`READY {"origin":"http://127.0.0.1:<port>","port":<port>,"pid":<pid>}`（并保留原有 `Local: http://127.0.0.1:<port>` 兼容）。
  - 壳子也可轮询 `GET http://127.0.0.1:<port>/api/status`（超时 10 秒，间隔 150ms），确认返回 HTTP 200 且 `service === "pob2-guide"`。
- **状态展示（供托盘菜单使用）**：
  - `GET /api/status` 返回 `{ service, installed, engine, version, setupMessage, serverStamp, history, slots, reference }`；
  - `GET /api/l10n/status` 返回 `{ patch, updatedAt, source, slugCount, overrideSlugs, artSource, artCount }`；
  - 托盘里的「查看 PoB2 状态」「当前汉化版本」直接消费这两个接口，禁止在 Rust 侧重复实现状态探测。

### 3.3 进程退出与防僵尸进程契约

1. 用户在托盘点击「退出」或壳子即将自更新时：
   - 先调用 `POST http://127.0.0.1:<port>/api/shutdown`，请求头携带 `X-Server-Token: <POE2_SHUTDOWN_TOKEN>`；
   - 等待最多 `2000 ms` 让 `server.mjs` 正常退出；
   - 超时后由 Tauri 强杀该子进程（Windows 建议绑定 Job Object，确保壳子异常崩溃时不会遗留孤儿 `node.exe`）。
2. **禁止杀 `pob2` 以外的无主进程**：只管理自己 spawn 出来的子进程。

### 3.4 安全头、同源校验与未来 WebView2 兼容规范

`server.mjs` 对所有请求实施严格本地安全检查：
- 校验 `Host === 127.0.0.1:<port>`、`Origin === http://127.0.0.1:<port>`（若存在）、禁止 `Sec-Fetch-Site: cross-site`；
- 响应头包含 `Content-Security-Policy: ... frame-ancestors 'none'`。

因此 **Tauri 壳子必须遵守**：
1. **第一阶段（托盘 + 默认浏览器）**：使用系统默认浏览器直接打开 `http://127.0.0.1:<port>/`。
2. **未来阶段（若启用独立桌面窗口 / WebView2）**：
   - WebView 顶层窗口必须**直接导航到 `http://127.0.0.1:<port>/`**，**严禁**从 `tauri://localhost` 用 `<iframe>` 嵌入或跨域 `fetch` 调本地服务；
   - 必须拦截所有外部链接（如 `https://poe2db.tw/...`、`target="_blank"`）改用系统默认浏览器打开，避免在应用窗口内跳走。
3. **托盘自身调用本机 HTTP 接口**（如 `/api/status`、`/api/shutdown`）：Rust HTTP 客户端默认不带 `Origin` 与 `Sec-Fetch-Site`，只需确保 `Host` 为 `127.0.0.1:<port>` 即可直接通过校验。

### 3.5 三包更新边界（与已落地的分包体系对齐）

本仓库已按 `scripts/build-releases.mjs` 拆分为三套独立资产：
- **本体（`app`）**：由 **Tauri Updater** 负责检查与升级（安装包或客户端更新）；
- **资源包（`assets-latest`）**：含 `assets-manifest.json`、`art-index.json.gz` 与按 PoB2 树版本区分的 `tree/0_5/*`、`tree/1_0/*`，可由壳子或服务端按需增量更新至 `POE2_WEB_DATA_DIR/.assets-cache/`；
- **汉化词缀包（`l10n-latest`）**：含 `l10n-manifest.json`、`poe2db-mods.json.gz`，已由 `server.mjs` 的 `POST /api/l10n/update` 完整承接（优先拉 Release，私有/断网自动直连 `poe2db.tw` 同步），**壳子菜单若提供「更新汉化词库」，直接调该接口即可，不要重复写下载逻辑**。

### 3.6 网络代理与合规红线

- **网络代理**：Windows 环境下用户常用 Clash Verge 等系统代理（如 `127.0.0.1:7897`），Tauri 的更新检查必须尊重 Windows 系统代理，不得绕过或覆盖用户代理设置。
- **GPL-3.0 边界**：不得将 `pob4agents2`（`pob2.exe`）二进制捆绑进 Tauri 安装包；检测到未安装或未 `bootstrap` 时，托盘或页面引导用户通过官方安装流程初始化，并支持用户在托盘选择自定义 `pob4agents2` 文件夹。

### 3.7 本体热更新计划内重启契约（Planned Reload）

当用户在网页「环境配置中心」完成程序本体热更新（`.app-update/` 校验落盘）后，后端在桌面宿主模式下会按以下约定主动请求托盘壳执行计划内重启：
1. 后端先在 stdout 输出单行标记：`RELOAD {"reason":"app-update","version":"0.2.1","preferredPort":4387}`；
2. 后端关闭 HTTP 监听后，以约定退出码 **`75`**（`PLANNED_RELOAD_EXIT_CODE`）退出；
3. 托盘壳（`desktop/src-tauri/src/main.rs` + `service.rs`）检测到子进程退出码为 `75` 时：
   - **不得记为意外崩溃**（不写入“意外退出”日志、不计入 60 秒反复崩溃退避、不弹故障提示）；
   - **优先复用上一次的监听端口**（`preferred_port`）重新启动 `payload/web/server.mjs`（入口 `server.mjs` 会同进程 `import()` 委托到 `.app-update/server.mjs`，PID 保持一致），使浏览器当前页签在原地址无缝重连并自动刷新到新版本；
   - 若原端口恰好在重启瞬间被其他程序占用而回退到新端口，托盘壳在就绪后主动用默认浏览器打开新的 `origin`，避免页面停在旧端口。

---

## 4. Tauri 壳子分期交付清单（给 Codex 的执行路线）

### M1 — 最小可用托盘壳（MVP，优先交付）
- 单实例锁（重复启动只弹出通知或直接打开当前网页，不重复起第二个服务）。
- 自动选定可用端口（优先 `4387`），配置 `POE2_WEB_DATA_DIR=%LOCALAPPDATA%\poe2_Web` 与 `POE2_SHUTDOWN_TOKEN`，以无黑框 Sidecar 模式拉起内置便携 `node.exe` + `server.mjs`。
- 右下角系统托盘图标与右键菜单：
  - **打开配装查看器**（默认浏览器打开 `http://127.0.0.1:<port>/`）
  - **PoB2 状态**（读取 `/api/status` 显示引擎就绪 / 待初始化 / 选择 `pob4agents2` 目录）
  - **更新汉化词库**（触发 `POST /api/l10n/update` 或跳转页面提示）
  - **检查新版**（对接 GitHub Release 检查本体版本并引导下载）
  - **重启本地服务** / **退出**（优雅停服 + 清理子进程）
- 产出 Windows 安装包（NSIS / MSI）与免安装便携版。

### M2 — 更新与诊断打磨
- 接入 Tauri Updater 插件（签名校验）实现本体平滑更新；
- 托盘增加「查看日志目录」「开机自启」开关；
- 支持记住用户手动指定的 `pob4agents2` 目录（持久化到 `%LOCALAPPDATA%\poe2_Web\launcher.json`）。

### M3 — 可选独立窗口 / 悬浮窗（按需）
- 在不改动前端代码的前提下，新增菜单项「在桌面窗口中打开」，用 Tauri WebView2 直接加载 `http://127.0.0.1:<port>/`，外部 `poe2db.tw` 链接自动交由默认浏览器打开。

---

## 5. `poe2_Web` 业务侧同步改造清单（我们这边执行）

为确保与上述 Tauri 壳子 100% 无缝衔接，并推进智能体双层解耦，业务侧按以下两步改造：

1. **宿主契约适配（先行落地，改动小、零破坏）**：
   - `server.mjs`、`art.mjs`、`mod-affixes.mjs` 支持读取 `POE2_WEB_DATA_DIR`（默认仍为仓库根目录，完全兼容现有 `start.cmd`）；
   - `server.mjs` 支持外部传入 `POE2_SHUTDOWN_TOKEN`，并在监听就绪后打印 `READY {...}` 标准行；
   - 保持所有现有 API 与静态路径不变。
2. **智能体双层解耦架构（核心业务主线）**：
   - **协议层**：独立分析工区（放在 `POE2_WEB_DATA_DIR/analysis/`）、独立 PoB2 `analysis` 槽位、统一的 `AnalysisReport` JSON Schema（所有发现均携带 `slotKey` / `statKey` / `gemId` / `nodeId` 与 PoB2 实测差值），前端渲染可点击高亮定位的「分析发现卡片」；
   - **可插拔适配器层（首批重点兼容三家）**：
     1. **Codex**（App Server / CLI 会话创建、结构化返回与跳回原会话追问）；
     2. **DSH**（本地工作区会话与结果回写协议）；
     3. **Antigravity**（本地对话/MCP 工具联动与结果回写）。
