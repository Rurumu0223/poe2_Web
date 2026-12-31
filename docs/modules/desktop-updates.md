# 本地服务、托盘、数据更新和发布

[开发首页](../README.md) · [接口](../interfaces.md) · [校验规则](../data-validation.md) · [启动和发布命令](../../README.md)

## 选择安装目录

Windows 目录选择框在鼠标所在显示器打开。仅对本次选择框及其所属窗口进行置顶，关闭时释放窗口与计时器。路径以 UTF-8 返回，取消时不改动原路径。

## 哪一份代码在运行

[源码启动脚本](../../start.cmd) 或 `node server.mjs` 启动 [Node 本地服务](../../server.mjs)，默认地址 `http://127.0.0.1:4387/`。`POB_GUIDE_PORT` 可调整端口。网页由 [index.html](../../dist/index.html)、[app.js](../../dist/app.js) 和 [styles.css](../../dist/styles.css) 及模块组成。`dist/` 是直接交付的前端源码。新增页面模块需同步核对服务端 `staticFiles` 白名单、入口导入和打包内容。`serverStamp` 只根据手列的若干文件修改时间生成，无法证明所有前端文件及数据版本都一致。

Windows 桌面版由 Tauri 2 托管 Node，页面在默认浏览器打开。[main.rs](../../desktop/src-tauri/src/main.rs) 管理托盘、菜单与单实例行为，[service.rs](../../desktop/src-tauri/src/service.rs) 管理数据路径、启动、端口和握手，[windows.rs](../../desktop/src-tauri/src/windows.rs) 封装系统访问。启动后读取 `READY` 返回的实际端口。本体重载时服务输出 `RELOAD` 并按约定以 75 退出，宿主尝试复用原端口。源码模式由服务自行安排重启。

| 目录 | 在哪里找 | 内容 |
| --- | --- | --- |
| `root` | 正在执行的 `server.mjs` 所在目录 | 应用逻辑和静态页面，可能已切到覆盖层 |
| `baseRoot` | `POE2_BASE_ROOT` 或内置根目录 | 内置 `l10n/`、`assets/` 和应用基线。桌面包中网页位于 `payload/web` |
| `dataRoot` | `POE2_WEB_DATA_DIR`，源码默认仓库根。桌面优先 `%LOCALAPPDATA%\poe2_Web`，不可写时尝试后备位置 | `launcher.json`、更新覆盖层、数据缓存、清单、分析工区。桌面日志 `launcher.log` |
| `installRoot` | 选中的 pob4agents2 安装 | `bin/pob2.exe` 和 PoB2 引擎。可用 `POB4AGENTS2_DIR` 指定 |
| `runtime` | 以实际引擎状态为准，可用 `POB2_RUNTIME_DIR` 指定 | 配装槽、引擎通信与 `guide-history` 历史库 |

[首次启动探测](../../pob-discovery.mjs)优先保留指定或保存的目录，包括暂时不可访问的磁盘。未指定时检查安装脚本的 `POB2_INSTALL_DIR`、程序相邻目录、用户默认位置、PATH、Scoop 和常见程序目录，优先使用带有引擎清单和桥接文件的安装。最终由工具状态确认计算引擎是否就绪。迁移目录时额外确认历史库实际路径。

Windows 还会读取卸载注册信息、开始菜单和桌面的快捷方式目标、运行中的程序路径，并在固定盘检查少量常见目录，不遍历整盘。额外发现的 pob4agents2 会在环境配置中显示「使用此安装」，确认前不会启动这些程序或写入配置。独立版通过 PoE2 可执行文件及项目清单确认，只显示目录和版本。独立版缺少工具的桥接文件，不能用来替换配套计算引擎。点击重新检测会刷新候选，原目录和配装文件保持不变。见[本机查找测试](../../tests/pob-discovery.test.mjs)。

## 一键更新的依赖顺序

[页面队列](../../dist/app.js) 在启动后和每隔 30 分钟执行静默检查，[侧栏提示](../../dist/update-indicator.js) 根据状态显示。与每十分钟的角色同步分开。勾选组件后才启动对应任务。

