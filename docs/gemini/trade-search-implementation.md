# 官方市集快速筛选器与开放 Schema 实现说明

> 维护方：Gemini（Antigravity）  
> 需求与交付对齐：[首版市集筛选交付规划](../gpt/trade-search-v1.md) · [双层解耦架构](agent-decoupling-architecture.md)

---

## 1. 实现概览与边界

本版实现基于现有 `poe2_Web` 装备/宝珠解析与双层解耦快照体系，提供**全中文可视化市集筛选器 + 官方 Trade2 预填搜索链接生成**，不抓取或自动化交易，首版验收聚焦**国际服 (`intl`)**，架构预留 **台服 (`tw`)** 与 **国服 (`cn`)**。

* **网页入口**：在当前配装、参照配装的装备详情提示卡头部及天赋宝珠卡片中，与流放编年史图书馆图标并列新增同款线性风格的 **购物车图标市集入口（`.db-link.trade-link`）**。
* **界面语言与目标服独立**：弹窗所有界面文案、装备名、底材、词条均随顶栏 `繁中 / 简中 / EN` 实时切换；目标服默认为国际服（`prefillVerified: true`），台服/国服预留并明确标注为入口+可复制筛选清单。
* **中英双语 + 别名检索**：内置词条检索器（`GET /api/trade/stats/search`）同时索引英文、繁中、简中与玩家常用别名（如 `跑速`、`电抗`、`护盾`、`Movement Speed`、`Energy Shield`），任何界面语言下输入中文或游戏内英文均可直接命中官方 Trade2 `stat_id`。
* **规则与引擎解耦原则**：所有具备版本/赛季时效性的规则（服务区预填状态、通货、31 类装备与 81 类 PoE2DB 词池映射、前后缀上限、底材清洗前缀、词池优先级、校验开关）全部外置在 `l10n/trade-rules.json` 与 4 个离线数据包中，支持 `.l10n-cache/` 热更新与零重启热重载。

---

## 2. 新增与改动文件总览

| 文件 | 职责 |
| :--- | :--- |
| `l10n/trade-rules.json` | 外置时效性规则配置（服务区适配器参数、通货、31 类装备与 PoE2DB 词池映射、单边前后缀上限、底材前缀清洗、词池优先级与软校验开关），支持 `.l10n-cache/trade-rules.json` 热覆盖 |
| `l10n/trade2-mapping.json.gz` | 随包内置官方三语 Trade2 映射包（272.5 KB，收录 8,237 条全 10 域词条、别名与三服赛季元数据）；支持 `.l10n-cache/` 热更新与格式校验回退 |
| `l10n/uniques-index.json.gz` | 随包内置全量暗金词条索引（130 KB，收录 433 件暗金默认基底/词条与 `(min–max)` 浮动区间、615 个独占 `stat_id` 归属反查表） |
| `l10n/bases-index.json.gz` | 随包内置全量底材分类索引（29.9 KB，收录 994 种可交易 PoE2 底材、护盾/闪避/护甲/混合防御子分类、白板数值与需求等级） |
| `scripts/sync-trade2-mapping.mjs`、`scripts/build-uniques-index.mjs`、`scripts/build-bases-index.mjs` | 分别用于同步 GGG 官方三语词条/赛季、由 `pob4agents2` 编译暗金词条索引、编译底材分类索引的独立构建脚本 |
| `trade-rules.mjs` | 独立规则加载与校验器、服务区 URL 适配器工厂（`getRealmAdapter`）与可插拔软校验管线（`registerFeasibilityRule` / `runFeasibilityPipeline`） |
| `trade-search.mjs` | 无硬编码业务编排引擎（词条匹配、Local/Global 消歧、单件/批量链接编译、暗金检索与模板带入、跨装备专属词条置灰、底材分类查询） |
| `mod-affixes.mjs`、`analysis-snapshot.mjs` | 增量补充每条词缀的实测数值数组 `values: number[]`，并暴露按部位/底材查询完整 T 级阶梯与多行复合上限的 `resolveSlugsForTradeTarget` / `lookupStatTierLadder` |
| `dist/trade-modal.js`、`dist/index.html`、`dist/styles.css`、`dist/app.js`、`dist/jewel-compare.js` | 网页「官方市集快速筛选器」弹窗（分组着色、实时 T 级阶梯、`T?` 软提示、提示项悬停/点击定位闪烁、暗金切换置灰、按基底分类选底材抽屉）与购物车入口图标 |
| `server.mjs`、`updater.mjs`、`scripts/build-releases.mjs` | 挂载 `/api/trade/*` 全套开放接口、词库更新同步拉取全部伴生规则/索引包并热重载、`l10n` 发布包统一打包 |

