# 市集、官方对应关系与预购清单

[开发首页](../README.md) · [对应值契约](../data-rules.md) · [接口](../interfaces.md) · [数据验收](../data-validation.md)

## 从一件物品到一个查询

护符沿用内部类别 `charm`，可从 `Charm` 和 `Charms` 识别。生成官方 Trade2 查询时才经 `tradeCategoryOption` 转成 `flask.charm`。旧清单重新编译即可生效，底材、图标与词池仍使用原键。武器魔符沿用 `weapon.talisman`。

| 步骤 | 主要入口 | 应保留的证据 |
| --- | --- | --- |
| 选择物品或空白条件 | [市集面板](../../dist/trade-modal.js)、[市集服务](../../trade-search.mjs) | 来源侧、槽位、类别、底材、物品等级、稀有度、特殊状态 |
| 识别生效词缀 | `buildTradeDraftFromItem`、`matchAffixToTradeStats` | 词缀实例、来源、已解析的行和数值、`matchMethod`、候选与歧义 |
| 匹配官方条件 | `resolveLinkedAffix`、[关联表](../../trade-affix-links.mjs) | 首选域、`affixLinkKey`、`parts`、`statId`、`actualValues` |
| 编辑与评估 | `evaluateTradeStats`、`buildRowTierLadder`、[可行性规则](../../trade-rules.mjs) | 目标底材词池、前后缀、阶级、附加来源、单条和合并上限 |
| 编译 | `compileTradeLink` 或 `compileTradeBatch` | 规则和映射版本、实际应用的条件、未解析项、警告及最终官方载荷 |
| 保存或恢复预购 | [清单后端](../../trade-wishlist.mjs)、[清单界面](../../dist/trade-wishlist.js) | 可再编译的 `spec`、标签、备注、已购状态、规划来源及可选去重键 |

装备与珠宝走物品草稿。`buildTradeDraftFromGem` 处理可交易的宝石。`buildTradeDraftFromPassive` 将天赋翻译为可搜索的商品选项，遇到节点重命名或原节点身份不一致时不能按原节点检索。天赋版本要一同传入。

### 市场行情与实际挂牌

**后台查价**　扩展创建普通后台标签，不切换窗口。结果返回后仅关闭用户从未查看、仍停留在该结果页且未固定的后台标签。需要手动访问官网时点「按当前条件看挂牌 ↗」。登录和验证页留在浏览器，扩展不会替用户操作。

**游戏悬浮卡**　配装页已连接扩展且选择国际服时，按装备识别快捷键自动查价一次。[本机转发模块](../../trade-overlay.mjs)将当前装备编译的链接送往一个配装页，沿用该页市集赛季。结果显示在词缀下方，可点「重新查价」。切换语言、展开原文和普通复制均不触发查询。换装备或关闭悬浮窗会取消等待，价格不写入装备历史。

