# 通货制作后台

[开发首页](../README.md) · [完整产品设计与证据](../crafting-currency-design.md) · [本机接口](../interfaces.md) · [制作通货联动和概率核查](crafting-coverage.md)

单件装备规划从左侧菜单的「通货制作」进入[工作台](../../dist/craft-planner-ui.js)，动画样式由[制作动效样式](../../dist/craft-motion.css)提供。界面有定向规划和随机模拟两种独立模式。定向规划让用户指定想要的结果，服务端验证合法路径。随机模拟按可用规则抽取实际结果，再判断是否命中期望节点。规划和模拟都不操作游戏、不消耗游戏物品，也不改写角色配装。随机新增权重与数值范围按估算标记，缺少分布证据的动作返回待核。两种模式均记录装备快照，模拟另存尝试、材料累计和底子数量。界面复用[市集底材索引](../../trade-search.mjs)。

## 通货成交价

[行情模块](../../craft-prices.mjs)从 GGG PoE2 货币交易所读取最近已结束的完整小时。仅采用当前赛季里材料与神圣石直接成交的记录，以该小时累计成交的神圣石数量除以材料成交数量，得到每件通货的神圣石估值。未成交、成交数量为零、无映射或只存在其他货币对时均标记未报价。它表示该小时直接成交量加权比值，不是当前挂单价或保证成交价。

主通货、辅助预兆和本地已核验的制作材料通过[GGG 货币元数据映射](../../scripts/craft-price-currency-map.json)定位市场交易对，精华与合金元数据复用制作证据表。服务器把报价写入数据目录的 `.craft-currency-prices.json`。启动后会查询一次，之后每 15 分钟检查。因为上游仅按整小时发布，重复查询同一小时会复用缓存。制作页面也每 15 分钟静默检查，并提供手动刷新按钮。价格栏展示选定赛季、成交小时和最近检查时间。

每个历史制作步骤用自己的 `step.materials` 数量乘以对应神圣石单价，紧接材料消耗显示近似费用。步骤栏右上角根据当前有效游标的 `materialTotals` 计算全路线合计。任何一种材料未报价时显示已报价小计和未报价种类数，不把不完整估值标成总费用。撤销与重做随当前快照重新计算。价格不写入规划快照，也不影响制作概率、材料数量或模拟结果。

## 玩家操作

「设定底子模板」按市集类别、子类和底材名浏览图标列表。可从已有 1 至 4 条词缀的装备起步，也可按实际前后缀上限继续添加。选择普通底材时显性容量为零，魔法、稀有、珠宝和特殊底材使用同一套容量规则。编辑期间不创建规划，正式开始才写入第 0 帧，材料和步数均为零。空白开局及从配装带入仍可直接使用。

`template` 和 `start` 共用[起始装备校验](../../craft-item.mjs)。传入 `item` 的底材、物等、稀有度及可选固有词分量，`template` 为已有词缀的 `{ id, values, fractured? }` 数组。服务端按底材词库还原词族、数值范围和来源，限制一条破裂词。普通池检查物等、生成标签和组互斥，稀有装备还能选择已核实的定向来源。未覆盖的特殊来源不进入候选。起始词不追溯其制作过程，来源标识为 `origin.evidence = 'template'`。`filter` 支持 `query, family, statCategory, affixType, offset, limit`。位置计数在分页前计算，双增选好第一条后按剩余位置和互斥组重算。

默认工作台围绕词缀操作。装备卡上的「添加词缀」聚焦搜索，玩家选中具体词缀后只看到这件装备当前能使用的通货。已有显性词缀旁的「删除」直接带入对应实例，破裂词不可点。前缀、后缀、容量、互斥组和通货分类都由后台判断，玩家无需逐项选择。预览不会修改装备，确认后才写入规划。

先从 `targets` 取新增目标，删除直接用装备快照的 `instanceId`。两者都用 `actions` 携带操作和目标 ID 查询，只显示可行路线。选择主通货后用 `auxiliaries` 按同一目标查询可选预兆。界面按返回的结果 ID 和可行删除组合带入选择，仅补问必要的信息，例如再删哪条或还要添加什么。强效剥离需要两个不同实例。点金石清空原词缀时单独提示。删除概率按原始候选集的等机会模型展示，不受玩家指定的目标影响。

「更多方式」保留按材料浏览和按数值反查。切换目标、提交、撤销、重做或恢复时丢弃旧预览，防止旧结果写入下一步。

