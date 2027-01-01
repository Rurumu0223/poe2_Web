import { equipmentKeys, equipmentKeysFor, equipmentLabels, socketKeys } from './trade-equipment.js';
import { buildAddedDamageSumSpec, groupTradeStats, resolveTierForMinValue, summarizeAddedDamage } from './trade-stat-groups.js';
import { affixTagLabel } from './affix-origin.js';
import { setupMarketPanel } from './trade-market.js';

const TRADE_UI = {
  tw: {
    eyebrow: '官方市集篩選',
    title: '構造市集篩選條件',
    sourceCurrent: '當前配裝',
    sourceReference: '參照配裝',
    sourceManual: '手動自由篩選',
    addToWishlist: '加入預購清單',
    hybridGroup: { prefix: '複合前綴', suffix: '複合後綴', other: '複合詞綴' },
    hybridSearchHint: '官方按以下屬性數值搜尋，結果可由不同詞綴組合達成。',
    hybridToggle: '選取整條複合詞綴',
    hybridDelete: '移除整條複合詞綴',
    hybridSourceTier: tier => `原裝備 ${tier}`,
    hybridSearchTier: tier => `篩選 ${tier}`,
    averageRoll: '平均',
    tierOverlap: others => `市集按數值篩選，也可能搜到 ${others}。`,
    overlapHint: (value, span) => `下限 ${value} 落在重疊區間 ${span}，僅憑此數值無法確定階級。市集仍按數值篩選。`,
    updateWishlist: '儲存並關閉',
    discardChanges: '放棄修改',
    unsavedBadge: '● 有未儲存修改',
    savingBtn: '儲存中…',
    autoSavedNotice: name => name ? `已自動儲存修改至預購清單「${name}」` : '已自動儲存修改至預購清單',
    closeConfirmTitle: '確認關閉市集篩選視窗？',
    closeConfirmDirtyDesc: '目前預購清單條目有尚未儲存的修改，要儲存後關閉還是直接放棄修改？',
    closeConfirmDesc: '點擊外部遮罩層不會直接關閉視窗，避免誤觸遺失目前的篩選設定。確認要關閉嗎？',
    closeConfirmStay: '繼續編輯',
    closeConfirmDiscardDirty: '放棄並關閉',
    closeConfirmOk: '確認關閉',
    closeConfirmSaveClose: '儲存並關閉',
    addedToWishlist: '已加入預購清單 ✓',
    updatedWishlist: '已更新預購清單 ✓',
    wishlistLabelPlaceholder: '預購清單備註名（可留空自動命名）',
    realm: '目標服務區',
    league: '賽季',
    verifiedBadge: '已核驗預填',
    unverifiedBadge: '預留 · 入口+清單',
    category: '裝備類別',
    rarity: '裝備品階',
    rarityAny: '不限品階',
    rarityNonunique: '非傳奇',
    statBrowserOpen: '按分類添加詞條 ▾',
    statBrowserClose: '收起詞條分類 ▴',
    statBrowserTitle: '詞條分類',
    statAvailableOnly: '僅匹配目前詞池',
    statAffixTypeLabel: '詞綴位置',
    statAffixAll: '全部',
    statPrefix: '前綴',
    statSuffix: '後綴',
    statBrowserCount: (shown, total, matched) => `已載入 ${shown} / ${total} 條 · 詞池匹配 ${matched} 條`,
    statMore: '載入更多詞條',
    statLoading: '正在載入詞條…',
    statSearchError: '詞條載入失敗，請重試。',
    limitBase: '限定此底材',
    baseBrowserOpen: '按基底分類選底材 ▾',
    baseBrowserClose: '收起底材清單 ▴',
    baseBrowserTitle: cat => cat ? `${cat} 底材分類清單` : '全裝備底材分類清單',
    baseBrowserCount: (shown, total) => shown === total ? `共 ${total} 種底材` : `篩出 ${shown} / ${total} 種底材`,
    baseFilterPlaceholder: '篩選底材名（支援繁中 / 簡中 / English）…',
    baseAllSub: n => `全部 (${n})`,
    baseApplyPool: label => `僅按「${label}」本地校驗 T 級（官方仍搜全類）`,
    compilingBtn: '更新篩選中…',
    baseEmpty: '沒有符合條件的底材。',
    baseRequirements: '需求',
    baseNoAttributes: '無屬性需求',
    baseAttributes: { str: '力量', dex: '敏捷', int: '智慧' },
    baseStats: { es: '護盾', ev: '閃避', ar: '護甲', blk: '格擋', sp: '精魂', dmg: '物傷' },
    uniqueLocked: '傳奇暗金',
    clearUniqueBtn: '切回常規裝備',
    uniquePickerLabel: '切換/檢索暗金',
    uniqueSearchPlaceholder: '搜尋傳奇暗金（支援繁中 / 簡中 / English，如 獵首、獨創、均衡之符、Headhunter）…',
    noUniqueResults: '找不到相符的傳奇暗金。',
    uniqueModCount: n => `${n} 條預設詞條`,
    ilvlMin: '物品等級 ≥',
    corrupted: '腐化狀態',
    corrAny: '不限',
    corrFalse: '未腐化',
    corrTrue: '已腐化',
    priceMax: '價格上限',
    currency: '通貨',
    anyCurrency: '不限通貨（等價物換算）',
    gemPickerLabel: '檢索技能寶石',
    gemSearchPlaceholder: '搜尋主動技能或輔助寶石（支援繁中 / 簡中 / English，如 寒霜爆、Frost Bomb、萊基亞塔）…',
    gemClearBtn: '不限寶石名',
    gemLevelLbl: '寶石等級',
    gemQualityLbl: '寶石品質 %',
    gemSocketsLbl: '輔助孔數 ≥',
    weaponHeading: '武器傷害篩選',
    defenceHeading: '防具防禦值篩選',
    equipmentHeading: '裝備屬性篩選',
    equipmentBadge: '原生裝備篩選',
    equipmentActiveCount: n => `已設 ${n} 項`,
    equipmentClearBtn: '清空屬性',
    equipmentFilters: equipmentLabels.tw,
    weaponHint: '填寫武器面板的彙總值。DPS = 平均傷害 × 每秒攻擊次數。搜尋結果以官方標註的品質口徑為準。',
    defenceHint: '護甲、閃避、能量護盾、符文保護與精魂按官方滿品質計算，格擋包含底材和局部詞綴。',
    socketsHint: '插槽總數包含已綁定增幅物的插槽。',
    equipmentHint: '先選擇裝備類別，再填寫該類別適用的裝備屬性篩選條件。',
    addedDamageSum: '按點傷合計篩選',
    addedDamageSummary: (min, max, average) => `已選詞綴附加傷害合計 ${min}–${max} · 平均 ${average}`,
    addedDamageUnknown: count => `已選 ${count} 條附加傷害詞綴`,
    addedDamageHint: '點傷按權重 1 合計，其他普通詞條設為必選。在總分欄填寫目標平均點傷。',
    noGemResults: '找不到相符的技能寶石。',
    gemPill: '技能寶石',
    matchMode: '詞條匹配方式',
    modeAnd: '全部滿足 (AND)',
    modeCount: '至少滿足 N 條 (OR / COUNT)',
    modeIf: '有則滿足 (IF)',
    modeWeight: '加權求和 (Weighted Sum)',
    modeWeight2: '加權求和 V2 (Weighted Sum V2)',
    modeNot: '排除 (NOT)',
    sortLabel: '排序',
    sortPriceAsc: '價格由低到高',
    sortPriceDesc: '價格由高到低',
    sortWeightDesc: '按加權分由高到低',
    weightBadge: isV2 => isV2 ? 'Σ 加權求和 V2' : 'Σ 加權求和',
    weightMinLbl: '總分 ≥',
    weightMaxLbl: '≤',
    weightEst: val => val > 0 ? `目前估算 ≈ ${val}` : '填入權重或數值後自動估算',
    weightFill90: '按 90% 填總分',
    weightClearMins: '清空加權詞條下限',
    weightHintV1: '總分按數值乘權重計算。必須出現且達標的詞條請設為「必選」。',
    weightHintV2: '總分由官方 V2 計算。單條上下限會一併送出，必須出現且達標的詞條請設為「必選」。',
    weightPlaceholder: '權重',
    roleMain: m => (m === 'weight' || m === 'weight2') ? '加權' : (m === 'count' ? 'OR/計數' : (m === 'if' ? 'IF 條件' : (m === 'not' ? '排除' : '必選'))),
    roleAnd: '必選',
    roleIf: 'IF 條件',
    roleNot: '排除',
    roleCycleTip: '點擊切換此詞條分組角色（跟隨主組 / 獨立必選 AND / 獨立條件 IF / 獨立排除 NOT）',
    statusMode: '掛單類型',
    statusSecurable: '一口價 (Securable)',
    statusAvailable: '全部可交易',
    affixHeading: '篩選詞條與數值階梯',
    relax100: '按原值 100%',
    relax90: '放寬 90%',
    relax80: '放寬 80%',
    clearForeign: '清除置灰詞條',
    clearAll: '清空詞條',
    searchPlaceholder: '搜尋並新增詞條（支援繁中 / 簡中 / English / 別名如 跑速、法術傷害、電抗、護盾）…',
    actualValue: '裝備實測',
    noActualValue: '無單一實測值',
    minPlaceholder: '最小',
    maxPlaceholder: '最大',
    previewHeading: '即將送出的篩選預覽',
    unresolvedTitle: '以下已勾選詞條暫無法直接帶入官方市集，請先處理或確認移除：',
    removeUnresolved: '移除以上無法帶入詞條',
    feasibilityTitle: '數值與詞池軟提示（點擊任一條直接定位並閃爍高亮）',
    fixCapsBtn: '一鍵設為上限',
    switchCountBtn: '改用 COUNT 模式',
    issueJump: '定位 ↵',
    issueTags: {
      exceeds_slot_max: 'T? 超上限',
      unavailable_on_slot: 'T? 無詞池',
      foreign_unique_mod: '他件暗金',
      prefix_overflow: '前綴超槽',
      suffix_overflow: '後綴超槽',
      unresolved: '待處理',
    },
    issueHoverPrefix: '懸停詳情：',
    issueHoverClick: '點擊捲動定位並高亮閃爍',
    copyBtn: '複製篩選清單',
    copied: '已複製篩選清單',
    openOfficial: '在官方市集搜尋 ↗',
    openPortal: '開啟官方市集入口 ↗',
    emptyStatsHint: '目前未勾選任何詞條，將按上方裝備屬性 / 底材 / 類別等條件搜尋。',
    mappingMeta: (v, p, n, rv) => `映射 v${v}${rv ? ` · 規則 v${rv}` : ''} · 遊戲資料 ${p} · 收錄 ${n} 條官方詞條`,
    noResults: '找不到符合的官方詞條，可嘗試改用英文或縮短關鍵字。',
    ambiguousPick: '請選擇確切官方詞條：',
    groups: {
      unique: '傳奇暗金專屬詞條',
      implicit: '基底 / 附魔 / 塗油',
      rune: '插槽符文 / 靈魂核心',
      prefix: '前綴 Prefix',
      suffix: '後綴 Suffix',
      other: '其他 / 合計 / 跨部位詞條',
    },
    slotCounter: (n, max) => `已選 ${n} / ${max}`,
    slotOverflow: '超槽位提示',
    poolScopeUnique: name => `傳奇暗金：${name}（含預設浮動區間）`,
    poolScopeBase: s => `詞池鎖定：${s}（官方限定此底材）`,
    poolScopeLocalOnly: s => `僅本地詞池校驗：${s}（官方搜全類）`,
    poolScopeSingle: s => `詞池範圍：${s}`,
    poolScopeCat: (cat, n) => `詞池範圍：${cat}（${n} 類底材聯集）`,
    poolScopeNone: '未指定部位（不限詞池）',
    corruptedPill: '原裝已腐化',
    rarityLabels: { UNIQUE: '傳奇', RARE: '稀有', MAGIC: '魔法', NORMAL: '普通' },
    unknownTierBadge: 'T?',
    unavailableBadge: 'T? · 此部位無常規詞池',
    unavailableHint: '提示：當前部位常規詞綴池不含此詞條（仍可保留或直接搜尋）',
    foreignUniqueBadge: owners => `僅限暗金：${owners}`,
    foreignUniqueHint: owners => `已自動置灰：此詞條屬於「${owners}」專屬詞條，當前目標裝備通常不會出現`,
    overCapBadge: cap => `T? · 超上限 (${cap})`,
    overCapHint: (val, cap, single, isUnique) => isUnique
      ? `提示：所填下限 ${val} 超出此暗金浮動上限 ${cap}（仍可直接搜尋）`
      : (single && single !== cap
          ? `提示：所填下限 ${val} 超出此部位含複合最高值 ${cap}（單條 T1 最高 ${single}，仍可直接搜尋）`
          : `提示：所填下限 ${val} 超出此部位常規 T1 上限 ${cap}（仍可直接搜尋）`),
    setCapBtn: (max, isUnique) => isUnique ? `設為上限 (${max})` : `設為 T1 上限 (${max})`,
    hybridBadge: single => `複合疊加 (單條 T1 ≤ ${single})`,
    hybridHint: (single, cap) => `超過單條 T1 (${single})，需靠單條 + 複合雙詞條疊加（本部位理論上限 ${cap}）`,
    uniqueRollBadge: range => `暗金區間 ${range}`,
    uniqueRollHint: (range, max) => `此暗金浮動範圍 ${range}（最高 ${max}，輸入下限自動勾選篩選）`,
    uniqueFixedBadge: '傳奇預設自帶',
    uniqueBadge: '傳奇專屬',
    tierHint: (t, maxRoll, hybridMax) => `T${t.tier} 區間 ${t.rangeText} · 需 iLvl ${t.ilvlReq} · 單條最高 ${maxRoll}${hybridMax ? `（含複合 ${Number((maxRoll + hybridMax).toFixed(1))}）` : ''}`,
    blankGuide: (cnt, t1, maxRoll, hybridMax) => `共 ${cnt} 檔 · T1 ${t1.rangeText}（iLvl ${t1.ilvlReq}）· 最高 ${maxRoll}${hybridMax ? ` / 複合 ${Number((maxRoll + hybridMax).toFixed(1))}` : ''}`,
    ladderToggle: cnt => `T1–T${cnt} 階梯`,
    searchPrefix: max => `前綴 · 最高 ${max}`,
    searchSuffix: max => `後綴 · 最高 ${max}`,
    bothSides: max => `前後綴合計 ≤ ${max}`,
    sharedStat: '前後綴分開計算階級與欄位，官方市集只比對合計值。',
    searchAvail: max => max != null ? `可用 · 最高 ${max}` : '此部位可用',
    searchUnavailable: '此部位無常規詞池',
    searchUniqueExcl: owners => `暗金專屬：${owners}`,
    tagLabels: {
      inferred_side: '前後綴推定',
      implicit: '基底', anoint: '塗油', enchant: '附魔', rune: '符文', bonded: '羈絆', alloy: '合金',
      fractured: '破裂', desecrated: '褻瀆', essence: '精髓', perfect_essence: '完美精髓',
      corrupted: '腐化', corruption_upgrade: '腐化強化', crafted: '工藝', above_t1: '超T1',
      chronomancy: '時空', breach_minion: '起源·召喚', breach_caster: '起源·施法', breach_otherworldly: '異界',
      liquid: '精煉', destruction: '毀滅', marksman: '神射', decay: '腐朽', soul: '靈魂', berserking: '狂戰', rotmother: '腐母',
    },
  },
  cn: {
    eyebrow: '官方市集筛选',
    title: '构造市集筛选条件',
    sourceCurrent: '当前配装',
    sourceReference: '参照配装',
    sourceManual: '手动自由筛选',
    addToWishlist: '加入预购清单',
    hybridGroup: { prefix: '复合前缀', suffix: '复合后缀', other: '复合词缀' },
    hybridSearchHint: '官方按以下属性数值搜索，结果可由不同词缀组合达成。',
    hybridToggle: '选取整条复合词缀',
    hybridDelete: '移除整条复合词缀',
    hybridSourceTier: tier => `原装备 ${tier}`,
    hybridSearchTier: tier => `筛选 ${tier}`,
    averageRoll: '平均',
    tierOverlap: others => `市集按数值筛选，也可能搜到 ${others}。`,
    overlapHint: (value, span) => `下限 ${value} 落在重叠区间 ${span}，仅凭该数值无法确定阶级。市集仍按数值筛选。`,
    updateWishlist: '保存并关闭',
    discardChanges: '放弃修改',
    unsavedBadge: '● 有未保存修改',
    savingBtn: '保存中…',
    autoSavedNotice: name => name ? `已自动保存修改至预购清单「${name}」` : '已自动保存修改至预购清单',
    closeConfirmTitle: '确认关闭市集筛选窗口？',
    closeConfirmDirtyDesc: '当前预购清单条目有尚未保存的修改，要保存后关闭还是直接放弃修改？',
    closeConfirmDesc: '点击外部遮罩层不会直接关闭窗口，避免误触丢失当前的筛选设置。确认要关闭吗？',
    closeConfirmStay: '继续编辑',
    closeConfirmDiscardDirty: '放弃并关闭',
    closeConfirmOk: '确认关闭',
    closeConfirmSaveClose: '保存并关闭',
    addedToWishlist: '已加入预购清单 ✓',
    updatedWishlist: '已更新预购清单 ✓',
    wishlistLabelPlaceholder: '预购清单备注名（可留空自动命名）',
    realm: '目标服务区',
    league: '赛季',
    verifiedBadge: '已核验预填',
    unverifiedBadge: '预留 · 入口+清单',
    category: '装备类别',
    rarity: '装备品阶',
    rarityAny: '不限品阶',
    rarityNonunique: '非传奇',
    statBrowserOpen: '按分类添加词条 ▾',
    statBrowserClose: '收起词条分类 ▴',
    statBrowserTitle: '词条分类',
    statAvailableOnly: '仅匹配当前词池',
    statAffixTypeLabel: '词缀位置',
    statAffixAll: '全部',
    statPrefix: '前缀',
    statSuffix: '后缀',
    statBrowserCount: (shown, total, matched) => `已加载 ${shown} / ${total} 条 · 词池匹配 ${matched} 条`,
    statMore: '加载更多词条',
    statLoading: '正在加载词条…',
    statSearchError: '词条加载失败，请重试。',
    limitBase: '限定此底材',
    baseBrowserOpen: '按基底分类选底材 ▾',
    baseBrowserClose: '收起底材清单 ▴',
    baseBrowserTitle: cat => cat ? `${cat} 底材分类清单` : '全装备底材分类清单',
    baseBrowserCount: (shown, total) => shown === total ? `共 ${total} 种底材` : `筛出 ${shown} / ${total} 种底材`,
    baseFilterPlaceholder: '筛选底材名（支持简中 / 繁中 / English）…',
    baseAllSub: n => `全部 (${n})`,
    baseApplyPool: label => `仅按「${label}」本地校验 T 级（官方仍搜全类）`,
    compilingBtn: '更新筛选中…',
    baseEmpty: '没有符合条件的底材。',
    baseStats: { es: '护盾', ev: '闪避', ar: '护甲', blk: '格挡', sp: '精魂', dmg: '物伤' },
    baseRequirements: '需求',
    baseNoAttributes: '无属性需求',
    baseAttributes: { str: '力量', dex: '敏捷', int: '智慧' },
    uniqueLocked: '传奇暗金',
    clearUniqueBtn: '切回常规装备',
    uniquePickerLabel: '切换/检索暗金',
    uniqueSearchPlaceholder: '搜索传奇暗金（支持简中 / 繁中 / English，如 猎首、奇思妙想、均衡之符、Headhunter）…',
    noUniqueResults: '找不到匹配的传奇暗金。',
    uniqueModCount: n => `${n} 条默认词条`,
    ilvlMin: '物品等级 ≥',
    corrupted: '腐化状态',
    corrAny: '不限',
    corrFalse: '未腐化',
    corrTrue: '已腐化',
    priceMax: '价格上限',
    currency: '通货',
    anyCurrency: '不限通货（等价物换算）',
    gemPickerLabel: '检索技能宝石',
    gemSearchPlaceholder: '搜索主动技能或辅助宝石（支持简中 / 繁中 / English，如 寒霜爆、Frost Bomb、拉其塔之流）…',
    gemClearBtn: '不限宝石名',
    gemLevelLbl: '宝石等级',
    gemQualityLbl: '宝石品质 %',
    gemSocketsLbl: '辅助孔数 ≥',
    weaponHeading: '武器伤害筛选',
    defenceHeading: '防具防御值筛选',
    equipmentHeading: '装备属性筛选',
    equipmentBadge: '原生装备筛选',
    equipmentActiveCount: n => `已设 ${n} 项`,
    equipmentClearBtn: '清空属性',
    equipmentFilters: equipmentLabels.cn,
    weaponHint: '填写武器面板的汇总值。DPS = 平均伤害 × 每秒攻击次数。搜索结果以官方标注的品质口径为准。',
    defenceHint: '护甲、闪避、能量护盾、符文结界与精魂按官方满品质计算，格挡包含底材和局部词缀。',
    socketsHint: '插槽总数包含已绑定增幅物的插槽。',
    equipmentHint: '先选择装备类别，再填写该类别适用的装备属性筛选条件。',
    addedDamageSum: '按点伤合计筛选',
    addedDamageSummary: (min, max, average) => `已选词缀附加伤害合计 ${min}–${max} · 平均 ${average}`,
    addedDamageUnknown: count => `已选 ${count} 条附加伤害词缀`,
    addedDamageHint: '点伤按权重 1 合计，其他普通词条设为必选。在总分栏填写目标平均点伤。',
    noGemResults: '找不到匹配的技能宝石。',
    gemPill: '技能宝石',
    matchMode: '词条匹配方式',
    modeAnd: '全部满足 (AND)',
    modeCount: '至少满足 N 条 (OR / COUNT)',
    modeIf: '有则满足 (IF)',
    modeWeight: '加权求和 (Weighted Sum)',
    modeWeight2: '加权求和 V2 (Weighted Sum V2)',
    modeNot: '排除 (NOT)',
    sortLabel: '排序',
    sortPriceAsc: '价格从低到高',
    sortPriceDesc: '价格从高到低',
    sortWeightDesc: '按加权分从高到低',
    weightBadge: isV2 => isV2 ? 'Σ 加权求和 V2' : 'Σ 加权求和',
    weightMinLbl: '总分 ≥',
    weightMaxLbl: '≤',
    weightEst: val => val > 0 ? `当前估算 ≈ ${val}` : '填入权重或数值后自动估算',
    weightFill90: '按 90% 填总分',
    weightClearMins: '清空加权词条下限',
    weightHintV1: '总分按数值乘权重计算。必须出现且达标的词条请设为「必选」。',
    weightHintV2: '总分由官方 V2 计算。单条上下限会一并送出，必须出现且达标的词条请设为「必选」。',
    weightPlaceholder: '权重',
    roleMain: m => (m === 'weight' || m === 'weight2') ? '加权' : (m === 'count' ? 'OR/计数' : (m === 'if' ? 'IF 条件' : (m === 'not' ? '排除' : '必选'))),
    roleAnd: '必选',
    roleIf: 'IF 条件',
    roleNot: '排除',
    roleCycleTip: '点击切换此词条分组角色（跟随主组 / 独立必选 AND / 独立条件 IF / 独立排除 NOT）',
    statusMode: '挂单类型',
    statusSecurable: '一口价 (Securable)',
    statusAvailable: '全部可交易',
    affixHeading: '筛选词条与数值阶梯',
    relax100: '按原值 100%',
    relax90: '放宽 90%',
    relax80: '放宽 80%',
    clearForeign: '清除置灰词条',
    clearAll: '清空词条',
    searchPlaceholder: '搜索并添加词条（支持简中 / 繁中 / English / 别名如 跑速、法术伤害、电抗、护盾）…',
    actualValue: '装备实测',
    noActualValue: '无单一实测值',
    minPlaceholder: '最小',
    maxPlaceholder: '最大',
    previewHeading: '即将送出的筛选预览',
    unresolvedTitle: '以下已勾选词条暂无法直接带入官方市集，请先处理或确认移除：',
    removeUnresolved: '移除以上无法带入词条',
    feasibilityTitle: '数值与词池软提示（点击任一条直接定位并闪烁高亮）',
    fixCapsBtn: '一键设为上限',
    switchCountBtn: '改用 COUNT 模式',
    issueJump: '定位 ↵',
    issueTags: {
      exceeds_slot_max: 'T? 超上限',
      unavailable_on_slot: 'T? 无词池',
      foreign_unique_mod: '他件暗金',
      prefix_overflow: '前缀超槽',
      suffix_overflow: '后缀超槽',
      unresolved: '待处理',
    },
    issueHoverPrefix: '悬停详情：',
    issueHoverClick: '点击滚动定位并高亮闪烁',
    copyBtn: '复制筛选清单',
    copied: '已复制筛选清单',
    openOfficial: '在官方市集搜索 ↗',
    openPortal: '打开官方市集入口 ↗',
    emptyStatsHint: '当前未勾选任何词条，将按上方装备属性 / 底材 / 类别等条件搜索。',
    mappingMeta: (v, p, n, rv) => `映射 v${v}${rv ? ` · 规则 v${rv}` : ''} · 游戏数据 ${p} · 收录 ${n} 条官方词条`,
    noResults: '找不到匹配的官方词条，可尝试输入英文或缩短关键词。',
    ambiguousPick: '请选择确切官方词条：',
    groups: {
      unique: '传奇暗金专属词条',
      implicit: '基底 / 附魔 / 涂油',
      rune: '插槽符文 / 灵魂核心',
      prefix: '前缀 Prefix',
      suffix: '后缀 Suffix',
      other: '其他 / 合计 / 跨部位词条',
    },
    slotCounter: (n, max) => `已选 ${n} / ${max}`,
    slotOverflow: '超槽位提示',
    poolScopeUnique: name => `传奇暗金：${name}（含默认浮动区间）`,
    poolScopeBase: s => `词池锁定：${s}（官方限定此底材）`,
    poolScopeLocalOnly: s => `仅本地词池校验：${s}（官方搜全类）`,
    poolScopeSingle: s => `词池范围：${s}`,
    poolScopeCat: (cat, n) => `词池范围：${cat}（${n} 类底材并集）`,
    poolScopeNone: '未指定部位（不限词池）',
    corruptedPill: '原装已腐化',
    rarityLabels: { UNIQUE: '传奇', RARE: '稀有', MAGIC: '魔法', NORMAL: '普通' },
    unknownTierBadge: 'T?',
    unavailableBadge: 'T? · 此部位无常规词池',
    unavailableHint: '提示：当前部位常规词缀池不含此词条（仍可保留或直接搜索）',
    foreignUniqueBadge: owners => `仅限暗金：${owners}`,
    foreignUniqueHint: owners => `已自动置灰：此词条属于「${owners}」专属词条，当前目标装备通常不会出现`,
    overCapBadge: cap => `T? · 超上限 (${cap})`,
    overCapHint: (val, cap, single, isUnique) => isUnique
      ? `提示：所填下限 ${val} 超出此暗金浮动上限 ${cap}（仍可直接搜索）`
      : (single && single !== cap
          ? `提示：所填下限 ${val} 超出此部位含复合最高值 ${cap}（单条 T1 最高 ${single}，仍可直接搜索）`
          : `提示：所填下限 ${val} 超出此部位常规 T1 上限 ${cap}（仍可直接搜索）`),
    setCapBtn: (max, isUnique) => isUnique ? `设为上限 (${max})` : `设为 T1 上限 (${max})`,
    hybridBadge: single => `复合叠加 (单条 T1 ≤ ${single})`,
    hybridHint: (single, cap) => `超过单条 T1 (${single})，需靠单条 + 复合双词条叠加（本部位理论上限 ${cap}）`,
    uniqueRollBadge: range => `暗金区间 ${range}`,
    uniqueRollHint: (range, max) => `此暗金浮动范围 ${range}（最高 ${max}，输入下限自动勾选筛选）`,
    uniqueFixedBadge: '传奇默认自带',
    uniqueBadge: '传奇专属',
    tierHint: (t, maxRoll, hybridMax) => `T${t.tier} 区间 ${t.rangeText} · 需 iLvl ${t.ilvlReq} · 单条最高 ${maxRoll}${hybridMax ? `（含复合 ${Number((maxRoll + hybridMax).toFixed(1))}）` : ''}`,
    blankGuide: (cnt, t1, maxRoll, hybridMax) => `共 ${cnt} 档 · T1 ${t1.rangeText}（iLvl ${t1.ilvlReq}）· 最高 ${maxRoll}${hybridMax ? ` / 复合 ${Number((maxRoll + hybridMax).toFixed(1))}` : ''}`,
    ladderToggle: cnt => `T1–T${cnt} 阶梯`,
    searchPrefix: max => `前缀 · 最高 ${max}`,
    searchSuffix: max => `后缀 · 最高 ${max}`,
    bothSides: max => `前后缀合计 ≤ ${max}`,
    sharedStat: '前后缀分开计算品阶和槽位，官方市集只匹配合计值。',
    searchAvail: max => max != null ? `可用 · 最高 ${max}` : '此部位可用',
    searchUnavailable: '此部位无常规词池',
    searchUniqueExcl: owners => `暗金专属：${owners}`,
    tagLabels: {
      inferred_side: '前后缀推定',
      implicit: '基底', anoint: '涂油', enchant: '附魔', rune: '符文', bonded: '羁绊', alloy: '合金',
      fractured: '破裂', desecrated: '亵渎', essence: '精髓', perfect_essence: '完美精髓',
      corrupted: '腐化', corruption_upgrade: '腐化强化', crafted: '工艺', above_t1: '超T1',
      chronomancy: '时空', breach_minion: '起源·召唤', breach_caster: '起源·施法', breach_otherworldly: '异界',
      liquid: '精炼', destruction: '毁灭', marksman: '神射', decay: '腐朽', soul: '灵魂', berserking: '狂战', rotmother: '腐母',
    },
  },
  en: {
    eyebrow: 'Official Trade2 filters',
    title: 'Trade2 Filter Builder',
    sourceCurrent: 'Current Build',
    sourceReference: 'Reference Build',
    sourceManual: 'Manual Filter',
    addToWishlist: 'Add to Shopping List',
    hybridGroup: { prefix: 'Hybrid prefix', suffix: 'Hybrid suffix', other: 'Hybrid modifier' },
    hybridSearchHint: 'Official search filters these attribute values. Results can achieve them through different modifier combinations.',
    hybridToggle: 'Select the complete hybrid modifier',
    hybridDelete: 'Remove the complete hybrid modifier',
    hybridSourceTier: tier => `Equipped ${tier}`,
    hybridSearchTier: tier => `Filter ${tier}`,
    averageRoll: 'Avg.',
    tierOverlap: others => `Trade filters by value and may also return ${others}.`,
    overlapHint: (value, span) => `The minimum ${value} falls in the overlap at ${span}. Trade filters by value and cannot distinguish these tiers.`,
    updateWishlist: 'Save & Close',
    discardChanges: 'Discard',
    unsavedBadge: '● Unsaved Changes',
    savingBtn: 'Saving…',
    autoSavedNotice: name => name ? `Auto-saved changes to "${name}"` : 'Auto-saved changes to shopping list',
    closeConfirmTitle: 'Close Trade2 Filter?',
    closeConfirmDirtyDesc: 'You have unsaved changes to this wishlist item. Save before closing or discard?',
    closeConfirmDesc: 'Clicking the backdrop asks for confirmation so you do not lose your current filters by mistake. Close this dialog?',
    closeConfirmStay: 'Keep Editing',
    closeConfirmDiscardDirty: 'Discard & Close',
    closeConfirmOk: 'Close',
    closeConfirmSaveClose: 'Save & Close',
    addedToWishlist: 'Added to List ✓',
    updatedWishlist: 'Saved Changes ✓',
    wishlistLabelPlaceholder: 'Custom wishlist name (optional)',
    realm: 'Target Realm',
    league: 'League',
    verifiedBadge: 'Prefill Verified',
    unverifiedBadge: 'Portal + Checklist',
    category: 'Category',
    rarity: 'Item rarity',
    rarityAny: 'Any rarity',
    rarityNonunique: 'Non-unique',
    statBrowserOpen: 'Browse stat categories ▾',
    statBrowserClose: 'Hide stat categories ▴',
    statBrowserTitle: 'Stat categories',
    statAvailableOnly: 'Matched to current pool',
    statAffixTypeLabel: 'Affix side',
    statAffixAll: 'All',
    statPrefix: 'Prefixes',
    statSuffix: 'Suffixes',
    statBrowserCount: (shown, total, matched) => `${shown} / ${total} loaded · ${matched} pool matches`,
    statMore: 'Load more stats',
    statLoading: 'Loading stats…',
    statSearchError: 'Could not load stats. Please retry.',
    limitBase: 'Restrict to this Base Type',
    baseBrowserOpen: 'Browse Bases by Type ▾',
    baseBrowserClose: 'Hide Base Browser ▴',
    baseBrowserTitle: cat => cat ? `${cat} Base Types` : 'All Equipment Base Types',
    baseBrowserCount: (shown, total) => shown === total ? `${total} bases` : `${shown} / ${total} bases`,
    baseFilterPlaceholder: 'Filter base name (EN / 简中 / 繁中)…',
    baseAllSub: n => `All (${n})`,
    baseApplyPool: label => `Eval "${label}" Pool Only (Official Searches Full Category)`,
    compilingBtn: 'Updating Query…',
    baseEmpty: 'No matching base types found.',
    baseStats: { es: 'ES', ev: 'EV', ar: 'AR', blk: 'Block', sp: 'Spirit', dmg: 'Phys' },
    baseRequirements: 'Requires',
    baseNoAttributes: 'No attribute requirements',
    baseAttributes: { str: 'Str', dex: 'Dex', int: 'Int' },
    uniqueLocked: 'Unique Item',
    clearUniqueBtn: 'Switch to Rare/Normal',
    uniquePickerLabel: 'Switch / Search Unique',
    uniqueSearchPlaceholder: 'Search Unique item (EN / 简中 / 繁中, e.g. Headhunter, Ingenuity, Astramentis)…',
    noUniqueResults: 'No matching Unique item found.',
    uniqueModCount: n => `${n} default mods`,
    ilvlMin: 'Item Level ≥',
    corrupted: 'Corrupted',
    corrAny: 'Any',
    corrFalse: 'No',
    corrTrue: 'Yes',
    priceMax: 'Max Price',
    currency: 'Currency',
    anyCurrency: 'Any Currency (Equivalent)',
    gemPickerLabel: 'Search Skill Gem',
    gemSearchPlaceholder: 'Search active or support gem (EN / 简中 / 繁中, e.g. Frost Bomb, Archmage)…',
    gemClearBtn: 'Any Gem Name',
    gemLevelLbl: 'Gem Level',
    gemQualityLbl: 'Gem Quality %',
    gemSocketsLbl: 'Gem Sockets ≥',
    weaponHeading: 'Weapon Damage Filters',
    defenceHeading: 'Armour Defence Filters',
    equipmentHeading: 'Equipment Property Filters',
    equipmentBadge: 'Native Filters',
    equipmentActiveCount: n => `${n} active`,
    equipmentClearBtn: 'Clear',
    equipmentFilters: equipmentLabels.en,
    weaponHint: 'Use weapon property totals. DPS = average damage × attacks per second. Follow the quality basis shown on official results.',
    defenceHint: 'Defences and Spirit use maximum quality. Block includes base and local modifiers.',
    socketsHint: 'Total sockets include socket-bound augments.',
    equipmentHint: 'Choose an equipment category, then enter supported property bounds for that category.',
    addedDamageSum: 'Filter by Added Damage Sum',
    addedDamageSummary: (min, max, average) => `Selected affixes add ${min}–${max} damage · average ${average}`,
    addedDamageUnknown: count => `${count} added damage affixes selected`,
    addedDamageHint: 'Sum flat damage with weight 1 and require other regular stats. Enter the desired average added damage in the total score field.',
    noGemResults: 'No matching skill gem found.',
    gemPill: 'Skill Gem',
    matchMode: 'Stat Group',
    modeAnd: 'Match All (AND)',
    modeCount: 'Match Min N (OR / COUNT)',
    modeIf: 'If Present (IF)',
    modeWeight: 'Weighted Sum',
    modeWeight2: 'Weighted Sum V2',
    modeNot: 'Not (Exclude)',
    sortLabel: 'Sort',
    sortPriceAsc: 'Price: Low → High',
    sortPriceDesc: 'Price: High → Low',
    sortWeightDesc: 'Weighted Sum: High → Low',
    weightBadge: isV2 => isV2 ? 'Σ Weighted Sum V2' : 'Σ Weighted Sum',
    weightMinLbl: 'Sum ≥',
    weightMaxLbl: '≤',
    weightEst: val => val > 0 ? `Est. Score ≈ ${val}` : 'Set weights/values to estimate sum',
    weightFill90: 'Fill 90% Sum',
    weightClearMins: 'Clear Weighted Row Mins',
    weightHintV1: 'The sum uses each value times its weight. Use AND for stats that must be present and meet their bounds.',
    weightHintV2: 'Trade2 evaluates the V2 sum with the supplied row bounds. Use AND for stats that must be present and meet their bounds.',
    weightPlaceholder: 'Wt',
    roleMain: m => (m === 'weight' || m === 'weight2') ? 'Weight' : (m === 'count' ? 'OR/Count' : (m === 'if' ? 'IF' : (m === 'not' ? 'NOT' : 'AND'))),
    roleAnd: 'AND',
    roleIf: 'IF',
    roleNot: 'NOT',
    roleCycleTip: 'Click to toggle row group role (Follow Main / Mandatory AND / Conditional IF / Exclude NOT)',
    statusMode: 'Listing Type',
    statusSecurable: 'Instant Buyout (Securable)',
    statusAvailable: 'All Available',
    affixHeading: 'Affix Filters & Live Tier Ladder',
    relax100: 'Actual 100%',
    relax90: 'Relax 90%',
    relax80: 'Relax 80%',
    clearForeign: 'Remove Dimmed Mods',
    clearAll: 'Clear All',
    searchPlaceholder: 'Search & add stat (supports EN / 简中 / 繁中 / aliases like Movement Speed, Spell Damage, ES)…',
    actualValue: 'Item actual',
    noActualValue: 'No single numeric value',
    minPlaceholder: 'Min',
    maxPlaceholder: 'Max',
    previewHeading: 'Effective Query Preview',
    unresolvedTitle: 'These checked mods cannot be mapped directly — fix or remove before searching:',
    removeUnresolved: 'Remove unresolved mods',
    feasibilityTitle: 'Soft Feasibility Hints (hover for details, click to locate & flash)',
    fixCapsBtn: 'Set to Max Cap',
    switchCountBtn: 'Switch to COUNT Mode',
    issueJump: 'Locate ↵',
    issueTags: {
      exceeds_slot_max: 'T? Over Cap',
      unavailable_on_slot: 'T? Pool',
      foreign_unique_mod: 'Other Unique',
      prefix_overflow: 'Prefix > Max',
      suffix_overflow: 'Suffix > Max',
      unresolved: 'Unresolved',
    },
    issueHoverPrefix: 'Detail: ',
    issueHoverClick: 'Click to scroll & highlight',
    copyBtn: 'Copy Checklist',
    copied: 'Checklist Copied',
    openOfficial: 'Search on Official Trade2 ↗',
    openPortal: 'Open Official Trade2 ↗',
    emptyStatsHint: 'No affix filters selected. Searching by the equipment properties, base type and category above.',
    mappingMeta: (v, p, n, rv) => `Mapping v${v}${rv ? ` · Rules v${rv}` : ''} · Patch ${p} · ${n} stats`,
    noResults: 'No matching official stats found.',
    ambiguousPick: 'Select exact official stat:',
    groups: {
      unique: 'Unique Exclusive Mods',
      implicit: 'Implicits & Enchants',
      rune: 'Socketed Runes & Augments',
      prefix: 'Prefixes',
      suffix: 'Suffixes',
      other: 'Other / Pseudo / Cross-Slot',
    },
    slotCounter: (n, max) => `${n} / ${max} selected`,
    slotOverflow: 'Over slot count',
    poolScopeUnique: name => `Unique: ${name} (with roll ranges)`,
    poolScopeBase: s => `Mod Pool: ${s} (Official Base Locked)`,
    poolScopeLocalOnly: s => `Local Pool Eval: ${s} (Official Full Category)`,
    poolScopeSingle: s => `Mod Pool: ${s}`,
    poolScopeCat: (cat, n) => `Mod Pool: ${cat} (${n} base classes)`,
    poolScopeNone: 'Any Slot (Unchecked Pool)',
    corruptedPill: 'Corrupted',
    rarityLabels: { UNIQUE: 'Unique', RARE: 'Rare', MAGIC: 'Magic', NORMAL: 'Normal' },
    unknownTierBadge: 'T?',
    unavailableBadge: 'T? · Not in slot pool',
    unavailableHint: 'Hint: This stat does not appear in the regular affix pool for this slot (still searchable).',
    foreignUniqueBadge: owners => `Unique-only: ${owners}`,
    foreignUniqueHint: owners => `Auto-dimmed: Exclusive to "${owners}", not present on the current target item.`,
    overCapBadge: cap => `T? · Over cap (${cap})`,
    overCapHint: (val, cap, single, isUnique) => isUnique
      ? `Hint: Min ${val} exceeds this unique's roll cap ${cap} (still searchable).`
      : (single && single !== cap
          ? `Hint: Min ${val} exceeds combined slot cap ${cap} (single T1 max ${single}, still searchable).`
          : `Hint: Min ${val} exceeds T1 cap ${cap} on this slot (still searchable).`),
    setCapBtn: (max, isUnique) => isUnique ? `Set Max (${max})` : `Set T1 Max (${max})`,
    hybridBadge: single => `Hybrid Stack (T1 ≤ ${single})`,
    hybridHint: (single, cap) => `Above single T1 (${single}); requires Pure + Hybrid stack (max ${cap})`,
    uniqueRollBadge: range => `Roll ${range}`,
    uniqueRollHint: (range, max) => `Unique roll range ${range} (max ${max}; typing a min auto-enables filter)`,
    uniqueFixedBadge: 'Default on Unique',
    uniqueBadge: 'Unique',
    tierHint: (t, maxRoll, hybridMax) => `T${t.tier} (${t.rangeText}) · iLvl ${t.ilvlReq} · Single max ${maxRoll}${hybridMax ? ` (hybrid ${Number((maxRoll + hybridMax).toFixed(1))})` : ''}`,
    blankGuide: (cnt, t1, maxRoll, hybridMax) => `${cnt} tiers · T1 ${t1.rangeText} (iLvl ${t1.ilvlReq}) · Max ${maxRoll}${hybridMax ? ` / hybrid ${Number((maxRoll + hybridMax).toFixed(1))}` : ''}`,
    ladderToggle: cnt => `T1–T${cnt}`,
    searchPrefix: max => `Prefix · max ${max}`,
    searchSuffix: max => `Suffix · max ${max}`,
    bothSides: max => `Prefix + suffix ≤ ${max}`,
    sharedStat: 'Tiers and slots are tracked separately. Trade only filters the total.',
    searchAvail: max => max != null ? `Valid · max ${max}` : 'Valid on slot',
    searchUnavailable: 'Not in slot pool',
    searchUniqueExcl: owners => `Unique-only: ${owners}`,
    tagLabels: {
      inferred_side: 'Inferred side',
      implicit: 'Implicit', anoint: 'Anoint', enchant: 'Enchant', rune: 'Rune', bonded: 'Bonded', alloy: 'Alloy',
      fractured: 'Fractured', desecrated: 'Desecrated', essence: 'Essence', perfect_essence: 'Perfect Essence',
      corrupted: 'Corrupted', corruption_upgrade: 'Corrupted', crafted: 'Crafted', above_t1: 'T1+',
      chronomancy: 'Chronomancy', breach_minion: 'Genesis Minion', breach_caster: 'Genesis Caster', breach_otherworldly: 'Otherworldly',
      liquid: 'Liquid', destruction: 'Destruction', marksman: 'Marksman', decay: 'Decay', soul: 'Soul', berserking: 'Berserking', rotmother: 'Rotmother',
    },
  },
};