---

## 3. 开放 Schema 与完整接口规范

所有接口均以开放、无 UI 依赖的结构化 Schema 设计，供网页弹窗与后续智能体（Codex / DSH / Antigravity）及批量换装清单直接复用：

| 方法与路径 | 说明 |
| :--- | :--- |
| `GET /api/trade/meta` | 返回 `rulesVersion`、`mappingVersion`、`dataBundle`（4 个数据包版本与条目数）、三服配置与赛季列表（支持 `?refreshLeagues=1`）、装备类别、通货与域标签三语表 |
| `GET /api/trade/rules` | 只读查看当前生效的 `trade-rules.json` 完整规则与来源（`cache` / `builtin`） |
| `POST /api/trade/reload` | 零重启热重载 `trade-rules.json` 与全部 `l10n` 缓存索引，返回刷新后的 `meta` |
| `GET /api/trade/bases?category=...&subType=...&q=...` | 按装备类别、护盾/闪避/护甲/混合防御子分类及关键词查询底材，返回各子分类实时底材数、白板数值与需求等级 |
| `GET /api/trade/uniques/search?q=...` | 三语（简中/繁中/英文）检索 433 件传奇暗金 |
| `GET /api/trade/uniques/detail?name=...` | 返回指定暗金的完整默认基底、默认词条列表与精确 `(min–max)` 浮动区间 |
| `GET /api/trade/stats/search?q=...` | 中/繁/英/别名多语言实时词条检索；附带 `category`/`baseName`/`limitBaseType`/`slug`/`isUnique` 参数时返回每条词条在当前部位的 `slotInfo`、`tierLadder` 及暗金独占归属 |
| `POST /api/trade/evaluate` | 当用户切换装备类别、底材或暗金时，批量重算所有词条的 `tierLadder`、前后缀归属 `group`、`poolSlugs`、单边上限 `maxAffixPerSide` 与他件暗金专属词条置灰标记（`foreignUnique`） |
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
   * **超上限提示**：填写下限超过当前部位单条 T1 与复合词缀理论上限时（如鞋子跑速填 `99`、戒指生命填 `130`、法杖法伤填 `300`），行内与底部横幅即时提示，并提供行内/全局 **「设为上限」** 一键修正按钮（已在 v1.2 演进为暖琥珀色 **`T?`** 软提示，永不阻断输入与搜索）；若数值介于单条 T1 与复合上限之间（如法杖法伤 `150`），则精准提示 **「复合叠加区间」** 而非误报。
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

---

## 9. 后续演进方向（预留）

1. **装备成品面板筛选（`equipment_filters`）**：独立于词条筛选区，补充官方的成品总护盾 / 总护甲 / 总闪避 / 格挡 / 精魂、武器总 DPS / 物理 DPS / 元素 DPS / 攻速 / 暴击与符文孔数筛选（明确区分「含白板底材与品质的成品面板」与「单条词缀数值筛选」）。
2. **台服 / 国服预填实测开放**：待台服 (`tw`) 与国服 (`cn`) 官方页面实测通过后，仅更新 `l10n/trade-rules.json` 对应适配器配置即可平滑开放。
3. **与智能体换装清单联动**：后续接入 Codex / DSH / Antigravity 智能体分析产出时，可直接将期望装备列表送入 `POST /api/trade/batch` 批量生成多件装备的市集筛选草稿与直达链接。

---

## 10. 审查加固记录（针对 `71e85bb..4411af2` 全部 7 项审查意见）

已逐项修复并全部通过自动化复现回归测试与浏览器实测：