在预览区可启动随机模拟。首版以当前装备快照、已选主通货和辅助预兆为起点，目标只用于判定结果是否命中。每次尝试由服务端先按装备状态生成完整合法候选，再抽取一个实际结果并保存前后快照、概率证据和消耗。失败后可在当前装备继续，或按阶段设置重置到阶段起始底子。到达目标后可定义下一阶段的材料与目标。单个模拟最多记录 10,000 次尝试，每次请求最多运行 500 次。

模拟由[随机结果模块](../../craft-simulation.mjs)、[亵渎揭示抽样](../../craft-reveal.mjs)和[规划接口](../../craft-planner.mjs)实现，保存到本机 `.craft-plans/simulations`，使用独立的 `simulationId` 和版本，不进入定向规划历史。恢复时从原始输入、随机种子和操作阶段确定性重放，并校验每条已保存尝试。普通词池相对权重、揭示候选权重、阶级和值抽样均标为估算。亵渎揭示按无放回三选一抽样，模拟目标可用最多三档优先级自动择词，深渊回响可重抽整组三条一次，重抽后仍失败会按光明预兆回退并重新建立同侧亵渎占位。手动揭示通过 `reveal-offer` 生成绑定当前快照的候选，`reveal-reroll` 只允许重抽一次，`reveal-select` 只接受本次发出的词缀编号。铁戒指的 22 条专属亵渎词有完整本地证据映射，其他底材证据不全时返回待核。Boss 预兆已按武器和首饰类别筛选，保证三条中有一条来自对应 Boss 词池，其他两条仍按估算权重抽样，当前尚未开放与深渊回响的叠加。腐化、摧毁及缺证据来源会返回待核。模拟面板显示装备快照、尝试记录、材料总量和每组三选一候选，并提供分阶段播放、跳过动画和重播操作。

## 通货分类与装备状态

日常新增同机制的材料只维护[通货分类表](../../scripts/craft-relations.json)。表内没有单件装备的可用通货清单。用户选中目标后，服务端从分类中取候选，再将[装备快照](../../craft-scope.mjs)与通货条件、辅助效果、具体删加路径逐层核对。返回的 `scopeTags` 表示可能的作用范围，`status` 才表示当前意图是否可行。最终提交仍要复验选中的实例和数值。

| 分类表字段 | 维护内容 |
| --- | --- |
| `primary` | 主通货及无消耗的揭示步骤。每行声明稳定的 `id`、`cn`、`kind`、允许的 `rarity` 和与辅助效果匹配的 `tags`。可加 `tw`、`en`。可选 `categories` 按底材大类或带点的子类匹配。 |
| `sources` | 按已复核的来源池给定向材料批量分类。具体结果和部位来自现有来源数据。普通精华池使用 `upgrade`，完美精华池使用 `replace`。 |
| `flags` | 按定向材料 ID 标注产物的特殊状态，如 `mark`、`crafted`、`fractured`。 |
| `auxiliary` | 辅助材料的 `requires` 对应主动作的一个标签。用 `effect` 声明调整维度，`stackWith` 双向声明可叠加的另一项。未声明的组合默认不可用。 |

现有主动作包含新增 `add`、升稀有度并定向新增 `upgrade`、先删再加 `replace`、移除 `remove`、清空重建 `rebuild`、亵渎及揭示 `desecrate / reveal`、破裂 `fracture`、数值重掷 `divine`、腐化及二次腐化 `corrupt / double`。新增和移除的位置限制分别由 `add` 和 `remove` 声明，彼此独立。升稀有度读 `to`。固定新增数量读 `count`，固定移除数量读 `removeCount`。`maxLevel` 是允许使用的最高物等，`minLevel` 约束新增词缀的等级，亵渎时随占位传到揭示步骤。

辅助效果支持位置 `add / remove`、数量 `addCount / removeCount`、最低需求等级 `lowest`、仅亵渎 `desecrated`、仅固有 `implicitOnly` 和揭示重掷 `revealRerolls`。辅助只能随兼容主动作提交。当前数量效果为 2，强效新增受剩余空位限制，移除必须选够数量。加载时检查重复 ID、未知机制、不相容的辅助效果、位置冲突和不对称的组合。新增机制或来源缺少证据时需先补规则或复核数据。测试用的示例材料只存在于[分类回归](../../tests/craft-relations.test.mjs)。

