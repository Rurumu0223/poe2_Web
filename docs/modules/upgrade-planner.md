# 提升规划 · 从同一行的两组数值到购买门槛

[开发首页](../README.md) · [字段契约](../data-rules.md) · [市集](trade.md) · [接口](../interfaces.md)

## 左右两栏的值从哪里来

固定角色、武器组和启用的来源。以台账 `rowKey` 关联左侧角色合计、右侧已选物品贡献和问题里的 `metricKey`。同一件装备的多行贡献先按语义分开，不同装备提供同一种属性时在同一行相加。选中槽位改变可换池，角色当前值保持原样。

对可加、越高越好的行，假设火抗合计 70，其中可换戒指贡献 40。

| 算式 | 只锁当前值 | 填目标 75 |
| --- | --- | --- |
| 固定贡献 = 合计 − 选中贡献 | 70 − 40 = 30 | 30 |
| 提升值 = 目标 − 合计 | 0 | 5 |
| 新的选中池至少需要 = 目标 − 固定贡献 | 40 | 45 |
| 最终合计 = 固定贡献 + 新池贡献 | 至少 70 | 至少 75 |

左侧填 75 和右侧填 +5 应得到同一目标。锁当前值允许更高，不自动多加几个点，也不凭空添加上限。若能换两件，45 是整个池的要求，无需每件各带 45。越低越好的行要按 `direction` 反向比较。目标、保底和滚动区间的取值不能靠 UI 显示字符串计算。

## 交互与锁定

[规划界面](../../dist/upgrade-planner-ui.js) 的 `open` 区分两种首次进入方式。`freshSession` 为真时新建草稿并清掉旧结果、门槛编辑、检查状态和搜索。仅在同一轮内保留用户调整。

| 动作 | 对应状态与语义 |
| --- | --- |
| 工具栏进入「规划提升」 | `toolbar` → `guardOnlyKeys = []`，默认手动锁，选装备本身只建立起点 |
| 在词条行点「+目标」进入 | `row_goal` → `guardOnlyKeys = null`，启用默认保护，覆盖已有非零且可判方向、符合保底条件的行 |
| 同一次规划再点「+目标」 | 保留其他行已经做过的选择，更新这次指定的目标 |
| 填目标或提升值 | 写入 `goals`，该行显示锁定，输入 0 和留空有区别。清空已有目标或解开整行锁会移除相应目标，并允许该行损失 |
| 锁整行 | 用当前合计设置 `explicitGuards`，保护换装后整行的值 |
| 锁行内部分来源 | `lockedSourcesByMetric` 记录 `sourceKey`。保底 = 当前合计 − 可换来源中未锁部分。切换选中位置后重新检查哪些来源仍有效 |
| 限定某个物品词缀 | 服务端 `affixLocks` 约束指定位置的词族、指标或精确身份及组成项。`preserveCurrent` 还检查物品实例与词缀索引。它比整行总量保底更具体 |
| 固定位置 | 被锁位置不参与替换。`source_excluded` 和 `requires_tree_recalc` 等原因需保留 |

角色图形工作区进入时排除天赋。装备、珠宝开关影响左右两栏和问题的来源范围。已选后不能直接点掉最后一个有效位置。没有可换位置时禁止计算。改变来源后检查暂停的约束，避免上一次装备目标混入仅珠宝的计算。

[后端问题构造](../../upgrade-planner.mjs) 先处理显式保底，再处理 `allowLossKeys`，最后检查默认保护。`goals` 单独参与验证。调用 API 时省略 `guardOnlyKeys` 与传空数组的意义不同。手动模式允许显式输入基线和位置，不应套用角色入口全部默认值。

## 一次计算的生命周期