1. **[P1] 复合词缀按行精准拆分与实测数值保留**：`trade-search.mjs` 中多行复合词缀若整体无单一官方 Trade2 词条对应，自动按行拆为独立子项并各自提取精确数值（不再只留首行或对不同属性求均值；单行非区间多数值改为提示玩家确认）；同源拆分项通过 `hybridGroupId` 在前后端统一按 1 个前缀/后缀槽位计数。
2. **[P1] 消除快改快点打开旧链接竞态**：`dist/trade-modal.js` 引入单调递增 `compileSeq` / `evaluateSeq`，任意修改瞬间失活旧链接并禁用「在官方市集搜索」与「复制筛选清单」（显示 `更新筛选中…`），同时丢弃迟到的旧响应。
3. **[P2] 明确区分「仅本地词池校验」与「官方搜索范围」**：按钮、顶部胶囊、预览清单与提示条均明确标注 `仅本地词池校验：<slug>（官方搜全类）`，避免误以为官方查询已按防御类型过滤。
4. **[P2] COUNT 模式预览与查询完全对齐**：预览、摘要与 `queryPayload` 统一消费校验后的 `effectiveGroupType` 与 `effectiveCountMin`；当 `countMin > 有效词条数` 时同步收窄并显式提示，当有效词条数为 `0` 时自动回退为仅按底材/类别搜索而不产出空 `COUNT >= 1` 查询。
5. **[P2] 批量编译单条容错隔离**：`compileTradeBatch()` 逐条 `try/catch`，非法条目返回 `ok: false` 与具体 `error`，合法条目照常产出链接，`summary` 新增 `failedCount`。
6. **[P2] 市集规则与索引伴生包独立更新检测**：`l10n/l10n-manifest.json` 与 `scripts/build-releases.mjs` 写入 4 个伴生文件（`trade-rules.json` / `trade2-mapping.json.gz` / `uniques-index.json.gz` / `bases-index.json.gz`）的 `sha256` 与 `rulesVersion`；`updater.mjs` 同步比对 `companions` 哈希并直接探测远端 `trade-rules.json`，即使原词库包哈希未变也能准确识别更新。
7. **[P2] 规则深层字段校验与原子回退**：`trade-rules.mjs` 补齐嵌套数组/对象字段类型校验并将编译逻辑纳入 `try/catch` 候选循环内，任意字段类型错误均安全回退至随包内置规则或兜底规则。

---

## 11. 右侧预购清单侧边栏与解耦式手动筛选（v1.5）

为彻底解除「只能通过当前角色装备上的购买菜单打开市集」的耦合限制，并承接后续智能体批量推荐采购清单，新增独立持久化模块与右侧抽屉式侧边栏：

1. **后端持久化与开放批导接口（`trade-wishlist.mjs` + `server.mjs`）**：
   - 持久化存储于 `<dataDir>/.trade-wishlist.json`（Schema `poe2-trade-wishlist/1.0`，原子写入、串行写锁、上限 120 条；已加入 `.gitignore` 防止误提交运行数据）。
   - 开放 6 组 REST 接口：
     - `GET /api/trade/wishlist`：读取预购清单（支持 `?lang=tw|cn|en`）。
     - `POST /api/trade/wishlist`：新增或按 `id` 更新单条预购（自动执行实时词池/T 级评估与官方 Trade2 链接编译）。
     - `POST /api/trade/wishlist/batch`：面向智能体/外部工具的批量导入入口（支持 `mode: "append" | "replace"` 与 `sourceTag`，复用 `compileTradeBatch` 单条容错，兼容扁平 spec 与 `{ label, spec }` 嵌套入参）。
     - `POST /api/trade/wishlist/update`：快速勾选/取消「已购」状态、修改名称或备注。
     - `POST /api/trade/wishlist/delete`：按单条 `id` 删除、`clearPurchased` 清已购或 `clearAll` 清空。
     - `POST /api/trade/wishlist/refresh`：一键按最新规则/赛季重编清单内全部条目的官方市集链接。
   - **真实图标与稀有度元数据**：`trade-wishlist.mjs` 内置全部 32 个 Trade2 大类的已核验本地图标映射（`CATEGORY_DEFAULT_ICONS`），按「暗金名 → 底材名 → 大类默认图标」逐级解析并持久化 `iconName` / `fallbackIconName` / `rarity`，离线复用 `/api/icon?name=...` 秒开渲染。
