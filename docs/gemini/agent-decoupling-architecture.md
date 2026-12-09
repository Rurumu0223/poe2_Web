# 双层解耦架构与智能体适配预留方案

> 文档维护方：Gemini（Antigravity）  
> 适用仓库：`poe2_Web`（核心业务与协议层）  
> 关联文档：[Tauri 2 桌面托盘壳构建方案与宿主契约规范](tauri-shell-contract.md)

---

## 1. 设计目标与边界声明

本方案确立 `poe2_Web` 面向多智能体协作（**Codex / DeepSeek Harness (DSH) / Antigravity**）与上游工具（如 `pob4agents2`）演进的**双层解耦架构**。

### 两层解耦定义

1. **宿主壳与业务解耦（已完成契约与后端落地）**
   - Tauri 2 桌面托盘壳位于隔离目录 `poe2_Web/desktop/`，只负责进程托管、托盘菜单、PoB2 检测与三包更新引导，不写业务逻辑，不绑定任何智能体。
2. **业务数据层与智能体执行层解耦（本次预留与落地）**
   - **业务数据层（`analysis-snapshot.mjs`、`analysis-workspace.mjs`）**：只负责将 `poe2_Web` 已解析好的角色面板、装备词缀（含前后缀/T 级/区间/编年史链接）、宝珠、分类属性来源、技能石与天赋树导出为**稳定、无 UI 依赖、无智能体依赖的规范 JSON（`poe2-analysis-bundle/1.0`）**，并在独立分析工区落盘。
   - **智能体协议与适配层（`agents/`）**：完全不依赖任何 PoE2 业务模块，只消费通用的「工区目录 + 任务说明 + 结果 Schema + 回写接口」，通过可插拔适配器对接 **Codex**、**DeepSeek Harness (DSH)**、**Antigravity** 及通用 `workspace` 兜底模式。

### 明确暂缓项（重要）

> [!IMPORTANT]
> **前端「分析发现卡片（Finding Cards）」及结果展示 UI 当前明确暂缓开发。**  
> 原因：前端交互形态需待正式对接上游 `pob4agents2` / MCP 能力清单后统一设计，避免过早将前端 UI 写死为单一卡片形式。  
> 当前阶段仅沉淀后端标准数据结构、独立工区、结果校验 Schema（`poe2-analysis-result/1.0`）与独立适配层接口，前端页面保持零侵入。

---

## 2. 闭环架构总览

```text
┌────────────────────────────────────────────────────────────────────────────┐
│                           poe2_Web 业务数据层                              │
│  analysis-snapshot.mjs ──▶ 规范快照 JSON (poe2-analysis-bundle/1.0)        │
│  analysis-workspace.mjs ──▶ 独立分析工区 (<DATA_DIR>/analysis-workspaces/)  │
│    • manifest.json      (任务元数据、适配器会话状态)                        │
│    • snapshot.json      (单配装或双配装对比的结构化完整数据 + Diff)          │
│    • raw/*.xml          (原始 PoB2 快照副本，供独立槽试算)                  │
│    • result.schema.json (标准回写 JSON Schema: poe2-analysis-result/1.0)    │
│    • TASK.md            (人机可读任务书)                                    │
│    • result.json        (智能体/MCP 回写并校验后的结构化结果)               │
└───────────────────────────────┬───────────────────────────────▲────────────┘
                                │ 通用 TaskContext              │ 结果回写校验
                                │ (不含任何 PoE2 逻辑)          │ POST /api/analysis/workspaces/:id/result
                                ▼                               │ (及未来本地 MCP 工具)
┌────────────────────────────────────────────────────────────────────────────┐
│                     poe2_Web/agents/ 独立智能体协议层                       │
│  protocol.mjs  ── 定义 AgentAdapter 接口、标准任务上下文与结果校验器        │
│  registry.mjs  ── 适配器注册、能力探测与统一调度                            │
│  adapters/                                                                 │
│    ├── codex.mjs        (优先：App Server / CLI / Workspace Handoff)       │
│    ├── dsh.mjs          (优先：DeepSeek Harness HTTP API / CLI / Handoff)  │
│    ├── antigravity.mjs  (优先：Antigravity Local API / CLI / Handoff)      │
│    └── workspace.mjs    (通用兜底：任意支持目录/MCP 的外部智能体)           │
└────────────────────────────────────────────────────────────────────────────┘
```

