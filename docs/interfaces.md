# 本机 HTTP 接口索引

[开发首页](README.md) · [路由实现](../server.mjs) · [验证方式](maintenance.md)

按业务分区列出当前 82 条接口路由及主要输入输出。必填和默认值以对应处理函数为准。静态白名单、页面以及天赋图集路径另见 `staticFiles`。

- 请求发往启动时确认的本地 origin，默认 `http://127.0.0.1:4387`。使用同源页面发起请求，GET 参数放查询串，POST 用 JSON。部分写操作明确要求 Origin 与服务一致。
- `readRequest` 接受最多 2,000,000 字节。常见状态为 400 参数错误、403 请求来源或格式限制、404 记录或缓存不存在、409 更新冲突、413 超限、422 无法处理。部分异常以 500 返回概要。HTTP 成功后还要检查业务状态。
- 除图标外主要使用 JSON。更新接口的 202 表示任务已接收。`:id` 替换为服务返回的 `ana_…` 任务标识。

## 角色与阅读

| 方法与路径 | 主要输入 | 输出或副作用 |
| --- | --- | --- |
| `GET /api/status` | 无 | 服务及引擎状态、槽和可用历史信息。即使未装 PoB 也返回本体版本、`desktop` 及 `nativeCapture` |
| `GET /api/build` | `slot` | 重读引擎并构建运行时配装和两套词条台账 |
| `POST /api/import` | `source, role, label, fileName` | 导入当前或参照槽，记录历史并返回配装 |
| `GET /api/history` | 无 | 配装记录、当前与参照选择 |
| `POST /api/history/load` | `id, role` | 从历史恢复到查看槽 |
| `POST /api/history/source` | `role, sourceUrl` | 给当前活跃配装绑定忍者网角色页 |
| `POST /api/history/update` | `id, label, category, campaignReward` | 更新记录信息。兼容剧情核对字段，面板自动判断另见角色文档 |
| `POST /api/history/delete` | `id` | 删除指定历史记录及关联副本 |
| `POST /api/data/refresh` | `force, after, roles, allowNinjaRefresh` | 刷新在线配装和清单。检查 `ran, items, errors, skippedCount` |
| `GET /api/icon` | `name` | WebP 图标或 204 |
| `GET /api/encyclopedia` | `query, type, subKind, classId, ascendancy, version, offset, limit` | `passive / skill / support / weights / currency / affinity / unique`。暗金效果用 `subKind` 指定暗金页面名，亲和保留原有类型。效果返回 `owner, group, note, tradeId` 和 `description` 或 `tags, rewards`，未核实的 `tradeId` 为空 |
| `GET /api/encyclopedia/entry` | `id, version, slug, ilvl, primary, pool` | 宝石的 `cardsByLang` 与 `engineCard`，亲和的 `tags, rewards`，部位和通货的 `craftScope`。权重页用 `pool` 指定来源，通货页用 `primary` 指定搭配档位。未提供的随机权重和占比为 `null` |

`role` 取 `current / reference`。查看槽通常分别为 `guide / guide-reference`。编年史用 `query`，市集关键词参数为 `q`。

## 环境、版本和服务

