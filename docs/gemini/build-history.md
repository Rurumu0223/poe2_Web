# 多配装持久化历史库（配装库）改动说明

本文档用于多智能体与多人协作交接，记录 `poe2_Web` 新增多角色与多参照持久化历史库的实现细节、存储路径与接口契约。

## 1. 改动文件清单

| 文件 | 变更类型 | 职责与改动摘要 |
| --- | --- | --- |
| `build-history.mjs` | 新增 | 在本机 PoB2 运行目录 `<runtime>/guide-history/` 维护 `index.json` 与每份配装的离线快照（`.xml` / `.txt`），提供入库去重、查询、激活标记、重命名/改分类、删除能力。 |
| `server.mjs` | 修改 | `/api/status` 附带 `history`；`/api/import` 支持 `label` 与 `fileName`，链接导入自动通过 `pob2 export --format xml` 生成离线快照并入库；新增 `GET /api/history`、`POST /api/history/load`、`POST /api/history/update`、`POST /api/history/delete`。 |
| `scripts/build-releases.mjs` | 修改 | 将 `build-history.mjs` 纳入本体打包列表。 |
| `dist/index.html`、`dist/app.js`、`dist/styles.css` | 修改 | 顶栏新增「配装库 (N)」入口；导入弹窗新增可选「配装备注」输入；顶部「当前配装」下拉框与对比模式「参照装备」下拉框均接入历史库；新增 `#history-dialog` 管理弹窗（支持全部/我的角色/参照筛选、搜索、设为当前、设为参照、行内重命名、点击切换分类标签、二次确认删除）；启动时自动恢复上次查看的历史配装。 |
| `README.md` | 修改 | 更新功能清单与代码入口表，链接本文档。 |

## 2. 存储位置与离线快照机制

- **存储路径**：`<POB2_RUNTIME_DIR>/guide-history/`（跟随 `pob4agents2` 运行目录，重装或替换 `poe2_Web` 目录后历史记录依然保留）：
  - `index.json`：记录 `activeCurrentId`、`activeReferenceId` 与全部配装元数据列表。
  - `<id>.xml` / `<id>.txt`：每条历史记录对应的本地离线快照。
- **离线化与去重**：
  - 分享码 / 文件导入直接保存原文为快照；
  - 链接导入（`poe.ninja` / `WeGame` / `pobb.in` 等）成功后自动调用 `pob2 export --format xml` 落盘本地 XML 快照，后续切换完全离线且不受外部链接过期影响；
  - 按内容 SHA-256 去重：同一份配装重复导入只更新 `lastUsedAt` 与备注，不产生重复条目。

## 3. 服务端 API 契约

- `GET /api/history`：返回 `{ activeCurrentId, activeReferenceId, entries }`（按 `lastUsedAt` 倒序）。
- `POST /api/import`：新增可选字段 `label`（自定义备注）和 `fileName`，返回配装数据并附带 `historyId` 与最新 `history`。
- `POST /api/history/load`：`{ id, role: "current" | "reference" }`，从本地快照载入到 `guide` 或 `guide-reference` 槽位，返回完整配装数据 + `historyId` + 最新 `history`。
- `POST /api/history/update`：`{ id, label?, category?: "current" | "reference" }`，更新备注名或分类标签。
- `POST /api/history/delete`：`{ id }`，删除索引条目并清理对应本地快照文件。

## 4. 前端交互要点

- **自由 N × N 切换**：统一历史库，任意一条记录都可以一键「设为当前」或「设为参照」（例如把自己的两个不同时期存档互相对比，或在多个参照 BD 间快速切换）。
- **快捷入口**：
  - 顶部「当前配装」下拉框分组展示「我的角色 / 参照配装 / PoB2 引擎槽位」；
  - 对比模式下「参照装备」面板标题栏内置参照下拉框，一键切换参照配装；
  - 点击「配装库」打开完整管理弹窗，支持按类型筛选、关键词搜索、行内重命名（同步刷新页眉与下拉框标题）、点击分类徽标切换「角色 / 参照」以及二次确认删除。