[市集行情面板](../../dist/trade-market.js)只有在启用扩展并主动点击暗金的「POE2 Scout · 查市场价」后才读取[本机行情接口](../../trade-market.mjs)。只按国际服当前所选赛季请求 [POE2 Scout 公开目录](https://api.poe2scout.com/swagger)，向外仅发送赛季，不发送装备文本、账号或网站登录信息。按英文名和底材联合匹配，重复、缺失、非正价格均不显示。核对同批目录中崇高石单价为 1，神圣石换算使用同一目录汇率。获取时间表示本机取回数据的时间。每赛季缓存五分钟，并发请求共用一次拉取，失败后一分钟内不再请求。

同款行情不区分词缀、腐化、数值或交易方式。按具体装备查挂牌时，点击「查看挂牌价」「在官方市集搜索」或预购清单的购物车。国际服已验证的预填链接可通过浏览器扩展带回首批最多 10 件可识别的装备名、底材、物等和挂牌价。保留原始顺序和重复报价，不计算估价。切换条件、关闭面板或再次查询后忽略过期结果。其他区服仍打开原市集入口。见[行情回归](../../tests/trade-market.test.mjs)和[浏览器回传测试](../../tests/trade-listings.test.mjs)。

**首次启用**　下载[挂牌扩展](../../dist/trade-listings.zip)，解压到固定目录。在 Chrome 的 `chrome://extensions` 或 Edge 的 `edge://extensions` 开启开发者模式，选择「加载已解压的扩展」，选中含 [manifest.json](../../extensions/trade-listings/manifest.json) 的目录。刷新本机查看器页面。未安装扩展、配装页未连接或当前区服不支持时，悬浮卡只提供「打开市集」，点击后按已保存的区服和赛季直接前往官网。如有未确认的条件，先显示市集筛选器。无扩展的市集页和预购清单直接跳转官网，不显示查价入口或挂牌面板。

[本机页脚本](../../extensions/trade-listings/viewer.js)接收市集按钮点击或桌面悬浮卡发起的单次查询。[扩展后台](../../extensions/trade-listings/worker.js)把本次搜索限定在新打开的国际服市集标签页，结果只送回发起操作的文档。[挂牌读取脚本](../../extensions/trade-listings/listings.js)等页面渲染后读取可见字段，不翻页，不读取登录凭据或交易请求。需要验证时在官网完成，超过 90 秒或跳转登录后可回查看器重新点击。官网样式变化可能影响识别，价格以官网当前显示为准。修改扩展后在仓库根目录运行 `Compress-Archive -Path extensions\trade-listings\* -DestinationPath dist\trade-listings.zip -Force`，重新加载扩展并刷新查看器。

在「导入挂牌结果」中粘贴已有的 JSON 快照也可查看逐件挂牌。浏览器仅读取 `result` 的前 100 行，按挂牌 ID 去重，价格取 `listing.price`，不使用备注或手续费。装备属性依照每一行自己的来源、词条 ID 与品阶展示，不跨工艺、符文或破裂叠加。缺少对应模板或多分量时保留原文。快照单独显示所属赛季和索引时间，不核验当前是否在售，也不用于估价。

### 暗金的可选效果

[共享效果目录](../../unique-effects.mjs)按所属暗金、效果组和完整 Trade2 选项 ID 关联。市集的「添加专属效果」和编年史的「暗金效果」共用这份目录。模板只列固定词和数值范围，导入的物品保留实际选项及重复位置。市集搜索支持物品别名、标签、效果说明和简繁英混合关键词。

| 暗金 | 选项及来源 | 同时必选上限 |
| --- | --- | --- |
| [法师之血](https://poe2db.tw/us/Mageblood) | [14 种魔遗及其基础效果](../../unique-l10n.mjs)，支持「法血」「宝石之遗」 | 4 种。重复魔遗的效果增幅仍以独立数值条件检索。相同 ID 不能指定重复次数 |
| [苍白君主的号令](https://poe2db.tw/us/Pale_Sovereigns_Demand) | [亲和快照](../../scripts/encyclopedia-effects.json.gz)中的次级 19、中阶 59、高阶 19 个选项，按装备件数共 485 条奖励 | 每档 1 种，高阶可能没有 |
| [可控变形](https://poe2db.tw/us/Controlled_Metamorphosis) 与 [无根之源](https://poe2db.tw/us/From_Nothing) | [8 种环形范围和 38 个中心天赋](../../scripts/unique-passive-options.json) | 各 1 种 |

编译按当前映射复核所属暗金与组合上限。COUNT 可列多个同档候选并设最少 1 条，必选已占用的位置计入可行性判断。固定选项只发送完整 ID，权重模式保留权重。更新目录时对照编年史和官方英文定义，[发布审计](../../scripts/audit-data.mjs)检查六组内的缺失、新增、改名以及每条实际生成的查询，[专项回归](../../tests/unique-effects.test.mjs)覆盖模板、分页、检索、实际导入与预购恢复。

### 天赋关联如何使用

`1_0` 是天赋树版本。查找顺序是树版本、节点 ID、有效名称，然后选取官方 Trade2 支持的物品属性。两版已有 77 个收录条目共用编号却名称不同。例如 `44765` 在旧树为 Distracting Presence，在新树为 Momentum。旧树的 Momentum 位于 `63579`，只有经复核表确认名称和属性的迁移才允许使用新编号查找它。普通加点、装备额外分配和珠宝半径效果各自独立，检索草稿不会更改角色天赋点数。

| `mode` | 商品或筛选 | 新树覆盖节点数 |
| --- | --- | --- |
| `anoint` | 涂油项链分配指定天赋，例如 `enchant.stat_2954116742\|44765` | 960 |
| `megalomaniac` | 妄想症珠宝的显性分配 | 868 |
| `fractured` | 破裂分配指定天赋 | 648 |
| `from_nothing` | 无中生有珠宝允许分配指定核心天赋附近节点 | 38 |
| `keystone_item` | 物品授予指定核心天赋。官方选项编号独立，按完整名称关联 | 37 |

同一节点可以落入多行。`auto` 依次尝试半径、涂油、显性分配、核心天赋和破裂分配。天赋盘按钮沿用自动模式。可在[跨版测试](../../tests/passive-trade-versions.test.mjs)查看强制模式与失配案例。

### 底材、品阶和词条菜单

- `category` 限大类，`slug` 决定本地词池。`lockPoolSlug` 只收窄本地评估，官方查询仍可能覆盖整个大类。精确限制底材要检查 `limitBaseType`、`baseName` 和编译后的 `query.type`。
- 装备品阶 `rarity`、物等下限 `minIlvl`、词缀 `tier` 和人物穿戴需求是四个维度。品阶进入官方 `type_filters`，词缀 T 级通常换算为数值门槛。底材需求由底材索引支撑。
- [装备属性](../../dist/trade-equipment.js)与[官方 Trade2 筛选目录](https://www.pathofexile.com/api/trade2/data/filters)的 15 个装备字段对应。按部位提供武器伤害、攻速、暴击、弩装填时间、护甲、闪避、能量护盾、符文结界、格挡、精魂、可增幅插槽与插槽总数。防御值和精魂按官方满品质口径，格挡取底材和局部词缀，插槽总数包含绑定增幅物的插槽。条件独立于词缀分组，切换类别保留共用字段并清除不适用的条件。
- `searchTradeStats` 接收文本、域、底材上下文、`statCategory`、`affixType`、`availableOnly`、`includeAffixes`。页面按 30 项请求，服务端最高 80，按 `nextOffset` 取下一页。查询条件变化后从头请求。排查只能滚一屏时检查下拉框与分类浏览各自的翻页入口。
- 分类由 `statCategoryIds` 根据官方英文定义归类，复合候选加 `hybrid`。底材是否可用由词池和阶级评估决定。分类标签不证明某部位能出该词。
- 前缀或后缀筛选先作用于候选，再统计分类数量，最后按分类、可用性筛选并分页。选择全部时保留未判定前后缀的结果。`poolChecked` 为假表示缺少评估依据。可用的结果优先排列。
- 同一个官方 ID 可同时出现在前缀和后缀中。全部模式按 ID 去重，通过 `sideLadders` 提供两侧可选品阶。手选位置保留 `matchMethod=affix-side` 与 `affixType`，已导入词缀优先保留原始区间和位置。只给数字且两侧都能解释时标注“前后缀推定”。
- 同一部位已核验能叠加的显性前后缀在必选组中分别计数，编译为同一官方 ID 的合计上下限。某端两行均留空时不发送该端，只有一行留空时使用该侧可达到的边界。任选、加权、排除和条件组保留原语义。官网无法锁定结果一定由指定侧提供。
- 暗金命名模板走独立索引，关注专属词、可变范围和其他暗金独有词。[规则文件](../../l10n/trade-rules.json) 定义各类别容量、域及区服行为。

### 装备自带技能等级

市集选择长杖、法杖、权杖或项链类别后，可从「装备自带技能等级」选择技能。锁定只有一种明确技能的底材时，面板预填未勾选的技能行，输入最低或最高等级后启用。也可以在「按分类添加」中选择「装备自带技能」，或用简繁英技能名反查底材。切换目标会清理不匹配的技能条件，重新打开预购会保留原有选择和数值。

底材索引中的 `Grants Skill: Level (最小-最大) 技能名` 和暗金模板中的已确认官方 ID 提供匹配依据。`getTradeMeta` 返回 `grantedSkills.byBase` 和 `grantedSkills.byCategory`。没有等级的固有技能、缺少官方 ID 或无法区分的同名变体不自动推荐。分类 `granted_skill` 独立于前后缀过滤，不占词缀位置，不分 T 阶。底材范围仅供参考，搜索上下限必须为正整数。

例如麻痹长杖的 17 级超能新星使用 `query.stats[].filters[]` 中的 `skill.enervating_nova`，下限为 `value.min = 17`。导入装备时保留原始技能等级，放宽词缀数值不会降低它。法术技能等级加成仍用显性词缀条件，技能宝石等级另用 `misc_filters.gem_level`。见[装备筛选用例](../../tests/trade-equipment.test.mjs)。

### 同名、复合和点伤

**点击阶级**　点击戒指物理点伤 T1 时，下限填入 17，徽章、区间、需求物等和高亮都跟随 T1。即使 T2 也能达到 17，界面仍保留所选阶级，另行提示市集可能搜到 T2。草稿行的 `selectedTier` 只记录选阶意图，重新加载时须与当前阶梯和回填下限一致。官方查询只提交数值条件。

**手填下限**　编辑下限后清除手选状态，[共享判阶函数](../../dist/trade-stat-groups.js)查找所有包含该数值的区间，包含边界。市集上下限约束平均点伤。戒指物理点伤的 T1 平均为 17–25.5，T2 为 14–20.5。手填 18 会显示并高亮 T1 和 T2，提示重叠部分 17–20.5。实际搜索也会包含数值更高的结果。原装备品阶单独核对两个实值和高级复制标题。

**同名词条**　比较官方域、完整 ID、固定选项、组与数值方向。同一普通火抗的不同 T 级可以落到相同的官方条件。显式、破裂、亵渎、附魔或局部与全局同文时，可能要用不同条件。具体对应关系见[可执行例子](../examples/trace-resistance.mjs)。

**复合词缀**　用来源池、前后缀、词族和整组官方属性 ID 确定阶级系列，再与目标底材相交。按整条词缀的阶级提取各分量，单项数值重复时仍保留各阶。点击阶级会同步已勾选的同组分量，手填可单独编辑。不能核实来源时不套用独立词缀区间。胸甲复合护盾 T1 为 26–30 和 39%–42%，与独立词缀同时必选时，相同显性 ID 按可共存的贡献合计，T1 下限为 117 与 140%。破裂等不同官方域分开检索。关联表按行切出官方条件，只有完整覆盖、域正确且参数能解析时才采用。界面通过 [groupTradeStats](../../dist/trade-stat-groups.js) 按 `group + hybridGroupId` 折叠。若物理和命中拆成两项，官方可以要求两项都满足，却未必能保证卖家物品上的两项来自同一条复合词缀。需要这种保证时查看实际物品来源。

**点伤合计**　`summarizeAddedDamage` 接受已启用、匹配或已确认歧义、受支持的附加伤害行，排除否定和条件组。已知两端时分别相加。例如 10–20 与 4–8 合为 14–28，平均 21。`buildAddedDamageSumSpec` 以 `weight` 组、权重 1 和 `weightMin = 21` 查询。同 ID 只加权一次。该功能可用于手套等装备，和武器 DPS、规划的区间下限分开。不能由加权平均保证每个伤害下限都达标。

## 怎样判断能否跳转

单件协议 `poe2-trade-filter/1.0`，批量协议 `poe2-trade-batch/1.0`。编译时以 `appliedSummary` 检查实际采用的底材、品阶、价格、组、数量、条件和上下限，以 `queryPayload` 核对最终结构。不能只验证页面上显示的输入。

| 检查 | 处理方式 |
| --- | --- |
| `unresolvedFilters`、`requiresConfirmation` 或 `ready` 为假 | 显示尚需确认或无法采用的条件，检查是否存在被跳过的词 |
| 阻断性错误 | `tradeUrl`、`prefillUrl`、`queryPayload` 为空，修正再编译 |
| `feasibilityIssues` 和 `warnings` | 手动查询允许显式尝试部分超上限或非常规词。规划推荐要额外复验，不能把警告自动当作确证 |
| 区服和赛季 | 默认优先普通临时赛季，其次标准服，再取可用首项或回退值。`intl` 支持预填，`cn / tw` 按适配器走入口与复制清单。以实际 `prefillVerified` 为准 |

## 清单生命周期

`poe2-trade-wishlist/1.0` 保存到用户数据目录的 `.trade-wishlist.json`，上限 120 项。批量默认 `append`，指定 `replace` 才替换。`dedupeKey` 用于识别相同规划来源，不能按物品中文名称去重。检查批量响应的成功、失败和去重数量。刷新时重新编译保存的条件，不轮询成交价或自动判断购买。

## 回归重点

[官方关联](../../tests/trade-affix-links.test.mjs) · [底材及品阶](../../tests/trade-equipment.test.mjs) · [词条搜索](../../tests/trade-stat-search.test.mjs) · [前后缀](../../tests/trade-stat-affix-type-filter.test.mjs) · [复合](../../tests/trade-hybrid.test.mjs) · [多行](../../tests/trade-multiline.test.mjs) · [组合条件](../../tests/trade-query-groups.test.mjs) · [规划与清单](../../tests/upgrade-stage3.test.mjs)