---

## 3. 业务数据层规范（`poe2-analysis-bundle/1.0`）

### 3.1 隔离原则（不污染网页当前视图）
- 通过历史库 ID 生成快照时，后端使用独立 PoB2 分析槽位（`guide-analysis-current` / `guide-analysis-ref`），**绝不覆盖**网页正在查看的 `guide` 与 `guide-reference` 槽位。
- 工区目录统一落在 `join(POE2_WEB_DATA_DIR || root, 'analysis-workspaces', taskId)`，严格遵循 [Tauri 宿主机契约](tauri-shell-contract.md) 的只读安装目录与用户数据目录分离原则。

### 3.2 稳定实体锚点（Stable Anchors）
为确保未来无论采用何种前端呈现模式都能无损联动，快照与结果 Schema 统一使用以下规范锚点：

| 实体类型 | 锚点键 | 来源 |
| :--- | :--- | :--- |
| 配装记录 | `historyId` / `snapshotId` | `build-history.mjs` / 快照生成 |
| 装备槽位与物品 | `slotKey`（如 `Helmet`、`Body Armour`）+ `itemId` | `equipment.slots` / `items` |
| 装备词缀 | `modId` + `affixType`（`prefix`/`suffix`/`implicit`）+ `tier` | `mod-affixes.mjs` |
| 面板属性 | `statKey`（如 `EnergyShield`、`Life`、`FireResist`、`CombinedDPS`） | `summary.coreStats` / `stat-sources.mjs` |
| 技能与宝石 | `skillGroupIndex` + `gemId` | `skill-sources.mjs` |
| 天赋节点与宝珠孔 | `nodeId`（数值 ID） | `tree.mjs` / `jewels` |

### 3.3 `snapshot.json` 顶层结构
```json
{
  "schemaVersion": "poe2-analysis-bundle/1.0",
  "generatedAt": "ISO-8601",
  "mode": "single | compare",
  "goal": "用户或调用方指定的分析目标",
  "current": {
    "schemaVersion": "poe2-build-snapshot/1.0",
    "meta": {},
    "character": {},
    "coreStats": {},
    "config": { "combatToggles": {}, "questRewards": {}, "customMods": [], "dirtyConfig": {} },
    "unsimulatedMechanics": { "gate": {}, "coreSuspects": [], "impactful": [], "guardrailNotice": "" },
    "notes": null,
    "equipment": { "slots": [], "items": [] },
    "jewels": [],
    "statSources": {},
    "skills": { "activeGroupIndex": 1, "groups": [] },
    "passiveTree": { "version": "", "points": {}, "weaponSetState": {}, "allocatedCount": 0, "overrideCount": 0, "keystones": [], "notables": [], "jewelSockets": [], "ascendancyNodes": [], "allocatedNodes": [] }
  },
  "reference": null,
  "diff": null
}
```

> **上下文友好裁剪原则**：`passiveTree.allocatedNodes` 仅导出已分配节点（含 `id`、`name`、`names`、`notable`、`ascendancy`、`stats`、`statsByLang`），不导出 2,000+ 未点亮节点的画布坐标与连线，保证单份快照体积小、可直接供 LLM 与后续 MCP 高效读取。

---

## 4. 独立智能体适配层规范（`poe2-agent-protocol/1.0`）

