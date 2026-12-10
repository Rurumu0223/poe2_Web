# 官方市集快速筛选器与开放 Schema 实现说明

> 维护方：Gemini（Antigravity）  
> 需求与交付对齐：[首版市集筛选交付规划](../gpt/trade-search-v1.md) · [双层解耦架构](agent-decoupling-architecture.md)

---

## 1. 实现概览与边界

本版实现基于现有 `poe2_Web` 装备/宝珠解析与双层解耦快照体系，提供**全中文可视化市集筛选器 + 官方 Trade2 预填搜索链接生成**，不抓取或自动化交易，首版验收聚焦**国际服 (`intl`)**，架构预留 **台服 (`tw`)** 与 **国服 (`cn`)**。

* **网页入口**：在当前配装、参照配装的装备详情提示卡头部及天赋宝珠卡片中，与「打开编年史」并列新增 **「在市集搜索」** 入口。
* **界面语言与目标服独立**：弹窗所有界面文案、装备名、底材、词条均随顶栏 `繁中 / 简中 / EN` 实时切换；目标服默认为国际服（`prefillVerified: true`），台服/国服预留并明确标注为入口+可复制筛选清单。
* **中英双语 + 别名检索**：内置词条检索器（`GET /api/trade/stats/search`）同时索引英文、繁中、简中与玩家常用别名（如 `跑速`、`电抗`、`护盾`、`Movement Speed`、`Energy Shield`），任何界面语言下输入中文或游戏内英文均可直接命中官方 Trade2 `stat_id`。

---

## 2. 新增与改动文件

| 文件 | 职责 |
| :--- | :--- |
| `l10n/trade2-mapping.json.gz` | 随包内置官方三语 Trade2 映射包（272.5 KB，收录 8,237 条全 10 域词条、别名与三服赛季元数据）；支持 `.l10n-cache/trade2-mapping.json.gz` 热更新与格式校验回退 |
| `scripts/sync-trade2-mapping.mjs` | 从 GGG 官方公开静态接口拉取 `intl`/`tw` 全量 stats 与 leagues 并结合 `pob4agents2` `cn_stats` 与繁简表生成映射包 |
| `trade-search.mjs` | 独立市集筛选构造、词条自动匹配（含 Local/Global 消歧、域优先级、实测值提取、歧义与未匹配显式拦截）、单件/批量链接编译器 |
| `mod-affixes.mjs`、`analysis-snapshot.mjs` | 增量补充每条词缀的实测数值数组 `values: number[]`（严格区分于 `tier` / `rangeText` / `rollPct`） |
| `dist/trade-modal.js`、`dist/index.html`、`dist/styles.css`、`dist/app.js`、`dist/jewel-compare.js` | 网页「官方市集快速筛选器」弹窗与装备/宝珠入口集成 |
| `server.mjs`、`updater.mjs`、`scripts/build-releases.mjs` | 挂载 `/api/trade/*` 接口、词库更新同步刷新映射缓存、同步打包 `trade2-mapping.json.gz` |

---

## 3. 开放 Schema 与批量接口规范

所有接口均以开放、无 UI 依赖的结构化 Schema 设计，供网页弹窗与后续智能体（Codex / DSH / Antigravity）及批量换装清单直接复用：

| 方法与路径 | 说明 |
| :--- | :--- |
| `GET /api/trade/meta` | 返回映射版本、三服配置与赛季列表（支持 `?refreshLeagues=1`）、装备类别与通货三语表 |
| `GET /api/trade/stats/search?q=...` | 中/繁/英/别名多语言实时词条检索 |
| `POST /api/trade/draft` | 由单件装备生成可编辑草稿（`poe2-trade-filter/1.0`），含每条词缀的 `actualValues`、`statId`、`matchStatus`、`candidates` |
| `POST /api/trade/link` | 将 `poe2-trade-filter/1.0` 编译为官方 Trade2 `queryPayload`、`tradeUrl`、`appliedSummary`、`unresolvedFilters`、`copyChecklist` |
| `POST /api/trade/batch` | **批量装备清单接口（`poe2-trade-batch/1.0`）**：一次传入多件装备或筛选结构，返回每件装备独立的 `draft` 与 `linkResult` 列表 |

---

## 4. 验收记录

* **数据版本**：`mappingVersion: 1.0.0`，`gamePatch: 1.0.0`，收录 `8,237` 条官方 Trade2 词条。
* **API 与批量实测**：
  * 实测 `符心 · 97 级` 真实装备：头盔（6/6）、手套（6/6）、鞋子（含 `desecrated` 亵渎抗性、`augment` 符文、底材前缀自动清洗为 `Sekhema Sandals`）、暗金腰带 `Mageblood (Utility Belt)` 全部准确映射。
  * 实测未匹配词条显式拦截（`requiresConfirmation: true`）及 `POST /api/trade/batch` 4 件装备一次性批量生成链接。
* **浏览器验收**：实测鞋子数值编辑（移动速度 `min: 25`、最大生命 `80–100`）、繁中下输入 `跑速` 与英文 `Fire Resistance` 双语检索、切换简中打开暗金魔血，全程 **0 控制台报错、0 接口错误**。
* **托盘打包兼容性**：`desktop/build.ps1 -Action Prepare` 自动收录 `trade-search.mjs`、`dist/trade-modal.js`、`l10n/trade2-mapping.json.gz`，`cargo test` 通过。