1. 本体过旧且选中本体或数据包时，先排入 `app`。`requiresAppVersion` 满足后才继续被阻挡的数据包。界面在 `localStorage` 保存队列，重启后核对实际版本，同版本且有目标提交时还要核对 commit。
2. 从旧版升级时用「一键更新所选组件」并保持页面开启。新版页面恢复旧队列，发现安装版桌面程序落后就插入 `desktop`。如果旧版单独更新本体，刷新后点「更新并重启桌面程序」即可补齐。自 v0.2.53 起单独点本体也会走队列。后台静默检查不会执行安装。
3. 按选择处理 `l10n`、`assets`。任务由 [updater.mjs](../../updater.mjs) 管理。请求被接收只表示已排入任务，看进度接口中的状态、阶段、错误及复验结果。
4. 选中 `pob` 时处理工具和引擎。与其他组件安装互斥。首次安装要选有效目录，已有安装走同一界面的更新流程。

### Windows 安装版覆盖升级

[桌面更新](../../desktop-update.mjs) 核对实际父进程的文件版本、内置 Node 和网页路径、当前用户安装注册记录与卸载路径。已注册的 x64 安装版按是否包含离线 PoB 选择标准或全量安装包。便携版、源码启动或目录不一致时不会自动安装。客户端目录即使包含中文和空格也由 NSIS 使用原注册位置恢复。

桌面任务从当前本体的发布标签读取 Ed25519 签名清单，核对版本、提交、固定文件名、大小与 SHA-256。下载到数据根的 `.desktop-update` 后再次核对安装目录和文件，再以 `/P /UPDATE /NS /R` 启动 NSIS。安装器显示进度、覆盖安装并重启托盘，正常情况下旧本地服务随托盘退出。新服务启动后清理已使用的安装包。页面重连核对桌面版本、本体版本和装备自动读取后才恢复队列。失败时显示原因并停止，不循环重装。专项测试见 [桌面更新回归](../../tests/desktop-update.test.mjs)。

| 组件 | 选择和激活逻辑 | 常见误判 |
| --- | --- | --- |
| 应用 | 下载、校验、解压、检查入口及语法，写 `.app-update`，旧覆盖留在 `.app-update-prev` | 版本满足条件的覆盖层可以接管内置代码。排查旧样式时先核对实际端口、运行版本、commit、覆盖层和页面脚本。源码诊断可临时用 `POE2_SKIP_APP_OVERLAY=1` |
| 词库 | [l10n-store.mjs](../../l10n-store.mjs) 管理 `.l10n-cache/active.json`。比较补丁、`dataRevision`、更新时间和旧缓存兼容情况 | 同游戏补丁可以有新版映射。单类覆盖还要看 `overrides.json` 与来源时间 |
| 静态资源 | [assets-store.mjs](../../assets-store.mjs) 管理 `.assets-cache/active.json`。按代校验图标索引、天赋数据及图集。[图标服务](../../art.mjs) 另有 `.art-cache` | 图集更新、图片缓存和天赋市集选项映射分别检查 |
| 版本与网络 | [SemVer](../../semver.mjs)、[网络访问](../../net-fetch.mjs)、[更新源](../../update-sources.mjs) | 有系统代理与 GitHub 镜像回退，`POE2_GITHUB_MIRROR_BASE_URL` 可配置。远端未知需保留未知状态 |

**Windows 本体更新与目录占用**。服务自行重启和 PoB 子进程都用 `baseRoot` 作工作目录，避免长期占用 `.app-update`。每次安装在 `.app-update-tmp/install-*` 内独立解压和校验，优先在同一卷上重命名目录。旧进程占用根目录时，短暂重试后改为保留根目录，逐项替换里面的文件和子目录，最后切换 `server.mjs` 和版本清单。切换失败时按相反顺序撤销已完成的移动，保留上一版备份。恢复受阻时保留本次工作目录并提示具体路径。清理临时文件失败不影响已经成功的安装。

若下载完成后提示目录被占用，关闭以更新目录为工作目录的终端或正在占用文件的程序，再点击「重试更新」。不要手动删除覆盖层、备份或数据根目录。若服务已经重启，先核对 `/api/updates/check` 的本地来源、版本和提交号，再决定是否需要重试。

