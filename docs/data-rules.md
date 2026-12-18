# 对应关系与数值契约

[架构总览](architecture.md) · [角色来源](modules/character.md) · [市集](modules/trade.md) · [提升规划](modules/upgrade-planner.md)

## 先判断要关联的对象

| 要回答的问题 | 主要字段 | 使用范围和约束 |
| --- | --- | --- |
| 哪份角色数据 | `role / side`、`historyId`、`slot`、`weaponSet` | 当前与参照可来自同一历史记录。按侧、槽位和武器组选择输入 |
| 哪件装备 | `slot.name / slotKey`、`selItemId → item.id` | 物品 ID 只在本份配装内解析。`poe2dbId` 可缺失，`slug` 可能只指向底材分类 |
| 哪颗珠宝 | `nodeId`、`socketIndex`、`item.id` | 从孔位找到珠宝，按 `jewel` 汇总。天赋孔和其上物品分开计 |
| 哪次词缀出现 | `affixInstanceKey`、`lineIndex`、`sourceKey` | 一条词缀可能多行，一行还可展开多个属性。重排或重新导入后重新定位 |
| 哪种词缀或阶级 | `pool`、`modId`、`affixLinkKey`、`affixType`、`tier`、`ilvlReq` | `modId` 描述 PoB 定义，`affixLinkKey` 对应词池记录。前后缀、物等和 T 级均需保留 |
| 哪个面板量 | `statKey`、`rowKey`、`kind`、`operation`、`scope` | `statKey` 用于命名属性和 PoB 核对。行对齐和规划指标优先用完整 `rowKey`，动态词条未必有标准 `statKey` |
| 哪件可以换 | `positionId`、`currentItem.instanceId`、`contributions[metricKey]` | 在一次问题中按位置取候选，台账对应行的 `metricKey` 取 `rowKey` |
| 哪种技能或宝石 | 技能组索引、`gemId`、`skillId`、`poe2dbSlug` | 组是编排位置，宝石和技能各有身份，交易前看 `tradeable` |
| 哪个被动 | 树版本、`nodeId` 或节点 `id`、覆盖后的名称 | 跨树先核版本和定义。已改名的覆盖节点不能盲用原节点市集选项 |
| 哪个官方检索条件 | `domain`、`statId`、选项及 `tradeParts` | 数值条件和固定选项分开。聚合、去重还要看组、方向和条件 |
| 哪次分析结论 | `taskId`、两侧快照元数据、`anchors` | 先定位任务证据，再对照当时的映射和配装。历史库可能已更新 |

### 一个来源如何回到装备

[台账构建器](../modifier-ledger.mjs) 先按所选武器组收集穿戴物和珠宝，再按词缀实例与行解析。以 `current:Ring 1:101:suffixes:0:0` 为例，代表当前侧、第一戒指槽、物品 101、后缀组第 0 项、第 0 行。展开复合贡献时可再带展开标识。珠宝以孔节点定位，树来源还包含树版本。调用方优先使用来源对象已有的 `slotKey`、`itemId`、`nodeId` 和 `affixInstanceKey`，不要依赖字符串拆分或界面行号。

- **多对一**　两件装备各自的火抗同属一行。解释总值时保留两条来源，换一件只扣除这一件的贡献。
- **一对多**　一条全元素抗性可以贡献多个属性。一条复合词缀可以对应多个官方条件。求词缀个数、词族占用时仍按物品上的那一个实例计。
- **多对多**　同一官方条件可以覆盖多个阶级和底材。一行属性也可能含多种来源，不能从聚合数字直接还原要搜的词缀。
- **零对应**　没有可信官方 ID 时，配装仍可显示、分析。生成检索时保留未匹配原因或走明确的复核路径。

## 同一个数字在不同层的含义

| 位置 | 含义 | 注意事项 |
| --- | --- | --- |
| 物品 `values`、`lines` | 在这件物品上解析出的原始参数与行 | 保留上下限、负号、条件常数和顺序 |
| `tier`、`rangeText`、`rollPct` | 所属阶级、可出现的区间和区间内位置 | T1 上限不代表物品实际取得该数值 |
| 来源 `rawValue`、`valueMin/Max` | 解析到该语义行的值或两端 | 一条复合词缀内不同的行分别保留 |
| 来源 `effectiveValue` | 用于合计的贡献，普通数值初始取解析值 | 选择来源范围时应用过滤，避免重复相加 |
| `pobValue`、`pobValueScope` | PoB 补充核对，作用于一条来源或整件物品 | `item_total` 只附在代表项上。禁止把整件合计分发到每行，再写回购买条件 |
| 台账的 `value`、`valueMin/Max` | 给定武器组、完整来源的汇总 | 实际战斗结算还可能受转化、配置和技能影响 |
| 投影的 `filteredValue`、`filteredValueMin/Max` | 只保留当前启用的来源组 | 无有效数值时可为 `null`，与确知为 0 区分 |
| `panelRefValue` 与 `coreStats` | PoB 的面板参考值与核心属性 | 来源合计不能普遍复算 PoB 的最终值 |
| `baselineValues`、`contributions` | 规划问题在同一口径下的起点与位置贡献 | 先定来源范围，再划分固定项与可替换项 |
| 市集 `actualValues`、`min/max` | 物品实值与用户希望接受的检索界限 | 可以放宽或编辑门槛，保留实值以便解释和复验 |

