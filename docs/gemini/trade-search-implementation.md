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
| `GET /api/trade/stats/search?q=...` | 中/繁/英/别名多语言实时词条检索；支持附带 `category`/`baseName`/`limitBaseType`/`slug`/`isUnique` 参数返回每条词条在当前部位的 `slotInfo` 与 `tierLadder`（当前部位可用词条优先排序） |
| `POST /api/trade/evaluate` | 当用户切换装备类别或「限定此底材」时，按 PoE2DB 81 个底材词池批量重算所有词条的 `tierLadder`、前后缀归属 `group`、`poolSlugs` 与单边最大词缀数 `maxAffixPerSide` |
| `POST /api/trade/draft` | 由单件装备生成可编辑草稿（`poe2-trade-filter/1.0`），含每条词缀的 `actualValues`、`statId`、`matchStatus`、`candidates`、`group` 与 `tierLadder` |
| `POST /api/trade/link` | 将 `poe2-trade-filter/1.0` 编译为官方 Trade2 `queryPayload`、`tradeUrl`、`appliedSummary`、`unresolvedFilters`、`feasibilityIssues`、`copyChecklist` |
| `POST /api/trade/batch` | **批量装备清单接口（`poe2-trade-batch/1.0`）**：一次传入多件装备或筛选结构，返回每件装备独立的 `draft` 与 `linkResult` 列表 |

---

## 4. 验收记录

* **数据版本**：`mappingVersion: 1.0.0`，`gamePatch: 1.0.0`，收录 `8,237` 条官方 Trade2 词条。
* **API 与批量实测**：
  * 实测 `符心 · 97 级` 真实装备：头盔（6/6）、手套（6/6）、鞋子（含 `desecrated` 亵渎抗性、`augment` 符文、底材前缀自动清洗为 `Sekhema Sandals`）、暗金腰带 `Mageblood (Utility Belt)` 全部准确映射。
  * 实测未匹配词条显式拦截（`requiresConfirmation: true`）及 `POST /api/trade/batch` 4 件装备一次性批量生成链接。
* **浏览器验收**：实测鞋子数值编辑（移动速度 `min: 25`、最大生命 `80–100`）、繁中下输入 `跑速` 与英文 `Fire Resistance` 双语检索、切换简中打开暗金魔血，全程 **0 控制台报错、0 接口错误**。
* **托盘打包兼容性**：`desktop/build.ps1 -Action Prepare` 自动收录 `trade-search.mjs`、`dist/trade-modal.js`、`l10n/trade2-mapping.json.gz`，`cargo test` 通过。

---

## 5. v1.1 升级：装备结构分层着色、动态实时 T 级阶梯与防搜空气校验

1. **按 PoE2 真实装备结构分组着色**：
   * 筛选词条不再以扁平长列表展示，改为按 **传奇暗金专属（铜橙） / 基底与附魔（金） / 插槽符文（天蓝） / 前缀 Prefix（翡翠青，`已选 X / 3`，珠宝 `X / 2`） / 后缀 Suffix（淡紫，`已选 Y / 3`，珠宝 `Y / 2`） / 其他与跨部位（灰蓝）** 分组卡片呈现，同时保留 `破裂 / 亵渎 / 精髓 / 腐化 / 时空` 等特殊来源标签色。
   * 弹窗头部新增稀有度、物品等级 `iLvl`、原装腐化状态及当前绑定的 PoE2DB 词池范围胶囊（底材限定 vs 类别全底材并集 vs 传奇专属）。
2. **输入即变 T 级 + 可展开阶梯快选（零失焦）**：
   * `mod-affixes.mjs` 新增 `resolveSlugsForTradeTarget` 与 `lookupStatTierLadder`（支持全 15 类显性/ crafting 词池及多行复合词缀 `hybridMax` / `combinedMaxRoll` 上限计算）。
   * 用户在 `最小` 框中实时键入数值时，行内徽章原地刷新为对应 `T1`（金）/ `T2–T3`（青）/ `T4+`（灰）及区间与所需 `iLvl`（输入框不失焦）；点击行内 `T1–TN 阶梯` 可展开各档区间直接点击填入。
