# 角色、装备来源、天赋和技能

[开发首页](../README.md) · [身份与数值](../data-rules.md) · [接口](../interfaces.md)

## 编年史数据与复核

技能来源同时核对 PoB 宝石编号和游戏物品编号。女王冲锋等升华授予技能保留编年史说明，市集搜索和预购草稿排除这类技能，同组可交易辅助宝石仍能检索。旧引擎缺少的授予技能由已复核映射补入，新引擎存在任一相同身份时优先采用引擎记录。

天赋读取完整的武器组与覆盖信息。pob4agents2 0.3.2 返回的 conqueredSocket 标明征服该节点的永恒珠宝插槽。天赋悬停显示珠宝与覆盖前后的名字，词条台账按插槽追溯来源，只计算生效的天赋属性。覆盖后的节点不继承原节点市集选项。

「暗金效果」支持按物品、分支、标签与具体效果混合查找，附三语说明和来源页。「亲和词缀」保留原有入口和条目 ID。两处均读取[市集共享目录](trade.md)，离线说明在市集对应关系失效后仍可查阅，此时不显示已确认的官方 ID。

[宝石和亲和详情](../../encyclopedia-effects.mjs)读取随本体分发的[效果快照](../../scripts/encyclopedia-effects.json.gz)。当前快照对应游戏 1.0.1 与 PoB2 0.28.0，包含 1,244 张本地技能与辅助宝石效果卡。宝石按补丁、宝石 ID、变体和名称匹配。PoB2 卡片按标明的自然上限等级、零品质计算，普通和替代品质另列 20% 的效果。编年史卡片按来源的等级范围展示。两者分别标注来源。无分段数值的条目只列已确认的说明与属性。

首次打开未预置完整编年史卡片的宝石时，本机服务按目录中的页面名向 PoE2DB 请求简中、繁中和英文卡片。仅解析英文名称匹配的宝石自身提示，不传配装。成功结果按补丁、页面名和英文名缓存到数据目录 `.encyclopedia-cache` 一天。失败时保留旧卡片或回退到本地 PoB2 数据。同步 1.0.1 时，简繁亲和词条页未返回可解析卡片，脚本保留先前核对过的译文，并检查官方身份和奖励数量。亲和分支以完整 Trade2 选项 ID 区分，每档按物品件数列出奖励，未接入人物收益计算。

维护者在可信的 PoB2 引擎 `PoE2` 工作目录用 LuaJIT 运行[效果导出脚本](../../scripts/export-gem-effects.lua)，第一个参数是临时 JSON 输出路径。回到仓库运行 `node scripts/sync-encyclopedia-effects.mjs <导出路径> <pob4agents2 根目录>`，由[同步脚本](../../scripts/sync-encyclopedia-effects.mjs)复核三语亲和件数与宝石卡片后写入压缩快照。更新时检查引擎版本与编年史补丁，执行[专项回归](../../tests/encyclopedia-effects.test.mjs)。

同一游戏补丁下仅重建 PoB2 文本时可追加 `--engine-only` 复用已核对的网页快照。宝石数值翻译会检查数值和百分号，丢失数字时保留原文。三条侍从指令按 `variantId` 与本地化表补译。恒远魔蛊繁中排除条件中误写的狂怒球按英文、简中和 PoB2 规则校正为暴击球。

词条权重按物品类和来源分开，默认物等上限 100。通货对照和所选部位明细共用相同等级门槛和方向约束，默认物等 82。左侧为源记录数，定向材料按制作目录去重并按部位解析实际效果，不使用空的市集关联键连接。搜索和前后缀显示筛选保留原分母。全 0、全 1 的来源不推断概率。亵渎专属单列，定向结果标明待核与已确认状态。参考权重未扣除具体装备的占位和互斥。

## 从导入到可显示的配装

[server.mjs](../../server.mjs) 的 `load` 识别分享码、XML 和支持的 HTTPS 链接。当前侧进入 `guide`，参照侧进入 `guide-reference`。影响槽位的操作通过 `serial` 排队。同一份配装内部的多项读取由 `build(slot)` 并行发起。

| 输入 | 保存的本地副本 | 怎样获得更新 |
| --- | --- | --- |
| 粘贴分享码、TXT | 原始分享码文本 | 重新导入，或给活跃记录绑定可刷新的角色 URL |
| XML | 原始 XML | 本地副本只代表当次导入，文件后续变化不会自动同步 |
| 普通在线配装链接 | 载入后尝试导出 XML | 重读同一链接，内容取决于上游是否更新 |
| 可识别的 poe.ninja 角色链接 | 抓取公开 PoB 码，保存 TXT | 再次取得该角色公开导出。网站本身没刷新时可能仍是旧装备 |

