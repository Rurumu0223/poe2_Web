# Windows 托盘壳

实现位于 `desktop/`，按 [Gemini 宿主契约](../gemini/tauri-shell-contract.md) 的 M1 范围交付 Windows x64 NSIS 安装包与免安装 ZIP。便携版解压后启动 `poe2-web-desktop.exe`，保留同目录的 `payload/`。安装版通过开始菜单启动。两个版本都随包提供 Node.js，默认从系统托盘打开浏览器。

## 托盘功能

| 操作 | 行为 |
| --- | --- |
| 打开配装查看器 | 用默认浏览器打开当前 `http://127.0.0.1:<port>/`。左键点击托盘图标或重复启动程序也会打开当前查看器。 |
| 查看 PoB2 状态 | 读取 `/api/status`，显示引擎状态和版本。缺少程序或引擎待初始化时，可打开官方说明。 |
| 选择 pob4agents2 目录 | 接受含 `bin/pob2.exe` 或 `pob2.exe` 的目录，保存后重启本地服务。恢复自动查找可清除该设置，后端继续按默认安装位置、同级目录和 PATH 探测。 |
| 检查客户端新版 | 通过 WinHTTP 默认系统和用户代理读取 GitHub 最新发布，按 SemVer 检查。新版可在浏览器中下载。发布本体时应把对应 `vX.Y.Z` 设为 Latest。匿名查询遇到私有仓库或没有 Latest 发布时，可在浏览器登录后查看。 |
| 查看资源包发布 | 在默认浏览器打开 `assets-latest`。当前安装版随客户端提供天赋图集，重新安装客户端可更新图集。 |
| 当前汉化版本和更新汉化词库 | 分别读取 `/api/l10n/status`、调用 `POST /api/l10n/update`。词库来源、校验及回退由后端处理。 |
| 重启本地服务和退出 | 用本次启动的令牌请求 `/api/shutdown`，最多等待两秒，再结束自己启动的 Node 进程。 |

## 进程与本地数据

- 同一 Windows 登录会话仅启动一个托盘壳。壳优先使用 `4387`，被占用时为自己的服务选空闲端口。以子进程 stdout 的 `READY` 为准，校验 PID、端口和地址。10 秒内没有握手则报错。
- `server.mjs` 作为 Node 子进程在后台运行。壳将它加入 Windows Job Object，壳异常退出时系统会回收这一个 Node。PoB2 引擎进程沿用引擎自身的生命周期。服务异常退出后会自动尝试恢复，一分钟内反复退出时提示手动重启。
- 网页本体更新按[宿主契约 3.7](../gemini/tauri-shell-contract.md#37-本体热更新计划内重启契约planned-reload)以退出码 `75` 请求计划内重启。壳优先复用上次 `READY` 确认的端口，浏览器可在同一地址重连。原端口被占用时，壳等待新地址就绪，再用默认浏览器打开。该次重启独立于普通崩溃退避。
- `%LOCALAPPDATA%\poe2_Web` 保存 `launcher.json`、启动日志 `launcher.log`、当前一轮 Node 日志 `server.log`，也作为后端缓存和状态目录。在托盘设置过 PoB2 目录时，壳通过 `POB4AGENTS2_DIR` 传入。环境中的 `POB2_RUNTIME_DIR`、`POE2_L10N_URL` 继续由后端读取。
- 随包业务文件与 Node 分别在 `payload/web/` 和 `payload/node.exe`。如果业务树已有 `agents/`，打包会把它随服务一起复制。托盘通过现有 HTTP 接口工作。PoB2 由用户从官方安装，并按官方步骤初始化。

## Windows 构建

开发机需要 Rust 稳定版 MSVC x64、Visual Studio 2022 C++ Build Tools 和 Windows SDK。脚本下载官方 Node.js `24.22.3` Windows x64 ZIP，校验 ZIP 和 `node.exe` 的 SHA-256，并用随附的 npm 在 `desktop/` 安装锁定的 Tauri CLI。分发只包含 `node.exe` 和 Node 许可证。

```powershell
Set-Location C:\POE2\poe2_Web\desktop

# 联调上层目录中的 server.mjs
powershell -NoProfile -ExecutionPolicy Bypass -File .\build.ps1 -Action Dev

# 构建 Windows x64 NSIS 安装包及便携 ZIP
powershell -NoProfile -ExecutionPolicy Bypass -File .\build.ps1 -Action Build
```

每次构建发布到 `desktop/out/build-<时间>-<编号>/`。脚本在组装便携目录、ZIP 和安装包后才发布该目录，已启动的便携版继续读取原目录中的 `payload/`。使用便携版时解压完整 ZIP，安装版可以直接运行 `*-setup.exe`。启动新版前先通过托盘退出旧版，避免单实例锁将启动请求转给旧版。发布新版本时同步 `desktop/package.json`、`package-lock.json`、`src-tauri/Cargo.toml`、`Cargo.lock`、`tauri.conf.json` 的版本。

```powershell
# 用实际打包文件验证状态、备用端口、令牌和优雅停服
powershell -NoProfile -ExecutionPolicy Bypass -File .\build.ps1 -Action Prepare
$env:Path = "$env:USERPROFILE\.cargo\bin;$env:Path"
cargo test --manifest-path .\src-tauri\Cargo.toml --locked --target x86_64-pc-windows-msvc
```

签名自动更新属于契约 M2，接入时需要 Windows 更新产物、发布公钥和端点。M1 的客户端与资源包更新由托盘引导到发布页，汉化包可以直接触发更新。

## 验证记录

- Windows x64 生成了 NSIS 安装包和便携 ZIP。
- Rust 联调用例使用打包后的真实后端，验证了端口回退、PoB2 与汉化状态、无效关停令牌被拒以及有效令牌触发优雅退出。
- 解压便携 ZIP 后在 `4387` 被占用的情况下启动，确认能打开网页接口并读出本机 PoB2 引擎及词库版本。结束该 Node 进程后，托盘壳自动恢复服务。强制结束托盘壳后，Windows 回收了它启动的 Node。
- 用便携程序和本地发布镜像连续执行了两次本体更新。起始端口为 `4387` 已被占用时分配的备用端口，两次重启都在原地址提供新版本。原端口在重启时被占用的分支由 Rust 联调用例覆盖。
- 自动化工具未提供 Windows 通知区域的可操作窗口，托盘菜单点击与安装向导仍需手动验收。