`equipmentScope` 随当前视图、目标、主动作、辅助、结果和反查返回。`regular` 描述常规制作的整件限制，已腐化装备仅按对应例外动作另判。前后缀各有 `limit / used / free / instanceIds / removableIds` 和破裂、亵渎、未揭示、印记的实例 ID。这里的空位只描述当前快照。升级、先删后加会在中间状态重新检查。破裂词计入占位，不进入常规移除池。查看具体动作时以 `impact` 和 `validSets` 为准。

`actions` 的 `intent.operation` 支持 `add / remove / lock / reroll / state`。前四项支持用 `targets` 查目标。锁定与重掷按实例筛选，重掷额外支持 `affixType: 'implicit'`，指定实例只筛选会影响它的动作，神圣石仍要填写范围内全部可变词的结果。`state` 查询整件装备状态变更，不接收词缀目标。主通货、辅助与无消耗步骤的 `role` 分别为 `primary / auxiliary / step`。

`omens` 与 `omenIds` 保持静态兼容目录。前端选中主通货后用 `auxiliaries` 查询当前快照上每项辅助的实际状态。传入的 `selection` 保留已选项，查询会逐项尝试叠加。`selected` 表示已经选中，`possibleLossIds` 为可能损失的实例，`targetIds` 与 `validSets` 按意图展示。查询不会写入步骤或计入消耗。以下调用沿用当前规划的四个标识。

```js
const intent = { operation: 'remove', affixType: 'suffix' };
const shortlist = call('actions', { ...ref(state), intent, availableOnly: true });
const modifiers = call('auxiliaries', { ...ref(state), intent, actionId: 'Orb_of_Annulment' });
```

关系表按服务进程加载，可信的本地测试可以在创建工作区时传入 `relationData`。HTTP 请求不可覆盖分类。规则第 4 版将分类指纹 `rules.relationId` 纳入规划版本。分类改变后重启服务，旧规划文件保留，跨版本恢复返回 409。

## 先选词条，按位置和操作筛选通货

[规划会话](../../craft-planner.mjs)负责查询和筛选，[规则入口](../../craft-rules.mjs)负责校验与执行。三层共享[通货分类表](../../scripts/craft-relations.json)及[效果类型和候选来源](../../craft-effects.mjs)。

1. **筛选**由[目标与筛选模块](../../craft-intent.mjs)按用户选择的操作、前后缀及目标身份列出可能的主通货。主通货的触发标签负责找出兼容的辅助候选。
2. **校验**由[通货校验模块](../../craft-validation.mjs)读取当前装备快照，检查底材、稀有度、物等、污染和破裂等限制。选中的辅助在这里收窄影响范围或改变数量。先模拟移除，再依据[词组限制](../../craft-groups.mjs)、剩余位置、词缀等级和分量数值检查新增。仅在选择完整时向下一层传递已经校验的效果，包括具体实例和产物 ID。
3. **实现**由[通货执行模块](../../craft-execution.mjs)按已校验的效果生成新快照，再核对实际增删、词池来源、前后缀、品阶、各分量数值及装备状态。无关词缀和固有词保持原状。结果不符时预览无法完成，也无法写入历史。确认与磁盘重放沿用同一条链路。

三档崇高共用已核对的方向和双增预兆。通货自身的最低词缀等级应用到每条新增词。深渊回响属于揭示阶段的额外重掷，记入本次材料和概率说明，真实抽样分布待核。其他已登记的特殊机制见[通货联动核查](crafting-coverage.md)。同机制的新材料通过关系表配置，新的效果需要先核实作用阶段及影响范围。

正查、反查、提交共用同一套删后加校验。所有查询都带当前四个规划标识，查询和选择不消耗材料。

