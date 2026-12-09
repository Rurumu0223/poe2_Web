# 装备与宝珠编年史词缀挂载改动说明

本文档用于多智能体与多人协作交接，说明本次在 `poe2_Web` 中接入本地流放编年史（`poe2db.tw`）词缀库、拆分前后缀显示 T 级与数值区间、以及增加编年史快捷入口的具体实现与数据契约。

## 1. 改动范围与文件清单

| 文件 | 变更类型 | 职责与改动摘要 |
| --- | --- | --- |
| `mod-affixes.mjs` | 新增 | 加载并缓存 `pob4agents2` 内置的编年史词缀表，解析 PoB2 装备/宝珠原文，输出结构化 `affixData`（分组、T 级、来源标签、区间、Roll 位置、编年史链接）。 |
| `server.mjs` | 修改 | 在 `/api/build` 中用 `enrichItemAffixes(installRoot, item)` 替代旧的 `getSocketText(item)`，保留原有 `properties` / `mods` 字段兼容，同时附加 `affixData`。 |
| `dist/app.js` | 修改 | 新增开放式书本 SVG 图标与 `makeDbLink`；扩展 `showTooltip` 支持 `affixData` 分组渲染（基底/符文 → 前缀 → 后缀 → 其他/独特）、T 级徽标、特殊来源标签、数值区间、满 Roll 提示、标题与词条后书本入口；所有固定提示框统一支持点击与滚动；补充 `Runic Ward`、`Rune`、`Radius`、`Charm Slots` 等中文属性名。 |
| `dist/jewel-compare.js` | 修改 | 宝珠详情提示接入 `affixData`、前后缀计数与编年史书本入口；宝珠卡片底部「定位天赋孔」旁增加直达编年史的书本链接。 |
| `dist/passive-tree.js` | 修改 | 天赋盘画布悬停已镶嵌宝珠孔位时，同步显示 `前/后`、特殊标签、编年史区间与满 Roll 摘要。 |
| `dist/styles.css` | 修改 | 新增 `.item-tooltip`、`.tooltip.scrollable`、`.tooltip-head`、`.db-link`、`.affix-group`、`.affix-row`、`.affix-tier`、`.affix-tag`、`.affix-range`、`.jewel-actions` 等样式。 |
| `README.md` | 修改 | 更新已归档功能与代码入口表，链接本文档。 |

## 2. 本地数据来源与跨机定位

`mod-affixes.mjs` 不在 `poe2_Web` 中重复打包词缀表，也不实时爬取网页，而是按 `server.mjs` 已定位的 `installRoot`（`pob2.exe` 所在安装根目录）惰性读取并内存缓存：

- `bin/assets/ssot/data/modsview_weights.json.gz`（回退 `assets/ssot/data/`）：源自 `poe2db.tw ModsView`（当前 `0.5.5`），覆盖 81 个装备/宝珠/药剂/咒符/石板/圣物大类，含 `normal`、`essence`、`perfect_essence`、`desecrated`、`corrupted`、`corruption_upgrade`、`liquid`、`destruction`、`socketable`、`bonded` 词池。
- `bin/assets/ssot/data/poe2_craft_l10n.json.gz`：提供 `base_to_slug` 基底到编年史大类的映射（含 `Runeforged` 前缀基底与 `Time-Lost` 宝珠）。
- **降级保护**：若目标机器缺少上述文件，`enrichItemAffixes` 仍正常返回 `properties`、`mods` 与基础 `dbUrl`，不会中断 `/api/build`。

## 3. 后端返回契约（`equipment.items[].affixData`）

后续其他智能体若要扩展「点击查看完整基底词池弹窗」或「词缀对比/洗装建议」，可直接复用每件物品上新增的 `affixData`：

```json
{
  "slug": "Amulets",
  "isJewel": false,
  "isUnique": false,
  "dbUrl": "https://poe2db.tw/cn/Amulets#ModifiersCalc",
  "baseDbUrl": "https://poe2db.tw/cn/Jade_Amulet",
  "itemLevel": 83,
  "sanctified": false,
  "patch": "0.5.5",
  "prefixCount": 3,
  "suffixCount": 3,
  "groups": {
    "implicits": [],
    "prefixes": [
      {
        "text": "+47 to Spirit",
        "lines": ["+47 to Spirit"],
        "affixType": "prefix",
        "pool": "normal",
        "tags": [],
        "tier": 1,
        "tierCount": 5,
        "tierNote": null,
        "rangeText": "47–50",
        "rollPct": 0,
        "ilvlReq": 78,
        "modId": "Spirit5",
        "dbUrl": "https://poe2db.tw/cn/Amulets#ModifiersCalc",
        "dbLabel": "在流放编年史查看 · Amulets · T1 · 需求物等 78 · Spirit5",
        "isJewel": false
      }
    ],
    "suffixes": [],
    "others": []
  }
}
```

