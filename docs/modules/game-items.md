# 游戏装备导入与历史

[开发首页](../README.md) · [接口索引](../interfaces.md) · [整体架构](../architecture.md)

## 当前行为

桌面客户端每 450 毫秒检查 Windows 剪贴板序号。只有新复制的 Unicode 文本包含游戏装备分隔线，才会向本机服务发送解析请求。捕获端点要求桌面宿主专用令牌，文本不离开本机。浏览器模式在用户点按“从剪贴簿读取”后读取剪贴板，并经同源接口解析。两种方式都只接受可识别的 PoE2 装备格式，其他剪贴板内容会被拒绝。

服务端匹配已收录底材和词条模板，解析物等、品质、属性、状态与符文，并复用现有词缀富化逻辑生成显性词条、隐式、前后缀侧、数值和词族。高级复制格式中的破裂、亵渎、工艺、附魔和前后缀标签会应用到对应词缀，中文词条会按实际 roll 匹配词缀模板。已识别的附带技能归入固有词，未识别的附带技能保留为装备属性。无法确认的内容保留原始文本并显示待核提示。

解析器 v8 按顺序合并多行插槽属性，统计符文容量时只计算 S 孔，保留 J 孔供展示。读取历史列表时，根据原始复制文本重新解析旧版本（v1–v7）卡片并保存新结果，保留历史编号、装备编号、原始文本和采集时间。历史文件限制为最近 100 条，放在桌面本机数据目录的 `.game-item-history.json`。页面提供单条删除和全部清空。

符文解析按整件装备联合求解：多行符文（如根基符文）按统一倍率归并为单枚记录；单行符文数值在同骨架全品阶上做有界多重集子集和校验，存在混合品阶歧义时不写入部分 `Rune:` 头，避免丢弃有效词条；羁绊效果优先挂载到已识别的所属符文，不额外占用孔位，来源回填按规范行身份匹配而不依赖数组下标。

普通与时迭珠宝底材支持红/绿/蓝珠宝、Time-Lost Ruby/Emerald/Sapphire/Diamond 和 Diamond 的导入解析（仅限导入表，不改动可制作底材目录）。14 件暗金珠宝在缺少基础索引时回退到运行时暗金目录。历史卡片会按制作目录能力禁用不支持通货制作的底材（例如时迭珠宝和 Diamond）并给出提示，市集搜索保持可用，服务端校验仍保留。暗金词条保留英文原文（仅剥离高级复制区间）并防止负数翻正或固定常数丢失；中文暗金词条通过自身词表与 Trade2 三语倒排索引转换，并兼容法血魔遗展示别名（如“红玉之遗”“黄金之遗”）与原始 Trade2 别名。

固定词缀、前缀、后缀和符文按游戏标记分段，分隔线后清除上一段的标记。无标记时只对当前底材尚未使用的固有词模板比对文本与数值范围。带正负号的实际值与括号内上下限逐项匹配。特殊底材三语模板保存在[复核表](../../l10n/reviewed-mappings.json)的 baseImplicitTranslations，按完整英文句子匹配。

染血身份由 [构建脚本](../../scripts/build-bloodmarked-imports.mjs) 比对 PoB2 ModBloodmarked.lua、底材生成标签与官方市集英文定义，生成[导入词表](../../scripts/bloodmarked-imports.json)。未核对的条目继续保留原文。此表供识别和市集检索使用，生成标签不会作为普通制作掉落权重。

装备历史卡可直接打开现有市集搜索和通货制作入口。市集与制作功能分别接收同一规范装备快照，复用现有的底材和词缀校验。

## 实现位置

- 复制文本解析与词缀富化调用见 [`game-item-import.mjs`](../../game-item-import.mjs)。
- 有界、原子写入的记录存储见 [`game-item-history.mjs`](../../game-item-history.mjs)。
- 历史卡片、手动导入以及跳转按钮见 [`dist/game-item-history.js`](../../dist/game-item-history.js)。
- 页面结构和导航见 [`dist/index.html`](../../dist/index.html)，接线见 [`dist/app.js`](../../dist/app.js)，页面样式见 [`dist/styles.css`](../../dist/styles.css)。
- 服务端路由和桌面捕获令牌校验见 [`server.mjs`](../../server.mjs)。
- Windows 剪贴板读序号与文本见 [`desktop/src-tauri/src/windows.rs`](../../desktop/src-tauri/src/windows.rs)，后台监听和令牌传递见 [`desktop/src-tauri/src/main.rs`](../../desktop/src-tauri/src/main.rs) 与 [`desktop/src-tauri/src/service.rs`](../../desktop/src-tauri/src/service.rs)。
- 解析、接口及历史卡跳转回归见 [`tests/game-item-import.test.mjs`](../../tests/game-item-import.test.mjs)、[`tests/game-item-routes.test.mjs`](../../tests/game-item-routes.test.mjs) 和 [`tests/game-item-history-ui.test.mjs`](../../tests/game-item-history-ui.test.mjs)。

## 已知边界

底材或词条模板缺少对应关系时，卡片会显示原文并标记待核。被污染、复制、未鉴定等状态会保留，但页面不会从装备截图推断数据，也不会尝试读取游戏内存。桌面复制捕获目前依据系统剪贴板新内容，因此同一内容反复复制时仍视为一次新的捕获。