1. `targets` 传 `operation: 'add'`，可用 `filter.query, family, affixType, statCategory, offset, limit` 筛选。默认 40 条，最多 200 条。以当前底材的已收录词库为范围，保留暂时不能添加的目标。同位置、词族、英文定义与区间相同的目标可包含多个来源，保留各自的结果 ID 和互斥组。来源增减不会改变同一目标的 ID，候选来源按当前快照重新解析。`remove` 模式列出当前显性实例，包含破裂词，供界面标示不可用原因。
2. `actions` 传 `intent: { operation: 'add', affixType: 'prefix' }`，或以 `targetId` 代替位置。增删操作取 `add / remove`，位置取 `prefix / suffix`，省略位置时查两侧。已有目标时自动使用其位置，冲突返回 400。删除目标 ID 是当前词缀实例 ID，新增目标 ID 来自目标列表。删一加一同时属于两个方向。新增位置由目标来源决定，移除位置由可移除对象和预兆决定。
3. `candidateCount` 是初筛数量。每个候选的 `actionStatus` 是当前装备及预兆、已选分支下的动作状态，`status` 还检查这次意图。传 `availableOnly: true` 只留能满足意图的动作。`targetIds` 是下一步可选的结果 ID 或删除实例 ID，`validSets` 保留完整的可行删除组合。双删中只点一条时还需指定另一条。点金石的清空是整体效果。占位替换按原位置处理。
4. 新增可把同一个目标 ID 传给 `goal.targetId` 或 `outcomes.filter.targetId`。查看每个选项的 `removableSets` 决定实际删除组合。选择最终结果 ID 和数值，再调用预览和提交。筛选仅用于找通货和候选，不能充当删除约束，也不会改变概率分母。前置条件未通过时，`outcomes` 仍可展示该来源的候选条目，沿用整步的阻断或待核状态，没有可提交的删除组合与概率。
5. 槽位、工艺、编年史词族和 PoB 组分别检查，`conflicts` 给出冲突类型、组键、上限和已占用实例。复合词只占一个槽，但同时占用各自的组。例如戒指的力量与智慧可以并存，复合力量加智慧会同时与两者冲突。额外分组上限可由复核数据 `groupLimits[slug]` 提供，规则包含 `key, families, limit` 和 `source`。`source.file` 对应复核输入的 `inputSha256` 文件名，`source.sha256` 与相应指纹一致，`source.reference` 标明规则出处。编译时校验分类、词族、组键、上限及来源，缺少依据时不添加规则。一个实例在同一组只计一次，组间独立。当前没有从文本猜测出的额外限二规则，限二及其内部互斥用独立测试覆盖。

长杖普通法术等级 +4 是前缀，项链同类词是后缀。若长杖已有该词，崇高石仍可能有其他可加词，但该目标不可再加。混沌石需要先有可移除词，满前缀时只允许删后缀的预兆无法腾出前缀空位。PoB2 的 `Classes/ItemsTab.lua` 中 `UpdateAffixControl` 核对前后缀、互斥组和已有标签，`Classes/Item.lua` 中 `GetModSpawnWeight` 核对生成标签。通货的前置条件由本项目单独校验。

## 从锻铁戒指到 +94 生命

下面示例在仓库根使用 Node 的 ES 模块模式运行。调用本机服务时，把 `call(operation, body)` 换成同源 JSON POST 到 `/api/crafting/` 加操作名。每个步骤使用当前四个标识。服务端忽略客户端传回的装备副本，只复验玩家的选择。

```js
import { createCraftWorkspace } from './craft-planner.mjs';
const run = createCraftWorkspace();
const call = (operation, body) => run(operation, body, { rootDir: process.cwd() });
let state = call('start', { item: {
  baseName: 'Iron Ring', slug: 'Rings', rarity: 'magic', itemLevel: 82,
  affixes: [{ instanceId: 'fire', family: 'FireResistance', affixType: 'suffix', values: [34] }],
} });
function ref({ planId, snapshotId, revision, generation }) {
  return { planId, snapshotId, revision, generation };
}
const goal = { family: 'IncreasedLife', min: 90 };
const actionId = 'Essence_of_the_Body';
const byGoal = call('goal', { ...ref(state), goal });
const row = byGoal.actions.find(a => a.id === actionId).options[0];
console.log(row.ranges, row.targetRange);
const selection = { adds: [{ id: row.id, values: [94] }] };
const choice = { ...ref(state), actionId, selection };
const preview = call('preview', choice);
if (!preview.complete) throw new Error(preview.reason);
state = call('apply', { ...choice, previewId: preview.previewId });
console.log(state.item.rarity, state.step.added[0].lines);
state = call('undo', ref(state));
state = call('redo', ref(state));
```

身躯精华的游戏范围是 80 至 99，目标区间是 90 至 99，确认值是 94。换成 100 时该材料不可达，仍可能存在普通随机来源。`actions.directed.rarityMatch` 仅计稀有度符合的材料。这个例子有 23 种，因已有火抗，实际可用 20 种。另 7 种稀有阶段材料需要到下一步重新检查。

## 对应关系与快照

