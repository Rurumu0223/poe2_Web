# POE2 配装查看器

本地网页配装查看器。通过 [pob4agents2](https://github.com/Path-of-Agents/pob4agents/tree/poe2-v0.2.13/poe2) 导入、计算和读取配装，由网页展示结果。v0.2.28 已使用 pob4agents2 0.2.13 和 PoB2 0.26.0 验证。

[开发手册](docs/README.md) · [架构与快照](docs/architecture.md) · [对应关系与数值契约](docs/data-rules.md) · [产品约定](docs/product-decisions.md) · [验证与交接](docs/maintenance.md)

## 主要功能

- 导入 PoB2 分享码、支持的角色或配装链接，以及 XML 或 TXT 文件，并自动保存到本机 PoB2 运行目录的多配装历史库（「配装库」），支持备注命名、筛选管理与多角色/多参照自由切换。[多配装历史库说明](docs/gemini/build-history.md)
- 查看装备图标、词条、武器组、技能石和可缩放的天赋盘。装备与宝珠接入内置 1.0 编年史三语词缀包与本地字典兜底，支持「繁中（默认）/ 简中 / EN」即时切换、前后缀拆分、T 级与区间展示、对应语言编年史快捷入口与免改代码热更新，同时内置图标直链索引加速首次加载。[装备与宝珠词缀及三语热更新说明](docs/gemini/item-affix-tiers.md)
- 分别加载当前角色与参照配装，左右并排显示装备，中间显示属性和差值。在线来源会每 10 分钟自动重读并更新原有配装记录。「刷新角色信息」支持绑定忍者网的个人角色页或公开构筑详情页，查看器直接读取忍者网为该角色提供的公开 PoB 配装。需要让忍者网立即获取游戏数据时，在个人角色页登录后点击「刷新角色」，然后回查看器点「同步装备」。
- 从 PoB2 读取属性来源，按穿戴装备、天赋宝珠、药剂与护符、技能与光环、机制转化、天赋树与基础配置分块着色展示。悬停查看明细，点击属性数值固定提示，悬停固定提示中的装备会高亮对应装备格。[面板属性来源分类说明](docs/gemini/stat-source-categories.md)
- 「角色面板 → 剧情奖励」列出 1.0 六章的永久奖励，自动读取 PoB 任务配置，显示配装已计入与未计入的奖励。武器组天赋点等缺少独立记录的项目显示无法自动确认，并说明原因。汇总注明配置覆盖数量，角色刷新后重新核对，游戏内领取情况需要来源提供任务记录。[编年史剧情奖励](https://poe2db.tw/cn/Quest)
- 在配装对比中对齐共同的技能和辅助宝石，查看双方的等级、品质、腐化状态、武器组和辅助词条。悬停参数可查看技能或宝石来源。
- 在一张天赋盘上查看双方加点、词条收益和节点来源。[天赋对比交互规则](docs/passive-tree-comparison.md)
- 在配装页选择装备和珠宝，按对应词条查看角色总值与所选贡献，输入目标或提升值，计算换装方案并复验市集购买门槛。[提升规划](docs/modules/upgrade-planner.md)
- 按底材、装备品阶、词条分类和前后缀筛选，支持复合词缀、点伤合计和预购清单。[市集与预购](docs/modules/trade.md)
- 左侧「编年史」提供天赋、技能和辅助宝石查询，支持简繁英混合名称搜索、职业与升华筛选，以及三语名称和效果对照。
- 左侧「通货制作」可从当前或参照配装带入装备，也可从空白底材开始。支持按目标词缀筛选通货与预兆、预览受影响词缀、记录材料消耗并比较每一步装备快照。[通货制作说明](docs/modules/crafting.md)
- 桌面托盘壳协作规范与宿主契约见 [Tauri 2 桌面托盘壳构建方案与宿主契约规范](docs/gemini/tauri-shell-contract.md)，Windows 托盘壳实现与构建说明见 [Windows 托盘壳](docs/gpt/tauri-shell.md)。
- 业务与智能体双层解耦架构（规范快照、独立分析工区与 Codex / DeepSeek Harness / Antigravity 适配器预留）见 [双层解耦架构与智能体适配预留方案](docs/gemini/agent-decoupling-architecture.md)。
- 装备/宝珠官方市集快速筛选器（随语言切换、中英双搜、单件与批量开放 Schema）见 [官方市集快速筛选器实现说明](docs/gemini/trade-search-implementation.md)。
- 展示 PoB2 未模拟的核心机制提示与对比限制。

## 在 Windows 上启动

源码运行需要 Node.js。导入与计算配装需要安装 pob4agents2 并初始化 PoB2 引擎，可在「环境配置」中选择已有目录或首次安装。[本地服务与安装更新](docs/modules/desktop-updates.md)

双击 `start.cmd`，或在仓库目录运行 `node server.mjs`，然后打开[本机页面](http://127.0.0.1:4387/)。

未指定工具目录时，查看器会查找程序相邻目录、Windows 默认安装目录 `%LOCALAPPDATA%\pob4agents2` 和 PATH 中的 `pob2.exe`。手动解压 pob4agents2 Windows x64 ZIP 时保留 `bin\pob2.exe` 结构。普通 PoB Community 桌面版安装包不包含本项目调用的 `pob2.exe` 命令行工具。

自定义安装可以把 `pob4agents2` 文件夹拖到 `start.cmd` 上，也可以在 PowerShell 中指定路径。

```powershell
.\start.cmd 'D:\Tools\pob4agents2'
```

启动脚本的目录参数也可用 `POB4AGENTS2_DIR` 设置。已有独立运行目录时，查看器沿用 `POB2_RUNTIME_DIR`。工具已安装但引擎未就绪时，可在「环境配置」用「一键更新」补齐引擎，或在该安装对应的 PowerShell 环境里执行 `pob2 bootstrap`，完成后刷新页面。[pob4agents2 安装与初始化](https://github.com/Path-of-Agents/pob4agents/tree/poe2-v0.2.13/poe2)

## 发布与签名

公开源码和更新包由 GitHub 仓库权限控制上传。三个在线更新清单使用 Ed25519 签名，客户端内置公钥，并在安装前校验签名和文件 SHA-256。

维护者的私钥保存在仓库外的 `%LOCALAPPDATA%\poe2_Web\release-signing\private-key.pem`，也可用 `POE2_RELEASE_PRIVATE_KEY` 指定私钥文件路径。私钥文件应仅当前用户可读写，并单独备份。克隆源码可用于开发构建，官方发布还需要匹配内置公钥的私钥和 GitHub 仓库写权限。

同步版本号后，运行 `desktop/build.ps1 -Action Build` 构建 Windows 安装包与便携包，再运行 `node scripts/build-releases.mjs` 生成签名分包，最后运行 `node scripts/publish-releases.mjs` 上传到 GitHub Releases。发布脚本通过本机 Git 凭据管理器获取授权。

Windows 安装程序的发布者身份使用 Authenticode 代码签名。维护者取得受 Windows 信任的代码签名证书后，将证书及私钥通过证书提供方工具接入当前用户的 `My` 证书库，并设置 `POE2_WINDOWS_CERT_THUMBPRINT` 或传入 `-WindowsCertificateThumbprint`。构建脚本为桌面程序、标准安装包和全量安装包启用 SHA-256 签名与 RFC 3161 时间戳，并验证生成文件的签名、证书指纹和时间戳。时间戳服务可通过 `-WindowsTimestampUrl` 指定。证书私钥由本机证书提供方保管。

SmartScreen 还会评估下载信誉，安全软件也有独立的检测规则。首次签名的版本仍可能出现信誉提示。360 误报可携带具体安装包、SHA-256 和拦截记录提交到其软件开放平台，记录应包含命中的文件路径、检测名称和时间。pob4agents2 等第三方组件的签名状态需分别核对。[Windows 签名说明](https://v2.tauri.app/distribute/sign/windows/) · [360 软件开放平台](https://open.soft.360.cn/)

构建全量安装包时给 `desktop/build.ps1 -Action Build` 加上 `-OfflinePobDirectory 'C:\POE2\pob4agents2'`，其中工具和引擎须已初始化。全量包首次打开后，在环境配置中选择目录，内置的 pob4agents2 和 PoB2 引擎会安装到该位置。

客户端的一键更新按程序本体、Windows 桌面程序、汉化、静态资源、PoB 工具与引擎的顺序执行。旧版请在「版本更新」勾选本体并点「一键更新所选组件」，保持页面开启。安装版会在原目录升级并重启托盘。便携版请下载新版便携包。详见[桌面升级说明](docs/modules/desktop-updates.md)。

本体版本是数据包的兼容性前置条件，安装前仍会校验签名和 SHA-256。国内网络默认先通过 `gh-proxy.com` 请求 GitHub，再尝试官方地址。该地址是公共代理服务，项目没有自建镜像主机。可用 `POE2_GITHUB_MIRROR_BASE_URL` 指定兼容的 GitHub 代理前缀，PoB2 CLI 可通过 `POE2_POB2_GITHUB_MIRROR_URL` 指定代理主机。转发到公共代理的请求不会携带 GitHub 授权头。

## 代码入口

| 文件 | 用途 |
| --- | --- |
| `dist/index.html`、`dist/styles.css`、`dist/app.js` | 角色详情、配装对比和装备联动 |
| `server.mjs`、`build-history.mjs` | 本地 HTTP 服务、配装导入、PoB2 调用与多配装持久化历史库 |
| `analysis-snapshot.mjs`、`analysis-workspace.mjs` | 双层解耦业务数据层：规范配装快照/对比 Diff 导出（`poe2-analysis-bundle/1.0`）与独立分析工区管理 |
| `agents/`（`protocol.mjs`、`registry.mjs`、`adapters/*`） | 独立智能体协议层与可插拔适配器（Codex / DeepSeek Harness / Antigravity / 通用工区） |
| `mod-affixes.mjs`、`l10n.mjs`、`l10n/` | 独立编年史 1.0 三语汉化词缀包、本地字典兜底与仅汉化包热更新 |
| `stat-sources.mjs` | PoB2 面板来源明细及装备槽位映射 |
| `skill-sources.mjs`、`dist/skill-compare.js` | 宝石数据读取与技能对比 |
| `tree.mjs`、`art.mjs`、`net-fetch.mjs`、`update-sources.mjs`、`assets/` | 独立静态资源包（PoB2 `0_5` / `1_0` 天赋布局与匹配图集、4,474 条图标直链索引）、自动接管 Windows 系统代理的图标拉取与本地缓存，以及 GitHub 国内代理回退 |
| `scripts/sync-poe2db.mjs`、`scripts/build-releases.mjs` | 编年史分包同步脚本与三包（本体 / 资源包 / 汉化包）发布构建脚本 |

当前和参照配装槽保存在本机 PoB2 运行目录。仓库包含网页代码和天赋静态资源，装备与技能图标缓存在本机的 `.art-cache/`。

天赋坐标和图标按 PoB2 天赋树版本配对，资源包保留 `0_5` 旧版并新增 `1_0`。`1_0` 使用 GGG 2026-12-23 导出提交 `1a72b08`，装备与技能图标索引来自 PoE2DB。[GGG 1.0.1 天赋树导出](https://github.com/grindinggear/poe2-skilltree-export/commit/1a72b08b75823aae3110523a81f164a99511e7e7) [PoE2DB](https://poe2db.tw/)