[历史库](../../build-history.mjs) 用 `contentHash` 去重，用 `activeCurrentId` 与 `activeReferenceId` 指向活跃记录。`loadFromHistory` 优先使用现存本地副本，缺失时尝试原链接。`refreshHistoryBuild` 先写临时文件，再替换副本，更新元数据和装备指纹。没有旧指纹时 `equipmentChanged` 可以为 `null`。

### 手动和后台刷新

[角色链接解析](../../dist/poe-ninja-character.js) 将支持的个人角色页或 builds 详情页转换成 `profileUrl` 与 `exportUrl`。[服务端抓取](../../poe-ninja.mjs) 负责取得公开分享码。绑定来源与重读数据是两个动作。玩家需要上游即时刷新时，从个人角色页登录并触发网站刷新，再回工具同步。

服务启动约 5 秒后尝试刷新，此后服务端与 [app.js](../../dist/app.js) 各有十分钟调度。`refreshActiveData` 共享进行中的工作，按上次尝试节流。无链接跳过，无法定位具体角色的忍者网链接计入 `needsManualRefreshCount`。结果里的 `items`、`errors`、`skippedCount` 分别处理。预购清单刷新只重编译链接。

**排查“没更新”时**，先确认活跃记录和绑定的角色 URL，再看是否实际执行、哪一侧失败，以及 `equipmentChanged`。最后核对网站公开导出是否变化。一次请求成功不表示上游装备已变化。

## 运行时组装

| 模块 | 输入与输出 | 降级和排查重点 |
| --- | --- | --- |
| [服务端](../../server.mjs) 与 [引擎 RPC](../../engine-rpc.mjs) | `summary / items / skills / tree inspect / status / config`，按槽读取 | 树、状态或配置读取失败可降级。引擎未启动、槽位未加载与属性为零分别判断 |
| [物品解析](../../mod-affixes.mjs)、[翻译](../../l10n.mjs) | 原始物品 → `affixData.groups`、词池、阶级、三语名称和来源 | 运行时去掉引擎原始 `raw` 字段，需复查导入原文时找历史副本 |
| [PoB 数值还原](../../pob-rolls.mjs) | 用导出的区间、取值比例和引擎精度还原装备和珠宝实值，保留原始 `mods` | 仅有区间时标记 `unresolvedRoll`，允许查看模板，台账不累计端点，市集不自动填入数值。跨行合并复合词缀须核对完整区间和来源标记 |
| [词缀生效判断](../../item-effects.mjs)、[来源标签](../../dist/affix-origin.js) | 插槽、部位、物品标签、天赋授予 → 有效行与 `origin` | 确定未生效的羁绊要在数据层排除，UI 只负责表达证据 |
| [属性来源](../../stat-sources.mjs) | PoB 属性拆解 → 装备、珠宝、技能、转化等来源说明 | 可为空。PoB 核验结果不可重复加到词条台账 |
| [台账](../../modifier-ledger.mjs)、[共享投影](../../dist/modifier-projection.js)、[词条面板](../../dist/modifier-panel.js) | 组 1、组 2 各自汇总，按行和来源展示 | 改筛选只动投影。原始来源保留供详情、锁定和追溯 |
| [技能来源](../../skill-sources.mjs)、[技能对比](../../dist/skill-compare.js) | 技能组、宝石和辅助效果，匹配当前与参照 | 补充来源失败时保留原技能。对比关注等级、品质、腐化及武器组 |
| [天赋树](../../tree.mjs)、[节点与收益](../../dist/passive-data.js)、[绘图](../../dist/passive-tree.js)、[名称搜索](../../dist/passive-search.js)、[拼音数据](../../dist/passive-search-data.js) | 树版本、职业、升华、分配和覆盖节点 → 坐标、图集、路线、收益与名称索引 | 缺图检查同版本图集，升华错位检查职业映射及版本。搜索覆盖当前盘全部可定位节点，名称支持英简繁、拼音全拼和首字母 |
| [珠宝对比](../../dist/jewel-compare.js) | 孔位与已装备珠宝 → 来源、收益、定位和市集入口 | 区分空孔、未分配孔与已插珠宝。一个珠宝贡献只算一次 |
| [剧情判断](../../dist/campaign-rewards.js)、[奖励面板](../../dist/campaign-rewards-panel.js) | 1.0 任务清单、角色天赋节点和 PoB 配置 → `checks / unavailable / evidence` | 显示配装是否计入，游戏内完成情况仍需任务记录 |
| [编年史服务](../../encyclopedia.mjs)、[搜索归一化](../../search-fold.mjs)、[界面](../../dist/encyclopedia.js) | 天赋、技能/辅助宝石与通货道具（基础通货/骸骨/精华/合金/预兆）混合检索及分部位词缀权重范围查询 | 目录候选与配装解耦。通货条目通过制作目录按部位与物等实时汇总词池权重与全池/同侧占比，不改写角色状态 |