- [目录](../../craft-catalog.mjs)使用[词池](../../mod-affixes.mjs)经过复核与覆盖后的记录，复用市集分类和简繁英检索。结果键包含底材分类、来源池、通货、位置、等级、全部词族和英文定义。重复原始记录合并计数 `sourceCount`，不用于概率。普通池检查正权重及物等。精华和合金允许零权重。市集关联键可空。
- [状态](../../craft-item.mjs)接受运行时装备、规范快照 `equipment.items[]` 或 `jewels[]`，也接受示例中的显性词缀数组。具体底材用英文 `baseName` 匹配并校验 `slug`。仅有分类时可列待核候选。保留物等、品质、固有词缀、来源和多重标记。复合词缀一个实例，按编年史定义的分量顺序填写 `values`，固定常数也占分量。全部固定时可以省略数组。
- `possibleLossIds` 是游戏里可能损失的实例。`options[].removeIds` 是玩家指定该新增词时可选的删除对象。列表里的文本、类别和位置过滤只影响展示。通货与辅助效果声明的位置会改变本次操作的范围。
- [规划会话](../../craft-planner.mjs)用 `snapshotId` 标识装备与步骤，`revision` 包含规则、证据、词池和底材。`generation` 随确认、撤销和重做递增。`previewId` 绑定当前服务进程和本次选择，应用时重算。会话不会回写角色、配装历史、词条台账、购物车或 PoB2。

### 保存和恢复

本机服务在数据目录的 `.craft-plans` 下按 `planId` 保存起始快照、规则指纹、各步选择与结果摘要、撤销位置及操作序号。新建、确认、撤销和重做时先写临时文件，再替换原记录。保存失败返回 503，内存中的已确认状态不前进。最近使用的 32 份规划保留在内存中。直接调用 `createCraftWorkspace()` 时，需显式传入 `{ storageDir }` 才会写盘。

客户端保存 `planId`。重启后用 `call('resume', { planId })` 取得最新四个标识并重新预览。从磁盘恢复时校验起始快照，按当前规则重放各步并比对摘要，包括可重做的步骤。记录不存在返回 404，规则或底材数据变化、步骤无法重放返回 409，旧文件保留。当前没有自动清理或列出全部规划的接口。

## 调用约定

- `status` 为 `available / blocked / pending`。`available` 表示有可选路径，仍可能需要选择结果。检查 `reason, warnings, requiredSelection`。后者标明下一项输入，如 `adds`、`adds[0].values`、`removeId` 或 `rolls`。只有 `preview.complete=true` 的结果可提交。
- `probability` 描述当前选择关联的事件。状态为 `known` 时给出完整本步概率，`incomplete` 表示仍要指定随机目标，`pending` 表示至少一个随机机制缺少权重或数值分布证据，`not_applicable` 表示这一步被规则阻断。等机会的移除事件记录完整 `candidateIds` 和各个结果的分子、分母、概率。`keepIds` 和界面过滤不会缩小游戏实际随机池。破溃结果通过 `targetProbabilities` 返回每个可破裂词缀的 1/k。多个事件只有证据都完整时才相乘。
- 完整预览和历史步骤另含 `pathChance`，按指定删除集合、添加顺序和词缀阶级计算。版本 1 使用 `ordered: true, excludesValues: true`，不含精确数值、其他顺序或上一步的概率。等机会模型为 `known`，使用编年史权重时为 `estimated`，任一必要分布未核实即为 `pending` 且概率为 `null`。例如四条可破裂词中指定一条为 1/4，下一步混沌石指定移除一条再新增某阶为 1/3 × 该阶权重 / 删后合法池总权重。双增按第一次结果重新计算第二次分母。
- `pathChance.factors` 按顺序保留模型、分子分母、概率、候选数和选中实例或结果编号。加权项另有 `removeIds, hitWeight, totalWeight, pendingCount`。分解随选择写入本机记录，恢复时按绑定的规则和词库重新计算，不信任磁盘估算，也不改变旧版快照摘要。
- 计划步骤的 `materialUse` 记录材料 ID、三语名和数量，`omen` 记录实际触发的预兆，`probability` 保留事件、结果与证据标签。`parentId` 对应变化前快照，下一帧 `snapshotId` 对应变化后快照。结果范围是玩家所选的计划分支，不代表随机制作必然得到该结果。
- `outcomes.filter` 支持 `query, family, statCategory, affixType, availableOnly, offset, limit`。先匹配文本、词族和位置，统计 `categories` 中每类的三语 `labels`、`count` 和 `availableCount`。一个词可以属于多类。选定分类后统计 `counts`，再应用 `availableOnly`，按可用、待核、不可用的顺序分页。每页默认 40，最多 200，按 `total` 继续翻页。
- `actions.materialQuery` 和 `goal.materialQuery` 筛选材料名。`goal.query` 匹配词缀，也支持精华与合金的精确全名。`goal` 还支持 `family, statCategory, affixType, min, max, component`。分量从 0 开始。按该分量的离散步长计算 `targetRange`，取整前消除浮点误差，保留真实的格间限制。
- `goal` 只反查单条新增词缀。普通戒指反查至少 90 生命时，身躯精华返回 `blocked` 和 `requiredRarity: ['magic']`。升到魔法后需重新检查已有词、容量和互斥关系。前置提示不能保证整条路线可达。装备汇总、角色总值与多步寻路未接入。
- `selection.adds[]` 填 `{id, values}`。反查结果可带 `goal: {component, targetRange: [min, max]}`，预览和提交都会检查指定分量。剥离和随机替换填 `removeId`，破裂填 `targetId`，神圣石填 `rolls`。`keepIds` 限制可接受的损失，游戏内的随机池保持不变。普通身躯精华把魔法装备升到稀有并加词，保留原有词缀。完美精华和合金替换时需指定删除实例。
- 预兆目录由 `start` 和 `actions` 返回。用 `actionIds` 和 `exclusiveWith` 查看可搭配的通货与预兆。