| 方法与路径 | 主要输入 | 输出或副作用 |
| --- | --- | --- |
| `GET /api/setup` | 可选 `refresh=1` 重新查找 | 环境概览和包状态。`pob.standalone` 列出独立版 PoB2 的目录与版本，`pob.detectedTools` 列出待选工具目录与配套文件检查结果。实际就绪状态以 `installed`、`engine` 为准 |
| `GET /api/credits` | 可选 `refresh=1` | 从 Git 仓库读取致谢名单并缓存，远端失败时回退至本地缓存或内置 `credits.json` |
| `GET /api/credits/avatar` | `qq` 或清单内 `url` | 同源代理并本地缓存致谢名单头像（维持 `img-src 'self'` 策略，非清单地址拒绝） |
| `POST /api/setup/pick-folder` | `initialDir, install` | 打开 Windows 目录选择器 |
| `POST /api/setup/pob-dir` | `dir` | 应用已有安装路径，空值恢复自动查找，清理相关缓存 |
| `GET /api/pob/versions` | `remote=1` 可选 | 分别检测工具和引擎 |
| `GET /api/pob/update` | 无 | 工具安装或更新任务 `job` |
| `POST /api/pob/update` | 首装 `installParent` | 选择现有目录后安装，已有工具时更新，202 |
| `GET /api/l10n/status` | 无 | 当前汉化词库信息 |
| `POST /api/l10n/update` | `mode, slug` | 兼容入口，`slug` 模式单类刷新，否则等待整包任务结束 |
| `GET /api/updates/check` | 无 | 本体、数据包、资源包及依赖状态，桌面版另有 `packages.desktop` |
| `GET /api/updates/progress` | 可选 `target` | 单个 `job` 或全部 `jobs`。查询 `desktop` 时另返 `desktop`、`nativeCapture` 及 `appVersion` 供重启复验 |
| `POST /api/updates/start` | `target` 取 `app / desktop / l10n / assets` | 发起任务，202。桌面安装需同源 JSON 和已核实的 Windows 安装版，只升级到当前本体版本。词库 `mode` 可取 `release / local / upstream` |
| `POST /api/shutdown` | 宿主专用 | 请求本地服务退出 |

## 游戏装备历史

| 方法与路径 | 主要输入 | 输出或副作用 |
| --- | --- | --- |
| `GET /api/game-items/status` | 无 | 桌面剪贴板捕获状态，支持快捷键的宿主另返回 hotkey |
| `POST /api/game-items/hotkey` | `hotkey` | 仅新版桌面端，保存游戏内快捷键，off 表示关闭 |
| `GET /api/game-items/history` | 无 | 返回本机保存的装备记录 |
| `POST /api/game-items/simulate` | `recordId, slot, revision, position, skill`，可选 `mode, ackGateKey` | 只读试算本地记录。珠宝必须传 `mode`，`add-jewel` 仅允许已解锁的空天赋孔，`replace-jewel` 仅允许指定已有珠宝的孔。普通装备省略该字段。配装过期、未确认核心机制或无法验证回滚时拒绝 |
| `POST /api/equipment/simulate-card` | `slot, revision, position, skill`，`recordId` 或 `itemText` 与 `category`，可选 `baseName, rarity, mode, ackGateKey` | 装备卡编辑与试穿工作台入口。珠宝模式同上。两个试算接口均校验用户确认的 `ackGateKey` 与缓存和最新诊断一致，试算后返回 `redTextAcknowledged` 与 `unmodeledMechanisms`，以及相同技能的 `beforeStats, afterStats, rows[{key,before,after,delta}]`。包括伤害、有效生命池、五类一击上限、人物面板属性和回复等，字段见[共用属性表](../dist/equipment-context.js) |
| `GET /api/game-items/history/:id` | 记录编号，可选请求头 `X-Item-Overlay: 1` | 返回一条装备记录，不存在返回 404。仅悬浮卡请求会附带当前扩展连接状态 `overlayListings`，不写入历史 |
| `POST /api/game-items/import` | `text` | 解析浏览器剪贴板装备并保存记录 |
| `POST /api/game-items/capture` | `text`，桌面宿主令牌 | 桌面后台捕获装备并保存记录 |
| `DELETE /api/game-items/history` | 无 | 清空本机游戏装备历史 |
| `DELETE /api/game-items/history/:id` | 记录编号 | 删除一条装备历史 |

游戏装备页和剪贴板捕获的边界见[游戏装备导入](modules/game-items.md)。

## 市集