const GROUP_ORDER = ['skill', 'unique', 'implicit', 'rune', 'prefix', 'suffix', 'other'];
const GRANTED_SKILL = {
  cn: { title: '装备自带技能等级', pick: '选择装备自带技能…', min: '最低等级', max: '最高等级', hint: '输入等级后自动启用', mismatch: '与当前装备不匹配', removed: '已清除与新装备不匹配的自带技能条件' },
  tw: { title: '裝備自帶技能等級', pick: '選擇裝備自帶技能…', min: '最低等級', max: '最高等級', hint: '輸入等級後自動啟用', mismatch: '與目前裝備不符', removed: '已清除與新裝備不符的自帶技能條件' },
  en: { title: 'Granted skill level', pick: 'Select a granted skill…', min: 'Min level', max: 'Max level', hint: 'Enter a level to enable', mismatch: 'Not matched to this item', removed: 'Removed granted skill filters that do not match the new item.' },
};

function grantedSkillName(texts, language) {
  return (texts?.[language] || texts?.en || '').replace(/^.*?#\s*/, '').trim();
}

function resolveLiveTier(val, ladder) {
  if (ladder?.foreignUnique) return { status: 'foreign_unique', owners: ladder.foreignOwners || [] };
  if (ladder?.isUniqueRoll) {
    if (val !== null && val !== undefined && Number.isFinite(val) && ladder.maxRoll != null && val > ladder.maxRoll) {
      return { status: 'exceeds_max', val, maxRoll: ladder.maxRoll, combinedMaxRoll: ladder.maxRoll, isUnique: true };
    }
    return {
      status: ladder.fixed ? 'unique_fixed' : 'unique_roll',
      rangeText: ladder.rangeText,
      minRoll: ladder.minRoll,
      maxRoll: ladder.maxRoll,
    };
  }
  if (!ladder?.poolChecked) return { status: 'unchecked' };
  if (!ladder.available) return { status: 'unavailable' };
  const tiers = Array.isArray(ladder.tiers) ? ladder.tiers : [];
  if (val === null || val === undefined || !Number.isFinite(val)) {
    return { status: 'blank', tierCount: ladder.tierCount, t1: tiers[0] || null, maxRoll: ladder.maxRoll, hybridMax: ladder.hybridMax };
  }
  return resolveTierForMinValue(val, ladder);
}

function tierSpan(min, max) {
  return min === max ? String(min) : `${min}–${max}`;
}

function tierTone(tier) {
  if (tier === 1) return 'top';
  if (tier <= 3) return 'high';
  return 'mid';
}

export function setupTradeModal({ api, make, getLang, onNotice, makeInlineCopyButton, onWishlistChange }) {
  const dialog = document.getElementById('trade-dialog');
  const $ = id => document.getElementById(id);

  let meta = null;
  let draft = null;
  let compiled = null;
  let compileSeq = 0;
  let compiledSeq = 0;
  let evaluateSeq = 0;
  let evaluationPending = false;
  let pendingTarget = null;
  let compileTimer = null;
  let searchTimer = null;
  let statSearchSeq = 0;
  let statSearchData = null;
  let statSearchPending = false;
  let statBrowserOpen = false;
  let activeStatCategory = '';
  let activeStatAffixType = '';
  let effectOwner = '';
  let baseBrowserSeq = 0;
  let uniqueSearchTimer = null;
  let uniqueSearchSeq = 0;
  let gemSearchTimer = null;
  const isGemDraft = () => Boolean(draft && (draft.isGem || String(draft.category || '').startsWith('gem')));
  const visibleEquipmentKeys = () => !draft || isGemDraft() ? [] : equipmentKeysFor(draft.category);

  function clearIncompatibleEquipmentFilters() {
    if (!draft?.equipmentFilters) return;
    const allowed = visibleEquipmentKeys();
    for (const key of Object.keys(draft.equipmentFilters)) {
      if (!allowed.includes(key)) delete draft.equipmentFilters[key];
    }
    if (!Object.keys(draft.equipmentFilters).length) delete draft.equipmentFilters;
  }
  let baseBrowserOpen = false;
  let activeBaseSubType = '';
  let baseCatalogData = null;
  let editingWishlistId = null;
  let isDirty = false;
  let isSavingWishlist = false;
  const groupHeaderCounters = new Map();
  const hybridGroupChecks = [];
  const hybridInputs = new WeakMap();

  function syncDirtyUI() {
    const t = ui();
    const dirtyBadge = $('trade-dirty-badge');
    if (dirtyBadge) {
      dirtyBadge.textContent = t.unsavedBadge;
      dirtyBadge.hidden = !(editingWishlistId && isDirty);
    }
    const discardBtn = $('trade-discard-wishlist-btn');
    if (discardBtn) {
      discardBtn.textContent = t.discardChanges;
      discardBtn.hidden = !editingWishlistId;
    }
    const saveBtn = $('trade-save-wishlist-btn');
    if (saveBtn && !isSavingWishlist) {
      saveBtn.textContent = editingWishlistId ? t.updateWishlist : t.addToWishlist;
    }
  }

  function markDirty() {
    if (!editingWishlistId) return;
    if (!isDirty) {
      isDirty = true;
      syncDirtyUI();
    }
  }

  const ui = () => TRADE_UI[getLang?.()] || TRADE_UI.cn;
  const lang = () => getLang?.() || 'tw';
  const market = setupMarketPanel({ $, api, make, lang });

  function readNumericInput(input) {
    if (input.validity.badInput) return 'invalid';
    return input.value === '' ? null : Number(input.value);
  }

  function formatOwnerList(owners) {
    const l = lang();
    const names = (owners ?? []).map(o => o?.[l] || o?.en || String(o)).filter(Boolean);
    if (names.length <= 2) return names.join(' / ');
    return `${names.slice(0, 2).join(' / ')} +${names.length - 2}`;
  }

  function loadSavedRealm() {
    try {
      const r = localStorage.getItem('poe2_trade_realm');
      if (r === 'intl' || r === 'tw' || r === 'cn') return r;
    } catch { /* ignore */ }
    return 'intl';
  }

  function loadSavedLeague(realm) {
    try {
      if (localStorage.getItem(`poe2_trade_league_explicit_${realm}`) !== '1') return null;
      const saved = localStorage.getItem(`poe2_trade_league_${realm}`);
      const leagues = meta?.realms?.[realm]?.leagues;
      return saved && (!leagues?.length || leagues.some(league => league.id === saved)) ? saved : null;
    } catch {
      return null;
    }
  }

  function saveRealmLeague(realm, league, explicit = false) {
    try {
      localStorage.setItem('poe2_trade_realm', realm);
      if (explicit && league) {
        localStorage.setItem(`poe2_trade_league_${realm}`, league);
        localStorage.setItem(`poe2_trade_league_explicit_${realm}`, '1');
      }
    } catch { /* ignore */ }
  }

  async function ensureMeta(refreshLeagues = false) {
    meta = await api('/api/trade/meta' + (refreshLeagues ? '?refreshLeagues=1' : ''));
    return meta;
  }

  function formatStatText(row) {
    const l = lang();
    const effect = row.tierLadder?.uniqueEffect;
    if (effect?.displayTexts?.[l]) return effect.displayTexts[l];
    if (effect && effect.names.en === row.officialTextByLang?.en) return effect.names[l];
    return row.textByLang?.[l]
      || row.officialTextByLang?.[l]
      || row.textByLang?.en
      || row.officialTextByLang?.en
      || row.statId
      || '—';
  }

  function getRowGroup(row) {
    if (row.domain === 'skill') return 'skill';
    if (row.tierLadder?.foreignUnique) {
      return draft?.isUnique ? 'other' : 'other';
    }
    if (draft?.isUnique) {
      if (row.group === 'rune' || row.domain === 'rune' || row.domain === 'augment') return 'rune';
      if (row.group === 'implicit' || row.domain === 'implicit' || row.domain === 'enchant') return 'implicit';
      return 'unique';
    }
    if (GROUP_ORDER.includes(row.group) && row.group !== 'unique') return row.group;
    if (row.domain === 'rune' || row.domain === 'augment') return 'rune';
    if (row.domain === 'implicit' || row.domain === 'enchant') return 'implicit';
    if (row.tierLadder?.available && (row.tierLadder.affixType === 'prefix' || row.tierLadder.affixType === 'suffix')) {
      return row.tierLadder.affixType;
    }
    return 'other';
  }

  function updateGroupCounters() {
    renderAddedDamageSummary();
    if (!draft) return;
    syncSelectedEffects();
    for (const { check, rows } of hybridGroupChecks) {
      check.checked = rows.every(row => row.enabled);
      check.indeterminate = !check.checked && rows.some(row => row.enabled);
    }
    const t = ui();
    const maxPerSide = draft.maxAffixPerSide || (draft.category === 'jewel' ? 2 : 3);
    for (const side of ['prefix', 'suffix']) {
      const counterEl = groupHeaderCounters.get(side);
      if (!counterEl) continue;
      const units = new Set(
        draft.stats
          .filter(r => r.enabled !== false && r.statId && r.matchStatus !== 'unmatched'
            && (r.matchStatus !== 'ambiguous' || r.ambiguityConfirmed)
            && (getRowGroup(r) === side || (r.tierLadder?.additionalAffixMax && r.min > r.tierLadder.maxRoll + (r.tierLadder.hybridMax || 0)))
            && (r.groupRole && r.groupRole !== 'main' ? r.groupRole : (draft.statGroupType || 'and')) === 'and')
          .map(r => r.hybridGroupId || r.rowId),
      );
      const count = units.size;
      const overflow = !draft.isUnique && count > maxPerSide;
      counterEl.textContent = overflow
        ? `${t.slotCounter(count, maxPerSide)} · ${t.slotOverflow}`
        : t.slotCounter(count, maxPerSide);
      counterEl.classList.toggle('is-overflow', overflow);
    }
    const clearForeignBtn = $('trade-clear-foreign');
    if (clearForeignBtn) {
      const foreignCnt = draft.stats.filter(r => r.tierLadder?.foreignUnique).length;
      clearForeignBtn.hidden = foreignCnt === 0;
      clearForeignBtn.textContent = `${t.clearForeign} (${foreignCnt})`;
    }
  }

  function renderHeaderAndLabels() {
    const t = ui();
    $('trade-eyebrow').textContent = t.eyebrow;
    $('trade-title').textContent = t.title;
    $('trade-lbl-realm').textContent = t.realm;
    $('trade-lbl-league').textContent = t.league;
    $('trade-lbl-category').textContent = t.category;
    $('trade-lbl-rarity').textContent = t.rarity;
    const raritySelect = $('trade-rarity');
    raritySelect.replaceChildren(...[
      ['', t.rarityAny], ...Object.entries(t.rarityLabels).map(([value, label]) => [value.toLowerCase(), label]),
      ['nonunique', t.rarityNonunique],
    ].map(([value, label]) => {
      const option = make('option', '', label);
      option.value = value;
      return option;
    }));
    raritySelect.value = draft?.isUnique ? 'unique' : (draft?.rarity || '');
    $('trade-lbl-ilvl').textContent = t.ilvlMin;
    $('trade-lbl-corrupted').textContent = t.corrupted;
    $('trade-lbl-price').textContent = t.priceMax;
    $('trade-lbl-currency').textContent = t.currency;
    $('trade-lbl-mode').textContent = t.matchMode;
    $('trade-lbl-status').textContent = t.statusMode;
    $('trade-affix-heading').textContent = t.affixHeading;
    $('trade-relax-100').textContent = t.relax100;
    $('trade-relax-90').textContent = t.relax90;
    $('trade-relax-80').textContent = t.relax80;
    $('trade-clear-stats').textContent = t.clearAll;
    $('trade-clear-unique').textContent = t.clearUniqueBtn;
    $('trade-open-base-browser').textContent = baseBrowserOpen ? t.baseBrowserClose : t.baseBrowserOpen;
    $('trade-base-filter').placeholder = t.baseFilterPlaceholder;
    $('trade-unique-picker-label').textContent = t.uniquePickerLabel;
    $('trade-unique-search').placeholder = t.uniqueSearchPlaceholder;
    $('trade-stat-search').placeholder = t.searchPlaceholder;
    $('trade-open-stat-browser').textContent = statBrowserOpen ? t.statBrowserClose : t.statBrowserOpen;
    $('trade-stat-browser-title').textContent = t.statBrowserTitle;
    $('trade-stat-available-label').textContent = t.statAvailableOnly;
    renderStatAffixFilters();
    $('trade-close-stat-browser').setAttribute('aria-label', t.statBrowserClose);
    $('trade-preview-heading').textContent = t.previewHeading;
    $('trade-copy-btn').textContent = t.copyBtn;
    const wlLabelIn = $('trade-wishlist-label');
    if (wlLabelIn) wlLabelIn.placeholder = t.wishlistLabelPlaceholder;
    syncDirtyUI();

    const corrSel = $('trade-corrupted');
    if (corrSel.options.length === 3) {
      corrSel.options[0].textContent = t.corrAny;
      corrSel.options[1].textContent = t.corrFalse;
      corrSel.options[2].textContent = t.corrTrue;
    }
    const modeSel = $('trade-mode');
    if (modeSel.options.length === 6) {
      modeSel.options[0].textContent = t.modeAnd;
      modeSel.options[1].textContent = t.modeCount;
      modeSel.options[2].textContent = t.modeIf;
      modeSel.options[3].textContent = t.modeWeight;
      modeSel.options[4].textContent = t.modeWeight2;
      modeSel.options[5].textContent = t.modeNot;
    }
    const sortLbl = $('trade-lbl-sort');
    if (sortLbl) sortLbl.textContent = t.sortLabel;
    const sortSel = $('trade-sort');
    if (sortSel && sortSel.options.length === 3) {
      sortSel.options[0].textContent = t.sortPriceAsc;
      sortSel.options[1].textContent = t.sortPriceDesc;
      sortSel.options[2].textContent = t.sortWeightDesc;
    }
    const wMinLbl = $('trade-lbl-weight-min');
    if (wMinLbl) wMinLbl.textContent = t.weightMinLbl;
    const wMaxLbl = $('trade-lbl-weight-max');
    if (wMaxLbl) wMaxLbl.textContent = t.weightMaxLbl;
    const wFill = $('trade-weight-fill-90');
    if (wFill) wFill.textContent = t.weightFill90;
    const wClear = $('trade-weight-clear-mins');
    if (wClear) wClear.textContent = t.weightClearMins;
    const gemLbl = $('trade-gem-picker-label');
    if (gemLbl) gemLbl.textContent = t.gemPickerLabel;
    const gemSearch = $('trade-gem-search');
    if (gemSearch) gemSearch.placeholder = t.gemSearchPlaceholder;
    const gemClear = $('trade-gem-clear');
    if (gemClear) gemClear.textContent = t.gemClearBtn;
    const gLvl = $('trade-lbl-gem-level');
    if (gLvl) gLvl.textContent = t.gemLevelLbl;
    const gQual = $('trade-lbl-gem-quality');
    if (gQual) gQual.textContent = t.gemQualityLbl;
    const gSock = $('trade-lbl-gem-sockets');
    if (gSock) gSock.textContent = t.gemSocketsLbl;
    const stSel = $('trade-status-opt');
    if (stSel.options.length === 2) {
      stSel.options[0].textContent = t.statusSecurable;
      stSel.options[1].textContent = t.statusAvailable;
    }
  }

  function populateMetaSelects() {
    if (!meta || !draft) return;
    const l = lang();
    const t = ui();

    const realmSel = $('trade-realm');
    realmSel.replaceChildren(...Object.values(meta.realms).map(r => {
      const opt = make('option', '', r.label?.[l] || r.id);
      opt.value = r.id;
      return opt;
    }));
    realmSel.value = draft.realm || 'intl';

    const realmCfg = meta.realms[draft.realm] || meta.realms.intl;
    const realmBadge = $('trade-realm-badge');
    realmBadge.textContent = realmCfg.prefillVerified ? t.verifiedBadge : t.unverifiedBadge;
    realmBadge.className = 'setup-badge ' + (realmCfg.prefillVerified ? 'is-ok' : 'is-warn');

    const leagueSel = $('trade-league');
    const leagues = realmCfg.leagues ?? [{ id: 'Standard', text: 'Standard' }];
    draft.league ||= realmCfg.defaultLeague || 'Standard';
    const hasCurrent = leagues.some(item => item.id === draft.league);
    const leagueItems = hasCurrent ? leagues : [{ id: draft.league, text: `${draft.league} (未在列表)` }, ...leagues];
    leagueSel.replaceChildren(...leagueItems.map(item => {
      const opt = make('option', '', item.text || item.id);
      opt.value = item.id;
      return opt;
    }));
    leagueSel.value = draft.league || realmCfg.defaultLeague || 'Standard';

    const catSel = $('trade-category');
    const blankCat = make('option', '', l === 'en' ? 'Any Category' : '不限类别');
    blankCat.value = '';
    catSel.replaceChildren(blankCat, ...meta.categories.map(c => {
      const opt = make('option', '', `${c.labels?.[l] || c.labels.en} (${c.labels.en})`);
      opt.value = c.id;
      return opt;
    }));
    catSel.value = draft.category || '';
    // Keep category editable even on Unique so user can freely switch from Unique to any Rare category!
    catSel.disabled = false;

    const curSel = $('trade-currency');
    const anyCurOpt = make('option', '', t.anyCurrency);
    anyCurOpt.value = '';
    curSel.replaceChildren(anyCurOpt, ...meta.currencies.map(c => {
      const opt = make('option', '', c.labels?.[l] || c.labels.en);
      opt.value = c.id;
      return opt;
    }));
    curSel.value = (draft.currency && draft.currency !== 'any') ? draft.currency : '';

    $('trade-mapping-meta').textContent = t.mappingMeta(meta.mappingVersion, meta.gamePatch, meta.statCount, meta.rulesVersion);
  }

  function renderItemPills() {
    const pillsEl = $('trade-item-pills');
    if (!pillsEl || !draft) return;
    const t = ui();
    const l = lang();
    const src = draft.source ?? {};
    const pills = [];

    const rarity = draft.isGem || String(draft.category || '').startsWith('gem')
      ? 'GEM'
      : (draft.isUnique ? 'UNIQUE' : (draft.rarity?.toUpperCase() || (src.rarity === 'UNIQUE' ? 'RARE' : src.rarity)));
    if (rarity === 'GEM') {
      const p = make('span', 'trade-meta-pill', t.gemPill);
      p.dataset.rarity = 'gem';
      pills.push(p);
      pillsEl.replaceChildren(...pills);
      return;
    }
    if (rarity && t.rarityLabels[rarity]) {
      const p = make('span', 'trade-meta-pill', t.rarityLabels[rarity]);
      p.dataset.rarity = rarity.toLowerCase();
      pills.push(p);
    }
    if (src.itemLevel) {
      pills.push(make('span', 'trade-meta-pill is-ilvl', `iLvl ${src.itemLevel}`));
    }
    if (src.corrupted) {
      pills.push(make('span', 'trade-meta-pill is-corrupted', t.corruptedPill));
    }

    let scopeText = t.poolScopeNone;
    let scopeCls = 'trade-meta-pill is-pool';
    if (draft.isUnique) {
      const uDisplay = src.names?.[l] || draft.uniqueName || '';
      scopeText = t.poolScopeUnique(uDisplay);
      scopeCls = 'trade-meta-pill is-unique-pool';
    } else if (draft.poolSlugs?.length === 1) {
      if (draft.limitBaseType) scopeText = t.poolScopeBase(draft.poolSlugs[0]);
      else if (draft.lockPoolSlug) scopeText = t.poolScopeLocalOnly(draft.poolSlugs[0]);
      else scopeText = t.poolScopeSingle(draft.poolSlugs[0]);
    } else if (draft.poolSlugs?.length > 1) {
      const catObj = meta?.categories?.find(c => c.id === draft.category);
      const catLabel = catObj?.labels?.[l] || draft.category || '';
      scopeText = t.poolScopeCat(catLabel, draft.poolSlugs.length);
    }
    pills.push(make('span', scopeCls, scopeText));
    pillsEl.replaceChildren(...pills);
  }

  function syncEquipmentPanelState() {
    const t = ui();
    const equipmentPanel = $('trade-equipment-panel');
    if (!equipmentPanel) return;
    const visibleKeys = visibleEquipmentKeys();
    equipmentPanel.dataset.mode = draft?.category?.split('.')[0] || '';
    let activeCount = 0;
    for (const key of equipmentKeys) {
      const f = draft?.equipmentFilters?.[key];
      const hasVal = visibleKeys.includes(key) && (f?.min != null || f?.max != null);
      if (hasVal) activeCount++;
      const card = equipmentPanel.querySelector(`.trade-equipment-field[data-equip-key="${key}"]`);
      if (card) {
        card.hidden = !visibleKeys.includes(key);
        card.classList.toggle('is-active', Boolean(hasVal));
      }
    }
    const badge = $('trade-equipment-badge');
    if (badge) {
      badge.textContent = activeCount > 0 ? t.equipmentActiveCount(activeCount) : t.equipmentBadge;
      badge.classList.toggle('is-has-values', activeCount > 0);
    }
    const clearBtn = $('trade-equipment-clear');
    if (clearBtn) {
      clearBtn.textContent = t.equipmentClearBtn;
      clearBtn.hidden = activeCount === 0;
    }
  }

  function renderEffectPicker() {
    const host = $('trade-unique-effects');
    if (!host) return;
    const info = draft?.isUnique ? meta?.uniqueEffects?.find(item =>
      Object.values(item.names).includes(draft.uniqueName) || item.aliases.includes(draft.uniqueName)) : null;
    const owner = info?.names.en || '';
    if (effectOwner !== owner) {
      effectOwner = owner;
      activeStatCategory = '';
      activeStatAffixType = '';
      $('trade-stat-search').value = '';
      invalidateStatCandidates();
    }
    host.hidden = !info;
    host.replaceChildren();
    if (!info) return;
    const l = lang();
    const row = make('div', 'trade-effect-groups');
    row.append(make('strong', '', { cn: '添加专属效果', tw: '新增專屬效果', en: 'Add unique effects' }[l]));
    for (const group of info.groups) {
      const button = make('button', 'trade-base-sub-pill', group.labels[l] + ' · ' + group.count);
      button.type = 'button';
      button.dataset.effectGroup = group.id;
      button.setAttribute('aria-controls', 'trade-stat-browser');
      button.addEventListener('click', () => {
        activeStatCategory = group.id;
        activeStatAffixType = '';
        $('trade-stat-search').value = '';
        setStatBrowserOpen(true);
      });
      row.append(button);
    }
    host.append(row, make('p', '', info.note[l]));
    syncEffectPicker();
  }

  function syncEffectPicker() {
    for (const button of $('trade-unique-effects')?.querySelectorAll('[data-effect-group]') ?? []) {
      const active = statBrowserOpen && button.dataset.effectGroup === activeStatCategory;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    }
  }

  function syncSelectedEffects() {
    if (!effectOwner) return;
    const enabled = new Set(draft.stats.filter(row => row.enabled).map(row => row.statId));
    for (const button of dialog.querySelectorAll('.trade-effect-option')) {
      const selected = enabled.has(button.dataset.statId);
      button.classList.toggle('is-selected', selected);
      button.querySelector('.trade-domain-badge').textContent = selected
        ? { cn: '✓ 已选', tw: '✓ 已選', en: '✓ Added' }[lang()] : button.dataset.domainLabel;
    }
  }

  function renderEffectText(host, effect) {
    if (!effect) return;
    const l = lang();
    const box = make('div', 'trade-effect-text');
    if (effect.rewards) {
      for (const [i, reward] of effect.rewards.entries()) {
        const line = make('div', 'trade-effect-reward');
        line.append(make('strong', '', (i + 1) + (l === 'en' ? ' pc' : ' 件')), make('span', '', reward[l]));
        box.append(line);
      }
    } else if (effect.description && !effect.inlineDescription) {
      box.textContent = effect.description[l];
    } else return;
    host.append(box);
  }

  function renderItemBanner() {
    if (!draft) return;
    renderEffectPicker();
    const l = lang();
    const t = ui();
    const src = draft.source ?? {};
    const sideLabel = src.side === 'reference'
      ? t.sourceReference
      : (src.side === 'manual' ? t.sourceManual : t.sourceCurrent);
    const gemMode = isGemDraft();
    const catObj = meta?.categories?.find(c => c.id === draft.category);
    const catName = catObj ? (catObj.labels?.[l] || catObj.labels.en) : '';
    const itemName = gemMode
      ? (src.names?.[l] || draft.gemName || catName || t.gemPill)
      : (draft.isUnique
        ? (src.names?.[l] || draft.uniqueName || '—')
        : (src.names?.[l] || src.bases?.[l] || draft.baseName || catName || '—'));
    const baseDisplay = gemMode
      ? (draft.gemName && draft.gemName !== itemName ? draft.gemName : '')
      : (src.bases?.[l] && src.bases?.[l] !== draft.baseName
        ? `${src.bases[l]} (${draft.baseName || ''})`
        : (draft.baseName || ''));

    const summaryParts = [
      sideLabel,
      gemMode ? catName : (src.slotKey || ''),
      !gemMode && baseDisplay && baseDisplay !== itemName && itemName === src.bases?.[l] ? '' : itemName,
      baseDisplay && baseDisplay !== itemName ? baseDisplay : '',
    ].filter(Boolean);
    const summaryEl = $('trade-item-summary');
    summaryEl.textContent = summaryParts.filter((part, idx) => idx === 0 || part !== summaryParts[idx - 1]).join(' · ');
    const summaryEn = gemMode
      ? (draft.gemName || '')
      : (draft.isUnique ? (draft.uniqueName || draft.baseName || '') : (draft.baseName || ''));
    const copySlot = $('trade-item-copy-slot');
    if (summaryEn) {
      summaryEl.dataset.enOriginal = summaryEn;
      summaryEl.dataset.enCopyable = '1';
      summaryEl.dataset.enAlways = '1';
      if (copySlot) {
        const copyBtn = makeInlineCopyButton?.(summaryEn);
        copySlot.replaceChildren(...(copyBtn ? [copyBtn] : []));
      }
    } else {
      delete summaryEl.dataset.enOriginal;
      delete summaryEl.dataset.enCopyable;
      delete summaryEl.dataset.enAlways;
      if (copySlot) copySlot.replaceChildren();
    }

    renderItemPills();

    const keys = visibleEquipmentKeys();
    const equipmentMode = draft.category?.split('.')[0];
    $('trade-equipment-panel').hidden = !keys.length;
    $('trade-equipment-heading').textContent = equipmentMode === 'weapon' ? t.weaponHeading : equipmentMode === 'armour' ? t.defenceHeading : t.equipmentHeading;
    $('trade-equipment-hint').textContent = [
      equipmentMode === 'weapon' ? t.weaponHint : equipmentMode === 'armour' ? t.defenceHint : t.equipmentHint,
      keys.includes('total_augment_sockets') ? t.socketsHint : '',
    ].filter(Boolean).join(' ');
    for (const [key, label] of Object.entries(t.equipmentFilters)) {
      $(`trade-lbl-${key}`).textContent = label;
      for (const bound of ['min', 'max']) {
        const input = $(`trade-${key}-${bound}`);
        const boundLabel = bound === 'min' ? t.minPlaceholder : t.maxPlaceholder;
        input.value = draft.equipmentFilters?.[key]?.[bound] ?? '';
        input.placeholder = boundLabel;
        input.setAttribute('aria-label', `${label} ${boundLabel}`);
      }
    }
    syncEquipmentPanelState();

    // Toggle gem-specific vs gear-specific UI panels cleanly
    const gemPanel = $('trade-gem-panel');
    if (gemPanel) gemPanel.hidden = !gemMode;
    const ilvlField = $('trade-ilvl-field');
    if (ilvlField) ilvlField.hidden = gemMode;
    $('trade-rarity-field').hidden = gemMode;
    $('trade-rarity').value = draft.isUnique ? 'unique' : (draft.rarity || '');
    const subbar = $('trade-subbar');
    if (subbar) subbar.hidden = gemMode;
    const uniqueWrap = $('trade-unique-picker-wrap');
    if (uniqueWrap) uniqueWrap.hidden = gemMode;
    const affixSec = $('trade-affix-section');
    if (affixSec) affixSec.hidden = gemMode;
    if (gemMode) {
      if (baseBrowserOpen) setBaseBrowserOpen(false);
      if (statBrowserOpen) setStatBrowserOpen(false);
      const gemSearchIn = $('trade-gem-search');
      if (gemSearchIn && document.activeElement !== gemSearchIn) {
        gemSearchIn.value = draft.gemName
          ? (src.names?.[l] && src.names[l] !== draft.gemName ? `${src.names[l]} (${draft.gemName})` : draft.gemName)
          : '';
      }
      const gemClearBtn = $('trade-gem-clear');
      if (gemClearBtn) gemClearBtn.hidden = !draft.gemName;
      $('trade-gem-level-min').value = draft.gemLevelMin ?? '';
      $('trade-gem-level-max').value = draft.gemLevelMax ?? '';
      $('trade-gem-quality-min').value = draft.gemQualityMin ?? '';
      $('trade-gem-quality-max').value = draft.gemQualityMax ?? '';
      $('trade-gem-sockets-min').value = draft.gemSocketsMin ?? '';
    }

    const baseCheck = $('trade-limit-base');
    const baseWrap = $('trade-limit-base-wrap');
    const clearUniqueBtn = $('trade-clear-unique');
    if (gemMode) {
      baseWrap.hidden = true;
      clearUniqueBtn.hidden = true;
    } else if (draft.isUnique) {
      baseWrap.hidden = false;
      baseCheck.checked = true;
      baseCheck.disabled = true;
      $('trade-limit-base-label').textContent = `${t.uniqueLocked}：${src.names?.[l] || draft.uniqueName || ''} (${draft.baseName || ''})`;
      clearUniqueBtn.hidden = false;
    } else if (draft.baseName) {
      baseWrap.hidden = false;
      baseCheck.disabled = false;
      baseCheck.checked = Boolean(draft.limitBaseType);
      $('trade-limit-base-label').textContent = `${t.limitBase}：${baseDisplay}`;
      clearUniqueBtn.hidden = true;
    } else {
      baseWrap.hidden = true;
      clearUniqueBtn.hidden = true;
    }

    $('trade-ilvl').value = draft.minIlvl ?? '';
    $('trade-corrupted').value = draft.corrupted ?? 'any';
    $('trade-price').value = draft.priceMax ?? '';
    const mode = draft.statGroupType || 'and';
    $('trade-mode').value = mode;
    $('trade-count-wrap').hidden = gemMode || mode !== 'count';
    $('trade-count-min').value = draft.countMin ?? '';
    const countMaxIn = $('trade-count-max');
    if (countMaxIn) countMaxIn.value = draft.countMax ?? '';
    const sortSel = $('trade-sort');
    if (sortSel) sortSel.value = draft.sort || 'price_asc';
    const isWeighted = !gemMode && (mode === 'weight' || mode === 'weight2');
    const weightBar = $('trade-weight-bar');
    if (weightBar) {
      weightBar.hidden = !isWeighted;
      if (isWeighted) {
        $('trade-weight-badge').textContent = t.weightBadge(mode === 'weight2');
        $('trade-weight-min').value = draft.weightMin ?? '';
        $('trade-weight-max').value = draft.weightMax ?? '';
        $('trade-weight-hint').textContent = mode === 'weight2' ? t.weightHintV2 : t.weightHintV1;
        updateWeightBarEstimate();
      }
    }
    $('trade-status-opt').value = draft.statusOption || 'securable';
  }

  function computeEstimatedWeightSum() {
    if (!draft) return 0;
    const mode = draft.statGroupType || 'and';
    if (mode !== 'weight' && mode !== 'weight2') return 0;
    const damageTotals = new Map();
    for (const row of summarizeAddedDamage(draft).rows) {
      if (row.actualValues?.length !== 2 || !row.actualValues.every(Number.isFinite)) continue;
      const average = (row.actualValues[0] + row.actualValues[1]) / 2;
      damageTotals.set(row.statId, (damageTotals.get(row.statId) || 0) + average);
    }
    let sum = 0;
    for (const row of draft.stats) {
      if (!row || row.enabled === false || !row.statId || row.matchStatus === 'unmatched'
        || (row.matchStatus === 'ambiguous' && !row.ambiguityConfirmed)) continue;
      if (row.groupRole === 'and' || row.groupRole === 'if' || row.groupRole === 'not') continue;
      const w = (row.weight !== null && row.weight !== undefined && row.weight !== '') ? Number(row.weight) : 1;
      if (!Number.isFinite(w)) continue;
      const baseVal = (row.min !== null && row.min !== undefined && row.min !== '' && Number.isFinite(Number(row.min)))
        ? Number(row.min)
        : (damageTotals.get(row.statId) ?? (row.actualValues?.length === 1 ? Number(row.actualValues[0]) : 0));
      if (Number.isFinite(baseVal)) sum += baseVal * w;
    }
    return Math.round(sum * 100) / 100;
  }

  function updateWeightBarEstimate() {
    const estEl = $('trade-weight-est');
    const fillBtn = $('trade-weight-fill-90');
    if (!estEl) return;
    const est = computeEstimatedWeightSum();
    estEl.textContent = ui().weightEst(est);
    if (fillBtn) fillBtn.disabled = !(est > 0);
  }

  function updateRowLiveUi(row, refs) {
    const t = ui();
    const ladder = row.tierLadder;
    const liveVal = row.min !== null && row.min !== undefined && row.min !== '' ? Number(row.min) : null;
    const res = resolveLiveTier(liveVal, ladder);
    // A chip records intent that cannot be recovered from an overlapping minimum.
    const picked = res.matches?.find(tr => tr.tier === row.selectedTier && (tr.min ?? tr.max) === liveVal);
    if (!picked) delete row.selectedTier;
    const displayed = picked ? [picked] : (res.matches ?? []);

    refs.rowEl.classList.remove('is-over-cap', 'is-unavailable', 'is-hybrid-stack', 'is-foreign-unique');
    refs.badgeSlot.replaceChildren();
    refs.ladderHintEl.textContent = '';
    refs.ladderHintEl.className = 'trade-ladder-hint';
    refs.ladderHintEl.hidden = true;
    for (const chip of refs.chipsWrap?.querySelectorAll('.trade-tier-chip') ?? []) {
      chip.classList.toggle('is-active', displayed.some(tr => tr.tier === Number(chip.dataset.tier)));
    }

    if (row.domain === 'skill') {
      if (ladder?.poolChecked && !ladder.available) {
        refs.badgeSlot.append(make('span', 'trade-live-badge is-unavailable', GRANTED_SKILL[lang()].mismatch));
      } else if (ladder?.maxRoll != null) {
        const range = ladder.minRoll === ladder.maxRoll ? ladder.maxRoll : `${ladder.minRoll}–${ladder.maxRoll}`;
        refs.badgeSlot.append(make('span', 'trade-live-badge', 'Lv ' + range));
      }
      return;
    }

    if (res.status === 'foreign_unique') {
      const owners = formatOwnerList(res.owners);
      refs.rowEl.classList.add('is-foreign-unique');
      refs.badgeSlot.append(make('span', 'trade-live-badge is-foreign-unique', t.foreignUniqueBadge(owners || '—')));
      refs.ladderHintEl.textContent = t.foreignUniqueHint(owners || '—');
      refs.ladderHintEl.classList.add('is-muted-hint');
      refs.ladderHintEl.hidden = false;
      return;
    }

    if (res.status === 'unavailable') {
      refs.rowEl.classList.add('is-unavailable');
      const b = make('span', 'trade-live-badge is-question', t.unavailableBadge);
      b.title = t.unavailableHint;
      refs.badgeSlot.append(b);
      refs.ladderHintEl.textContent = t.unavailableHint;
      refs.ladderHintEl.classList.add('is-warn');
      refs.ladderHintEl.hidden = false;
      return;
    }

    if (res.status === 'exceeds_max') {
      refs.rowEl.classList.add('is-over-cap');
      const b = make('span', 'trade-live-badge is-question', t.overCapBadge(res.combinedMaxRoll));
      b.title = t.overCapHint(res.val, res.combinedMaxRoll, res.maxRoll, res.isUnique);
      refs.badgeSlot.append(b);
      if (res.maxRoll != null) {
        const fixBtn = make('button', 'trade-fix-cap-btn', t.setCapBtn(res.maxRoll, res.isUnique));
        fixBtn.type = 'button';
        fixBtn.addEventListener('click', () => {
          row.min = res.maxRoll;
          refs.minIn.value = String(res.maxRoll);
          updateRowLiveUi(row, refs);
          scheduleCompile();
        });
        refs.badgeSlot.append(fixBtn);
      }
      refs.ladderHintEl.textContent = t.overCapHint(res.val, res.combinedMaxRoll, res.maxRoll, res.isUnique);
      refs.ladderHintEl.classList.add('is-warn');
      refs.ladderHintEl.hidden = false;
      return;
    }

    if (ladder?.uniqueEffect) {
      const { group, tags } = ladder.uniqueEffect;
      refs.badgeSlot.append(make('span', 'trade-unique-badge', [group.labels[lang()], tags?.[lang()]].filter(Boolean).join(' · ')));
      return;
    }
    if (res.status === 'unique_roll') {
      refs.badgeSlot.append(make('span', 'trade-unique-badge', res.rangeText ? t.uniqueRollBadge(res.rangeText) : t.uniqueBadge));
      if (res.rangeText && res.maxRoll != null) {
        refs.ladderHintEl.textContent = t.uniqueRollHint(res.rangeText, res.maxRoll);
        refs.ladderHintEl.hidden = false;
      }
      return;
    }

    if (res.status === 'unique_fixed') {
      refs.badgeSlot.append(make('span', 'trade-unique-badge is-fixed', t.uniqueFixedBadge));
      return;
    }

    if (draft?.isUnique && getRowGroup(row) === 'unique') {
      refs.badgeSlot.append(make('span', 'trade-unique-badge', t.uniqueBadge));
      return;
    }

    if (row.matchMethod === 'affix-total' && ladder?.additionalAffixMax) {
      refs.badgeSlot.append(make('span', 'trade-live-badge is-hybrid', t.bothSides(ladder.combinedMaxRoll)));
      refs.ladderHintEl.textContent = t.sharedStat;
      refs.ladderHintEl.hidden = false;
      return;
    }
    if (res.status === 'hybrid_stack') {
      refs.rowEl.classList.add('is-hybrid-stack');
      const shared = ladder.additionalAffixMax > 0;
      refs.badgeSlot.append(make('span', 'trade-live-badge is-hybrid', shared ? t.bothSides(res.combinedMaxRoll) : t.hybridBadge(res.maxRoll)));
      refs.ladderHintEl.textContent = shared ? t.sharedStat : t.hybridHint(res.maxRoll, res.combinedMaxRoll);
      refs.ladderHintEl.classList.add('is-hybrid');
      refs.ladderHintEl.hidden = false;
      return;
    }

    if (res.status === 'tier' || res.status === 'overlap') {
      const label = displayed.map(tr => 'T' + tr.tier).join(' / ');
      const tierText = row.hybridGroupId ? t.hybridSearchTier(label) : label;
      const tierBadge = make('span', 'affix-tier trade-live-tier-pill', tierText);
      tierBadge.dataset.tierTone = displayed.length > 1 ? 'mid' : tierTone(displayed[0].tier);
      refs.badgeSlot.append(tierBadge);
      if (displayed.length > 1) {
        const value = ladder.isRangeMod ? `${t.averageRoll} ${liveVal}` : liveVal;
        const span = tierSpan(res.overlapMin, res.overlapMax);
        refs.ladderHintEl.textContent = t.overlapHint(value, span);
        tierBadge.title = res.matches.map(tr => t.tierHint(tr, res.maxRoll, res.hybridMax)).join('\n');
      } else {
        const hint = t.tierHint(displayed[0], res.maxRoll, res.hybridMax);
        const others = res.matches.filter(tr => tr !== displayed[0]).map(tr => 'T' + tr.tier);
        refs.ladderHintEl.textContent = others.length ? hint + ' · ' + t.tierOverlap(others.join(' / ')) : hint;
      }
      refs.ladderHintEl.hidden = false;
      return;
    }

    if (res.status === 'blank' && res.t1) {
      if (row.tierLabel && !row.hybridGroupId) {
        const staticTier = make('span', 'affix-tier is-muted-tier', row.tierLabel);
        staticTier.dataset.tierTone = 'mid';
        refs.badgeSlot.append(staticTier);
      }
      refs.ladderHintEl.textContent = t.blankGuide(res.tierCount, res.t1, res.maxRoll, res.hybridMax);
      refs.ladderHintEl.hidden = false;
      return;
    }

    if (row.tierLabel && !row.hybridGroupId) {
      const staticTier = make('span', 'affix-tier', row.tierLabel);
      staticTier.dataset.tierTone = row.tier ? tierTone(row.tier) : 'mid';
      refs.badgeSlot.append(staticTier);
    }
  }

  function buildStatRowElement(row) {
    const l = lang();
    const t = ui();
    const domLabels = meta?.domainLabels ?? {};
    const groupKey = getRowGroup(row);

    const el = make('div', 'trade-stat-row');
    el.dataset.rowId = row.rowId;
    el.dataset.status = row.matchStatus || 'matched';
    el.dataset.group = groupKey;
    if (!row.enabled) el.classList.add('is-disabled');

    const check = make('input', 'trade-stat-check');
    check.type = 'checkbox';
    check.checked = Boolean(row.enabled);
    check.addEventListener('change', () => {
      row.enabled = check.checked;
      el.classList.toggle('is-disabled', !row.enabled);
      updateGroupCounters();
      updateWeightBarEstimate();
      scheduleCompile();
    });

    const body = make('div', 'trade-stat-body');
    const lineTop = make('div', 'trade-stat-top');

    const shownTags = new Set();
    for (const tk of (row.tagKeys ?? [])) {
      if (tk === 'implicit' && groupKey === 'implicit') continue;
      if (t.tagLabels[tk] && !shownTags.has(tk)) {
        shownTags.add(tk);
        const tagEl = make('span', 'affix-tag', affixTagLabel(t.tagLabels[tk], tk, row.origin, l));
        tagEl.dataset.tagKey = tk;
        lineTop.append(tagEl);
      }
    }
    if (!shownTags.size && row.domain && !['explicit'].includes(row.domain)) {
      const domText = domLabels[row.domain]?.[l] || row.domain;
      const domBadge = make('span', 'trade-domain-badge', domText);
      domBadge.dataset.domain = row.domain;
      lineTop.append(domBadge);
    }

    const badgeSlot = make('span', 'trade-live-badge-slot');
    lineTop.append(badgeSlot);
    const statTextStr = row.domain === 'skill' && row.officialTextByLang
      ? grantedSkillName(row.officialTextByLang, l) : formatStatText(row);
    const statTextEl = make('span', 'trade-stat-text', statTextStr);
    const statEn = row.officialTextByLang?.en || row.textByLang?.en || row.text || '';
    if (statEn && statEn !== statTextStr) {
      statTextEl.dataset.enOriginal = statEn;
      statTextEl.dataset.enCopyable = '1';
    }
    lineTop.append(statTextEl);
    body.append(lineTop);
    renderEffectText(body, row.tierLadder?.uniqueEffect);

    const ladderHintEl = make('div', 'trade-ladder-hint');
    ladderHintEl.hidden = true;
    body.append(ladderHintEl);

    const subParts = [];
    if (row.actualValues?.length) {
      if (row.tierLadder?.isRangeMod && row.tierLabel && !row.hybridGroupId) subParts.push(t.hybridSourceTier(row.tierLabel));
      subParts.push(`${t.actualValue}: ${row.actualValues.join(' – ')}`);
    } else if (row.domain === 'skill') {
      subParts.push(GRANTED_SKILL[l].hint);
    } else if (row.group !== 'custom' && !row.defaultOnUnique && !row.tierLadder?.uniqueEffect) {
      subParts.push(t.noActualValue);
    }
    if (row.officialTextByLang?.en && row.officialTextByLang.en !== formatStatText(row)) {
      subParts.push(`Trade2: ${row.officialTextByLang.en}`);
    }
    if (subParts.length) body.append(make('div', 'trade-stat-sub', subParts.join(' · ')));

    let chipsWrap = null;
    if (row.matchMethod !== 'affix-total' && row.tierLadder?.poolChecked && row.tierLadder?.available && !row.tierLadder?.isUniqueRoll && row.tierLadder.tiers?.length > 1) {
      const details = make('details', 'trade-ladder-drawer');
      const summary = make('summary', '', t.ladderToggle(row.tierLadder.tiers.length));
      chipsWrap = make('div', 'trade-tier-chips');
      for (const tr of row.tierLadder.tiers) {
        const average = row.tierLadder.isRangeMod && Number.isFinite(tr.min) && Number.isFinite(tr.max)
          ? ` · ${t.averageRoll} ${tierSpan(tr.min, tr.max)}` : '';
        const chip = make('button', 'trade-tier-chip', `T${tr.tier}: ${tr.rangeText}${average} (iLvl ${tr.ilvlReq})`);
        chip.type = 'button';
        chip.dataset.tier = String(tr.tier);
        chip.dataset.tierTone = tierTone(tr.tier);
        chip.addEventListener('click', () => {
          const val = tr.min ?? tr.max;
          if (val != null) {
            const peers = row.hybridGroupId && row.tierLadder.hybridSeries
              ? draft.stats.filter(r => r.hybridGroupId === row.hybridGroupId && r.affixLinkKey === row.affixLinkKey
                && r.tierLadder?.hybridSeries && (r.enabled || r === row))
              : [row];
            for (const peer of peers) {
              const tier = peer.tierLadder.tiers.find(t => t.tier === tr.tier);
              const value = tier?.min ?? tier?.max;
              const inputs = peer === row ? refs : hybridInputs.get(peer);
              if (value == null || !inputs) continue;
              peer.min = value;
              peer.selectedTier = tier.tier;
              inputs.minIn.value = String(value);
              if (!peer.enabled) {
                peer.enabled = true;
                check.checked = true;
                el.classList.remove('is-disabled');
              }
              updateRowLiveUi(peer, inputs);
            }
            updateGroupCounters();
            updateWeightBarEstimate();
            scheduleCompile();
          }
        });
        chipsWrap.append(chip);
      }
      details.append(summary, chipsWrap);
      body.append(details);
    }

    if (row.matchStatus === 'ambiguous' && row.candidates?.length > 1) {
      const ambWrap = make('div', 'trade-ambiguous-wrap');
      ambWrap.append(make('span', '', t.ambiguousPick));
      const sel = make('select', 'trade-ambiguous-select');
      const placeholder = make('option', '', t.ambiguousPick);
      placeholder.value = '';
      placeholder.disabled = true;
      sel.append(placeholder);
      const labels = row.candidates.map(c => `[${c.domain}] ${c.texts?.[l] || c.texts?.en} (${c.texts?.en})`);
      for (const [i, c] of row.candidates.entries()) {
        const label = labels[i];
        const opt = make('option', '', labels.indexOf(label) === labels.lastIndexOf(label) ? label : `${label} · ${c.id}`);
        opt.value = c.id;
        sel.append(opt);
      }
      sel.value = row.ambiguityConfirmed ? row.statId : '';
      sel.addEventListener('change', async () => {
        const chosen = row.candidates.find(c => c.id === sel.value);
        if (chosen) {
          row.statId = chosen.id;
          row.domain = chosen.domain;
          row.officialTextByLang = chosen.texts;
          row.ambiguityConfirmed = true;
          row.matchStatus = 'matched';
          row.reason = null;
          await reevaluateDraftStats();
        }
      });
      ambWrap.append(sel);
      body.append(ambWrap);
    } else if (row.reason && row.matchStatus === 'unmatched' && !row.defaultOnUnique) {
      body.append(make('div', 'trade-stat-warn', row.reason));
    }

    const bounds = make('div', 'trade-stat-bounds');

    // Per-row role toggle pill: Follow Main / Mandatory AND / Conditional IF / Exclude NOT
    const mainMode = draft?.statGroupType || 'and';
    const rowRole = row.groupRole === 'and' || row.groupRole === 'if' || row.groupRole === 'not' ? row.groupRole : 'main';
    const effectiveRowGroup = rowRole === 'main' ? mainMode : rowRole;
    const isWeightedRow = effectiveRowGroup === 'weight' || effectiveRowGroup === 'weight2';

    const roleBtn = make('button', 'trade-role-pill');
    roleBtn.type = 'button';
    roleBtn.dataset.role = effectiveRowGroup;
    roleBtn.dataset.custom = rowRole !== 'main' ? '1' : '0';
    roleBtn.title = t.roleCycleTip;
    roleBtn.textContent = rowRole === 'and'
      ? t.roleAnd
      : (rowRole === 'if' ? t.roleIf : (rowRole === 'not' ? t.roleNot : t.roleMain(mainMode)));
    roleBtn.addEventListener('click', () => {
      const m = draft?.statGroupType || 'and';
      const cur = row.groupRole === 'and' || row.groupRole === 'if' || row.groupRole === 'not' ? row.groupRole : 'main';
      // Cycle through meaningful roles without duplicating the current main mode
      const order = ['main'];
      if (m !== 'and') order.push('and');
      if (m !== 'if') order.push('if');
      if (m !== 'not') order.push('not');
      const next = order[(order.indexOf(cur) + 1) % order.length];
      row.groupRole = next;
      renderStatsList();
      updateWeightBarEstimate();
      scheduleCompile();
    });

    let weightWrap = null;
    if (isWeightedRow) {
      weightWrap = make('label', 'trade-weight-inline');
      weightWrap.append(make('span', 'trade-weight-x', '×'));
      const weightIn = make('input', 'trade-weight-input');
      weightIn.type = 'number';
      weightIn.step = 'any';
      weightIn.placeholder = t.weightPlaceholder;
      weightIn.value = row.weight ?? 1;
      weightIn.addEventListener('input', () => {
        row.weight = readNumericInput(weightIn);
        if (weightIn.value !== '' && !row.enabled && !row.tierLadder?.foreignUnique && row.matchStatus !== 'unmatched') {
          row.enabled = true;
          check.checked = true;
          el.classList.remove('is-disabled');
          updateGroupCounters();
        }
        updateWeightBarEstimate();
        scheduleCompile();
      });
      weightWrap.append(weightIn);
    }

    const isFixedOption = Boolean(row.isFixedOption || (row.statId?.includes('|') && !(row.officialTextByLang?.en || '').includes('#')));
    const minIn = make('input', 'trade-num-input');
    minIn.type = 'number';
    minIn.step = 'any';
    minIn.placeholder = t.minPlaceholder;
    minIn.value = row.min ?? '';

    const maxIn = make('input', 'trade-num-input');
    maxIn.type = 'number';
    maxIn.step = 'any';
    maxIn.placeholder = t.maxPlaceholder;
    maxIn.value = row.max ?? '';
    if (row.domain === 'skill') {
      for (const [field, key] of [[minIn, 'min'], [maxIn, 'max']]) {
        field.min = '1';
        field.step = '1';
        field.placeholder = GRANTED_SKILL[l][key];
        field.setAttribute('aria-label', statTextStr + ' · ' + field.placeholder);
      }
    }

    const delBtn = make('button', 'button icon-button trade-del-btn', '×');
    delBtn.type = 'button';
    delBtn.addEventListener('click', () => {
      draft.stats = draft.stats.filter(item => item.rowId !== row.rowId);
      renderStatsList();
      updateWeightBarEstimate();
      scheduleCompile();
    });

    const refs = { rowEl: el, badgeSlot, ladderHintEl, minIn, maxIn, chipsWrap };
    if (row.hybridGroupId) hybridInputs.set(row, refs);
    minIn.addEventListener('input', () => {
      delete row.selectedTier;
      row.min = readNumericInput(minIn);
      if (row.tierLadder?.additionalAffixMax) updateGroupCounters();
      // Typing a roll value into an unchecked non-foreign row auto-enables it for convenience
      if (minIn.value !== '' && !row.enabled && !row.tierLadder?.foreignUnique && row.matchStatus !== 'unmatched') {
        row.enabled = true;
        check.checked = true;
        el.classList.remove('is-disabled');
        updateGroupCounters();
      }
      updateRowLiveUi(row, refs);
      updateWeightBarEstimate();
      scheduleCompile();
    });
    maxIn.addEventListener('input', () => {
      row.max = readNumericInput(maxIn);
      if (maxIn.value !== '' && !row.enabled && !row.tierLadder?.foreignUnique && row.matchStatus !== 'unmatched') {
        row.enabled = true;
        check.checked = true;
        el.classList.remove('is-disabled');
        updateGroupCounters();
      }
      scheduleCompile();
    });

    updateRowLiveUi(row, refs);
    bounds.append(roleBtn);
    if (weightWrap) bounds.append(weightWrap);
    if (isFixedOption) {
      const kind = row.tierLadder?.uniqueEffect
        ? { cn: '可选效果', tw: '可選效果', en: 'Variant' }[l]
        : { cn: '固定选项', tw: '固定選項', en: 'Fixed' }[l];
      bounds.append(make('span', 'trade-fixed-opt-pill', kind), delBtn);
    } else {
      bounds.append(minIn, make('span', 'trade-dash', '–'), maxIn, delBtn);
    }
    el.append(check, body, bounds);
    return el;
  }

  function buildHybridGroup({ hybridGroupId, rows }) {
    const t = ui();
    const group = make('div', 'trade-hybrid-group');
    group.dataset.hybridGroupId = hybridGroupId;
    const head = make('div', 'trade-hybrid-head');
    const label = make('label', 'trade-hybrid-label');
    const check = make('input', 'trade-stat-check');
    check.type = 'checkbox';
    check.setAttribute('aria-label', t.hybridToggle);
    hybridGroupChecks.push({ check, rows });
    check.addEventListener('change', () => {
      for (const row of rows) row.enabled = check.checked;
      renderStatsList();
      updateWeightBarEstimate();
      scheduleCompile();
    });
    const title = t.hybridGroup[getRowGroup(rows[0])] || t.hybridGroup.other;
    label.append(check, make('strong', '', title));
    if (rows[0].tierLabel) label.append(make('span', 'affix-tier', t.hybridSourceTier(rows[0].tierLabel)));
    const remove = make('button', 'button icon-button trade-del-btn', '×');
    remove.type = 'button';
    remove.title = t.hybridDelete;
    remove.setAttribute('aria-label', t.hybridDelete);
    remove.addEventListener('click', () => {
      draft.stats = draft.stats.filter(row => !rows.includes(row));
      renderStatsList();
      updateWeightBarEstimate();
      scheduleCompile();
    });
    head.append(label, remove);
    group.append(head, make('p', 'trade-hybrid-hint', t.hybridSearchHint), ...rows.map(buildStatRowElement));
    return group;
  }

  function renderAddedDamageSummary() {
    const panel = $('trade-added-damage');
    const summary = summarizeAddedDamage(draft || {});
    panel.hidden = !summary.rows.length || isGemDraft();
    const t = ui();
    const fmt = value => Number(value.toFixed(6)).toLocaleString(lang() === 'en' ? 'en-US' : 'zh-CN', { maximumFractionDigits: 6 });
    $('trade-added-damage-summary').textContent = summary.average == null
      ? t.addedDamageUnknown(summary.rows.length)
      : t.addedDamageSummary(fmt(summary.min), fmt(summary.max), fmt(summary.average));
    $('trade-added-damage-hint').textContent = t.addedDamageHint;
    $('trade-added-damage-sum').textContent = t.addedDamageSum;
  }

  function grantedSkillOptions() {
    if (!draft || draft.isUnique || isGemDraft()) return [];
    const catalog = meta?.grantedSkills;
    return (draft.limitBaseType && draft.baseName
      ? catalog?.byBase?.[draft.baseName] : catalog?.byCategory?.[draft.category]) ?? [];
  }

  // Only run on a target change. Loading a wishlist or re-evaluating a row
  // should not replace a player's manually specified skill filters.
  function syncGrantedSkillsForTarget(templates = null) {
    const grants = grantedSkillOptions();
    const allowed = new Set(grants.map(skill => skill.id));
    const locked = draft.limitBaseType && draft.baseName;
    let removed = false;
    draft.stats = draft.stats.filter(row => {
      if (row.domain !== 'skill') return true;
      if (templates ? templates.includes(row) : allowed.has(row.statId) || (!locked && !draft.category)) return true;
      if (row.enabled) removed = true;
      return false;
    });
    if (removed) onNotice?.(GRANTED_SKILL[lang()].removed);
    if (!locked || grants.length !== 1 || draft.stats.some(row => row.statId === grants[0].id)) return;
    const [skill] = grants;
    draft.stats.push({
      rowId: 'grant_' + crypto.randomUUID(), statId: skill.id, domain: 'skill', group: 'skill',
      enabled: false, matchStatus: 'matched', groupRole: 'main', min: null, max: null, weight: 1,
      actualValues: [], textByLang: skill.texts, officialTextByLang: skill.texts,
    });
  }

  function grantPicker(options) {
    const labels = GRANTED_SKILL[lang()];
    const select = make('select', 'trade-grant-select');
    select.setAttribute('aria-label', labels.title);
    const placeholder = make('option', '', labels.pick);
    placeholder.value = '';
    select.append(placeholder);
    for (const skill of options) {
      const option = make('option', '', grantedSkillName(skill.texts, lang()));
      option.value = skill.id;
      select.append(option);
    }
    select.addEventListener('change', () => {
      const skill = options.find(item => item.id === select.value);
      if (skill) addStatOption(skill);
    });
    return select;
  }

  function renderStatsList() {
    const listEl = $('trade-stats-list');
    if (!draft) return;
    const t = ui();
    groupHeaderCounters.clear();
    hybridGroupChecks.length = 0;

    const grants = grantedSkillOptions();
    if (!draft.stats.length && !grants.length) {
      listEl.replaceChildren(make('p', 'trade-empty-stats', t.emptyStatsHint));
      updateGroupCounters();
      return;
    }

    const buckets = new Map(GROUP_ORDER.map(g => [g, []]));
    for (const row of draft.stats) {
      const g = getRowGroup(row);
      buckets.get(g).push(row);
    }

    const sections = [];
    for (const g of GROUP_ORDER) {
      const rows = buckets.get(g);
      const skills = g === 'skill' ? grants.filter(skill => !rows.some(row => row.statId === skill.id)) : [];
      if (!rows.length && !skills.length) continue;

      const sec = make('div', 'trade-group-card');
      sec.dataset.group = g;

      const head = make('div', 'trade-group-head');
      const titleWrap = make('div', 'trade-group-title-wrap');
      titleWrap.append(make('span', 'trade-group-dot'), make('strong', 'trade-group-title',
        g === 'skill' ? GRANTED_SKILL[lang()].title : t.groups[g] || g));
      head.append(titleWrap);

      if (skills.length) {
        head.append(grantPicker(skills));
      } else if (g === 'prefix' || g === 'suffix') {
        const counter = make('span', 'trade-slot-counter');
        groupHeaderCounters.set(g, counter);
        head.append(counter);
      } else {
        head.append(make('span', 'trade-group-count', `${rows.length}`));
      }

      const body = make('div', 'trade-group-rows');
      body.replaceChildren(...groupTradeStats(rows).map(group => group.hybridGroupId
        ? buildHybridGroup(group) : buildStatRowElement(group.rows[0])));
      sec.append(head, body);
      sections.push(sec);
    }

    listEl.replaceChildren(...sections);
    updateGroupCounters();
  }

  let activeHoverTarget = null;
  let flashClearTimer = null;

  function resolveIssueTarget(item) {
    const listEl = $('trade-stats-list');
    if (!listEl || !item) return null;
    if (item.rowId) {
      for (const el of listEl.querySelectorAll('.trade-stat-row')) {
        if (el.dataset.rowId === item.rowId) return el;
      }
    }
    if (item.code === 'prefix_overflow') return listEl.querySelector('.trade-group-card[data-group="prefix"]');
    if (item.code === 'suffix_overflow') return listEl.querySelector('.trade-group-card[data-group="suffix"]');
    return null;
  }

  function clearIssueHover() {
    if (activeHoverTarget) {
      activeHoverTarget.classList.remove('is-issue-hovered');
      activeHoverTarget = null;
    }
  }

  function jumpAndFlashIssue(item) {
    const target = resolveIssueTarget(item);
    if (!target) return;
    clearIssueHover();
    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    for (const prev of $('trade-stats-list').querySelectorAll('.is-issue-flash')) {
      prev.classList.remove('is-issue-flash');
    }
    // Force reflow so consecutive clicks replay the flash animation cleanly
    void target.offsetWidth;
    target.classList.add('is-issue-flash');
    clearTimeout(flashClearTimer);
    flashClearTimer = setTimeout(() => {
      target.classList.remove('is-issue-flash');
    }, 1500);

    if (item.code === 'exceeds_slot_max' || item.focusMin) {
      const minIn = target.querySelector('.trade-num-input');
      if (minIn) {
        setTimeout(() => {
          minIn.focus({ preventScroll: true });
          minIn.select?.();
        }, 220);
      }
    }
  }

  function buildInteractiveIssueItem(item, { code, tagText, summaryText, detailText, focusMin = false }) {
    const t = ui();
    const li = make('li', 'trade-issue-item');
    li.dataset.severity = item.severity || 'warn';
    const btn = make('button', 'trade-issue-link');
    btn.type = 'button';
    btn.dataset.code = code || '';
    if (item.rowId) btn.dataset.rowId = item.rowId;
    const hasJumpTarget = Boolean(item.rowId || item.code === 'too_many_prefixes' || item.code === 'too_many_suffixes');
    btn.title = hasJumpTarget ? `${detailText}\n(${t.issueHoverClick})` : detailText;

    const main = make('span', 'trade-issue-main');
    if (tagText) main.append(make('span', 'trade-issue-pill', tagText));
    main.append(make('span', 'trade-issue-text', summaryText));

    btn.append(main);
    if (hasJumpTarget) btn.append(make('span', 'trade-issue-jump', t.issueJump));

    const hoverTip = make('div', 'trade-issue-hover-detail', `${t.issueHoverPrefix}${detailText}`);
    hoverTip.hidden = true;

    const showHover = () => {
      clearIssueHover();
      const target = resolveIssueTarget(item);
      if (target) {
        target.classList.add('is-issue-hovered');
        activeHoverTarget = target;
      }
      hoverTip.hidden = false;
    };
    const hideHover = () => {
      clearIssueHover();
      hoverTip.hidden = true;
    };

    btn.addEventListener('mouseenter', showHover);
    btn.addEventListener('mouseleave', hideHover);
    btn.addEventListener('focus', showHover);
    btn.addEventListener('blur', hideHover);
    btn.addEventListener('click', () => jumpAndFlashIssue({ ...item, focusMin }));

    li.append(btn, hoverTip);
    return li;
  }

  function renderCompiledPreview() {
    const t = ui();
    const previewEl = $('trade-preview-text');
    const feasBox = $('trade-feasibility-box');
    const feasList = $('trade-feasibility-list');
    const warnBox = $('trade-unresolved-box');
    const warnList = $('trade-unresolved-list');
    const extraWarn = $('trade-warnings');
    const openBtn = $('trade-open-btn');
    const copyBtn = $('trade-copy-btn');

    clearIssueHover();

    if (!compiled || compiledSeq !== compileSeq) {
      if (!compiled) {
        previewEl.textContent = '';
        feasBox.hidden = true;
        warnBox.hidden = true;
        extraWarn.hidden = true;
      }
      openBtn.textContent = t.compilingBtn;
      openBtn.disabled = true;
      copyBtn.disabled = true;
      return;
    }

    copyBtn.disabled = (compiled.unresolvedFilters ?? []).some(item => item.blocking);
    market.bind(compiled);

    previewEl.textContent = compiled.copyChecklist || '';

    const issues = compiled.feasibilityIssues ?? [];
    feasBox.hidden = issues.length === 0;
    if (issues.length) {
      feasBox.dataset.severity = 'warn';
      $('trade-feasibility-title').textContent = t.feasibilityTitle;
      const fixBtn = $('trade-fix-caps');
      const countBtn = $('trade-switch-count');
      fixBtn.textContent = t.fixCapsBtn;
      fixBtn.hidden = !issues.some(i => i.code === 'exceeds_slot_max' && i.maxRoll != null);
      countBtn.textContent = t.switchCountBtn;
      countBtn.hidden = !issues.some(i => i.code === 'prefix_overflow' || i.code === 'suffix_overflow');
      feasList.replaceChildren(...issues.map(item => buildInteractiveIssueItem(item, {
        code: item.code,
        tagText: t.issueTags[item.code] || 'T?',
        summaryText: item.message,
        detailText: item.text
          ? `${item.text} — ${item.message}`
          : item.message,
        focusMin: item.code === 'exceeds_slot_max',
      })));
    }

    const unresolved = compiled.unresolvedFilters ?? [];
    warnBox.hidden = unresolved.length === 0;
    if (unresolved.length) {
      $('trade-unresolved-title').textContent = t.unresolvedTitle;
      $('trade-drop-unresolved').textContent = t.removeUnresolved;
      $('trade-drop-unresolved').hidden = !unresolved.some(item => item.rowId && !item.blocking);
      warnList.replaceChildren(...unresolved.map(item => buildInteractiveIssueItem(item, {
        code: 'unresolved',
        tagText: t.issueTags.unresolved,
        summaryText: `${item.text}：${item.reason}`,
        detailText: `${item.text} — ${item.reason}`,
        focusMin: /最小|最大|数字/.test(item.reason || ''),
      })));
    }

    const warnings = compiled.warnings ?? [];
    extraWarn.hidden = warnings.length === 0;
    if (warnings.length) extraWarn.textContent = warnings.join(' ');

    openBtn.textContent = compiled.prefillVerified ? t.openOfficial : t.openPortal;
    openBtn.disabled = Boolean(compiled.requiresConfirmation || !compiled.tradeUrl);
  }

  function invalidateCompiled() {
    market.reset();
    compileSeq++;
    compiled = null;
    const openBtn = $('trade-open-btn');
    const copyBtn = $('trade-copy-btn');
    if (openBtn) {
      openBtn.disabled = true;
      openBtn.textContent = ui().compilingBtn;
    }
    if (copyBtn) copyBtn.disabled = true;
    return compileSeq;
  }

  async function runCompile(expectedSeq = null) {
    if (!draft || evaluationPending) return;
    const seq = expectedSeq ?? invalidateCompiled();
    try {
      const result = await api('/api/trade/link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...draft, lang: lang() }),
      });
      // Discard stale out-of-order responses so old conditions can never overwrite newer edits
      if (seq !== compileSeq) return;
      compiled = result;
      compiledSeq = seq;
      renderCompiledPreview();
    } catch (error) {
      if (seq !== compileSeq) return;
      compiled = null;
      $('trade-warnings').hidden = false;
      $('trade-warnings').textContent = error.message;
      $('trade-open-btn').disabled = true;
      $('trade-copy-btn').disabled = true;
    }
  }

  function scheduleCompile(edited = true) {
    if (edited) markDirty();
    clearTimeout(compileTimer);
    const seq = invalidateCompiled();
    compileTimer = setTimeout(() => runCompile(seq), 120);
  }

  function reevaluateDraftStats(autoDisableForeign = true, edited = true) {
    // Reset the previous unique's category before issuing a new search.
    renderEffectPicker();
    refreshStatCandidates();
    pendingTarget = refreshDraftStats(autoDisableForeign, edited);
    return pendingTarget;
  }

  async function refreshDraftStats(autoDisableForeign, edited) {
    if (!draft) return;
    if (edited) markDirty();
    const myEvalSeq = ++evaluateSeq;
    evaluationPending = true;
    const requestedRows = draft.stats.map(row => ({ row, statId: row.statId }));
    invalidateCompiled();
    try {
      const evaluated = await api('/api/trade/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          isUnique: draft.isUnique,
          rarity: draft.rarity || '',
          uniqueName: draft.uniqueName || null,
          category: draft.category,
          baseName: draft.baseName,
          limitBaseType: draft.limitBaseType,
          lockPoolSlug: Boolean(draft.lockPoolSlug),
          slug: draft.source?.slug || null,
          autoDisableForeign,
          stats: draft.stats,
        }),
      });
      if (myEvalSeq !== evaluateSeq) return;
      draft.poolSlugs = evaluated.poolSlugs ?? [];
      draft.maxAffixPerSide = evaluated.maxAffixPerSide ?? (draft.category === 'jewel' ? 2 : 3);
      evaluated.stats?.forEach((result, i) => {
        const requested = requestedRows[i];
        if (!requested || requested.row.statId !== requested.statId || !draft.stats.includes(requested.row)) return;
        requested.row.group = result.group;
        requested.row.tierLadder = result.tierLadder;
        if (autoDisableForeign && result.tierLadder?.foreignUnique) requested.row.enabled = false;
      });
    } catch {
      if (myEvalSeq !== evaluateSeq) return;
    }
    evaluationPending = false;
    renderItemBanner();
    renderStatsList();
    scheduleCompile(false);
  }

  function selectUniqueItem(uniqueName) {
    closeUniqueResults();
    pendingTarget = applyUniqueItem(uniqueName);
    return pendingTarget;
  }

  async function applyUniqueItem(uniqueName) {
    if (!draft || !uniqueName) return;
    const seq = ++evaluateSeq;
    evaluationPending = true;
    invalidateCompiled();
    try {
      const detail = await api('/api/trade/uniques/detail?name=' + encodeURIComponent(uniqueName));
      if (seq !== evaluateSeq || !dialog.open) return;
      draft.isUnique = true;
      draft.rarity = 'unique';
      draft.uniqueName = detail.name;
      draft.baseName = detail.baseName;
      draft.category = detail.category || draft.category;
      clearIncompatibleEquipmentFilters();
      draft.limitBaseType = true;
      draft.lockPoolSlug = false;
      draft.slug = null;
      draft.source = {
        ...(draft.source ?? {}),
        slug: null,
        rarity: 'UNIQUE',
        names: detail.names,
        bases: detail.bases,
      };
      $('trade-category').value = draft.category || '';

      const previousRows = new Set(draft.stats);
      const templateRows = (detail.stats ?? []).map(template => {
        const previous = [...previousRows].find(row => row.statId && (row.statId === template.statId
          || (row.ambiguityConfirmed && template.candidates?.some(candidate => candidate.id === row.statId))));
        if (!previous) return template;
        previousRows.delete(previous);
        return {
          ...template,
          ...(previous.ambiguityConfirmed ? {
            statId: previous.statId,
            ambiguityConfirmed: true,
            matchStatus: 'matched',
            officialTextByLang: previous.officialTextByLang,
            reason: null,
          } : {}),
          enabled: previous.enabled,
          min: previous.min,
          max: previous.max,
          weight: previous.weight,
          groupRole: previous.groupRole,
          actualValues: previous.actualValues,
        };
      });
      draft.poolSlugs = [];
      draft.stats = [...templateRows, ...previousRows];
      syncGrantedSkillsForTarget(templateRows);
      $('trade-unique-search').value = '';
      $('trade-unique-results').hidden = true;
      renderItemBanner();
      renderStatsList();
      await reevaluateDraftStats(true);
    } catch (error) {
      if (seq !== evaluateSeq) return;
      evaluationPending = false;
      scheduleCompile(false);
      onNotice?.(error.message || '无法加载暗金词条模板。');
    }
  }

  function closeUniqueResults() {
    ++uniqueSearchSeq;
    clearTimeout(uniqueSearchTimer);
    $('trade-unique-results').hidden = true;
  }

  async function runUniqueSearch(q) {
    const seq = ++uniqueSearchSeq;
    const box = $('trade-unique-results');
    const l = lang();
    const t = ui();
    try {
      const params = new URLSearchParams({ q, limit: '20' });
      if (draft?.category) params.set('category', draft.category);
      const res = await api('/api/trade/uniques/search?' + params.toString());
      if (seq !== uniqueSearchSeq || uniqueInput.value !== q || !dialog.open) return;
      if (!res.items?.length) {
        box.replaceChildren(make('div', 'trade-search-empty', t.noUniqueResults));
        box.hidden = false;
        return;
      }
      box.replaceChildren(...res.items.map(u => {
        const btn = make('button', 'trade-search-option trade-unique-option');
        btn.type = 'button';
        const top = make('div', 'trade-search-opt-top');
        const left = make('div', 'trade-search-opt-left');
        const primary = u.names?.[l] || u.name;
        left.append(make('span', 'trade-unique-badge', t.rarityLabels.UNIQUE), make('strong', '', primary));
        if (primary !== u.name) left.append(make('span', 'trade-unique-en', u.name));
        const countLabel = u.effectCount ? u.effectCount + { cn: ' 种可选效果', tw: ' 種可選效果', en: ' variants' }[l]
          : t.uniqueModCount(u.modCount);
        top.append(left, make('span', 'trade-search-slot-pill', countLabel));
        btn.append(top);
        const baseDisp = u.bases?.[l] && u.bases[l] !== u.baseName ? `${u.bases[l]} (${u.baseName})` : u.baseName;
        btn.append(make('small', '', baseDisp));
        btn.addEventListener('click', () => selectUniqueItem(u.name));
        return btn;
      }));
      box.hidden = false;
    } catch {
      if (seq === uniqueSearchSeq) box.hidden = true;
    }
  }

  function addStatOption(item) {
    if (!draft) return;
    if (!statBrowserOpen) {
      $('trade-stat-search').value = '';
      invalidateStatCandidates();
    }
    if (item.domain === 'skill') {
      const existing = draft.stats.find(row => row.statId === item.id && row.matchStatus === 'matched');
      if (existing) {
        existing.enabled = true;
        renderStatsList();
        focusGrantedSkill(existing);
        scheduleCompile();
        return;
      }
    }
    const hybridGroupId = item.parts?.length > 1 ? `hyb_${crypto.randomUUID()}` : null;
    for (const part of (item.parts ?? [item])) {
      const ladder = part.tierLadder ?? (part.domain === 'skill' && part.min != null ? {
        pool: 'skill', available: true, poolChecked: true, minRoll: part.min, maxRoll: part.max, tiers: [],
      } : null);
      if (ladder?.uniqueEffect) {
        const existing = draft.stats.find(row => row.statId === part.id);
        if (existing) {
          existing.enabled = true;
          existing.tierLadder = ladder;
          continue;
        }
      }
      let targetGroup = 'other';
      if (part.domain === 'skill') targetGroup = 'skill';
      else if (item.matchMethod === 'affix-total') targetGroup = 'other';
      else if (item.kind === 'affix') targetGroup = item.affixType;
      else if (ladder?.foreignUnique) targetGroup = 'other';
      else if (draft.isUnique || draft.rarity === 'unique') targetGroup = 'unique';
      else if (part.domain === 'rune' || part.domain === 'augment') targetGroup = 'rune';
      else if (part.domain === 'implicit' || part.domain === 'enchant') targetGroup = 'implicit';
      else if (ladder?.available && (ladder.affixType === 'prefix' || ladder.affixType === 'suffix')) {
        targetGroup = ladder.affixType;
      }
      draft.stats.push({
        rowId: `custom_${crypto.randomUUID()}`,
        enabled: !ladder?.foreignUnique,
        group: targetGroup,
        affixType: item.affixType || ladder?.affixType || part.domain,
        isHybridPart: Boolean(hybridGroupId),
        hybridGroupId,
        modId: item.modId ?? null,
        affixLinkKey: item.affixLinkKey ?? null,
        matchMethod: item.kind === 'affix' ? 'affix-id' : item.matchMethod ?? null,
        tagKeys: [],
        tier: null,
        tierLabel: null,
        statId: part.id,
        domain: part.domain,
        matchStatus: 'matched',
        reason: null,
        candidates: [],
        actualValues: [],
        min: null,
        max: null,
        weight: 1,
        groupRole: 'main',
        textByLang: part.texts,
        officialTextByLang: part.texts,
        tierLadder: ladder,
      });
    }
    renderStatsList();
    if (item.domain === 'skill') focusGrantedSkill(draft.stats.at(-1));
    scheduleCompile();
  }

  function focusGrantedSkill(row) {
    const el = [...$('trade-stats-list').querySelectorAll('.trade-stat-row')].find(n => n.dataset.rowId === row.rowId);
    el?.querySelector('.trade-num-input')?.focus();
  }

  function makeStatOption(item) {
    const l = lang();
    const t = ui();
    const btn = make('button', 'trade-search-option');
    btn.type = 'button';
    btn.dataset.statId = item.id;
    const info = item.slotInfo;
    if (info?.poolChecked) btn.classList.add(info.available ? 'is-slot-available' : 'is-slot-unavailable');
    const dom = item.kind === 'affix'
      ? (t.hybridGroup[item.affixType] || t.hybridGroup.other)
      : (meta?.domainLabels?.[item.domain]?.[l] || item.domain);
    const primary = item.texts?.[l] || item.texts?.en;
    const secondary = primary !== item.texts?.en ? item.texts?.en : '';
    const top = make('div', 'trade-search-opt-top');
    const left = make('div', 'trade-search-opt-left');
    left.append(make('span', 'trade-domain-badge', dom), make('span', '', primary));
    top.append(left);
    if (item.sideLadders) {
      const card = make('div', 'trade-search-option trade-side-option is-slot-available');
      const choices = make('div', 'trade-side-choices');
      for (const side of ['prefix', 'suffix']) {
        const ladder = item.sideLadders[side];
        const label = ladder.isHybridOnly ? t.hybridGroup[side] : t.groups[side];
        const pill = make('button', 'trade-search-slot-pill is-' + side,
          ladder.maxRoll == null ? label : `${label} · T1 ${ladder.tiers[0].rangeText}`);
        pill.type = 'button';
        pill.dataset.affixType = side;
        pill.title = t.sharedStat;
        pill.addEventListener('click', () => addStatOption({ ...item, affixType: side, matchMethod: 'affix-side', tierLadder: ladder }));
        choices.append(pill);
      }
      card.append(top);
      if (secondary) card.append(make('small', '', secondary));
      if (item.tierLadder.additionalAffixMax > 0) {
        const total = make('button', 'trade-search-slot-pill is-ok', t.bothSides(info.combinedMaxRoll));
        total.type = 'button';
        total.title = t.sharedStat;
        total.addEventListener('click', () => addStatOption({ ...item, matchMethod: 'affix-total' }));
        choices.append(total);
      }
      card.dataset.statId = item.id;
      card.append(choices);
      return card;
    }
    const effect = item.tierLadder?.uniqueEffect;
    if (effect) {
      btn.classList.add('trade-effect-option');
      btn.dataset.domainLabel = dom;
      top.append(make('span', 'trade-search-slot-pill is-effect', [effect.group.labels[l], effect.tags?.[l]].filter(Boolean).join(' · ')));
    } else if (info?.foreignUnique && info.exclusiveOwners?.length) {
      top.append(make('span', 'trade-search-slot-pill is-foreign-unique', t.searchUniqueExcl(formatOwnerList(info.exclusiveOwners))));
    } else if (info?.poolChecked) {
      let pillText = t.searchUnavailable;
      let pillCls = 'trade-search-slot-pill is-unavailable';
      if (info.available) {
        pillCls = 'trade-search-slot-pill is-ok';
        pillText = t.searchAvail(info.maxRoll);
        if (info.affixType === 'prefix') {
          pillText = info.maxRoll != null ? t.searchPrefix(info.maxRoll) : t.groups.prefix;
          pillCls = 'trade-search-slot-pill is-prefix';
        } else if (info.affixType === 'suffix') {
          pillText = info.maxRoll != null ? t.searchSuffix(info.maxRoll) : t.groups.suffix;
          pillCls = 'trade-search-slot-pill is-suffix';
        }
        if (item.tierLadder?.isHybridOnly) {
          pillText = [t.hybridGroup[info.affixType], item.tierLadder.tiers[0]?.rangeText].filter(Boolean).join(' · ');
        }
      }
      top.append(make('span', pillCls, pillText));
    }
    btn.append(top);
    if (secondary) btn.append(make('small', '', secondary));
    renderEffectText(btn, effect);
    btn.addEventListener('click', () => addStatOption(item));
    return btn;
  }

  function renderStatCandidates() {
    syncEffectPicker();
    const t = ui();
    const data = statSearchData;
    const box = statBrowserOpen ? $('trade-stat-grid') : $('trade-search-results');
    const scrollTop = box.scrollTop;
    box.replaceChildren(...(data?.options ?? []).map(makeStatOption));
    syncSelectedEffects();
    if (!data?.options?.length) box.append(make('div', 'trade-search-empty', statSearchPending ? t.statLoading : t.noResults));
    const more = $('trade-stat-more');
    more.hidden = !statBrowserOpen || data?.nextOffset == null;
    more.disabled = statSearchPending;
    more.textContent = statSearchPending ? t.statLoading : t.statMore;
    if (!statBrowserOpen && data?.nextOffset != null) {
      const btn = make('button', 'button trade-stat-more', statSearchPending ? t.statLoading : t.statMore);
      btn.type = 'button';
      btn.disabled = statSearchPending;
      btn.addEventListener('click', () => runStatSearch($('trade-stat-search').value, true));
      box.append(btn);
    }
    box.scrollTop = scrollTop;
    if (!statBrowserOpen) return;
    const matchedCount = activeStatCategory
      ? data?.categories.find(category => category.id === activeStatCategory)?.availableCount : data?.availableTotal;
    $('trade-stat-browser-count').textContent = data
      ? t.statBrowserCount(data.options.length, data.total, matchedCount ?? 0) : t.statLoading;
    renderStatAffixFilters();
    if (!data) return;
    const only = $('trade-stat-available-only');
    only.disabled = !data?.poolScoped;
    const allCount = only.checked ? data?.availableTotal : data?.allCount;
    const categories = [{ id: '', labels: { [lang()]: t.baseAllSub(allCount ?? 0) } },
      ...(data?.categories ?? []).filter(category => !category.id.startsWith('unique:'))];
    $('trade-stat-categories').replaceChildren(...categories.map(category => {
      const count = only.checked ? category.availableCount : category.count;
      const label = category.labels?.[lang()] || category.labels?.en || category.id;
      const text = category.id ? `${label} · ${count}` : label;
      const btn = make('button', 'trade-base-sub-pill' + (activeStatCategory === category.id ? ' is-active' : ''), text);
      btn.type = 'button';
      btn.dataset.statCategory = category.id;
      btn.setAttribute('aria-pressed', String(activeStatCategory === category.id));
      btn.disabled = Boolean(category.id && !count);
      btn.addEventListener('click', () => {
        activeStatCategory = category.id;
        runStatSearch($('trade-stat-search').value);
      });
      return btn;
    }));
  }

  function renderStatAffixFilters() {
    const label = $('trade-stat-affix-label');
    const container = $('trade-stat-affix-types');
    if (!label || !container) return;
    const filter = container.closest('.trade-stat-affix-filter');
    if (filter) filter.hidden = activeStatCategory.startsWith('unique:') || activeStatCategory === 'granted_skill';
    const t = ui();
    label.textContent = t.statAffixTypeLabel;
    const options = [
      { id: '', text: t.statAffixAll },
      { id: 'prefix', text: t.statPrefix },
      { id: 'suffix', text: t.statSuffix },
    ];
    container.replaceChildren(...options.map(option => {
      const button = make('button', 'trade-base-sub-pill trade-stat-affix-type', option.text);
      button.type = 'button';
      button.dataset.affixType = option.id || 'all';
      button.setAttribute('aria-pressed', String(activeStatAffixType === option.id));
      button.classList.toggle('is-active', activeStatAffixType === option.id);
      button.addEventListener('click', () => {
        activeStatAffixType = option.id;
        runStatSearch($('trade-stat-search').value);
      });
      return button;
    }));
  }

  function invalidateStatCandidates() {
    ++statSearchSeq;
    clearTimeout(searchTimer);
    statSearchData = null;
    statSearchPending = false;
    $('trade-search-results').hidden = true;
    $('trade-stat-grid').replaceChildren();
    $('trade-stat-more').hidden = true;
  }

  function refreshStatCandidates() {
    const wasVisible = !$('trade-search-results').hidden || document.activeElement === $('trade-stat-search');
    invalidateStatCandidates();
    if (isGemDraft()) return;
    if (statBrowserOpen || wasVisible) runStatSearch($('trade-stat-search').value);
  }

  function setStatBrowserOpen(open) {
    statBrowserOpen = Boolean(open);
    syncEffectPicker();
    $('trade-stat-browser').hidden = !statBrowserOpen;
    $('trade-open-stat-browser').setAttribute('aria-expanded', String(statBrowserOpen));
    $('trade-open-stat-browser').textContent = statBrowserOpen ? ui().statBrowserClose : ui().statBrowserOpen;
    invalidateStatCandidates();
    if (statBrowserOpen) runStatSearch($('trade-stat-search').value);
  }

  async function runStatSearch(q, append = false) {
    if (!draft || isGemDraft()) return;
    if (append && (statSearchPending || statSearchData?.nextOffset == null)) return;
    clearTimeout(searchTimer);
    const requestedDraft = draft;
    const seq = ++statSearchSeq;
    const previous = append ? statSearchData : null;
    const box = statBrowserOpen ? $('trade-stat-grid') : $('trade-search-results');
    statSearchPending = true;
    if (!append) {
      statSearchData = null;
      box.scrollTop = 0;
    }
    renderStatCandidates();
    if (!statBrowserOpen) box.hidden = false;
    try {
      const params = new URLSearchParams({ q, limit: '30', offset: String(previous?.nextOffset ?? 0), includeAffixes: '1' });
      if (statBrowserOpen && activeStatCategory) params.set('statCategory', activeStatCategory);
      if (statBrowserOpen && activeStatAffixType) params.set('affixType', activeStatAffixType);
      if (statBrowserOpen && $('trade-stat-available-only').checked) params.set('availableOnly', '1');
      if (draft?.category) params.set('category', draft.category);
      if (draft?.baseName) params.set('baseName', draft.baseName);
      if (draft?.limitBaseType) params.set('limitBaseType', '1');
      if (draft?.lockPoolSlug) params.set('lockPoolSlug', '1');
      if (draft?.source?.slug) params.set('slug', draft.source.slug);
      if (draft?.isUnique || draft?.rarity === 'unique') params.set('isUnique', '1');
      if (draft?.uniqueName) params.set('uniqueName', draft.uniqueName);

      const res = await api('/api/trade/stats/search?' + params.toString());
      if (seq !== statSearchSeq || requestedDraft !== draft || $('trade-stat-search').value !== q) return;
      if (statBrowserOpen && !res.poolScoped && $('trade-stat-available-only').checked) {
        $('trade-stat-available-only').checked = false;
        return runStatSearch(q);
      }
      statSearchPending = false;
      statSearchData = { ...res, options: [...(previous?.options ?? []), ...res.options] };
      renderStatCandidates();
    } catch {
      if (seq !== statSearchSeq || requestedDraft !== draft) return;
      statSearchPending = false;
      if (previous) {
        statSearchData = previous;
        renderStatCandidates();
      } else box.replaceChildren(make('div', 'trade-search-empty', ui().statSearchError));
      onNotice?.(ui().statSearchError);
    }
  }

  function selectBaseItem(base) {
    if (!draft || !base) return;
    if (draft.isUnique) draft.rarity = '';
    draft.isUnique = false;
    draft.uniqueName = null;
    draft.category = base.category || draft.category;
    clearIncompatibleEquipmentFilters();
    draft.baseName = base.name;
    draft.limitBaseType = true;
    draft.lockPoolSlug = false;
    draft.slug = null;
    draft.source = {
      ...(draft.source ?? {}),
      slug: base.slug || null,
      rarity: draft.source?.rarity === 'UNIQUE' ? 'RARE' : (draft.source?.rarity || 'RARE'),
      bases: base.names,
      names: base.names,
    };
    $('trade-category').value = draft.category || '';
    $('trade-limit-base').checked = true;
    syncGrantedSkillsForTarget();
    reevaluateDraftStats(true);
    renderBaseBrowserGrid();
  }

  function renderBaseBrowserGrid() {
    if (!baseCatalogData) return;
    const l = lang();
    const t = ui();
    const catObj = meta?.categories?.find(c => c.id === draft?.category);
    const catLabel = catObj ? (catObj.labels?.[l] || catObj.labels.en) : '';
    $('trade-base-browser-title').textContent = t.baseBrowserTitle(catLabel);

    const subWrap = $('trade-base-subtypes');
    const subs = baseCatalogData.subTypes ?? [];
    const subButtons = [];
    const allBtn = make('button', 'trade-base-sub-pill' + (!activeBaseSubType ? ' is-active' : ''), t.baseAllSub(baseCatalogData.categoryTotal));
    allBtn.type = 'button';
    allBtn.dataset.sub = 'all';
    allBtn.addEventListener('click', () => {
      activeBaseSubType = '';
      loadBaseBrowser();
    });
    subButtons.push(allBtn);

    for (const s of subs) {
      if (subs.length === 1 && s.id === 'default') continue;
      const btn = make('button', 'trade-base-sub-pill' + (activeBaseSubType === s.id ? ' is-active' : ''), `${s.labels?.[l] || s.id} · ${s.count}`);
      btn.type = 'button';
      btn.dataset.sub = s.id;
      btn.addEventListener('click', () => {
        activeBaseSubType = s.id;
        loadBaseBrowser();
      });
      subButtons.push(btn);
    }
    subWrap.replaceChildren(...subButtons);

    const applyPoolBtn = $('trade-apply-subtype-pool');
    const activeSubObj = subs.find(s => s.id === activeBaseSubType);
    if (activeSubObj?.slug) {
      applyPoolBtn.hidden = false;
      applyPoolBtn.textContent = t.baseApplyPool(activeSubObj.labels?.[l] || activeSubObj.id);
      applyPoolBtn.onclick = () => {
        if (!draft) return;
        if (draft.isUnique) draft.rarity = '';
        draft.isUnique = false;
        draft.uniqueName = null;
        draft.baseName = null;
        draft.limitBaseType = false;
        draft.lockPoolSlug = true;
        draft.slug = null;
        draft.source = { ...(draft.source ?? {}), slug: activeSubObj.slug };
        $('trade-limit-base').checked = false;
        syncGrantedSkillsForTarget();
        reevaluateDraftStats(true);
        renderBaseBrowserGrid();
      };
    } else {
      applyPoolBtn.hidden = true;
    }

    const items = baseCatalogData.items ?? [];
    $('trade-base-browser-count').textContent = t.baseBrowserCount(items.length, baseCatalogData.categoryTotal);

    const gridEl = $('trade-base-grid');
    if (!items.length) {
      gridEl.replaceChildren(make('p', 'trade-empty-stats', t.baseEmpty));
      return;
    }

    gridEl.replaceChildren(...items.map(b => {
      const card = make('button', 'trade-base-card');
      card.type = 'button';
      card.dataset.sub = b.subType || 'default';
      if (!draft?.isUnique && draft?.limitBaseType && draft?.baseName === b.name) {
        card.classList.add('is-selected');
      }

      const top = make('div', 'trade-base-card-top');
      const primary = b.names?.[l] || b.name;
      if (primary !== b.name) card.dataset.enOriginal = b.name;
      top.append(make('strong', '', primary));
      if (b.lvl > 0) top.append(make('span', 'trade-base-lvl', `Lv ${b.lvl}`));
      card.append(top);

      if (primary !== b.name) {
        card.append(make('div', 'trade-base-en', b.name));
      }

      if (b.requirements) {
        const requirements = make('div', 'trade-base-requirements');
        const attributes = Object.entries(t.baseAttributes).filter(([key]) => b.requirements[key] > 0);
        if (attributes.length) {
          requirements.append(make('span', '', t.baseRequirements));
          for (const [key, label] of attributes) {
            requirements.append(make('span', `trade-base-requirement is-${key}`, `${label} ${b.requirements[key]}`));
          }
        } else {
          requirements.textContent = t.baseNoAttributes;
        }
        card.append(requirements);
      }

      const statsRow = make('div', 'trade-base-stats');
      if (b.es) statsRow.append(make('span', 'trade-base-stat is-es', `${t.baseStats.es} ${b.es}`));
      if (b.ev) statsRow.append(make('span', 'trade-base-stat is-ev', `${t.baseStats.ev} ${b.ev}`));
      if (b.ar) statsRow.append(make('span', 'trade-base-stat is-ar', `${t.baseStats.ar} ${b.ar}`));
      if (b.blk) statsRow.append(make('span', 'trade-base-stat is-blk', `${t.baseStats.blk} ${b.blk}%`));
      if (b.sp) statsRow.append(make('span', 'trade-base-stat is-sp', `${t.baseStats.sp} ${b.sp}`));
      if (b.dmg) statsRow.append(make('span', 'trade-base-stat is-dmg', `${t.baseStats.dmg} ${b.dmg}`));
      if (statsRow.childNodes.length) card.append(statsRow);

      if (b.imp) {
        const skills = meta?.grantedSkills?.byBase?.[b.name];
        const skill = skills?.length === 1 && !b.imp.includes(' / ') ? skills[0] : null;
        card.append(make('div', 'trade-base-imp', skill
          ? (skill.texts[l] || skill.texts.en).replace('#', `${skill.min}–${skill.max}`) : b.imp));
      }

      card.addEventListener('click', () => selectBaseItem(b));
      return card;
    }));
  }

  async function loadBaseBrowser() {
    if (!draft) return;
    const requestedDraft = draft;
    const seq = ++baseBrowserSeq;
    try {
      const params = new URLSearchParams();
      if (draft.category) params.set('category', draft.category);
      if (activeBaseSubType) params.set('subType', activeBaseSubType);
      const q = $('trade-base-filter')?.value?.trim() || '';
      if (q) params.set('q', q);
      const result = await api('/api/trade/bases?' + params.toString());
      if (seq !== baseBrowserSeq || requestedDraft !== draft || !baseBrowserOpen) return;
      baseCatalogData = result;
      renderBaseBrowserGrid();
    } catch { /* ignore */ }
  }

  function setBaseBrowserOpen(open) {
    baseBrowserOpen = Boolean(open);
    if (!baseBrowserOpen) ++baseBrowserSeq;
    const panel = $('trade-base-browser');
    const toggle = $('trade-open-base-browser');
    panel.hidden = !baseBrowserOpen;
    toggle.setAttribute('aria-expanded', String(baseBrowserOpen));
    toggle.textContent = baseBrowserOpen ? ui().baseBrowserClose : ui().baseBrowserOpen;
    if (baseBrowserOpen) loadBaseBrowser();
  }

  function applyRelax(pct) {
    if (!draft) return;
    const ratio = pct / 100;
    for (const row of draft.stats) {
      const isFixedOption = String(row.statId || '').includes('|') && !(row.officialTextByLang?.en || '').includes('#');
      if (isFixedOption || !row.actualValues?.length) continue;
      if (row.domain === 'skill' && pct !== 100) continue;
      const base = row.actualValues.length === 1
        ? row.actualValues[0]
        : Math.round(((row.actualValues[0] + row.actualValues[1]) / 2) * 10) / 10;
      const isFixedRoll = Boolean(
        row.tierLadder?.poolChecked && row.tierLadder?.available
        && Number.isFinite(row.tierLadder.minRoll)
        && row.tierLadder.minRoll === row.tierLadder.maxRoll
        && base === row.tierLadder.minRoll,
      );
      const isUpperBound = Boolean(row.upperBound || (row.min == null && row.max != null && base < 0));
      if (isUpperBound) {
        row.max = (pct === 100 || isFixedRoll)
          ? base
          : (base < 0 ? Math.ceil(base * ratio) : Math.ceil(base / ratio));
      } else {
        row.min = (pct === 100 || isFixedRoll)
          ? base
          : (base < 0 ? Math.floor(base / ratio) : Math.floor(base * ratio));
      }
    }
    renderStatsList();
    scheduleCompile();
  }

  // Event bindings
  async function persistWishlist({ closeAfter = false, autoSaved = false } = {}) {
    if (!draft || isSavingWishlist) return false;
    const btn = $('trade-save-wishlist-btn');
    const labelIn = $('trade-wishlist-label');
    const customLabel = labelIn?.value?.trim() || null;
    const wasEditing = Boolean(editingWishlistId);
    isSavingWishlist = true;
    dialog.inert = true;
    if (btn) {
      btn.disabled = true;
      btn.textContent = ui().savingBtn;
    }
    try {
      await pendingTarget;
      const res = await api('/api/trade/wishlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: editingWishlistId,
          label: customLabel,
          spec: draft,
          lang: lang(),
        }),
      });
      if (res?.item?.id) editingWishlistId = res.item.id;
      isDirty = false;
      isSavingWishlist = false;
      dialog.inert = false;
      syncDirtyUI();
      onWishlistChange?.(res.wishlist, res.item, { openDrawer: !wasEditing && !autoSaved });
      if (closeAfter) {
        if (btn) btn.disabled = false;
        if (dialog.open) dialog.close();
        if (autoSaved) onNotice?.(ui().autoSavedNotice(res.item?.label || customLabel || ''));
        return true;
      }
      if (btn) {
        btn.textContent = wasEditing ? ui().updatedWishlist : ui().addedToWishlist;
        setTimeout(() => {
          btn.disabled = false;
          syncDirtyUI();
        }, 1100);
      }
      return true;
    } catch (error) {
      isSavingWishlist = false;
      dialog.inert = false;
      if (btn) btn.disabled = false;
      syncDirtyUI();
      onNotice?.(error.message || '保存预购清单失败。');
      return false;
    }
  }

  const dialogBodyEl = dialog.querySelector('.trade-dialog-body');
  const closeConfirmEl = $('trade-close-confirm');
  const closeConfirmTitleEl = $('trade-close-confirm-title');
  const closeConfirmDescEl = $('trade-close-confirm-desc');
  const closeConfirmStayBtn = $('trade-confirm-stay');
  const closeConfirmDiscardBtn = $('trade-confirm-discard');
  const closeConfirmSaveBtn = $('trade-confirm-save-close');
  let backdropPointerDown = false;
  let focusBeforeConfirm = null;

  function hideCloseConfirm({ restoreFocus = false } = {}) {
    if (closeConfirmEl) closeConfirmEl.hidden = true;
    if (dialogBodyEl) {
      dialogBodyEl.inert = false;
      dialogBodyEl.removeAttribute('aria-hidden');
    }
    const prev = focusBeforeConfirm;
    focusBeforeConfirm = null;
    if (restoreFocus && prev && dialog.open && dialogBodyEl?.contains(prev) && typeof prev.focus === 'function') {
      prev.focus();
    }
  }

  function openCloseConfirm() {
    if (!closeConfirmEl || isSavingWishlist) return;
    focusBeforeConfirm = document.activeElement;
    const t = ui();
    const hasUnsavedWishlist = Boolean(editingWishlistId && isDirty);
    if (closeConfirmTitleEl) closeConfirmTitleEl.textContent = t.closeConfirmTitle;
    if (closeConfirmDescEl) closeConfirmDescEl.textContent = hasUnsavedWishlist ? t.closeConfirmDirtyDesc : t.closeConfirmDesc;
    if (closeConfirmStayBtn) closeConfirmStayBtn.textContent = t.closeConfirmStay;
    if (closeConfirmDiscardBtn) closeConfirmDiscardBtn.textContent = hasUnsavedWishlist ? t.closeConfirmDiscardDirty : t.closeConfirmOk;
    if (closeConfirmSaveBtn) {
      closeConfirmSaveBtn.textContent = t.closeConfirmSaveClose;
      closeConfirmSaveBtn.hidden = !hasUnsavedWishlist;
    }
    if (dialogBodyEl) {
      dialogBodyEl.inert = true;
      dialogBodyEl.setAttribute('aria-hidden', 'true');
    }
    closeConfirmEl.hidden = false;
    closeConfirmStayBtn?.focus();
  }

  closeConfirmEl?.addEventListener('keydown', event => {
    if (event.key !== 'Tab' || closeConfirmEl.hidden) return;
    const focusables = [...closeConfirmEl.querySelectorAll('button:not([hidden]):not(:disabled)')];
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (event.shiftKey) {
      if (document.activeElement === first || !closeConfirmEl.contains(document.activeElement)) {
        event.preventDefault();
        last.focus();
      }
    } else if (document.activeElement === last || !closeConfirmEl.contains(document.activeElement)) {
      event.preventDefault();
      first.focus();
    }
  });

  closeConfirmStayBtn?.addEventListener('click', () => hideCloseConfirm({ restoreFocus: true }));
  closeConfirmEl?.addEventListener('click', event => {
    if (event.target === closeConfirmEl) hideCloseConfirm({ restoreFocus: true });
  });
  closeConfirmDiscardBtn?.addEventListener('click', () => {
    hideCloseConfirm();
    isDirty = false;
    syncDirtyUI();
    if (dialog.open) dialog.close();
  });
  closeConfirmSaveBtn?.addEventListener('click', async () => {
    hideCloseConfirm();
    await persistWishlist({ closeAfter: true, autoSaved: true });
  });

  async function handleRequestClose() {
    if (isSavingWishlist) return;
    hideCloseConfirm();
    if (editingWishlistId && isDirty) {
      await persistWishlist({ closeAfter: true, autoSaved: true });
      return;
    }
    if (dialog.open) dialog.close();
  }

  $('close-trade').addEventListener('click', () => { handleRequestClose(); });
  dialog.addEventListener('cancel', event => {
    if (closeConfirmEl && !closeConfirmEl.hidden) {
      event.preventDefault();
      hideCloseConfirm({ restoreFocus: true });
      return;
    }
    if (isSavingWishlist || (editingWishlistId && isDirty)) {
      event.preventDefault();
      handleRequestClose();
    }
  });
  dialog.addEventListener('close', () => {
    invalidateStatCandidates();
    if (dialog.open) return;
    hideCloseConfirm();
    backdropPointerDown = false;
    evaluateSeq++;
    evaluationPending = false;
    pendingTarget = null;
    clearTimeout(compileTimer);
    invalidateCompiled();
  });
  $('trade-wishlist-label')?.addEventListener('input', () => markDirty());
  $('trade-discard-wishlist-btn')?.addEventListener('click', () => {
    isDirty = false;
    syncDirtyUI();
    if (dialog.open) dialog.close();
  });
  $('trade-realm').addEventListener('change', () => {
    if (!draft || !meta) return;
    draft.realm = $('trade-realm').value;
    const realmCfg = meta.realms[draft.realm] || meta.realms.intl;
    draft.league = loadSavedLeague(draft.realm) || realmCfg.defaultLeague || 'Standard';
    saveRealmLeague(draft.realm, draft.league, false);
    populateMetaSelects();
    scheduleCompile();
  });
  $('trade-league').addEventListener('change', () => {
    if (!draft) return;
    draft.league = $('trade-league').value;
    saveRealmLeague(draft.realm, draft.league, true);
    scheduleCompile();
  });
  $('trade-category').addEventListener('change', () => {
    if (!draft) return;
    const prevCategory = draft.category || null;
    draft.category = $('trade-category').value || null;
    const enteringGem = String(draft.category || '').startsWith('gem');
    draft.isGem = enteringGem;
    clearIncompatibleEquipmentFilters();
    const gemSearchEl = $('trade-gem-search');
    const gemResultsEl = $('trade-gem-results');
    if (!enteringGem) {
      draft.gemName = null;
      if (draft.source?.rarity === 'GEM') draft.source.names = {};
      if (gemSearchEl) gemSearchEl.value = '';
      if (gemResultsEl) gemResultsEl.hidden = true;
      draft.gemLevelMin = null;
      draft.gemLevelMax = null;
      draft.gemQualityMin = null;
      draft.gemQualityMax = null;
      draft.gemSocketsMin = null;
    } else {
      draft.rarity = '';
      if (draft.gemName && draft.category !== 'gem' && draft.category !== prevCategory) {
        draft.gemName = null;
        if (draft.source) draft.source.names = {};
        if (gemSearchEl) gemSearchEl.value = '';
      }
      if (gemResultsEl) gemResultsEl.hidden = true;
      draft.isUnique = false;
      draft.uniqueName = null;
      draft.baseName = null;
      draft.limitBaseType = false;
      draft.lockPoolSlug = false;
      draft.stats = [];
      $('trade-limit-base').checked = false;
      invalidateStatCandidates();
      renderItemBanner();
      renderStatsList();
      scheduleCompile();
      return;
    }
    draft.lockPoolSlug = false;
    draft.slug = null;
    activeBaseSubType = '';
    if (draft.isUnique) {
      // Switching category exits unique mode and auto-dims exclusive unique mods
      draft.isUnique = false;
      draft.rarity = '';
      draft.uniqueName = null;
      draft.limitBaseType = false;
      $('trade-limit-base').checked = false;
    } else if (draft.limitBaseType && draft.baseName) {
      draft.limitBaseType = false;
      $('trade-limit-base').checked = false;
    }
    // A base from the previous category must not be re-lockable on the new one.
    if (prevCategory !== draft.category) {
      draft.baseName = null;
      draft.source = { ...draft.source, slug: null, names: {}, bases: {} };
      $('trade-base-filter').value = '';
    }
    syncGrantedSkillsForTarget();
    reevaluateDraftStats(true);
    if (baseBrowserOpen) loadBaseBrowser();
  });
  $('trade-rarity').addEventListener('change', () => {
    if (!draft || isGemDraft()) return;
    draft.rarity = $('trade-rarity').value;
    if (draft.isUnique && draft.rarity !== 'unique') {
      draft.isUnique = false;
      draft.uniqueName = null;
      syncGrantedSkillsForTarget();
    }
    reevaluateDraftStats(true);
  });

  async function runGemSearch(queryText) {
    const resultsEl = $('trade-gem-results');
    if (!resultsEl || !draft) return;
    try {
      const params = new URLSearchParams({ q: queryText || '', limit: '30' });
      if (draft.category && String(draft.category).startsWith('gem.')) params.set('category', draft.category);
      const res = await api('/api/trade/gems/search?' + params.toString());
      const items = res.items ?? [];
      if (!items.length) {
        resultsEl.replaceChildren(make('div', 'trade-search-empty', ui().noGemResults));
        resultsEl.hidden = false;
        return;
      }
      const l = lang();
      resultsEl.replaceChildren(...items.map(gem => {
        const opt = make('button', 'trade-search-option');
        opt.type = 'button';
        const primary = gem.names?.[l] || gem.name;
        const top = make('div', 'trade-search-opt-top');
        top.append(make('strong', '', primary));
        if (primary !== gem.name) top.append(make('span', 'trade-unique-en', gem.name));
        opt.append(top);
        opt.addEventListener('click', () => {
          draft.isGem = true;
          draft.gemName = gem.name;
          draft.source = { ...(draft.source ?? {}), rarity: 'GEM', names: gem.names };
          if (!String(draft.category || '').startsWith('gem')) {
            draft.category = 'gem';
            $('trade-category').value = 'gem';
          }
          resultsEl.hidden = true;
          renderItemBanner();
          scheduleCompile();
        });
        return opt;
      }));
      resultsEl.hidden = false;
    } catch {
      resultsEl.hidden = true;
    }
  }

  const gemSearchInput = $('trade-gem-search');
  gemSearchInput?.addEventListener('focus', () => {
    runGemSearch(gemSearchInput.value.replace(/\s*\([^)]*\)\s*$/, '').trim());
  });
  gemSearchInput?.addEventListener('input', () => {
    clearTimeout(gemSearchTimer);
    gemSearchTimer = setTimeout(() => runGemSearch(gemSearchInput.value), 140);
  });
  $('trade-gem-clear')?.addEventListener('click', () => {
    if (!draft) return;
    draft.gemName = null;
    if (draft.source) draft.source.names = {};
    $('trade-gem-search').value = '';
    $('trade-gem-results').hidden = true;
    renderItemBanner();
    scheduleCompile();
  });
  for (const [id, key] of [
    ['trade-gem-level-min', 'gemLevelMin'],
    ['trade-gem-level-max', 'gemLevelMax'],
    ['trade-gem-quality-min', 'gemQualityMin'],
    ['trade-gem-quality-max', 'gemQualityMax'],
    ['trade-gem-sockets-min', 'gemSocketsMin'],
  ]) {
    $(id)?.addEventListener('input', () => {
      if (!draft) return;
      draft[key] = readNumericInput($(id));
      scheduleCompile();
    });
  }
  for (const key of equipmentKeys) {
    const card = make('div', 'trade-equipment-field');
    card.dataset.equipKey = key;
    const label = make('span', 'trade-equipment-label');
    const dot = make('i', 'trade-equip-dot');
    dot.setAttribute('aria-hidden', 'true');
    const caption = make('span');
    caption.id = 'trade-lbl-' + key;
    label.append(dot, caption);
    const bounds = make('div', 'trade-inline-bounds');
    card.append(label, bounds);
    $('trade-equipment-fields').append(card);
    for (const bound of ['min', 'max']) {
      const input = make('input', 'trade-num-input');
      input.id = 'trade-' + key + '-' + bound;
      input.type = 'number';
      input.min = '0';
      input.step = socketKeys.includes(key) ? '1' : 'any';
      if (bound === 'max') bounds.append(make('span', 'trade-dash', '–'));
      bounds.append(input);
      input.addEventListener('input', () => {
        if (!visibleEquipmentKeys().includes(key)) return;
        draft.equipmentFilters ??= {};
        draft.equipmentFilters[key] ??= {};
        draft.equipmentFilters[key][bound] = readNumericInput(input);
        if (draft.equipmentFilters[key].min == null && draft.equipmentFilters[key].max == null) {
          delete draft.equipmentFilters[key];
        }
        if (draft.equipmentFilters && !Object.keys(draft.equipmentFilters).length) {
          delete draft.equipmentFilters;
        }
        syncEquipmentPanelState();
        scheduleCompile();
      });
    }
  }
  $('trade-equipment-clear')?.addEventListener('click', () => {
    if (!draft || isGemDraft()) return;
    delete draft.equipmentFilters;
    for (const key of equipmentKeys) {
      for (const bound of ['min', 'max']) {
        const input = $(`trade-${key}-${bound}`);
        if (input) input.value = '';
      }
    }
    syncEquipmentPanelState();
    scheduleCompile();
  });
  $('trade-open-base-browser').addEventListener('click', () => setBaseBrowserOpen(!baseBrowserOpen));
  $('trade-close-base-browser').addEventListener('click', () => setBaseBrowserOpen(false));
  $('trade-base-filter').addEventListener('input', () => {
    if (baseBrowserOpen) loadBaseBrowser();
  });
  $('trade-open-stat-browser').addEventListener('click', () => setStatBrowserOpen(!statBrowserOpen));
  $('trade-close-stat-browser').addEventListener('click', () => setStatBrowserOpen(false));
  $('trade-stat-available-only').addEventListener('change', () => runStatSearch($('trade-stat-search').value));
  $('trade-stat-more').addEventListener('click', () => runStatSearch($('trade-stat-search').value, true));
  for (const id of ['trade-search-results', 'trade-stat-grid']) {
    $(id).addEventListener('scroll', () => {
      const box = $(id);
      if (box.scrollTop > 0 && box.scrollTop + box.clientHeight >= box.scrollHeight - 48) {
        runStatSearch($('trade-stat-search').value, true);
      }
    });
  }
  $('trade-clear-unique').addEventListener('click', () => {
    if (!draft) return;
    draft.isUnique = false;
    draft.rarity = '';
    draft.uniqueName = null;
    draft.limitBaseType = false;
    draft.lockPoolSlug = false;
    $('trade-limit-base').checked = false;
    syncGrantedSkillsForTarget();
    reevaluateDraftStats(true);
  });
  $('trade-limit-base').addEventListener('change', () => {
    if (!draft) return;
    draft.limitBaseType = $('trade-limit-base').checked;
    if (draft.limitBaseType) {
      draft.lockPoolSlug = false;
      syncGrantedSkillsForTarget();
    }
    reevaluateDraftStats(true);
  });
  $('trade-ilvl').addEventListener('input', () => {
    if (!draft) return;
    draft.minIlvl = $('trade-ilvl').value === '' ? null : Number($('trade-ilvl').value);
    scheduleCompile();
  });
  $('trade-corrupted').addEventListener('change', () => {
    if (!draft) return;
    draft.corrupted = $('trade-corrupted').value;
    scheduleCompile();
  });
  $('trade-price').addEventListener('input', () => {
    if (!draft) return;
    draft.priceMax = $('trade-price').value === '' ? null : Number($('trade-price').value);
    scheduleCompile();
  });
  $('trade-currency').addEventListener('change', () => {
    if (!draft) return;
    draft.currency = $('trade-currency').value;
    scheduleCompile();
  });
  $('trade-mode').addEventListener('change', () => {
    if (!draft) return;
    draft.statGroupType = $('trade-mode').value;
    if (draft.statGroupType === 'weight' || draft.statGroupType === 'weight2') {
      for (const row of draft.stats) {
        if (row.weight === undefined || row.weight === null) row.weight = 1;
      }
    }
    renderItemBanner();
    renderStatsList();
    updateGroupCounters();
    scheduleCompile();
  });
  for (const bound of ['min', 'max']) {
    const input = $(`trade-count-${bound}`);
    input.addEventListener('input', () => {
      if (!draft) return;
      draft[bound === 'min' ? 'countMin' : 'countMax'] = readNumericInput(input);
      scheduleCompile();
    });
  }
  $('trade-sort')?.addEventListener('change', () => {
    if (!draft) return;
    draft.sort = $('trade-sort').value || 'price_asc';
    scheduleCompile();
  });
  $('trade-weight-min')?.addEventListener('input', () => {
    if (!draft) return;
    const input = $('trade-weight-min');
    draft.weightMin = readNumericInput(input);
    scheduleCompile();
  });
  $('trade-weight-max')?.addEventListener('input', () => {
    if (!draft) return;
    const input = $('trade-weight-max');
    draft.weightMax = readNumericInput(input);
    scheduleCompile();
  });
  $('trade-weight-fill-90')?.addEventListener('click', () => {
    if (!draft) return;
    const est = computeEstimatedWeightSum();
    if (!(est > 0)) return;
    draft.weightMin = Math.floor(est * 0.9);
    $('trade-weight-min').value = String(draft.weightMin);
    scheduleCompile();
  });
  $('trade-weight-clear-mins')?.addEventListener('click', () => {
    if (!draft) return;
    for (const row of draft.stats) {
      if (!['and', 'if', 'not'].includes(row.groupRole)) {
        row.min = null;
      }
    }
    renderStatsList();
    updateWeightBarEstimate();
    scheduleCompile();
  });
  $('trade-status-opt').addEventListener('change', () => {
    if (!draft) return;
    draft.statusOption = $('trade-status-opt').value;
    scheduleCompile();
  });

  $('trade-relax-100').addEventListener('click', () => applyRelax(100));
  $('trade-added-damage-sum').addEventListener('click', () => {
    if (!draft) return;
    draft = buildAddedDamageSumSpec(draft);
    renderItemBanner();
    renderStatsList();
    scheduleCompile();
    $('trade-weight-min').focus();
  });
  $('trade-relax-90').addEventListener('click', () => applyRelax(90));
  $('trade-relax-80').addEventListener('click', () => applyRelax(80));
  $('trade-clear-foreign').addEventListener('click', () => {
    if (!draft) return;
    draft.stats = draft.stats.filter(row => !row.tierLadder?.foreignUnique);
    renderStatsList();
    scheduleCompile();
  });
  $('trade-clear-stats').addEventListener('click', () => {
    if (!draft) return;
    for (const row of draft.stats) row.enabled = false;
    renderStatsList();
    scheduleCompile();
  });
  $('trade-drop-unresolved').addEventListener('click', () => {
    if (!draft || !compiled?.unresolvedFilters?.length) return;
    const badIds = new Set(compiled.unresolvedFilters.filter(u => u.rowId && !u.blocking).map(u => u.rowId));
    for (const row of draft.stats) {
      if (badIds.has(row.rowId)) row.enabled = false;
    }
    renderStatsList();
    scheduleCompile();
  });
  $('trade-fix-caps').addEventListener('click', () => {
    if (!draft || !compiled?.feasibilityIssues?.length) return;
    const capMap = new Map(
      compiled.feasibilityIssues
        .filter(i => i.code === 'exceeds_slot_max' && i.rowId && i.maxRoll != null)
        .map(i => [i.rowId, i.maxRoll]),
    );
    for (const row of draft.stats) {
      if (capMap.has(row.rowId)) row.min = capMap.get(row.rowId);
    }
    renderStatsList();
    scheduleCompile();
  });
  $('trade-switch-count').addEventListener('click', () => {
    if (!draft) return;
    draft.statGroupType = 'count';
    draft.countMin = Math.max(1, Math.min(draft.maxAffixPerSide || 3, draft.stats.filter(s => s.enabled).length - 1));
    draft.countMax = null;
    renderItemBanner();
    renderStatsList();
    scheduleCompile();
  });

  const uniqueInput = $('trade-unique-search');
  uniqueInput.addEventListener('focus', () => {
    if (!uniqueInput.value.trim()) runUniqueSearch('');
  });
  uniqueInput.addEventListener('input', () => {
    closeUniqueResults();
    uniqueSearchTimer = setTimeout(() => runUniqueSearch(uniqueInput.value), 160);
  });

  const searchInput = $('trade-stat-search');
  searchInput.addEventListener('focus', () => {
    if (!statBrowserOpen) runStatSearch(searchInput.value);
  });
  searchInput.addEventListener('input', () => {
    invalidateStatCandidates();
    searchTimer = setTimeout(() => runStatSearch(searchInput.value), 160);
  });

  dialog.addEventListener('pointerdown', event => {
    backdropPointerDown = (event.target === dialog);
  });

  dialog.addEventListener('click', event => {
    if (event.target === dialog) {
      const startedOnBackdrop = backdropPointerDown;
      backdropPointerDown = false;
      if (!startedOnBackdrop) return;
      if (closeConfirmEl && !closeConfirmEl.hidden) {
        closeConfirmStayBtn?.focus();
        return;
      }
      openCloseConfirm();
      return;
    }
    backdropPointerDown = false;
    if (!event.target.closest('.trade-unique-search-wrap')) closeUniqueResults();
    if (!event.target.closest('.trade-gem-search-wrap')) {
      const gr = $('trade-gem-results');
      if (gr) gr.hidden = true;
    }
    if (!event.target.closest('.trade-search-wrap:not(.trade-unique-search-wrap):not(.trade-gem-search-wrap)')) $('trade-search-results').hidden = true;
  });

  $('trade-copy-btn').addEventListener('click', async () => {
    if (!compiled?.copyChecklist || compiledSeq !== compileSeq) return;
    try {
      await navigator.clipboard.writeText(compiled.copyChecklist);
      const btn = $('trade-copy-btn');
      btn.textContent = ui().copied;
      setTimeout(() => { btn.textContent = ui().copyBtn; }, 1400);
    } catch {
      onNotice?.('无法自动复制，请手动选择预览文本。');
    }
  });

  $('trade-open-btn').addEventListener('click', () => {
    if (!compiled?.tradeUrl || compiledSeq !== compileSeq || compiled.requiresConfirmation) return;
    if (!market.search($('trade-open-btn'))) window.open(compiled.tradeUrl, '_blank', 'noopener,noreferrer');
  });

  $('trade-save-wishlist-btn')?.addEventListener('click', () => {
    persistWishlist({ closeAfter: Boolean(editingWishlistId), autoSaved: false });
  });

  function resetDialogChrome(wishlistId = null, initialLabel = '') {
    market.reset();
    effectOwner = '';
    closeUniqueResults();
    editingWishlistId = wishlistId;
    isDirty = false;
    isSavingWishlist = false;
    compiled = null;
    statBrowserOpen = false;
    activeStatCategory = '';
    activeStatAffixType = '';
    $('trade-stat-browser').hidden = true;
    $('trade-open-stat-browser').setAttribute('aria-expanded', 'false');
    $('trade-stat-available-only').checked = false;
    $('trade-stat-available-only').disabled = true;
    $('trade-stat-categories').replaceChildren();
    $('trade-stat-browser-count').textContent = '';
    invalidateStatCandidates();
    activeBaseSubType = '';
    baseCatalogData = null;
    $('trade-base-filter').value = '';
    setBaseBrowserOpen(false);
    $('trade-unique-search').value = '';
    $('trade-unique-results').hidden = true;
    const gr = $('trade-gem-results');
    if (gr) gr.hidden = true;
    $('trade-stat-search').value = '';
    $('trade-search-results').hidden = true;
    const labelIn = $('trade-wishlist-label');
    if (labelIn) labelIn.value = initialLabel || '';
    syncDirtyUI();
  }

  async function openForItem(item, { side = 'current', slotKey = null, openOfficial = false } = {}) {
    if (!item) return;
    try {
      await ensureMeta(false);
      const realm = loadSavedRealm();
      const league = loadSavedLeague(realm);
      draft = await api('/api/trade/draft', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ item, side, slotKey, realm, league }),
      });
      if (openOfficial) {
        const link = await api('/api/trade/link', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...draft, lang: lang() }),
        });
        if (link.ready && !link.requiresConfirmation && link.tradeUrl) {
          window.location.replace(link.tradeUrl);
          return;
        }
      }
      resetDialogChrome(null, '');
      renderHeaderAndLabels();
      populateMetaSelects();
      renderItemBanner();
      renderStatsList();
      if (!dialog.open) dialog.showModal();
      await runCompile();
    } catch (error) {
      onNotice?.(error.message || '无法打开市集筛选器。');
    }
  }

  async function openForPassive(node, { side = 'current', mode = 'auto' } = {}) {
    if (!node) return;
    try {
      await ensureMeta(false);
      const realm = loadSavedRealm();
      const league = loadSavedLeague(realm);
      draft = await api('/api/trade/draft-passive', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ node, side, mode, realm, league }),
      });
      resetDialogChrome(null, '');
      renderHeaderAndLabels();
      populateMetaSelects();
      renderItemBanner();
      renderStatsList();
      if (!dialog.open) dialog.showModal();
      await runCompile();
    } catch (error) {
      onNotice?.(error.message || '无法打开天赋市集筛选器。');
    }
  }

  async function openForGem(gem, { side = 'current' } = {}) {
    if (!gem) return;
    try {
      await ensureMeta(false);
      const realm = loadSavedRealm();
      const league = loadSavedLeague(realm);
      draft = await api('/api/trade/draft-gem', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gem, side, realm, league }),
      });
      resetDialogChrome(null, '');
      renderHeaderAndLabels();
      populateMetaSelects();
      renderItemBanner();
      renderStatsList();
      if (!dialog.open) dialog.showModal();
      await runCompile();
    } catch (error) {
      onNotice?.(error.message || '无法打开技能宝石市集筛选器。');
    }
  }

  async function openBlank({ category = '', openBasePicker = false } = {}) {
    try {
      await ensureMeta(false);
      const realm = loadSavedRealm();
      const realmCfg = meta.realms?.[realm] || meta.realms?.intl || {};
      const league = loadSavedLeague(realm) || realmCfg.defaultLeague || 'Standard';
      draft = {
        schemaVersion: 'poe2-trade-filter/1.0',
        mappingVersion: meta.mappingVersion,
        source: {
          side: 'manual',
          slotKey: null,
          itemId: null,
          slug: null,
          rarity: 'RARE',
          itemLevel: null,
          corrupted: false,
          names: {},
          bases: {},
        },
        realm: realmCfg.id || realm || 'intl',
        league,
        category: category || '',
        rarity: '',
        poolSlugs: [],
        maxAffixPerSide: 3,
        isUnique: false,
        uniqueName: null,
        baseName: null,
        limitBaseType: false,
        lockPoolSlug: false,
        minIlvl: null,
        corrupted: 'any',
        priceMax: null,
        currency: '',
        statusOption: 'securable',
        statGroupType: 'and',
        countMin: null,
        countMax: null,
        weightMin: null,
        weightMax: null,
        sort: 'price_asc',
        stats: [],
      };
      resetDialogChrome(null, '');
      renderHeaderAndLabels();
      populateMetaSelects();
      renderItemBanner();
      renderStatsList();
      if (!dialog.open) dialog.showModal();
      if (category) {
        await reevaluateDraftStats(false);
      } else {
        await runCompile();
      }
      if (openBasePicker) setBaseBrowserOpen(true);
    } catch (error) {
      onNotice?.(error.message || '无法打开手动市集筛选器。');
    }
  }

  async function openFromSpec(spec, { wishlistId = null, label = '' } = {}) {
    if (!spec || typeof spec !== 'object') return;
    try {
      await ensureMeta(false);
      draft = JSON.parse(JSON.stringify(spec));
      draft.stats = Array.isArray(draft.stats) ? draft.stats.map(row => ({ ...row, enabled: row.enabled !== false })) : [];
      resetDialogChrome(wishlistId, label);
      renderHeaderAndLabels();
      populateMetaSelects();
      renderItemBanner();
      renderStatsList();
      if (!dialog.open) dialog.showModal();
      await reevaluateDraftStats(false, false);
    } catch (error) {
      onNotice?.(error.message || '无法加载该预购清单筛选条件。');
    }
  }

  function rerenderLang() {
    if (!dialog.open || !draft) return;
    renderHeaderAndLabels();
    populateMetaSelects();
    renderItemBanner();
    renderStatsList();
    if (baseBrowserOpen) renderBaseBrowserGrid();
    refreshStatCandidates();
    runCompile();
  }

  return { openForItem, openForGem, openForPassive, openBlank, openFromSpec, rerenderLang, invalidateMeta: () => { meta = null; } };
}