## 随机模拟接口

模拟是规划会话旁的独立记录。启动仍需当前规划的 `planId, snapshotId, revision, generation`，后续请求仅带 `simulationId`。每个阶段至少包含一个命中条件。`requiredAffixes` 数组中的每一项都必须满足，单项的 `outcomeIds` 或 `instanceIds` 数组代表候选中任意一项；`absentInstanceIds`、`affixCount`、`affixCounts`、`corrupted` 和 `rarity` 用于状态目标。

| 操作 | 请求 | 说明 |
| --- | --- | --- |
| `simulate-start` | 当前规划标识、`actionId, target`，可选 `selection, seed, resetOnMiss` | 从当前快照建立模拟并返回 `simulationId`。`selection` 只接受辅助预兆，具体结果由模拟器抽取。 |
| `simulate-run` | `simulationId`，可选 `limit` | 运行 1–500 次，停止于目标命中、阻断、待核、单次请求上限或总计 10,000 次。只记录成功执行的尝试。 |
| `simulate-resume` | `simulationId` | 从磁盘重放并校验模拟记录。规则或词库版本不匹配返回 409。 |
| `simulate-next` | `simulationId, actionId, target`，可选 `selection, resetOnMiss` | 仅在阶段结束或停止后，从当前结果添加下一阶段，最多 100 阶段。当前 UI 支持携带上一阶段已命中的词缀条件。 |
| `simulate-targets` | `simulationId, actionId, operation, filter`，可选 `selection` | 先按当前主通货与辅助预兆计算合法候选，再搜索和分页；同时返回本次 `requiredAdds`，不修改模拟结果。 |

模拟响应包含 `item, status, attemptCount, attempts, materialTotals, baseUnitsUsed, stageIndex`。`attempts[]` 保留该次操作、目标、前后装备、抽样模型、材料及目标命中状态。`models[].status` 为 `known` 时只代表当前规则下已采用的模型，`estimated` 表示编年史相对权重或数值分布估算。`pending` 或 `blocked` 不记录消耗，不推进随机状态。种子和随机状态在本地记录，用于确定性恢复。

候选搜索只影响候选列表。添加目标可将多条候选保存为一个“任一命中”组，也可建立多个组并要求“全部满足”。每阶段最多 6 条 `requiredAffixes`。破裂候选多选表示任一实例被锁定。移除与重掷的多选条件按“全部满足”处理。具体 T 阶可通过候选中的单独词缀阶行表达。模拟目标接口支持 `valueRanges`，但工作台暂未提供逐分量数值目标输入。

## 前端接入约定（规则第 4 版）

[主菜单和装备快捷入口](../../dist/app.js)使用同一工作区。服务端通过[概率模块](../../craft-probability.mjs)提供受影响范围与概率依据。下面列出接口字段的用途，供界面按需读取。

