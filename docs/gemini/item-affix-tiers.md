# 装备与宝珠编年史词缀、三语切换、热更新与图标加速改动说明

本文档用于多智能体与多人协作交接，记录 `poe2_Web` 在接入流放编年史（`poe2db.tw`）词缀库、三语联动（默认繁中）、免改代码词库热更新，以及图标首屏加速上的全部实现与数据契约。

## 1. 改动文件清单

| 文件 | 变更类型 | 职责与改动摘要 |
| --- | --- | --- |
| `l10n/poe2db-mods.json.gz`、`l10n/l10n-manifest.json` | 独立汉化包 | 内置 **PoE2 1.0.0** 编年史 81 大类三语词缀包（约 999 KB）与独立校验清单；前端「更新词库」**仅拉取此包**。 |
| `assets/art-index.json.gz`、`assets/tree/0_5/*`、`assets/assets-manifest.json` | 独立资源包 | 将原先分散在 `dist/tree/0_5/`（天赋坐标与图集，1.68 MB）和 `data/art-index.json.gz`（4,115 条图标索引，46 KB）统一规整到 `assets/`，与本体代码及汉化包彻底解耦。 |
| `scripts/sync-poe2db.mjs` | 新增/升级 | 拆分为 `syncL10nToDir`（只生成 `l10n/`）和 `syncAssetsToDir`（只生成 `assets/`），支持 `--only l10n` / `--only assets`；同时导出 `fetchSingleSlug(slug)` 供单大类实时刷新复用。 |
| `scripts/build-releases.mjs` | 新增 | 一键在 `../releases/` 下产出三个独立 Release 目录：`l10n/`（汉化包）、`assets/`（资源包）、`app/`（约 90 KB 纯本体包 + 完整开箱合集包）。 |
| `l10n.mjs` | 新增 | 惰性读取本机 `pob4agents2/runtime/engine/Data/poe2/zh-rTW` 与 `zh-rCN`（1.0.0 GGPK 全量字典）及 `han_fold.json`，提供装备名/基底名/暗金名三语映射，以及暗金词条、涂油、授予技能、符文羁绊等编年史词池外的兜底翻译。 |
| `mod-affixes.mjs` | 新增/升级 | 按优先级加载 `.l10n-cache/overrides.json` → `.l10n-cache/poe2db-mods.json.gz` → `l10n/poe2db-mods.json.gz` → `pob4agents2` 0.5.5 回退表；以英文原文匹配前后缀、T 级、区间与 Roll 百分比，再输出三语展示与编年史链接；`updateL10nBundle` 仅拉取汉化包（默认 `releases/download/l10n-latest/`，支持 `POE2_L10N_URL`）。 |
| `art.mjs`、`tree.mjs` | 修改 | 改为从 `assets/`（及 `.assets-cache/`）读取图标索引与天赋树 0_5 静态数据；`art.mjs` 用 Node 原生 `fetch`（并发 6 + 自动重试）替代逐进程调用 `curl.exe`。 |
| `server.mjs` | 修改 | `/tree/0_5/*.webp` 改为从 `assets/` 提供（URL 不变）；`/api/build` 调用 `enrichItemAffixes`；新增 `/api/l10n/status`、`/api/l10n/update` 与旧后端自动平滑替换机制（`.server-state-<port>.json`）。 |
| `dist/index.html`、`dist/app.js`、`dist/jewel-compare.js`、`dist/passive-tree.js`、`dist/styles.css` | 修改 | `dist/` 仅保留纯前端页面代码（约 158 KB）；顶栏新增 **`繁中（默认）/ 简中 / EN`** 切换与「更新词库」按钮；实现前后缀拆分、T 级与区间、满 Roll 高亮、编年史书本入口及固定提示框单类刷新。 |
| `.gitignore` | 修改 | 忽略本地缓存 `/.art-cache/`、`/.assets-cache/`、`/.l10n-cache/` 与 `/.server-state-*.json`。 |

## 2. 三语对齐与兜底策略

- **全站统一三语联动（底层全英文、展示层繁中/简中/EN 零刷新切换）**：
  - **装备与宝珠**：编年史 1.0 `ModsView` 81 大类三语词缀 + 本机 `zh-rTW`/`zh-rCN` 兜底暗金、基底、涂油与符文；
  - **技能石与辅助宝石**：`l10n/poe2db-mods.json.gz` 同步内置 790 颗编年史三语主动/辅助/精魂/元宝石名（`gems` 字段），并由 `l10n.mjs` 解析 GGPK `stats_by_id.json` 条件模板将 `pob2` 原始内部 ID 辅助词条（如 `support_command_skill_damage_+%_final`）完整译为与编年史一致的繁中/简中句式，同时为每颗技能与辅助宝石附上对应语言的编年史书本入口；
  - **被动天赋盘、收益汇总与来源栏**：`tree.mjs` 为天赋节点挂载 `names` 与 `statsByLang`（覆盖 99.9% 节点名与 99%+ 词条，支持多行拆分与 `<underline>` 清理），画布悬停、天赋收益表、天赋来源栏与宝珠词条总览全部随顶栏语言即时切换；
  - **角色面板来源明细**：`stat-sources.mjs` 复用装备与宝石三语名称及槽位名，切换语言时面板来源弹窗内的槽位、装备名、宝珠孔位与机制转化同步切换。
