# 分析快照、工区与智能体协议

[开发首页](../README.md) · [快照生命周期](../architecture.md) · [接口](../interfaces.md)

## 生成一次分析

[服务端](../../server.mjs) 的 `resolveAnalysisBundle` 通过 `resolveSnapshotSide` 选择输入。每侧显式历史 ID 优先，其次显式槽位。当前侧未指定时优先活跃历史，再回退到已载入的查看槽。只有给出参照 ID、参照槽或 `includeActiveReference` 才尝试创建对比。判断实际返回的 `mode` 和 `reference`，不能仅凭请求推断一定有参照。

- 历史记录载入分析专用槽 `guide-analysis-current` 与 `guide-analysis-ref`，优先使用原始副本，缺失时尝试来源链接。已经指定槽位时直接读取该槽。缺少可用当前配装会失败。
- `build` 组装运行时数据，`fetchSnapshotExtras` 补取配置、备注和审计。部分字段取得失败允许留空。分析导出与角色页面各自选取需要的数据。
- [normalizeBuildSnapshot](../../analysis-snapshot.mjs) 产生 `poe2-build-snapshot/1.0`，`buildAnalysisBundle` 组装 `poe2-analysis-bundle/1.0`。语言可选 `all / cn / tw / en`，默认保留多语。
- [市集服务](../../trade-search.mjs) 构造 `getSnapshotHydrationContext`，由 `hydrateSnapshotTradeIds` 回填当前、参照及差异里的关联。关联不可用时服务仍可返回基础快照，消费端要检查 ID 和版本实际是否存在。

## 能从规范快照读到什么

| 字段 | 含义与限制 |
| --- | --- |
| `meta` | 角色侧、来源历史、槽、时间、树和引擎版本、台账修订、警告、红字及数据版本。部分为可空字段 |
| `character / coreStats / config` | 角色、主技能、武器组、核心属性和配置。对比战斗结果先核对配置 |
| `unsimulatedMechanics / notes` | 未模拟机制和备注，解释计算边界 |
| `equipment.slots / equipment.items / jewels` | 槽位、非珠宝物品和珠宝分开。需判断是否实际穿戴。物品含 `affixes`，与运行时的 `affixData.groups` 结构不同 |
| `statSources / modifierLedger` | PoB 来源说明与当前一套 `poe2-modifier-ledger/1.0`。两套完整台账在运行时 payload 中 |
| `skills / passiveTree` | 组和宝石、已分配节点、覆盖、升华、珠宝孔。没有完整未点天赋目录 |
| `meta.dataVersions` | `l10nPatch / rulesVersion / mappingVersion / mappingFingerprint / affixLinksCreatedAt`。数据修订号和完整资源代可另从包清单核对 |

### 差异包能证明什么

单份 `mode = single` 时 `reference` 和 `diff` 为空。双份 `compare` 时 `computeDiff` 采用当前减参照。

- 核心面板按 `coreStats.raw` 的数字键对齐。仅一侧有数字时缺侧按 0 参与差值，原字段仍可能是 `null`。`deltaPct` 以参照绝对值为分母，参照为零时为空。不要把缺测误读为实测 0。
- 装备按槽位比较名称、底材和词缀，保存差异摘要。要看到完整原值应回到 `current / reference`。珠宝这里只统计数量差，逐颗比较去查 `jewels` 和孔位。
- 技能摘要使用 `displayLabel` 集合。等级、品质和辅助宝石变化需要看完整技能对象。天赋差异在同一树版本内使用节点 ID 集合。跨版本时 `sameTree=false`，分别列出两侧节点。配置差异只列 `combatToggles`。
- 台账行差值没有自动展开为 `diff.modifierLedger`。需要词条对比时对两侧台账执行相同投影和可比性检查。

## 工区怎样交接

`POST /api/analysis/snapshot` 直接返回分析包。`POST /api/analysis/workspaces` 再由 [analysis-workspace.mjs](../../analysis-workspace.mjs) 在 `<dataRoot>/analysis-workspaces/<taskId>/` 写文件。使用真实配装时，目录中可能含玩家角色、备注及本机路径，分享前需确认内容。

| 文件 | 责任 |
| --- | --- |
| `manifest.json` | `poe2-analysis-workspace/1.0`，记录来源、路径、协议版本、适配器和任务状态 |
| `snapshot.json` | 此次交接的完整分析包。角色后续刷新不会改写它 |
| `raw/current.*`、`raw/reference.*` | 有历史源文件时才复制，可能为 TXT 或 XML。直读槽位不保证有副本 |
| `TASK.md`、`result.schema.json` | 任务说明、回写地址和结构约束 |
| `result.json` | 校验通过后保存，同一任务再次成功回写会替换结果 |

[协议](../../agents/protocol.mjs) 为 `poe2-agent-protocol/1.0`，分析结果 `poe2-analysis-result/1.0`。[注册与调度](../../agents/registry.mjs) 和[探测工具](../../agents/probe-utils.mjs) 接收工区上下文。PoE2 解析、词库读取、映射和交易编译保留在业务层。

| 适配器 | 已有能力 |
| --- | --- |
| [workspace](../../agents/adapters/workspace.mjs) | 创建交接计划或报告 `ready_for_agent` |
| [codex](../../agents/adapters/codex.mjs)、[dsh](../../agents/adapters/dsh.mjs)、[antigravity](../../agents/adapters/antigravity.mjs) | 探测、构造启动计划、目录交接。实时通道可能返回 `not_implemented_live_transport` |

默认 `dryRun = true`。`prepared` 或 `dispatched` 只说明任务创建和调度走到哪一步，需查看 `dispatch.status`。有结果看 `hasResult`、`completed` 和实际文件。第四阶段自动执行和分析结果界面暂缓。

### 结果与证据

`saveWorkspaceResult` 可补默认版本、任务 ID 和时间，`validateAnalysisResult` 核对版本、任务 ID、摘要、条目及锚点白名单和 `tradeSpecs`。条目需要 `id / category / priority / title / explanation`。例如火抗来源应绑定当时的 `side / slotKey / itemId / modId / affixLinkKey`，必要时加入 `tradeStatId`。只传界面第几行，切换语言和排序后就无法定位。

JSON Schema 与运行时校验器分别维护。校验通过仅说明满足已实现的结构检查，仍需用快照验证来源和数值，并重新编译交易条件。扩字段同时核对两处和[协议解耦回归](../../tests/schema-decoupling.test.mjs)。原始设计见[双层解耦方案](../gemini/agent-decoupling-architecture.md)。