1. 装备卡以 `instanceId` 定位整条复合词。删除看 `impact.removal.candidateIds` 和 `excluded`，破裂与重掷看 `impact.candidateIds`。排除原因包含 `fractured / wrong_side / higher_level / not_desecrated / forced_target`。实际风险范围与可点选的 `removeIds` 分开。只在可选范围中指定目标。
2. 删除一条可沿用 `removeId`。强效剥离使用 `removeIds: ['a','b']`，少选、重复或包含破裂词均不能提交。无放回等机会模型的整组概率为 1/C(n,2)，每条被删概率为 2/n。强效崇高按空位最多指定两条，依次校验词族和容量。单预兆用 `omen`，或用 `omens` 数组。仅支持削切配左旋或右旋抹除双选，先排除破裂和另一侧，再取最低需求等级，平级等机会。等级缺失且需比较时待核。混沌石先删后加，强效和完美的新增词最低等级分别为 35、50。
3. 反查选中后将 `goal: { component, targetRange: [min, max] }` 放入对应的 `selection.adds[i]`，与 `id, values` 一同预览和提交。目标区间会在服务端复验。旧调用省略目标时只检查合法范围。目标查询的 `actions[].chance` 汇总合法目标阶级，`partialRanges` 标记尚需数值判定。行级 `chance` 仅对应新增词缀身份。读取 `branches` 看每个可能删除分支下的候选数、命中权重与总权重。搜索、翻页和保留要求不改变实际分母。
4. `probability.events` 逐项展示。仅 `known` 且数值非空时显示本步模型概率。等机会删词是规划假设。普通词的 `weightShare` 只表示完整本地合法池中的相对权重，删除分支按等机会合并。预览明确指定删除时，新增事件按已删除该实例的条件给出。待核池、零分母、重复证据均不推断实际概率。不要把权重占比、数值区间或定向保证的词族当成指定成品的概率。
5. 调用 `history`（默认 25 帧，最多 100 帧）展示起点、各步及可重做分支。当前 `materialTotals` 只计算游标前已生效的通货和预兆。揭示本身不重复消耗骨头。每帧 `step.materials` 为本次用量，`step.changes` 含词条和状态差异。用 `compare` 按快照 ID 比较任意两帧，差异按请求方向，区间操作和用量按原制作顺序返回。两项查询均带当前四个标识。旧版规则记录保留原文件，跨版本拒绝重放并返回 409。