- **默认繁中（`tw`），一键切换 `繁中 / 简中 / EN`**（状态持久化到 `localStorage.poe2_item_lang`）：
  - 书本图标链接与当前语言严格 1:1 对齐：`tw → https://poe2db.tw/tw/...`、`cn → https://poe2db.tw/cn/...`、`en → https://poe2db.tw/us/...`。
  - 装备名、暗金名、基底名、宝珠名联动切换（通过 `item.names` 与 `item.bases`，缺翻译时按 `tw ↔ cn → en` 自动回退）。
- **词条翻译优先级**：
  1. 编年史 `ModsView` 同词条 `tw`/`cn` 模板填入实测数值（与跳转后的编年史页面字面完全一致）；
  2. 本机 `pob4agents2` 的 `Data/poe2/zh-rTW` / `zh-rCN` 全量 GGPK 字典兜底（覆盖暗金词条、基底隐式、涂油、授予技能、符文羁绊等）；
  3. 未命中条目保留英文原文，不丢词条、不伪造 T 级。

## 3. 免升级代码热更新机制

考虑到流放编年史没有官方整包下载接口（按 81 类单页实时展示最新补丁），系统提供两层热更新（写入 `.l10n-cache/`，优先于内置 `data/`，无需修改代码）：

1. **仅汉化包一键更新（`POST /api/l10n/update`，`{ "mode": "bundle" }`）**：
   - 优先从固定汉化 Release 地址（默认 `https://github.com/Rurumu0223/poe2_Web/releases/download/l10n-latest/`，可通过环境变量 `POE2_L10N_URL` 覆盖）**仅拉取** `l10n-manifest.json` 与 `poe2db-mods.json.gz` 并校验 SHA-256，不下载本体和资源包；
   - 若远端仓库为私有（返回 404）或不可达，自动回退为直连 `poe2db.tw` 仅同步 81 类词缀汉化包写入 `.l10n-cache/`（约 20 秒）并热重载。
2. **单大类即时补漏刷新（`POST /api/l10n/update`，`{ "mode": "slug", "slug": "Rings" }`）**：
   - 在已固定的装备/宝珠提示框底部点击「刷新此类词库」，只向 `poe2db.tw` 请求该单个大类的 `us/tw/cn` 页面，合并写入 `.l10n-cache/overrides.json` 并立即重载，用于应对刚上线的热修小词条。
3. **旧后端自动平滑替换**：
   - `server.mjs` 启动时写入带随机 `token` 与源码时间戳 `serverStamp` 的 `.server-state-<port>.json`；后续代码更新后再双击 `start.cmd` 时，若检测到端口上运行的是旧时间戳的 `server.mjs`，会自动通过本机 token 通知旧进程退出并接管端口，避免前端读到新静态文件却请求到旧后端导致 404。

开发者打包发版时：
- 同步编年史数据：`node scripts/sync-poe2db.mjs`（可加 `--only l10n` 或 `--only assets`）；
- 一键生成三套独立 Release 文件：`node scripts/build-releases.mjs v0.2.0`（输出到 `../releases/l10n/`、`../releases/assets/`、`../releases/app/`）。

## 4. 后端新增数据结构契约（`equipment.items[]`）

```json
{
  "names": { "en": "From Nothing", "tw": "從無到有", "cn": "无根之源" },
  "bases": { "en": "Diamond", "tw": "鑽石", "cn": "宝钻" },
  "affixData": {
    "slug": "Rings",
    "isJewel": false,
    "isUnique": false,
    "patch": "1.0.0",
    "dbUrls": {
      "tw": "https://poe2db.tw/tw/Rings#ModifiersCalc",
      "cn": "https://poe2db.tw/cn/Rings#ModifiersCalc",
      "en": "https://poe2db.tw/us/Rings#ModifiersCalc"
    },
    "prefixCount": 3,
    "suffixCount": 3,
    "groups": {
      "implicits": [],
      "prefixes": [
        {
          "linesByLang": { "tw": ["..."], "cn": ["..."], "en": ["..."] },
          "tagsByLang": { "tw": ["起源·召喚"], "cn": ["起源·召唤"], "en": ["Genesis Minion"] },
          "tagKeys": ["breach_minion"],
          "tier": 4,
          "tierCount": 6,
          "rangeText": "19–21",
          "rollPct": 50,
          "dbUrls": { "tw": "...", "cn": "...", "en": "..." }
        }
      ],
      "suffixes": [],
      "others": []
    }
  }
}
```

## 5. 图标加载加速说明

- 旧版首次打开时每个图标都要启动 `curl.exe` 抓取 500 KB 的编年史网页解析 `og:image`，再启动一次 `curl.exe` 下载 `.webp`（并发 5）。
- 新版内置 `data/art-index.json.gz`（4,115 条）+ Node 原生 `fetch`（并发 12，复用连接池），首屏冷启动直接跳过 HTML 抓页，仅下载约 6 KB 的 `.webp` 并缓存至 `.art-cache/`；未来新增物品回退抓取 `og:image` 后也会自动记录到 `.art-cache/discovered-art.json`。