词库 `release` 使用已发布并验证的成套关系，`local` 利用本机资料重建，`upstream` 重新同步上游再处理。更新前的确定性校验和人工基准优先级见[验收规则](../data-validation.md)。换代后复查正在使用的配装和清单，旧任务的快照保留当时的解释。

## 工具与引擎版本

[版本探测](../../pob-versions.mjs) 分别读取 pob4agents2 工具版本与 PoB2 引擎清单。工具从发布渠道和 CLI 检查获取目标。引擎先查官方正式发布接口，受限时直连正式发布页。若仍未确认，主分支清单和 CLI 仅提供候选版本，必须核对对应标签下的清单及版本号。拒绝开发版、版本错位和无标签的候选。相同基础版本的开发版低于正式版。

已安装环境中，某一组件的远端信息缺失时，另一组件可以单独升级。复验时检查保留组件的实际版本。首次在线安装需确认缺失组件的目标。侧栏和统一更新队列共用可更新判断，暂时无法确认的组件不会被标为已最新。

[安装与更新](../../pob-updater.mjs) 支持内置离线安装和在线更新。在线流程先确认有效目标，已有工具时尝试保存配装检查点，按需安装工具，再对引擎执行初始化或更新。指定官方引用时按对应版本拉取。完成后重读实际版本，低于目标会报错。诊断时记录安装前、目标、安装后和来源四项。若暂存 DLL 写入失败，检查目录写权限、其他进程和安全软件拦截记录。失败后暂存子目录可能已被清理。

Windows 工具包自 pob4agents2 0.2.22 起用 `sea-files.txt` 替代 `cpu_worker.cjs`。在线安装先核验上游签名、压缩包摘要、顶层文件、必要组件和新版清单，全部通过后再停止旧工具。替换失败会恢复已备份的工具文件及旧工作进程脚本。离线安装包构建按工具版本使用同一份顶层文件表。

PoB2 0.27.0 的部分暗金同时包含历史版本 `Version` 和可选变体 `Variant`。[暗金索引](../../scripts/build-uniques-index.mjs)重建时分别筛选两者，并在过滤历史词条前按原始行数划分固有词。仅有旧式变体标记的条目沿用旧版规则。

## 构建和发布的边界

| 入口 | 产物与副作用 |
| --- | --- |
| [desktop/build.ps1](../../desktop/build.ps1) | `Prepare / Dev / Build`，准备 Node 和网页负载，构建 Windows 安装包及便携包。`-OfflinePobDirectory` 用于包含已初始化工具与引擎的全量安装包 |
| [build-releases.mjs](../../scripts/build-releases.mjs) | 选中词库时重建派生数据，其他构建使用 `--verify-engine` 核验现有词库和引擎映射。构建所选本体、词库、资源并签名，生成到仓库相邻的 `releases/`。只有同时选择本体、词库和资源时才生成包含内置数据的网页 full ZIP。桌面离线安装包另行构建 |
| [publish-releases.mjs](../../scripts/publish-releases.mjs) | 所选发布包含词库时，对实际待上传词库执行数据验收与实时官方 ID 检查。核对清单签名和文件摘要后上传所选 Release。构建和发布默认沿用模块专项验证，显式传入 `--full-tests` 时才运行全量测试 |
| [签名生成](../../scripts/release-signing.mjs) 与 [客户端验证](../../release-signatures.mjs) | Ed25519 证明更新清单来源，文件摘要验证实际内容。Windows 发布者身份另用 Authenticode，签名不能保证所有安全产品都无提示 |

Git 提交、本地包、已签名分包、公开 Release、客户端实际安装成功是独立状态。发布私钥留在仓库外。完成公开发布的证据应包括远端清单、文件及客户端版本检测结果。

回归见[更新队列依赖](../../tests/updater.test.mjs)、[提示](../../tests/update-indicator.test.mjs)、[更新源](../../tests/update-sources.test.mjs)、[工具版本](../../tests/pob-versions.test.mjs)、[安装更新](../../tests/pob-updater.test.mjs)、[版本比较](../../tests/semver.test.mjs)和[发布签名](../../tests/release-signatures.test.mjs)。壳层联调参考[Windows 托盘壳](../gpt/tauri-shell.md)。