[点金石说明](https://poe2db.tw/us/Orb_of_Alchemy)确认支持普通和魔法物品。[强效剥离](https://poe2db.tw/us/Omen_of_Greater_Annulment)、[强效崇高](https://poe2db.tw/us/Omen_of_Greater_Exaltation)、[削切](https://poe2db.tw/us/Omen_of_Whittling)和[右旋抹除](https://poe2db.tw/us/Omen_of_Dextral_Erasure)分别决定数量和移除范围。物等 82 锻铁戒指的最高生命，独立工具返回 100–119，当前词库与引擎对应 120–139，故保留来源差异，禁止以独立工具的旧概率背书当前词池。PoB 数据按底材和已有词标签的首个匹配值校验生成资格，0/1 不作抽取权重。

## 已复核的规则及边界

- 导入时按来源区分显性词缀、底材固有词、附魔、符文及附加说明。普通显性匹配不借用腐化池。Twig Focus 的 `25% increased Spell Damage` 缺少明确腐化来源时保留待核。`{essence}16% more Spell Damage` 可定位到 `Essence_of_Sorcery`。通用精华标签可匹配完美精华，排除同池的合金。未知显性词会让制作进入待核，避免凭空增加空位。
- `capacityAfter` 按目标稀有度计算容量。Penumbra Ring 的魔法容量为前 2 后 0，稀有为前 5 后 1。Absent Amulet 的魔法容量为前 0 后 0，稀有为前 2 后 2。[点金石](https://poe2db.tw/us/Orb_of_Alchemy)重建为四条词，先校验稀有容量，再逐次提交已选部分到 `outcomes`，选满四条后预览。
- [神圣石](https://www.poe2wiki.net/wiki/Divine_Orb)同时处理可变底材固有词和显性词。祝福预兆限定固有词。附魔、符文、破裂词、印记和未揭示词不参与。以 `targetIds` 中的实例 ID 为键，给每个目标填写完整数值数组。`step.changed` 返回前后对照。缺少可信区间的实例列入 `unresolvedIds`，有其他可重掷词时允许继续并警告。确认后清除未知值，标记 `unresolvedRoll: true, contributes: false`。只有未知区间时整步待核。
- 常规制作支持蜕变、增幅、富豪、崇高、点金、剥离、破溃、神圣及已核对的定向材料。破裂词不进入可删除或可重掷集合。显性词缀改变容量、信息不全或无法确定实际词族时待核。
- 已有亵渎词（含未揭示）或印记时，禁止再用[深渊精华](https://www.poe2wiki.net/wiki/Essence_of_the_Abyss)施加印记。施加亵渎按分类使用锁骨、肋骨或颚骨，可配左旋／右旋死灵限定占位方向。印记按原位置替换。仅从文本导入 `Mark of the Abyssal Lord` 无法区分前后缀，保留待核。未揭示只占位，`Reveal_Desecrated` 揭示后保留亵渎标记。可点占位直接打开揭示，深渊回响只在这个步骤显示，选择后记录一次计划重掷。普通池按物等过滤，已核对专属池仅限锻铁戒指的 22 条。印记的精确升阶算法未建模。
- 腐化只开放 `Vaal_Orb` 的 `branch: 'unchanged'` 和 `Architects_Orb` 的 `branch: 'destroyed'`。前者改变腐化状态，后者结束后续制作。其他腐化结果、熔炉印记、特殊亵渎、催化剂、打孔和镶嵌规则待补。

## 证据与回归

[内置证据](../../scripts/craft-evidence.json)已复核到 PoE2 1.0.1 和 PoB2 `0.27.0+dev.fe64d19f4060`，修订 6。保留输入指纹、95 种材料身份、51 类中的 1,660 组关系和锻铁戒指专属候选。运行时只读取仓库内文件。可用[证据复核脚本](../../scripts/revalidate-craft-evidence.mjs)核对现有制作证据是否仍匹配当前编年史与 PoB2 的来源身份，再用[编译脚本](../../scripts/compile-craft-evidence.mjs)更新经过人工审查的候选。证据随本体分发。

强化精华的 90 组防御模板已按底材解析实际生效的分量，要求分类、词族、位置、等级与区间对应到唯一的普通词及其 PoB 记录。力量鞋显示护甲，敏智鞋显示闪避和能量护盾。永恒精华的 151 组材料与底材关系按力、敏、智展开为 453 个分支，按位置、等级、互斥组及实际英文定义核对 PoB。定向属性可跨越普通权重限制。缺简繁译文时回退英文。

本次 1,660 组材料与底材关系展开为 2,012 个结果分支，含深渊印记的两种位置。1,992 个有对应的 PoB 词缀与互斥组，其余 20 个待核，包括 7 组胸甲谵妄精华的随机核心天赋、1 组权杖适性合金和 12 组新增的陷阱材料。陷阱目前无可核对的具体底材，32 种材料均不开放执行。该统计只衡量结果身份。实际可用性还要检查底材、稀有度、槽位、已有词和物品状态。

运行 `node scripts/compile-craft-groups.mjs` 可重建[内置普通词组](../../scripts/craft-normal-groups.json.gz)，可在命令末尾给出包含 `PoE2/Data` 的引擎目录或设置 `POB2_ENGINE_DIR`。[普通词缀组编译器](../../scripts/compile-craft-groups.mjs)读取 `ModItem.lua`、`ModJewel.lua` 和 `Bases/*.lua`，按位置、词缀名、英文定义、等级及底材标签首个匹配权重筛选唯一记录。1.0.1 数据共 8,008 条正权重记录，7,857 条已关联，151 条待核，分布在权杖 2 条和陷阱 149 条。PoB2 0.28.0 新增的 22 个互斥组记录补齐了项链 6 条和戒指 16 条，戒指亵渎揭示现可用完整的普通与专属候选池进行三选一模拟。权杖待核两条与陷阱缺少具体底材的 149 条仍不允许生成概率模拟。普通池没有模拟所有特殊标签和局部权重倍率。

PoB 互斥组和编年史词族分别保存。同族或同一已知 PoB 组都拦截。只有跨来源键名重合时保留待核。立项时的离线比对及未建模机制详见[制作设计](../crafting-currency-design.md)。

[词组回归](../../tests/craft-groups.test.mjs)核对组上限、来源和复合占位。[定向规则回归](../../tests/craft-planner.test.mjs)核对来源、数值边界、导入格式、恢复及记录异常。[随机模拟回归](../../tests/craft-simulation.test.mjs)核对目标重试、分阶段恢复、概率标记、双手法杖破裂与混沌石路线。[制作页面回归](../../tests/craft-planner-ui.test.mjs)核对定向工作台、模拟目标搜索、重绘状态、底子模板和估价呈现。[成交价回归](../../tests/craft-prices.test.mjs)核对映射覆盖、成交量加权、完整小时、赛季隔离、缓存和失败回退。[本机 HTTP 回归](../../tests/upgrade-stage3.test.mjs)覆盖 14 个操作、同源与 JSON 格式检查及过期重放。