3. **部位绑定上限与防搜空气校验（`feasibilityIssues`）**：
   * **超上限拦截**：填写下限超过当前部位单条 T1 与复合词缀理论上限时（如鞋子跑速填 `99`、戒指生命填 `130`、法杖法伤填 `300`），行内与顶部防搜空气横幅立即红框告警，并提供行内/全局 **「设为 T1 上限」** 一键修正按钮；若数值介于单条 T1 与复合上限之间（如法杖法伤 `150`），则精准提示 **「复合叠加区间」** 而非误报。
   * **跨部位词池校验**：切换装备类别或从下拉检索跨部位词条时，自动调用 `POST /api/trade/evaluate` 与带部位参数的检索接口；不在当前部位词池中的词条立即标示 **「此部位无常规词池」**。
   * **前后缀槽位溢出校验**：`AND` 模式下勾选前缀或后缀超过部位上限（常规装备 3 / 珠宝 2）时，分组计数器变红并告警，提供 **「改用 COUNT 模式」** 一键切换。
   * **传奇暗金豁免**：传奇装备自动跳过常规词池校验并以铜橙色卡片展示专属词条，零误报。

---

## 6. v1.2 升级：购物车入口图标、`T?` 软提示、433 件暗金默认词条与跨装备自动置灰

1. **统一图标风格（购物车 + 图书馆）**：
   * 装备详情提示卡头部与宝珠卡片中的市集入口按钮改为 `.db-link.trade-link`，使用与流放编年史图书馆图标同尺寸同描边风格（`14×14` `stroke-width="2"`）的购物车 SVG 图标。
2. **软提示 `T?`（绝不阻断输入与搜索）**：
   * 当输入的下限超出当前部位或暗金理论上限、或词条不在当前部位常规词池中时，行内徽章改为暖琥珀色 **`T?`** 提示胶囊（`T? · 超上限 (XX)` / `T? · 此部位无常规词池`），并保留一键设为上限按钮；输入框与「在官方市集搜索」按钮永不锁死。
3. **离线暗金词条索引包（`l10n/uniques-index.json.gz`，130 KB）**：
   * 新增 `scripts/build-uniques-index.mjs`（由本机 `pob4agents2` `Data/Uniques/*.lua` 31 部位文件 + 三语表 + `trade2-mapping.json.gz` 编译生成），收录 **433 件暗金**、**2,103 / 2,268（92.7%）** 官方 Trade2 映射词条与精确 `(min–max)` 浮动区间，以及 **615 个独占 `stat_id` / 724 个独占骨架** 的暗金归属反查表；已同步纳入 `scripts/build-releases.mjs` 的 `l10n` 发布包。
4. **暗金三语检索切换 + 自动带出默认词条 + 跨装备自动置灰**：
   * 新增 `GET /api/trade/uniques/search` 与 `GET /api/trade/uniques/detail`；在筛选弹窗内可直接搜索并切换任意暗金（如 `猎首` / `Headhunter`、`奇思妙想` / `Ingenuity`），自动带出该暗金的默认基底与词条及浮动区间（输入下限自动勾选并支持暗金自身上限的 `T?` 软提示）。
   * 切换到其他暗金或点击「切回常规装备」/ 切换装备类别时，`POST /api/trade/evaluate` 自动识别归属其他暗金的专属词条，将其 **自动置灰 + 取消勾选 + 标注 `仅限暗金：XXX`**（并提供「清除置灰词条」一键清理按钮）；通用词条（如生命、力量、抗性）自动按新装备词池重算 `T1–TN` 阶梯。

---

## 7. v1.3 升级：按基底防御/属性分类浏览与选择底材菜单

1. **离线全量底材索引包（`l10n/bases-index.json.gz`，29.9 KB）**：
   * 新增 `scripts/build-bases-index.mjs`（由 `pob4agents2` `Data/Bases/*.lua` 编译生成），收录 **994 种可交易 PoE2 底材**（自动过滤 `Runeforged`/`Runemastered`/`Advanced`/`Expert` 等非市集底材名变体），携带三语名、精确 `category`、防御子分类（`int` 能量护盾 / `dex` 闪避 / `str` 护甲 / 三类混合 / 全防御 / 药剂等）、PoE2DB `slug`、需求等级、白板护盾/闪避/护甲/格挡/精魂/物伤及基底隐式；已同步纳入 `scripts/build-releases.mjs` 的 `l10n` 发布包。