[共享投影](../dist/modifier-projection.js) 在浏览器与服务端都可用。先用 `normalizeSourceMask` 补齐装备、珠宝、天赋三个开关，再用 `projectLedgerRow` 投影。数值运算采用 `VALUE_SCALE = 10000` 的定点辅助函数，显示取整不参与后续比较。

| 行类型 | 面板与规划规则 |
| --- | --- |
| `numeric` | 按数值累加。条件词保留触发语义，击杀回魔可比较每次击杀的数值，无法据此推算每秒回复 |
| `range` | 贡献保留最小、最大值，投影可展示均值。规划使用 `plannerRowValue` 和 `plannerSourceValue` 取下限。市集点伤总和另有加权规则 |
| `multiplicative` | 分列乘区来源。不能把多个 more 百分比作为普通加值求和 |
| `mechanic` | 展示机制及出现次数，数量不能直接代表强度 |
| `panel_reference` | 展示 PoB 参考结果。来源筛选不能把它拆成装备贡献 |

`isPlannerAdditiveRow` 检查数值或区间、局部或全局作用域、物品元信息等。局部伤害与全局加值需要分别解释。`canCompareLedgerRow` 会在包含天赋且树不完整时限制部分全局行对比。`CombinedDPS` 还要求两边各自的面板匹配所选武器组、主技能键一致且没有红字门控。

## 关联表从哪里来

1. [编年史同步](../scripts/sync-poe2db.mjs) 与 PoB2 一起提供词缀身份、底材、范围和三语文本。[官方同步](../scripts/sync-trade2-mapping.mjs) 提供 Trade2 条件、域及选项。翻译命中只能证明显示层有对应文本。
2. [生成器](../trade-affix-links.mjs) 对支持的池计算 `affixLinkKey`。输入含池、来源 `h` 和签名，签名含生成类型、等级、第一个词族、规范化英文定义。取 SHA-256 前 32 位。当前池对应为 `normal → explicit`、`corrupted / corruption_upgrade → implicit`、`desecrated → desecrated`。无词族或不支持的池可返回空键。
3. [复核基准](../l10n/reviewed-mappings.json) 记录人工或智能体对照证据后的决定，优先于自动候选。`link: null` 可明确停用关联。来源变化、官方定义变化或上下限不符时要重新核对。英文字面相似、中文同名、来源 hash 相同都不足以单独确认。
4. [数据验收](../data-audit.mjs) 检查域、官方 ID、范围、基准和分行覆盖。`tradeParts[{id,start,count}]` 的 `start/count` 是**原词缀的行范围**，从 0 开始，连续且覆盖全部行。一个多参数单行可以只占一行。回填摘要不携带完整的区间证据。
5. `getVerifiedFourDomainLinks` 校验词池、官方映射、已记录的复核基准指纹。树版本或树指纹不匹配时单独停用天赋关联。`getSnapshotHydrationContext` 为规范快照提供查询上下文。
6. [回填器](../analysis-snapshot.mjs) 直接修改传入目标。装备和珠宝按键与主域填 `tradeStatIds`、`tradeParts`，同时处理台账来源、装备差异摘要。宝石按 ID 或名称，天赋按树版本和节点核对选项。更换上下文时清旧 ID。需要保留旧证据时传副本。

## 维护边界

- 业务定义、用户选择、显示顺序、版本信息分别保存。语言切换、名称搜索或高亮不应改写词缀身份。
- 先确认词缀是否在这件物品上生效，再进行合并或查询。来源不明和确定不生效要分开处理，见[来源解析](modules/character.md)。
- 能中文展示、能计入台账、能设成规划目标、能精确搜索、能由某种通货做出，是五个独立判断。[制作规划](modules/crafting.md)用单独的来源键和装备副本。
- 新增对应关系的验收顺序见[数据验收](data-validation.md)。本版实际覆盖和仍需复核的范围见[维护记录](maintenance.md)。