### 来源证据和实际生效

[暗金词条汉化回归](../../tests/unique-affix-l10n.test.mjs)覆盖[蒼白君主的號令／苍白王谕](https://poe2db.tw/tw/Pale_Sovereigns_Demand)。编年史的亲和分支仍保留英文，简繁分支名采用[项目补译](../../unique-l10n.mjs)。物品与珠宝对比只显示导入的行，市集可按简繁英检索各档实际选项。随机档位说明不指定分支，不据此添加市集条件、推算角色收益或补齐目录词条。不同分支即使共享标签也保留各自的完整选项 ID。

暗金单行优先使用本机 PoB2 词典。缺少汉字时，按固有或显性域匹配当前数据代的市集模板，复核完整英文、常量及参数数量。多参数顺序不明或候选译文冲突时保留原文。已核对的跨行句子要求原文连续且完整，保留每行原始数值、来源和分组。这些展示译文不参与生成 `modId` 或 `affixLinkKey`。

`resolveItemEffects` 按该物品的部位和插槽匹配符文效果。单枚来源已知时可排除另一个部位的固定值。多枚同名符文可能合并成一行，不能看到一个数字就断定只有一枚。插槽资料不完整时部分原始行可能保留 `evidence: unresolved`，不能声称已确认具体符文。

羁绊看 `Wisdom of the Maji` 或同件物品中 Fox Idol 对其他 Idol 的局部授予。没有授予依据的羁绊和未解析的 `Bonded:` 行经 `isEffectiveAffix` 过滤。回归须同时检查物品、台账、规范快照、规划和市集，防止只在提示框中隐藏。

`craftOrigin` 对 PoB 明示标签记录 `pob`，对特殊池匹配记录 `inferred`。多个候选时保留不确定性。仅凭最终成品通常无法还原通货顺序，详见[制作设计](../crafting-currency-design.md)。

### 双组对比和奖励边界

- 天赋图可同时显示两组。共享为金色，组 1 红色，组 2 绿色。当前实线，参照浅色虚线。实际计算只合并共享与当前组。交互细则见[天赋对比](../passive-tree-comparison.md)。
- 角色面板的「剧情奖励」读取本次 `/api/build` 返回的 `campaignRewards`。对比模式可切换当前和参照角色，切换后只显示该角色的选择。支持将「只看多选一」与「只看未计入和未知」组合筛选。刷新后重新核对，不读取历史手填标记。
- 按[编年史任务页](https://poe2db.tw/us/Quest)各奖励的 `PassiveSkillsHash` 对照 PoB 1.0 的 `isQuestReward`、节点原名和效果。六章 16 个节点中 7 个有分支，另有 3 个死境探险节点。仅有节点目录时保留旧配置回退。存在任务分配记录时按 `allocatedNodes` 判定，记录不完整时不把缺失节点算作未分配。任务节点从普通天赋点统计中排除。
- 分支以父节点限定 `variantOverrides` 的 15 个选项。缺编号时可按 `overrides` 的整组效果核对。全部选项常驻，唯一匹配项高亮。编号与效果冲突、未知分支、节点变动分别标记 `conflicting-variant`、`unknown-variant`、`changed-node`，均不沿用旧选择。天赋与旧配置不同时以天赋为准，在 `evidence` 记录 `configDiffers`。
- 12 本专精书和盲眼凶兽缺少逐项天赋记录，武器组点数上限及面板抗性不能证明领取。固定抗性、文身和死境探险分别显示，探险奖励不计入六章进度或 100 精魂上限。PoB 模拟勾选也会影响结果。

## 验收入口

[历史](../../tests/build-history.test.mjs) · [公开角色刷新](../../tests/poe-ninja-refresh.test.mjs) · [符文生效](../../tests/item-effects.test.mjs) · [台账](../../tests/modifier-ledger.test.mjs) · [树布局](../../tests/passive-layout.test.mjs) · [天赋名称搜索](../../tests/passive-search.test.mjs) · [双组](../../tests/passive-weapon-sets.test.mjs) · [剧情](../../tests/campaign-rewards.test.mjs)