2. **底材分类接口与「按基底分类选底材」抽屉菜单**：
   * 新增 `GET /api/trade/bases?category=...&subType=...&q=...`，返回当前装备类别的总底材数、各防御子分类实时计数与底材列表。
   * 筛选器中点击「按基底分类选底材 ▾」可按护盾/闪避/护甲/混合子分类查看底材数量、白板数值与需求等级；点击任意底材一键切换并锁定对应 PoE2DB 词池（重算所有词条 T 级与可行性提示），也支持「仅锁此类防御词池（不限单底材）」。
3. **提示项与问题词条双向联动（悬停详显 + 点击定位闪烁）**：
   * 底部软提示（`#trade-feasibility-list`）与未映射提示（`#trade-unresolved-list`）每条均绑定对应 `data-row-id` 或前后缀分组：悬停时立即展开该条具体诊断并联动高亮目标词条（`.is-issue-hovered`），点击后平滑滚动定位至视口中央、播放双次琥珀金脉冲闪烁（`.is-issue-flash`），超上限/数值异常项并自动聚焦选中其 `最小` 输入框以便直接修改。

---

## 8. v1.4 架构重构：时效性规则与核心引擎彻底解耦（4 层开放体系）

为应对 PoE2 赛季更迭、流放编年史新增词池、台服/国服预填验证状态变更及新底材/暗金上线，市集模块已完成 4 层开放解耦：

| 层级 | 核心文件 / 产物 | 职责 | 未来版本更新方式 |
| :--- | :--- | :--- | :--- |
| **1. 时效性规则与离线数据包（热更新层）** | `l10n/trade-rules.json`<br>`l10n/trade2-mapping.json.gz`<br>`l10n/poe2db-mods.json.gz`<br>`l10n/uniques-index.json.gz`<br>`l10n/bases-index.json.gz` | 全部易变配置与静态数据：服务区预填开关与 URL、通货、31 装备类别→PoE2DB 81 类 slug 映射、单边前后缀上限（普通装 3 / 珠宝 2 / 药剂护符 1）、底材前缀清洗、显性词池优先级、校验器开关及三语词条/暗金/底材索引 | 优先读取 `.l10n-cache/*` 覆盖内置包；随 `l10n-latest` Release 自动同步，或改完 JSON 后调用 `POST /api/trade/reload` 零重启热加载，**无需改引擎代码或重打包客户端** |
| **2. 规则加载与可插拔扩展层** | `trade-rules.mjs` | `loadTradeRules()` 校验与缓存、`getRealmAdapter()` 服务区链接适配器工厂、`registerFeasibilityRule()` / `runFeasibilityPipeline()` 可插拔校验管线 | 新增服务区适配或赛季特殊机制（如圣化例外规则）仅需注册独立校验插件或改 `trade-rules.json` |
| **3. 无硬编码业务引擎层** | `mod-affixes.mjs`、`trade-search.mjs` | 纯逻辑编排（词条匹配、阶梯计算、单件/批量编译、底材/暗金检索），零硬编码类别/通货/词池/前缀规则 | 仅在协议结构变化时维护 |
| **4. 开放接口与无状态前端层** | `server.mjs`（`/api/trade/meta`、`/api/trade/rules`、`/api/trade/reload`、`/api/trade/bases`、`/api/trade/uniques/*`、`/api/trade/evaluate`、`/api/trade/link`、`/api/trade/batch`）、`dist/trade-modal.js` | 前端完全消费接口返回的 `rulesVersion` / `categories` / `currencies` / `realms` / `domainLabels`，供网页与外部智能体共享同一数据源 | 随前端交互需求演进 |

### 后续版本同步速查（无需动业务代码）
* **台服 / 国服完成预填实测**：修改 `l10n/trade-rules.json` 中对应服的 `prefillVerified: true` 与 `queryMode: "prefill_q"`，热重载即生效。
* **新赛季新增词池 / 新底材前缀 / 调整槽位上限**：编辑 `l10n/trade-rules.json` 的 `affixRules.explicitPoolOrder` / `baseNameStripPrefixes` / `categories[].maxAffixPerSide`。
* **编年史 / GGG 官方词条与赛季更新**：运行 `scripts/sync-poe2db.mjs`、`scripts/sync-trade2-mapping.mjs`、`scripts/build-uniques-index.mjs`、`scripts/build-bases-index.mjs`，通过 `scripts/build-releases.mjs` 打包 `l10n` 发布即可由客户端一键热更新。