2. **解耦式空白手动模式与关闭自动保存闭环（`dist/trade-modal.js`）**：
   - 新增 `openBlank({ category, openBasePicker })`：不依赖任何本地配装快照，默认以「不限类别」空白状态打开 `#trade-dialog`（自由检索全类暗金、按基底分类选底材或添加任意中英文词条与价格区间）。
   - 新增 `openFromSpec(spec, { wishlistId, label })`：点击清单内装备图标或卡片直接打开编辑并回填全部条件；引入脏状态追踪（`isDirty` + 顶部 `● 有未保存修改` 徽标），底部提供「放弃修改」与「保存并关闭」按钮；修改后直接点击 `×`、点遮罩或按 `Esc` 关闭时**自动保存写回该装备条目**并即时刷新官方市集链接与右侧侧边栏。
3. **右侧方案 A 装备图标竖条与展开详情抽屉（`dist/trade-wishlist.js` + `dist/index.html` + `dist/styles.css`）**：
   - 桌面端页面右侧预留 64px 通道（`body { padding-right: 64px; }`），彻底消除窄屏遮挡角色面板数值问题。
   - **收起态（64px 竖条）**：顶部 `‹` 展开箭头 + 待购件数圆标，中间直接竖排展示所有预购装备的 **44×44 正方形真实 PoE2 图标槽**（按暗金橙/黄装金/蓝装蓝边框区分，右下角显示紧凑预算角标如 `25D` 或已购 `✓`，点击任意图标直接进筛选器编辑），底部为 `＋ 手动` 直开按钮。
   - **展开态（408px 详情抽屉）**：顶部 `›` 收起箭头 + 待购统计 + `+ 手动筛选` 与批量工具条（`刷新链接 / 复制全部 / 清已购 / 清空`）；每张卡片左侧显示 **48×48 正方形真实装备图标**，点击卡片主体直接进入编辑，**右侧独立放置与装备栏同款的金色小购物车图标按钮**一键直达官方 Trade2 搜索页（外加已购勾选与移出按钮）。

---

## 12. 官方扩展检索模式：加权求和（V1 / V2）、排除（NOT）、排序与混合多词条组（v1.6）

当前工具开放五种主词条组，支持在一次查询内组合必选、加权和排除。

1. **五种已接入的词条组模式（`trade-search.mjs`）**
   - `and`（全部满足）、`count`（命中条数范围）、`weight`（加权求和）、`weight2`（加权求和 V2）、`not`（排除）。加权组保留每条的上下限，交给官方按对应模式计算。必须出现并达标的词条放入独立的 AND 组。
   - 每条词缀新增 `weight`（支持小数与负权重，默认 `1`）与 `groupRole`（`main | and | not`），允许玩家或外部智能体在加权求和/COUNT 模式下，将关键词缀（如鞋子移速）钉为独立 `必选 (AND)`，将废词缀标为独立 `排除 (NOT)`。
   - 编译输出 `query.stats` 时始终将 `weight` / `weight2` 组置于索引 `0`（`stats[0]`），确保官方排序 `sort: { "statgroup.0": "desc" }`（按加权总分由高到低）在混合多组查询下依然准确生效；若无有效加权组却选了加权排序，自动安全回退为 `{ price: "asc" }` 并给出提示。
   - 显式总分范围需要至少一条有效加权词条。COUNT 下限高于可用条数、上下限填反或不是有效数字时阻止生成链接。空组省略的细则见第 13 节。
2. **筛选器弹窗与预购清单适配（`dist/index.html`、`dist/trade-modal.js`、`dist/trade-wishlist.js`、`dist/styles.css`）**
   - 加权面板提供总分上下限、参考估算、一键「按 90% 填总分」和「清空加权词条下限」。清除只影响加权行的最小值，每行上限与必选、排除两组的上下限照常保留。
   - 每条词缀行增加可点击角色切换胶囊（`.trade-role-pill`）及加权模式下的金色 `×权重` 输入框；新增 `#trade-sort` 排序下拉（价格升序 / 价格降序 / 按加权分降序）。
   - 右侧预购清单卡片展示加权或 COUNT 的有效上下限、词条权重和角色，点击编辑按原始草稿回填。

