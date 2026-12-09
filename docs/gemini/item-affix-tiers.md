# 装备与宝珠编年史词缀、三语切换、热更新与图标加速改动说明

本文档用于多智能体与多人协作交接，记录 `poe2_Web` 在接入流放编年史（`poe2db.tw`）词缀库、三语联动（默认繁中）、免改代码词库热更新，以及图标首屏加速上的全部实现与数据契约。

## 1. 改动文件清单

| 文件 | 变更类型 | 职责与改动摘要 |
| --- | --- | --- |
| `scripts/sync-poe2db.mjs` | 新增 | 从 `poe2db.tw` 采集 81 个大类的 `us/tw/cn` 三语 `ModsView` 词池与全站装备/暗金/技能图标路径，生成内置数据包 `data/poe2db-mods.json.gz`、`data/art-index.json.gz` 与 `data/manifest.json`；同时导出 `fetchSingleSlug(slug)` 供单大类实时刷新复用。 |
| `data/poe2db-mods.json.gz` | 新增 | 内置 **PoE2 1.0.0** 编年史 81 大类三语词缀包（约 999 KB，含常规、精髓、完美精髓、亵渎、起源之树召唤/施法/异界、腐化、精炼、毁灭等全部词池）。 |
| `data/art-index.json.gz` | 新增 | 内置 **4,115 条** 装备基底/暗金/主动与辅助技能图标直链索引（约 46 KB），首屏跳过 HTML 抓页，直连 `cdn.poe2db.tw`。 |
| `data/manifest.json` | 新增 | 数据包版本号、更新时间与 SHA-256 校验清单，供用户端一键热更新校验。 |
| `l10n.mjs` | 新增 | 惰性读取本机 `pob4agents2/runtime/engine/Data/poe2/zh-rTW` 与 `zh-rCN`（1.0.0 GGPK 全量字典）及 `han_fold.json`，提供装备名/基底名/暗金名三语映射，以及暗金词条、涂油、授予技能、符文羁绊等编年史词池外的兜底翻译。 |
| `mod-affixes.mjs` | 新增/升级 | 按优先级加载 `.l10n-cache/overrides.json` → `.l10n-cache/poe2db-mods.json.gz` → `data/poe2db-mods.json.gz` → `pob4agents2` 0.5.5 回退表；以英文原文匹配前后缀、T 级、区间与 Roll 百分比，再把数值填回编年史 `tw`/`cn`/`en` 模板并输出 `names`、`bases`、`linesByLang`、`tagsByLang`、`dbUrls`；同时提供 `getL10nStatus`、`updateL10nBundle`、`updateL10nSlug`。 |
| `art.mjs` | 修改 | 改为优先查内置/热更新 `art-index.json.gz` + `.art-cache/discovered-art.json`；将逐进程调用 `curl.exe` 改为 Node 原生 `fetch`（HTTP Keep-Alive，并发提升至 12），未收录新物品才回退抓一次 `og:image` 并持久化路径。 |
| `server.mjs` | 修改 | `/api/build` 调用 `enrichItemAffixes({ rootDir, installRoot, engineDir }, item)`；`/api/icon` 传入 `root` 启用图标索引；新增 `GET /api/l10n/status` 与 `POST /api/l10n/update`（支持 `mode: "bundle" | "slug"`）。 |
| `dist/index.html` | 修改 | 顶栏新增 **`繁中 / 简中 / EN`** 三语切换（默认繁中）与 **`更新词库`** 按钮。 |
| `dist/app.js`、`dist/jewel-compare.js`、`dist/passive-tree.js`、`dist/styles.css` | 修改 | 支持三语零刷新即时切换（装备名/基底名/暗金名、词缀正文、特殊来源标签、提示文案、编年史书本跳转链接 `tw`/`cn`/`us` 同步切换）；前后缀拆开（前缀在上、后缀在下），装备显示 T 级与范围、宝珠显示 Roll 区间与满 Roll 高亮；固定提示框启用点击/滚动与「刷新此类词库」按钮；修正长词条下 `T级` 徽标换行问题。 |
| `.gitignore` | 修改 | 忽略本地热更新缓存目录 `/.l10n-cache/`。 |

## 2. 三语对齐与兜底策略

- **内部逻辑全英文**：词缀正则匹配、双行复合词条合并、T 级排序、前后缀统计与图标查找全部基于英文原字段，确保不同语言下判定结果 100% 一致。
- **默认繁中（`tw`），一键切换 `繁中 / 简中 / EN`**（状态持久化到 `localStorage.poe2_item_lang`）：
  - 书本图标链接与当前语言严格 1:1 对齐：`tw → https://poe2db.tw/tw/...`、`cn → https://poe2db.tw/cn/...`、`en → https://poe2db.tw/us/...`。
  - 装备名、暗金名、基底名、宝珠名联动切换（通过 `item.names` 与 `item.bases`，缺翻译时按 `tw ↔ cn → en` 自动回退）。
- **词条翻译优先级**：
  1. 编年史 `ModsView` 同词条 `tw`/`cn` 模板填入实测数值（与跳转后的编年史页面字面完全一致）；
  2. 本机 `pob4agents2` 的 `Data/poe2/zh-rTW` / `zh-rCN` 全量 GGPK 字典兜底（覆盖暗金词条、基底隐式、涂油、授予技能、符文羁绊等）；
  3. 未命中条目保留英文原文，不丢词条、不伪造 T 级。

## 3. 免升级代码热更新机制

考虑到流放编年史没有官方整包下载接口（按 81 类单页实时展示最新补丁），系统提供两层热更新（写入 `.l10n-cache/`，优先于内置 `data/`，无需修改代码）：

1. **全量包一键更新（`POST /api/l10n/update`，`{ "mode": "bundle" }`）**：
   - 优先从远端清单（默认 `https://raw.githubusercontent.com/Rurumu0223/poe2_Web/main/data/manifest.json`，可通过环境变量 `POE2_DATA_URL` 覆盖）拉取 `poe2db-mods.json.gz` 与 `art-index.json.gz` 并校验 SHA-256；
   - 若远端仓库为私有（返回 404）或不可达，自动回退为直连 `poe2db.tw` 实时采集全量 81 类与图标索引写入 `.l10n-cache/`（约 20–30 秒）并热重载。
2. **单大类即时补漏刷新（`POST /api/l10n/update`，`{ "mode": "slug", "slug": "Rings" }`）**：
   - 在已固定的装备/宝珠提示框底部点击「刷新此类词库」，只向 `poe2db.tw` 请求该单个大类的 `us/tw/cn` 页面，合并写入 `.l10n-cache/overrides.json` 并立即重载，用于应对刚上线的热修小词条。
3. **旧后端自动平滑替换**：
   - `server.mjs` 启动时写入带随机 `token` 与源码时间戳 `serverStamp` 的 `.server-state-<port>.json`；后续代码更新后再双击 `start.cmd` 时，若检测到端口上运行的是旧时间戳的 `server.mjs`，会自动通过本机 token 通知旧进程退出并接管端口，避免前端读到新静态文件却请求到旧后端导致 404。

开发者更新仓库内置包时，运行一次 `node scripts/sync-poe2db.mjs` 即可重新生成 `data/poe2db-mods.json.gz`、`data/art-index.json.gz` 与 `data/manifest.json`。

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