| 方法与路径 | 主要输入 | 输出或副作用 |
| --- | --- | --- |
| `GET /api/trade/meta` | `refreshLeagues=1` 可选 | 赛季、区服与市集元信息，`uniqueEffects` 列出已确认的专属效果组、上限与说明 |
| `GET /api/trade/data/status` | `remote=1` 可选 | 数据状态与 PoB 版本 |
| `GET /api/trade/rules` | 无 | 当前规则快照 |
| `POST /api/trade/reload` | 无 | 清词缀和交易映射缓存，再读元信息 |
| `GET /api/trade/bases` | `category, subType, q` | 底材与需求候选 |
| `GET /api/trade/stats/search` | `q, domain, offset, limit` 及下述筛选 | `options, categories, total, availableTotal, nextOffset` 等。指定暗金后可通过 `statCategory=unique:<组号>` 查询专属效果，`tierLadder.uniqueEffect` 返回说明或件数奖励 |
| `GET /api/trade/gems/search` | `q, category, limit` | 宝石候选 |
| `GET /api/trade/uniques/search` | `q, category, limit` | 暗金候选 |
| `GET /api/trade/uniques/detail` | `name` | 暗金模板，缺失时 404 |
| `POST /api/trade/evaluate` | 直接传筛选 `spec` | 对当前目标逐项检查适用性和阶级 |
| `POST /api/trade/draft` | `item, slotKey, side, realm, league, relaxPct` | 从装备或珠宝生成草稿 |
| `POST /api/trade/draft-gem` | `gem, side, realm, league` | 可交易宝石草稿 |
| `POST /api/trade/draft-passive` | `node.{id,treeVersion,name}, mode, side, realm, league` | 分版校验，按涂油、显性分配、破裂分配、半径或核心天赋生成草稿，身份不符返回 422 |
| `POST /api/trade/link` | 直接传筛选 `spec` | 编译结果、所用条件、警告、链接及载荷 |
| `GET /api/trade/overlay-stream` | 浏览器市集的 `realm` 和 `league` | 仅桌面捕获可用，向一个本机查看器推送待查询的编号和已验证市集链接，普通服务返回 204 |
| `POST /api/trade/overlay-quote` | 悬浮卡的 `recordId` | 从本机游戏捕获记录编译一次搜索，返回状态、赛季和最多 10 件挂牌，最多等待 95 秒 |
| `POST /api/trade/overlay-prices` | 本次 `id`、状态和可见挂牌 `rows` | 仅匹配当前等待中的查询，只转交装备名、底材、物等、价格和单位，过期响应丢弃 |
| `POST /api/trade/market` | `realm, league, isUnique, uniqueName, baseName` | 国际服暗金同款行情。成功返回 `status=ok, source, scope, name, baseName, price, currency, divineRate, fetchedAt`。无可用报价时返回状态，省略价格 |
| `POST /api/trade/listing-labels` | `stats, bases, skills` 三组词条 ID、底材名、技能名 | 只查本机三语字典。原始挂牌 JSON、账号和交易令牌不进入请求 |
| `POST /api/trade/batch` | `items` 及共享筛选 | 批量编译，逐件读取状态 |

词条候选的部位上下文为 `category, baseName, limitBaseType, slug, lockPoolSlug, isUnique, uniqueName`。筛选使用 `statCategory`、`affixType=prefix/suffix` 或省略、`availableOnly=1`、`includeAffixes=1`。复合候选见 `options`，只读 `items` 会漏掉它们。直接查询的品阶见 `spec.rarity`。

`POST /api/trade/link` 和清单 `spec` 可选 `equipmentFilters`。按[装备属性表](../dist/trade-equipment.js)校验类别，直接编译至官方 `query.filters.equipment_filters.filters`。武器支持 `damage, dps, pdps, edps, aps, crit, reload_time`（装填时间仅弩），防御与精魂使用 `ar, ev, es, ward, block, spirit`，插槽使用 `rune_sockets, total_augment_sockets`。例如 `{ es: { min: 400 }, total_augment_sockets: { min: 2 } }`。上下限可以单独填写，插槽数限非负整数。

## 预购

| 方法与路径 | 主要输入 | 输出或副作用 |
| --- | --- | --- |
| `GET /api/trade/wishlist` | `lang` | 当前清单 |
| `POST /api/trade/wishlist` | `spec, id, label, note, purchased, sourceTag, lang` | 新增或覆盖条目 |
| `POST /api/trade/wishlist/batch` | `items, mode, lang, sourceTag` | 默认追加，`replace` 替换，检查失败与去重 |
| `POST /api/trade/wishlist/update` | `id, purchased, label, note` | 修改状态或备注 |
| `POST /api/trade/wishlist/delete` | `id` 或 `clearPurchased / clearAll` | 删除单项、已购或全部 |
| `POST /api/trade/wishlist/refresh` | `lang, realm, league` | 重新编译清单链接 |

## 通货制作