`agents/` 目录下的所有文件**禁止导入** `server.mjs`、`mod-affixes.mjs`、`stat-sources.mjs`、`skill-sources.mjs`、`tree.mjs`、`analysis-snapshot.mjs` 等业务文件，确保适配器开发与 PoE2 业务迭代完全解耦。

### 4.1 统一 `AgentAdapter` 接口
每个适配器导出标准对象：

```js
{
  id: 'codex' | 'dsh' | 'antigravity' | 'workspace',
  displayName: string,
  priority: number,
  transports: string[],          // 按优先级声明支持的触发通道
  async probe(env),              // 探测本机可用性、检测到的命令/端点与推荐通道
  buildLaunchPlan(taskCtx, opt), // 纯函数：生成完整启动计划（命令/RPC/API 载荷/工区指引）
  async dispatch(taskCtx, opt),  // 执行触发（支持 dryRun: true 仅返回启动计划）
  buildResumeHint(sessionRef),   // 返回后续继续追问该会话的跳转/指令提示
}
```

### 4.2 三大优先适配器的预留口子

| 适配器 | 文件 | 探测来源（环境变量优先） | 触发通道（自动降级） |
| :--- | :--- | :--- | :--- |
| **Codex** | `agents/adapters/codex.mjs` | `POE2_CODEX_APP_SERVER_URL`、`POE2_CODEX_BIN`、`PATH` 中 `codex`、Windows `OpenAI.CodexPrimaryRuntime*` | `app-server` → `cli` → `workspace-handoff` |
| **DeepSeek Harness (DSH)** | `agents/adapters/dsh.mjs` | `POE2_DSH_API_URL`、`POE2_DSH_BIN`、`PATH` 中 `dsh` / `deepseek-harness` | `http-api` → `cli` → `workspace-handoff` |
| **Antigravity** | `agents/adapters/antigravity.mjs` | `POE2_AGY_API_URL`、`POE2_AGY_BIN`、`PATH` 中 `agy` / `antigravity` | `local-api` → `cli` → `workspace-handoff` |
| **Universal Workspace** | `agents/adapters/workspace.mjs` | 始终可用 | `workspace-handoff`（通用工区 + MCP 回写） |

---

## 5. 预留 HTTP 协议接口（供测试、托盘壳与未来 MCP 复用）

| 方法与路径 | 说明 |
| :--- | :--- |
| `GET /api/agent/adapters` | 探测并返回所有已注册适配器及其可用状态、支持通道与配置项 |
| `POST /api/analysis/snapshot` | 生成并返回规范配装快照/对比 JSON（`poe2-analysis-bundle/1.0`），不落盘 |
| `GET /api/analysis/workspaces` | 列出已创建的分析工区摘要列表 |
| `POST /api/analysis/workspaces` | 创建独立分析工区，生成 `manifest.json` / `snapshot.json` / `result.schema.json` / `TASK.md`，可选指定 `adapter` 与 `dryRun` |
| `GET /api/analysis/workspaces/:id` | 读取工区 `manifest`、可选 `snapshot`（`?include=snapshot`）及已回写的 `result` |
| `POST /api/analysis/workspaces/:id/result` | 校验并写入符合 `poe2-analysis-result/1.0` 的智能体分析结果 |

---

## 6. 后续接入路径（已预留，暂未开启）

1. **MCP Server 暴露**：直接复用 `build-history.mjs`、`analysis-snapshot.mjs`、`analysis-workspace.mjs` 与独立 PoB2 试算槽，对外提供 `list_builds` / `get_analysis_snapshot` / `run_pob2_whatif` / `submit_analysis_result` 工具。
2. **适配器实跑联调**：待 Codex App Server / DeepSeek Harness / Antigravity 本地接口参数最终敲定后，仅需在对应 `agents/adapters/*.mjs` 内部补齐请求协议，零改动业务层。
3. **前端消费层设计**：根据上游能力清单与回写的 `result.json` 锚点，再设计最合适的前端展示交互（不限于发现卡片）。