兼容说明：原有 `item.properties` 与 `item.mods` 仍完整保留，`dist/jewel-compare.js` 的 `jewelBenefitRows` 词条总览汇总不受影响。

## 4. 词缀解析与展示规则

1. **按 PoB2 英文原文匹配，先拆隐式再拆显式**
   - 严格依据 `raw` 中的 `Implicits: N` 把前 `N` 行归入 `groups.implicits`，避免把 `{rune}`（符文）、`{enchant}`（涂灌/附魔）或基底隐式混入前后缀。
   - 剥离 `{range:...}`、`{tags:...}`、`{variant:...}` 等内部标签，保留 `{fractured}`、`{desecrated}`、`{crafted}`、`{corrupted}`、`{rune}`、`{enchant}` 为中文来源徽标。
2. **前后缀分组顺序**
   - 提示框内按固定顺序分段：`基底与符文 / 涂灌与基底` → `前缀 (N)`（排上面）→ `后缀 (N)`（排下面）→ `其他词条 / 独特词条`。
   - 支持双行复合词条自动合并（如权杖 `34% increased Spirit` + `+40 to maximum Mana` 合并为一条前缀，区间显示为 `31–34 / 38–41`）。
3. **装备与宝珠的 T 级规则**
   - 按 PoE2 `0.2.1+` 惯例，同一 `(affixType, family, statSkeleton)` 内按 `level` 降序编号，`T1` 为最高阶。
   - 仅当 `tierCount > 1` 且非腐化隐式时显示 `T1`/`T2` 徽标；**单阶梯词条（如绝大多数常规与失落时间宝珠词条）不强行标 `T1`**，只展示前后缀分组、编年史 Roll 区间，并在 `rollPct === 100` 时高亮标注 `满`。
   - 当数值因催化剂品质、圣化等原因超过该族 `T1` 上限时，保留前后缀归属并标记 `T1+` 与 `超T1` 标签，同时附上常规 `T1` 区间作对照。
   - 独特（暗金）装备与暗金宝珠不强拆前后缀，归入 `独特词条`。
   - 编年史 `0.5.5` 词池中未收录的新词条安全归入 `其他词条`，绝不伪造 T 级。

## 5. 编年史书本入口与固定提示交互

- **装备 / 宝珠标题后**：点击书本图标在新标签页打开对应编年史页面（非暗金跳 `https://poe2db.tw/cn/<Slug>#ModifiersCalc`，暗金跳 `https://poe2db.tw/cn/<UniqueName>`）。
- **每条词条后**：点击书本图标打开对应编年史入口（常规/特殊显式词缀跳 `<Slug>#ModifiersCalc`，符文词条优先跳 `https://poe2db.tw/cn/<RuneName>`，暗金词条跳暗金页）；悬停图标显示词缀大类、T 级、需求物等与 `modId`。
- **宝珠卡片底部**：在「定位天赋孔」旁提供直达编年史的书本链接。
- **固定交互**：点击任意装备格或宝珠卡片即可固定提示框（`.tooltip.scrollable` 启用 `pointer-events: auto` 与纵向滚动），此时可直接点击标题或词条后的书本图标；未固定时提示框底部会给出点击固定指引。

## 6. 后续可扩展方向（第二步预留）

- 基于 `mod-affixes.mjs` 已加载的 `modsview_weights.json.gz`，可在 `server.mjs` 新增 `/api/mod-pool?slug=...&ilvl=...` 接口，在站内弹出完整基底词池（全部前后缀阶梯、需求物等、权重与中文模板），与当前书本外链互补。
- 若后续 `pob4agents2` 升级到 `1.0` 词池数据，只需更新本地 `pob4agents2`，`mod-affixes.mjs` 会自动读取新版 `modsview_weights.json.gz`，无需修改前端结构。