使用同源 JSON 请求。起始底子试选用 `template`，新建用 `start`，恢复用 `resume`。定向规划操作须带当前 `planId, snapshotId, revision, generation`。随机模拟用 `simulate-start` 以当前规划快照启动，后续请求使用独立 `simulationId`。规划或模拟新建、恢复、确认、撤销或重做成功后按各自标识刷新状态。[制作后台](modules/crafting.md)给出完整调用例子和筛选约定。

| 方法与路径 | 主要输入 | 输出或副作用 |
| --- | --- | --- |
| `GET /api/crafting/prices` | 无 | 返回本机缓存的 GGG 货币成交快照、报价、成交小时、最近检查状态和未报价材料 |
| `POST /api/crafting/prices/refresh` | 可选 `league` | 强制重新读取最近已结束的完整小时，只计算所选赛季与神圣石的直接成交量比值。失败时保留旧快照并标为过期 |

| 方法与路径 | 主要输入 | 输出或副作用 |
| --- | --- | --- |
| `POST /api/crafting/template` | `item`，可选 `template, filter` | 按已有词缀校验底子，返回规范化装备、容量、分类、可选位置计数和分页候选，不创建规划。词池缺失或特殊规则未核实返回 `pending` |
| `POST /api/crafting/start` | `item`，可选 `template` | 重新核验起始词缀，建立独立规划，返回第 0 步装备、容量、规则版本和 `omens` |
| `POST /api/crafting/resume` | `planId` | 返回当前快照及可撤销、重做状态。无记录返回 404，版本不符或重放失败返回 409 |
| `POST /api/crafting/targets` | `operation` 取 `add / remove / lock / reroll`，可选 `filter` | 按底材列目标词条或当前可供检查的物品实例，分页查询，不改变装备 |
| `POST /api/crafting/actions` | 可选 `intent, availableOnly, selection, materialQuery` | 按新增、移除、锁定、重掷、装备状态筛选，返回 `scopeTags`、`equipmentScope` 和动态状态。`omens`、`omenIds` 是静态兼容目录 |
| `POST /api/crafting/auxiliaries` | `actionId`，可选 `selection, intent, availableOnly` | 按主动作兼容标签逐一检查辅助材料，返回 `auxiliaries`、已选状态、可影响实例及不可用原因 |
| `POST /api/crafting/outcomes` | `actionId, selection, filter` | 可用优先的分页结果、`categories, counts`、可删实例和适用时的 `capacityAfter` |
| `POST /api/crafting/goal` | `goal, selection` | 可指定 `goal.targetId`，按单条新增词缀及分量反查材料、合法删除分支、目标区间及前置稀有度。`goal.materialQuery` 可限定材料名 |
| `POST /api/crafting/preview` | `actionId, selection` | 待补选择见 `requiredSelection`。按事件返回 `probability, impact`，完整且合法时返回 `previewId, next, pathChance`，不写入 |
| `POST /api/crafting/apply` | `actionId, selection, previewId` | 复验通过才加入规划。过期返回 409，结果不完整或不允许返回 422 |
| `POST /api/crafting/undo` | 当前规划标识 | 恢复上一步装备，旧预览失效 |
| `POST /api/crafting/redo` | 当前规划标识 | 恢复下一步。改录后清除旧分支 |
| `POST /api/crafting/history` | 当前规划标识，`offset, limit` | 返回起始帧、历史、游标、实际规划用量和可重做状态 |
| `POST /api/crafting/compare` | 当前规划标识，`fromSnapshotId, toSnapshotId` | 两帧装备、词条与状态差异、期间操作及材料合计 |
| `POST /api/crafting/reveal-offer` | 当前规划标识，`actionId`，可选 `selection, seed` | 服务端按当前快照生成三条互不重复的揭示选项，返回候选 ID、阶级、数值和是否允许使用深渊回响。词池证据不全时返回 422 |
| `POST /api/crafting/reveal-reroll` | 当前规划标识，`offerId` | 深渊回响重抽整组三条一次，返回新候选和上一组候选。候选已过期或已经重抽时拒绝 |
| `POST /api/crafting/reveal-select` | 当前规划标识，`offerId, outcomeId` | 只接受本次服务端生成的候选，复验后写入揭示步骤并返回新规划快照 |
| `POST /api/crafting/simulate-start` | 当前规划标识，`actionId, target`，可选 `selection, seed, resetOnMiss` | 从当前装备启动独立随机模拟，`target` 支持 `{ anyOutcome: true }` 直接单抽；返回 `simulationId`、装备、目标和阶段状态。目标不会被强制生成 |
| `POST /api/crafting/simulate-run` | `simulationId`，可选 `limit` | 执行 1–500 次抽样，最多累计 10,000 次。逐次记录前后装备、结果模型、消耗和命中状态 |
| `POST /api/crafting/simulate-resume` | `simulationId` | 从本机记录重放并校验随机状态和历史，规则或词库版本不符返回 409 |
| `POST /api/crafting/simulate-next` | `simulationId, actionId, target`，可选 `selection, resetOnMiss` | 在阶段结束后，从当前结果建立下一阶段，最多 100 个阶段 |
| `POST /api/crafting/simulate-targets` | `simulationId, actionId, operation, filter`，可选 `selection` | 按当前主通货和辅助预兆筛出真实可用候选，再做文本筛选和分页 |
| `POST /api/crafting/simulate-commit` | 当前规划标识，`simulationId` | 将已产生结果的模拟作为**单条步骤**写入规划（累计材料消耗与完整前后装备快照），支持撤销/重做与重启校验重放 |