1. **检视**　`/api/upgrade/inspect` 生成 `problem`、`metrics` 和可选位置潜力。编辑时会做局部刷新或重新检视。完整求解在点击计算后发起。
2. **冻结本次输入**　`buildUpgradeProblem` 选择对应组台账，统一来源投影，生成 `baselineValues`、`fixedContributions`、`positions`、`goals`、`guards`、`affixLocks` 和搜索预算。关联 `context.ledgerRevision`、规则、词库、映射和 `catalogRevision`。树、武器组不匹配和无法建模的机制需单独处理。
3. **构建目录**　[候选生成](../../upgrade-catalog-builder.mjs) 默认枚举 `normal` 词池，按部位、底材、物等、词族、目标和锁定项筛选。普通装备容量按 3 前 3 后，珠宝 2 前 2 后。当前组合生成有采样、数量限制和每组最多 4 个显式词缀的限制。容量上限不代表已穷举所有组合。
4. **搜索**　[Worker](../../upgrade-solver-worker.mjs) 执行[求解器](../../upgrade-solver.mjs)，按变更位置数分层、分支定界和剪枝。`requestId` 跟踪取消或替代。自带目录和调用方提供的 `customCatalog` 需分别看覆盖程度。
5. **验证与放宽**　`validateUpgradePlan` 复算替换后的满足情况，检查锁、机制及组合合法性。`relaxPurchaseThresholds` 尝试降低采购要求并识别必要词缀。保底项不能被候选高 roll 抬升。单词超 T1 时还要核对底材固有、复合及同条件可合并上限。
6. **市集复验**　[交易桥接](../../upgrade-trade-bridge.mjs) 将候选整理成可用物品草稿，复用市集评估和编译。检查 `exact / broad_review / unmapped / blocked`。超出词池或购买要求未过的候选不能标成精确推荐。即便精确也没有检查市场库存。
7. **修改与重算**　手动改门槛后用 `/revalidate` 重新计算整套结果和批量草稿。单位置用 `/trade-draft`。服务缓存最多 16 组，键为 `problemId:revision:catalogRevision`。通常用 `cacheKey + planId` 取回，过期返回 404 时重新计算。新一轮角色或新约束应重新生成问题。

协议名为 `poe2-upgrade-problem/1.0`、`poe2-upgrade-catalog/1.0`、`poe2-upgrade-proposal/1.0`、`poe2-upgrade-result/1.0`。本版规划规则 `1.1.0`，搜索算法 `k-layered-bnb/1.0`。市集规则另行版本化。

## “没找到”如何解释

以击杀回复魔力为例。假设所有贡献都来自两颗可换珠宝，当前分别为 +2 和 0，每颗上限 +2，目标合计 +4。最终需要两颗都贡献 +2，最少只需换掉其中一颗。若只允许一颗提供效果且没有固定贡献，则最高为 +2。

- `requirementBounds` 的 `minimumContributingPositions` 估算至少几个位置要提供该属性，`minimumChangedPositions` 估算至少要换几个位置。两者会不同。存在多位置耦合时独立界限可能不提供。
- 各目标分别能达成，放在一起可能争用相同后缀或互斥词族。此时解释为条件组合冲突。不能把两个单项都说成独立不可达。看 `nearMisses` 与具体约束。
- `perspectives.defaultEasy / extremeMinAffixes / minChanges` 表示三个排序视角，可以指向同一方案。`proofs` 独立报告各视角的证明强度。

| 返回值 | 可以说明什么 |
| --- | --- |
| `proven_minimal` | 允许范围内已排除更少变更的位置数 |
| `proven_optimal_in_scope` | 当前搜索范围内该视角已证明最优 |
| `found_within_budget` | 在预算内找到结果，未证明最优 |
| `proven_infeasible` | 在本次约束和已覆盖范围内已证明不可行 |
| `unproven_incomplete_search` | 暂时没有证明。查看目录截断、采购复验剔除、待复核、取消或超时 |

先读 `catalogMeta.truncation / poolCoverage`，再看 `proofs.searchScopeNote`、`stats.purchaseRejectedCount` 和 `stats.terminatedReason`。把采样未命中解释为全游戏无解，会误导玩家。

## 回归入口

[入口及交互](../../tests/upgrade-planner-ui.test.mjs) · [问题与校验](../../tests/upgrade-planner.test.mjs) · [条件与区间](../../tests/upgrade-numeric-rules.test.mjs) · [求解和冲突](../../tests/upgrade-solver.test.mjs) · [真实词池、复验与交易](../../tests/upgrade-stage3.test.mjs)
