# 角色面板属性来源分类展示改动说明

本文档用于多智能体与多人协作交接，记录 `poe2_Web` 对角色面板属性来源明细（`statSources`）按来源类别拆分展示的实现与数据契约。

## 1. 改动文件清单

| 文件 | 变更类型 | 职责与改动摘要 |
| --- | --- | --- |
| `stat-sources.mjs` | 修改 | 将原先全部混入 `equipment` / `related` 的 PoB2 面板来源拆分为独立类别：`equipment`（穿戴装备）、`jewels`（天赋宝珠）、`accessories`（药剂与护符）、`tree`（天赋树）、`skills`（技能与光环）、`conversion`（机制转化）、`other`（基础与配置）、`formula`（引擎计算）；聚合属性（`TotalEHP`、`CombinedDPS`）同步按类别输出 `relatedGroups`；增强中文名/双武器组装备槽位匹配，修复副手箭袋与暗金戒指槽位缺失，并将 `Socket #N` 与 `Life to EnergyShield` 等原文转为中文。 |
| `dist/app.js` | 修改 | `showTooltip` 支持 `section.tone` 与行首槽位徽标 `entry.badge`；`statButton` 按来源类别分段渲染标题、计数/小计与槽位徽标，同时完整保留点击固定后悬停装备/药剂护符高亮对应装备格的联动。 |
| `dist/styles.css` | 修改 | 为各来源类别标题及 `.source-slot-badge` 槽位徽标增加与装备前后缀风格一致的配色区分及行间分隔线。 |
| `README.md` | 修改 | 补充属性来源分类说明并链接本文档。 |

## 2. 来源类别与配色规范

| 后端字段 / `tone` | 前台分组标题 | 颜色主题 | 说明 |
| --- | --- | --- | --- |
| `equipment` | 穿戴装备 | 青绿 `#9adbc3` | 带槽位徽标（如 `胸甲`、`头盔`、`副手`、`戒指 II`），固定后悬停联动高亮装备格。 |
| `jewels` / `jewel` | 天赋宝珠 | 亮紫 `#d5b4f5` | 自动将 `Socket #N` 转为 `天赋孔 #N` 徽标，不再混入装备列表。 |
| `accessories` / `accessory` | 药剂与护符 | 浅蓝 `#93d6ee` | 带 `药剂 N` / `护符 N` 徽标，固定后悬停联动高亮对应槽位。 |
| `skills` / `skill` | 技能与光环 | 青蓝 `#8fd5ff` | 技能/光环/增益提供的加成（如 `能量球调节`）。 |
| `conversion` | 机制转化 | 柔粉 `#f0b3a0` | 属性或伤害转化（如 `生命 转化为 能量护盾`）。 |
| `tree` | 天赋树 | 琥珀金 `#e2cb91` | 已生效天赋的聚合小计。 |
| `other` | 基础与配置 | 灰蓝 `#b7c8d2` | 全局基础值、基础上限、任务奖励、属性换算、自定义配置。 |
| `formula` | 引擎计算 | 柔和灰 | PoB2 引擎计算推导式。 |

## 3. 后端返回契约（`statSources.stats[key]`）

```json
{
  "equipment": [{ "category": "equipment", "slot": "胸甲", "slotKey": "Body Armour", "itemId": 15, "label": "...", "number": 1171, "kind": "flat", "applied": 7068.2 }],
  "jewels": [{ "category": "jewel", "slot": "天赋孔 #8", "slotKey": "Jewel 4321", "itemId": 3, "nodeId": 4321, "label": "...", "number": 20, "kind": "increased" }],
  "accessories": [],
  "skills": [{ "category": "skill", "label": "能量球调节", "number": 20, "kind": "more" }],
  "conversion": [{ "category": "conversion", "label": "生命 转化为 能量护盾", "number": 0, "kind": "flat" }],
  "tree": [{ "number": 293, "kind": "increased" }],
  "other": [],
  "formula": [],
  "relatedGroups": {
    "equipment": [],
    "jewels": [],
    "accessories": [],
    "skills": [],
    "conversion": []
  }
}
```
