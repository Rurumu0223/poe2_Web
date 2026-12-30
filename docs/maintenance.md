# 验证、数据维护与跨会话交接

[开发首页](README.md) · [架构](architecture.md) · [产品约定](product-decisions.md)

## 1.0.1 / PoB2 0.28.0 版本复核

[PoE2 官方公告](https://pathofexile2.com/community/post/24252)确认新增 Enriched Crimson Amulet、Enriched Bloodstone Amulet、Essence of the Sanguar、Bloodbound Essence、Goldshaper、Gatecrasher 与 Zalatl's Ire，并包含 Crossbow 技能、Multitrap、Fire Trap、Shadow Extraction、天赋及机制调整。[官方 1.0.1 热修](https://pathofexile2.com/community/patch-notes)中，Hotfix 1 修正苍白君主词条在双武器组未生效，Hotfix 3 修正苍白君主的号令没有统计武器词条亲和。当前数据复核基于 GGG 天赋树与 PoB2 0.28.0，不从只返回网页框架的官方简中入口推断译名。

- 词库与基础索引更新到 1.0.1。重新检查 PoB2 普通词组、Shield/Buckler 底材、暗金模板、支持宝石、亲和奖励卡、天赋树图集和 19 个剧情永久奖励节点。剧情树回归实测 19 个节点及 15 个选择分支。
- 补回 68 个盾牌底材，包含 PoB 新增 `Crest Shield`、`Tower Shield`、`Targe` 类；四类盾牌、旧名与既有底材索引一并验证。新项链与四个盾牌底材增加简繁名映射。
- 让已开放掉落的 Gatecrasher、Goldshaper、Zalatl's Ire 以核准的简繁名称和底材进入市集名称检索。PoB2 尚无这三件暗金的可核验词缀定义，因此不给它们添加推断的词条筛选。
- 亲和页面简繁译文从各自语言的 97 个卡片读取，使用英文卡片顺序与数量校验关联。Trade2 的 97 组亲和条件使用对应简繁名称，英文定义与稳定官方 ID 绑定。英文“近期每次使用攻击”的 1.0.1 措辞更新后，简繁卡片同步核对。
- 复用本地已有 PoB2 安装中 `Data/poe2/zh-rCN/items.json`、`zh-rTW/items.json` 的实际内容；新增 `Enriched Bloodstone Amulet`、`Enriched Crimson Amulet` 的中文显示名参考其底材组件名称，英文暂未提供相应中文物品译名。
- 旧已译装备词缀、宝石、天赋和物品名的汉字丢失会被跨版数据审计阻断。装备、精髓、毁灭、绑定、灵魂、插槽及神射手特殊词池使用共享译文模板并校验每个数值的顺序。修订 17 同步三档引路石词池，编年史已移除两条只有内部字段的亵渎记录。剩余一条 PoE2DB 的不透明 `[1]` 词条标记待核。蓝宝石晕眩阈值后缀有 PoB 与官方市集双重证据，继续保留。

验收前运行 `node scripts/audit-data.mjs --prepare` 与 `node scripts/revalidate-craft-evidence.mjs 1.0.1 0.28.0`。制作证据以词池、PoB 词缀身份和文件哈希复核，重复运行保持 revision 不变。

## 重跑一次本地验证

在仓库根使用 PowerShell 和 Node 24。可分段运行。下面的命令不发布、不执行 `--prepare`，也不读取个人配装。

```powershell
node docs/examples/check-docs.mjs
node docs/examples/trace-resistance.mjs
node scripts/audit-data.mjs
$files = (Get-ChildItem -LiteralPath tests -Filter '*.test.mjs').FullName
node --test --test-concurrency=1 $files
git diff --check
git status --short --untracked-files=all
```

- [文档检查](examples/check-docs.mjs) 检查当前手册本地链接、显式路由表，并列出未被手册直接链接的源码和测试。它按当前 `server.mjs` 的路由写法解析，不会调用接口，也不校验外部网站。
- [火抗演示](examples/trace-resistance.mjs) 通过真实业务函数复现同属性不同阶级、来源投影、双入口保底策略、规划基线、差异摘要、官方 ID 回填与清除、市集编译。合成物品刻意保持相同槽位和核心属性，观察 `snapshotId` 和 `ledgerRevision` 的变化。
- [数据检查](../scripts/audit-data.mjs) 验收本地文件及查询往返。已有匹配的引擎时再运行 `node scripts/audit-data.mjs --verify-engine`，需要时用 `POB2_ENGINE_DIR` 指定含 `PoE2/Data` 的引擎目录。这个选项在内存中重建关联作比较。
- 需要完整报告时用 `node scripts/audit-data.mjs --report <已有目录中的报告路径>`，选择单独的输出文件。`--prepare` 会改动派生索引和清单，留给数据准备过程。[数据测试](../tests/data-audit.test.mjs) 覆盖异常和校验路径。

## v0.2.28 基础上的工作区复核记录

业务基线 `2787693`，Node 24.24.0，pob4agents2 0.2.13，PoB2 0.26.0，[词库补丁 1.0.0C、数据修订 5](../l10n/l10n-manifest.json)。下列数字对应仓库内置文件。在线上游、用户缓存和安装包需要另行核对。

| 检查 | 结果 | 含义 |
| --- | --- | --- |
| Node 测试 | 227 通过，0 失败，0 跳过 | 包含真实词池、制作、规划、协议、更新以及部分本地 HTTP 回归 |
| 数据验收和引擎比对 | 均通过 | 3,353 次查询编译，1,646 次导入回归 |
| 官方国际服 Trade2 目录 | 远端 9,367 条，引用 4,105 条核对通过 | 检查引用的 ID、域与英文定义。发布时应再次拉取 |
| 词池记录 | 扫描 24,282 条，11,441 条计入可生成关联键的统计 | 计数按分类和词池中的出现次数，包含重复来源 |
| 已建立关联 | 8,618 条来源记录，去重后 1,646 个关联键，1,897 个分段 | 一个关联键可跨多个底材，并可拆成多个官方条件 |
| 未建立完整关联 | 2,823 条，去重后 896 个来源键 | 普通 1,617，腐化 382，亵渎 258，腐化升级 566。缺关联与确定性映射错误分开 |
| 非阻断提示 | 98 项 | 54 项译文数字或条件常数差异，31 项暗金来源变化，10 项已复核来源缺失，3 项底材缺池 |

### 1.0.0C 的名称与交易复核

[编年史补丁记录](https://poe2db.tw/us/Version_1.0.0C)和物品页提供改动说明。[官方物品目录](https://www.pathofexile.com/api/trade2/data/items)核对英文名与底材组合，台服、国服目录核对各自名称。[官方词条目录](https://www.pathofexile.com/api/trade2/data/stats)核对检索条件。官方新社区公告页本次仅返回网页框架。81 个分类全部拉取成功，未保留抓取失败的分类。词包包含 520 组装备名称、1,354 个技能与辅助宝石名称、1,619 个天赋名称。图标索引有 4,538 条记录。

- [复核表](../l10n/reviewed-mappings.json)的 `itemCatalog` 以补丁号、编年史标识、英文暗金名和英文底材共同校验 94 组身份。仅有名称和底材证据时允许按这两项检索，词缀模板留空。PoB2 的版本标签可能出现在底材前面，需先选择当前版本，再区分底材与词条。新版本不直接沿用旧目录。
- 裂风 Windripper 从 Double Limb Bow 改为 Greatbow。后者对应简中巨弓、繁中雙肢弓。普通 Double Limb Bow 保留简中双臂弓、繁中巨弓。旧暗金与旧底材同时匹配时，只在生成检索的副本里迁移，原始配装快照保留。两把弓的需求和固有词不能互换。
- Caged Mammoth 补充繁中囚籠猛獸，Megalomaniac 补充简中妄想症。Echo of Kalandra 在编年史中有记录，本次未在官方目录确认，暂不新增暗金检索模板。
- Crimson Copper、Crimson Leather、Crimson Silver 分别更名为 Sanguar Resin、Sanguar Thread、Sanguar Oil。更新三种新名称的图标路径并兼容旧图标键。
- 燃印改用固定条件 `explicit.stat_2262081212`，每 4 秒、0.5 及 4 都是条件常数。阿萨克的凝视改用伏击命中中毒 `explicit.stat_2540310085`。这两项以暗金来源指纹限制覆盖范围。
- 与旧包比较，少了 55 个原关联键。其中 53 个在新键下保留等价检索分段。另 2 个为单手剑和双手剑的亵渎移速惩罚，编年史已改为降低，官方同域 `desecrated.stat_227374493` 仍为提高。两条保留译文并暂停自动匹配。旧键变化会在跨包审计中额外产生 1 条覆盖提示。
- 制作证据随本体分发。词包及证据版本需要一起核验，详见[制作证据与回归](modules/crafting.md)。当前工作区的回归结果不代表已发布给客户端。

三个底材分别是 `Grand Cuisses → Boots_str_dex_int`、`Grand Manchettes → Gloves_str_dex_int`、`Grand Visage → Helmets_str_dex_int`。盾牌与塔盾的命名迁移、历史生命档位记录详见[此前的上游复核](data-mapping-review-2026-12-12.md)。该记录的覆盖统计对应当时的数据，不能直接混入本表。

### 天赋映射单独核对

[本版树资源](../assets/tree) 包含 `0_5` 与 `1_0`。实际调用 `getSnapshotHydrationContext`，`0_5` 得到 1,253 个节点条目，其中 840 个带交易选项。`1_0` 收录 1,390 个条目，其中 1,388 个有编年史关联，998 个有官方交易选项。条目只覆盖需建立关联的节点。下面可独立复测内置数据。

```powershell
@'
import { join } from 'node:path';
import { getSnapshotHydrationContext } from './trade-search.mjs';
const baseRoot = process.cwd();
const dataDir = join(baseRoot, 'tests', 'isolated-data');
const ctx = getSnapshotHydrationContext({ baseRoot, dataDir });
for (const [version, nodes] of Object.entries(ctx.passiveLinksByTreeVersion)) {
  const withOptions = [...nodes.values()].filter(n => n.tradeOptionIds?.length).length;
  console.log({ version, nodes: nodes.size, withOptions });
}
'@ | node --input-type=module
```

旧树保留顶层 `passives`、`sources.tree`、`coverage.passives`。新树在 `passiveTrees['1_0']` 独立保存节点、指纹和覆盖信息。构建和发布按版本验收。运行时某版树指纹失配时仅该版的天赋交易关联停用。旧数据包没有新索引时需重建或更新词库。见[跨版回归](../tests/passive-trade-versions.test.mjs)。

## 哪些文件是维护源

| 工作 | 入口 | 产物或核对对象 |
| --- | --- | --- |
| 三语词池 | [编年史同步](../scripts/sync-poe2db.mjs) | [词池](../l10n/poe2db-mods.json.gz)，核对分类、来源、条件和范围 |
| 官方目录 | [Trade2 同步](../scripts/sync-trade2-mapping.mjs) | [市集映射](../l10n/trade2-mapping.json.gz)，核对 ID、定义、域、选项和版本 |
| 底材和暗金 | [底材生成](../scripts/build-bases-index.mjs)、[暗金生成](../scripts/build-uniques-index.mjs) | [底材索引](../l10n/bases-index.json.gz)、[暗金索引](../l10n/uniques-index.json.gz) |
| 复核与关联 | [决策基准](../l10n/reviewed-mappings.json)、[关联生成](../scripts/build-trade-affix-links.mjs) | [已生成关系](../l10n/trade-affix-links.json.gz)，检查复合、阶级、方向、局部作用和来源指纹 |
| 数据发布 | [验收说明](data-validation.md)、[桌面与更新](modules/desktop-updates.md) | 本地候选通过后再核对打包内容、签名、官方实时定义和客户端兼容版本 |

改动对应关系时记录来源版本、原始英文、对应三语、PoB 定义、官方 ID 或选项、反例与决定理由。对没有可靠检索条件的条目保留未匹配或显式停用。旧基准失效时先确认身份变化，再决定迁移。重建后看生成结果，避免只改一次性的压缩输出。

## 跨会话接手

一个可以独立验收的模块可以开独立会话。一条链路涉及多个模块时，用同一份输入样例、同一组 ID 和共同验收结果贯穿。涉及多个开发者时，提前明确共享文件的修改范围，尤其是 `server.mjs`、`dist/app.js`、`dist/styles.css`、`modifier-ledger.mjs` 与词库清单。

| 接手场景 | 先核对 | 交付时至少能说明 |
| --- | --- | --- |
| 汉化或市集误匹配 | 原记录、底材、词族、域和 `affixLinkKey` | 受影响的来源、实际检索 ID、反例、审计变化 |
| 面板与规划不一致 | 角色侧、武器组、`ledgerRevision`、`sourceMask`、`rowKey`、选择的位置 | 左侧合计、右侧贡献、固定值、目标、购买门槛 |
| 刷新后仍是旧装备 | 在线来源、活跃历史、装备指纹、已载入槽、刷新结果 | 哪一层发生了变化，是否重建台账和旧规划 |
| 天赋或技能错误 | 树版本、职业、节点覆盖、图集、`gemId` 和可交易性 | 展示、计算、交易选项分别是否成立 |
| 更新后仍旧版 | 实际端口、根目录、运行覆盖层、版本和 commit、数据代 | 本地构建、远端发布、客户端下载和实际加载分别到哪一步 |

### 可复制的交接模板

```text
任务与完成标准
业务基线和数据版本
涉及模块、共享文件与当前未提交修改
当前侧 / 参照侧、武器组、来源开关
输入样例、快照或台账修订、实体 ID 与预期对应值
已确认的产品决策与适用范围
已实现、只做了设计、待核对的内容
执行过的验证、结果及未覆盖项
下一步和复现命令
提交、推送、打包、发布、客户端实际版本各自状态
```

维护手册只放可公开复现的合成样例。实际角色码、玩家链接、私钥、会话凭据和本机运行状态文件留在各自的本地目录。
