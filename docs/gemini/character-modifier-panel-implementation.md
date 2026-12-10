# 角色词条面板实现说明与交接记录

对应需求与交付规范：[角色词条面板开发交付文档](../gpt/character-modifier-panel.md)

## 1. 模块与数据契约

- **后端词条汇总引擎**：[modifier-ledger.mjs](../../modifier-ledger.mjs)
  - 输出结构版本号：`poe2-modifier-ledger/1.0`
  - 独立修订指纹：`computeLedgerRevision(ledger)`（覆盖武器组、装备词缀、珠宝词缀、已分配天赋节点与 PoB2 `engineRevision`），同时写入快照 `meta.ledgerRevision`。
  - 同时生成双武器组台账 `modifierLedgers: { 1, 2 }` 与当前武器组 `modifierLedger`，切换武器组 I / II 零延迟同步。
- **服务端与 PoB2 引擎补充**：[server.mjs](../../server.mjs)、[stat-sources.mjs](../../stat-sources.mjs)
  - 实测本机 `pob4agents2` 引擎 `get_sidebar` + `sidebar_breakdown` 仅提供原有 15 项侧栏面板属性及部分伤害子项，且天赋树仅返回 `Tree` 整组小计，不返回扩展词条（如法术伤害提高、物品稀有度）和逐天赋节点明细。
  - 因此 `modifier-ledger.mjs` 以本地已解析的装备、珠宝、天赋数据完成全量汇总（`valueBasis: "build_aggregate"`），并在 `statSources` 可用且武器组一致时对 15 项面板行附加 PoB2 面板参考读数（`panelRefValue`）、单件核验值（`pobValue` / `valueBasis: "pob_verified"`，不与本地值叠加）及独立的 `pobTreeSubtotal` / `pobExtras`。
  - 严格隔离局部词缀（`local_weapon` / `local_armour`）、条件词缀（`conditional: true`）、乘法词缀（`kind: "multiplicative"`，逐条展示不简单累加）和仅文本机制（`kind: "mechanic"`）。
- **快照与四域市集回填**：[analysis-snapshot.mjs](../../analysis-snapshot.mjs)
  - `poe2-build-snapshot/1.0` 新增可选字段 `modifierLedger` 与 `meta.ledgerRevision`；旧快照缺省该字段时为 `null`，保持完全向后兼容。
  - `hydrateSnapshotTradeIds` 在回填时先清旧 ID，再按破裂/亵渎/符文/附魔域安全规则回填装备与珠宝来源的 `tradeStatIds` / `tradeParts`，并对改名永恒珠宝覆盖节点拒收原节点 `tradeOptionIds`。
  - `agents/` 保持与 PoE2 业务模块零耦合。

## 2. 页面入口与交互

- **面板切换**：角色面板标题栏 `#stats-mode-attributes`（角色属性） / `#stats-mode-modifiers`（词条总览），位于 [index.html](../../dist/index.html) 与 [modifier-panel.js](../../dist/modifier-panel.js)。
- **三来源独立图标开关**（`#modifier-source-toggles`）：
  - `equipment`（上衣叠斜剑）：穿戴装备、符文与附魔
  - `tree`（双细长四角星 + 小星）：已分配天赋节点（含珠宝改写后的节点收益，绝不显示装备 T 级）
  - `jewel`（发光钻石轮廓）：已镶嵌天赋宝珠自身词条
  - 默认全亮，任意组合实时重算合计、来源计数与对比差值；全熄灭时提示「请选择至少一种来源」而不生成零值列表。
- **悬停与固定明细**：[app.js](../../dist/app.js)
  - 按装备、天赋、珠宝展示完整小计，每组默认展示前 5 条，超出提供可聚焦的「展开其余 N 条 / 收起」按钮且小计不变。
  - 装备来源展示实测 T 级（`T1` / `T2` / `超T1` / `傳奇`）与 `🛒` 市集快捷入口（使用该件装备的真实词缀与数值，而非角色合计）；天赋与珠宝支持悬停高亮与点击定位天赋盘节点。

## 3. 回归验证

- 单元测试：[tests/modifier-ledger.test.mjs](../../tests/modifier-ledger.test.mjs)（自包含夹具覆盖 15 项面板超集、`300%+200%+50%=550%` 汇总与三开关全组合、局部/条件/乘法/文本/武器组隔离、PoB2 零重复计数、快照修订指纹与四域安全回填）。
- 全量回归：`node --test tests/*.test.mjs` **35 / 35** 通过；浏览器端到端实测真实配装单角色、对比模式、三开关、Top-5 展开、T 级区分与市集跳转均通过。