## 13. Codex 复核修正与接口约定

- COUNT 只统计主计数组中有效且勾选的词条。上下限可为非负整数。只填上限时下限为 `0`，都留空且有计数词条时默认下限为 `1`。要求至少两条但只剩一条时，保留输入并提示修正。两项留空且没有计数词条时省略空组并提示。
- 加权权重、总分上下限保留用户提交的数值精度。缺少权重时默认为 `1`。没有有效加权组时，显式总分范围会报错。只有加权排序请求时，回退为价格升序并提示。排除词条保留自身范围，正常生成 NOT，排除行不参与本地可获取词条的 T 级与槽位提示。
- 组级错误通过 `unresolvedFilters[].blocking: true` 返回，同时 `ready=false`、`tradeUrl=null`、`prefillUrl=null`、`queryPayload=null`。`allowDropUnresolved` 只允许显式跳过未解析词条，组级参数仍需要修正。清单允许保存待修正的草稿，购物车在条件修正前禁用。批量复制保留待修正提示。收起态徽标始终显示待购数，全部标记已购时显示 `0`。
- 词池校验响应只回填阶梯、词条分组和必要的外部暗金禁用状态。后输入的权重、范围、角色和备注继续保留。关闭保存会等待当前目标校验，落盘完成后才关闭弹窗。旧清单读取时会按新规则重算旧链接，保持原来的清单 ID 与筛选草稿。
- 自动测试可运行 `node --test tests/*.test.mjs`。隔离浏览器验收覆盖迟到的校验、混合组加权排序、清下限保留上限、关窗保存和回填、无效 COUNT 时禁用购物车、归零的待购数以及空白手动筛选。V1 与 V2 的边缘挂单行为由官方执行，本地验收覆盖条件编译、预填编码、界面编辑和持久化。 [GGG 交易筛选说明](https://www.pathofexile.com/forum/view-thread/2988324)

## 14. 编年史与市集的 ID 关联

现行词库增加编年史三语标识、PoB2 交易哈希和官方完整筛选 ID 的关联表。用户可在环境配置检查来源、离线重建或直连上游更新。词库、规则和关联文件在校验后一起切换。数据字段、发布顺序和本机更新接口见[三方关联与更新说明](../gpt/trade-affix-links.md)。

---

## 15. 技能宝石市集集成、不限通货搜索与右侧竖条居中（v1.7）

1. **技能宝石完整接入官方 Trade2 市集**：
   - `l10n/trade-rules.json` 新增 `gem` / `gem.activegem` / `gem.supportgem` / `gem.metagem` 四个宝石类别（并同步更新 `l10n/l10n-manifest.json` 校验哈希）。
   - `trade-search.mjs` 与 `server.mjs` 新增三语离线宝石检索 `GET /api/trade/gems/search`（覆盖 790 颗主动技能石与辅助宝石）和草稿接口 `POST /api/trade/draft-gem`；`compileTradeLink` 编译宝石模式生成 `query.type = <英文宝石名>` 与 `misc_filters.filters.{gem_level, quality, gem_sockets, corrupted}`，严格校验整数与上下限区间。
   - `dist/app.js` 与 `dist/skill-compare.js` 为技能石面板和技能对比面板中全部可交易的主动/辅助技能石补齐与装备同款的购物车市集入口（自动跳过装备授予与升华自带技能）。
   - `dist/trade-modal.js` 切换至宝石类时自动展现精简宝石面板（宝石名三语检索 + 等级/品质/辅助孔数）并隐藏纯装备区块；`trade-wishlist.mjs` 与 `dist/trade-wishlist.js` 支持宝石青绿稀有度框、真实宝石图标与等级/品质/孔数摘要。
2. **默认「不限通货（等价物换算）」**：
   - `#trade-currency` 新增首项 `""`（不限通货），作为默认选项；仅填价格上限且通货为不限时，官方 `trade_filters.filters.price` 仅发 `{ max }` 省略 `option`（走官方等价物自动换算）；都不填则不发价格过滤块；显式选中特定通货时照常发 `{ option, max? }`。
3. **右侧 64px 竖条快捷按钮垂直居中**：
   - `.trade-wl-collapsed` 改为垂直居中排布（`justify-content: center`），将 `‹ 清单`、装备/宝石缩略图标槽与 `＋ 手动` 集中展示在右侧视觉中轴位置，数量较多时图标列表内部平滑滚动。

---

## 16. 四域三方 ID 统一联动：宝石与天赋接入编年史及市集选项词条（v1.8）

1. **流放编年史目录补全（`scripts/sync-poe2db.mjs`、`l10n/poe2db-mods.json.gz`）**：
   - 宝石采集修复混合属性宝石的 `class="gemitem"` 解析遗漏并新增 `Lineage_Supports` 谱系辅助页，三语宝石库由 790 颗扩充至 **1,051 颗**。
   - 新增天赋三语采集 `fetchTriLingualPassives()`（覆盖 `Keystone` / `Notable` / `Ascendancy_class` 共 **1,393 个**真实编年史 slug 与繁/简/英三语名），并支持 `--only catalog` 快速刷新目录。
2. **四域三方核验关联（`trade-affix-links.mjs`、`l10n/trade-affix-links.json.gz`）**：
   - 核验发现 PoE2 官方 Trade2 采用管道后缀独立 ID 表达选项型词条，且 `stat_2954116742|<nodeId>`（涂油/妄想症）与 `stat_2422708892|<nodeId>`（无中生有）的数值直接等于官方天赋树 `node.skill`；`explicit.stat_448592698|<idx>` 对应 Prism of Belief 技能等级词条。
   - 关联文件在兼容旧 `schema: 1` 的基础上扩展 `gems`（`gemId → poe2dbSlug + tradeCategory + tradeOptionIds`）与 `passives`（`nodeId → poe2dbSlug + anointRecipe + tradeOptionIds`），并同步接入 `skill-sources.mjs`、`tree.mjs`、`l10n.mjs`、`trade-search.mjs` 与 `updater.mjs`。
3. **天赋市集草稿、固定选项词条与前端天赋外链（`trade-search.mjs`、`server.mjs`、`dist/passive-tree.js`、`dist/trade-modal.js`）**：
   - 新增 `buildTradeDraftFromPassive()` 与 `POST /api/trade/draft-passive`，支持 `anoint`（涂油项链 `accessory.amulet`）、`megalomaniac`（妄想症）、`from_nothing`（无中生有）与 `keystone_item` 自动生成预填市集筛选。
   - `compileTradeLink()` 识别管道固定选项词条（`id.includes('|') && !en.includes('#')`），仅提交 `{ id }`（加权模式附带 `weight`），前端弹窗以 `.trade-fixed-opt-pill`（「固定选项」）替代无意义的最小/最大值输入框。
   - 天赋树来源列表（`#tree-source-list`）与点击钉住的天赋画布悬浮卡新增编年史书本外链（`📖`）与涂油/无中生有购物车快捷按钮（`🛒`）。
   - **Codex 0a9ab98 复核修复（v1.8.2）**：
     - `buildTradeDraftFromPassive` 以服务端核验表 `db.passiveLinks[String(nodeId)]` 为权威来源，校验所有管道 ID 后缀必须等于目标 `nodeId`（基石赋予词条校验名称一致），并同步在 `tree.mjs` / `dist/passive-data.js` 屏蔽永恒珠宝改名覆盖节点的原节点涂油入口；
     - 宝石关联与 `buildTradeDraftFromGem` 保留官方 Trade2 / 编年史规范拼写（如 `Oisín's Oath`、`Mórrigan's Insight`），不再用 `Gems.lua` ASCII 别名覆盖正确的官方商品名；
     - `trade-affix-links.mjs` 将 `PoE2/Data/Gems.lua` 纳入 `sources.engine.sha256`，新增 `sources.tree.sha256`（对应 `data.json.gz`），`getVerifiedFourDomainLinks` 与 `getVerifiedTradeAffixLinks` 同步校验 `mods` / `market` / `tree` 三重哈希；`updater.mjs` 在 `l10n` 更新后同步调用 `clearGemPackCache()` 与 `reloadTreeData()`，在 `assets` 更新后同步调用 `reloadTradeMapping()`。
   - `node --test tests/*.test.mjs` 全部 **25 / 25** 用例通过。