揭示模拟目标可用 `revealPriorities` 设置最多三档。每档由 `rank` 和候选词缀 `criteria` 组成，同档允许多条；服务端按档位、数值条件与数值占比择一。候选抽样仍使用完整合法池。

## 提升规划

| 方法与路径 | 主要输入 | 输出或副作用 |
| --- | --- | --- |
| `GET /api/upgrade/metrics` | `q, limit` | 可用指标索引 |
| `POST /api/upgrade/inspect` | `problemInput, includePositionPotentials` | `problem, positionPotentials, metrics`，检视阶段不发起完整搜索 |
| `POST /api/upgrade/solve` | `requestId, problemInput, catalogOptions, searchLimits, realm, league, lang` | `cacheKey, problem, catalogMeta, solution, tradeBatchesByPlan, cancelled, timedOut` |
| `POST /api/upgrade/cancel` | `requestId` | 请求取消，检查 `cancelled` |
| `POST /api/upgrade/revalidate` | `cacheKey, planId, thresholdOverridesByPos, requiredAffixIndexesByPos` | 重新校验并返回 `validated, difficulty, tradeBatch` |
| `POST /api/upgrade/trade-draft` | `cacheKey, planId, positionId, allowBroad, thresholdOverrides` | 单件购买草稿和精确程度 |

`problemInput.sourceMode` 可为 `build` 或 `manual`。角色模式一般由服务读取已载入槽位，附带 `weaponSet, sourceMask, goals, guards, guardOnlyKeys, affixLocks` 等。`resolveProblemInputWithServerBuilds` 会优先使用传入数据或槽缓存，不能假定仅传入历史 ID 就能覆盖已缓存的角色。求解也支持 `customCatalog` 和 `catalogTruncated`。复验可显式提供 `problem, catalog, replacements`，单件草稿可提供 `problem, catalog, plan`。

## 分析及任务

| 方法与路径 | 主要输入 | 输出或副作用 |
| --- | --- | --- |
| `GET /api/agent/adapters` | 无 | 适配器和能力探测 |
| `POST /api/analysis/snapshot` | 配装选择、`goal, lang` | 返回规范分析包，不创建任务目录 |
| `GET /api/analysis/workspaces` | 无 | `workspaces` 列表 |
| `POST /api/analysis/workspaces` | 快照参数外加 `adapter, dryRun, transport, model` | 创建工区，返回 `manifest, dispatch`，默认仅规划 |
| `GET /api/analysis/workspaces/:id` | 可选 `include=snapshot` | 工区、可用结果及按需快照 |
| `POST /api/analysis/workspaces/:id/result` | 分析结果对象 | 校验保存，失败时检查 `details` |

配装选择支持 `currentHistoryId / currentSlot`、`referenceHistoryId / referenceSlot` 以及 `includeActiveReference`。具体优先级和返回字段见[分析模块](modules/analysis.md)。
