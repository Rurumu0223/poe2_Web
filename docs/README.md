# POE2 配装查看器开发手册

[返回项目首页](../README.md) · 业务基线 [v0.2.28](../app-manifest.json) · `2787693` · 词库 1.0.0C 修订 5

**架构从一份配装及其对应关系出发。** 每个可解释的值都应能追到哪一侧、哪组武器、哪件物品或节点、哪一条有效来源。页面按需汇总和筛选，规划在同一口径下替换贡献，市集再按已核验的对应关系生成官方查询。

第一次接手时，先看[整体架构与快照生命周期](architecture.md)，再看[对应关系与数值契约](data-rules.md)。运行 `node docs/examples/trace-resistance.mjs`，可以从一枚 +40% 火抗戒指一直跟到市集的 `min = 40`。

## 按任务进入

| 我准备处理 | 先读 | 重点 |
| --- | --- | --- |
| 确认以前定下来的交互或功能范围 | [产品约定](product-decisions.md) | 入口默认值、计算时机、生效口径、未实装部分 |
| 导入、角色刷新、词缀来源、剧情、技能、天赋和编年史 | [角色与来源](modules/character.md) | 原始副本、运行时配装、两套台账和 UI |
| 从游戏剪贴板读取装备并保留本机历史 | [游戏装备导入](modules/game-items.md) | 剪贴板捕获、解析、历史卡以及市集和制作跳转 |
| 角色、参照或武器组对比 | [字段契约](data-rules.md) · [天赋对比细则](passive-tree-comparison.md) | 同一行如何对齐，缺失和不可比怎样处理 |
| 市集、分类、前后缀、复合、点伤或预购 | [市集](modules/trade.md) | 从底材词池到官方查询，再到可重编译的清单 |
| 选装备、锁词条、改目标、无解或超上限 | [提升规划](modules/upgrade-planner.md) | 来源范围、固定贡献、求解、证明范围与交易复验 |
| 导出快照、独立分析任务或结果回写 | [分析与工区](modules/analysis.md) | 四域身份、差异摘要、版本回填与适配器现状 |
| 本地运行、桌面托盘、安装、热更新或发布 | [桌面与更新](modules/desktop-updates.md) | 哪份代码和数据生效，如何核对客户端版本 |
| 更新汉化、底材、词池或官方对应关系 | [数据验收](data-validation.md) · [复核基线](maintenance.md) | 来源证据、派生索引、未关联记录和版本缺口 |
| 开发通货与制作规划 | [制作后台](modules/crafting.md) · [制作设计](crafting-currency-design.md) | 按物品状态双向过滤，玩家指定每一步合法结果，预览和历史回退 |
| 新增或修改服务接口 | [HTTP 索引](interfaces.md) | 82 个方法和路径及主要输入输出 |
| 准备跨会话交接、复现或验收 | [验证与交接](maintenance.md) | 回归命令、当前数据缺口、接手模板 |

## 既有专项资料

`docs/gpt/` 和 `docs/gemini/` 保留各阶段设计及实现过程。查当前行为时先看本手册标注的基线、对应源码和测试。产品预期与实际行为有差异时分别记录。旧设计中的预留入口、旧审计数字和早期交互不自动成为当前验收标准。

- 角色与词条的早期说明包括[多配装历史](gemini/build-history.md)、[词缀阶级](gemini/item-affix-tiers.md)、[属性来源](gemini/stat-source-categories.md)、[词条台账设计](gpt/character-modifier-panel.md)和[界面实现](gemini/character-modifier-panel-implementation.md)。
- 规划与交易的专项资料包括[目标规划原方案](gpt/target-upgrade-planner.md)、[词缀关联](gpt/trade-affix-links.md)、[市集第一版](gpt/trade-search-v1.md)、[筛选方案](gpt/trade-search.md)、[市集实现](gemini/trade-search-implementation.md)和[历次数据复核](data-mapping-review-2026-12-12.md)。
- 托管与分析的资料包括[双层解耦设计](gemini/agent-decoupling-architecture.md)、[桌面契约](gemini/tauri-shell-contract.md)、[托盘实现](gpt/tauri-shell.md)和[历史变更](gpt/CHANGELOG.md)。
