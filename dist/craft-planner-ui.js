const ACTIVE_PLAN_KEY = 'poe2_craft_active_plan_v1';
const RECENT_PLANS_KEY = 'poe2_craft_recent_plans_v1';
const MAX_RECENT_PLANS = 12;

const I18N = {
  tw: {
    addAffix: '添加詞綴',
    deleteAffix: '刪除',
    moreMethods: '更多方式',
    backToAffixes: '返回詞綴',
    modeSwitchAffix: '詞綴模式',
    modeSwitchCurrency: '通貨模式',
    cancelRevealBtn: '取消揭示',
    revealLockedBanner: '正在揭示褻瀆詞綴 · 其他通貨已鎖定',
    revealLockedHint: '揭示進行中，點擊「取消揭示」後可改選其他通貨',
    revealingTag: '揭示中',
    targetSearch: '搜尋想添加的詞綴…',
    materials: '可用通貨',
    changeAffix: '換個詞綴',
    needItem: '選擇裝備或底材開始規劃。',
    chooseAffix: '選擇要添加的詞綴，或直接刪除裝備上的一條詞綴。',
    chooseMaterial: '選擇通貨，預覽裝備變化。',
    noRoute: '目前沒有能一步達成的通貨。',
    lockedAffix: '已破裂，無法刪除',
    removeOnly: '隨機刪除一條',
    randomHint: '此處模擬指定結果，遊戲內仍會隨機決定。',
    replaceOne: '先刪一條再添加',
    replaceAll: '清空原詞綴後重建',
    randomAdd: '隨機添加',
    directedAdd: '定向添加',
    optionalOmens: '可選預兆',
    secondRemoval: '再選一條要刪除的詞綴',
    odds: '指定刪除結果的機率（等機會模型）',
    loseAll: '此步會清空全部原詞綴',
    loading: '載入中…',
    reveal: '揭示',
    desecrate: '褻瀆',
    removeTwo: '刪除兩條',
    addTwo: '最多添加兩條',
    lowest: '優先移除需求等級最低的詞綴',
    pickLoss: '選擇要刪除的詞綴',
    willRemove: '待刪除',
    noMatches: '找不到相符詞綴',
    upgradeTo: '添加後升為',
    rebuild: '重建',
    heading: '通貨製作模擬器',
    sub: '基於本機詞池與 PoB 互斥規則的單件裝備模擬製作台 · 不連網、不操作遊戲',
    fromBuildLabel: '從當前配裝帶入',
    loadBuildItem: '載入此裝備',
    blankBaseLabel: '起始裝備',
    template: { open: '設定底子模板', close: '收起模板', start: '以此底子開始製作', title: '第 0 步 · 已有詞綴',
      hint: '先選底材，再點選已有詞綴。起始裝備不消耗通貨，確認後建立獨立規劃。', bases: '選擇底材', mods: '可選詞綴',
      normal: '普通底材沒有顯性詞綴。請切換為魔法或稀有。', empty: '尚未加入已有詞綴', reset: '清空詞綴',
      change: '更換底材會清空目前的起始詞綴，確定更換？', fracture: '已破裂', values: '請按標示的範圍填寫數值',
      req: { str: '力', dex: '敏', int: '智' } },
    pathOdds: '本步指定路徑', pathEstimate: '本步路徑估算', pathNote: '按指定順序及階級計算，採用編年史權重，不含具體數值。非官方機率。',
    pathUnknown: '分布待核，無法合計', weightRatio: '目標權重 / 合法池總權重', candidates: '候選',
    pathNoRoll: '定向結果僅保證詞綴，不含指定數值。', templatePending: '此底材的詞池或規則待核，請選擇其他底材。',
    catAny: '全部類別',
    rarityLabel: '稀有度',
    ilvlLabel: '物品等級',
    allSubtypes: '全部子分類',
    baseSearchPh: '底材篩選…',
    currentSide: '當前',
    referenceSide: '參照',
    capacityAfter: (p, s) => `預計上限：前綴 ${p} · 後綴 ${s}`,
    branchesCount: n => `${n} 個結果分支`,
    omensCount: n => `${n} 種可用預兆`,
    startBlankBtn: '新建空白製作',
    recentLabel: '最近規劃',
    resumePlaceholder: '選擇歷史規劃恢復…',
    undoBtn: '撤銷',
    redoBtn: '重做',
    clearBtn: '清空快照',
    stepLabel: n => `第 ${n} 步`,
    rarity: { normal: '普通', magic: '魔法', rare: '稀有', unique: '傳奇' },
    prefixCap: (cur, max) => `前綴 ${cur} / ${max}`,
    suffixCap: (cur, max) => `後綴 ${cur} / ${max}`,
    implicitHeading: '基底 / 固有詞綴',
    prefixHeading: '前綴',
    suffixHeading: '後綴',
    otherHeading: '補充 / 狀態詞條',
    removeTargetBtn: '選為移除目標',
    removeSelectedBtn: '已選為移除目標',
    fractureTargetBtn: '選為破裂目標',
    fractureSelectedBtn: '已選為破裂目標',
    itemFlags: {
      corrupted: '已腐化',
      destroyed: '已摧毀',
      fractured: '含破裂詞',
      mirrored: '已鏡像',
      sanctified: '已聖化',
      unidentified: '未鑑定',
      desecrated: '褻瀆',
      mark: '深淵印記',
      unrevealed: '未揭示',
      crafted: '工藝',
      unresolvedRoll: '待重擲區間待核',
      contributesFalse: '不計屬性收益',
    },
    lastStepHeading: '本步變更明細',
    stepRemoved: '移除',
    stepAdded: '新增',
    stepChanged: '重擲前後',
    modeActions: '按通貨 / 精華 / 骨頭',
    modeGoal: '按目標詞條反查',
    omenHeading: '預兆（可疊加組合）',
    omenNone: '不使用預兆',
    omenStackHint: '可與目前預兆疊加',
    revealAffix: '揭示詞綴',
    revealReroll: '重擲整組揭示選項一次',
    revealPriorityHint: '點擊詞綴旁的標記循環設定金、銀、銅三檔優先級，同一檔可選多條。',
    revealPrioritySet: '設優先',
    revealPriorityOff: '不參與',
    revealPriorityLabels: ['', '金 · Top 1', '銀 · Top 2', '銅 · Top 3'],
    revealOfferFirst: '第一次揭示',
    revealOfferEcho: '深淵回響重抽',
    revealOfferSelected: '自動選中',
    revealManualDraw: '抽取三條揭示選項',
    revealManualReroll: '使用深淵迴響重擲整組',
    revealManualChoose: '選擇這條揭示結果',
    revealManualHint: '伺服器會生成三條互不重複的候選，選中後才寫入裝備快照。',
    revealGuaranteed: '保底槽位',
    revealPools: { amanamu: '阿瑪納姆', kurgal: '庫爾加爾', ulaman: '烏拉曼' },
    revealPriorityBoardTitle: '揭示優先級目標（模擬自動擇詞）',
    revealPriorityClear: '清空優先級',
    revealPriorityEmpty: '尚未設定優先級（將隨機抽選）',
    revealManualTitle: '手動三選一揭示',
    revealManualDiscard: '放棄本組',
    revealManualPrevGroup: '查看首輪已棄用候選（3 條）',
    revealManualChooseCta: '點擊採用',
    revealManualEchoUsed: '已使用深淵迴響 · 最後一組',
    revealManualDrawErr: '生成揭示候選失敗',
    revealManualRerollErr: '深淵迴響重擲失敗',
    revealManualSelectErr: '套用揭示結果失敗',
    revealStageTrayTitle: '本輪三選一揭示候選',
    auxHeader: '輔助預兆 · 約束生效範圍',
    auxEmptyHint: '此通貨暫無適用輔助預兆',
    omenEffect: eff => {
      const parts = [];
      if (eff.remove === 'prefix') parts.push('僅移除前綴');
      if (eff.remove === 'suffix') parts.push('僅移除後綴');
      if (eff.add === 'prefix') parts.push('必出前綴');
      if (eff.add === 'suffix') parts.push('必出後綴');
      if (eff.removeCount === 2) parts.push('一次移除兩條');
      if (eff.addCount === 2) parts.push('一次添加兩條');
      if (eff.lowest) parts.push('優先移除最低需求等級');
      if (eff.desecrated) parts.push('僅移除褻瀆詞');
      if (eff.implicitOnly) parts.push('僅重擲基底固有');
      if (eff.revealRerolls) parts.push('重擲整組揭示選項一次');
      if (eff.revealGuaranteedPool) {
        const poolName = I18N.tw.revealPools?.[eff.revealGuaranteedPool] || '';
        parts.push(`三選一中保證 1 條${poolName}深淵詞`);
      }
      return parts.join(' · ') || '預兆效果';
    },
    omenScopeTag: eff => {
      if (eff.add) return '方向限定';
      if (eff.remove) return '移除側限定';
      if (eff.removeCount || eff.addCount) return '雙倍數量';
      if (eff.lowest) return '階級優先';
      if (eff.desecrated) return '褻瀆限定';
      if (eff.implicitOnly) return '僅重擲固有';
      if (eff.revealRerolls) return `揭示重擲 ×${eff.revealRerolls}`;
      if (eff.revealGuaranteedPool) return `${I18N.tw.revealPools?.[eff.revealGuaranteedPool] || '深淵'}保底`;
      return '輔助';
    },
    minLevelTag: lv => `詞綴等級 ≥ ${lv}`,
    maxLevelTag: lv => `物等 ≤ ${lv}`,
    revealMinLevelTag: lv => `揭示 ≥ L${lv}`,
    elevatedTag: '印記升階',
    maxRoll: '滿',
    rollPctTip: pct => `數值品質 ${pct}%`,
    poolLabels: {
      normal: '普通池',
      essence: '精華',
      alloy: '合金',
      exclusive: '專屬',
      desecrated: '褻瀆',
      unrevealed: '未揭示',
      base_implicit: '底材固有',
      crafted: '工藝',
    },
    propLabels: {
      Quality: '品質', 'Item Level': '物品等級', LevelReq: '需求等級',
      Armour: '護甲', Armor: '護甲', Evasion: '閃避', 'Energy Shield': '能量護盾',
      'Runic Ward': '符文護衛', Spirit: '精魂', Sockets: '插槽', Rune: '鑲嵌符文',
      'Physical Damage': '物理傷害', 'Critical Strike Chance': '暴擊率',
      'Attacks per Second': '每秒攻擊次數', 'Block Chance': '格擋率',
      Radius: '範圍', 'Limited to': '上限', 'Charm Slots': '護符欄位',
    },
    suppTags: {
      rune: '符文', bonded: '羈絆', enchant: '附魔', anoint: '塗油',
      corrupted: '腐化', corruption_upgrade: '腐化強化', implicit: '固有',
    },
    slotsHeading: '插槽與符文',
    socketsLabel: n => `插槽 ${n}`,
    stepCostHeading: '本步預計消耗',
    stepper: {
      heading: '製作步驟',
      step1Title: '1. 選擇詞綴或操作',
      step1Idle: '點選目標詞綴，或切換更多方式',
      step2Title: '2. 選通貨與輔助預兆',
      step2Idle: '挑選主材料並依需啟用預兆約束',
      step3Title: '3. 預覽影響與確認',
      step3Idle: '確認刪減目標、數值與機率提示',
      step3Ready: '配置已就緒，可執行此步',
      step3Pending: '請完成右側必須選項',
      step1TargetsPrefix: '目標：',
      step1RemovePrefix: '移除：',
    },
    panelMeta: {
      item: '01 · 裝備快照',
      actions: '02 · 篩選與輔助約束',
      outcomes: '03 · 校驗預覽與實現',
    },
    actionTags: {
      directed: '定向必出',
      desecrate: '褻瀆占位',
      reveal: '揭示詞池',
      rebuild: '整件重建',
      omensAvail: n => `可配 ${n} 預兆`,
    },
    probKnownTag: '定向 100%',
    probWeightTag: pct => `權重 ${pct}`,
    actionSearchPh: '搜尋通貨、精華、合金或骨頭…',
    groupTabs: { all: '全部', currency: '基礎通貨', bone: '褻瀆骸骨', essence: '精華', alloy: '合金', reveal: '褻瀆揭示' },
    catLabels: { currency: '基礎通貨', bone: '褻瀆骸骨', essence: '精華', alloy: '合金', reveal: '褻瀆揭示', omen: '輔助預兆' },
    onlyAvailableActions: '僅顯示目前可用',
    actionSummary: c => `共 ${c.total} 項 · 可用 ${c.available} · 待核 ${c.pending} · 不可用 ${c.blocked}`,
    goalQueryPh: '輸入詞綴關鍵字或精華/合金精確全名…',
    goalMaterialPh: '限定材料名稱（可選）…',
    goalMinPh: '下限',
    goalMaxPh: '上限',
    goalCompLabel: '分量',
    goalSearchBtn: '反查可用路線',
    goalHint: '支援設定單條詞綴關鍵字與目標數值區間，跨階段材料會標明前置稀有度要求。',
    goalEmpty: '沒有找到符合條件的單步詞綴選項。',
    applyGoalPick: '帶入此選項預覽',
    requiredRarityTag: list => `需先轉為：${list.map(r => I18N.tw.rarity[r] || r).join(' / ')}`,
    targetRangeTag: r => `目標區間 ${r[0]}–${r[1]}`,
    goalBindTag: (comp, r) => `目標限制：分量 ${comp + 1} 須在 ${r[0]}–${r[1]}`,
    unbindGoalBtn: '解除目標限制',
    goalViolationMsg: (val, comp, r) => `分量 ${comp + 1} 數值 ${val} 超出帶入目標區間 ${r[0]}–${r[1]}，請調整或點擊「解除目標限制」。`,
    goalShowMore: n => `展開全部（共 ${n} 條）`,
    goalShowLess: () => '收起至前 12 條',
    baseImplicitsLabel: '底材固有詞初值：',
    outcomesHeading: '結果配置與詞池選擇',
    noActionSelected: '請先從中間通貨清單或目標反查中選擇一項製作動作。',
    selectedAddsTitle: (cur, req) => `已選新增詞綴（${cur} / ${req}）`,
    addBoth: '剩餘兩個位置，須各選一條前綴和後綴',
    addNext: (p, s) => `下一條可選　前綴 ${p} · 後綴 ${s}`,
    addOnly: side => `下一條只能選${side}`,
    sideFull: side => `${side}已滿`,
    addReady: '本步詞綴已選齊',
    removeChip: '移除',
    fillMin: '最小',
    fillMid: '中位',
    fillMax: '最大',
    fillAllMin: '全填最小',
    fillAllMid: '全填中位',
    fillAllMax: '全填最大',
    outcomeSearchPh: '篩選結果詞綴、詞族或數值描述…',
    affixSide: { '': '全部位置', prefix: '前綴', suffix: '後綴' },
    onlyAvailableOutcomes: '僅看可用結果',
    catAll: '全部類別',
    multiCatHint: '點擊可單選，再次點擊可多選疊加',
    multiCatSelected: n => `已多選 ${n} 類`,
    outcomeStatus: { available: '可用', pending: '待核', blocked: '不可用' },
    prevPage: '上一頁',
    nextPage: '下一頁',
    pageRange: (off, len, tot) => `${tot ? off + 1 : 0}–${off + len} / 共 ${tot} 條`,
    corruptBranchTitle: '請選擇腐化測試分支',
    branchLabels: { unchanged: '腐化後屬性不變（僅標記已腐化）', destroyed: '摧毀裝備（結束後續製作）' },
    divineTitle: '神聖石重擲目標（設定模擬結果）',
    unresolvedNotice: '以下詞綴缺少可信區間，確認重擲後其數值將標為待核：',
    removePickHeading: '指定本次要被移除的詞綴（必選）',
    previewTitle: '即時模擬預覽',
    previewReady: '配置已完整，可提交執行此步製作',
    applyBtn: '確認執行此步',
    applyingBtn: '提交中…',
    simStartBtn: '啟動隨機模擬',
    simStartFreeBtn: '隨機抽取一次',
    simRunBtn: '繼續抽取',
    simRerollFreeBtn: '再隨機一次',
    simConfirmBtn: '確認並採用為下一步',
    simConfirmingBtn: '套用中…',
    simCancelBtn: '取消 / 放棄',
    simToggleFullCard: '查看完整裝備',
    simHideFullCard: '收起裝備',
    simStepBadge: (count, mode) => (mode === 'single_roll' ? `隨機單抽 · ${count} 次` : `隨機模擬 · 執行 ${count} 次`),
    simBaseUsedBadge: n => `底材 ×${n}`,
    simHeading: '隨機生成模擬',
    simTargetMissing: '先選擇一個明確的詞綴或裝備狀態目標。',
    simResetLabel: '未命中後重置到本階段起始裝備',
    simLimitLabel: '最多抽取次數',
    simRunSummary: (count, bases) => `已抽取 ${count} 次 · 底材計數 ${bases}`,
    simHit: '命中期望節點',
    simMiss: '未命中，使用實際結果繼續',
    simBlocked: '模擬停止',
    simMaterials: '累計材料',
    simClose: '收起模擬',
    simNextHeading: '下一個期望節點',
    simActionLabel: '下一步通貨',
    simGoalType: '目標方式',
    simGoalCount: '裝備詞綴數量',
    simGoalSpecific: '指定詞綴或狀態',
    simSearchTarget: '搜尋候選',
    simTargetQuery: '搜尋詞條名稱或詞族',
    simSelectTargets: '可接受的候選（可多選）',
    simTargetsAny: '選中的候選作為一組，命中其中任一項即可。',
    simTargetsAll: '多選條件會同時檢查，必須全部滿足。',
    simTargetsAdds: count => `本次動作預計新增 ${count} 條。每個目標組內任一候選可命中，多個目標組需同時滿足。`,
    simAddTargetGroup: '把選中候選加入目標組',
    simNoTargetGroups: '尚未添加目標組。每組任一候選命中即可，多組需要同時滿足。',
    simTargetGroup: '目標組',
    simRemoveTargetGroup: '移除',
    simTargetGroupLimit: '每阶段最多添加 6 组词缀条件。',
    simTotalAffixes: '顯性詞綴總數',
    simPrefixCount: '前綴數',
    simSuffixCount: '後綴數',
    simCarryTarget: '保留上一階段已命中的指定詞綴條件',
    simNextBtn: '建立下一階段',
    simOmenLabel: '輔助預兆',
    simSkipAnim: '跳過動畫 · 播最終結果',
    simSkipToEnd: '定格最終結果',
    simReplayFinal: '重播最終動畫',
    simReplayAll: '重播本輪',
    simPhaseBefore: '候選範圍鎖定中…',
    simPhaseReveal: '結果生效中…',
    simPhaseHit: '命中期望目標！',
    simPhaseRollComplete: '單次隨機結果已生成。',
    simPhaseMiss: '未命中目標，繼續下一次…',
    simPhaseStopped: '模擬已停止',
    simDiffFractured: '破裂鎖定',
    simDiffAdded: '新增',
    simDiffRemoved: '移除',
    simDiffRerolled: '重擲',
    simDiffTransformed: '揭示 / 變化',
    simPlayProgress: (i, total, attemptIdx) => `播放 ${i}/${total} · 第 ${attemptIdx} 次`,
    simCompressedHint: (shown, total) => `已節選 ${shown}/${total} 次（含起始與最終結果）`,
    simAttemptsHeading: '嘗試過程記錄',
    simAttemptsHint: '點擊任意記錄展開該次裝備卡並連動左側檢視屬性',
    simReplayRowBtn: '重播',
    simReplayCurrent: n => `重播 #${n} 動畫`,
    simJumpLatest: n => `返回最終結果 (#${n})`,
    simCandidateBadge: '候選範圍',
    simAddedSlotHint: side => (side === 'prefix' ? '前綴即將隨機新增…' : '後綴即將隨機新增…'),
    simStateChanged: (k, v) => `${k} → ${v}`,
    uniqueFallbackNotice: base => `暗金裝備不支援直接洗詞，已改用相同底材「${base}」為你建立空白模擬。`,
    staleResumeNotice: '上次的規劃記錄已不存在或已過期，已清除舊索引。',
    conflictResumeNotice: '底材、詞池或製作規則已更新，舊記錄無法按原規則重放，請重新建立規劃。',
    copyPlanId: '複製規劃 ID',
    copied: '已複製',
    pickTwoLoss: cur => `已選 ${cur} / 2 條，請選擇 2 條要刪除的詞綴`,
    omenClearedIncompatible: (name, reason) => `已自動清除不再適用的預兆「${name}」${reason ? `：${reason}` : ''}`,
    addsClearedIncompatible: (names, reason) => `切換預兆後，已選詞綴「${names}」不再相容並已清除${reason ? `（${reason}）` : ''}，請重新選擇。`,
    targetAddMismatch: '目前新增詞綴與所選目標不一致，請重新選擇目標詞綴或製作路徑。',
    tierLabel: t => (t ? `T${t}` : '定向'),
    ilvlReq: lv => (lv > 1 ? `iLvl ${lv}` : ''),
    statusText: { available: '可用', pending: '待核', blocked: '不可用' },
    impactReasons: {
      fractured: '已破裂排除',
      wrong_side: '非目標側排除',
      higher_level: '需求等級更高',
      not_desecrated: '非褻瀆詞排除',
      forced_target: '強制目標占位',
      desecrated: '褻瀆詞不可破裂',
      mark: '深淵印記不可破裂',
      unresolved: '區間待核',
      out_of_scope: '不在重擲範圍',
      fixed: '固定數值',
      placeholder: '占位詞條',
    },
    impactTags: {
      removableCandidate: '可刪候選',
      selectedRemoval: '待移除',
      fractureCandidate: '可破裂候選',
      selectedFracture: '破裂目標',
      divineCandidate: '可重擲',
    },
    impactSummary: {
      removalForced: n => `影響範圍：此步將清空全部 ${n} 條原詞綴`,
      removal: (cand, exclText) => `影響範圍：共 ${cand} 條可刪候選${exclText ? `（排除：${exclText}）` : ''}`,
      fracture: (cand, exclText) => `影響範圍：${cand} 條可破裂候選（命中 ${cand ? `1/${cand}` : '—'}）${exclText ? `（排除：${exclText}）` : ''}`,
      divine: (cand, exclText) => `影響範圍：共 ${cand} 條可重擲${exclText ? `（排除：${exclText}）` : ''}`,
    },
    prob: {
      singleRemoval: (num, den, pct, ev) => `指定刪除結果的機率（等機會模型）· ${num}/${den}${pct ? ` (${pct})` : ''}${ev ? ` · ${ev}` : ''}`,
      doubleRemovalKnown: (num, den, pct, singleNum, singleDen, singlePct) =>
        `指定刪除兩條機率：整組 ${num}/${den} (${pct}) · 單條被刪 ${singleNum}/${singleDen} (${singlePct})`,
      doubleRemovalPending: (combCount, n, singlePct) =>
        `選滿 2 條後計算整組機率（1/${combCount} · 單條約 ${2}/${n} ${singlePct}）`,
      directedKnown: '定向必中 · 100%（覆蓋全部合法分支，不含具體數值分布）',
      weightShare: (pct, candCount) =>
        `普通詞池權重占比：${pct}（合法候選 ${candCount} 條 · 僅作編年史詞池相對權重參考，非遊戲認證機率）`,
      fractureOdds: (n, pct) => `破裂指定詞綴機率（等機會模型）· 1/${n}${pct ? ` (${pct})` : ''}`,
      pendingLabel: '待核',
      goalDirected: '定向必中',
      goalDirectedPartial: '定向詞綴 · 數值區間待核',
      goalWeight: (pct, partial) => `權重占比 ${pct}${partial ? ' · 數值待核' : ''}`,
      goalPending: '機率待核',
    },
    materialsTotalHeading: '累計材料消耗',
    prices: {
      heading: '通貨成交折算', refresh: '更新成交價', refreshing: '查詢中…',
      noQuote: '暂无成交价',
      waiting: '尚無成交快照，背景會定時檢查，也可手動更新。',
      source: (league, hour, checked) => `GGG 國際服 · ${league || '賽季待核'} · 成交小時 ${hour || '—'} · 最近檢查 ${checked || '—'}`,
      stale: '最近一次更新失敗，以下保留上一份成交快照。',
      error: message => `更新失敗：${message}`,
      total: '神聖石總計', subtotal: '已報價小計',
      totalValue: value => `≈ ${value} 神聖石`,
      subtotalValue: (value, count) => `≈ ${value} 神聖石 · ${count} 項未報價`,
      stepValue: value => `≈ ${value} 神聖石`, stepSubtotal: (value, count) => `≈ ${value} 神聖石 · ${count} 項未報價`,
      stepMissing: '本步通貨暫無直接成交報價',
    },
    timeline: {
      heading: '製作時間線與步驟對比',
      refresh: '重新整理',
      initialFrame: '初始快照',
      currentTag: '目前',
      redoTag: '可重做分支',
      empty: '尚無歷史步驟。',
      compareFrom: '起點快照',
      compareTo: '終點快照',
      compareBtn: '對比快照',
      quickCompareInitial: '與初始對比',
      compareForward: '正向演變',
      compareBackward: '逆向對比',
      compareStepsCount: n => `間隔 ${n} 步`,
      compareMaterials: '區間消耗材料',
      compareStates: '裝備狀態變化',
      compareRemoved: '移除詞綴',
      compareAdded: '新增詞綴',
      compareModified: '重擲 / 變更詞綴',
      compareNoDiff: '兩個快照之間無裝備狀態或詞綴差異。',
      jumpCurrent: '跳至目前幀',
      pageInfo: (start, end, total) => `第 ${start}–${end} / 共 ${total} 幀`,
      beforeState: '改變前',
      afterState: '改變後',
      usedCurrency: '本步通貨',
      usedMaterialsRange: '區間通貨',
      noAffixes: '無顯性詞綴',
      diffRemovedTag: '移除',
      diffAddedTag: '新增',
      diffBeforeTag: '變更前',
      diffAfterTag: '變更後',
      linearHint: '展開查看線性步驟裝備卡牌對比',
      prefixShort: n => `前 ${n}`,
      suffixShort: n => `後 ${n}`,
      stateFields: {
        rarity: '稀有度', itemLevel: '物等', quality: '品質', sockets: '插槽',
        corrupted: '已腐化', mirrored: '已鏡像', sanctified: '已聖化',
        unidentified: '未鑑定', destroyed: '已摧毀', fractured: '含破裂詞', runes: '符文',
      },
    },
    matDetail: {
      inspectTip: '點擊查看通貨功能說明',
      closeLabel: '關閉',
      footerHint: '點擊卡片外或按 Esc 關閉 · 點擊預兆/通貨標籤可跳轉查看',
      viewOnDb: '編年史 ↗',
      secMechanism: '功能說明',
      secCompatOmens: '可搭配輔助預兆',
      secCompatPrimary: '適用主通貨',
      secStackable: '可疊加預兆',
      secCurrentStatus: '目前裝備狀態',
      props: {
        opType: '操作類型',
        rarityReq: '適用稀有度',
        rarityTo: '稀有度變化',
        minModLevel: '詞綴等級下限',
        maxItemLevel: '物品等級上限',
        branches: '定向詞綴分支',
        specialTag: '特殊機制',
        omenRule: '約束規則',
      },
      kinds: {
        add: '添加詞綴',
        upgrade: '精華升級',
        replace: '替換詞綴',
        remove: '移除詞綴',
        rebuild: '整件重鑄',
        desecrate: '褻瀆占位',
        reveal: '揭示褻瀆',
        fracture: '破裂鎖定',
        divine: '重擲數值',
        corrupt: '腐化裝備',
        double: '特殊狀態',
        omen: '輔助預兆',
      },
      descs: {
        boneScopeLabels: {
          accessory: '飾品（戒指 / 項鍊 / 腰帶）',
          weapon: '武器與箭袋',
          armour: '防具（頭盔 / 胸甲 / 手套 / 鞋子 / 盾牌 / 法器）',
        },
        addNormalToMagic: '為普通裝備添加 1 條詞綴，並將稀有度升級為魔法。',
        addMagic: '為仍有空位的魔法裝備額外添加 1 條詞綴。',
        addMagicToRare: '為魔法裝備添加 1 條詞綴，並將稀有度升級為稀有。',
        addRare: '為仍有前後綴空位的稀有裝備添加 1 條新詞綴。',
        addGeneric: '為符合條件的裝備添加隨機詞綴。',
        tierFloorNote: lv => `限定生成詞綴需求等級 ≥ ${lv}，過濾低階詞綴。`,
        upgradeEssence: '保留魔法裝備原有詞綴並升級為稀有，必定附加 1 條對應精華類型的詞綴。',
        replacePerfectEssence: '從稀有裝備隨機移除 1 條現有詞綴，並必定附加 1 條對應高階精華詞綴（可配左旋/右旋結晶預兆限定移除側）。',
        replaceAlloy: '從稀有裝備移除 1 條詞綴，並必定附加對應合金類別的專屬詞綴。',
        replaceChaos: '從稀有裝備隨機移除 1 條未破裂詞綴，並於空位隨機添加 1 條新詞綴（可搭配抹除或削切預兆縮小移除範圍）。',
        removeAnnul: '隨機移除魔法或稀有裝備上的 1 條未破裂詞綴（已破裂詞綴受保護）。',
        rebuildAlchemy: cnt => `清空原有詞綴，將普通或魔法裝備重鑄為附帶 ${cnt} 條隨機詞綴的稀有裝備。`,
        fracture: '從至少含有 4 條可破裂詞綴的稀有裝備中隨機鎖定 1 條，使其後續無法再被移除或洗掉。',
        divine: '在現有詞綴的階級區間內重擲顯性詞綴數值（搭配祝福預兆可改為僅重擲基底固有詞綴）。',
        corrupt: '使裝備進入已腐化狀態並鎖定後續常規製作；模擬器提供屬性不變與摧毀測試分支。',
        double: '建築師寶珠狀態通貨；模擬器提供對應測試分支預覽。',
        desecrateBase: scopeLbl => `為稀有${scopeLbl}增添 1 個「未揭示褻瀆詞綴」占位；若詞綴已滿，將替換 1 條未破裂詞綴（深淵印記優先原位替換）。`,
        desecrateMax: lv => `僅可用於物品等級 ≤ ${lv} 的裝備。`,
        desecrateMin: lv => `此占位在後續執行「揭示褻瀆詞綴」時，限定詞綴需求等級 ≥ ${lv}。`,
        reveal: '從當前底材合法的普通與專屬褻瀆詞池中揭示 1 條具體詞綴，取代未揭示占位。',
        createsMarkNote: '會先生成「深淵印記」占位詞綴，後續使用骸骨褻瀆時會優先原位替換該印記。',
        createsFractureNote: '加入的詞綴同時帶有「已破裂」與工藝標籤，後續無法被一般移除。',
        omenExplain: effText => `輔助預兆，與相容主通貨一同啟用並消耗：${effText}。`,
      },
    },
  },
  cn: {
    addAffix: '添加词缀',
    deleteAffix: '删除',
    moreMethods: '更多方式',
    backToAffixes: '返回词缀',
    modeSwitchAffix: '词缀模式',
    modeSwitchCurrency: '通货模式',
    cancelRevealBtn: '取消揭示',
    revealLockedBanner: '正在揭示亵渎词缀 · 其他通货已锁定',
    revealLockedHint: '揭示进行中，点击「取消揭示」后可改选其他通货',
    revealingTag: '揭示中',
    targetSearch: '搜索想添加的词缀…',
    materials: '可用通货',
    changeAffix: '换个词缀',
    needItem: '选择装备或底材开始规划。',
    chooseAffix: '选一条想添加的词缀，或直接删除装备上的一条词缀。',
    chooseMaterial: '选择通货，预览装备变化。',
    noRoute: '目前没有能一步达成的通货。',
    lockedAffix: '已破裂，无法删除',
    removeOnly: '随机删除一条',
    randomHint: '此处模拟指定结果，游戏内仍会随机决定。',
    replaceOne: '先删一条再添加',
    replaceAll: '清空原词缀后重建',
    randomAdd: '随机添加',
    directedAdd: '定向添加',
    optionalOmens: '可选预兆',
    secondRemoval: '再选一条要删除的词缀',
    odds: '指定删除结果的概率（等机会模型）',
    loseAll: '此步会清空全部原词缀',
    loading: '加载中…',
    reveal: '揭示',
    desecrate: '亵渎',
    removeTwo: '删除两条',
    addTwo: '最多添加两条',
    lowest: '优先移除需求等级最低的词缀',
    pickLoss: '选择要删除的词缀',
    willRemove: '待删除',
    noMatches: '找不到匹配的词缀',
    upgradeTo: '添加后升为',
    rebuild: '重建',
    heading: '通货制作模拟器',
    sub: '基于本机词池与 PoB 互斥规则的单件装备模拟制作台 · 不联网、不操作游戏',
    fromBuildLabel: '从当前配装带入',
    loadBuildItem: '载入此装备',
    blankBaseLabel: '起始装备',
    template: { open: '设定底子模板', close: '收起模板', start: '以此底子开始制作', title: '第 0 步 · 已有词缀',
      hint: '先选底材，再点选已有词缀。起始装备不消耗通货，确认后建立独立规划。', bases: '选择底材', mods: '可选词缀',
      normal: '普通底材没有显性词缀。请切换为魔法或稀有。', empty: '尚未加入已有词缀', reset: '清空词缀',
      change: '更换底材会清空当前起始词缀，确定更换？', fracture: '已破裂', values: '请按标示的范围填写数值',
      req: { str: '力', dex: '敏', int: '智' } },
    pathOdds: '本步指定路径', pathEstimate: '本步路径估算', pathNote: '按指定顺序及阶级计算，采用编年史权重，不含具体数值。非官方概率。',
    pathUnknown: '分布待核，无法合计', weightRatio: '目标权重 / 合法池总权重', candidates: '候选',
    pathNoRoll: '定向结果仅保证词缀，不含指定数值。', templatePending: '此底材的词池或规则待核，请选择其他底材。',
    catAny: '全部类别',
    rarityLabel: '稀有度',
    ilvlLabel: '物品等级',
    allSubtypes: '全部子分类',
    baseSearchPh: '底材筛选…',
    currentSide: '当前',
    referenceSide: '参照',
    capacityAfter: (p, s) => `预计上限：前缀 ${p} · 后缀 ${s}`,
    branchesCount: n => `${n} 个结果分支`,
    omensCount: n => `${n} 种可用预兆`,
    startBlankBtn: '新建空白制作',
    recentLabel: '最近规划',
    resumePlaceholder: '选择历史规划恢复…',
    undoBtn: '撤销',
    redoBtn: '重做',
    clearBtn: '清空快照',
    stepLabel: n => `第 ${n} 步`,
    rarity: { normal: '普通', magic: '魔法', rare: '稀有', unique: '传奇' },
    prefixCap: (cur, max) => `前缀 ${cur} / ${max}`,
    suffixCap: (cur, max) => `后缀 ${cur} / ${max}`,
    implicitHeading: '基底 / 固有词缀',
    prefixHeading: '前缀',
    suffixHeading: '后缀',
    otherHeading: '补充 / 状态词条',
    removeTargetBtn: '选为移除目标',
    removeSelectedBtn: '已选为移除目标',
    fractureTargetBtn: '选为破裂目标',
    fractureSelectedBtn: '已选为破裂目标',
    itemFlags: {
      corrupted: '已腐化',
      destroyed: '已摧毁',
      fractured: '含破裂词',
      mirrored: '已镜像',
      sanctified: '已圣化',
      unidentified: '未鉴定',
      desecrated: '亵渎',
      mark: '深渊印记',
      unrevealed: '未揭示',
      crafted: '工艺',
      unresolvedRoll: '待重掷区间待核',
      contributesFalse: '不计属性收益',
    },
    lastStepHeading: '本步变更明细',
    stepRemoved: '移除',
    stepAdded: '新增',
    stepChanged: '重掷前后',
    modeActions: '按通货 / 精华 / 骨头',
    modeGoal: '按目标词条反查',
    omenHeading: '预兆（可叠加组合）',
    omenNone: '不使用预兆',
    omenStackHint: '可与当前预兆叠加',
    revealAffix: '揭示词缀',
    revealReroll: '重掷整组揭示选项一次',
    revealPriorityHint: '点击词缀旁的标记循环设置金、银、铜三档优先级，同一档可选多条。',
    revealPrioritySet: '设优先',
    revealPriorityOff: '不参与',
    revealPriorityLabels: ['', '金 · Top 1', '银 · Top 2', '铜 · Top 3'],
    revealOfferFirst: '第一次揭示',
    revealOfferEcho: '深渊回响重掷',
    revealOfferSelected: '自动选中',
    revealManualDraw: '抽取三条揭示选项',
    revealManualReroll: '使用深渊回响重掷整组',
    revealManualChoose: '选择这条揭示结果',
    revealManualHint: '服务端会生成三条互不重复的候选，选中后才写入装备快照。',
    revealGuaranteed: '保底槽位',
    revealPools: { amanamu: '阿玛纳姆', kurgal: '库尔加尔', ulaman: '乌拉曼' },
    revealPriorityBoardTitle: '揭示优先级目标（模拟自动择词）',
    revealPriorityClear: '清空优先级',
    revealPriorityEmpty: '尚未设置优先级（将随机抽选）',
    revealManualTitle: '手动三选一揭示',
    revealManualDiscard: '放弃本组',
    revealManualPrevGroup: '查看首轮已弃用候选（3 条）',
    revealManualChooseCta: '点击采用',
    revealManualEchoUsed: '已使用深渊回响 · 最后一组',
    revealManualDrawErr: '生成揭示候选失败',
    revealManualRerollErr: '深渊回响重掷失败',
    revealManualSelectErr: '应用揭示结果失败',
    revealStageTrayTitle: '本轮三选一揭示候选',
    auxHeader: '辅助预兆 · 约束生效范围',
    auxEmptyHint: '此通货暂无适用辅助预兆',
    omenEffect: eff => {
      const parts = [];
      if (eff.remove === 'prefix') parts.push('仅移除前缀');
      if (eff.remove === 'suffix') parts.push('仅移除后缀');
      if (eff.add === 'prefix') parts.push('必出前缀');
      if (eff.add === 'suffix') parts.push('必出后缀');
      if (eff.removeCount === 2) parts.push('一次移除两条');
      if (eff.addCount === 2) parts.push('一次添加两条');
      if (eff.lowest) parts.push('优先移除最低需求等级');
      if (eff.desecrated) parts.push('仅移除亵渎词');
      if (eff.implicitOnly) parts.push('仅重掷基底固有');
      if (eff.revealRerolls) parts.push('重掷整组揭示选项一次');
      if (eff.revealGuaranteedPool) {
        const poolName = I18N.cn.revealPools?.[eff.revealGuaranteedPool] || '';
        parts.push(`三选一中保证 1 条${poolName}深渊词`);
      }
      return parts.join(' · ') || '预兆效果';
    },
    omenScopeTag: eff => {
      if (eff.add) return '方向限定';
      if (eff.remove) return '移除侧限定';
      if (eff.removeCount || eff.addCount) return '双倍数量';
      if (eff.lowest) return '阶级优先';
      if (eff.desecrated) return '亵渎限定';
      if (eff.implicitOnly) return '仅重掷固有';
      if (eff.revealRerolls) return `揭示重掷 ×${eff.revealRerolls}`;
      if (eff.revealGuaranteedPool) return `${I18N.cn.revealPools?.[eff.revealGuaranteedPool] || '深渊'}保底`;
      return '辅助';
    },
    minLevelTag: lv => `词缀等级 ≥ ${lv}`,
    maxLevelTag: lv => `物等 ≤ ${lv}`,
    revealMinLevelTag: lv => `揭示 ≥ L${lv}`,
    elevatedTag: '印记升阶',
    maxRoll: '满',
    rollPctTip: pct => `数值品质 ${pct}%`,
    poolLabels: {
      normal: '普通池',
      essence: '精华',
      alloy: '合金',
      exclusive: '专属',
      desecrated: '亵渎',
      unrevealed: '未揭示',
      base_implicit: '底材固有',
      crafted: '工艺',
    },
    propLabels: {
      Quality: '品质', 'Item Level': '物品等级', LevelReq: '需求等级',
      Armour: '护甲', Armor: '护甲', Evasion: '闪避', 'Energy Shield': '能量护盾',
      'Runic Ward': '符文护卫', Spirit: '精魂', Sockets: '插槽', Rune: '镶嵌符文',
      'Physical Damage': '物理伤害', 'Critical Strike Chance': '暴击率',
      'Attacks per Second': '每秒攻击次数', 'Block Chance': '格挡率',
      Radius: '范围', 'Limited to': '上限', 'Charm Slots': '咒符槽位',
    },
    suppTags: {
      rune: '符文', bonded: '羁绊', enchant: '附魔', anoint: '涂灌',
      corrupted: '腐化', corruption_upgrade: '腐化强化', implicit: '固有',
    },
    slotsHeading: '插槽与符文',
    socketsLabel: n => `插槽 ${n}`,
    stepCostHeading: '本步预计消耗',
    stepper: {
      heading: '制作步骤',
      step1Title: '1. 选择词缀或操作',
      step1Idle: '点选目标词缀，或切换更多方式',
      step2Title: '2. 选通货与辅助预兆',
      step2Idle: '挑选主材料并按需启用预兆约束',
      step3Title: '3. 预览影响与确认',
      step3Idle: '确认删减目标、数值与概率提示',
      step3Ready: '配置已就绪，可执行此步',
      step3Pending: '请完成右侧必选项',
      step1TargetsPrefix: '目标：',
      step1RemovePrefix: '移除：',
    },
    panelMeta: {
      item: '01 · 装备快照',
      actions: '02 · 筛选与辅助约束',
      outcomes: '03 · 校验预览与实现',
    },
    actionTags: {
      directed: '定向必出',
      desecrate: '亵渎占位',
      reveal: '揭示词池',
      rebuild: '整件重建',
      omensAvail: n => `可配 ${n} 预兆`,
    },
    probKnownTag: '定向 100%',
    probWeightTag: pct => `权重 ${pct}`,
    actionSearchPh: '搜索通货、精华、合金或骨头…',
    groupTabs: { all: '全部', currency: '基础通货', bone: '亵渎骸骨', essence: '精华', alloy: '合金', reveal: '亵渎揭示' },
    catLabels: { currency: '基础通货', bone: '亵渎骸骨', essence: '精华', alloy: '合金', reveal: '亵渎揭示', omen: '辅助预兆' },
    onlyAvailableActions: '仅显示当前可用',
    actionSummary: c => `共 ${c.total} 项 · 可用 ${c.available} · 待核 ${c.pending} · 不可用 ${c.blocked}`,
    goalQueryPh: '输入词缀关键字或精华/合金精确全名…',
    goalMaterialPh: '限定材料名称（可选）…',
    goalMinPh: '下限',
    goalMaxPh: '上限',
    goalCompLabel: '分量',
    goalSearchBtn: '反查可用路线',
    goalHint: '支持设置单条词缀关键字与目标数值区间，跨阶段材料会标明前置稀有度要求。',
    goalEmpty: '没有找到符合条件的单步词缀选项。',
    applyGoalPick: '带入此选项预览',
    requiredRarityTag: list => `需先转为：${list.map(r => I18N.cn.rarity[r] || r).join(' / ')}`,
    targetRangeTag: r => `目标区间 ${r[0]}–${r[1]}`,
    goalBindTag: (comp, r) => `目标限制：分量 ${comp + 1} 须在 ${r[0]}–${r[1]}`,
    unbindGoalBtn: '解除目标限制',
    goalViolationMsg: (val, comp, r) => `分量 ${comp + 1} 数值 ${val} 超出带入目标区间 ${r[0]}–${r[1]}，请调整或点击「解除目标限制」。`,
    goalShowMore: n => `展开全部（共 ${n} 条）`,
    goalShowLess: () => '收起至前 12 条',
    baseImplicitsLabel: '底材固有词初值：',
    outcomesHeading: '结果配置与词池选择',
    noActionSelected: '请先从通货列表或目标反查中选择一项制作动作。',
    selectedAddsTitle: (cur, req) => `已选新增词缀（${cur} / ${req}）`,
    addBoth: '剩余两个位置，须各选一条前缀和后缀',
    addNext: (p, s) => `下一条可选　前缀 ${p} · 后缀 ${s}`,
    addOnly: side => `下一条只能选${side}`,
    sideFull: side => `${side}已满`,
    addReady: '本步词缀已选齐',
    removeChip: '移除',
    fillMin: '最小',
    fillMid: '中位',
    fillMax: '最大',
    fillAllMin: '全填最小',
    fillAllMid: '全填中位',
    fillAllMax: '全填最大',
    outcomeSearchPh: '筛选结果词缀、词族或数值描述…',
    affixSide: { '': '全部位置', prefix: '前缀', suffix: '后缀' },
    onlyAvailableOutcomes: '仅看可用结果',
    catAll: '全部类别',
    multiCatHint: '点击可单选，再次点击可多选叠加',
    multiCatSelected: n => `已选 ${n} 类`,
    outcomeStatus: { available: '可用', pending: '待核', blocked: '不可用' },
    prevPage: '上一页',
    nextPage: '下一页',
    pageRange: (off, len, tot) => `${tot ? off + 1 : 0}–${off + len} / 共 ${tot} 条`,
    corruptBranchTitle: '请选择腐化测试分支',
    branchLabels: { unchanged: '腐化后属性不变（仅标记已腐化）', destroyed: '摧毁装备（结束后续制作）' },
    divineTitle: '神圣石重掷目标（设定模拟结果）',
    unresolvedNotice: '以下词缀缺少可信区间，确认重掷后其数值将标为待核：',
    removePickHeading: '指定本次要被移除的词缀（必选）',
    previewTitle: '实时模拟预览',
    previewReady: '配置已完整，可提交执行此步制作',
    applyBtn: '确认执行此步',
    applyingBtn: '提交中…',
    simStartBtn: '启动随机模拟',
    simStartFreeBtn: '随机抽取一次',
    simRunBtn: '继续抽取',
    simRerollFreeBtn: '再随机一次',
    simConfirmBtn: '确认并采用为下一步',
    simConfirmingBtn: '应用中…',
    simCancelBtn: '取消 / 放弃',
    simToggleFullCard: '查看完整装备',
    simHideFullCard: '收起装备',
    simStepBadge: (count, mode) => (mode === 'single_roll' ? `随机单抽 · ${count} 次` : `随机模拟 · 执行 ${count} 次`),
    simBaseUsedBadge: n => `底材 ×${n}`,
    simHeading: '随机生成模拟',
    simTargetMissing: '先选择一个明确的词缀或装备状态目标。',
    simResetLabel: '未命中后重置到本阶段起始装备',
    simLimitLabel: '最多抽取次数',
    simRunSummary: (count, bases) => `已抽取 ${count} 次 · 底材计数 ${bases}`,
    simHit: '命中期望节点',
    simMiss: '未命中，使用实际结果继续',
    simBlocked: '模拟停止',
    simMaterials: '累计材料',
    simClose: '收起模拟',
    simNextHeading: '下一个期望节点',
    simActionLabel: '下一步通货',
    simGoalType: '目标方式',
    simGoalCount: '装备词缀数量',
    simGoalSpecific: '指定词缀或状态',
    simSearchTarget: '搜索候选',
    simTargetQuery: '搜索词条名称或词族',
    simSelectTargets: '可接受的候选（可多选）',
    simTargetsAny: '选中的候选作为一组，命中其中任意一项即可。',
    simTargetsAll: '多选条件会同时检查，必须全部满足。',
    simTargetsAdds: count => `本次动作预计新增 ${count} 条。每个目标组内任一候选可命中，多个目标组需同时满足。`,
    simAddTargetGroup: '把选中候选加入目标组',
    simNoTargetGroups: '尚未添加目标组。每组任一候选命中即可，多组需要同时满足。',
    simTargetGroup: '目标组',
    simRemoveTargetGroup: '移除',
    simTargetGroupLimit: '每阶段最多添加 6 组词缀条件。',
    simTotalAffixes: '显性词缀总数',
    simPrefixCount: '前缀数',
    simSuffixCount: '后缀数',
    simCarryTarget: '保留上一阶段已命中的指定词缀条件',
    simNextBtn: '建立下一阶段',
    simOmenLabel: '辅助预兆',
    simSkipAnim: '跳过动画 · 播最终结果',
    simSkipToEnd: '定格最终结果',
    simReplayFinal: '重播最终动画',
    simReplayAll: '重播本轮',
    simPhaseBefore: '候选范围锁定中…',
    simPhaseReveal: '结果生效中…',
    simPhaseHit: '命中期望目标！',
    simPhaseRollComplete: '单次随机结果已生成。',
    simPhaseMiss: '未命中目标，继续下一次…',
    simPhaseStopped: '模拟已停止',
    simDiffFractured: '破裂锁定',
    simDiffAdded: '新增',
    simDiffRemoved: '移除',
    simDiffRerolled: '重掷',
    simDiffTransformed: '揭示 / 变化',
    simPlayProgress: (i, total, attemptIdx) => `播放 ${i}/${total} · 第 ${attemptIdx} 次`,
    simCompressedHint: (shown, total) => `已节选 ${shown}/${total} 次（含起始与最终结果）`,
    simAttemptsHeading: '尝试过程记录',
    simAttemptsHint: '点击任意记录展开该次装备卡并联动左侧查看属性',
    simReplayRowBtn: '重播',
    simReplayCurrent: n => `重播 #${n} 动画`,
    simJumpLatest: n => `返回最终结果 (#${n})`,
    simCandidateBadge: '候选范围',
    simAddedSlotHint: side => (side === 'prefix' ? '前缀即将随机新增…' : '后缀即将随机新增…'),
    simStateChanged: (k, v) => `${k} → ${v}`,
    uniqueFallbackNotice: base => `暗金装备不支持直接洗词，已改用相同底材「${base}」为你建立空白模拟。`,
    staleResumeNotice: '上次的规划记录已不存在或已过期，已清除旧索引。',
    conflictResumeNotice: '底材、词池或制作规则已更新，旧记录无法按原规则重放，请重新建立规划。',
    copyPlanId: '复制规划 ID',
    copied: '已复制',
    pickTwoLoss: cur => `已选 ${cur} / 2 条，请选择 2 条要删除的词缀`,
    omenClearedIncompatible: (name, reason) => `已自动清除不再适用的预兆「${name}」${reason ? `：${reason}` : ''}`,
    addsClearedIncompatible: (names, reason) => `切换预兆后，已选词缀「${names}」不再兼容并已清除${reason ? `（${reason}）` : ''}，请重新选择。`,
    targetAddMismatch: '当前新增词缀与所选目标不一致，请重新选择目标词缀或制作路径。',
    tierLabel: t => (t ? `T${t}` : '定向'),
    ilvlReq: lv => (lv > 1 ? `iLvl ${lv}` : ''),
    statusText: { available: '可用', pending: '待核', blocked: '不可用' },
    impactReasons: {
      fractured: '已破裂排除',
      wrong_side: '非目标侧排除',
      higher_level: '需求等级更高',
      not_desecrated: '非亵渎词排除',
      forced_target: '强制目标占位',
      desecrated: '亵渎词不可破裂',
      mark: '深渊印记不可破裂',
      unresolved: '区间待核',
      out_of_scope: '不在重掷范围',
      fixed: '固定数值',
      placeholder: '占位词条',
    },
    impactTags: {
      removableCandidate: '可删候选',
      selectedRemoval: '待移除',
      fractureCandidate: '可破裂候选',
      selectedFracture: '破裂目标',
      divineCandidate: '可重掷',
    },
    impactSummary: {
      removalForced: n => `影响范围：此步将清空全部 ${n} 条原词缀`,
      removal: (cand, exclText) => `影响范围：共 ${cand} 条可删候选${exclText ? `（排除：${exclText}）` : ''}`,
      fracture: (cand, exclText) => `影响范围：${cand} 条可破裂候选（命中 ${cand ? `1/${cand}` : '—'}）${exclText ? `（排除：${exclText}）` : ''}`,
      divine: (cand, exclText) => `影响范围：共 ${cand} 条可重掷${exclText ? `（排除：${exclText}）` : ''}`,
    },
    prob: {
      singleRemoval: (num, den, pct, ev) => `指定删除结果的概率（等机会模型）· ${num}/${den}${pct ? ` (${pct})` : ''}${ev ? ` · ${ev}` : ''}`,
      doubleRemovalKnown: (num, den, pct, singleNum, singleDen, singlePct) =>
        `指定删除两条概率：整组 ${num}/${den} (${pct}) · 单条被删 ${singleNum}/${singleDen} (${singlePct})`,
      doubleRemovalPending: (combCount, n, singlePct) =>
        `选满 2 条后计算整组概率（1/${combCount} · 单条约 ${2}/${n} ${singlePct}）`,
      directedKnown: '定向必中 · 100%（覆盖全部合法分支，不含具体数值分布）',
      weightShare: (pct, candCount) =>
        `普通词池权重占比：${pct}（合法候选 ${candCount} 条 · 仅作编年史词池相对权重参考，非游戏认证概率）`,
      fractureOdds: (n, pct) => `破裂指定词缀概率（等机会模型）· 1/${n}${pct ? ` (${pct})` : ''}`,
      pendingLabel: '待核',
      goalDirected: '定向必中',
      goalDirectedPartial: '定向词缀 · 数值区间待核',
      goalWeight: (pct, partial) => `权重占比 ${pct}${partial ? ' · 数值待核' : ''}`,
      goalPending: '概率待核',
    },
    materialsTotalHeading: '累计材料消耗',
    prices: {
      heading: '通货成交折算', refresh: '更新成交价', refreshing: '查询中…',
      noQuote: '暂无成交价',
      waiting: '尚无成交快照，后台会定时检查，也可手动更新。',
      source: (league, hour, checked) => `GGG 国际服 · ${league || '赛季待核'} · 成交小时 ${hour || '—'} · 最近检测 ${checked || '—'}`,
      stale: '最近一次更新失败，以下保留上一份成交快照。',
      error: message => `更新失败：${message}`,
      total: '神圣石总计', subtotal: '已报价小计',
      totalValue: value => `≈ ${value} 神圣石`,
      subtotalValue: (value, count) => `≈ ${value} 神圣石 · ${count} 项未报价`,
      stepValue: value => `≈ ${value} 神圣石`, stepSubtotal: (value, count) => `≈ ${value} 神圣石 · ${count} 项未报价`,
      stepMissing: '本步通货暂无线成交报价',
    },
    timeline: {
      heading: '制作时间线与步骤对比',
      refresh: '刷新',
      initialFrame: '初始快照',
      currentTag: '当前',
      redoTag: '可重做分支',
      empty: '暂无历史步骤。',
      compareFrom: '起点快照',
      compareTo: '终点快照',
      compareBtn: '对比快照',
      quickCompareInitial: '与初始对比',
      compareForward: '正向演变',
      compareBackward: '逆向对比',
      compareStepsCount: n => `间隔 ${n} 步`,
      compareMaterials: '区间消耗材料',
      compareStates: '装备状态变化',
      compareRemoved: '移除词缀',
      compareAdded: '新增词缀',
      compareModified: '重掷 / 变更词缀',
      compareNoDiff: '两个快照之间无装备状态或词缀差异。',
      jumpCurrent: '跳至当前帧',
      pageInfo: (start, end, total) => `第 ${start}–${end} / 共 ${total} 帧`,
      beforeState: '改变前',
      afterState: '改变后',
      usedCurrency: '本步通货',
      usedMaterialsRange: '区间通货',
      noAffixes: '无显性词缀',
      diffRemovedTag: '移除',
      diffAddedTag: '新增',
      diffBeforeTag: '变更前',
      diffAfterTag: '变更后',
      linearHint: '展开查看线性步骤装备卡牌对比',
      prefixShort: n => `前 ${n}`,
      suffixShort: n => `后 ${n}`,
      stateFields: {
        rarity: '稀有度', itemLevel: '物等', quality: '品质', sockets: '插槽',
        corrupted: '已腐化', mirrored: '已镜像', sanctified: '已圣化',
        unidentified: '未鉴定', destroyed: '已摧毁', fractured: '含破裂词', runes: '符文',
      },
    },
    matDetail: {
      inspectTip: '点击查看通货功能说明',
      closeLabel: '关闭',
      footerHint: '点击卡片外或按 Esc 关闭 · 点击预兆/通货标签可跳转查看',
      viewOnDb: '编年史 ↗',
      secMechanism: '功能说明',
      secCompatOmens: '可搭配辅助预兆',
      secCompatPrimary: '适用主通货',
      secStackable: '可叠加预兆',
      secCurrentStatus: '当前装备状态',
      props: {
        opType: '操作类型',
        rarityReq: '适用稀有度',
        rarityTo: '稀有度变化',
        minModLevel: '词缀等级下限',
        maxItemLevel: '物品等级上限',
        branches: '定向词缀分支',
        specialTag: '特殊机制',
        omenRule: '约束规则',
      },
      kinds: {
        add: '添加词缀',
        upgrade: '精华升级',
        replace: '替换词缀',
        remove: '移除词缀',
        rebuild: '整件重铸',
        desecrate: '亵渎占位',
        reveal: '揭示亵渎',
        fracture: '破裂锁定',
        divine: '重掷数值',
        corrupt: '腐化装备',
        double: '特殊状态',
        omen: '辅助预兆',
      },
      descs: {
        boneScopeLabels: {
          accessory: '饰品（戒指 / 项链 / 腰带）',
          weapon: '武器与箭袋',
          armour: '防具（头盔 / 胸甲 / 手套 / 鞋子 / 盾牌 / 轻盾 / 法器）',
        },
        addNormalToMagic: '为普通装备添加 1 条词缀，并将稀有度升级为魔法。',
        addMagic: '为仍有空位的魔法装备额外添加 1 条词缀。',
        addMagicToRare: '为魔法装备添加 1 条词缀，并将稀有度升级为稀有。',
        addRare: '为仍有前后缀空位的稀有装备添加 1 条新词缀。',
        addGeneric: '为符合条件的装备添加随机词缀。',
        tierFloorNote: lv => `限定生成词缀需求等级 ≥ ${lv}，过滤低阶词缀。`,
        upgradeEssence: '保留魔法装备原有词缀并升级为稀有，必定附加 1 条对应精华类型的词缀。',
        replacePerfectEssence: '从稀有装备随机移除 1 条现有词缀，并必定附加 1 条对应高阶精华词缀（可配左旋/右旋结晶预兆限定移除侧）。',
        replaceAlloy: '从稀有装备移除 1 条词缀，并必定附加对应合金类别的专属词缀。',
        replaceChaos: '从稀有装备随机移除 1 条未破裂词缀，并于空位随机添加 1 条新词缀（可搭配抹除或削切预兆缩小移除范围）。',
        removeAnnul: '随机移除魔法或稀有装备上的 1 条未破裂词缀（已破裂词缀受保护）。',
        rebuildAlchemy: cnt => `清空原有词缀，将普通或魔法装备重铸为附带 ${cnt} 条随机词缀的稀有装备。`,
        fracture: '从至少含有 4 条可破裂词缀的稀有装备中随机锁定 1 条，使其后续无法再被移除或洗掉。',
        divine: '在现有词缀的阶级区间内重掷显性词缀数值（搭配祝福预兆可改为仅重掷基底固有词缀）。',
        corrupt: '使装备进入已腐化状态并锁定后续常规制作；模拟器提供属性不变与摧毁测试分支。',
        double: '建筑师宝珠状态通货；模拟器提供对应测试分支预览。',
        desecrateBase: scopeLbl => `为稀有${scopeLbl}增添 1 个「未揭示亵渎词缀」占位；若词缀已满，将替换 1 条未破裂词缀（深渊印记优先原位替换）。`,
        desecrateMax: lv => `仅可用于物品等级 ≤ ${lv} 的装备。`,
        desecrateMin: lv => `此占位在后续执行「揭示亵渎词缀」时，限定词缀需求等级 ≥ ${lv}。`,
        reveal: '从当前底材合法的普通与专属亵渎词池中揭示 1 条具体词缀，取代未揭示占位。',
        createsMarkNote: '会先生成「深渊印记」占位词缀，后续使用骸骨亵渎时会优先原位替换该印记。',
        createsFractureNote: '加入的词缀同时带有「已破裂」与工艺标签，后续无法被一般移除。',
        omenExplain: effText => `辅助预兆，与兼容主通货一同启用并消耗：${effText}。`,
      },
    },
  },
  en: {
    addAffix: 'Add modifier',
    deleteAffix: 'Remove',
    moreMethods: 'More options',
    backToAffixes: 'Back to modifiers',
    modeSwitchAffix: 'Affix mode',
    modeSwitchCurrency: 'Currency mode',
    cancelRevealBtn: 'Cancel reveal',
    revealLockedBanner: 'Revealing desecrated affix · other currencies locked',
    revealLockedHint: 'Cancel reveal first to select another currency',
    revealingTag: 'Revealing',
    targetSearch: 'Search for a modifier…',
    materials: 'Available materials',
    changeAffix: 'Change modifier',
    needItem: 'Choose an item or base to start.',
    chooseAffix: 'Pick a modifier to add or remove one on the item.',
    chooseMaterial: 'Pick a material to preview the changes.',
    noRoute: 'No single step can achieve this now.',
    lockedAffix: 'Fractured modifier cannot be removed',
    removeOnly: 'Remove one at random',
    randomHint: 'This previews your choice. The in-game result is random.',
    replaceOne: 'Remove one, then add',
    replaceAll: 'Replace all modifiers',
    randomAdd: 'Random addition',
    directedAdd: 'Targeted addition',
    optionalOmens: 'Optional omens',
    secondRemoval: 'Choose a second modifier to remove',
    odds: 'Chance of the selected removal (equal odds)',
    loseAll: 'This replaces all existing modifiers',
    loading: 'Loading…',
    reveal: 'Reveal',
    desecrate: 'Desecrate',
    removeTwo: 'Remove two',
    addTwo: 'Add up to two',
    lowest: 'Remove the lowest required level',
    pickLoss: 'Choose a modifier to remove',
    willRemove: 'To remove',
    noMatches: 'No matching modifiers',
    upgradeTo: 'Upgrade to',
    rebuild: 'Rebuild',
    heading: 'Currency Crafting Simulator',
    sub: 'Single-item workbench backed by local mod pools & PoB exclusion groups · Offline only',
    fromBuildLabel: 'Load from active build',
    loadBuildItem: 'Load Item',
    blankBaseLabel: 'Starting item',
    template: { open: 'Set up a base', close: 'Collapse setup', start: 'Start crafting with this item', title: 'Step 0 · Existing mods',
      hint: 'Select a base and its existing mods. Confirm to start a new plan with no currency spent.', bases: 'Select base', mods: 'Eligible mods',
      normal: 'Normal items have no explicit mods. Switch to Magic or Rare.', empty: 'No existing mods selected', reset: 'Clear mods',
      change: 'Changing the base clears the selected starting mods. Continue?', fracture: 'Fractured', values: 'Enter values within the indicated ranges',
      req: { str: 'Str', dex: 'Dex', int: 'Int' } },
    pathOdds: 'Selected step', pathEstimate: 'Estimated step chance', pathNote: 'PoE2DB weights for the chosen order and tiers. Excludes exact rolls. Unofficial estimate.',
    pathUnknown: 'Unknown distribution, no combined chance', weightRatio: 'Target weight / eligible weight', candidates: 'Candidates',
    pathNoRoll: 'The guaranteed modifier excludes exact rolls.', templatePending: 'This base still needs pool or rule review. Select another base.',
    catAny: 'All Categories',
    multiCatHint: 'Click to toggle single or multi-select',
    multiCatSelected: n => `${n} selected`,
    rarityLabel: 'Rarity',
    ilvlLabel: 'Item Level',
    allSubtypes: 'All Subtypes',
    baseSearchPh: 'Filter base…',
    currentSide: 'Current',
    referenceSide: 'Reference',
    capacityAfter: (p, s) => `Cap after: Prefix ${p} · Suffix ${s}`,
    branchesCount: n => `${n} branches`,
    omensCount: n => `${n} omens`,
    startBlankBtn: 'Start Blank Craft',
    recentLabel: 'Recent Plans',
    resumePlaceholder: 'Resume saved plan…',
    undoBtn: 'Undo',
    redoBtn: 'Redo',
    clearBtn: 'Clear',
    stepLabel: n => `Step ${n}`,
    rarity: { normal: 'Normal', magic: 'Magic', rare: 'Rare', unique: 'Unique' },
    prefixCap: (cur, max) => `Prefix ${cur} / ${max}`,
    suffixCap: (cur, max) => `Suffix ${cur} / ${max}`,
    implicitHeading: 'Implicits',
    prefixHeading: 'Prefixes',
    suffixHeading: 'Suffixes',
    otherHeading: 'Supplemental / Status',
    removeTargetBtn: 'Mark as removal target',
    removeSelectedBtn: 'Selected for removal',
    fractureTargetBtn: 'Target for Fracture',
    fractureSelectedBtn: 'Fracture Target',
    itemFlags: {
      corrupted: 'Corrupted',
      destroyed: 'Destroyed',
      fractured: 'Fractured',
      mirrored: 'Mirrored',
      sanctified: 'Sanctified',
      unidentified: 'Unidentified',
      desecrated: 'Desecrated',
      mark: 'Abyss Mark',
      unrevealed: 'Unrevealed',
      crafted: 'Crafted',
      unresolvedRoll: 'Roll Unverified',
      contributesFalse: 'No Stat Contribution',
    },
    lastStepHeading: 'Last Step Changes',
    stepRemoved: 'Removed',
    stepAdded: 'Added',
    stepChanged: 'Rerolled',
    modeActions: 'Currencies / Essences / Bones',
    modeGoal: 'Reverse Lookup by Goal',
    omenHeading: 'Omens (Stackable)',
    omenNone: 'No Omen',
    omenStackHint: 'Stackable with active omen',
    revealAffix: 'Reveal modifier',
    revealReroll: 'Reroll the full set of reveal options once',
    revealPriorityHint: 'Click the marker beside an affix to cycle gold, silver, and bronze priority. Multiple affixes can share a rank.',
    revealPrioritySet: 'Set priority',
    revealPriorityOff: 'No priority',
    revealPriorityLabels: ['', 'Gold · Top 1', 'Silver · Top 2', 'Bronze · Top 3'],
    revealOfferFirst: 'Initial reveal',
    revealOfferEcho: 'Abyssal Echoes reroll',
    revealOfferSelected: 'Auto-selected',
    revealManualDraw: 'Draw three reveal options',
    revealManualReroll: 'Use Abyssal Echoes to reroll all three',
    revealManualChoose: 'Choose this reveal result',
    revealManualHint: 'The server draws three distinct options. The item snapshot changes only after you select one.',
    revealGuaranteed: 'Guaranteed slot',
    revealPools: { amanamu: 'Amanamu', kurgal: 'Kurgal', ulaman: 'Ulaman' },
    revealPriorityBoardTitle: 'Reveal Priority Targets (Auto-Pick)',
    revealPriorityClear: 'Clear priorities',
    revealPriorityEmpty: 'No priority set (free draw)',
    revealManualTitle: 'Manual Three-Choice Reveal',
    revealManualDiscard: 'Dismiss',
    revealManualPrevGroup: 'View discarded initial draw (3)',
    revealManualChooseCta: 'Select',
    revealManualEchoUsed: 'Echo used · final offer',
    revealManualDrawErr: 'Failed to draw reveal options',
    revealManualRerollErr: 'Failed to reroll reveal options',
    revealManualSelectErr: 'Failed to apply reveal option',
    revealStageTrayTitle: 'Three-Choice Reveal Offer',
    auxHeader: 'Auxiliary Omens · Scope Constraints',
    auxEmptyHint: 'No auxiliary omens apply to this material',
    omenEffect: eff => {
      const parts = [];
      if (eff.remove === 'prefix') parts.push('Remove Prefix Only');
      if (eff.remove === 'suffix') parts.push('Remove Suffix Only');
      if (eff.add === 'prefix') parts.push('Force Prefix');
      if (eff.add === 'suffix') parts.push('Force Suffix');
      if (eff.removeCount === 2) parts.push('Remove Two');
      if (eff.addCount === 2) parts.push('Add Two');
      if (eff.lowest) parts.push('Lowest Level First');
      if (eff.desecrated) parts.push('Remove Desecrated Only');
      if (eff.implicitOnly) parts.push('Implicits Only');
      if (eff.revealRerolls) parts.push('Reroll the full set of reveal options once');
      if (eff.revealGuaranteedPool) {
        const poolName = I18N.en.revealPools?.[eff.revealGuaranteedPool] || 'Abyssal';
        parts.push(`Guarantees one ${poolName} modifier among three`);
      }
      return parts.join(' · ') || 'Omen Effect';
    },
    omenScopeTag: eff => {
      if (eff.add) return 'Side Lock';
      if (eff.remove) return 'Removal Side';
      if (eff.removeCount || eff.addCount) return 'Double Count';
      if (eff.lowest) return 'Lowest Lvl';
      if (eff.desecrated) return 'Desecrated';
      if (eff.implicitOnly) return 'Implicits Only';
      if (eff.revealRerolls) return `Reroll ×${eff.revealRerolls}`;
      if (eff.revealGuaranteedPool) return `${I18N.en.revealPools?.[eff.revealGuaranteedPool] || 'Abyssal'} pool`;
      return 'Auxiliary';
    },
    minLevelTag: lv => `Mod Lvl ≥ ${lv}`,
    maxLevelTag: lv => `iLvl ≤ ${lv}`,
    revealMinLevelTag: lv => `Reveal ≥ L${lv}`,
    elevatedTag: 'Elevated',
    maxRoll: 'Max',
    rollPctTip: pct => `Roll quality ${pct}%`,
    poolLabels: {
      normal: 'Normal',
      essence: 'Essence',
      alloy: 'Alloy',
      exclusive: 'Exclusive',
      desecrated: 'Desecrated',
      unrevealed: 'Unrevealed',
      base_implicit: 'Base Implicit',
      crafted: 'Crafted',
    },
    propLabels: {},
    suppTags: {
      rune: 'Rune', bonded: 'Bonded', enchant: 'Enchant', anoint: 'Anoint',
      corrupted: 'Corrupted', corruption_upgrade: 'Corruption', implicit: 'Implicit',
    },
    slotsHeading: 'Sockets & Runes',
    socketsLabel: n => `${n} Socket(s)`,
    stepCostHeading: 'Step Materials',
    stepper: {
      heading: 'Crafting Steps',
      step1Title: '1. Pick Mod or Method',
      step1Idle: 'Select target modifier or browse methods',
      step2Title: '2. Currency & Omens',
      step2Idle: 'Pick primary material & optional omen rules',
      step3Title: '3. Preview & Confirm',
      step3Idle: 'Resolve removals, rolls & check odds',
      step3Ready: 'Ready to apply this step',
      step3Pending: 'Complete required selections on right',
      step1TargetsPrefix: 'Target: ',
      step1RemovePrefix: 'Remove: ',
    },
    panelMeta: {
      item: '01 · Item Snapshot',
      actions: '02 · Filter & Auxiliaries',
      outcomes: '03 · Verify Preview & Apply',
    },
    actionTags: {
      directed: 'Directed',
      desecrate: 'Desecrate Slot',
      reveal: 'Reveal Pool',
      rebuild: 'Rebuild',
      omensAvail: n => `${n} omen(s)`,
    },
    probKnownTag: 'Directed 100%',
    probWeightTag: pct => `Wt ${pct}`,
    actionSearchPh: 'Search currencies, essences, alloys or bones…',
    groupTabs: { all: 'All', currency: 'Orbs', bone: 'Bones', essence: 'Essences', alloy: 'Alloys', reveal: 'Reveal' },
    catLabels: { currency: 'Orbs', bone: 'Bones', essence: 'Essences', alloy: 'Alloys', reveal: 'Reveal', omen: 'Omens' },
    onlyAvailableActions: 'Available only',
    actionSummary: c => `Total ${c.total} · Ready ${c.available} · Pending ${c.pending} · Blocked ${c.blocked}`,
    goalQueryPh: 'Stat keyword or exact Essence / Alloy name…',
    goalMaterialPh: 'Filter material name (optional)…',
    goalMinPh: 'Min',
    goalMaxPh: 'Max',
    goalCompLabel: 'Component',
    goalSearchBtn: 'Search Paths',
    goalHint: 'Searches single-mod additions by text and value range. Next-tier materials display required rarity hints.',
    goalEmpty: 'No single-step crafting options matched that goal.',
    applyGoalPick: 'Preview this pick',
    requiredRarityTag: list => `Requires: ${list.map(r => I18N.en.rarity[r] || r).join(' / ')}`,
    targetRangeTag: r => `Goal ${r[0]}–${r[1]}`,
    goalBindTag: (comp, r) => `Goal bound: comp ${comp + 1} in ${r[0]}–${r[1]}`,
    unbindGoalBtn: 'Unbind goal limit',
    goalViolationMsg: (val, comp, r) => `Component ${comp + 1} value ${val} is outside goal range ${r[0]}–${r[1]}. Adjust or unbind the limit.`,
    goalShowMore: n => `Show all (${n})`,
    goalShowLess: () => 'Show top 12',
    baseImplicitsLabel: 'Base implicits:',
    outcomesHeading: 'Step Configuration & Outcome Pool',
    noActionSelected: 'Select an action from the center currency list or Goal Search.',
    selectedAddsTitle: (cur, req) => `Selected Additions (${cur} / ${req})`,
    addBoth: 'Two slots left. Choose one prefix and one suffix.',
    addNext: (p, s) => `Next choice · Prefixes ${p} · Suffixes ${s}`,
    addOnly: side => `Next choice · ${side} only`,
    sideFull: side => `${side} slots full`,
    addReady: 'All modifiers selected for this step',
    removeChip: 'Remove',
    fillMin: 'Min',
    fillMid: 'Mid',
    fillMax: 'Max',
    fillAllMin: 'All Min',
    fillAllMid: 'All Mid',
    fillAllMax: 'All Max',
    outcomeSearchPh: 'Filter outcome mods, families or values…',
    affixSide: { '': 'All Sides', prefix: 'Prefix', suffix: 'Suffix' },
    onlyAvailableOutcomes: 'Available only',
    catAll: 'All Categories',
    outcomeStatus: { available: 'Ready', pending: 'Pending', blocked: 'Blocked' },
    prevPage: 'Prev',
    nextPage: 'Next',
    pageRange: (off, len, tot) => `${tot ? off + 1 : 0}–${off + len} of ${tot}`,
    corruptBranchTitle: 'Select Corruption Outcome Branch',
    branchLabels: { unchanged: 'Corruption Unchanged (Corrupted tag only)', destroyed: 'Destroyed (ends crafting)' },
    divineTitle: 'Divine Orb Reroll Targets',
    unresolvedNotice: 'Instances missing trusted bounds will become unverified after rerolling:',
    removePickHeading: 'Specify Affix to Remove (Required)',
    previewTitle: 'Live Step Preview',
    previewReady: 'Configuration complete — ready to apply',
    applyBtn: 'Apply Craft Step',
    applyingBtn: 'Applying…',
    simStartBtn: 'Start Random Simulation',
    simStartFreeBtn: 'Roll Randomly Once',
    simRunBtn: 'Continue Rolling',
    simRerollFreeBtn: 'Roll Again',
    simConfirmBtn: 'Confirm & Apply as Next Step',
    simConfirmingBtn: 'Applying…',
    simCancelBtn: 'Cancel / Discard',
    simToggleFullCard: 'View full item',
    simHideFullCard: 'Hide item',
    simStepBadge: (count, mode) => (mode === 'single_roll' ? `Random roll · ${count}×` : `Random sim · ${count} tries`),
    simBaseUsedBadge: n => `Bases ×${n}`,
    simHeading: 'Random Crafting Simulation',
    simTargetMissing: 'Select a specific affix or item-state target first.',
    simResetLabel: 'Reset to this stage’s starting item after a miss',
    simLimitLabel: 'Maximum rolls',
    simRunSummary: (count, bases) => `${count} rolls · ${bases} base item(s) counted`,
    simHit: 'Target reached',
    simMiss: 'Target missed, continue from the actual result',
    simBlocked: 'Simulation stopped',
    simMaterials: 'Materials used',
    simClose: 'Close simulation',
    simNextHeading: 'Next Expected State',
    simActionLabel: 'Next currency',
    simGoalType: 'Goal type',
    simGoalCount: 'Affix counts',
    simGoalSpecific: 'Specific modifier or state',
    simSearchTarget: 'Search candidates',
    simTargetQuery: 'Search modifier or family',
    simSelectTargets: 'Accepted candidates (multi-select)',
    simTargetsAny: 'Selected candidates form one group. Any option in the group can count as a hit.',
    simTargetsAll: 'Selected conditions are checked together and must all be met.',
    simTargetsAdds: count => `This action adds ${count} modifier(s). Any candidate in each group can hit, and all groups must be met.`,
    simAddTargetGroup: 'Add selected candidates as a target group',
    simNoTargetGroups: 'No target groups added. Any candidate within a group can hit, and all groups must be met.',
    simTargetGroup: 'Target group',
    simRemoveTargetGroup: 'Remove',
    simTargetGroupLimit: 'A stage can contain at most 6 modifier groups.',
    simTotalAffixes: 'Total explicit affixes',
    simPrefixCount: 'Prefix count',
    simSuffixCount: 'Suffix count',
    simCarryTarget: 'Keep the previous stage’s hit modifier conditions',
    simNextBtn: 'Create next stage',
    simOmenLabel: 'Auxiliary omen',
    simSkipAnim: 'Skip · Play Final Result',
    simSkipToEnd: 'Finish Immediately',
    simReplayFinal: 'Replay Final',
    simReplayAll: 'Replay Batch',
    simPhaseBefore: 'Scanning candidates…',
    simPhaseReveal: 'Applying outcome…',
    simPhaseHit: 'Target hit!',
    simPhaseRollComplete: 'Random result generated.',
    simPhaseMiss: 'Missed target, rolling next…',
    simPhaseStopped: 'Simulation stopped',
    simDiffFractured: 'Fractured',
    simDiffAdded: 'Added',
    simDiffRemoved: 'Removed',
    simDiffRerolled: 'Rerolled',
    simDiffTransformed: 'Revealed / Changed',
    simPlayProgress: (i, total, attemptIdx) => `Playing ${i}/${total} · Try #${attemptIdx}`,
    simCompressedHint: (shown, total) => `Showing ${shown}/${total} key attempts (start & final)`,
    simAttemptsHeading: 'Attempt Log',
    simAttemptsHint: 'Click any attempt to expand its item card and inspect it on the left',
    simReplayRowBtn: 'Replay',
    simReplayCurrent: n => `Replay #${n}`,
    simJumpLatest: n => `Back to latest (#${n})`,
    simCandidateBadge: 'Candidate',
    simAddedSlotHint: side => (side === 'prefix' ? 'Rolling new prefix…' : 'Rolling new suffix…'),
    simStateChanged: (k, v) => `${k} → ${v}`,
    uniqueFallbackNotice: base => `Unique items cannot be modified directly. Started a blank "${base}" craft instead.`,
    staleResumeNotice: 'Previous saved plan no longer exists on the server and was cleared.',
    conflictResumeNotice: 'Base, mod pool, or rules changed since this plan was created. Please start a fresh plan.',
    copyPlanId: 'Copy Plan ID',
    copied: 'Copied',
    pickTwoLoss: cur => `Selected ${cur} / 2 — choose 2 modifiers to remove`,
    omenClearedIncompatible: (name, reason) => `Cleared incompatible omen "${name}"${reason ? `: ${reason}` : ''}`,
    addsClearedIncompatible: (names, reason) => `Cleared incompatible selected modifier(s) "${names}" after omen change${reason ? ` (${reason})` : ''}. Please pick again.`,
    targetAddMismatch: 'Selected addition does not match the chosen target modifier. Please pick the target again.',
    tierLabel: t => (t ? `T${t}` : 'Directed'),
    ilvlReq: lv => (lv > 1 ? `iLvl ${lv}` : ''),
    statusText: { available: 'Ready', pending: 'Pending', blocked: 'Blocked' },
    impactReasons: {
      fractured: 'Excluded: Fractured',
      wrong_side: 'Excluded: Other Side',
      higher_level: 'Excluded: Higher Req. Level',
      not_desecrated: 'Excluded: Not Desecrated',
      forced_target: 'Excluded: Forced Target',
      desecrated: 'Excluded: Desecrated',
      mark: 'Excluded: Abyss Mark',
      unresolved: 'Excluded: Unverified Bounds',
      out_of_scope: 'Excluded: Out of Scope',
      fixed: 'Excluded: Fixed Value',
      placeholder: 'Excluded: Placeholder',
    },
    impactTags: {
      removableCandidate: 'Removable',
      selectedRemoval: 'Selected Removal',
      fractureCandidate: 'Fracture Pool',
      selectedFracture: 'Fracture Target',
      divineCandidate: 'Reroll Target',
    },
    impactSummary: {
      removalForced: n => `Impact scope: Replaces all ${n} existing modifiers`,
      removal: (cand, exclText) => `Impact scope: ${cand} removable candidate(s)${exclText ? ` (${exclText})` : ''}`,
      fracture: (cand, exclText) => `Impact scope: ${cand} eligible for fracture (1/${cand || '—'})${exclText ? ` (${exclText})` : ''}`,
      divine: (cand, exclText) => `Impact scope: ${cand} rerollable modifier(s)${exclText ? ` (${exclText})` : ''}`,
    },
    prob: {
      singleRemoval: (num, den, pct, ev) => `Chance of selected removal (equal odds) · ${num}/${den}${pct ? ` (${pct})` : ''}${ev ? ` · ${ev}` : ''}`,
      doubleRemovalKnown: (num, den, pct, singleNum, singleDen, singlePct) =>
        `Two-removal odds: Pair ${num}/${den} (${pct}) · Any single ${singleNum}/${singleDen} (${singlePct})`,
      doubleRemovalPending: (combCount, n, singlePct) =>
        `Pick 2 targets for pair odds (1/${combCount} · single ~${2}/${n} ${singlePct})`,
      directedKnown: 'Directed · 100% (covers all valid branches; roll distribution excluded)',
      weightShare: (pct, candCount) =>
        `Normal pool weight share: ${pct} (${candCount} eligible · PoE2DB relative weights only, not certified in-game odds)`,
      fractureOdds: (n, pct) => `Fracture target odds (equal odds) · 1/${n}${pct ? ` (${pct})` : ''}`,
      pendingLabel: 'Pending',
      goalDirected: 'Directed 100%',
      goalDirectedPartial: 'Directed mod · roll range pending',
      goalWeight: (pct, partial) => `Weight ${pct}${partial ? ' · roll pending' : ''}`,
      goalPending: 'Odds pending',
    },
    materialsTotalHeading: 'Cumulative Materials',
    prices: {
      heading: 'Currency Trade Conversion', refresh: 'Refresh Trade Prices', refreshing: 'Checking…',
      noQuote: 'No trade quote',
      waiting: 'No trade snapshot yet. The background check runs periodically, or refresh it now.',
      source: (league, hour, checked) => `GGG International · ${league || 'League pending'} · Trade hour ${hour || '—'} · Last checked ${checked || '—'}`,
      stale: 'The latest check failed. Keeping the previous trade snapshot.',
      error: message => `Refresh failed: ${message}`,
      total: 'Divine total', subtotal: 'Priced subtotal',
      totalValue: value => `≈ ${value} Divine Orbs`,
      subtotalValue: (value, count) => `≈ ${value} Divine Orbs · ${count} unpriced`,
      stepValue: value => `≈ ${value} Divine Orbs`, stepSubtotal: (value, count) => `≈ ${value} Divine Orbs · ${count} unpriced`,
      stepMissing: 'No direct trade quote for this step',
    },
    timeline: {
      heading: 'Crafting Timeline & Step Comparison',
      refresh: 'Refresh',
      initialFrame: 'Initial Snapshot',
      currentTag: 'Current',
      redoTag: 'Redo Branch',
      empty: 'No crafting steps yet.',
      compareFrom: 'From',
      compareTo: 'To',
      compareBtn: 'Compare Snapshots',
      quickCompareInitial: 'vs Initial',
      compareForward: 'Forward',
      compareBackward: 'Backward',
      compareStepsCount: n => `${n} step(s)`,
      compareMaterials: 'Materials in Range',
      compareStates: 'Item State Changes',
      compareRemoved: 'Removed',
      compareAdded: 'Added',
      compareModified: 'Modified',
      compareNoDiff: 'No item state or modifier differences between snapshots.',
      jumpCurrent: 'Jump to Current',
      pageInfo: (start, end, total) => `Frames ${start}–${end} of ${total}`,
      beforeState: 'Before',
      afterState: 'After',
      usedCurrency: 'Currency Used',
      usedMaterialsRange: 'Materials Used',
      noAffixes: 'No explicit modifiers',
      diffRemovedTag: 'Removed',
      diffAddedTag: 'Added',
      diffBeforeTag: 'Before',
      diffAfterTag: 'After',
      linearHint: 'Expand for linear step card comparison',
      prefixShort: n => `P ${n}`,
      suffixShort: n => `S ${n}`,
      stateFields: {
        rarity: 'Rarity', itemLevel: 'iLvl', quality: 'Quality', sockets: 'Sockets',
        corrupted: 'Corrupted', mirrored: 'Mirrored', sanctified: 'Sanctified',
        unidentified: 'Unidentified', destroyed: 'Destroyed', fractured: 'Fractured', runes: 'Runes',
      },
    },
    matDetail: {
      inspectTip: 'Click to inspect material functionality',
      closeLabel: 'Close',
      footerHint: 'Click outside or press Esc to close · Click linked pills to inspect',
      viewOnDb: 'PoE2DB ↗',
      secMechanism: 'Functionality',
      secCompatOmens: 'Compatible Omens',
      secCompatPrimary: 'Applies To',
      secStackable: 'Stackable With',
      secCurrentStatus: 'Status on Current Item',
      props: {
        opType: 'Operation',
        rarityReq: 'Target Rarity',
        rarityTo: 'Rarity Change',
        minModLevel: 'Min Modifier Level',
        maxItemLevel: 'Max Item Level',
        branches: 'Directed Branches',
        specialTag: 'Special Effect',
        omenRule: 'Constraint Rule',
      },
      kinds: {
        add: 'Add Modifier',
        upgrade: 'Essence Upgrade',
        replace: 'Replace Modifier',
        remove: 'Remove Modifier',
        rebuild: 'Reforge Item',
        desecrate: 'Add Desecrated Slot',
        reveal: 'Reveal Desecrated',
        fracture: 'Fracture Lock',
        divine: 'Reroll Values',
        corrupt: 'Corrupt Item',
        double: 'State Branch',
        omen: 'Auxiliary Omen',
      },
      descs: {
        boneScopeLabels: {
          accessory: 'Accessories (Rings / Amulets / Belts)',
          weapon: 'Weapons & Quivers',
          armour: 'Armour (Helmets / Body / Gloves / Boots / Shields / Focus)',
        },
        addNormalToMagic: 'Upgrades a Normal item to Magic and adds 1 modifier.',
        addMagic: 'Adds 1 modifier to a Magic item with an open slot.',
        addMagicToRare: 'Upgrades a Magic item to Rare and adds 1 modifier.',
        addRare: 'Adds 1 modifier to a Rare item with an open prefix or suffix slot.',
        addGeneric: 'Adds a random modifier to an eligible item.',
        tierFloorNote: lv => `Restricts generated modifiers to minimum required level ${lv}.`,
        upgradeEssence: 'Upgrades a Magic item to Rare while keeping existing modifiers and guaranteeing 1 Essence modifier.',
        replacePerfectEssence: 'Removes 1 random modifier from a Rare item and guarantees 1 Perfect Essence modifier (supports Crystallisation side lock).',
        replaceAlloy: 'Removes 1 modifier from a Rare item and guarantees 1 exclusive modifier from this Alloy pool.',
        replaceChaos: 'Removes 1 random non-fractured modifier on a Rare item and adds 1 random modifier (supports Erasure or Whittling omens).',
        removeAnnul: 'Removes 1 random non-fractured modifier from a Magic or Rare item.',
        rebuildAlchemy: cnt => `Clears existing modifiers and reforges a Normal or Magic item into a Rare item with ${cnt} modifiers.`,
        fracture: 'Permanently locks 1 random eligible modifier on a Rare item with at least 4 eligible modifiers.',
        divine: 'Randomises numeric values of existing explicit modifiers within their tiers (or base implicits with Omen of the Blessed).',
        corrupt: 'Corrupts the item and prevents further normal crafting. Simulator models Unchanged and Destroyed test branches.',
        double: 'Architect\'s Orb state currency modeled with simulator test branches.',
        desecrateBase: scopeLbl => `Adds 1 Unrevealed Desecrated slot to a Rare item (${scopeLbl}); replaces 1 non-fractured modifier or an Abyss Mark first when full.`,
        desecrateMax: lv => `Usable only on items with item level ≤ ${lv}.`,
        desecrateMin: lv => `Subsequent Reveal is restricted to modifiers with required level ≥ ${lv}.`,
        reveal: 'Unveils an unrevealed Desecrated placeholder from the base\'s legal normal & exclusive pools.',
        createsMarkNote: 'Places an Abyss Mark modifier that is prioritized for replacement by subsequent bone desecration.',
        createsFractureNote: 'Added modifier carries both Fractured and Crafted status tags.',
        omenExplain: effText => `Auxiliary omen consumed alongside a compatible primary material: ${effText}.`,
      },
    },
  },
};

const CORE_MATERIAL_META = {
  Orb_of_Transmutation: { group: 'currency', kind: 'add', rarity: ['normal'], to: 'magic' },
  Greater_Orb_of_Transmutation: { group: 'currency', kind: 'add', rarity: ['normal'], to: 'magic', minLevel: 44 },
  Perfect_Orb_of_Transmutation: { group: 'currency', kind: 'add', rarity: ['normal'], to: 'magic', minLevel: 70 },
  Orb_of_Augmentation: { group: 'currency', kind: 'add', rarity: ['magic'] },
  Greater_Orb_of_Augmentation: { group: 'currency', kind: 'add', rarity: ['magic'], minLevel: 44 },
  Perfect_Orb_of_Augmentation: { group: 'currency', kind: 'add', rarity: ['magic'], minLevel: 70 },
  Regal_Orb: { group: 'currency', kind: 'add', rarity: ['magic'], to: 'rare' },
  Greater_Regal_Orb: { group: 'currency', kind: 'add', rarity: ['magic'], to: 'rare', minLevel: 35 },
  Perfect_Regal_Orb: { group: 'currency', kind: 'add', rarity: ['magic'], to: 'rare', minLevel: 50 },
  Exalted_Orb: { group: 'currency', kind: 'add', rarity: ['rare'] },
  Greater_Exalted_Orb: { group: 'currency', kind: 'add', rarity: ['rare'], minLevel: 35 },
  Perfect_Exalted_Orb: { group: 'currency', kind: 'add', rarity: ['rare'], minLevel: 50 },
  Chaos_Orb: { group: 'currency', kind: 'replace', rarity: ['rare'] },
  Greater_Chaos_Orb: { group: 'currency', kind: 'replace', rarity: ['rare'], minLevel: 35 },
  Perfect_Chaos_Orb: { group: 'currency', kind: 'replace', rarity: ['rare'], minLevel: 50 },
  Orb_of_Alchemy: { group: 'currency', kind: 'rebuild', rarity: ['normal', 'magic'], to: 'rare', count: 4 },
  Orb_of_Annulment: { group: 'currency', kind: 'remove', rarity: ['magic', 'rare'] },
  Fracturing_Orb: { group: 'currency', kind: 'fracture', rarity: ['rare'] },
  Divine_Orb: { group: 'currency', kind: 'divine', rarity: ['normal', 'magic', 'rare'] },
  Vaal_Orb: { group: 'currency', kind: 'corrupt', rarity: ['normal', 'magic', 'rare'] },
  Architects_Orb: { group: 'currency', kind: 'double', rarity: ['normal', 'magic', 'rare'] },
  Gnawed_Collarbone: { group: 'bone', kind: 'desecrate', rarity: ['rare'], maxLevel: 64, boneScope: 'accessory' },
  Preserved_Collarbone: { group: 'bone', kind: 'desecrate', rarity: ['rare'], boneScope: 'accessory' },
  Ancient_Collarbone: { group: 'bone', kind: 'desecrate', rarity: ['rare'], minLevel: 40, boneScope: 'accessory' },
  Gnawed_Jawbone: { group: 'bone', kind: 'desecrate', rarity: ['rare'], maxLevel: 64, boneScope: 'weapon' },
  Preserved_Jawbone: { group: 'bone', kind: 'desecrate', rarity: ['rare'], boneScope: 'weapon' },
  Ancient_Jawbone: { group: 'bone', kind: 'desecrate', rarity: ['rare'], minLevel: 40, boneScope: 'weapon' },
  Gnawed_Rib: { group: 'bone', kind: 'desecrate', rarity: ['rare'], maxLevel: 64, boneScope: 'armour' },
  Preserved_Rib: { group: 'bone', kind: 'desecrate', rarity: ['rare'], boneScope: 'armour' },
  Ancient_Rib: { group: 'bone', kind: 'desecrate', rarity: ['rare'], minLevel: 40, boneScope: 'armour' },
  Reveal_Desecrated: { group: 'reveal', kind: 'reveal', rarity: ['rare'] },
};

function describeMaterialLines(info, t) {
  const md = t.matDetail;
  const d = md.descs;
  const lines = [];
  if (info.cat === 'omen' || info.role === 'auxiliary') {
    const effText = info.effect ? t.omenEffect(info.effect) : md.kinds.omen;
    lines.push(d.omenExplain(effText));
    return lines;
  }
  const kind = info.kind;
  if (kind === 'add') {
    if (info.to === 'magic') lines.push(d.addNormalToMagic);
    else if (info.to === 'rare') lines.push(d.addMagicToRare);
    else if (info.rarity?.includes('magic') && !info.rarity.includes('rare')) lines.push(d.addMagic);
    else if (info.rarity?.includes('rare')) lines.push(d.addRare);
    else lines.push(d.addGeneric);
  } else if (kind === 'upgrade') {
    lines.push(d.upgradeEssence);
  } else if (kind === 'replace') {
    if (info.cat === 'essence' || info.group === 'essence') lines.push(d.replacePerfectEssence);
    else if (info.cat === 'alloy' || info.group === 'alloy') lines.push(d.replaceAlloy);
    else lines.push(d.replaceChaos);
  } else if (kind === 'remove') {
    lines.push(d.removeAnnul);
  } else if (kind === 'rebuild') {
    lines.push(d.rebuildAlchemy(info.count || 4));
  } else if (kind === 'fracture') {
    lines.push(d.fracture);
  } else if (kind === 'divine') {
    lines.push(d.divine);
  } else if (kind === 'corrupt') {
    lines.push(d.corrupt);
  } else if (kind === 'double') {
    lines.push(d.double);
  } else if (kind === 'desecrate') {
    const scopeKey = info.boneScope || (/Collarbone$/i.test(info.id) ? 'accessory' : /Jawbone$/i.test(info.id) ? 'weapon' : 'armour');
    lines.push(d.desecrateBase(d.boneScopeLabels[scopeKey] || scopeKey));
    if (info.maxLevel && info.maxLevel < 100) lines.push(d.desecrateMax(info.maxLevel));
    if (info.minLevel > 1) lines.push(d.desecrateMin(info.minLevel));
  } else if (kind === 'reveal') {
    lines.push(d.reveal);
  }
  if (kind !== 'desecrate' && info.minLevel > 1) {
    lines.push(d.tierFloorNote(info.minLevel));
  }
  if (info.createsMark) lines.push(d.createsMarkNote);
  if (info.createsCraftedFracture) lines.push(d.createsFractureNote);
  return lines;
}

function decimals(n) {
  const s = String(n);
  return s.includes('.') ? s.split('.')[1].length : 0;
}

function formatPct(prob) {
  if (!Number.isFinite(prob)) return '';
  const pct = prob * 100;
  if (pct > 0 && pct < 0.1) return Number(pct.toPrecision(3)) + '%';
  if (pct >= 10) return pct.toFixed(1) + '%';
  if (pct >= 1) return pct.toFixed(2) + '%';
  return pct.toFixed(2) + '%';
}

function stepSizeForRange([min, max]) {
  const d = Math.max(decimals(min), decimals(max));
  return d > 0 ? Number((10 ** -d).toFixed(d)) : 1;
}

function clampToRange(val, [min, max]) {
  const d = Math.max(decimals(min), decimals(max));
  const num = Number(val);
  if (!Number.isFinite(num)) return min;
  const clamped = Math.min(max, Math.max(min, num));
  return d > 0 ? Number(clamped.toFixed(d)) : Math.round(clamped);
}

function defaultValuesForRanges(ranges = [], targetRange = null, targetComponent = 0) {
  return ranges.map((range, index) => {
    const [lo, hi] = range;
    if (index === targetComponent && Array.isArray(targetRange) && targetRange.length === 2) {
      return clampToRange(targetRange[0], range);
    }
    const d = Math.max(decimals(lo), decimals(hi));
    const mid = (lo + hi) / 2;
    return d > 0 ? Number(mid.toFixed(d)) : Math.round(mid);
  });
}

function formatBaseImplicitLines(imp, values = [], tplOverride = null) {
  const tpl = tplOverride ?? imp?.template;
  if (!tpl) return Array.isArray(imp?.lines) ? [...imp.lines] : [];
  let idx = 0;
  const formatted = tpl.replace(/\(\s*[-+]?\d+(?:\.\d+)?\s*-\s*[-+]?\d+(?:\.\d+)?\s*\)/g, m => (
    idx < values.length ? String(values[idx++]) : m
  ));
  return [formatted];
}

function loadRecentPlans() {
  try {
    const parsed = JSON.parse(localStorage.getItem(RECENT_PLANS_KEY) || '[]');
    return Array.isArray(parsed) ? parsed.filter(p => p && typeof p.planId === 'string') : [];
  } catch {
    return [];
  }
}

function saveRecentPlans(list) {
  try {
    localStorage.setItem(RECENT_PLANS_KEY, JSON.stringify(list.slice(0, MAX_RECENT_PLANS)));
  } catch { /* ignore storage quota */ }
}

function loadActivePlanId() {
  try {
    return localStorage.getItem(ACTIVE_PLAN_KEY) || null;
  } catch {
    return null;
  }
}

function saveActivePlanId(planId) {
  try {
    if (planId) localStorage.setItem(ACTIVE_PLAN_KEY, planId);
    else localStorage.removeItem(ACTIVE_PLAN_KEY);
  } catch { /* ignore */ }
}

export function setupCraftPlannerUI({ $, api, make, getLang, getBuild, getReference, onNotice }) {
  const root = $('crafting-page');
  if (!root) return { setVisible() {}, openForItem() {}, rerenderLang() {}, syncBuildItems() {} };

  let visible = false;
  let booted = false;
  let plan = null;
  let priceSnapshot = null;
  let priceLoading = false;
  let priceError = '';
  let priceRequestSeq = 0;
  let pricePollTimer = null;
  let actionsData = null;
  let outcomesData = null;
  let goalData = null;
  let previewData = null;

  let baseCatalog = null;
  let metaCategories = [];
  let baseCatFilter = '';
  let baseSubFilter = '';
  let baseQueryFilter = '';
  let starterBuildKey = '';
  let starterBaseName = '';
  let starterRarity = 'normal';
  let starterItemLevel = 82;
  let starterImplicitValues = []; // per implicitAffix index -> array of component values
  let templateOpen = false;
  let templateBase = '';
  let templateRows = [];
  let templateSeq = 0;
  let templateTimer;
  let baseOffset = 0;
  let templateFilter = { query: '', affixType: '', statCategory: '', statCategories: [], offset: 0, limit: 24 };
  let applying = false;

  let centerMode = 'targets';
  let targetQuery = '';
  let targetSide = '';
  let targetPage = null;
  let targetOffset = 0;
  let targetSeq = 0;
  let targetTimer;
  let chosenTarget = null; // operation + server-issued target or current instance
  let routes = null;
  let route = null;
  let baseAuxiliaries = [];
  let actionAuxiliaries = null;
  let actionAuxSeq = 0;
  let stackedAuxiliaries = [];
  let routeSeq = 0;
  let planSeq = 0;
  let activeGroupTab = 'all';
  let activeRouteCategory = 'all';
  let materialQuery = '';
  let onlyAvailActions = false;

  let selectedActionId = null;
  let selectedActionMeta = null;
  const allActionsById = new Map();
  let selection = {};
  let selectedRowsMeta = new Map(); // id -> outcome row metadata for labels/ranges
  let revealPriorityRanks = new Map(); // outcome id -> Top 1/2/3 reveal priority
  const expandedGoalActions = new Set();

  let outcomeFilter = {
    query: '',
    statCategory: '',
    affixType: '',
    availableOnly: false,
    offset: 0,
    limit: 40,
  };

  let goalInput = {
    query: '',
    materialQuery: '',
    statCategory: '',
    affixType: '',
    min: '',
    max: '',
    component: 0,
  };

  let actionsSeq = 0;
  let outcomesSeq = 0;
  let previewSeq = 0;
  let goalSeq = 0;

  const HISTORY_PAGE_SIZE = 50;
  let craftNotice = null; // { kind: 'info'|'warn'|'error', text }
  let omenDrawerOpen = false;
  let inspectedMaterial = null; // { mat, anchorEl }
  let popoverListenersBound = false;
  let historyOpen = false;
  let historyData = null;
  let historyAllFrames = [];
  let historyOffset = 0;
  let historySeq = 0;
  let simulationData = null;
  let simulationBusy = false;
  let simulationCommitting = false;
  let simulationStartError = '';
  let simulationSeq = 0;
  let simExpandedAttemptIndex = null;
  let simCollapseTimers = new Map();
  const SIM_PHASE_MS = { before: 420, reveal: 680, verdict: 520 };
  const simPlayback = {
    active: false,
    queue: [],
    totalInBatch: 0,
    queueIndex: 0,
    phase: 'idle',
    stages: [],
    stageIndex: 0,
    timer: null,
    hopTimer: null,
    activeHopId: null,
    selectedAttemptIndex: null,
  };
  let simulationActionId = '';
  let simulationTargetRows = [];
  let simulationTargetGroups = [];
  let simulationTargetOperation = '';
  let simulationTargetRequiredAdds = 1;
  let simulationTargetQuery = '';
  let simulationNextOmenId = '';
  let simulationCarryTarget = true;
  let simulationNextResetOnMiss = null;
  let simulationGoalMode = 'specific';
  let manualRevealOffer = null;
  let manualRevealBusy = false;
  let manualRevealError = '';
  let compareFromId = '';
  let compareToId = '';
  let compareData = null;
  let compareSeq = 0;
  let renderedItemCards = [];
  let impactClearTimer = null;
  let lastRouteOmenKey = '';
  let targetDismissTimer = null;

  const canAnimateDom = () => Boolean(
    typeof globalThis.window !== 'undefined'
    && typeof globalThis.requestAnimationFrame === 'function'
    && !globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
  );
  const applyListStagger = items => {
    const arr = Array.from(items || []);
    for (let i = 0; i < arr.length && i < 12; i++) {
      if (arr[i]?.dataset) arr[i].dataset.stagger = String(Math.min(i, 10));
    }
  };
  const pulseRefresh = (el, durationMs = 420) => {
    if (!el?.dataset) return;
    el.dataset.refreshing = 'true';
    if (!canAnimateDom()) return;
    clearTimeout(el._refreshTimer);
    el._refreshTimer = setTimeout(() => {
      if (el?.dataset) delete el.dataset.refreshing;
    }, durationMs);
  };
  const makeMotionLoader = (text = ui().loading) => {
    const box = make('div', 'craft-motion-loader');
    const spin = make('span', 'craft-motion-spinner');
    spin.setAttribute('aria-hidden', 'true');
    box.append(spin, make('span', '', text));
    return box;
  };

  const lang = () => getLang?.() ?? 'tw';
  const ui = () => I18N[lang()] ?? I18N.tw;
  const pick = (map, fallback = '') => map?.[lang()] ?? map?.tw ?? map?.cn ?? map?.en ?? fallback;
  const pickLines = (linesByLang, fallbackLines = [], fallbackText = '') => {
    const arr = linesByLang?.[lang()] ?? linesByLang?.tw ?? linesByLang?.cn ?? linesByLang?.en ?? fallbackLines;
    if (Array.isArray(arr) && arr.length) return arr.filter(Boolean);
    return fallbackText ? [fallbackText] : [];
  };
  const localizedBaseTitle = baseName => {
    if (!baseName) return 'Item';
    const entry = baseCatalog?.items?.find(b => b.name === baseName);
    const local = pick(entry?.names, baseName);
    return local && local !== baseName ? `${local} (${baseName})` : baseName;
  };
  const attachEnHover = (el, enText, shownText = el?.textContent) => {
    const en = String(enText || '').trim();
    const shown = String(shownText || '').trim();
    if (el && en && en !== shown) {
      el.dataset.enOriginal = en;
      el.dataset.enCopyable = '1';
    }
    return el;
  };
  const makeArtThumb = (names, fallback = '◇') => {
    const box = make('span', 'craft-item-art');
    const glyph = make('span', 'craft-item-glyph', fallback);
    box.append(glyph);
    const candidates = [...new Set((names || []).map(v => String(v ?? '').trim()).filter(Boolean))];
    if (!candidates.length) return box;
    const img = make('img');
    img.alt = '';
    img.decoding = 'async';
    img.hidden = true;
    img.addEventListener('load', () => { glyph.hidden = true; img.hidden = false; });
    img.addEventListener('error', () => { img.hidden = true; });
    img.src = '/api/icon?v=2&name=' + encodeURIComponent(candidates.join('|'));
    box.append(img);
    return box;
  };
  const localizePropertyLine = (line, runeNames = null) => {
    const raw = String(line || '').trim();
    const idx = raw.indexOf(':');
    if (idx < 0) return { label: '', value: raw, en: raw };
    const name = raw.slice(0, idx).trim();
    const val = raw.slice(idx + 1).trim();
    const t = ui();
    const label = t.propLabels?.[name] || name;
    if (name === 'Rune' && runeNames?.[val]) {
      const loc = pick(runeNames[val], val);
      return { label, value: loc, en: val };
    }
    return { label, value: val, en: val };
  };
  const resolveAffixRollPct = affix => {
    if (typeof affix?.rollPct === 'number' && Number.isFinite(affix.rollPct)) return affix.rollPct;
    if (affix?.unresolvedRoll || !affix?.values?.length || !affix?.ranges?.length) return null;
    if (affix.values.length !== affix.ranges.length) return null;
    const spanEntries = affix.ranges
      .map(([min, max], idx) => ({ min, max, value: affix.values[idx] }))
      .filter(entry => Number.isFinite(entry.value) && entry.max > entry.min);
    if (!spanEntries.length) return null;
    const sum = spanEntries.reduce((acc, { min, max, value }) => (
      acc + (Math.max(min, Math.min(max, value)) - min) / (max - min)
    ), 0);
    return Math.round((sum / spanEntries.length) * 100);
  };
  const localizedSlugLabel = slug => {
    if (!slug) return '';
    const sub = baseCatalog?.subTypes?.find(s => s.id === slug || s.slug === slug);
    if (sub) return pick(sub.labels, slug);
    const cat = metaCategories.find(c => c.id === slug);
    if (cat) return pick(cat.labels, slug);
    const itemHit = baseCatalog?.items?.find(b => b.slug === slug);
    if (itemHit?.category) {
      const hitCat = metaCategories.find(c => c.id === itemHit.category);
      if (hitCat) return pick(hitCat.labels, slug);
    }
    return slug;
  };
  const getItemDisplayMeta = () => plan?.display ?? null;
  const formatSocketsBadge = rawSockets => {
    if (rawSockets == null || rawSockets === '') return null;
    const t = ui();
    const raw = String(rawSockets).trim();
    if (!raw) return null;
    if (/^\d+$/.test(raw)) return t.socketsLabel(Number(raw));
    const cleaned = raw.replace(/^Sockets?\s*:\s*/i, '').trim();
    if (!cleaned) return null;
    return `${t.propLabels?.Sockets || 'Sockets'} ${cleaned}`;
  };
  const materialCategory = mat => {
    const id = String(mat?.id || '');
    if (mat?.role === 'auxiliary' || mat?.group === 'omen' || id.startsWith('Omen_')) return 'omen';
    if (mat?.kind === 'desecrate' || /(?:Collarbone|Jawbone|Rib)$/i.test(id)) return 'bone';
    if (mat?.kind === 'reveal' || mat?.group === 'reveal' || id === 'Reveal_Desecrated') return 'reveal';
    if (mat?.group === 'essence' || /Essence/i.test(id)) return 'essence';
    if (mat?.group === 'alloy' || /Alloy$/i.test(id)) return 'alloy';
    return 'currency';
  };
  const materialArtName = mat => String(mat?.names?.en || (mat?.id ? mat.id.replaceAll('_', ' ') : '')).trim();
  const makeMaterialIcon = (mat, size = 'md', { interactive = true } = {}) => {
    const cat = materialCategory(mat);
    const wrap = make('span', `craft-mat-icon is-${size} is-cat-${cat}`);
    wrap.dataset.cat = cat;
    if (cat === 'reveal') {
      wrap.classList.add('is-reveal-emblem');
      wrap.append(make('span', 'craft-mat-glyph', '✦'));
    } else {
      const glyph = make('span', 'craft-mat-glyph', '◈');
      wrap.append(glyph);
      const enName = materialArtName(mat);
      if (enName) {
        const img = make('img');
        img.alt = '';
        img.decoding = 'async';
        img.hidden = true;
        img.addEventListener('load', () => { glyph.hidden = true; img.hidden = false; });
        img.addEventListener('error', () => { img.hidden = true; });
        img.src = '/api/icon?v=2&name=' + encodeURIComponent(enName);
        wrap.append(img);
      }
    }
    if (interactive && mat?.id) {
      wrap.classList.add('is-inspectable');
      wrap.dataset.materialId = mat.id;
      wrap.setAttribute('role', 'button');
      wrap.setAttribute('tabindex', '0');
      wrap.title = ui().matDetail.inspectTip;
      const activate = event => {
        event?.stopPropagation?.();
        event?.preventDefault?.();
        toggleMaterialPopover(mat, wrap);
      };
      wrap.addEventListener('click', activate);
      wrap.addEventListener('keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') activate(event);
      });
    }
    return wrap;
  };
  const formatActionConstraints = act => {
    if (!act) return [];
    const t = ui();
    const pills = [];
    if (act.minLevel > 1) pills.push({ text: t.minLevelTag(act.minLevel), tone: 'tier' });
    if (act.maxLevel && act.maxLevel < 100) pills.push({ text: t.maxLevelTag(act.maxLevel), tone: 'cap' });
    if (act.to) pills.push({ text: `${t.upgradeTo} ${t.rarity[act.to] || act.to}`, tone: 'rarity' });
    if (act.effects?.add === 'directed') pills.push({ text: t.actionTags.directed, tone: 'directed' });
    else if (act.effects?.add === 'placeholder') pills.push({ text: t.actionTags.desecrate, tone: 'desecrate' });
    else if (act.effects?.add === 'reveal') pills.push({ text: t.actionTags.reveal, tone: 'reveal' });
    if (act.effects?.remove === 'all') pills.push({ text: t.actionTags.rebuild, tone: 'warn' });
    if (act.omenIds?.length) pills.push({ text: t.actionTags.omensAvail(act.omenIds.length), tone: 'aux' });
    return pills;
  };
  const humanizeReason = reason => {
    if (!reason || !plan?.item) return reason;
    const allInst = [...(plan.item.implicits || []), ...(plan.item.affixes || [])];
    return String(reason).replace(/\b(?:plan-[0-9a-f]+|original-\d+|implicit-\d+)\b/g, id => {
      const inst = allInst.find(m => m.instanceId === id);
      if (!inst) return id;
      const line = pickLines(inst.linesByLang, inst.lines, inst.text)[0];
      return line ? `「${line}」` : id;
    });
  };

  const tokenPayload = () => ({
    planId: plan.planId,
    snapshotId: plan.snapshotId,
    revision: plan.revision,
    generation: plan.generation,
  });

  function setLocalNotice(text, kind = 'info') {
    craftNotice = text ? { text, kind } : null;
    renderBanner();
  }

  function recordPlanInHistory(state) {
    if (!state?.planId) return;
    saveActivePlanId(state.planId);
    const list = loadRecentPlans().filter(entry => entry.planId !== state.planId);
    list.unshift({
      planId: state.planId,
      baseName: state.item?.baseName || state.item?.slug || 'Item',
      displayTitle: state.display?.title || null,
      displayNames: state.display?.names || null,
      slug: state.item?.slug || '',
      rarity: state.item?.rarity || 'normal',
      itemLevel: state.item?.itemLevel ?? 82,
      stepCount: state.stepCount ?? 0,
      updatedAt: Date.now(),
    });
    saveRecentPlans(list);
  }

  function removePlanFromHistory(planId) {
    if (!planId) return;
    saveRecentPlans(loadRecentPlans().filter(entry => entry.planId !== planId));
    if (loadActivePlanId() === planId) saveActivePlanId(null);
  }

  async function craftCall(op, body) {
    return api('/api/crafting/' + op, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  }

  async function drawManualRevealOptions() {
    if (!plan || selectedActionId !== 'Reveal_Desecrated' || manualRevealBusy) return;
    manualRevealBusy = true;
    manualRevealError = '';
    renderPreviewBox();
    try {
      manualRevealOffer = await craftCall('reveal-offer', { ...tokenPayload(), actionId: selectedActionId,
        selection: omenSelectionPayload() });
    } catch (error) {
      manualRevealError = error?.message || ui().revealManualDrawErr;
      setLocalNotice(manualRevealError, 'error');
    } finally {
      manualRevealBusy = false;
      renderPreviewBox();
    }
  }

  async function rerollManualRevealOptions() {
    if (!plan || !manualRevealOffer?.offerId || manualRevealBusy || !manualRevealOffer.echoAvailable) return;
    manualRevealBusy = true;
    manualRevealError = '';
    renderPreviewBox();
    try {
      manualRevealOffer = await craftCall('reveal-reroll', { ...tokenPayload(), offerId: manualRevealOffer.offerId });
    } catch (error) {
      manualRevealError = error?.message || ui().revealManualRerollErr;
      setLocalNotice(manualRevealError, 'error');
    } finally {
      manualRevealBusy = false;
      renderPreviewBox();
    }
  }

  async function chooseManualRevealOption(option) {
    if (!plan || !manualRevealOffer?.offerId || !option?.id || manualRevealBusy) return;
    manualRevealBusy = true;
    manualRevealError = '';
    renderPreviewBox();
    try {
      const updated = await craftCall('reveal-select', { ...tokenPayload(), offerId: manualRevealOffer.offerId,
        outcomeId: option.id });
      manualRevealOffer = null;
      manualRevealError = '';
      await snapshotChanged(updated, false);
    } catch (error) {
      manualRevealError = error?.message || ui().revealManualSelectErr;
      setLocalNotice(manualRevealError, 'error');
    } finally {
      manualRevealBusy = false;
      renderPreviewBox();
    }
  }

  function dismissManualRevealOffer() {
    if (manualRevealBusy) return;
    manualRevealOffer = null;
    manualRevealError = '';
    renderPreviewBox();
  }

  function simulationTargetFromCurrent() {
    const target = chosenTarget;
    const selectedAdds = selection.adds || [];
    if (selectedActionMeta?.kind === 'reveal') {
      const byRank = new Map();
      for (const [id, rank] of revealPriorityRanks) {
        const row = selectedRowsMeta.get(id) || outcomesData?.options?.find(option => option.id === id);
        if (!row || rank < 1 || rank > 3) continue;
        const criterion = { outcomeIds: [id], affixType: row.affixType };
        const selected = selectedAdds.find(add => add.id === id);
        if (selected?.goal?.targetRange && row.ranges?.length) {
          const component = selected.goal.component ?? 0;
          criterion.valueRanges = row.ranges.map((range, index) => index === component
            ? [...selected.goal.targetRange] : [...range]);
        }
        if (!byRank.has(rank)) byRank.set(rank, []);
        byRank.get(rank).push(criterion);
      }
      if (byRank.size) return { revealPriorities: [...byRank.entries()]
        .sort(([a], [b]) => a - b).map(([rank, criteria]) => ({ rank, criteria })) };
      if (selectedAdds.length) return { revealPriorities: [{ rank: 1, criteria: selectedAdds.map(selected => ({
        outcomeIds: [selected.id], affixType: selectedRowsMeta.get(selected.id)?.affixType,
        ...(selected.goal?.targetRange && selectedRowsMeta.get(selected.id)?.ranges?.length
          ? { valueRanges: selectedRowsMeta.get(selected.id).ranges.map((range, index) => index === (selected.goal.component ?? 0)
            ? [...selected.goal.targetRange] : [...range]) } : {}),
      })) }] };
      if (target?.operation === 'add') {
        const availableIds = (outcomesData?.options || []).filter(row => row.status === 'available'
          && target.row?.variants?.some(variant => variant.id === row.id)).map(row => row.id);
        if (availableIds.length) return { revealPriorities: [{ rank: 1, criteria: availableIds.map(id => ({
          outcomeIds: [id], affixType: target.row?.affixType,
        })) }] };
      }
    }
    if (target?.operation === 'add') {
      if (selectedAdds.length) {
        const requiredAffixes = selectedAdds.map(selected => {
          const criterion = { outcomeIds: [selected.id],
            affixType: selectedRowsMeta.get(selected.id)?.affixType ?? target.row?.affixType };
          if (selected?.goal?.targetRange && Number.isInteger(selected.goal.component ?? 0)) {
            const row = selectedRowsMeta.get(selected.id);
            if (row?.ranges?.length) {
              criterion.valueRanges = row.ranges.map((range, component) => component === (selected.goal.component ?? 0)
                ? [...selected.goal.targetRange] : [...range]);
            }
          } else if (selected?.values?.length) {
            criterion.valueRanges = selected.values.map(value => [value, value]);
          }
          return criterion;
        });
        return { requiredAffixes };
      }
      const variantIds = new Set((target.row?.variants || []).map(row => row.id));
      const availableIds = (outcomesData?.options || []).filter(row => row.status === 'available'
        && variantIds.has(row.id)).map(row => row.id);
      if (!availableIds.length) return null;
      return { requiredAffixes: [{ outcomeIds: availableIds, affixType: target.row?.affixType }] };
    }
    if (target?.operation === 'remove' && target.row?.instanceId) return { absentInstanceIds: [target.row.instanceId] };
    if (target?.operation === 'lock' && target.row?.instanceId) {
      return { requiredAffixes: [{ instanceIds: [target.row.instanceId], affixType: target.row.affixType, fractured: true }] };
    }
    if (target?.operation === 'reroll' && target.row?.instanceId && selection.rolls?.[target.row.instanceId]) {
      return { requiredAffixes: [{ instanceIds: [target.row.instanceId], affixType: target.row.affixType,
        valueRanges: selection.rolls[target.row.instanceId].map(value => [value, value]) }] };
    }
    if (selectedActionMeta?.kind === 'fracture' && selection.targetId) {
      const row = plan?.item.affixes.find(mod => mod.instanceId === selection.targetId);
      return row ? { requiredAffixes: [{ instanceIds: [row.instanceId], affixType: row.affixType, fractured: true }] } : null;
    }
    if (selectedActionMeta?.kind === 'remove') {
      const ids = selection.removeIds || (selection.removeId ? [selection.removeId] : []);
      return ids.length ? { absentInstanceIds: ids } : null;
    }
    if (selectedAdds.length) return { requiredAffixes: selectedAdds.map(row => ({ outcomeIds: [row.id] })) };
    return null;
  }

  function cycleRevealPriority(row) {
    if (!row?.id || row.status !== 'available') return;
    selectedRowsMeta.set(row.id, row);
    const next = ((revealPriorityRanks.get(row.id) || 0) % 3) + 1;
    if ((revealPriorityRanks.get(row.id) || 0) === 3) revealPriorityRanks.delete(row.id);
    else revealPriorityRanks.set(row.id, next);
    renderOutcomesPanel();
    renderPreviewBox();
  }

  function stopSimPlayback() {
    if (simPlayback.timer != null) {
      clearTimeout(simPlayback.timer);
      simPlayback.timer = null;
    }
    if (simPlayback.hopTimer != null) {
      clearTimeout(simPlayback.hopTimer);
      simPlayback.hopTimer = null;
    }
    simPlayback.activeHopId = null;
    simPlayback.active = false;
  }

  function themeForAddedMods(mods) {
    if (mods.some(m => m.desecrated || m.unrevealed)) return 'desecrate';
    if (mods.some(m => m.fractured)) return 'fracture';
    return 'plain';
  }

  function buildCardMotionPlan(attempt, diff) {
    const stages = [];
    if (diff.removed.length > 0) {
      if (diff.candidateIds.size > 1) {
        stages.push({ kind: 'roulette', phase: 'before', theme: 'burn',
          candidateIds: [...diff.candidateIds], hitIds: [...diff.removedIds], durationMs: 560 });
      }
      stages.push({ kind: 'burn', phase: 'reveal', theme: 'burn',
        hitIds: [...diff.removedIds], durationMs: 540 });
    }
    if (diff.fractured.length > 0 || diff.rerolled.length > 0 || diff.transformed.length > 0) {
      const impactTheme = diff.fractured.length
        ? 'fracture'
        : diff.transformed.some(x => x.after?.desecrated) ? 'desecrate' : 'reroll';
      const impactHits = [...diff.fracturedIds, ...diff.rerolledIds, ...diff.transformedIds];
      if (diff.fractured.length > 0 && diff.candidateIds.size > 1) {
        stages.push({ kind: 'roulette', phase: 'before', theme: 'fracture',
          candidateIds: [...diff.candidateIds], hitIds: impactHits, durationMs: 600 });
      }
      stages.push({ kind: 'impact', phase: 'reveal', theme: impactTheme,
        hitIds: impactHits, durationMs: 680 });
    }
    if (diff.added.length > 0) {
      stages.push({ kind: 'insert', phase: 'reveal', theme: themeForAddedMods(diff.added),
        addedIds: [...diff.addedIds], durationMs: 640 });
    }
    if (!stages.length) {
      stages.push({ kind: 'impact', phase: 'reveal', theme: 'plain', hitIds: [], durationMs: 420 });
    }
    if (stages[0].kind === 'insert') {
      stages.unshift({ kind: 'prepare_insert', phase: 'before', theme: stages[0].theme,
        addedSides: [...diff.addedSides], durationMs: 240 });
    }
    stages.push({ kind: 'verdict', phase: 'verdict', theme: 'plain', durationMs: 520 });
    return stages;
  }

  function buildRouletteSequence(candidateIds, hitIds, seedNum = 1) {
    const pool = [...new Set(candidateIds || [])];
    if (!pool.length) return [];
    const target = hitIds?.find(id => pool.includes(id)) ?? pool.at(-1);
    if (pool.length === 1) return [target];
    const hops = Math.min(7, Math.max(5, pool.length + 2));
    const seq = [];
    let state = (Number(seedNum) || 1) * 2654435761 >>> 0;
    const nextIdx = len => {
      state = (state * 1664525 + 1013904223) >>> 0;
      return state % len;
    };
    let prev = '';
    for (let i = 0; i < hops - 1; i++) {
      let pickId = pool[nextIdx(pool.length)];
      if (pickId === prev && pool.length > 1) {
        pickId = pool[(pool.indexOf(pickId) + 1) % pool.length];
      }
      seq.push(pickId);
      prev = pickId;
    }
    seq.push(target);
    return seq;
  }

  function startRouletteHopping(card, stage, attempt) {
    if (simPlayback.hopTimer != null) {
      clearTimeout(simPlayback.hopTimer);
      simPlayback.hopTimer = null;
    }
    if (!canAnimateDom() || !card || stage?.kind !== 'roulette') return;
    const seq = buildRouletteSequence(stage.candidateIds, stage.hitIds, attempt?.index ?? 1);
    if (!seq.length) return;
    const mods = [...(card.querySelectorAll?.('.craft-sim-mod') || [])];
    if (!mods.length) return;
    const stepMs = Math.max(68, Math.floor((stage.durationMs - 80) / seq.length));
    let idx = 0;
    const tickHop = () => {
      if (!simPlayback.active || simPlayback.stages[simPlayback.stageIndex] !== stage) return;
      const hopId = seq[idx];
      simPlayback.activeHopId = hopId;
      for (const el of mods) {
        el.classList.toggle('is-fx-roulette-hop', el.dataset?.instanceId === hopId);
      }
      idx += 1;
      if (idx < seq.length) {
        simPlayback.hopTimer = setTimeout(tickHop, stepMs);
      } else {
        simPlayback.hopTimer = null;
      }
    };
    tickHop();
  }

  function currentSimStage() {
    if (!simPlayback.active || !simPlayback.stages?.length) return null;
    return simPlayback.stages[simPlayback.stageIndex] ?? null;
  }

  function loadSimAttempt(index) {
    const attempt = simPlayback.queue[index];
    if (!attempt) return;
    simPlayback.queueIndex = index;
    simPlayback.selectedAttemptIndex = attempt.index;
    const diff = computeSimulationAttemptDiff(attempt);
    simPlayback.stages = buildCardMotionPlan(attempt, diff);
    simPlayback.stageIndex = 0;
    simPlayback.phase = simPlayback.stages[0]?.phase ?? 'before';
  }

  function buildPlaybackQueue(attempts) {
    if (!Array.isArray(attempts) || !attempts.length) return [];
    if (attempts.length <= 8) return [...attempts];
    const head = attempts.slice(0, 3);
    const tail = attempts.slice(-3);
    const seen = new Set(head.map(a => a.index));
    return [...head, ...tail.filter(a => !seen.has(a.index))];
  }

  function scheduleSimPhase() {
    if (simPlayback.timer != null) {
      clearTimeout(simPlayback.timer);
      simPlayback.timer = null;
    }
    if (!simPlayback.active) return;
    const stage = currentSimStage();
    const isFinalAttempt = simPlayback.queueIndex >= simPlayback.queue.length - 1;
    const pace = isFinalAttempt ? 1 : 0.65;
    const baseMs = stage?.durationMs ?? SIM_PHASE_MS[simPlayback.phase] ?? 480;
    const ms = Math.max(120, Math.round(baseMs * pace));
    simPlayback.timer = setTimeout(() => {
      simPlayback.timer = null;
      if (!simPlayback.active || !simulationData) return;
      if (simPlayback.hopTimer != null) {
        clearTimeout(simPlayback.hopTimer);
        simPlayback.hopTimer = null;
      }
      if (simPlayback.stageIndex + 1 < simPlayback.stages.length) {
        simPlayback.stageIndex += 1;
        simPlayback.phase = simPlayback.stages[simPlayback.stageIndex].phase;
        refreshSimulationStage();
        scheduleSimPhase();
      } else if (simPlayback.queueIndex + 1 < simPlayback.queue.length) {
        loadSimAttempt(simPlayback.queueIndex + 1);
        refreshSimulationStage();
        scheduleSimPhase();
      } else {
        simPlayback.active = false;
        simPlayback.stages = [];
        simPlayback.stageIndex = 0;
        simPlayback.phase = 'idle';
        simPlayback.activeHopId = null;
        simPlayback.selectedAttemptIndex = simPlayback.queue.at(-1)?.index ?? simPlayback.selectedAttemptIndex;
        refreshSimulationStage();
      }
    }, ms);
  }

  function startSimPlayback(batchAttempts, { totalInBatch = null } = {}) {
    stopSimPlayback();
    const queue = buildPlaybackQueue(batchAttempts);
    if (!queue.length) {
      simPlayback.queue = [];
      simPlayback.totalInBatch = 0;
      simPlayback.queueIndex = 0;
      simPlayback.stages = [];
      simPlayback.stageIndex = 0;
      simPlayback.phase = 'idle';
      simPlayback.selectedAttemptIndex = null;
      refreshSimulationStage();
      return;
    }
    simPlayback.queue = queue;
    simPlayback.totalInBatch = totalInBatch ?? batchAttempts.length;
    simPlayback.active = true;
    loadSimAttempt(0);
    refreshSimulationStage();
    scheduleSimPhase();
  }

  function skipSimPlayback() {
    if (!simPlayback.active || !simPlayback.queue.length) return;
    const lastIdx = simPlayback.queue.length - 1;
    if (simPlayback.queueIndex < lastIdx) {
      loadSimAttempt(lastIdx);
      simPlayback.active = true;
      refreshSimulationStage();
      scheduleSimPhase();
      return;
    }
    stopSimPlayback();
    simPlayback.stages = [];
    simPlayback.stageIndex = 0;
    simPlayback.phase = 'idle';
    simPlayback.selectedAttemptIndex = simPlayback.queue[lastIdx].index;
    refreshSimulationStage();
  }

  async function runSimulationBatch(limit) {
    if (!simulationData || simulationBusy) return;
    stopSimPlayback();
    simExpandedAttemptIndex = null;
    simulationBusy = true;
    const prevAttemptCount = simulationData.attemptCount || 0;
    const seq = ++simulationSeq;
    renderSimulationPanel();
    try {
      const result = await craftCall('simulate-run', { simulationId: simulationData.simulationId, limit });
      if (seq !== simulationSeq) return;
      simulationData = result;
      const newAttempts = (result.attempts || []).filter(a => a.index > prevAttemptCount);
      simulationBusy = false;
      renderSimulationPanel();
      if (newAttempts.length) startSimPlayback(newAttempts, { totalInBatch: newAttempts.length });
    } catch (error) {
      if (seq === simulationSeq) setLocalNotice(error?.message || '隨機模擬失敗', 'error');
    } finally {
      if (simulationBusy) {
        simulationBusy = false;
        renderSimulationPanel();
      }
    }
  }

  function canRandomSimulateCurrentAction() {
    if (!plan || !selectedActionId || !selectedActionMeta) return false;
    const act = actionsData?.actions?.find(a => a.id === selectedActionId) || selectedActionMeta;
    if (['corrupt', 'double'].includes(act.kind)) return false;
    if (act?.status && act.status !== 'available') return false;
    return true;
  }

  function closeSimulationModal() {
    stopSimPlayback();
    simulationSeq++;
    simulationBusy = false;
    simulationCommitting = false;
    simulationData = null;
    simExpandedAttemptIndex = null;
    for (const timer of simCollapseTimers.values()) clearTimeout(timer);
    simCollapseTimers.clear();
    try { localStorage.removeItem('poe2.crafting.activeSimulation'); } catch { /* optional */ }
    renderSimulationPanel();
  }

  async function commitSimulationToPlan() {
    if (!plan || !simulationData || simulationBusy || simulationCommitting) return;
    if (!simulationData.attemptCount) return;
    if (simulationData.status !== 'complete' && simulationData.resetOnMiss) return;
    stopSimPlayback();
    simulationCommitting = true;
    const seq = ++simulationSeq;
    renderSimulationPanel();
    try {
      const committed = await craftCall('simulate-commit', {
        ...tokenPayload(),
        simulationId: simulationData.simulationId,
      });
      if (seq !== simulationSeq) return;
      simulationCommitting = false;
      simulationData = null;
      simExpandedAttemptIndex = null;
      for (const timer of simCollapseTimers.values()) clearTimeout(timer);
      simCollapseTimers.clear();
      try { localStorage.removeItem('poe2.crafting.activeSimulation'); } catch { /* optional */ }
      await snapshotChanged(committed, false);
    } catch (error) {
      if (seq === simulationSeq) {
        simulationCommitting = false;
        setLocalNotice(error?.message || '应用模拟结果失败', 'error');
        renderSimulationPanel();
      }
    }
  }

  async function startSimulationFromCurrent({ freeRoll = false } = {}) {
    if (!plan || !selectedActionId || simulationBusy || simulationCommitting) return;
    const detectedTarget = freeRoll ? null : simulationTargetFromCurrent();
    const isFree = freeRoll || !detectedTarget;
    if (isFree && !canRandomSimulateCurrentAction()) {
      setLocalNotice(ui().simTargetMissing, 'warn');
      return;
    }
    const target = isFree ? { anyOutcome: true } : detectedTarget;
    const resetOnMiss = isFree ? false : selectedActionMeta?.kind === 'fracture';
    const rollLimit = isFree ? 1 : (Number(root.querySelector('#craft-sim-limit')?.value) || 100);
    stopSimPlayback();
    simExpandedAttemptIndex = null;
    simulationStartError = '';
    simulationBusy = true;
    const seq = ++simulationSeq;
    renderSimulationPanel();
    try {
      const started = await craftCall('simulate-start', { ...tokenPayload(), actionId: selectedActionId,
        selection: omenSelectionPayload(), target, resetOnMiss });
      if (seq !== simulationSeq) return;
      simulationData = started;
      try { localStorage.setItem('poe2.crafting.activeSimulation', started.simulationId); } catch { /* optional */ }
      renderSimulationPanel();
      const result = await craftCall('simulate-run', { simulationId: started.simulationId, limit: rollLimit });
      if (seq !== simulationSeq) return;
      simulationData = result;
      const newAttempts = result.attempts || [];
      simulationBusy = false;
      renderSimulationPanel();
      if (newAttempts.length) startSimPlayback(newAttempts, { totalInBatch: newAttempts.length });
    } catch (error) {
      if (seq === simulationSeq) {
        simulationStartError = error?.message || '無法啟動隨機模擬';
        setLocalNotice(simulationStartError, 'error');
        renderPreviewBox();
      }
    } finally {
      if (simulationBusy) {
        simulationBusy = false;
        renderSimulationPanel();
      }
    }
  }

  async function restoreActiveSimulation() {
    if (simulationData) return;
    let id = '';
    try { id = localStorage.getItem('poe2.crafting.activeSimulation') || ''; } catch { /* optional */ }
    if (!id) return;
    if (!plan) {
      try { localStorage.removeItem('poe2.crafting.activeSimulation'); } catch { /* optional */ }
      return;
    }
    const seq = ++simulationSeq;
    try {
      const result = await craftCall('simulate-resume', { simulationId: id });
      if (seq !== simulationSeq) return;
      if (result.sourcePlanId !== plan.planId || result.sourceSnapshotId !== plan.snapshotId) {
        try { localStorage.removeItem('poe2.crafting.activeSimulation'); } catch { /* optional */ }
        return;
      }
      stopSimPlayback();
      simulationData = result;
      simPlayback.phase = 'idle';
      simPlayback.selectedAttemptIndex = result.attempts?.at(-1)?.index ?? null;
      renderSimulationPanel();
    } catch {
      try { localStorage.removeItem('poe2.crafting.activeSimulation'); } catch { /* optional */ }
    }
  }

  function simulationTargetOperationFor(action) {
    if (action?.kind === 'fracture') return 'lock';
    if (action?.kind === 'remove') return 'remove';
    if (action?.kind === 'divine') return 'reroll';
    if (['corrupt', 'double'].includes(action?.kind)) return '';
    return 'add';
  }

  async function searchSimulationTargets() {
    if (!simulationData || !simulationActionId) return;
    simulationTargetQuery = root.querySelector('#craft-sim-target-query')?.value?.trim() || '';
    const omenId = root.querySelector('#craft-sim-next-omen')?.value || simulationNextOmenId;
    simulationNextOmenId = omenId;
    const action = simulationData.actions.find(row => row.id === simulationActionId);
    simulationTargetOperation = simulationTargetOperationFor(action);
    if (!simulationTargetOperation) return;
    const seq = ++simulationSeq;
    simulationBusy = true;
    renderSimulationPanel();
    try {
      const result = await craftCall('simulate-targets', { simulationId: simulationData.simulationId,
        actionId: simulationActionId, operation: simulationTargetOperation,
        ...(omenId ? { selection: { omen: omenId } } : {}),
        filter: { query: simulationTargetQuery, limit: 100, offset: 0 } });
      if (seq !== simulationSeq) return;
      simulationTargetRows = result.options || [];
      simulationTargetRequiredAdds = result.requiredAdds ?? action.count ?? 1;
    } catch (error) {
      if (seq === simulationSeq) setLocalNotice(error?.message || '读取模拟目标候选失败', 'error');
    } finally {
      simulationBusy = false;
      renderSimulationPanel();
    }
  }

  function addSimulationTargetGroup() {
    const carried = simulationCarryTarget ? simulationData?.target?.requiredAffixes?.length ?? 0 : 0;
    if (carried + simulationTargetGroups.length >= 6) return setLocalNotice(ui().simTargetGroupLimit, 'warn');
    const selected = [...(root.querySelector('#craft-sim-target-select')?.selectedOptions || [])]
      .map(option => simulationTargetRows.find(row => row.id === option.value)).filter(Boolean);
    if (!selected.length) return setLocalNotice(ui().simTargetMissing, 'warn');
    const criterion = { outcomeIds: selected.map(row => row.id) };
    const sides = [...new Set(selected.map(row => row.affixType).filter(Boolean))];
    if (sides.length === 1) criterion.affixType = sides[0];
    const names = selected.map(row => `${row.affixType === 'prefix' ? '前缀' : row.affixType === 'suffix' ? '后缀' : ''} ${row.tier ? 'T' + row.tier + ' · ' : ''}${row.templates?.[lang()] || row.templates?.cn || row.templates?.en || row.id}`);
    simulationTargetGroups.push({ criterion, label: names.join(' / ') });
    renderSimulationPanel();
  }

  function removeSimulationTargetGroup(index) {
    simulationTargetGroups.splice(index, 1);
    renderSimulationPanel();
  }

  async function startNextSimulationStage() {
    if (!simulationData || simulationBusy) return;
    const actionId = root.querySelector('#craft-sim-next-action')?.value || '';
    const action = simulationData.actions.find(row => row.id === actionId);
    const mode = root.querySelector('#craft-sim-goal-type')?.value || 'specific';
    if (!action) return setLocalNotice(ui().simTargetMissing, 'warn');
    const carry = root.querySelector('#craft-sim-carry-target')?.checked;
    const omenId = root.querySelector('#craft-sim-next-omen')?.value || simulationNextOmenId;
    const resetOnMiss = Boolean(root.querySelector('#craft-sim-reset')?.checked);
    const target = {};
    if (carry) {
      target.requiredAffixes = (simulationData.target?.requiredAffixes || []).map(row => structuredClone(row));
      if (simulationData.target?.absentInstanceIds?.length) target.absentInstanceIds = [...simulationData.target.absentInstanceIds];
    }
    if (mode === 'count') {
      const total = root.querySelector('#craft-sim-affix-count')?.value;
      const prefix = root.querySelector('#craft-sim-prefix-count')?.value;
      const suffix = root.querySelector('#craft-sim-suffix-count')?.value;
      if (total !== '') target.affixCount = Number(total);
      const counts = {};
      if (prefix !== '') counts.prefix = Number(prefix);
      if (suffix !== '') counts.suffix = Number(suffix);
      if (Object.keys(counts).length) target.affixCounts = counts;
    } else {
      const select = root.querySelector('#craft-sim-target-select');
      const selected = [...(select?.selectedOptions || [])].map(option => simulationTargetRows.find(row => row.id === option.value)).filter(Boolean);
      const operation = simulationTargetOperationFor(action);
      if (operation === 'add') {
        if (!simulationTargetGroups.length && !selected.length) return setLocalNotice(ui().simTargetMissing, 'warn');
        const selectedCriteria = simulationTargetGroups.length
          ? simulationTargetGroups.map(group => structuredClone(group.criterion))
          : [{ outcomeIds: selected.map(row => row.id) }];
        target.requiredAffixes = [...(target.requiredAffixes || []), ...selectedCriteria];
      } else if (operation === 'lock') {
        if (!selected.length) return setLocalNotice(ui().simTargetMissing, 'warn');
        target.requiredAffixes = [...(target.requiredAffixes || []), {
          instanceIds: selected.map(row => row.instanceId), fractured: true,
        }];
      } else if (operation === 'remove') {
        if (!selected.length) return setLocalNotice(ui().simTargetMissing, 'warn');
        target.absentInstanceIds = [...new Set([...(target.absentInstanceIds || []), ...selected.map(row => row.instanceId)])];
      } else if (operation === 'reroll') {
        if (!selected.length) return setLocalNotice(ui().simTargetMissing, 'warn');
        target.requiredAffixes = [...(target.requiredAffixes || []), ...selected.map(row => ({
          instanceIds: [row.instanceId], affixType: row.affixType,
          valueRanges: (row.values || []).map(value => [value, value]),
        }))];
      }
    }
    simulationBusy = true;
    renderSimulationPanel();
    const seq = ++simulationSeq;
    try {
      const next = await craftCall('simulate-next', { simulationId: simulationData.simulationId,
        actionId, target, ...(omenId ? { selection: { omen: omenId } } : {}),
        resetOnMiss });
      if (seq !== simulationSeq) return;
      stopSimPlayback();
      simulationData = next;
      simPlayback.queue = [];
      simPlayback.totalInBatch = 0;
      simPlayback.queueIndex = 0;
      simPlayback.phase = 'idle';
      simPlayback.selectedAttemptIndex = null;
      simulationTargetRows = [];
      simulationTargetGroups = [];
      simulationActionId = '';
      simulationTargetOperation = '';
      simulationTargetQuery = '';
      simulationTargetRequiredAdds = 1;
      simulationNextOmenId = '';
      simulationNextResetOnMiss = null;
      simulationCarryTarget = true;
      renderSimulationPanel();
    } catch (error) {
      if (seq === simulationSeq) setLocalNotice(error?.message || '建立随机模拟下一阶段失败', 'error');
    } finally {
      simulationBusy = false;
      renderSimulationPanel();
    }
  }

  function getSelectedOmenIds() {
    if (Array.isArray(selection.omens) && selection.omens.length) return [...selection.omens];
    return selection.omen ? [selection.omen] : [];
  }

  function setSelectedOmenIds(ids = []) {
    delete selection.omen;
    delete selection.omens;
    const unique = [...new Set(ids.filter(Boolean))].slice(0, 2);
    if (unique.length === 1) selection.omen = unique[0];
    else if (unique.length >= 2) selection.omens = unique;
  }

  function omenSelectionPayload() {
    const ids = getSelectedOmenIds();
    if (ids.length === 1) return { omen: ids[0] };
    if (ids.length >= 2) return { omens: ids };
    return {};
  }

  function visibleAuxiliaries() {
    if (!getSelectedOmenIds().length) return baseAuxiliaries;
    return [
      ...baseAuxiliaries,
      ...stackedAuxiliaries.filter(s => !baseAuxiliaries.some(b => b.id === s.id)),
    ];
  }

  function requiredRemovalCount() {
    const pCount = previewData?.impact?.removal?.count;
    if (Number.isInteger(pCount) && pCount > 0) return pCount;
    const oCount = outcomesData?.impact?.removal?.count;
    if (Number.isInteger(oCount) && oCount > 0) return oCount;
    if (route && lossSets()[0]?.length) return lossSets()[0].length;
    const omens = actionsData?.omens || plan?.omens || baseAuxiliaries;
    for (const id of getSelectedOmenIds()) {
      const rc = omens.find(o => o.id === id)?.effect?.removeCount;
      if (Number.isInteger(rc) && rc > 0) return rc;
    }
    return 1;
  }

  function availableRemovalMeta() {
    const count = requiredRemovalCount();
    const validSets = route
      ? lossSets()
      : (previewData?.impact?.removal?.validSets || outcomesData?.impact?.removal?.validSets || []);
    const candidates = route
      ? [...new Set(validSets.flat())]
      : (previewData?.impact?.removal?.candidateIds || outcomesData?.impact?.removal?.candidateIds || previewData?.removeIds || outcomesData?.removeIds || []);
    return { count, candidates, validSets };
  }

  function serializeAdds(list = []) {
    return list.map(entry => ({
      id: entry.id,
      ...(Array.isArray(entry.values) ? { values: [...entry.values] } : {}),
      ...(entry.goal?.targetRange ? { goal: {
        component: entry.goal.component ?? 0, targetRange: [...entry.goal.targetRange],
      } } : {}),
    }));
  }

  function isTargetAddBound() {
    if (!(route && chosenTarget?.operation === 'add')) return true;
    const firstId = selection.adds?.[0]?.id;
    if (!firstId) return false;
    const inVariants = Boolean(chosenTarget.row?.variants?.some(v => v.id === firstId));
    const inRoute = !Array.isArray(route.targetIds) || route.targetIds.includes(firstId);
    return inVariants && inRoute;
  }

  function buildCleanSelection() {
    const clean = {};
    if (Array.isArray(selection.adds) && selection.adds.length) {
      clean.adds = serializeAdds(selection.adds);
    }
    const reqRem = requiredRemovalCount();
    if (reqRem >= 2) {
      if (Array.isArray(selection.removeIds) && selection.removeIds.length === reqRem) {
        clean.removeIds = [...selection.removeIds];
      }
    } else if (selection.removeId) {
      clean.removeId = selection.removeId;
    }
    const omenIds = getSelectedOmenIds();
    if (omenIds.length === 1) clean.omen = omenIds[0];
    else if (omenIds.length >= 2) clean.omens = omenIds;
    if (selection.targetId) clean.targetId = selection.targetId;
    if (selection.branch) clean.branch = selection.branch;
    if (selection.rolls && typeof selection.rolls === 'object') clean.rolls = { ...selection.rolls };
    return clean;
  }

  function collectEditableBuildItems() {
    const out = [];
    const pushBuild = (b, sideLabel) => {
      if (!b?.equipment?.items?.length) return;
      for (const item of b.equipment.items) {
        if (!item?.baseName) continue;
        const slug = item.affixData?.slug || null;
        if (!slug && item.rarity !== 'UNIQUE') continue;
        const title = pick(item.names, item.titleZh || item.title || item.name || item.baseName);
        const base = pick(item.bases, item.baseNameZh || item.baseName);
        out.push({
          key: `${sideLabel}:${item.id}`,
          sideLabel,
          item,
          label: `${sideLabel} · ${title}${title !== base ? ` (${base})` : ''}`,
        });
      }
    };
    pushBuild(getBuild?.(), ui().currentSide);
    pushBuild(getReference?.(), ui().referenceSide);
    return out;
  }

  async function loadBasesAndMeta() {
    if (!baseCatalog) {
      try {
        const [meta, bases] = await Promise.all([
          api('/api/trade/meta'),
          api('/api/trade/bases'),
        ]);
        metaCategories = meta?.categories ?? [];
        baseCatalog = bases ?? { items: [], subTypes: [] };
      } catch {
        baseCatalog = { items: [], subTypes: [] };
      }
    }
    renderStarterControls();
  }

  function buildBaseImplicits(baseName, valuesByIdx = null) {
    const entry = baseCatalog?.items?.find(b => b.name === baseName);
    const affixes = entry?.implicitAffixes || [];
    return affixes.map((imp, idx) => {
      const ranges = imp.rollRanges || [];
      const custom = valuesByIdx?.[idx];
      const values = ranges.map((range, cIdx) => (
        Array.isArray(custom) && Number.isFinite(Number(custom[cIdx]))
          ? clampToRange(custom[cIdx], range)
          : defaultValuesForRanges([range])[0]
      ));
      const templates = imp.templates?.en ? imp.templates : { en: imp.template };
      const lines = formatBaseImplicitLines(imp, values, templates.en);
      const linesByLang = {
        en: lines,
        tw: formatBaseImplicitLines(imp, values, templates.tw || templates.en),
        cn: formatBaseImplicitLines(imp, values, templates.cn || templates.tw || templates.en),
      };
      return {
        affixType: 'implicit',
        pool: 'base_implicit',
        modId: imp.modId,
        families: Array.isArray(imp.families) ? [...imp.families] : [],
        ranges,
        values,
        templates,
        linesByLang,
        lines,
        text: lines.join(' / '),
      };
    });
  }

  function invalidateGoalResults() {
    goalSeq++;
    goalData = null;
    expandedGoalActions.clear();
  }

  function findGoalViolations() {
    const t = ui();
    const out = [];
    for (const entry of selection.adds || []) {
      if (!entry.goal || !Array.isArray(entry.goal.targetRange)) continue;
      const comp = entry.goal.component ?? 0;
      const [lo, hi] = entry.goal.targetRange;
      const val = entry.values?.[comp];
      if (!Number.isFinite(val) || val < lo || val > hi) {
        out.push({ entry, comp, targetRange: [lo, hi], value: val, message: t.goalViolationMsg(val ?? '—', comp, [lo, hi]) });
      }
    }
    return out;
  }

  function clearStepSelection({ keepOmen = true } = {}) {
    outcomesSeq++;
    previewSeq++;
    const keptOmens = keepOmen ? getSelectedOmenIds() : [];
    selection = {};
    if (keptOmens.length) setSelectedOmenIds(keptOmens);
    selectedRowsMeta.clear();
    revealPriorityRanks.clear();
    manualRevealOffer = null;
    manualRevealBusy = false;
    manualRevealError = '';
    previewData = null;
    outcomesData = null;
    outcomeFilter.offset = 0;
  }

  // The player chooses an affix. Only the server decides which materials and
  // removal sets can produce it. UI searches never change the real draw pool.
  function resetRoute() {
    routeSeq++;
    actionAuxSeq++;
    actionAuxiliaries = null;
    route = null;
    baseAuxiliaries = [];
    stackedAuxiliaries = [];
    selectedActionId = null;
    selectedActionMeta = null;
    clearStepSelection({ keepOmen: false });
  }

  function resetTarget() {
    clearTimeout(targetTimer);
    targetSeq++;
    chosenTarget = null;
    routes = null;
    activeRouteCategory = 'all';
    resetRoute();
  }

  function snapshotChanged(state, newPlan = false) {
    manualRevealOffer = null;
    manualRevealBusy = false;
    manualRevealError = '';
    revealPriorityRanks.clear();
    actionsSeq++;
    actionsData = null;
    allActionsById.clear();
    historySeq++;
    historyData = null;
    historyAllFrames = [];
    compareSeq++;
    compareData = null;
    if (newPlan) {
      templateOpen = false;
      templateSeq++;
      historyOpen = false;
      historyOffset = 0;
      compareFromId = '';
      compareToId = '';
      centerMode = 'targets';
      closeMaterialPopover();
    }
    invalidateGoalResults();
    resetTarget();
    targetQuery = '';
    targetSide = '';
    targetOffset = 0;
    targetPage = null;
    plan = state;
    recordPlanInHistory(state);
    renderAll();
    const tasks = [centerMode === 'targets' ? refreshTargets() : refreshActions()];
    if (historyOpen) tasks.push(refreshHistory());
    return Promise.all(tasks);
  }

  async function switchMode(mode) {
    if (!plan || applying || mode === centerMode) return;
    if (isRevealLocked() && mode !== 'actions') return;
    actionsSeq++;
    invalidateGoalResults();
    resetTarget();
    centerMode = mode;
    setLocalNotice(null);
    renderItemPanel();
    renderActionsPanel();
    renderOutcomesPanel();
    if (mode === 'targets') await refreshTargets();
    else if (mode === 'actions') await refreshActions();
  }

  function affixText(row) {
    return pickLines(row.linesByLang, row.lines, row.text).join(' / ')
      || pick(row.templates) || [row.families?.join(' / '), row.values?.join('–')].filter(Boolean).join(' ') || '—';
  }

  function targetIntent() {
    const { operation, row } = chosenTarget;
    return { operation, targetId: operation === 'add' ? row.id : row.instanceId };
  }

  async function refreshTargets() {
    if (!plan || chosenTarget || centerMode !== 'targets') return;
    const seq = ++targetSeq;
    const zone = root.querySelector('#craft-target-list');
    const clearLoading = () => {
      const activeZone = root.querySelector('#craft-target-list');
      if (activeZone) {
        activeZone.classList.remove('is-loading');
        activeZone.removeAttribute('aria-busy');
      }
    };
    if (zone && zone.childElementCount) {
      zone.classList.add('is-loading');
      zone.setAttribute('aria-busy', 'true');
    }
    const filter = { offset: targetOffset, limit: 30, query: targetQuery.trim() };
    if (targetSide) filter.affixType = targetSide;
    try {
      const result = await craftCall('targets', { ...tokenPayload(), operation: 'add', filter });
      if (seq !== targetSeq) return;
      targetPage = result;
      clearLoading();
      const activeZone = root.querySelector('#craft-target-list');
      if (activeZone) renderTargetList(activeZone);
    } catch (error) {
      if (seq === targetSeq) {
        clearLoading();
        await handleLookupFailure(error);
      }
    }
  }

  async function handleLookupFailure(error) {
    if (error?.status === 409 && plan) return resumePlanById(plan.planId);
    setLocalNotice(error?.message || ui().noRoute, 'error');
  }

  async function browseTargets(focus = false) {
    if (applying) return;
    if (centerMode !== 'targets') await switchMode('targets');
    else {
      resetTarget();
      setLocalNotice(null);
      renderActionsPanel();
      renderItemPanel();
      renderOutcomesPanel();
      if (!targetPage) await refreshTargets();
    }
    if (focus) root.querySelector('#craft-target-search')?.focus?.();
  }

  async function chooseTarget(operation, row) {
    if (applying) return;
    actionsSeq++;
    resetTarget();
    invalidateGoalResults();
    centerMode = 'targets';
    chosenTarget = { operation, row };
    const seq = targetSeq;
    setLocalNotice(null);
    renderActionsPanel();
    renderItemPanel();
    renderOutcomesPanel();
    try {
      const result = await craftCall('actions', { ...tokenPayload(), intent: targetIntent() });
      if (seq !== targetSeq) return;
      routes = result.actions.filter(a => a.status === 'available');
      // Prefer routes without collateral changes. Keep destructive options explicit.
      const risk = a => a.effects.remove === 'all' ? 3 : a.effects.remove && a.effects.add ? 2 : a.to ? 1 : 0;
      routes.sort((a, b) => risk(a) - risk(b));
      if (!routes.length) {
        const issue = result.actions.find(a => a.actionStatus === 'available') || result.actions.find(a => a.reason);
        chosenTarget.reason = humanizeReason(issue?.reason);
      }
      renderActionsPanel();
    } catch (error) {
      if (seq !== targetSeq) return;
      routes = [];
      renderActionsPanel();
      await handleLookupFailure(error);
    }
  }

  function lossSets() {
    return route?.validSets ?? [];
  }

  async function chooseRoute(act, toggleAux = null) {
    if (applying || !chosenTarget) return;
    const { operation, row } = chosenTarget;
    if (toggleAux != null) {
      const prevIds = getSelectedOmenIds();
      let nextIds;
      if (prevIds.includes(toggleAux.id)) {
        nextIds = prevIds.filter(id => id !== toggleAux.id);
      } else {
        const compatiblePrev = prevIds.filter(id => !toggleAux.exclusiveWith?.includes(id));
        nextIds = [...compatiblePrev, toggleAux.id].slice(-2);
      }

      const cloneAdds = list => (list || []).map(entry => ({
        id: entry.id,
        ...(Array.isArray(entry.values) ? { values: [...entry.values] } : {}),
        ...(entry.goal?.targetRange ? { goal: {
          component: entry.goal.component ?? 0,
          targetRange: [...entry.goal.targetRange],
        } } : {}),
      }));

      const applyRouteState = async (nextRoute, omenIds, { noticeAfter = null, noticeKind = 'warn' } = {}) => {
        const prevAdds = cloneAdds(selection.adds);
        const prevRowsMeta = new Map(selectedRowsMeta);
        clearStepSelection({ keepOmen: false });
        const seq = ++routeSeq;
        route = nextRoute;
        setSelectedOmenIds(omenIds);
        for (const [k, v] of prevRowsMeta.entries()) selectedRowsMeta.set(k, v);
        if (operation === 'add') {
          const id = route.targetIds?.find(tid => row.variants.some(v => v.id === tid));
          if (!id) {
            setLocalNotice(ui().noRoute, 'warn');
            return false;
          }
          selectedRowsMeta.set(id, row);
          const first = prevAdds[0]?.id === id ? prevAdds[0] : { id, values: defaultValuesForRanges(row.ranges) };
          selection.adds = prevAdds.length > 1 ? [first, ...prevAdds.slice(1)] : [first];
        } else {
          if (act.effects.remove !== 'all') {
            const sets = route.validSets ?? [];
            if (sets[0]?.length === 1) selection.removeId = row.instanceId;
          }
          if (act.effects.add && prevAdds.length) selection.adds = prevAdds;
        }
        outcomeFilter = { query: '', statCategory: '', affixType: '', availableOnly: true, offset: 0, limit: 40 };
        if (noticeAfter) setLocalNotice(noticeAfter, noticeKind);
        else setLocalNotice(null);
        renderActionsPanel();
        renderItemPanel();
        renderOutcomesPanel();
        if (act.effects.add && prevAdds.length > 0) {
          await refreshPreview({ revalidateAdds: true });
          if (seq === routeSeq) await refreshOutcomes();
        } else {
          const tasks = [refreshPreview({ revalidateAdds: prevAdds.length > 0 })];
          if (act.effects.add) tasks.push(refreshOutcomes());
          await Promise.all(tasks);
        }
        return seq === routeSeq;
      };

      if (nextIds.length === 0) {
        stackedAuxiliaries = [];
        await applyRouteState(act, []);
        return;
      }
      if (nextIds.length === 1) {
        let singleAux = baseAuxiliaries.find(a => a.id === nextIds[0]);
        if (!singleAux) {
          // Remaining omen was only revealed via stacking; re-verify solo eligibility for this target.
          try {
            const seq = routeSeq;
            const soloData = await craftCall('auxiliaries', {
              ...tokenPayload(),
              actionId: act.id,
              intent: targetIntent(),
              availableOnly: false,
            });
            if (seq !== routeSeq) return;
            const info = soloData.auxiliaries.find(a => a.id === nextIds[0]);
            if (info?.status === 'available') {
              singleAux = info;
            } else {
              stackedAuxiliaries = [];
              const clearedName = pick(info?.names || toggleAux?.names, nextIds[0]);
              await applyRouteState(act, [], {
                noticeAfter: ui().omenClearedIncompatible(clearedName, humanizeReason(info?.reason)),
                noticeKind: 'warn',
              });
              return;
            }
          } catch (error) {
            await handleLookupFailure(error);
            return;
          }
        }
        if (singleAux.status && singleAux.status !== 'available') {
          setLocalNotice(humanizeReason(singleAux.reason) || ui().noRoute, 'warn');
          return;
        }
        stackedAuxiliaries = [];
        await applyRouteState(singleAux, nextIds);
        const curSeq = routeSeq;
        const allOmens = plan?.omens || [];
        const activeMeta = allOmens.find(o => o.id === nextIds[0]);
        const mayStack = activeMeta && allOmens.some(o => o.id !== nextIds[0] && !activeMeta.exclusiveWith?.includes(o.id));
        if (mayStack) {
          const stackData = await craftCall('auxiliaries', {
            ...tokenPayload(),
            actionId: act.id,
            intent: targetIntent(),
            selection: { omen: nextIds[0] },
            availableOnly: true,
          });
          if (curSeq === routeSeq) {
            stackedAuxiliaries = (stackData.auxiliaries || []).filter(cand => cand.id !== nextIds[0]);
            renderActionsPanel();
          }
        }
        return;
      }
      // Two omens stacked: validate combination against server before switching route
      try {
        const seq = routeSeq;
        const data = await craftCall('auxiliaries', {
          ...tokenPayload(),
          actionId: act.id,
          intent: targetIntent(),
          selection: { omen: nextIds[0] },
          availableOnly: false,
        });
        if (seq !== routeSeq) return;
        const combo = data.auxiliaries.find(a => a.id === nextIds[1]);
        if (!combo || combo.status !== 'available') {
          setLocalNotice(humanizeReason(combo?.reason) || ui().noRoute, 'warn');
          return;
        }
        await applyRouteState(combo, nextIds);
      } catch (error) {
        await handleLookupFailure(error);
      }
      return;
    }

    const previous = selectedActionId === act.id ? selection.adds?.[0] : null;
    resetRoute();
    const seq = routeSeq;
    selectedActionId = act.id;
    selectedActionMeta = act;
    route = act;
    if (operation === 'add') {
      const id = route.targetIds.find(id => row.variants.some(v => v.id === id));
      if (!id) {
        resetRoute();
        setLocalNotice(ui().noRoute, 'error');
        return;
      }
      selectedRowsMeta.set(id, row);
      selection.adds = [previous?.id === id ? previous : { id, values: defaultValuesForRanges(row.ranges) }];
    } else if (act.effects.remove !== 'all' && lossSets()[0]?.length === 1) {
      selection.removeId = row.instanceId;
    }
    outcomeFilter = { query: '', statCategory: '', affixType: '', availableOnly: true, offset: 0, limit: 40 };
    renderActionsPanel();
    renderItemPanel();
    renderOutcomesPanel();
    const tasks = [refreshPreview()];
    if (act.effects.add) tasks.push(refreshOutcomes());
    if (act.omenIds?.length) {
      tasks.push(craftCall('auxiliaries', { ...tokenPayload(), actionId: act.id, intent: targetIntent(), availableOnly: true })
        .then(data => {
          if (seq !== routeSeq) return;
          baseAuxiliaries = data.auxiliaries;
          stackedAuxiliaries = [];
          renderActionsPanel();
        }).catch(error => { if (seq === routeSeq) setLocalNotice(error.message, 'error'); }));
    }
    await Promise.all(tasks);
  }

  function chooseLoss(id) {
    if (applying) return;
    const { count: reqRem, candidates, validSets } = availableRemovalMeta();
    if (route && chosenTarget?.operation === 'remove') {
      const first = chosenTarget.row.instanceId;
      if (reqRem >= 2) {
        if (id === first) return;
        if (selection.removeIds?.includes(id)) {
          delete selection.removeIds;
        } else if (validSets.some(s => s.length === reqRem && s.includes(first) && s.includes(id))) {
          delete selection.removeId;
          selection.removeIds = [first, id];
        } else {
          return;
        }
      } else {
        delete selection.removeIds;
        selection.removeId = first;
      }
    } else if (reqRem >= 2) {
      let cur = Array.isArray(selection.removeIds)
        ? [...selection.removeIds]
        : (selection.removeId ? [selection.removeId] : []);
      delete selection.removeId;
      const canCheckPairs = validSets.some(s => s.length === reqRem && !cur.every(c => s.includes(c)));
      if (cur.includes(id)) {
        cur = cur.filter(x => x !== id);
      } else if (candidates.length && !candidates.includes(id)) {
        return;
      } else if (cur.length === 0) {
        cur = [id];
      } else if (cur.length === 1) {
        const pairValid = !canCheckPairs || validSets.some(s => s.length === reqRem && s.includes(cur[0]) && s.includes(id));
        cur = pairValid ? [cur[0], id] : [id];
      } else {
        const withLast = !canCheckPairs || validSets.some(s => s.length === reqRem && s.includes(cur.at(-1)) && s.includes(id));
        const withFirst = !canCheckPairs || validSets.some(s => s.length === reqRem && s.includes(cur[0]) && s.includes(id));
        cur = withLast ? [cur.at(-1), id] : withFirst ? [cur[0], id] : [id];
      }
      if (cur.length) selection.removeIds = cur;
      else delete selection.removeIds;
    } else {
      delete selection.removeIds;
      if (selection.removeId === id) delete selection.removeId;
      else selection.removeId = id;
    }
    const redrawPool = ['replace', 'desecrate'].includes(currentActionObj()?.kind);
    if (redrawPool) {
      outcomeFilter.offset = 0;
      outcomesData = { ...outcomesData, loading: true, options: [] };
    }
    renderItemPanel();
    renderOutcomesPanel();
    const preview = refreshPreview();
    return redrawPool ? Promise.all([preview, refreshOutcomes()]) : preview;
  }

  async function startPlan(item, fallbackBaseNotice = null, template) {
    if (applying) return;
    const seq = ++planSeq;
    setLocalNotice(null);
    try {
      const state = await craftCall('start', { item, template });
      if (seq !== planSeq) return;
      if (fallbackBaseNotice) setLocalNotice(fallbackBaseNotice, 'warn');
      await snapshotChanged(state, true);
    } catch (error) {
      if (seq !== planSeq) return;
      setLocalNotice(error?.message || '无法启动制作规划', 'error');
      renderStarterControls();
    }
  }

  async function resumePlanById(planId) {
    if (!planId || applying) return;
    const seq = ++planSeq;
    setLocalNotice(null);
    try {
      const state = await craftCall('resume', { planId });
      if (seq !== planSeq) return;
      await snapshotChanged(state, true);
    } catch (error) {
      if (seq !== planSeq) return;
      if (error?.status === 404) {
        removePlanFromHistory(planId);
        setLocalNotice(ui().staleResumeNotice, 'warn');
      } else if (error?.status === 409) {
        setLocalNotice(ui().conflictResumeNotice, 'warn');
      } else {
        setLocalNotice(error?.message || '恢复规划失败', 'error');
      }
      renderStarterControls();
    }
  }

  async function openForItem(rawItem, _opts = {}) {
    if (!rawItem) return;
    await loadBasesAndMeta();
    const t = ui();
    if (rawItem.rarity === 'UNIQUE' || rawItem.affixData?.isUnique) {
      const baseName = rawItem.baseName;
      const slug = rawItem.affixData?.slug || findSlugForBase(baseName);
      if (baseName && slug) {
        const implicits = buildBaseImplicits(baseName);
        await startPlan({
          baseName,
          slug,
          rarity: 'normal',
          itemLevel: rawItem.itemLevel || rawItem.affixData?.itemLevel || 82,
          implicits,
          affixes: [],
        }, t.uniqueFallbackNotice(pick(rawItem.bases, baseName)));
        return;
      }
    }
    await startPlan(rawItem);
  }

  function findSlugForBase(baseName) {
    if (!baseCatalog?.items?.length || !baseName) return null;
    return baseCatalog.items.find(b => b.name === baseName)?.slug || null;
  }

  async function refreshActions() {
    if (!plan || centerMode === 'targets') return;
    const seq = ++actionsSeq;
    const body = {
      ...tokenPayload(),
      selection: omenSelectionPayload(),
    };
    if (materialQuery.trim()) body.materialQuery = materialQuery.trim();
    try {
      const res = await craftCall('actions', body);
      if (seq !== actionsSeq) return;
      actionsData = res;
      if (!materialQuery.trim()) {
        allActionsById.clear();
      }
      for (const act of res.actions || []) {
        allActionsById.set(act.id, act);
      }
      renderActionsPanel();
      renderItemPanel();
    } catch (error) {
      if (seq !== actionsSeq) return;
      if (error?.status === 409 && plan?.planId) {
        await resumePlanById(plan.planId);
      } else {
        setLocalNotice(error?.message || '读取通货列表失败', 'error');
      }
    }
  }

  function currentActionObj() {
    if (centerMode === 'targets') return selectedActionMeta;
    return actionsData?.actions?.find(a => a.id === selectedActionId)
      || allActionsById.get(selectedActionId)
      || (selectedActionMeta?.id === selectedActionId ? selectedActionMeta : null);
  }

  async function selectAction(actionId, { preserveSelection = false, revalidateAdds = false } = {}) {
    if (isRevealLocked() && actionId && actionId !== 'Reveal_Desecrated') return;
    selectedActionId = actionId;
    selectedActionMeta = currentActionObj();
    if (!preserveSelection) {
      clearStepSelection({ keepOmen: true });
      if (selectedActionMeta) setSelectedOmenIds(getSelectedOmenIds().filter(id => selectedActionMeta.omenIds?.includes(id)));
    } else {
      previewData = null;
      manualRevealOffer = null;
      manualRevealError = '';
      const reqRem = requiredRemovalCount();
      if (reqRem <= 1 && selection.removeIds?.length) {
        selection.removeId = selection.removeIds[0];
        delete selection.removeIds;
      } else if (reqRem >= 2 && selection.removeId) {
        selection.removeIds = [selection.removeId];
        delete selection.removeId;
      }
    }
    renderActionsPanel();
    renderItemPanel();
    renderOutcomesPanel();
    const act = currentActionObj();
    if (!plan || !actionId) return;
    const auxTask = refreshActionAuxiliaries(act);
    if (act && ['add', 'upgrade', 'replace', 'rebuild', 'desecrate', 'reveal'].includes(act.kind)) {
      if (revalidateAdds) {
        await refreshPreview({ revalidateAdds: true });
        if (selectedActionId === actionId && plan) await refreshOutcomes();
      } else {
        await Promise.all([refreshOutcomes(), refreshPreview({ revalidateAdds })]);
      }
    } else {
      outcomesData = null;
      await refreshPreview({ revalidateAdds });
    }
    await auxTask;
  }

  async function refreshActionAuxiliaries(act) {
    const seq = ++actionAuxSeq;
    if (!act?.omenIds?.length || centerMode !== 'actions') return;
    const omenBox = root.querySelector('#craft-omen-box');
    if (omenBox?.dataset) omenBox.dataset.loading = 'true';
    try {
      const ctx = tokenPayload();
      // List alternatives without the current omen so valid replacements stay selectable.
      const data = await craftCall('auxiliaries', { ...ctx, actionId: act.id });
      if (seq !== actionAuxSeq || act.id !== selectedActionId || ctx.snapshotId !== plan?.snapshotId) return;
      actionAuxiliaries = { actionId: act.id, rows: data.auxiliaries };
      renderActionsPanel();
    } catch (error) {
      if (seq === actionAuxSeq) setLocalNotice(error.message, 'error');
    } finally {
      if (seq === actionAuxSeq) {
        const curBox = root.querySelector('#craft-omen-box');
        if (curBox?.dataset) delete curBox.dataset.loading;
      }
    }
  }

  async function refreshOutcomes() {
    if (!plan || !selectedActionId) return;
    const seq = ++outcomesSeq;
    const resZone = root.querySelector('#craft-outcomes-results-zone');
    if (resZone?.dataset) resZone.dataset.loading = 'true';
    const poolSelection = buildCleanSelection();
    // On a replacement, browse alternatives after the selected loss but before
    // the single addition. The preview still validates the full selection.
    if (['replace', 'desecrate'].includes(currentActionObj()?.kind)) delete poolSelection.adds;
    try {
      const res = await craftCall('outcomes', {
        ...tokenPayload(),
        actionId: selectedActionId,
        selection: poolSelection,
        filter: {
          ...(outcomeFilter.query.trim() ? { query: outcomeFilter.query.trim() } : {}),
          ...(outcomeFilter.statCategory ? { statCategory: outcomeFilter.statCategory } : {}),
          ...(outcomeFilter.affixType ? { affixType: outcomeFilter.affixType } : {}),
          ...(outcomeFilter.availableOnly ? { availableOnly: true } : {}),
          offset: outcomeFilter.offset,
          limit: outcomeFilter.limit,
        },
      });
      if (seq !== outcomesSeq) return;
      if (outcomeFilter.offset && outcomeFilter.offset >= res.total) {
        outcomeFilter.offset = 0;
        return refreshOutcomes();
      }
      outcomesData = res;
      const act = currentActionObj();
      const noFilter = !outcomeFilter.query.trim() && !outcomeFilter.statCategory && !outcomeFilter.affixType;
      const canAutoPick = noFilter
        && res.status === 'available'
        && (res.requiredAdds ?? 1) === 1
        && !(selection.adds?.length)
        && (act?.kind === 'desecrate' || act?.effects?.add === 'directed')
        && res.counts?.available === 1;
      const onlyAvail = canAutoPick
        ? (res.options || []).find(opt => opt.status === 'available')
        : null;
      if (onlyAvail) {
        selectedRowsMeta.set(onlyAvail.id, onlyAvail);
        selection.adds = [{
          id: onlyAvail.id,
          values: defaultValuesForRanges(onlyAvail.ranges, onlyAvail.targetRange),
        }];
      }
      renderOutcomesPanel();
      renderItemPanel();
      if (onlyAvail) refreshPreview();
    } catch (error) {
      if (seq !== outcomesSeq) return;
      setLocalNotice(error?.message || '读取词缀结果失败', 'error');
    } finally {
      if (seq === outcomesSeq) {
        const curZone = root.querySelector('#craft-outcomes-results-zone');
        if (curZone?.dataset) delete curZone.dataset.loading;
      }
    }
  }

  async function refreshPreview({ revalidateAdds = false } = {}) {
    simulationStartError = '';
    if (!plan || !selectedActionId) {
      previewData = null;
      renderPreviewBox();
      return;
    }
    const seq = ++previewSeq;
    previewData = null;
    renderPreviewBox();
    try {
      const res = await craftCall('preview', {
        ...tokenPayload(),
        actionId: selectedActionId,
        selection: buildCleanSelection(),
      });
      if (seq !== previewSeq) return;
      previewData = res;

      // Reconcile Divine Orb rolls whenever targetIds changed (e.g. toggling Blessed Omen in either order)
      if (currentActionObj()?.kind === 'divine' && Array.isArray(res.targetIds)) {
        const allInst = [...(plan.item.implicits || []), ...(plan.item.affixes || [])];
        const nextRolls = {};
        for (const id of res.targetIds) {
          const inst = allInst.find(m => m.instanceId === id);
          if (!inst?.ranges?.length) continue;
          if (Array.isArray(selection.rolls?.[id]) && selection.rolls[id].length === inst.ranges.length) {
            nextRolls[id] = selection.rolls[id].map((v, i) => clampToRange(v, inst.ranges[i]));
          } else {
            nextRolls[id] = inst.values?.length === inst.ranges.length
              ? inst.values.map((v, i) => clampToRange(v, inst.ranges[i]))
              : defaultValuesForRanges(inst.ranges);
          }
        }
        const curKeys = Object.keys(selection.rolls || {}).sort();
        const nextKeys = Object.keys(nextRolls).sort();
        const keysChanged = curKeys.length !== nextKeys.length || curKeys.some((k, i) => k !== nextKeys[i]);
        if (keysChanged && (curKeys.length > 0 || nextKeys.length > 0)) {
          if (nextKeys.length > 0) selection.rolls = nextRolls;
          else delete selection.rolls;
          return refreshPreview({ revalidateAdds });
        }
      }

      // Prune stale removal selection if active omen restricted the legal removal scope
      if (res.impact?.removal?.candidateIds) {
        const candSet = new Set(res.impact.removal.candidateIds);
        let remChanged = false;
        if (selection.removeId && !candSet.has(selection.removeId)) {
          delete selection.removeId;
          remChanged = true;
        }
        if (selection.removeIds?.some(id => !candSet.has(id))) {
          const kept = selection.removeIds.filter(id => candSet.has(id));
          if (kept.length) selection.removeIds = kept;
          else delete selection.removeIds;
          remChanged = true;
        }
        if (remChanged) return refreshPreview({ revalidateAdds });
      }

      // Revalidate kept additions across omen changes: keep legal entries in order (preserving primary target/rolls), drop only what no longer fits
      if (revalidateAdds && Array.isArray(selection.adds) && selection.adds.length) {
        const describeAdds = list => list.map(entry => {
          const meta = selectedRowsMeta.get(entry.id) || outcomesData?.options?.find(o => o.id === entry.id);
          return meta ? pick(meta.templates, entry.id) : entry.id;
        }).join('、');

        if (res.status === 'blocked' || (Number.isInteger(res.requiredAdds) && selection.adds.length > res.requiredAdds)) {
          const probe = res.status === 'blocked'
            ? await craftCall('preview', {
              ...tokenPayload(),
              actionId: selectedActionId,
              selection: { ...buildCleanSelection(), adds: undefined },
            })
            : res;
          if (seq !== previewSeq) return;
          if (probe.status !== 'blocked') {
            const allowedCount = Number.isInteger(probe.requiredAdds)
              ? probe.requiredAdds
              : (Number.isInteger(res.requiredAdds) ? res.requiredAdds : null);
            const originalAdds = [...selection.adds];
            const kept = [];
            const dropped = [];
            let finalPreview = probe;
            let lastTrialBlocked = false;

            for (const entry of originalAdds) {
              if (allowedCount != null && kept.length >= allowedCount) {
                dropped.push(entry);
                continue;
              }
              const trial = [...kept, entry];
              const trialRes = await craftCall('preview', {
                ...tokenPayload(),
                actionId: selectedActionId,
                selection: { ...buildCleanSelection(), adds: serializeAdds(trial) },
              });
              if (seq !== previewSeq) return;
              if (trialRes.status !== 'blocked') {
                kept.push(entry);
                finalPreview = trialRes;
                lastTrialBlocked = false;
              } else {
                dropped.push(entry);
                lastTrialBlocked = true;
              }
            }

            if (kept.length) selection.adds = kept;
            else delete selection.adds;
            if (lastTrialBlocked) {
              finalPreview = await craftCall('preview', {
                ...tokenPayload(),
                actionId: selectedActionId,
                selection: buildCleanSelection(),
              });
              if (seq !== previewSeq) return;
            }
            previewData = finalPreview;
            if (dropped.length) {
              setLocalNotice(ui().addsClearedIncompatible(describeAdds(dropped), humanizeReason(res.reason)), 'warn');
            }
            renderPreviewBox();
            renderOutcomesPanel();
            renderItemPanel();
            return;
          }
        }
      }

      renderPreviewBox();
      renderOutcomesPanel();
      renderItemPanel();
    } catch (error) {
      if (seq !== previewSeq) return;
      if (error?.status === 409 && plan?.planId) {
        await resumePlanById(plan.planId);
      } else {
        setLocalNotice(error?.message || '预览失败', 'error');
      }
    }
  }

  async function runGoalSearch() {
    if (!plan) return;
    const seq = ++goalSeq;
    const usedComp = Number.isInteger(Number(goalInput.component)) && Number(goalInput.component) >= 0
      ? Number(goalInput.component) : 0;
    const goal = {};
    if (goalInput.query.trim()) goal.query = goalInput.query.trim();
    if (goalInput.materialQuery.trim()) goal.materialQuery = goalInput.materialQuery.trim();
    if (goalInput.statCategory) goal.statCategory = goalInput.statCategory;
    if (goalInput.affixType) goal.affixType = goalInput.affixType;
    if (goalInput.min !== '' && Number.isFinite(Number(goalInput.min))) goal.min = Number(goalInput.min);
    if (goalInput.max !== '' && Number.isFinite(Number(goalInput.max))) goal.max = Number(goalInput.max);
    if (usedComp > 0) goal.component = usedComp;
    try {
      const res = await craftCall('goal', {
        ...tokenPayload(),
        goal,
        selection: omenSelectionPayload(),
      });
      if (seq !== goalSeq) return;
      expandedGoalActions.clear();
      goalData = { ...res, component: usedComp };
      renderActionsPanel();
    } catch (error) {
      if (seq !== goalSeq) return;
      setLocalNotice(error?.message || '目标反查失败', 'error');
    }
  }

  async function applyStep() {
    if (!plan || !selectedActionId || !previewData?.complete || !previewData?.previewId || applying) return;
    if (findGoalViolations().length || !isTargetAddBound()) {
      renderPreviewBox();
      return;
    }
    applying = true;
    setLocalNotice(null);
    renderPreviewBox();
    try {
      const updated = await craftCall('apply', {
        ...tokenPayload(),
        actionId: selectedActionId,
        selection: buildCleanSelection(),
        previewId: previewData.previewId,
      });
      applying = false;
      await snapshotChanged(updated);
    } catch (error) {
      applying = false;
      if (error?.status === 409) {
        setLocalNotice(error?.message || '预览已过期，已重新同步当前状态', 'warn');
        if (plan?.planId) await resumePlanById(plan.planId);
      } else {
        setLocalNotice(error?.message || '提交制作步骤失败', 'error');
        renderPreviewBox();
      }
    }
  }

  async function undoOrRedo(op) {
    if (!plan || applying) return;
    const seq = ++planSeq;
    setLocalNotice(null);
    try {
      const updated = await craftCall(op, tokenPayload());
      if (seq === planSeq) await snapshotChanged(updated);
    } catch (error) {
      setLocalNotice(error?.message || '历史操作失败', 'error');
    }
  }

  function refreshMultiAddOptions() {
    // Filters used to find one modifier should not hide the next one.
    Object.assign(outcomeFilter, { query: '', statCategory: '', affixType: '', offset: 0 });
    const search = root.querySelector('#craft-outcome-search');
    if (search) search.value = '';
    outcomesData = { requiredAdds: outcomesData.requiredAdds, options: [], loading: true };
    refreshOutcomes();
  }

  function pickOutcomeRow(row) {
    if (outcomesData?.loading || row.status === 'blocked') return;
    const act = currentActionObj();
    const maxAdds = outcomesData?.requiredAdds ?? act?.count ?? 1;
    if (selection.removeId && Array.isArray(row.removeIds) && !row.removeIds.includes(selection.removeId)) return;
    const current = Array.isArray(selection.adds) ? [...selection.adds] : [];
    if (route && chosenTarget?.operation === 'add' && (maxAdds === 1 || current.length === 0)) {
      const matchesTarget = Boolean(chosenTarget.row?.variants?.some(v => v.id === row.id))
        && (!Array.isArray(route.targetIds) || route.targetIds.includes(row.id));
      if (!matchesTarget) {
        setLocalNotice(ui().targetAddMismatch, 'warn');
        return;
      }
    }
    selectedRowsMeta.set(row.id, row);
    const values = defaultValuesForRanges(row.ranges, row.targetRange);
    if (maxAdds === 1) {
      selection.adds = [{ id: row.id, values }];
    } else {
      if (current.some(item => item.id === row.id)) return;
      if (current.length >= maxAdds) return;
      current.push({ id: row.id, values });
      selection.adds = current;
    }
    if (maxAdds > 1) refreshMultiAddOptions();
    refreshPreview();
    renderOutcomesPanel();
  }

  async function pickGoalOption(act, opt, targetComponent = 0) {
    if (opt.status !== 'available') return;
    selectedActionId = act.id;
    selectedActionMeta = act;
    allActionsById.set(act.id, act);
    centerMode = 'actions';
    clearStepSelection({ keepOmen: getSelectedOmenIds().length > 0 });
    selectedRowsMeta.set(opt.id, opt);
    selection.adds = [{
      id: opt.id,
      values: defaultValuesForRanges(opt.ranges, opt.targetRange, targetComponent),
      goal: Array.isArray(opt.targetRange) && opt.targetRange.length === 2
        ? { component: targetComponent, targetRange: [...opt.targetRange] }
        : null,
    }];
    renderActionsPanel();
    await Promise.all([refreshOutcomes(), refreshPreview(), refreshActionAuxiliaries(act)]);
  }

  function renderBanner() {
    const box = root.querySelector('#craft-notice');
    if (!box) return;
    if (!craftNotice?.text) {
      box.hidden = true;
      box.textContent = '';
      box.className = 'notice craft-notice';
      return;
    }
    box.hidden = false;
    box.textContent = craftNotice.text;
    box.className = `notice craft-notice is-${craftNotice.kind || 'info'}`;
  }

  function renderStarterImplicits() {
    const box = root.querySelector('#craft-base-implicits');
    if (!box) return;
    const t = ui();
    const entry = baseCatalog?.items?.find(b => b.name === starterBaseName);
    const implicits = entry?.implicitAffixes || [];
    if (!implicits.length) {
      box.hidden = true;
      box.replaceChildren();
      starterImplicitValues = [];
      return;
    }
    box.hidden = false;
    const children = [make('span', 'craft-field-label', t.baseImplicitsLabel)];
    implicits.forEach((imp, idx) => {
      const ranges = imp.rollRanges || [];
      const curVals = Array.isArray(starterImplicitValues[idx]) && starterImplicitValues[idx].length === ranges.length
        ? starterImplicitValues[idx]
        : defaultValuesForRanges(ranges);
      starterImplicitValues[idx] = curVals;
      const wrap = make('label', 'craft-base-imp-field');
      const tplLabel = pick(imp.templates, imp.template || (imp.lines || []).join(' / '));
      const lblSpan = make('span', '', tplLabel);
      attachEnHover(lblSpan, imp.templates?.en || imp.template, lblSpan.textContent);
      wrap.append(lblSpan);
      ranges.forEach(([min, max], cIdx) => {
        if (min === max) return;
        const inp = make('input');
        inp.type = 'number';
        inp.min = String(min);
        inp.max = String(max);
        inp.step = String(stepSizeForRange([min, max]));
        inp.value = String(curVals[cIdx]);
        inp.addEventListener('change', () => {
          starterImplicitValues[idx][cIdx] = clampToRange(inp.value, [min, max]);
          inp.value = String(starterImplicitValues[idx][cIdx]);
        });
        wrap.append(inp);
      });
      children.push(wrap);
    });
    box.replaceChildren(...children);
  }

  function resetTemplateFilters() {
    templateFilter = { ...templateFilter, query: '', affixType: '', statCategory: '', statCategories: [], offset: 0 };
    const input = root.querySelector('#craft-template-search');
    if (input) input.value = '';
  }

  function changeStarterBase(name) {
    if (name !== starterBaseName) {
      if (templateOpen && templateRows.length && !window.confirm(ui().template.change)) {
        root.querySelector('#craft-base-select').value = starterBaseName;
        return;
      }
      if (templateOpen) templateRows = [];
      starterBaseName = name;
      starterImplicitValues = [];
      resetTemplateFilters();
    }
    const pool = root.querySelector('#craft-template-bases');
    const top = pool?.lastElementChild?.scrollTop;
    renderStarterControls();
    if (top && pool.lastElementChild) pool.lastElementChild.scrollTop = top;
  }

  function templateItem() {
    return { baseName: starterBaseName, slug: findSlugForBase(starterBaseName), rarity: starterRarity,
      itemLevel: starterItemLevel, implicits: buildBaseImplicits(starterBaseName, starterImplicitValues) };
  }

  function templateChoices() {
    return templateRows.map(({ id, values, fractured }) => ({ id, values, fractured }));
  }

  function templatePager(offset, limit, total, change) {
    const t = ui();
    const pager = make('div', 'craft-pagination');
    const prev = smallButton('‹', 'craft-template-prev', () => change(offset - limit));
    const next = smallButton('›', 'craft-template-next', () => change(offset + limit));
    prev.title = t.prevPage;
    next.title = t.nextPage;
    prev.disabled = offset <= 0;
    next.disabled = offset + limit >= total;
    pager.append(prev, make('span', '', t.pageRange(offset, Math.min(limit, total - offset), total)), next);
    return pager;
  }

  function renderTemplateBases(pool) {
    const t = ui();
    const zone = root.querySelector('#craft-template-bases');
    const limit = 12;
    if (baseOffset >= pool.length) baseOffset = 0;
    const list = make('div', 'craft-template-scroll');
    for (const base of pool.slice(baseOffset, baseOffset + limit)) {
      const btn = make('button', 'craft-template-base');
      btn.type = 'button';
      btn.dataset.name = base.name;
      btn.setAttribute('aria-pressed', String(base.name === starterBaseName));
      const title = pick(base.names, base.name);
      const desc = make('span', 'craft-template-name');
      desc.append(make('strong', '', title));
      if (title !== base.name) desc.append(make('small', '', base.name));
      const req = Object.entries(base.requirements || {}).filter(([, v]) => v > 0)
        .map(([key, value]) => (t.template.req[key] || key) + ' ' + value);
      if (base.lvl) req.unshift('Lv. ' + base.lvl);
      if (req.length) desc.append(make('small', 'craft-template-req', req.join(' · ')));
      btn.append(makeArtThumb([base.name]), desc);
      btn.addEventListener('click', () => changeStarterBase(base.name));
      list.append(btn);
    }
    if (!pool.length) list.append(make('p', 'craft-empty-hint', t.noMatches));
    zone.replaceChildren(templatePager(baseOffset, limit, pool.length, offset => {
      baseOffset = offset;
      renderTemplateBases(pool);
    }), list);
  }

  function templateModTitle(row) {
    const title = make('div', 'craft-template-mod-title');
    const text = pick(row.templates, row.templates.en);
    const tier = row.sourceNames ? pick(row.sourceNames) : ui().tierLabel(row.tier);
    title.append(sideBadge(row.affixType), make('span', 'craft-template-tier', tier),
      attachEnHover(make('span', '', text), row.templates.en, text));
    return title;
  }

  function changeTemplateRows(rows) {
    templateRows = rows;
    templateBase = rows.length ? starterBaseName : '';
    resetTemplateFilters();
    return refreshTemplate();
  }

  function renderTemplateSelection(data, error) {
    const t = ui();
    const zone = root.querySelector('#craft-template-selected');
    const base = baseCatalog.items.find(b => b.name === starterBaseName);
    const children = [];
    if (base) {
      const head = make('div', 'craft-template-summary');
      const title = make('div', 'craft-template-name');
      title.append(make('strong', '', pick(base.names, base.name)), make('small', '', t.rarity[starterRarity] + ' · iLvl ' + starterItemLevel));
      head.append(makeArtThumb([base.name]), title);
      if (templateRows.length) head.append(smallButton(t.template.reset, '', () => changeTemplateRows([])));
      children.push(head);
    }
    if (data) {
      const caps = make('div', 'craft-affix-badges');
      const count = side => templateRows.filter(r => r.affixType === side).length;
      caps.append(sideBadge('prefix', 'span', t.prefixCap(count('prefix'), data.capacity.prefix)),
        sideBadge('suffix', 'span', t.suffixCap(count('suffix'), data.capacity.suffix)));
      children.push(caps);
    }
    if (error) children.push(make('div', 'craft-preview-reason is-blocked', error));
    if (!templateRows.length) {
      const emptyBox = make('div', 'craft-template-empty-box');
      emptyBox.append(make('p', 'craft-empty-hint', t.template.empty));
      children.push(emptyBox);
    }
    for (const [index, row] of templateRows.entries()) {
      const mod = make('div', 'craft-template-existing');
      const controls = make('div', 'craft-template-controls');
      const remove = smallButton(t.removeChip, 'craft-template-remove', () =>
        changeTemplateRows(templateRows.filter(other => other !== row)));
      const label = make('label', 'craft-template-lock');
      const box = make('input', 'craft-template-fracture');
      box.type = 'checkbox';
      box.checked = !!row.fractured;
      box.disabled = row.fixedFracture || row.mark || templateRows.some(r => r !== row && r.fractured);
      box.addEventListener('change', () => {
        row.fractured = box.checked;
        return refreshTemplate();
      });
      label.append(box, make('span', '', t.template.fracture));
      for (const [i, range] of row.ranges.entries()) {
        const [lo, hi] = range;
        if (lo === hi) continue;
        const field = make('input', 'craft-template-value');
        field.type = 'number';
        field.min = String(lo);
        field.max = String(hi);
        field.step = String(stepSizeForRange(range));
        field.value = String(row.values[i] ?? '');
        field.title = lo + ' – ' + hi;
        field.setAttribute('aria-label', (index + 1) + ' · ' + pick(row.templates) + ' · ' + field.title);
        field.addEventListener('input', () => {
          row.values[i] = field.value === '' ? null : Number(field.value);
          validateTemplateValues();
        });
        field.addEventListener('change', () => {
          if (validateTemplateValues() && root.querySelector('#craft-template-start').dataset.ready !== 'true') return refreshTemplate();
        });
        controls.append(field);
      }
      controls.append(label, remove);
      mod.append(templateModTitle(row), controls);
      children.push(mod);
    }
    zone.replaceChildren(...children);
    validateTemplateValues(Boolean(data));
  }

  function validateTemplateValues(ready) {
    const start = root.querySelector('#craft-template-start');
    if (ready != null) start.dataset.ready = String(ready);
    const invalid = templateRows.some(row => row.ranges.some((range, i) => {
      const value = row.values[i];
      return !Number.isFinite(value) || clampToRange(value, range) !== value;
    }));
    start.disabled = invalid || start.dataset.ready !== 'true';
    root.querySelector('#craft-template-error').hidden = !invalid;
    return !invalid;
  }

  function renderTemplateOptions(data) {
    const t = ui();
    const zone = root.querySelector('#craft-template-options');
    const change = changes => {
      Object.assign(templateFilter, { offset: 0 }, changes);
      return refreshTemplate({ filterOnly: true });
    };
    const sides = sideTabs(templateFilter.affixType, data.sideCounts, affixType => change({ affixType }));
    const selectedCats = [...new Set([...(templateFilter.statCategories ?? []), ...(templateFilter.statCategory ? [templateFilter.statCategory] : [])].filter(Boolean))];
    const catWrap = make('div', 'craft-template-facet-wrap');
    const catHead = make('div', 'craft-template-facet-head');
    catHead.append(
      make('span', '', selectedCats.length ? (t.multiCatSelected?.(selectedCats.length) || `${selectedCats.length}`) : (t.multiCatHint || '')),
    );
    const catBar = make('div', 'craft-cat-facets craft-template-facets');
    catBar.setAttribute('role', 'group');
    catBar.setAttribute('aria-label', t.catAll);
    const setCats = nextCats => {
      const clean = [...new Set(nextCats.filter(Boolean))];
      return change({ statCategory: clean.length === 1 ? clean[0] : '', statCategories: clean });
    };
    const allBtn = make('button', 'craft-pill-btn' + (!selectedCats.length ? ' active' : ''), t.catAll);
    allBtn.type = 'button';
    allBtn.setAttribute('aria-pressed', String(!selectedCats.length));
    allBtn.addEventListener('click', () => setCats([]));
    catBar.append(allBtn);
    for (const cat of data.categories) {
      const isSelected = selectedCats.includes(cat.id);
      const btn = make('button', 'craft-pill-btn' + (isSelected ? ' active' : ''), `${pick(cat.labels, cat.id)} (${cat.count})`);
      btn.type = 'button';
      btn.dataset.templateCategory = cat.id;
      btn.setAttribute('aria-pressed', String(isSelected));
      btn.addEventListener('click', () => {
        const next = isSelected
          ? selectedCats.filter(id => id !== cat.id)
          : [...selectedCats, cat.id];
        return setCats(next);
      });
      catBar.append(btn);
    }
    catWrap.append(catHead, catBar);
    const list = make('div', 'craft-template-scroll');
    for (const row of data.options) {
      const button = make('button', 'craft-template-option');
      button.type = 'button';
      button.dataset.id = row.id;
      button.dataset.side = row.affixType;
      button.append(templateModTitle(row));
      button.addEventListener('click', () => {
        if (!validateTemplateValues()) return;
        return changeTemplateRows([...templateRows, { ...row, fixedFracture: row.fractured,
          values: defaultValuesForRanges(row.ranges) }]);
      });
      list.append(button);
    }
    if (!data.total) list.append(make('p', 'craft-empty-hint', starterRarity === 'normal' ? t.template.normal : t.noMatches));
    zone.replaceChildren(sides, catWrap, templatePager(data.offset, data.limit, data.total, offset => change({ offset })), list);
  }

  async function refreshTemplate({ filterOnly = false } = {}) {
    clearTimeout(templateTimer);
    const seq = ++templateSeq;
    if (!templateOpen || !baseCatalog) return;
    const zone = root.querySelector('#craft-template-options');
    const start = root.querySelector('#craft-template-start');
    const clearLoading = () => {
      zone.classList.remove('is-loading');
      zone.removeAttribute('aria-busy');
    };
    if (!filterOnly) {
      start.dataset.ready = 'false';
      start.disabled = true;
    }
    if (!zone.childElementCount) {
      zone.replaceChildren(make('span', 'craft-empty-hint', ui().loading));
    }
    zone.classList.add('is-loading');
    zone.setAttribute('aria-busy', 'true');
    if (!starterBaseName) {
      clearLoading();
      zone.replaceChildren();
      renderTemplateSelection(null, ui().noMatches);
      return;
    }
    if (!Number.isInteger(starterItemLevel) || starterItemLevel < 1 || starterItemLevel > 100) {
      clearLoading();
      zone.replaceChildren();
      renderTemplateSelection(null, ui().ilvlLabel + ' · 1–100');
      return;
    }
    try {
      const data = await craftCall('template', { item: templateItem(), template: templateChoices(), filter: templateFilter });
      if (seq !== templateSeq) return;
      if (data.status !== 'available') {
        clearLoading();
        zone.replaceChildren();
        renderTemplateSelection(null, data.status === 'pending' ? ui().templatePending : data.reason);
        return;
      }
      const validCatIds = new Set(data.categories.map(c => c.id));
      const prevCats = [...new Set([...(templateFilter.statCategories ?? []), ...(templateFilter.statCategory ? [templateFilter.statCategory] : [])].filter(Boolean))];
      const nextCats = prevCats.filter(id => validCatIds.has(id));
      if (nextCats.length !== prevCats.length
        || (templateFilter.affixType && !data.sideCounts[templateFilter.affixType] && data.sideCounts.prefix + data.sideCounts.suffix)
        || (data.offset && data.offset >= data.total)) {
        Object.assign(templateFilter, { statCategory: nextCats.length === 1 ? nextCats[0] : '', statCategories: nextCats, affixType: '', offset: 0 });
        return refreshTemplate({ filterOnly });
      }
      clearLoading();
      renderTemplateOptions(data);
      if (!(filterOnly && start.dataset.ready === 'true')) {
        renderTemplateSelection(data);
      }
    } catch (err) {
      if (seq !== templateSeq) return;
      clearLoading();
      zone.replaceChildren();
      renderTemplateSelection(null, err.message);
    }
  }

  function buildTemplateEditor() {
    const t = ui();
    const editor = make('div', 'craft-template-editor');
    editor.id = 'craft-template-editor';
    const columns = make('div', 'craft-template-columns');
    const column = (stepNum, title, id) => {
      const panel = make('div', 'craft-template-column');
      const colHead = make('div', 'craft-template-col-head');
      colHead.append(make('span', 'craft-tpl-step', String(stepNum)), make('h4', '', title));
      panel.append(colHead);
      const zone = make('div', 'craft-template-zone');
      zone.id = id;
      columns.append(panel);
      return { panel, zone };
    };
    const bases = column(1, t.template.bases, 'craft-template-bases');
    bases.panel.append(bases.zone);
    const mods = column(2, t.template.mods, 'craft-template-options');
    const search = make('input', 'craft-search-input');
    search.type = 'search';
    search.id = 'craft-template-search';
    search.placeholder = t.outcomeSearchPh;
    search.value = templateFilter.query;
    let composingTemplateSearch = false;
    const scheduleTemplateSearch = () => {
      templateFilter.query = search.value;
      templateFilter.offset = 0;
      templateSeq++;
      clearTimeout(templateTimer);
      mods.zone.classList.add('is-loading');
      mods.zone.setAttribute('aria-busy', 'true');
      templateTimer = setTimeout(() => refreshTemplate({ filterOnly: true }), 140);
    };
    search.addEventListener('compositionstart', () => {
      composingTemplateSearch = true;
    });
    search.addEventListener('compositionend', () => {
      composingTemplateSearch = false;
      scheduleTemplateSearch();
    });
    search.addEventListener('input', e => {
      if (composingTemplateSearch || e?.isComposing) return;
      scheduleTemplateSearch();
    });
    mods.panel.append(search, mods.zone);
    const selected = column(3, t.template.title, 'craft-template-selected');
    const error = make('div', 'craft-preview-reason is-blocked', t.template.values);
    error.id = 'craft-template-error';
    error.hidden = true;
    const start = smallButton(t.template.start, 'primary', async () => {
      if (start.disabled || !validateTemplateValues()) return;
      start.disabled = true;
      await startPlan(templateItem(), null, templateChoices());
    });
    start.id = 'craft-template-start';
    start.disabled = true;
    selected.panel.append(selected.zone, error, start);
    editor.append(make('div', 'craft-counts-line', t.template.hint), columns);
    return editor;
  }

  function renderStarterControls() {
    const t = ui();
    const l = lang();
    const buildSel = root.querySelector('#craft-build-select');
    const buildBtn = root.querySelector('#craft-load-build');
    if (buildSel) {
      const buildItems = collectEditableBuildItems();
      buildSel.replaceChildren(
        ...buildItems.map(entry => {
          const opt = make('option', '', entry.label);
          opt.value = entry.key;
          return opt;
        })
      );
      if (starterBuildKey && buildItems.some(i => i.key === starterBuildKey)) buildSel.value = starterBuildKey;
      else if (buildItems.length) starterBuildKey = buildSel.value;
      buildSel.disabled = buildItems.length === 0;
      if (buildBtn) buildBtn.disabled = buildItems.length === 0;
    }

    const catSel = root.querySelector('#craft-base-cat');
    const subSel = root.querySelector('#craft-base-sub');
    const baseSel = root.querySelector('#craft-base-select');
    const rarSel = root.querySelector('#craft-base-rarity');
    const editor = root.querySelector('#craft-template-editor');
    const toggle = root.querySelector('#craft-template-toggle');
    editor.hidden = !templateOpen;
    toggle.textContent = templateOpen ? t.template.close : t.template.open;
    toggle.setAttribute('aria-expanded', String(templateOpen));
    root.querySelector('#craft-start-blank').hidden = templateOpen;
    root.querySelector('#craft-blank-grid').classList.toggle('is-template', templateOpen);
    if (catSel && baseCatalog) {
      const craftableItems = (baseCatalog.items || []).filter(b => Boolean(b.slug));
      const allowedCatIds = new Set(craftableItems.map(b => b.category));
      const catOpts = [make('option', '', t.catAny)];
      catOpts[0].value = '';
      for (const c of metaCategories) {
        if (!allowedCatIds.has(c.id)) continue;
        const opt = make('option', '', `${pick(c.labels, c.id)} (${c.labels.en})`);
        opt.value = c.id;
        catOpts.push(opt);
      }
      catSel.replaceChildren(...catOpts);
      catSel.value = allowedCatIds.has(baseCatFilter) ? baseCatFilter : '';
    }

    if (baseSel && baseCatalog) {
      let pool = (baseCatalog.items || []).filter(b => Boolean(b.slug));
      if (baseCatFilter) pool = pool.filter(b => b.category === baseCatFilter);

      if (subSel) {
        const subMap = new Map();
        for (const b of pool) {
          if (!subMap.has(b.subType)) subMap.set(b.subType, b.subType);
        }
        const subOpts = [make('option', '', t.allSubtypes)];
        subOpts[0].value = '';
        const matchedSub = baseCatalog.subTypes || [];
        for (const id of subMap.keys()) {
          const info = matchedSub.find(s => s.id === id);
          const opt = make('option', '', info ? pick(info.labels, id) : id);
          opt.value = id;
          subOpts.push(opt);
        }
        subSel.replaceChildren(...subOpts);
        subSel.value = subMap.has(baseSubFilter) ? baseSubFilter : '';
      }

      if (baseSubFilter) pool = pool.filter(b => b.subType === baseSubFilter);
      const q = baseQueryFilter.trim().toLowerCase();
      if (q) {
        pool = pool.filter(b => [b.name, b.names?.tw, b.names?.cn, b.names?.en].some(n => String(n || '').toLowerCase().includes(q)));
      }
      const prevBase = starterBaseName || baseSel.value;
      const selected = templateOpen && templateRows.length && baseCatalog.items.find(b => b.name === starterBaseName);
      const selectPool = selected && !pool.includes(selected) ? [selected, ...pool] : pool;
      const baseOpts = selectPool.map(b => {
        const display = pick(b.names, b.name);
        const text = display !== b.name ? `${display} (${b.name})` : b.name;
        const opt = make('option', '', text);
        opt.value = b.name;
        opt.dataset.slug = b.slug;
        return opt;
      });
      baseSel.replaceChildren(...baseOpts);
      if (prevBase && selectPool.some(b => b.name === prevBase)) {
        baseSel.value = prevBase;
        starterBaseName = prevBase;
      } else {
        const firstVal = baseOpts[0]?.value || '';
        if (firstVal !== starterBaseName) starterImplicitValues = [];
        starterBaseName = firstVal;
        if (firstVal) baseSel.value = firstVal;
      }
      renderStarterImplicits();
      if (templateOpen) {
        renderTemplateBases(pool);
        refreshTemplate();
      }
    }

    if (rarSel) {
      rarSel.replaceChildren(...['normal', 'magic', 'rare'].map(r => {
        const opt = make('option', '', t.rarity[r]);
        opt.value = r;
        return opt;
      }));
      rarSel.value = starterRarity || 'normal';
    }
    const ilvlEl = root.querySelector('#craft-base-ilvl');
    if (ilvlEl) ilvlEl.value = String(starterItemLevel ?? 82);

    const recentSel = root.querySelector('#craft-recent-select');
    if (recentSel) {
      const recents = loadRecentPlans();
      const first = make('option', '', t.resumePlaceholder);
      first.value = '';
      recentSel.replaceChildren(first, ...recents.map(entry => {
        const entryTitle = pick(entry.displayNames, entry.displayTitle) || localizedBaseTitle(entry.baseName);
        const opt = make('option', '', `${entryTitle} · ${t.rarity[entry.rarity] || entry.rarity} · ${t.stepLabel(entry.stepCount)}`);
        opt.value = entry.planId;
        return opt;
      }));
      recentSel.value = '';
    }
    const baseSearchEl = root.querySelector('#craft-base-search');
    if (baseSearchEl) {
      baseSearchEl.placeholder = t.baseSearchPh;
      if (baseSearchEl.value !== baseQueryFilter) baseSearchEl.value = baseQueryFilter;
    }

    const toolbar = root.querySelector('#craft-workbench-toolbar');
    const undoBtn = root.querySelector('#craft-undo-btn');
    const redoBtn = root.querySelector('#craft-redo-btn');
    const stepBadge = root.querySelector('#craft-step-badge');
    const copyIdBtn = root.querySelector('#craft-copy-plan-id');
    const metaLabel = root.querySelector('#craft-rules-meta');
    if (toolbar) toolbar.hidden = !plan;
    if (undoBtn) undoBtn.disabled = !plan?.canUndo;
    if (redoBtn) redoBtn.disabled = !plan?.canRedo;
    if (stepBadge) {
      stepBadge.textContent = plan ? t.stepLabel(plan.stepCount ?? 0) : '';
      stepBadge.hidden = !plan;
    }
    if (copyIdBtn) copyIdBtn.hidden = !plan?.planId || centerMode === 'targets';
    if (metaLabel) {
      metaLabel.textContent = plan?.rules
        ? `PoE ${plan.rules.patch || '—'} · Rule v${plan.rules.ruleVersion}`
        : '';
    }
  }

  function computeImpactState() {
    if (!previewData) return null;
    const imp = previewData.impact;
    if (imp?.removal && (imp.removal.candidateIds?.length || imp.removal.excluded?.length || previewData.possibleLossIds?.length)) {
      return {
        kind: 'removal',
        candidates: new Set(imp.removal.candidateIds ?? previewData.possibleLossIds ?? []),
        excluded: new Map((imp.removal.excluded ?? []).map(e => [e.instanceId, e.reason])),
        selected: new Set(imp.removal.selectedIds ?? []),
        forced: Boolean(imp.removal.forced),
        count: imp.removal.count ?? 0,
      };
    }
    if (previewData.possibleLossIds?.length) {
      return {
        kind: 'removal',
        candidates: new Set(previewData.possibleLossIds),
        excluded: new Map(),
        selected: new Set(),
        forced: false,
        count: 1,
      };
    }
    if (imp?.kind === 'fracture') {
      return {
        kind: 'fracture',
        candidates: new Set(imp.candidateIds ?? []),
        excluded: new Map((imp.excluded ?? []).map(e => [e.instanceId, e.reason])),
        selected: new Set(selection.targetId ? [selection.targetId] : []),
        count: 1,
      };
    }
    if (imp?.kind === 'divine') {
      return {
        kind: 'divine',
        candidates: new Set(imp.candidateIds ?? []),
        excluded: new Map((imp.excluded ?? []).map(e => [e.instanceId, e.reason])),
        selected: new Set(),
        count: imp.count ?? 0,
      };
    }
    return null;
  }

  function formatExcludedBreakdown(excludedMap) {
    if (!excludedMap?.size) return '';
    const t = ui();
    const counts = new Map();
    for (const reason of excludedMap.values()) {
      counts.set(reason, (counts.get(reason) || 0) + 1);
    }
    return [...counts.entries()]
      .map(([reason, n]) => `${t.impactReasons?.[reason] || reason} ${n}`)
      .join('、');
  }

  function syncAffixCardState(entry, impactState = null) {
    const t = ui();
    const { id, affix, isImplicit, card, dynTags, topAction, actionsSlot } = entry;
    const wantedRemoval = !isImplicit && chosenTarget?.operation === 'remove' && chosenTarget.row.instanceId === id;
    const pickedRemoval = !isImplicit && (wantedRemoval || selection.removeId === id || Boolean(selection.removeIds?.includes(id)));

    card.classList.remove('is-at-risk', 'is-removing', 'is-impact-excluded', 'is-impact-target', 'is-impact-selected');
    dynTags.replaceChildren();
    topAction.replaceChildren();
    actionsSlot.replaceChildren();

    if (impactState) {
      const exclReason = impactState.excluded.get(id);
      const isCand = impactState.candidates.has(id);
      if (impactState.kind === 'removal' && !isImplicit) {
        card.classList.toggle('is-at-risk', isCand);
        card.classList.toggle('is-removing', Boolean(pickedRemoval || (impactState.forced && isCand)));
        card.classList.toggle('is-impact-excluded', Boolean(exclReason));
        if (exclReason) {
          dynTags.append(make('span', 'affix-tag is-excluded-reason', t.impactReasons?.[exclReason] || exclReason));
        } else if (pickedRemoval || (impactState.forced && isCand)) {
          dynTags.append(make('span', 'affix-tag is-removing-tag', t.impactTags.selectedRemoval));
        } else if (isCand) {
          dynTags.append(make('span', 'affix-tag is-risk-tag', t.impactTags.removableCandidate));
        }
      } else if (impactState.kind === 'fracture' && !isImplicit) {
        const isSel = impactState.selected.has(id);
        card.classList.toggle('is-impact-target', isCand);
        card.classList.toggle('is-impact-selected', isSel);
        card.classList.toggle('is-impact-excluded', Boolean(exclReason));
        if (exclReason) {
          dynTags.append(make('span', 'affix-tag is-excluded-reason', t.impactReasons?.[exclReason] || exclReason));
        } else if (isSel) {
          dynTags.append(make('span', 'affix-tag is-target-tag', t.impactTags.selectedFracture));
        } else if (isCand) {
          dynTags.append(make('span', 'affix-tag is-target-tag', t.impactTags.fractureCandidate));
        }
      } else if (impactState.kind === 'divine') {
        card.classList.toggle('is-impact-target', isCand);
        card.classList.toggle('is-impact-excluded', Boolean(exclReason));
        if (exclReason) {
          dynTags.append(make('span', 'affix-tag is-excluded-reason', t.impactReasons?.[exclReason] || exclReason));
        } else if (isCand) {
          dynTags.append(make('span', 'affix-tag is-target-tag', t.impactTags.divineCandidate));
        }
      }
    } else if (!isImplicit && pickedRemoval) {
      card.classList.add('is-removing');
    }

    if (!isImplicit && affix.unrevealed && plan?.equipmentScope?.regular?.status === 'available' &&
        selectedActionId !== 'Reveal_Desecrated') {
      const btn = smallButton('✦ ' + t.revealAffix, 'craft-reveal-affix primary', async () => {
        materialQuery = '';
        activeGroupTab = 'all';
        if (centerMode !== 'actions') await switchMode('actions');
        if (!allActionsById.has('Reveal_Desecrated')) await refreshActions();
        if (allActionsById.has('Reveal_Desecrated')) await selectAction('Reveal_Desecrated');
      });
      topAction.append(btn);
      return;
    }
    if (!isImplicit && affix.unrevealed && selectedActionId === 'Reveal_Desecrated') {
      dynTags.append(make('span', 'affix-tag is-target-tag craft-revealing-badge', t.revealingTag));
    }

    if (!isImplicit && centerMode === 'targets') {
      const btn = make('button', 'button craft-mini-btn craft-delete-affix', wantedRemoval ? t.willRemove : t.deleteAffix);
      btn.type = 'button';
      btn.disabled = wantedRemoval || !plan.equipmentScope?.[affix.affixType]?.removableIds.includes(id);
      btn.title = affix.fractured ? t.lockedAffix : plan.equipmentScope?.regular.reason || affixText(affix);
      btn.dataset.instance = id;
      btn.addEventListener('click', () => chooseTarget('remove', affix));
      topAction.append(btn);
      return;
    }

    // Explicit targets for the optional material browser.
    const act = currentActionObj();
    if (!isImplicit && act) {
      const ctrlRow = make('div', 'craft-affix-actions');
      const { candidates: removePool } = availableRemovalMeta();

      if (act.kind === 'fracture' && previewData?.targetIds?.includes(affix.instanceId)) {
        const isPicked = selection.targetId === affix.instanceId;
        const btn = make('button', 'button craft-mini-btn' + (isPicked ? ' primary' : ''), isPicked ? t.fractureSelectedBtn : t.fractureTargetBtn);
        btn.type = 'button';
        btn.addEventListener('click', () => {
          selection.targetId = isPicked ? undefined : affix.instanceId;
          if (!selection.targetId) delete selection.targetId;
          refreshPreview();
        });
        ctrlRow.append(btn);
      }

      if (removePool.includes(affix.instanceId) && ['replace', 'remove', 'desecrate'].includes(act.kind)) {
        const isRemoved = selection.removeId === affix.instanceId || Boolean(selection.removeIds?.includes(affix.instanceId));
        const btn = make('button', 'button craft-mini-btn' + (isRemoved ? ' is-danger' : ''), isRemoved ? t.removeSelectedBtn : t.removeTargetBtn);
        btn.type = 'button';
        btn.addEventListener('click', () => chooseLoss(affix.instanceId));
        ctrlRow.append(btn);
      }

      if (ctrlRow.childNodes.length) actionsSlot.append(ctrlRow);
    }
  }

  function renderAffixCard(affix, { isImplicit = false, impactState = null } = {}) {
    const t = ui();
    const id = affix.instanceId;
    const card = make('div', 'craft-affix-item');
    card.dataset.instanceId = id;
    if (affix.fractured) card.classList.add('is-fractured');
    if (affix.desecrated) card.classList.add('is-desecrated');
    if (affix.mark) card.classList.add('is-mark');
    if (affix.unrevealed) card.classList.add('is-unrevealed');

    const top = make('div', 'craft-affix-top');
    const badges = make('div', 'craft-affix-badges');
    if (affix.tier != null) {
      const b = make('span', 'affix-tier', t.tierLabel(affix.tier));
      b.dataset.tierTone = affix.tier === 1 ? 'top' : affix.tier <= 3 ? 'high' : 'mid';
      badges.append(b);
    } else if (!isImplicit && affix.origin?.actionId && !affix.unrevealed && !affix.mark) {
      const b = make('span', 'affix-tier', t.tierLabel(null));
      b.dataset.tierTone = 'top';
      badges.append(b);
    }
    const modLevel = affix.level ?? affix.ilvlReq;
    if (Number.isFinite(modLevel) && modLevel > 1) {
      badges.append(make('span', 'affix-level-pill', `L${modLevel}`));
    }
    if (affix.pool && affix.pool !== 'normal' && affix.pool !== 'base_implicit' && affix.pool !== 'unrevealed') {
      badges.append(make('span', `affix-tag is-pool-${affix.pool}`, t.poolLabels?.[affix.pool] || affix.pool));
    }
    if (isImplicit) {
      const suppTags = [...new Set([...(affix.tagKeys || []), affix.affixType].filter(k => k && k !== 'implicit' && t.suppTags?.[k]))];
      for (const sk of suppTags) {
        badges.append(make('span', 'affix-tag is-supp-' + sk, t.suppTags[sk]));
      }
    }
    const pushFlag = (cond, label, cls) => {
      if (cond) badges.append(make('span', 'affix-tag ' + cls, label));
    };
    pushFlag(affix.fractured, t.itemFlags.fractured, 'is-fractured');
    pushFlag(affix.desecrated && !affix.unrevealed, t.itemFlags.desecrated, 'is-desecrated');
    pushFlag(affix.unrevealed, t.itemFlags.unrevealed, 'is-unrevealed');
    pushFlag(affix.unrevealed && affix.minLevel > 1, t.revealMinLevelTag(affix.minLevel), 'is-tier-cap');
    pushFlag(affix.unrevealed && affix.elevated, t.elevatedTag, 'is-elevated');
    pushFlag(affix.mark, t.itemFlags.mark, 'is-mark');
    pushFlag(affix.crafted, t.itemFlags.crafted, 'is-crafted');
    pushFlag(affix.unresolvedRoll, t.itemFlags.unresolvedRoll, 'is-warn');
    pushFlag(affix.contributes === false && !affix.unrevealed && !affix.mark, t.itemFlags.contributesFalse, 'is-muted');

    const dynTags = make('span', 'craft-affix-dyn-tags');
    badges.append(dynTags);

    const affixRollPct = resolveAffixRollPct(affix);
    top.append(badges);
    if (affix.ranges?.length) {
      const rTxt = affix.ranges.map(([a, b]) => (a === b ? `${a}` : `${a}–${b}`)).join(' / ');
      const isMax = affixRollPct === 100;
      const rChip = make('span', 'craft-affix-range-hint affix-range' + (isMax ? ' is-max-roll' : ''),
        isMax ? `(${rTxt} · ${t.maxRoll})` : `(${rTxt})`);
      if (affixRollPct != null) rChip.title = t.rollPctTip(affixRollPct);
      top.append(rChip);
    }
    const topAction = make('span', 'craft-affix-top-action');
    top.append(topAction);
    card.append(top);

    const lines = pickLines(affix.linesByLang, affix.lines, affix.text);
    const linesWrap = make('div', 'craft-affix-lines');
    const enFallbackLines = affix.linesByLang?.en || affix.lines || [];
    if (lines.length) {
      lines.forEach((line, lIdx) => {
        const p = make('div', 'craft-affix-line', line);
        attachEnHover(p, enFallbackLines[lIdx] ?? enFallbackLines[0], line);
        linesWrap.append(p);
      });
    } else if (affix.values?.length) {
      linesWrap.append(make('div', 'craft-affix-line', `[${affix.values.join(', ')}]`));
    } else {
      linesWrap.append(make('div', 'craft-affix-line is-muted', affix.instanceId));
    }
    card.append(linesWrap);

    if (affixRollPct != null) {
      const pct = Math.max(0, Math.min(100, Math.round(affixRollPct)));
      const rollWrap = make('div', 'craft-roll-bar');
      rollWrap.title = t.rollPctTip(pct);
      const track = make('div', 'craft-roll-track');
      const fill = make('div', 'craft-roll-fill' + (pct === 100 ? ' is-max' : pct >= 70 ? ' is-high' : ''));
      fill.style.width = `${pct}%`;
      track.append(fill);
      rollWrap.append(track, make('span', 'craft-roll-pct', `${pct}%`));
      card.append(rollWrap);
    }

    const actionsSlot = make('div', 'craft-affix-actions-slot');
    card.append(actionsSlot);

    const entry = { id, affix, isImplicit, card, dynTags, topAction, actionsSlot };
    syncAffixCardState(entry, impactState);
    card._entry = entry;
    return card;
  }

  function buildCapBarContent(capRow, cap, prefixes, suffixes, t) {
    const staged = currentActionObj()?.kind === 'add' && previewData?.status === 'available'
      ? (selection.adds || []).map(a => selectedRowsMeta.get(a.id)?.affixType) : [];
    const buildCapPill = (side, mods) => {
      const maxCap = cap[side];
      const added = staged.filter(s => s === side).length;
      const used = added ? `${mods.length} → ${mods.length + added}` : mods.length;
      const labelText = side === 'prefix' ? t.prefixCap(used, maxCap) : t.suffixCap(used, maxCap);
      const wrap = make('span', 'craft-cap-pill craft-side-label');
      wrap.dataset.side = side;
      wrap.append(make('span', '', labelText));
      if (maxCap > 0) {
        const pips = make('span', 'craft-slot-pips');
        for (let i = 0; i < maxCap; i++) {
          const m = mods[i];
          const pip = make('i', 'craft-slot-pip' + (m
            ? (m.fractured ? ' is-fractured' : m.unrevealed ? ' is-unrevealed' : m.desecrated ? ' is-desecrated' : ' is-filled')
            : i < mods.length + added ? ' is-planned' : ' is-open'));
          pips.append(pip);
        }
        wrap.append(pips);
      }
      return wrap;
    };
    capRow.replaceChildren(buildCapPill('prefix', prefixes), buildCapPill('suffix', suffixes));
  }

  function syncImpactBanner(impactSlot, impactBox, impactState, t) {
    let sumText = '';
    if (impactState && (impactState.candidates.size > 0 || impactState.excluded.size > 0)) {
      const exclText = formatExcludedBreakdown(impactState.excluded);
      if (impactState.kind === 'removal') {
        sumText = impactState.forced
          ? t.impactSummary.removalForced(impactState.candidates.size)
          : t.impactSummary.removal(impactState.candidates.size, exclText);
      } else if (impactState.kind === 'fracture') {
        sumText = t.impactSummary.fracture(impactState.candidates.size, exclText);
      } else if (impactState.kind === 'divine') {
        sumText = t.impactSummary.divine(impactState.candidates.size, exclText);
      }
    }
    if (sumText) {
      clearTimeout(impactClearTimer);
      const changed = impactSlot.dataset.open !== 'true' || impactBox.textContent !== sumText;
      impactBox.className = 'craft-impact-summary craft-impact-summary-box is-' + impactState.kind;
      impactBox.textContent = sumText;
      if (changed) {
        impactBox.dataset.pulse = '0';
        if (canAnimateDom()) void impactBox.offsetWidth;
        impactBox.dataset.pulse = '1';
      }
      impactSlot.dataset.open = 'true';
    } else {
      impactSlot.dataset.open = 'false';
      impactBox.classList.remove('craft-impact-summary');
      delete impactBox.dataset.pulse;
      clearTimeout(impactClearTimer);
      if (canAnimateDom()) {
        impactClearTimer = setTimeout(() => {
          if (impactSlot.dataset.open === 'false') impactBox.textContent = '';
        }, 340);
      } else {
        impactBox.textContent = '';
      }
    }
  }

  function renderItemPanel() {
    const host = root.querySelector('#craft-item-card');
    if (!host) return;
    const t = ui();
    if (!plan?.item) {
      host.dataset.itemKey = '';
      renderedItemCards = [];
      host.replaceChildren(make('p', 'craft-empty-hint', t.needItem));
      return;
    }
    const item = plan.item;
    const cap = plan.capacity || { prefix: 0, suffix: 0 };
    const prefixes = item.affixes.filter(m => m.affixType === 'prefix');
    const suffixes = item.affixes.filter(m => m.affixType === 'suffix');
    const impactState = computeImpactState();
    const itemKey = `${plan.planId}:${plan.snapshotId}:${lang()}:step${plan.step?.stepId ?? ''}`;

    // Fast in-place reconciliation: keeps DOM nodes alive so CSS transitions play smoothly.
    if (host.dataset.itemKey === itemKey && host.querySelector('#craft-item-inner') && renderedItemCards.length) {
      const capRow = host.querySelector('#craft-cap-bar');
      if (capRow) buildCapBarContent(capRow, cap, prefixes, suffixes, t);
      const impactSlot = host.querySelector('#craft-impact-slot');
      const impactBox = host.querySelector('#craft-impact-box');
      if (impactSlot && impactBox) syncImpactBanner(impactSlot, impactBox, impactState, t);
      for (const entry of renderedItemCards) syncAffixCardState(entry, impactState);
      return;
    }

    host.dataset.itemKey = itemKey;
    renderedItemCards = [];
    const displayMeta = getItemDisplayMeta(item);
    const frag = make('div', 'craft-item-inner');
    frag.id = 'craft-item-inner';
    frag.append(make('div', 'craft-panel-kicker', t.panelMeta.item));

    const head = make('div', 'craft-item-header');
    head.dataset.rarity = item.rarity;
    const headRow = make('div', 'craft-item-head-row');
    const artThumb = makeArtThumb([displayMeta?.title, item.baseName], (item.slug || '◇').slice(0, 1));
    const headMain = make('div', 'craft-item-head-main');

    const titleWrap = make('div', 'craft-item-title-row');
    const titleLabel = displayMeta?.names
      ? pick(displayMeta.names, displayMeta.title || item.baseName)
      : localizedBaseTitle(item.baseName);
    const h3 = make('h3', '', titleLabel);
    attachEnHover(h3, displayMeta?.names?.en || displayMeta?.title || item.baseName, titleLabel);
    titleWrap.append(h3);
    titleWrap.append(make('span', 'craft-rarity-pill is-' + (item.rarity || 'normal'), t.rarity[item.rarity] || item.rarity));
    headMain.append(titleWrap);

    if (displayMeta?.names && item.baseName) {
      const baseLine = make('div', 'craft-item-base-sub', localizedBaseTitle(item.baseName));
      attachEnHover(baseLine, item.baseName, baseLine.textContent);
      headMain.append(baseLine);
    }

    const metaPills = make('div', 'craft-item-submeta');
    if (item.itemLevel) metaPills.append(make('span', 'craft-meta-pill', `iLvl ${item.itemLevel}`));
    if (item.slug) {
      const slugLbl = localizedSlugLabel(item.slug);
      const slugPill = make('span', 'craft-meta-pill', slugLbl);
      if (slugLbl !== item.slug) slugPill.title = item.slug;
      metaPills.append(slugPill);
    }
    if (item.quality) metaPills.append(make('span', 'craft-meta-pill', `Q${item.quality}%`));
    const socketsBadge = formatSocketsBadge(item.sockets);
    if (socketsBadge) metaPills.append(make('span', 'craft-meta-pill', socketsBadge));
    headMain.append(metaPills);

    headRow.append(artThumb, headMain);
    head.append(headRow);

    const statusFlags = make('div', 'craft-status-flags');
    for (const [k, label] of Object.entries({
      corrupted: t.itemFlags.corrupted,
      destroyed: t.itemFlags.destroyed,
      fractured: t.itemFlags.fractured,
      mirrored: t.itemFlags.mirrored,
      sanctified: t.itemFlags.sanctified,
      unidentified: t.itemFlags.unidentified,
    })) {
      if (item[k]) statusFlags.append(make('span', 'craft-flag-pill is-' + k, label));
    }
    if (statusFlags.childNodes.length) head.append(statusFlags);
    frag.append(head);

    const hasGrantedSkillInImplicits = (item.implicits || []).some(m => /^Grants Skill:/i.test(String(m?.text || '').trim()));
    const propLines = (item.properties || []).filter(line => {
      const trimmed = String(line || '').trim();
      if (/^(?:Item Level|Quality):/i.test(trimmed)) return false;
      if (item.sockets && /^Sockets:/i.test(trimmed)) return false;
      if (hasGrantedSkillInImplicits && /^(?:Granted Skill|Grants Skill):/i.test(trimmed)) return false;
      return true;
    });
    const runeList = Array.isArray(item.runes) ? item.runes.filter(Boolean) : [];
    const hasPropRunes = propLines.some(l => /^Rune:/i.test(String(l).trim()));
    if (propLines.length || (!hasPropRunes && runeList.length)) {
      const specs = make('div', 'craft-item-specs');
      for (const rawLine of propLines) {
        const parsed = localizePropertyLine(rawLine, displayMeta?.runeNames);
        const row = make('div', 'craft-spec-row');
        if (parsed.label) row.append(make('span', 'craft-spec-key', parsed.label));
        const valEl = make('strong', 'craft-spec-val', parsed.value);
        attachEnHover(valEl, parsed.en, parsed.value);
        row.append(valEl);
        specs.append(row);
      }
      if (!hasPropRunes && runeList.length) {
        const row = make('div', 'craft-spec-row');
        row.append(make('span', 'craft-spec-key', t.slotsHeading));
        const runesWrap = make('span', 'craft-spec-val');
        const namesText = runeList.map(r => (typeof r === 'string' ? r : (pick(r.names, r.name || r.id)))).join(', ');
        runesWrap.textContent = namesText;
        row.append(runesWrap);
        specs.append(row);
      }
      frag.append(specs);
    }

    if (item.unknown) {
      frag.append(make('p', 'notice craft-inline-warn', item.unknown));
    }

    // Capacity meter with visual prefix/suffix slot pips
    const capRow = make('div', 'craft-cap-bar');
    capRow.id = 'craft-cap-bar';
    buildCapBarContent(capRow, cap, prefixes, suffixes, t);
    frag.append(capRow);
    const addBtn = make('button', 'button primary craft-add-affix', '+ ' + t.addAffix);
    addBtn.type = 'button';
    addBtn.disabled = Boolean(plan.equipmentScope && plan.equipmentScope.regular.status !== 'available');
    addBtn.title = plan.equipmentScope?.regular.reason || t.addAffix;
    addBtn.addEventListener('click', () => browseTargets(true));
    frag.append(addBtn);

    // Collapsible impact summary banner (smooth expand/collapse in place)
    const impactSlot = make('div', 'craft-motion-collapse');
    impactSlot.id = 'craft-impact-slot';
    impactSlot.dataset.open = 'false';
    const impactInner = make('div', 'craft-motion-collapse-inner');
    const impactBox = make('div', 'craft-impact-summary-box');
    impactBox.id = 'craft-impact-box';
    impactInner.append(impactBox);
    impactSlot.append(impactInner);
    syncImpactBanner(impactSlot, impactBox, impactState, t);
    frag.append(impactSlot);

    const appendCard = (sec, affix, opts = {}) => {
      const c = renderAffixCard(affix, opts);
      if (c._entry) renderedItemCards.push(c._entry);
      sec.append(c);
    };

    if (item.implicits?.length) {
      const sec = make('div', 'craft-affix-section');
      sec.append(make('h4', '', t.implicitHeading));
      for (const imp of item.implicits) appendCard(sec, imp, { isImplicit: true, impactState });
      frag.append(sec);
    }

    const pSec = make('div', 'craft-affix-section');
    pSec.append(sideBadge('prefix', 'h4', `${t.prefixHeading} (${prefixes.length}/${cap.prefix})`));
    if (prefixes.length) {
      for (const p of prefixes) appendCard(pSec, p, { impactState });
    } else {
      pSec.append(make('p', 'craft-empty-slot', '—'));
    }
    frag.append(pSec);

    const sSec = make('div', 'craft-affix-section');
    sSec.append(sideBadge('suffix', 'h4', `${t.suffixHeading} (${suffixes.length}/${cap.suffix})`));
    if (suffixes.length) {
      for (const s of suffixes) appendCard(sSec, s, { impactState });
    } else {
      sSec.append(make('p', 'craft-empty-slot', '—'));
    }
    frag.append(sSec);

    if (item.supplemental?.length) {
      const oSec = make('div', 'craft-affix-section');
      oSec.append(make('h4', '', t.otherHeading));
      for (const o of item.supplemental) appendCard(oSec, o, { isImplicit: true });
      frag.append(oSec);
    }

    // Step diff section
    if (plan.step) {
      const stepBox = make('div', 'craft-step-diff');
      stepBox.append(make('h4', '', `${t.lastStepHeading} · ${stepActionName(plan.step)}`));
      appendPathChance(stepBox, plan.step.pathChance);
      for (const r of plan.step.removed || []) {
        const txt = pickLines(r.linesByLang, r.lines, r.text).join(' / ') || r.instanceId;
        stepBox.append(make('div', 'craft-diff-line is-removed', `− [${t.stepRemoved}] ${txt}`));
      }
      for (const a of plan.step.added || []) {
        const txt = pickLines(a.linesByLang, a.lines, a.text).join(' / ') || a.instanceId;
        stepBox.append(make('div', 'craft-diff-line is-added', `+ [${t.stepAdded}] ${txt}`));
      }
      for (const ch of plan.step.changed || []) {
        const bTxt = pickLines(ch.before?.linesByLang, ch.before?.lines, ch.before?.text).join(' / ');
        const aTxt = pickLines(ch.after?.linesByLang, ch.after?.lines, ch.after?.text).join(' / ');
        stepBox.append(make('div', 'craft-diff-line is-changed', `~ [${t.stepChanged}] ${bTxt} → ${aTxt}`));
      }
      frag.append(stepBox);
    }

    host.replaceChildren(frag);
  }

  const CATEGORY_ORDER = ['currency', 'bone', 'essence', 'alloy', 'reveal'];
  const isRevealAvailable = () => Boolean(
    plan?.item?.affixes?.some(a => a.unrevealed)
    || actionsData?.actions?.some(a => a.id === 'Reveal_Desecrated' && a.status === 'available')
  );
  const orderedCategories = () => (
    isRevealAvailable()
      ? ['reveal', 'currency', 'bone', 'essence', 'alloy']
      : CATEGORY_ORDER
  );
  const isRevealLocked = () => Boolean(
    plan && centerMode === 'actions' && selectedActionId === 'Reveal_Desecrated'
  );
  function cancelRevealMode() {
    actionAuxSeq++;
    outcomesSeq++;
    previewSeq++;
    selectedActionId = null;
    selectedActionMeta = null;
    actionAuxiliaries = null;
    outcomesData = null;
    previewData = null;
    clearStepSelection({ keepOmen: false });
    setLocalNotice(null);
    renderActionsPanel();
    renderItemPanel();
    renderOutcomesPanel();
  }

  function renderActionGroupPills(groupRow) {
    if (!groupRow) return;
    const t = ui();
    const allActions = actionsData?.actions || [];
    const basePool = onlyAvailActions ? allActions.filter(a => a.status === 'available') : allActions;
    const counts = { all: basePool.length };
    const totalCounts = {};
    for (const cat of CATEGORY_ORDER) {
      counts[cat] = 0;
      totalCounts[cat] = 0;
    }
    for (const a of allActions) {
      const cat = materialCategory(a);
      totalCounts[cat] = (totalCounts[cat] || 0) + 1;
    }
    for (const a of basePool) {
      const cat = materialCategory(a);
      counts[cat] = (counts[cat] || 0) + 1;
    }
    if (activeGroupTab !== 'all' && !counts[activeGroupTab]) {
      activeGroupTab = 'all';
    }
    const revealLocked = isRevealLocked();
    const pills = [];
    for (const gid of ['all', ...orderedCategories()]) {
      const label = t.groupTabs[gid];
      if (!label) continue;
      if (gid !== 'all' && gid !== 'currency' && totalCounts[gid] === 0 && activeGroupTab !== gid) continue;
      const count = counts[gid] ?? 0;
      const lockedPill = revealLocked && gid !== 'all' && gid !== 'reveal';
      const pill = make('button', 'craft-pill-btn' + (activeGroupTab === gid ? ' active' : '') + (lockedPill ? ' is-reveal-locked' : ''), `${label} (${count})`);
      pill.type = 'button';
      pill.dataset.groupId = gid;
      pill.disabled = lockedPill || (gid !== 'all' && count === 0);
      if (lockedPill) pill.title = t.revealLockedHint;
      pill.addEventListener('click', () => {
        if (isRevealLocked() && gid !== 'all' && gid !== 'reveal') return;
        activeGroupTab = gid;
        renderActionsPanel();
      });
      pills.push(pill);
    }
    groupRow.replaceChildren(...pills.sort((a, b) => Number(a.disabled) - Number(b.disabled)));
  }

  function buildActionCard(act) {
    const t = ui();
    const cat = materialCategory(act);
    const revealLocked = isRevealLocked() && act.id !== 'Reveal_Desecrated';
    const row = make(
      'button',
      'craft-action-card'
        + (selectedActionId === act.id ? ' active' : '')
        + ` is-${act.status}`
        + (revealLocked ? ' is-reveal-locked' : '')
    );
    row.type = 'button';
    row.dataset.action = act.id;
    row.dataset.category = cat;
    if (revealLocked) {
      row.disabled = true;
      row.setAttribute('aria-disabled', 'true');
      row.title = t.revealLockedHint;
    }
    const inner = make('div', 'craft-card-row');
    inner.append(makeMaterialIcon(act, 'md'));
    const body = make('div', 'craft-card-body');
    const top = make('div', 'craft-action-top');
    const titleWrap = make('div', 'craft-affix-badges');
    const titleEl = make('strong', '', pick(act.names, act.id));
    attachEnHover(titleEl, act.names?.en || act.id, titleEl.textContent);
    titleWrap.append(titleEl, make('span', 'craft-cat-badge is-' + cat, t.catLabels[cat] || cat));
    top.append(titleWrap);
    top.append(make('span', 'craft-status-badge is-' + act.status, t.statusText[act.status] || act.status));
    body.append(top);
    const constraints = formatActionConstraints(act);
    if (constraints.length) {
      const pills = make('div', 'craft-constraint-pills');
      for (const c of constraints) pills.append(make('span', 'craft-constraint-pill is-' + c.tone, c.text));
      body.append(pills);
    }
    const subParts = [];
    if (act.branchCount) subParts.push(t.branchesCount(act.branchCount));
    if (act.reason) subParts.push(humanizeReason(act.reason));
    if (subParts.length) body.append(make('div', 'craft-action-sub', subParts.join(' · ')));
    inner.append(body);
    row.append(inner);
    row.addEventListener('click', () => {
      if (isRevealLocked() && act.id !== 'Reveal_Desecrated') return;
      selectAction(act.id);
    });
    return row;
  }

  function renderActionsListZone(listZone) {
    const t = ui();
    const children = [];
    if (isRevealLocked()) {
      const lockBar = make('div', 'craft-reveal-lock-bar');
      lockBar.append(make('span', 'craft-reveal-lock-text', t.revealLockedBanner));
      const cancelBtn = smallButton(t.cancelRevealBtn, 'craft-cancel-reveal-btn', () => cancelRevealMode());
      cancelBtn.id = 'craft-cancel-reveal';
      lockBar.append(cancelBtn);
      children.push(lockBar);
    }
    if (actionsData?.counts) {
      children.push(make('div', 'craft-counts-line', t.actionSummary(actionsData.counts)));
    }
    const list = make('div', 'craft-action-list');
    const allActions = actionsData?.actions || [];
    const filtered = allActions.filter(a => {
      if (activeGroupTab !== 'all' && materialCategory(a) !== activeGroupTab) return false;
      if (onlyAvailActions && a.status !== 'available') return false;
      return true;
    });
    const cats = orderedCategories();
    // Keep the original category and tier order within each availability band.
    for (const status of ['available', 'pending', 'blocked']) {
      const band = filtered.filter(a => a.status === status);
      if (!band.length) continue;
      if (activeGroupTab !== 'all') {
        for (const act of band) list.append(buildActionCard(act));
        continue;
      }
      for (const cat of cats) {
        const groupItems = band.filter(a => materialCategory(a) === cat);
        if (!groupItems.length) continue;
        const head = make('div', 'craft-action-group-head is-' + cat);
        head.append(
          make('span', 'craft-cat-badge is-' + cat, t.catLabels[cat] || cat),
          make('span', 'craft-counts-line', `${t.statusText[status]} · ${groupItems.length}`)
        );
        list.append(head);
        for (const act of groupItems) list.append(buildActionCard(act));
      }
    }
    if (!filtered.length) {
      list.append(make('p', 'craft-empty-hint', '—'));
    }
    children.push(list);
    listZone.replaceChildren(...children);
  }

  function renderOmenBoxContent(omenBox) {
    const t = ui();
    omenBox.dataset.motionRegion = '1';
    const allOmens = actionsData?.omens || plan?.omens || [];
    const actObj = currentActionObj();
    const omensList = centerMode === 'actions' && actObj
      ? actionAuxiliaries?.actionId === actObj.id ? actionAuxiliaries.rows
        : allOmens.filter(omen => omen.actionIds.includes(actObj.id))
      : allOmens.filter(omen => !['desecrate', 'reveal'].includes(omen.requires));
    if (!omensList.length) {
      omenBox.hidden = true;
      omenBox.dataset.omenKey = '';
      omenBox.dataset.renderSig = '';
      omenBox.replaceChildren();
      return;
    }
    omenBox.hidden = false;
    const omenKey = `${actObj?.id || 'none'}:${omensList.map(o => o.id).join(',')}`;
    const activeIds = getSelectedOmenIds();
    const omenRenderSig = `${omenKey}|${lang()}|${activeIds.join(',')}|${omensList.map(o => `${o.status || ''}:${o.reason || ''}`).join(',')}`;
    if (omenBox.dataset.renderSig === omenRenderSig && omenBox.childElementCount >= 2) {
      return;
    }
    const omenListChanged = omenBox.dataset.omenKey !== omenKey;
    omenBox.dataset.omenKey = omenKey;
    omenBox.dataset.renderSig = omenRenderSig;
    const activeOmens = activeIds.map(id => omensList.find(o => o.id === id)).filter(Boolean);
    if (omenDrawerOpen || activeOmens.length || (centerMode === 'actions' && actObj && omensList.length > 0 && omensList.length <= 4)) {
      omenBox.open = true;
    }
    const activeNames = activeOmens.length ? activeOmens.map(o => pick(o.names, o.id)).join(' + ') : t.omenNone;
    const sumLabel = centerMode === 'actions' && actObj
      ? `${t.auxHeader} (${pick(actObj.names, actObj.id)}): ${activeNames}`
      : `${t.omenHeading}: ${activeNames}`;
    const sum = make('summary', 'craft-omen-summary', sumLabel);
    const omenGrid = make('div', 'craft-omen-grid');
    const noneBtn = make('button', 'craft-omen-chip craft-omen-none' + (!activeIds.length ? ' active' : ''), t.omenNone);
    noneBtn.type = 'button';
    noneBtn.addEventListener('click', () => {
      setSelectedOmenIds([]);
      const hadGoal = Boolean(goalData);
      invalidateGoalResults();
      if (plan) {
        refreshActions();
        if (selectedActionId) selectAction(selectedActionId, { preserveSelection: true, revalidateAdds: Boolean(selection.adds?.length) });
        if (hadGoal && centerMode === 'goal') runGoalSearch();
        else if (centerMode === 'goal') renderActionsPanel();
      }
    });
    omenGrid.append(noneBtn);

    for (const omen of omensList) {
      const compat = !actObj || omen.actionIds.includes(actObj.id);
      const isActive = activeIds.includes(omen.id);
      const canStackWithCurrent = !isActive && activeIds.length === 1 && !omen.exclusiveWith?.includes(activeIds[0]);
      const isBossOmen = Boolean(omen.effect?.revealGuaranteedPool);
      const btn = make('button', 'craft-omen-chip'
        + (isActive ? ' active' : '')
        + (isBossOmen ? ' is-boss-omen' : '')
        + (canStackWithCurrent ? ' is-stackable' : '')
        + (!compat ? ' is-incompat' : ''), '');
      btn.type = 'button';
      btn.disabled = !isActive && (!compat || (omen.status != null && omen.status !== 'available'));
      btn.dataset.omen = omen.id;
      const effText = t.omenEffect(omen.effect || {});
      btn.title = effText + (canStackWithCurrent ? ` · ${t.omenStackHint}` : '') + (omen.reason ? ` · ${humanizeReason(omen.reason)}` : '');
      const chipRow = make('div', 'craft-card-row is-compact');
      chipRow.append(makeMaterialIcon({ ...omen, role: 'auxiliary', group: 'omen' }, 'sm'));
      const chipBody = make('div', 'craft-card-body');
      const chipTop = make('div', 'craft-omen-chip-top');
      const nameEl = make('strong', '', pick(omen.names, omen.id));
      attachEnHover(nameEl, omen.names?.en || omen.id, nameEl.textContent);
      chipTop.append(nameEl);
      chipTop.append(make('span', 'craft-omen-scope-tag', t.omenScopeTag(omen.effect || {})));
      chipBody.append(chipTop);
      const desc = effText + (canStackWithCurrent ? ` · + ${t.omenStackHint}` : '') + (!compat || (omen.status && omen.status !== 'available' && omen.reason) ? (omen.reason ? ` · ${humanizeReason(omen.reason)}` : '') : '');
      chipBody.append(make('small', '', desc));
      chipRow.append(chipBody);
      btn.append(chipRow);
      btn.addEventListener('click', () => {
        if (isActive) {
          setSelectedOmenIds(activeIds.filter(id => id !== omen.id));
        } else {
          const kept = activeIds.filter(id => !omen.exclusiveWith?.includes(id));
          setSelectedOmenIds([...kept, omen.id].slice(-2));
        }
        const hadGoal = Boolean(goalData);
        invalidateGoalResults();
        if (plan) {
          refreshActions();
          if (selectedActionId) selectAction(selectedActionId, { preserveSelection: true, revalidateAdds: Boolean(selection.adds?.length) });
          if (hadGoal && centerMode === 'goal') runGoalSearch();
          else if (centerMode === 'goal') renderActionsPanel();
        }
      });
      omenGrid.append(btn);
    }
    if (omenListChanged) {
      applyListStagger(omenGrid.children);
      pulseRefresh(omenBox, 420);
    }
    omenBox.replaceChildren(sum, omenGrid);
  }

  function smallButton(text, cssClass, onClick) {
    const button = make('button', 'button craft-mini-btn ' + cssClass, text);
    button.type = 'button';
    button.addEventListener('click', onClick);
    return button;
  }

  function sideBadge(side, tag = 'span', label = ui().affixSide[side]) {
    const badge = make(tag, 'craft-side-label', label);
    badge.dataset.side = side;
    return badge;
  }

  function sideTabs(active, counts, choose, onlyAvailable = true) {
    const t = ui();
    const bar = make('div', 'craft-side-tabs');
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', t.affixSide['']);
    for (const side of ['', 'prefix', 'suffix']) {
      const count = counts && (side ? counts[side] : counts.prefix + counts.suffix);
      const button = sideBadge(side, 'button');
      button.type = 'button';
      button.classList.add('craft-side-tab');
      button.setAttribute('aria-pressed', String(active === side));
      if (count != null) {
        button.append(make('span', 'craft-side-count', String(count)));
        button.disabled = Boolean(side && !count && onlyAvailable && side !== active);
      }
      button.addEventListener('click', () => {
        for (const option of bar.children) option.setAttribute('aria-pressed', String(option === button));
        choose(side);
      });
      bar.append(button);
    }
    return bar;
  }

  function renderTargetList(zone) {
    const t = ui();
    if (!targetPage) {
      zone.replaceChildren(make('p', 'craft-empty-hint', t.loading));
      return;
    }
    const { options, offset, limit, total } = targetPage;
    const sides = sideTabs(targetSide, targetPage.sideCounts, side => {
      targetSide = side;
      targetOffset = 0;
      refreshTargets();
    });
    const list = make('div', 'craft-action-list craft-target-options');
    for (const row of options) {
      const btn = make('button', 'craft-action-card craft-target-row');
      btn.type = 'button';
      btn.dataset.side = row.affixType;
      const titleEl = make('strong', '', affixText(row));
      attachEnHover(titleEl, row.templates?.en, titleEl.textContent);
      const title = make('div', 'craft-affix-badges');
      title.append(sideBadge(row.affixType), titleEl);
      btn.append(title);
      const metaBadges = make('div', 'craft-constraint-pills');
      const tiers = (row.variants || []).map(v => v.tier).filter(x => x != null);
      if (tiers.length) {
        const best = Math.min(...tiers);
        const tb = make('span', 'affix-tier', t.tierLabel(best));
        tb.dataset.tierTone = best === 1 ? 'top' : best <= 3 ? 'high' : 'mid';
        metaBadges.append(tb);
      }
      if (row.ranges?.length) {
        const rTxt = row.ranges.map(([a, b]) => (a === b ? `${a}` : `${a}–${b}`)).join(' / ');
        metaBadges.append(make('span', 'craft-constraint-pill', `(${rTxt})`));
      }
      const pools = [...new Set((row.variants || []).map(v => v.pool).filter(Boolean))];
      for (const p of pools.slice(0, 3)) {
        metaBadges.append(make('span', 'craft-constraint-pill is-pool', t.poolLabels?.[p] || p));
      }
      btn.append(metaBadges);
      btn.addEventListener('click', () => chooseTarget('add', row));
      list.append(btn);
    }
    if (!options.length) list.append(make('p', 'craft-empty-hint', t.noMatches));
    zone.replaceChildren(sides, list);
    if (total <= limit) return;
    const changePage = step => {
      targetOffset = offset + step * limit;
      return refreshTargets();
    };
    const pager = make('div', 'craft-pagination');
    const prev = smallButton(t.prevPage, 'craft-target-prev', () => changePage(-1));
    const next = smallButton(t.nextPage, 'craft-target-next', () => changePage(1));
    prev.disabled = offset === 0;
    next.disabled = offset + limit >= total;
    pager.append(prev, make('span', '', t.pageRange(offset, options.length, total)), next);
    zone.append(pager);
  }

  function routeEffect(act) {
    const t = ui();
    if (act.effects.remove === 'all') return plan.item.affixes.length ? t.replaceAll : t.rebuild;
    if (act.effects.add === 'placeholder') return chosenTarget.operation === 'remove' ? t.replaceOne : t.desecrate;
    if (act.effects.add === 'reveal') return t.reveal;
    if (act.effects.remove) return act.effects.add ? t.replaceOne : t.removeOnly;
    return [act.effects.add === 'directed' ? t.directedAdd : t.randomAdd,
      act.to && t.upgradeTo + ' ' + t.rarity[act.to]].filter(Boolean).join(' · ');
  }

  function dismissTargetSheet() {
    clearTimeout(targetDismissTimer);
    const sheet = root.querySelector('#craft-route-sheet');
    if (sheet && canAnimateDom() && sheet.dataset.sheetState !== 'exit') {
      sheet.dataset.sheetState = 'exit';
      targetDismissTimer = setTimeout(() => {
        browseTargets(true);
      }, 190);
      return;
    }
    browseTargets(true);
  }

  function renderAffixFlow(wrap) {
    const t = ui();
    if (!plan) {
      wrap.append(make('p', 'craft-empty-hint', t.needItem));
      return;
    }
    const head = make('div', 'craft-item-title-row');
    head.append(make('h3', 'craft-panel-heading', chosenTarget ? t.materials : t.addAffix));
    wrap.append(head);
    if (!chosenTarget) {
      lastRouteOmenKey = '';
      if (plan.equipmentScope?.regular.status !== 'available' && plan.equipmentScope?.regular.reason) {
        wrap.append(make('p', 'craft-empty-hint', plan.equipmentScope.regular.reason));
        return;
      }
      const pane = make('div', 'craft-browse-pane');
      pane.dataset.paneState = 'enter';
      const input = make('input', 'craft-search-input');
      input.type = 'search';
      input.id = 'craft-target-search';
      input.placeholder = t.targetSearch;
      input.setAttribute('aria-label', t.targetSearch);
      input.value = targetQuery;
      const zone = make('div', 'craft-target-list');
      zone.id = 'craft-target-list';
      let composingTargetSearch = false;
      const scheduleTargetSearch = () => {
        clearTimeout(targetTimer);
        targetSeq++;
        targetQuery = input.value;
        targetOffset = 0;
        if (zone.childElementCount) {
          zone.classList.add('is-loading');
          zone.setAttribute('aria-busy', 'true');
        }
        targetTimer = setTimeout(refreshTargets, 130);
      };
      input.addEventListener('compositionstart', () => {
        composingTargetSearch = true;
      });
      input.addEventListener('compositionend', () => {
        composingTargetSearch = false;
        scheduleTargetSearch();
      });
      input.addEventListener('input', e => {
        if (composingTargetSearch || e?.isComposing) return;
        scheduleTargetSearch();
      });
      renderTargetList(zone);
      pane.append(input, zone);
      wrap.append(pane);
      return;
    }
    const { operation, row, reason } = chosenTarget;
    const sheet = make('div', 'craft-route-sheet');
    sheet.id = 'craft-route-sheet';
    sheet.dataset.sheetState = 'enter';
    sheet.dataset.motionRegion = '1';

    const summary = make('div', 'craft-route-target');
    const summaryTitle = make('strong', '', affixText(row));
    attachEnHover(summaryTitle, row.templates?.en || row.lines?.[0], summaryTitle.textContent);
    const summaryHead = make('div', 'craft-affix-badges');
    summaryHead.append(sideBadge(row.affixType), make('small', 'craft-action-sub', operation === 'add' ? t.addAffix : t.willRemove));
    summary.append(summaryHead, summaryTitle, smallButton(t.changeAffix, 'craft-change-target', () => dismissTargetSheet()));
    sheet.append(summary);
    if (!routes?.length) {
      if (!routes) {
        sheet.dataset.loading = 'true';
        sheet.append(makeMotionLoader(t.loading));
      } else {
        sheet.append(make('p', 'craft-empty-hint', [t.noRoute, reason].filter(Boolean).join(' ')));
      }
      wrap.append(sheet);
      return;
    }
    const routeCounts = {};
    for (const r of routes) {
      const c = materialCategory(r);
      routeCounts[c] = (routeCounts[c] || 0) + 1;
    }
    const routeCats = CATEGORY_ORDER.filter(c => routeCounts[c] > 0);
    if (activeRouteCategory !== 'all' && !routeCounts[activeRouteCategory]) activeRouteCategory = 'all';
    if (routeCats.length >= 2) {
      const catBar = make('div', 'craft-group-pills craft-route-cats');
      const makeCatPill = (id, lbl) => {
        const pill = make('button', 'craft-pill-btn' + (activeRouteCategory === id ? ' active' : ''), lbl);
        pill.type = 'button';
        pill.dataset.routeCat = id;
        pill.addEventListener('click', () => {
          activeRouteCategory = id;
          renderActionsPanel();
        });
        return pill;
      };
      catBar.append(makeCatPill('all', `${t.groupTabs.all} (${routes.length})`));
      for (const c of routeCats) {
        catBar.append(makeCatPill(c, `${t.catLabels[c] || c} (${routeCounts[c]})`));
      }
      sheet.append(catBar);
    }

    const visibleRoutes = activeRouteCategory === 'all'
      ? routes
      : routes.filter(r => materialCategory(r) === activeRouteCategory);
    const list = make('div', 'craft-action-list');
    for (const act of visibleRoutes) {
      const cat = materialCategory(act);
      const btn = make('button', 'craft-action-card craft-route' + (selectedActionId === act.id ? ' active' : ''));
      btn.type = 'button';
      btn.dataset.action = act.id;
      btn.dataset.category = cat;
      const inner = make('div', 'craft-card-row');
      inner.append(makeMaterialIcon(act, 'md'));
      const body = make('div', 'craft-card-body');
      const rTop = make('div', 'craft-action-top');
      const rTitleWrap = make('div', 'craft-affix-badges');
      const rTitle = make('strong', '', pick(act.names, act.id));
      attachEnHover(rTitle, act.names?.en || act.id, rTitle.textContent);
      rTitleWrap.append(rTitle, make('span', 'craft-cat-badge is-' + cat, t.catLabels[cat] || cat));
      rTop.append(rTitleWrap, make('small', 'craft-action-sub', routeEffect(act)));
      body.append(rTop);
      const constraints = formatActionConstraints(act);
      if (constraints.length) {
        const pills = make('div', 'craft-constraint-pills');
        for (const c of constraints) pills.append(make('span', 'craft-constraint-pill is-' + c.tone, c.text));
        body.append(pills);
      }
      inner.append(body);
      btn.append(inner);
      btn.addEventListener('click', () => chooseRoute(act));
      list.append(btn);
    }
    applyListStagger(list.children);
    const shownAux = visibleAuxiliaries();
    if (!shownAux.length) {
      lastRouteOmenKey = '';
      sheet.append(list);
      wrap.append(sheet);
      return;
    }
    const routeOmenKey = `${selectedActionMeta?.id || ''}:${shownAux.map(a => a.id).join(',')}`;
    const routeOmenChanged = lastRouteOmenKey !== routeOmenKey;
    lastRouteOmenKey = routeOmenKey;
    const activeIds = getSelectedOmenIds();
    const drawer = make('div', 'craft-motion-collapse craft-route-omen-drawer');
    drawer.dataset.open = 'true';
    const drawerInner = make('div', 'craft-motion-collapse-inner');
    const box = make('details', 'craft-omen-box');
    box.dataset.motionRegion = '1';
    box.open = activeIds.length > 0 || shownAux.length <= 4;
    const activeNames = activeIds
      .map(id => shownAux.find(aux => aux.id === id) || plan?.omens?.find(o => o.id === id))
      .filter(Boolean)
      .map(o => pick(o.names, o.id));
    const label = activeNames.length ? activeNames.join(' + ') : t.optionalOmens;
    box.append(make('summary', 'craft-omen-summary', `${t.auxHeader} (${pick(selectedActionMeta.names)}) · ${label}`));
    const grid = make('div', 'craft-omen-grid');
    for (const aux of shownAux) {
      const active = activeIds.includes(aux.id);
      const canStack = !active && activeIds.length === 1 && !aux.exclusiveWith?.includes(activeIds[0]);
      const effect = aux.effect || {};
      const hint = t.omenEffect(effect);
      const btn = make('button', 'button craft-mini-btn craft-route-omen' + (active ? ' primary' : '') + (canStack ? ' is-stackable' : ''), '');
      btn.type = 'button';
      btn.title = hint + (canStack ? ` · ${t.omenStackHint}` : '');
      btn.dataset.omen = aux.id;
      btn.setAttribute('aria-pressed', String(active));
      const oRow = make('div', 'craft-card-row is-compact');
      oRow.append(makeMaterialIcon({ ...aux, role: 'auxiliary', group: 'omen' }, 'sm'));
      const oBody = make('div', 'craft-card-body');
      const oTop = make('div', 'craft-omen-chip-top');
      const oName = make('strong', '', pick(aux.names, aux.id));
      attachEnHover(oName, aux.names?.en || aux.id, oName.textContent);
      oTop.append(oName, make('span', 'craft-omen-scope-tag', t.omenScopeTag(effect)));
      oBody.append(oTop, make('small', '', hint + (canStack ? ` · + ${t.omenStackHint}` : '')));
      oRow.append(oBody);
      btn.append(oRow);
      btn.addEventListener('click', () => chooseRoute(selectedActionMeta, aux));
      grid.append(btn);
    }
    if (routeOmenChanged) {
      applyListStagger(grid.children);
      pulseRefresh(box, 420);
    }
    box.append(grid);
    drawerInner.append(box);
    drawer.append(drawerInner);
    sheet.append(drawer, list);
    wrap.append(sheet);
  }

  function ensureCenterShell(host) {
    let shell = host.querySelector('#craft-center-shell');
    if (shell) return shell;
    shell = make('div', 'craft-center-shell');
    shell.id = 'craft-center-shell';

    const headBar = make('div', 'craft-panel-head-bar');
    const kicker = make('div', 'craft-panel-kicker');
    kicker.id = 'craft-panel-kicker-actions';

    const modeSwitch = make('div', 'craft-mode-switch');
    modeSwitch.id = 'craft-mode-switch';
    modeSwitch.setAttribute('role', 'group');

    const slider = make('span', 'craft-mode-slider');
    slider.setAttribute('aria-hidden', 'true');

    const affixBtn = make('button', 'craft-mode-switch-btn craft-mode-targets-btn craft-back-affixes');
    affixBtn.type = 'button';
    affixBtn.id = 'craft-mode-targets-btn';
    affixBtn.addEventListener('click', () => browseTargets(true));

    const currencyBtn = make('button', 'craft-mode-switch-btn craft-mode-actions-btn craft-more-methods');
    currencyBtn.type = 'button';
    currencyBtn.id = 'craft-mode-actions-btn';
    currencyBtn.addEventListener('click', () => switchMode('actions'));

    modeSwitch.append(slider, affixBtn, currencyBtn);
    headBar.append(kicker, modeSwitch);

    const body = make('div', 'craft-center-inner');
    body.id = 'craft-actions-body';
    shell.append(headBar, body);
    host.replaceChildren(shell);
    return shell;
  }

  function updateCenterSwitch(host, t) {
    const kicker = host.querySelector('#craft-panel-kicker-actions');
    if (kicker) kicker.textContent = t.panelMeta.actions;
    const modeSwitch = host.querySelector('#craft-mode-switch');
    if (!modeSwitch) return;
    const isAffix = centerMode === 'targets';
    modeSwitch.hidden = !plan;
    modeSwitch.dataset.mode = isAffix ? 'targets' : 'actions';
    modeSwitch.setAttribute('aria-label', `${t.modeSwitchAffix} / ${t.modeSwitchCurrency}`);
    const affixBtn = modeSwitch.querySelector('#craft-mode-targets-btn');
    const currencyBtn = modeSwitch.querySelector('#craft-mode-actions-btn');
    if (affixBtn) {
      affixBtn.textContent = t.modeSwitchAffix;
      affixBtn.setAttribute('aria-pressed', String(isAffix));
      affixBtn.classList.toggle('is-active', isAffix);
      const locked = isRevealLocked();
      affixBtn.disabled = locked;
      affixBtn.classList.toggle('is-reveal-locked', locked);
      affixBtn.title = locked ? t.revealLockedHint : '';
    }
    if (currencyBtn) {
      currencyBtn.textContent = t.modeSwitchCurrency;
      currencyBtn.setAttribute('aria-pressed', String(!isAffix));
      currencyBtn.classList.toggle('is-active', !isAffix);
    }
  }

  function renderActionsPanel() {
    const host = root.querySelector('#craft-actions-panel');
    if (!host) return;
    const more = centerMode !== 'targets' && Boolean(plan);
    const rulesMeta = root.querySelector('#craft-rules-meta');
    const planIdBtn = root.querySelector('#craft-copy-plan-id');
    if (rulesMeta) rulesMeta.hidden = !more;
    if (planIdBtn) planIdBtn.hidden = !more;
    const t = ui();

    const prevMode = host.dataset.mode || '';
    const shell = ensureCenterShell(host);
    const body = shell.querySelector('#craft-actions-body');
    updateCenterSwitch(host, t);

    // Fast path: preserve active search input DOM node when only action list, group pills, or omen change
    const existingListZone = body.querySelector('#craft-actions-list-zone');
    if (existingListZone && prevMode === centerMode && host.dataset.lang === lang() && host.dataset.hasPlan === String(Boolean(plan)) && centerMode === 'actions' && plan) {
      const existingOmenBox = body.querySelector('#craft-omen-box');
      if (existingOmenBox) renderOmenBoxContent(existingOmenBox);
      const groupRow = body.querySelector('#craft-group-pills');
      if (groupRow) renderActionGroupPills(groupRow);
      const goalTabBtn = body.querySelector('#craft-mode-tabs-goal');
      if (goalTabBtn) {
        const locked = isRevealLocked();
        goalTabBtn.disabled = locked;
        goalTabBtn.classList.toggle('is-reveal-locked', locked);
        goalTabBtn.title = locked ? t.revealLockedHint : '';
      }
      renderActionsListZone(existingListZone);
      renderStepper();
      return;
    }

    host.dataset.mode = centerMode;
    host.dataset.lang = lang();
    host.dataset.hasPlan = String(Boolean(plan));
    const wrap = body;
    wrap.replaceChildren();

    if (prevMode && prevMode !== centerMode) {
      const prevIsAffix = prevMode === 'targets';
      const nextIsAffix = centerMode === 'targets';
      if (prevIsAffix !== nextIsAffix) {
        wrap.classList.remove('is-slide-from-left', 'is-slide-from-right');
        void wrap.offsetWidth;
        wrap.classList.add(nextIsAffix ? 'is-slide-from-left' : 'is-slide-from-right');
      }
    }

    if (centerMode === 'targets') {
      renderAffixFlow(wrap);
      renderStepper();
      return;
    }
    const tabs = make('div', 'segmented craft-mode-tabs');
    for (const [id, label] of [['actions', t.modeActions], ['goal', t.modeGoal]]) {
      const locked = id === 'goal' && isRevealLocked();
      const btn = make('button', (centerMode === id ? 'active' : '') + (locked ? ' is-reveal-locked' : ''), label);
      btn.type = 'button';
      btn.id = `craft-mode-tabs-${id}`;
      btn.disabled = locked;
      if (locked) btn.title = t.revealLockedHint;
      btn.addEventListener('click', () => {
        if (id === 'goal' && isRevealLocked()) return;
        switchMode(id);
      });
      tabs.append(btn);
    }
    wrap.append(tabs);

    // Omens bar (collapsible to preserve viewport height)
    const omenBox = make('details', 'craft-omen-box');
    omenBox.id = 'craft-omen-box';
    omenBox.addEventListener('toggle', () => { omenDrawerOpen = omenBox.open; });
    renderOmenBoxContent(omenBox);
    wrap.append(omenBox);

    if (!plan) {
      return;
    }

    if (centerMode === 'actions') {
      const toolbar = make('div', 'craft-action-toolbar');
      const searchIn = make('input', 'craft-search-input');
      searchIn.type = 'search';
      searchIn.value = materialQuery;
      searchIn.placeholder = t.actionSearchPh;
      let timer;
      searchIn.addEventListener('input', () => {
        materialQuery = searchIn.value;
        clearTimeout(timer);
        timer = setTimeout(() => refreshActions(), 150);
      });

      const availLabel = make('label', 'craft-inline-check');
      const availChk = make('input');
      availChk.type = 'checkbox';
      availChk.checked = onlyAvailActions;
      availChk.addEventListener('change', () => {
        onlyAvailActions = availChk.checked;
        renderActionsPanel();
      });
      availLabel.append(availChk, make('span', '', t.onlyAvailableActions));
      toolbar.append(searchIn, availLabel);
      wrap.append(toolbar);

      const groupRow = make('div', 'craft-group-pills');
      groupRow.id = 'craft-group-pills';
      renderActionGroupPills(groupRow);
      wrap.append(groupRow);

      const listZone = make('div', 'craft-actions-list-zone');
      listZone.id = 'craft-actions-list-zone';
      renderActionsListZone(listZone);
      wrap.append(listZone);
    } else {
      // Goal reverse lookup mode
      const form = make('form', 'craft-goal-form');
      const qIn = make('input');
      qIn.type = 'search';
      qIn.placeholder = t.goalQueryPh;
      qIn.value = goalInput.query;
      qIn.addEventListener('input', () => { goalInput.query = qIn.value; });

      const matIn = make('input');
      matIn.type = 'search';
      matIn.placeholder = t.goalMaterialPh;
      matIn.value = goalInput.materialQuery;
      matIn.addEventListener('input', () => { goalInput.materialQuery = matIn.value; });

      const row2 = make('div', 'craft-goal-row');
      const sideSel = sideTabs(goalInput.affixType, null, side => { goalInput.affixType = side; });

      const minIn = make('input');
      minIn.type = 'number';
      minIn.step = 'any';
      minIn.placeholder = t.goalMinPh;
      minIn.value = goalInput.min;
      minIn.addEventListener('input', () => { goalInput.min = minIn.value; });

      const maxIn = make('input');
      maxIn.type = 'number';
      maxIn.step = 'any';
      maxIn.placeholder = t.goalMaxPh;
      maxIn.value = goalInput.max;
      maxIn.addEventListener('input', () => { goalInput.max = maxIn.value; });

      const compIn = make('input');
      compIn.type = 'number';
      compIn.min = '0';
      compIn.max = '3';
      compIn.step = '1';
      compIn.title = t.goalCompLabel;
      compIn.value = String(goalInput.component ?? 0);
      compIn.addEventListener('input', () => { goalInput.component = compIn.value; });

      const submitBtn = make('button', 'button primary', t.goalSearchBtn);
      submitBtn.type = 'submit';
      row2.append(minIn, maxIn, compIn, submitBtn);

      form.addEventListener('submit', e => {
        e.preventDefault();
        runGoalSearch();
      });
      form.append(qIn, matIn, sideSel, row2);
      wrap.append(form);
      wrap.append(make('p', 'craft-goal-hint', t.goalHint));

      const resWrap = make('div', 'craft-goal-results');
      if (goalData) {
        const usedComp = goalData.component ?? 0;
        if (!goalData.actions?.length) {
          resWrap.append(make('p', 'craft-empty-hint', t.goalEmpty));
        } else {
          for (const act of goalData.actions) {
            const box = make('div', 'craft-goal-group');
            const head = make('div', 'craft-goal-group-head');
            const gCat = materialCategory(act);
            const gLeft = make('div', 'craft-affix-badges');
            gLeft.append(makeMaterialIcon(act, 'sm'));
            const gTitle = make('strong', '', pick(act.names, act.id));
            attachEnHover(gTitle, act.names?.en || act.id, gTitle.textContent);
            gLeft.append(gTitle, make('span', 'craft-cat-badge is-' + gCat, t.catLabels[gCat] || gCat));
            head.append(gLeft);
            if (act.minLevel > 1) head.append(make('span', 'craft-constraint-pill is-tier', t.minLevelTag(act.minLevel)));
            if (act.maxLevel && act.maxLevel < 100) head.append(make('span', 'craft-constraint-pill is-cap', t.maxLevelTag(act.maxLevel)));
            if (act.requiredRarity?.length) {
              head.append(make('span', 'craft-stage-pill', t.requiredRarityTag(act.requiredRarity)));
            }
            head.append(make('span', 'craft-status-badge is-' + act.status, t.statusText[act.status] || act.status));
            box.append(head);
            if (act.chance) {
              const ch = act.chance;
              let cTxt = t.prob.goalPending;
              if (ch.model === 'directed' && ch.status === 'known') cTxt = t.prob.goalDirected;
              else if (ch.model === 'directed' && ch.partialRanges) cTxt = t.prob.goalDirectedPartial;
              else if (ch.model === 'weight_share' && Number.isFinite(ch.weightShare)) cTxt = t.prob.goalWeight(formatPct(ch.weightShare), ch.partialRanges);
              else if (ch.reason) cTxt = humanizeReason(ch.reason);
              box.append(make('div', 'craft-goal-chance', cTxt));
            }
            const allOpts = act.options || [];
            const isExpanded = expandedGoalActions.has(act.id);
            const shownOpts = isExpanded ? allOpts : allOpts.slice(0, 12);
            for (const opt of shownOpts) {
              const row = make('div', 'craft-goal-opt');
              const lines = pick(opt.templates, opt.templates?.en || opt.id);
              const metaParts = [t.tierLabel(opt.tier), opt.level > 1 ? `L${opt.level}` : null, t.poolLabels?.[opt.pool] || opt.pool];
              if (opt.targetRange) metaParts.push(t.targetRangeTag(opt.targetRange));
              if (opt.status !== 'available' && opt.reason) metaParts.push(humanizeReason(opt.reason));
              const info = make('div', 'craft-goal-opt-info');
              const optTextEl = make('div', 'craft-goal-opt-text', lines);
              attachEnHover(optTextEl, opt.templates?.en, lines);
              const title = make('div', 'craft-affix-badges');
              title.append(sideBadge(opt.affixType), optTextEl);
              info.append(title);
              info.append(make('small', '', metaParts.filter(Boolean).join(' · ')));
              row.append(info);
              const pickBtn = make('button', 'button craft-mini-btn', t.applyGoalPick);
              pickBtn.type = 'button';
              pickBtn.disabled = opt.status !== 'available';
              pickBtn.addEventListener('click', () => pickGoalOption(act, opt, usedComp));
              row.append(pickBtn);
              box.append(row);
            }
            if (allOpts.length > 12) {
              const toggleBtn = make('button', 'button craft-mini-btn craft-goal-more-btn', isExpanded ? t.goalShowLess() : t.goalShowMore(allOpts.length));
              toggleBtn.type = 'button';
              toggleBtn.addEventListener('click', () => {
                if (isExpanded) expandedGoalActions.delete(act.id);
                else expandedGoalActions.add(act.id);
                renderActionsPanel();
              });
              box.append(toggleBtn);
            }
            resWrap.append(box);
          }
        }
      }
      wrap.append(resWrap);
    }

    renderStepper();
  }

  function addScopeHint(requiredAdds, selected) {
    if (requiredAdds <= 1 || currentActionObj()?.kind !== 'add' || previewData?.status !== 'available') return '';
    const t = ui();
    if (selected.length === requiredAdds) return t.addReady;
    const cap = previewData.capacityAfter;
    const sides = [...plan.item.affixes.map(m => m.affixType), ...selected.map(a => selectedRowsMeta.get(a.id)?.affixType)];
    if (!cap || sides.some(side => !side)) return '';
    const free = side => cap[side] - sides.filter(s => s === side).length;
    const p = free('prefix'), s = free('suffix');
    if (p === 1 && s === 1 && requiredAdds - selected.length === 2) return t.addBoth;
    if (!p || !s) {
      const full = p ? 'suffix' : 'prefix';
      const next = p ? 'prefix' : 'suffix';
      return t.sideFull(t.affixSide[full]) + ' · ' + t.addOnly(t.affixSide[next]);
    }
    const counts = outcomesData?.sideCounts;
    return counts && !outcomeFilter.query && !outcomeFilter.statCategory ? t.addNext(counts.prefix, counts.suffix) : '';
  }

  function renderSelectedAddsEditor(requiredAdds) {
    const t = ui();
    const box = make('div', 'craft-selected-adds');
    const selected = selection.adds || [];
    box.append(make('div', 'craft-subhead', t.selectedAddsTitle(selected.length, requiredAdds)));
    const hint = addScopeHint(requiredAdds, selected);
    if (hint) box.append(make('div', 'craft-add-scope', hint));
    if (!selected.length) return box;

    for (const [idx, entry] of selected.entries()) {
      const rowMeta = selectedRowsMeta.get(entry.id)
        || outcomesData?.options?.find(o => o.id === entry.id);
      const chip = make('div', 'craft-selected-chip');
      const titleLine = make('div', 'craft-selected-chip-top');
      const titleGroup = make('div', 'craft-affix-badges');
      if (rowMeta?.affixType) {
        chip.dataset.side = rowMeta.affixType;
        titleGroup.append(sideBadge(rowMeta.affixType));
      }
      if (rowMeta?.tier != null) {
        const tb = make('span', 'affix-tier', t.tierLabel(rowMeta.tier));
        tb.dataset.tierTone = rowMeta.tier === 1 ? 'top' : rowMeta.tier <= 3 ? 'high' : 'mid';
        titleGroup.append(tb);
      }
      if (rowMeta?.level > 1) titleGroup.append(make('span', 'affix-level-pill', `L${rowMeta.level}`));
      const selTitle = make('strong', '', rowMeta ? pick(rowMeta.templates, entry.id) : entry.id);
      if (rowMeta) attachEnHover(selTitle, rowMeta.templates?.en, selTitle.textContent);
      titleGroup.append(selTitle);
      titleLine.append(titleGroup);
      const remBtn = make('button', 'button craft-mini-btn', t.removeChip);
      remBtn.type = 'button';
      remBtn.addEventListener('click', () => {
        selection.adds.splice(idx, 1);
        if (!selection.adds.length) delete selection.adds;
        if (requiredAdds > 1) refreshMultiAddOptions();
        refreshPreview();
        renderOutcomesPanel();
      });
      if (!(route && chosenTarget.operation === 'add' && idx === 0)) titleLine.append(remBtn);
      chip.append(titleLine);

      const ranges = rowMeta?.ranges || [];
      if (entry.goal?.targetRange) {
        const gComp = entry.goal.component ?? 0;
        const [gLo, gHi] = entry.goal.targetRange;
        const gVal = entry.values?.[gComp];
        const violated = !Number.isFinite(gVal) || gVal < gLo || gVal > gHi;
        const bindRow = make('div', 'craft-goal-bind-row' + (violated ? ' is-violated' : ''));
        bindRow.append(make('span', '', violated ? t.goalViolationMsg(gVal ?? '—', gComp, [gLo, gHi]) : t.goalBindTag(gComp, [gLo, gHi])));
        const unbindBtn = make('button', 'button craft-mini-btn', t.unbindGoalBtn);
        unbindBtn.type = 'button';
        unbindBtn.addEventListener('click', () => {
          delete entry.goal;
          renderOutcomesPanel();
          renderPreviewBox();
        });
        bindRow.append(unbindBtn);
        chip.append(bindRow);
      }
      if (ranges.length) {
        const valRow = make('div', 'craft-values-editor');
        const gComp = entry.goal?.component ?? 0;
        const values = Array.isArray(entry.values) && entry.values.length === ranges.length
          ? [...entry.values]
          : defaultValuesForRanges(ranges, rowMeta?.targetRange, gComp);
        entry.values = values;

        for (const [cIdx, [min, max]] of ranges.entries()) {
          const inpWrap = make('label', 'craft-val-field');
          inpWrap.append(make('span', '', min === max ? `=${min}` : `${min}–${max}`));
          const inp = make('input');
          inp.type = 'number';
          inp.min = String(min);
          inp.max = String(max);
          inp.step = String(stepSizeForRange([min, max]));
          inp.disabled = min === max;
          inp.value = String(values[cIdx]);
          inp.addEventListener('change', () => {
            entry.values[cIdx] = clampToRange(inp.value, [min, max]);
            inp.value = String(entry.values[cIdx]);
            renderOutcomesPanel();
            refreshPreview();
          });
          inpWrap.append(inp);
          valRow.append(inpWrap);
        }

        const quickWrap = make('div', 'craft-quick-fill');
        for (const [mode, lbl] of [['min', t.fillMin], ['mid', t.fillMid], ['max', t.fillMax]]) {
          const qb = make('button', 'button craft-mini-btn', lbl);
          qb.type = 'button';
          qb.addEventListener('click', () => {
            entry.values = ranges.map(([lo, hi], rIdx) => {
              const effRange = entry.goal?.targetRange && rIdx === (entry.goal.component ?? 0)
                ? [Math.max(lo, entry.goal.targetRange[0]), Math.min(hi, entry.goal.targetRange[1])]
                : [lo, hi];
              const [eLo, eHi] = effRange[0] <= effRange[1] ? effRange : [lo, hi];
              if (mode === 'min') return eLo;
              if (mode === 'max') return eHi;
              const d = Math.max(decimals(eLo), decimals(eHi));
              const mid = (eLo + eHi) / 2;
              return d > 0 ? Number(mid.toFixed(d)) : Math.round(mid);
            });
            renderOutcomesPanel();
            refreshPreview();
          });
          quickWrap.append(qb);
        }
        valRow.append(quickWrap);
        chip.append(valRow);
      }
      box.append(chip);
    }
    return box;
  }

  function renderDivineEditor(targetIds, unresolvedIds = []) {
    const t = ui();
    const box = make('div', 'craft-special-editor');
    box.append(make('div', 'craft-subhead', t.divineTitle));
    const allInst = [...(plan?.item?.implicits || []), ...(plan?.item?.affixes || [])];

    if (unresolvedIds.length) {
      const warn = make('p', 'notice craft-inline-warn', t.unresolvedNotice + ' ' + unresolvedIds.join(', '));
      box.append(warn);
    }

    const bulkRow = make('div', 'craft-quick-fill');
    for (const [mode, lbl] of [['min', t.fillAllMin], ['mid', t.fillAllMid], ['max', t.fillAllMax]]) {
      const qb = make('button', 'button craft-mini-btn', lbl);
      qb.type = 'button';
      qb.addEventListener('click', () => {
        const rolls = {};
        for (const id of targetIds) {
          const inst = allInst.find(m => m.instanceId === id);
          if (!inst?.ranges?.length) continue;
          rolls[id] = inst.ranges.map(([lo, hi]) => {
            if (mode === 'min') return lo;
            if (mode === 'max') return hi;
            const d = Math.max(decimals(lo), decimals(hi));
            const mid = (lo + hi) / 2;
            return d > 0 ? Number(mid.toFixed(d)) : Math.round(mid);
          });
        }
        selection.rolls = rolls;
        refreshPreview();
      });
      bulkRow.append(qb);
    }
    box.append(bulkRow);

    selection.rolls = selection.rolls || {};
    for (const id of targetIds) {
      const inst = allInst.find(m => m.instanceId === id);
      if (!inst) continue;
      const row = make('div', 'craft-divine-row');
      const lineTxt = pickLines(inst.linesByLang, inst.lines, inst.text).join(' / ') || id;
      row.append(make('div', 'craft-divine-label', lineTxt));
      const vals = Array.isArray(selection.rolls[id]) && selection.rolls[id].length === inst.ranges.length
        ? selection.rolls[id]
        : defaultValuesForRanges(inst.ranges);
      selection.rolls[id] = vals;
      const inputs = make('div', 'craft-values-editor');
      for (const [idx, [min, max]] of inst.ranges.entries()) {
        const f = make('label', 'craft-val-field');
        f.append(make('span', '', `${min}–${max}`));
        const inp = make('input');
        inp.type = 'number';
        inp.min = String(min);
        inp.max = String(max);
        inp.step = String(stepSizeForRange([min, max]));
        inp.disabled = min === max;
        inp.value = String(vals[idx]);
        inp.addEventListener('change', () => {
          selection.rolls[id][idx] = clampToRange(inp.value, [min, max]);
          inp.value = String(selection.rolls[id][idx]);
          refreshPreview();
        });
        f.append(inp);
        inputs.append(f);
      }
      row.append(inputs);
      box.append(row);
    }
    return box;
  }

  function renderOutcomesResultsZone(resZone) {
    const t = ui();
    const children = [];
    if (!outcomesData) {
      resZone.replaceChildren();
      return;
    }
    if (outcomesData.loading || (outcomesData.complete && outcomesData.requiredAdds > 1)) {
      resZone.replaceChildren();
      return;
    }
    children.push(sideTabs(outcomeFilter.affixType, outcomesData.sideCounts, side => {
      outcomeFilter.affixType = side;
      outcomeFilter.offset = 0;
      refreshOutcomes();
    }, outcomeFilter.availableOnly));
    if (!route && outcomesData.categories?.length) {
      const catBar = make('div', 'craft-cat-facets');
      const allBtn = make('button', 'craft-pill-btn' + (!outcomeFilter.statCategory ? ' active' : ''), t.catAll);
      allBtn.type = 'button';
      allBtn.addEventListener('click', () => {
        outcomeFilter.statCategory = '';
        outcomeFilter.offset = 0;
        refreshOutcomes();
      });
      catBar.append(allBtn);
      const empty = cat => (cat.availableCount ?? cat.count) === 0;
      const ordered = [...outcomesData.categories].sort((a, b) => Number(empty(a)) - Number(empty(b)));
      for (const cat of ordered) {
        const btn = make('button', 'craft-pill-btn' + (outcomeFilter.statCategory === cat.id ? ' active' : ''), `${pick(cat.labels, cat.id)} (${cat.availableCount ?? cat.count})`);
        btn.type = 'button';
        btn.dataset.category = cat.id;
        btn.classList.toggle('is-empty', empty(cat));
        btn.disabled = empty(cat) && (outcomeFilter.availableOnly || !cat.count);
        btn.addEventListener('click', () => {
          outcomeFilter.statCategory = cat.id;
          outcomeFilter.offset = 0;
          refreshOutcomes();
        });
        catBar.append(btn);
      }
      children.push(catBar);
    }

    if (!route && outcomesData.counts) {
      children.push(make('div', 'craft-counts-line', t.actionSummary(outcomesData.counts)));
    }
    if (selectedActionMeta?.kind === 'reveal') {
      children.push(make('p', 'craft-reveal-priority-hint', t.revealPriorityHint));
    }

    const list = make('div', 'craft-outcomes-list');
    const chosenIds = new Set((selection.adds || []).map(a => a.id));
    for (const row of outcomesData.options || []) {
      const rank = selectedActionMeta?.kind === 'reveal' ? (revealPriorityRanks.get(row.id) || 0) : 0;
      const itemBtn = make('button', `craft-outcome-row is-${row.status}`
        + (chosenIds.has(row.id) ? ' active' : '')
        + (rank ? ` is-priority-${rank}` : ''));
      itemBtn.dataset.side = row.affixType;
      itemBtn.type = 'button';
      itemBtn.disabled = row.status === 'blocked';
      const top = make('div', 'craft-outcome-top');
      const text = pick(row.templates, row.templates?.en || row.id);
      const titleEl = make('strong', '', text);
      attachEnHover(titleEl, row.templates?.en, text);
      const title = make('div', 'craft-affix-badges');
      title.append(sideBadge(row.affixType), titleEl);
      top.append(title);
      const rightTags = make('div', 'craft-affix-badges');
      if (row.chance) {
        if (row.chance.model === 'directed' && row.chance.status === 'known') {
          rightTags.append(make('span', 'craft-constraint-pill is-directed', t.probKnownTag));
        } else if (row.chance.model === 'weight_share' && Number.isFinite(row.chance.weightShare)) {
          rightTags.append(make('span', 'craft-constraint-pill is-weight', t.probWeightTag(formatPct(row.chance.weightShare))));
        }
      }
      if (selectedActionMeta?.kind === 'reveal' && row.status === 'available') {
        const rank = revealPriorityRanks.get(row.id) || 0;
        const priority = make('span', 'craft-reveal-priority-chip' + (rank ? ` is-priority-${rank}` : ''),
          rank ? t.revealPriorityLabels[rank] : t.revealPrioritySet);
        priority.setAttribute('role', 'button');
        priority.setAttribute('tabindex', '0');
        priority.setAttribute('aria-label', rank ? t.revealPriorityLabels[rank] : t.revealPrioritySet);
        priority.dataset.priorityRank = String(rank);
        priority.addEventListener('click', event => { event.preventDefault(); event.stopPropagation(); cycleRevealPriority(row); });
        priority.addEventListener('keydown', event => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault(); event.stopPropagation(); cycleRevealPriority(row);
          }
        });
        rightTags.append(priority);
      }
      rightTags.append(make('span', 'craft-status-badge is-' + row.status, t.outcomeStatus[row.status] || row.status));
      top.append(rightTags);
      itemBtn.append(top);
      const metaRow = make('div', 'craft-outcome-meta');
      const metaParts = [];
      if (row.tier != null) {
        const tb = make('span', 'affix-tier', t.tierLabel(row.tier));
        tb.dataset.tierTone = row.tier === 1 ? 'top' : row.tier <= 3 ? 'high' : 'mid';
        metaRow.append(tb);
      } else if (row.pool && !['normal', 'unrevealed'].includes(row.pool)) {
        metaRow.append(make('span', 'affix-tag is-pool-' + row.pool, t.poolLabels?.[row.pool] || row.pool));
      }
      if (row.level > 1) metaRow.append(make('span', 'affix-level-pill', `L${row.level}`));
      if (!route && row.pool && row.pool !== 'normal') metaParts.push(t.poolLabels?.[row.pool] || row.pool);
      if (!route && row.families?.length) metaParts.push(row.families.join(', '));
      if (row.pending) metaParts.push(row.pending);
      else if (row.reason) metaParts.push(humanizeReason(row.reason));
      if (metaParts.length) metaRow.append(make('span', '', metaParts.join(' · ')));
      itemBtn.append(metaRow);
      itemBtn.addEventListener('click', () => pickOutcomeRow(row));
      list.append(itemBtn);
    }
    if (!outcomesData.options?.length) {
      list.append(make('p', 'craft-empty-hint', outcomesData.reason || '—'));
    }
    children.push(list);

    const total = outcomesData.total ?? 0;
    const offset = outcomesData.offset ?? 0;
    const limit = outcomesData.limit ?? 40;
    const shown = outcomesData.options?.length ?? 0;
    const pager = make('div', 'craft-pagination');
    const prev = make('button', 'button craft-mini-btn', t.prevPage);
    prev.type = 'button';
    prev.disabled = offset <= 0;
    prev.addEventListener('click', () => {
      outcomeFilter.offset = Math.max(0, offset - limit);
      refreshOutcomes();
    });
    const next = make('button', 'button craft-mini-btn', t.nextPage);
    next.type = 'button';
    next.disabled = offset + limit >= total;
    next.addEventListener('click', () => {
      outcomeFilter.offset = offset + limit;
      refreshOutcomes();
    });
    pager.append(prev, make('span', '', t.pageRange(offset, shown, total)), next);
    children.push(pager);
    const prioritySig = [...revealPriorityRanks.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([id, rank]) => `${id}:${rank}`).join(',');
    const outRenderSig = `${selectedActionId || ''}|${lang()}|${outcomeFilter.affixType}|${outcomeFilter.statCategory}|${outcomeFilter.query}|${outcomeFilter.availableOnly}|${outcomeFilter.offset}|${(selection.adds || []).map(a => a.id).join(',')}|${prioritySig}|${(outcomesData?.options || []).map(o => `${o.id}:${o.status}`).join(',')}`;
    if (resZone.dataset.renderSig === outRenderSig && resZone.childElementCount > 0) {
      return;
    }
    const outKey = `${selectedActionId || ''}:${outcomeFilter.affixType}:${outcomeFilter.statCategory}:${outcomeFilter.query}:${outcomeFilter.offset}:${(outcomesData?.options || []).slice(0, 3).map(o => o.id).join(',')}`;
    const outChanged = resZone.dataset.outKey !== outKey;
    resZone.dataset.motionRegion = '1';
    resZone.dataset.outKey = outKey;
    resZone.dataset.renderSig = outRenderSig;
    if (outChanged) {
      applyListStagger(list.children);
      pulseRefresh(resZone, 420);
    }
    resZone.replaceChildren(...children);
  }

  function renderStepMetaRow(metaEl, act, stateSource) {
    const t = ui();
    const children = [];
    if (act?.minLevel > 1) children.push(make('span', 'craft-constraint-pill is-tier', t.minLevelTag(act.minLevel)));
    if (act?.maxLevel && act.maxLevel < 100) children.push(make('span', 'craft-constraint-pill is-cap', t.maxLevelTag(act.maxLevel)));
    if (stateSource?.revealRerolls > 0) children.push(make('span', 'craft-constraint-pill is-reveal', `✦ ${t.revealReroll}`));
    if (!route && stateSource) {
      if (stateSource.rarityAfter) {
        children.push(make('span', 'craft-cap-pill', `→ ${t.rarity[stateSource.rarityAfter] || stateSource.rarityAfter}`));
      }
      if (stateSource.capacityAfter) {
        children.push(make('span', 'craft-cap-pill', t.capacityAfter(stateSource.capacityAfter.prefix, stateSource.capacityAfter.suffix)));
      }
    }
    metaEl.hidden = children.length === 0;
    metaEl.replaceChildren(...children);
  }

  function renderRevealPriorityBoard(boardEl) {
    if (!boardEl) return;
    const t = ui();
    const isReveal = selectedActionMeta?.kind === 'reveal';
    boardEl.hidden = !isReveal;
    if (!isReveal) {
      boardEl.replaceChildren();
      return;
    }
    const head = make('div', 'craft-reveal-priority-board-head');
    head.append(make('span', 'craft-reveal-priority-board-title', t.revealPriorityBoardTitle));
    const clearBtn = make('button', 'button craft-mini-btn craft-reveal-priority-clear', t.revealPriorityClear);
    clearBtn.type = 'button';
    clearBtn.id = 'craft-reveal-priority-clear';
    clearBtn.hidden = revealPriorityRanks.size === 0;
    clearBtn.addEventListener('click', () => {
      revealPriorityRanks.clear();
      renderOutcomesPanel();
      renderPreviewBox();
    });
    head.append(clearBtn);

    const body = make('div', 'craft-reveal-priority-rows');
    if (!revealPriorityRanks.size) {
      body.append(make('p', 'craft-reveal-priority-empty', t.revealPriorityEmpty));
      boardEl.replaceChildren(head, body);
      return;
    }
    for (const rank of [1, 2, 3]) {
      const entries = [...revealPriorityRanks.entries()].filter(([, r]) => r === rank);
      if (!entries.length) continue;
      const row = make('div', `craft-reveal-priority-row is-priority-${rank}`);
      row.append(make('span', `craft-reveal-priority-pill is-priority-${rank}`, t.revealPriorityLabels[rank]));
      const chipWrap = make('div', 'craft-priority-chips');
      for (const [id] of entries) {
        const meta = selectedRowsMeta.get(id) || outcomesData?.options?.find(o => o.id === id);
        const chip = make('span', `craft-priority-pinned-chip is-priority-${rank}`);
        chip.dataset.outcomeId = id;
        chip.dataset.priorityRank = String(rank);
        const label = make('button', 'craft-priority-chip-label', '');
        label.type = 'button';
        const txt = meta ? pick(meta.templates, id) : id;
        if (meta?.tier != null) {
          const tb = make('span', 'affix-tier', t.tierLabel(meta.tier));
          tb.dataset.tierTone = meta.tier === 1 ? 'top' : meta.tier <= 3 ? 'high' : 'mid';
          label.append(tb);
        }
        const nameSpan = make('span', '', txt);
        if (meta) attachEnHover(nameSpan, meta.templates?.en, txt);
        label.append(nameSpan);
        label.title = t.revealPriorityHint;
        label.addEventListener('click', () => {
          if (meta) cycleRevealPriority(meta);
          else {
            const next = (rank % 3) + 1;
            if (rank === 3) revealPriorityRanks.delete(id);
            else revealPriorityRanks.set(id, next);
            renderOutcomesPanel();
            renderPreviewBox();
          }
        });
        const rm = make('button', 'craft-priority-chip-remove', '×');
        rm.type = 'button';
        rm.setAttribute('aria-label', t.removeChip);
        rm.addEventListener('click', () => {
          revealPriorityRanks.delete(id);
          renderOutcomesPanel();
          renderPreviewBox();
        });
        chip.append(label, rm);
        chipWrap.append(chip);
      }
      row.append(chipWrap);
      body.append(row);
    }
    boardEl.replaceChildren(head, body);
  }

  function renderOutcomesPanel() {
    const host = root.querySelector('#craft-outcomes-panel');
    if (!host) return;
    const t = ui();
    const act = currentActionObj();
    if (!plan || !act) {
      host.dataset.actionId = '';
      host.dataset.lang = lang();
      const box = make('div');
      box.id = 'craft-preview-box';
      const simple = centerMode === 'targets';
      host.replaceChildren(
        make('div', 'craft-panel-kicker', t.panelMeta.outcomes),
        make('h3', 'craft-panel-heading', simple ? t.previewTitle : t.outcomesHeading),
        make('p', 'craft-empty-hint', simple ? (chosenTarget ? t.chooseMaterial : t.chooseAffix) : t.noActionSelected),
        box
      );
      renderStepper();
      return;
    }

    const existingResultsZone = host.querySelector('#craft-outcomes-results-zone');
    const existingAddsZone = host.querySelector('#craft-selected-adds-zone');
    const hasFilterBar = Boolean(host.querySelector('#craft-outcomes-filter-bar'));
    const needsOutcomesZone = Boolean(outcomesData);
    // Only refresh the result list while typing, so the text caret does not move.
    if (existingResultsZone && host.dataset.actionId === act.id
      && globalThis.document?.activeElement && globalThis.document.activeElement === host.querySelector('#craft-outcome-search')
      && (selection.adds?.length ?? 0) < (outcomesData?.requiredAdds ?? 1)) {
      renderOutcomesResultsZone(existingResultsZone);
      return;
    }
    if (!route && existingResultsZone && host.dataset.actionId === act.id && host.dataset.lang === lang() && hasFilterBar === needsOutcomesZone && act.kind !== 'divine' && act.kind !== 'fracture' && act.kind !== 'corrupt' && act.kind !== 'double' && !(['replace', 'remove', 'desecrate'].includes(act.kind) && availableRemovalMeta().candidates.length)) {
      const existingMeta = host.querySelector('#craft-step-meta');
      if (existingMeta) renderStepMetaRow(existingMeta, act, previewData || outcomesData);
      if (existingAddsZone) {
        const reqAdds = outcomesData?.requiredAdds ?? act.count ?? 1;
        existingAddsZone.replaceChildren(reqAdds > 0 ? renderSelectedAddsEditor(reqAdds) : '');
      }
      const existingBoard = host.querySelector('#craft-reveal-priority-board');
      if (existingBoard) renderRevealPriorityBoard(existingBoard);
      renderOutcomesResultsZone(existingResultsZone);
      renderPreviewBox();
      return;
    }

    const prevActionId = host.dataset.actionId || '';
    host.dataset.actionId = act.id;
    host.dataset.lang = lang();
    const frag = make('div', 'craft-right-inner');
    if (prevActionId !== act.id) {
      frag.dataset.panelEnter = '1';
      frag.dataset.motionRegion = '1';
      pulseRefresh(frag, 420);
    }
    frag.append(make('div', 'craft-panel-kicker', t.panelMeta.outcomes));
    const actCat = materialCategory(act);
    const outTitleRow = make('div', 'craft-outcomes-title-row');
    outTitleRow.append(makeMaterialIcon(act, 'md'));
    const headTitle = make('h3', 'craft-panel-heading', route ? pick(act.names, act.id) : `${pick(act.names, act.id)} · ${t.outcomesHeading}`);
    attachEnHover(headTitle, act.names?.en || act.id, headTitle.textContent);
    outTitleRow.append(headTitle, make('span', 'craft-cat-badge is-' + actCat, t.catLabels[actCat] || actCat));
    frag.append(outTitleRow);

    const stateSource = previewData || outcomesData;
    if (route && act.effects.remove === 'all' && plan.item.affixes.length) {
      frag.append(make('p', 'craft-preview-warn', t.loseAll));
    }
    const meta = make('div', 'craft-step-meta');
    meta.id = 'craft-step-meta';
    renderStepMetaRow(meta, act, stateSource);
    frag.append(meta);

    // Only prompt for unresolved choices. Never ask for the selected removal twice.
    const removing = route && chosenTarget?.operation === 'remove';
    const { count: reqRem, candidates } = availableRemovalMeta();
    const double = reqRem >= 2;
    const removeIds = removing ? (double ? candidates.filter(id => id !== chosenTarget.row.instanceId) : []) : candidates;
    if (['replace', 'remove', 'desecrate'].includes(act.kind) && removeIds.length && !stateSource?.forcedRemoveId) {
      const remBox = make('div', 'craft-remove-box');
      const remTitle = removing && double
        ? t.secondRemoval
        : double
          ? t.pickTwoLoss(selection.removeIds?.length || 0)
          : t.pickLoss;
      remBox.append(make('div', 'craft-subhead', remTitle));
      const btns = make('div', 'craft-remove-chips');
      for (const id of removeIds) {
        const inst = plan.item.affixes.find(m => m.instanceId === id);
        const selected = selection.removeId === id || selection.removeIds?.includes(id);
        const btn = smallButton(inst ? affixText(inst) : id, selected ? 'is-danger' : '', () => chooseLoss(id));
        btns.append(btn);
      }
      remBox.append(btns);
      frag.append(remBox);
    }

    // Special action UIs
    if (act.kind === 'divine' && previewData?.targetIds?.length) {
      frag.append(renderDivineEditor(previewData.targetIds, previewData.unresolvedIds || []));
    } else if (act.kind === 'fracture' && previewData?.targetIds?.length) {
      const fBox = make('div', 'craft-special-editor');
      fBox.append(make('div', 'craft-subhead', t.fractureTargetBtn));
      for (const id of previewData.targetIds) {
        const inst = plan.item.affixes.find(m => m.instanceId === id);
        const lbl = inst ? pickLines(inst.linesByLang, inst.lines, inst.text).join(' / ') : id;
        const b = make('button', 'button craft-mini-btn' + (selection.targetId === id ? ' primary' : ''), lbl);
        b.type = 'button';
        b.addEventListener('click', () => {
          selection.targetId = selection.targetId === id ? undefined : id;
          if (!selection.targetId) delete selection.targetId;
          refreshPreview();
          renderItemPanel();
        });
        fBox.append(b);
      }
      frag.append(fBox);
    } else if ((act.kind === 'corrupt' || act.kind === 'double') && previewData?.branches?.length) {
      const bBox = make('div', 'craft-special-editor');
      bBox.append(make('div', 'craft-subhead', t.corruptBranchTitle));
      for (const br of previewData.branches) {
        const btn = make('button', 'button' + (selection.branch === br ? ' primary' : ''), t.branchLabels[br] || br);
        btn.type = 'button';
        btn.addEventListener('click', () => {
          selection.branch = br;
          refreshPreview();
        });
        bBox.append(btn);
      }
      frag.append(bBox);
    }

    // Outcomes browser when action adds/rebuilds/desecrates/reveals
    if (outcomesData) {
      const addsZone = make('div');
      addsZone.id = 'craft-selected-adds-zone';
      const reqAdds = outcomesData.requiredAdds ?? act.count ?? 1;
      if (reqAdds > 0) addsZone.append(renderSelectedAddsEditor(reqAdds));
      frag.append(addsZone);

      const priorityBoard = make('div', 'craft-reveal-priority-board');
      priorityBoard.id = 'craft-reveal-priority-board';
      renderRevealPriorityBoard(priorityBoard);
      frag.append(priorityBoard);

      if (!route || (selection.adds?.length ?? 0) < reqAdds) {
        const fBar = make('div', 'craft-outcome-filters');
        fBar.id = 'craft-outcomes-filter-bar';
        const qIn = make('input');
        qIn.id = 'craft-outcome-search';
        qIn.type = 'search';
        qIn.placeholder = t.outcomeSearchPh;
        qIn.value = outcomeFilter.query;
        let fTimer;
        qIn.addEventListener('input', () => {
          outcomeFilter.query = qIn.value;
          outcomeFilter.offset = 0;
          clearTimeout(fTimer);
          fTimer = setTimeout(() => refreshOutcomes(), 150);
        });

        const availLbl = make('label', 'craft-inline-check');
        const availChk = make('input');
        availChk.type = 'checkbox';
        availChk.checked = outcomeFilter.availableOnly;
        availChk.addEventListener('change', () => {
          outcomeFilter.availableOnly = availChk.checked;
          outcomeFilter.offset = 0;
          refreshOutcomes();
        });
        availLbl.append(availChk, make('span', '', t.onlyAvailableOutcomes));
        if (route) fBar.append(qIn);
        else fBar.append(qIn, availLbl);
        frag.append(fBar);

        const resZone = make('div');
        resZone.id = 'craft-outcomes-results-zone';
        resZone.dataset.motionRegion = '1';
        renderOutcomesResultsZone(resZone);
        frag.append(resZone);
      }
    }

    const previewBox = make('div', 'craft-preview-box');
    previewBox.id = 'craft-preview-box';
    frag.append(previewBox);

    host.replaceChildren(frag);
    renderPreviewBox();
  }

  function appendPathChance(host, path) {
    if (!path) return;
    const t = ui();
    const box = make('div', 'craft-path-chance');
    const weighted = path.factors.some(f => f.model === 'weight_share');
    const label = weighted ? t.pathEstimate : t.pathOdds;
    const formula = path.factors.map(f => f.denominator ? f.numerator + '/' + f.denominator : '?').join(' × ');
    box.append(make('strong', '', label + ' · ' + (path.probability == null ? t.pathUnknown : formatPct(path.probability))));
    if (formula && formula !== '?') box.append(make('span', 'craft-path-formula', formula));
    if (weighted) {
      const counts = path.factors.filter(f => f.model === 'weight_share').map(f => f.candidateCount ?? '?');
      box.append(make('small', '', t.weightRatio + ' · ' + t.candidates + ' ' + counts.join(' → ')),
        make('small', '', t.pathNote));
    } else if (path.factors.some(f => f.model === 'directed' && f.probability === 1)) {
      box.append(make('small', '', t.pathNoRoll));
    }
    host.append(box);
  }

  function renderPreviewBox() {
    const box = root.querySelector('#craft-preview-box');
    if (!box) return;
    const t = ui();
    if (!plan || !selectedActionId || !previewData) {
      box.replaceChildren();
      renderStepper();
      return;
    }
    const inner = make('div', 'craft-preview-inner');
    inner.append(make('h4', '', t.previewTitle));
    appendPathChance(inner, previewData.pathChance);
    const events = previewData.probability?.events || [];
    const removal = events.find(event =>
      event.model?.startsWith('uniform_') && previewData.impact?.removal && !previewData.forcedRemoveId);
    if (removal) {
      let remText = '';
      if (removal.model === 'uniform_choice' && removal.status === 'known') {
        remText = t.prob.singleRemoval(removal.numerator, removal.denominator, formatPct(removal.probability), removal.evidence);
      } else if (removal.model === 'uniform_subset_without_replacement') {
        const n = removal.candidateIds?.length || 0;
        const single = removal.outcomes?.[0];
        if (removal.status === 'known' && single) {
          remText = t.prob.doubleRemovalKnown(
            removal.numerator, removal.denominator, formatPct(removal.probability),
            single.numerator, single.denominator, formatPct(single.probability)
          );
        } else if (n >= 2 && removal.combinationCount > 0) {
          remText = t.prob.doubleRemovalPending(removal.combinationCount, n, formatPct(2 / n));
        }
      }
      if (remText) inner.append(make('div', 'craft-removal-odds', remText));
    }

    const probList = make('div', 'craft-prob-list');
    for (const event of events) {
      if (event === removal) continue;
      if (event.model === 'directed') {
        if (event.status === 'known') {
          probList.append(make('div', 'craft-prob-row is-known', '✓ ' + t.prob.directedKnown));
        } else {
          probList.append(make('div', 'craft-prob-row is-pending', `⧗ ${event.event}：${t.prob.pendingLabel}${event.reason ? ` · ${event.reason}` : ''}`));
        }
      } else if (event.model === 'weight_share') {
        if (Number.isFinite(event.weightShare)) {
          const candCount = event.branches?.[0]?.candidateCount ?? previewData.impact?.addition?.candidateIds?.length ?? 0;
          probList.append(make('div', 'craft-prob-row is-weight', '≈ ' + t.prob.weightShare(formatPct(event.weightShare), candCount)));
        } else {
          probList.append(make('div', 'craft-prob-row is-pending', `⧗ ${event.event}：${event.reason || t.prob.pendingLabel}`));
        }
      } else if (event.model === 'uniform_choice' && previewData.impact?.kind === 'fracture') {
        const n = event.candidateIds?.length || 0;
        if (n > 0) probList.append(make('div', 'craft-prob-row is-known', '◆ ' + t.prob.fractureOdds(n, formatPct(1 / n))));
      } else if (event.model === 'unveil' && (event.revealRerolls > 0 || previewData.revealRerolls > 0)) {
        probList.append(make('div', 'craft-prob-row is-pending', `⧗ ${t.revealReroll} · ${event.reason || t.prob.goalPending}`));
      } else if (event.model === 'unrevealed' && event.status === 'known') {
        probList.append(make('div', 'craft-prob-row is-known', `✓ ${event.event}${event.evidence ? ` · ${event.evidence}` : ''}`));
      } else if (event.status === 'pending') {
        probList.append(make('div', 'craft-prob-row is-pending', `⧗ ${event.event}${event.reason ? ` · ${event.reason}` : ''}`));
      }
    }
    if (previewData.revealRerolls > 0 && !events.some(e => e.model === 'unveil' && e.revealRerolls > 0)) {
      probList.append(make('div', 'craft-prob-row is-pending', `⧗ ${t.revealReroll} · ${t.prob.goalPending}`));
    }
    if (probList.childNodes.length) inner.append(probList);

    const warnings = previewData.warnings || [];
    if (route && warnings.length) inner.append(make('div', 'craft-preview-warn', t.randomHint));
    // In the focused flow the model and risk highlight already explain random loss.
    // Keep any evidence, incompatibility and irreversible-change warnings intact.
    for (const w of warnings) {
      if (route && ['游戏内随机，实际结果可能不同', '游戏内随机移除，保留要求不会保护其他词缀'].includes(w)) continue;
      inner.append(make('div', 'craft-preview-warn', '⚠ ' + w));
    }
    const goalViolations = findGoalViolations();
    const targetMismatch = !isTargetAddBound();
    for (const v of goalViolations) {
      inner.append(make('div', 'craft-preview-reason is-blocked', '⚠ ' + v.message));
    }
    if (targetMismatch) {
      inner.append(make('div', 'craft-preview-reason is-blocked', '⚠ ' + t.targetAddMismatch));
    }
    if (!previewData.complete) {
      inner.append(make('p', 'craft-preview-reason is-' + (previewData.status || 'available'), previewData.reason || '—'));
    } else if (!goalViolations.length && !targetMismatch) {
      inner.append(make('p', 'craft-preview-ready', '✓ ' + t.previewReady));
      const nextStep = previewData.next?.step;
      if (nextStep) {
        if (nextStep.materials?.length) {
          const costRow = make('div', 'craft-step-cost-row');
          costRow.append(make('span', 'craft-counts-line', t.stepCostHeading + '：'));
          for (const mat of nextStep.materials) {
            const pill = make('span', 'craft-material-pill');
            pill.append(makeMaterialIcon(mat, 'xs'), make('span', '', `${pick(mat.names, mat.id)} ×${mat.quantity}`));
            attachEnHover(pill, mat.names?.en || mat.id, pill.textContent);
            costRow.append(pill);
          }
          inner.append(costRow);
        }
        for (const r of nextStep.removed || []) {
          inner.append(make('div', 'craft-diff-line is-removed', '− ' + pickLines(r.linesByLang, r.lines, r.text).join(' / ')));
        }
        for (const a of nextStep.added || []) {
          inner.append(make('div', 'craft-diff-line is-added', '+ ' + pickLines(a.linesByLang, a.lines, a.text).join(' / ')));
        }
        for (const ch of nextStep.changed || []) {
          const bTxt = pickLines(ch.before?.linesByLang, ch.before?.lines, ch.before?.text).join(' / ');
          const aTxt = pickLines(ch.after?.linesByLang, ch.after?.lines, ch.after?.text).join(' / ');
          inner.append(make('div', 'craft-diff-line is-changed', `~ ${bTxt} → ${aTxt}`));
        }
      }
    }

    if (selectedActionMeta?.kind === 'reveal') {
      const manual = make('section', 'craft-manual-reveal');
      manual.dataset.motionRegion = '1';
      if (manualRevealBusy) manual.dataset.loading = 'true';

      const mHeader = make('div', 'craft-manual-reveal-header');
      const mTitle = make('div', 'craft-manual-reveal-title-wrap');
      mTitle.append(make('strong', 'craft-manual-reveal-title', t.revealManualTitle));
      if (manualRevealOffer) {
        mTitle.append(make('span', 'craft-status-badge ' + (manualRevealOffer.rerolled ? 'is-pending' : 'is-available'),
          manualRevealOffer.rerolled ? t.revealManualEchoUsed : t.revealOfferFirst));
      }
      mHeader.append(mTitle);
      if (manualRevealOffer) {
        const discardBtn = make('button', 'button craft-mini-btn craft-manual-reveal-dismiss', t.revealManualDiscard);
        discardBtn.type = 'button';
        discardBtn.id = 'craft-manual-reveal-dismiss';
        discardBtn.disabled = manualRevealBusy;
        discardBtn.addEventListener('click', dismissManualRevealOffer);
        mHeader.append(discardBtn);
      }
      manual.append(mHeader);
      manual.append(make('small', 'craft-muted-note', t.revealManualHint));

      if (manualRevealError) {
        manual.append(make('p', 'craft-preview-reason is-blocked craft-manual-reveal-error', '⚠ ' + manualRevealError));
      }

      if (!manualRevealOffer) {
        const drawBtn = make('button', 'button craft-manual-reveal-draw', manualRevealBusy ? t.loading : t.revealManualDraw);
        drawBtn.type = 'button';
        drawBtn.disabled = manualRevealBusy;
        drawBtn.addEventListener('click', drawManualRevealOptions);
        manual.append(drawBtn);
      } else {
        const title = make('div', 'craft-manual-reveal-head');
        title.append(make('span', '', manualRevealOffer.rerolled ? t.revealOfferEcho : t.revealOfferFirst));
        if (manualRevealOffer.echoAvailable) {
          const rerollBtn = make('button', 'button craft-mini-btn craft-manual-reveal-reroll', manualRevealBusy ? t.loading : t.revealManualReroll);
          rerollBtn.type = 'button';
          rerollBtn.disabled = manualRevealBusy;
          rerollBtn.addEventListener('click', rerollManualRevealOptions);
          title.append(rerollBtn);
        }
        manual.append(title);
        const cards = make('div', 'craft-manual-reveal-options');
        for (const [index, option] of (manualRevealOffer.options || []).entries()) {
          const chooseBtn = make('button', 'button craft-manual-reveal-option' + (option.isGuaranteedPool ? ' is-guaranteed' : ''));
          chooseBtn.type = 'button';
          chooseBtn.disabled = manualRevealBusy;
          chooseBtn.dataset.outcomeId = option.id;
          chooseBtn.dataset.stagger = String(index);

          const optTop = make('div', 'craft-manual-reveal-opt-top');
          const optBadges = make('div', 'craft-affix-badges');
          optBadges.append(sideBadge(option.affixType));
          if (option.tier != null) {
            const tb = make('span', 'affix-tier', t.tierLabel(option.tier));
            tb.dataset.tierTone = option.tier === 1 ? 'top' : option.tier <= 3 ? 'high' : 'mid';
            optBadges.append(tb);
          }
          if (option.level > 1) optBadges.append(make('span', 'affix-level-pill', `L${option.level}`));
          if (option.isGuaranteedPool) {
            const poolLbl = t.revealPools?.[option.guaranteedPool]
              ? `${t.revealPools[option.guaranteedPool]} · ${t.revealGuaranteed}`
              : t.revealGuaranteed;
            optBadges.append(make('span', 'craft-status-badge is-available craft-guaranteed-badge', poolLbl));
          }
          optTop.append(optBadges, make('span', 'craft-manual-reveal-opt-cta', `${t.revealManualChooseCta} →`));
          chooseBtn.append(optTop);

          const optText = pick(option.templates, option.id);
          const titleEl = make('strong', '', optText);
          attachEnHover(titleEl, option.templates?.en, optText);
          chooseBtn.append(titleEl);

          const rollPct = resolveAffixRollPct(option);
          if (option.values?.length || option.ranges?.length || rollPct != null) {
            const rollRow = make('div', 'craft-manual-reveal-opt-roll');
            const valParts = [];
            if (option.values?.length) valParts.push(option.values.join(' / '));
            if (option.ranges?.length) {
              const rTxt = option.ranges.map(([a, b]) => (a === b ? `${a}` : `${a}–${b}`)).join(' / ');
              valParts.push(`(${rTxt})`);
            }
            if (valParts.length) rollRow.append(make('span', 'craft-manual-reveal-val-text', valParts.join(' ')));
            if (rollPct != null) {
              const pct = Math.max(0, Math.min(100, Math.round(rollPct)));
              const rollWrap = make('div', 'craft-roll-bar');
              rollWrap.title = t.rollPctTip(pct);
              const track = make('div', 'craft-roll-track');
              const fill = make('div', 'craft-roll-fill' + (pct === 100 ? ' is-max' : pct >= 70 ? ' is-high' : ''));
              fill.style.width = `${pct}%`;
              track.append(fill);
              rollWrap.append(track, make('span', 'craft-roll-pct', `${pct}%`));
              rollRow.append(rollWrap);
            }
            chooseBtn.append(rollRow);
          }

          chooseBtn.addEventListener('click', () => chooseManualRevealOption(option));
          cards.append(chooseBtn);
        }
        manual.append(cards);

        if (manualRevealOffer.rerolled && manualRevealOffer.previousOptions?.length) {
          const prevBox = make('details', 'craft-manual-reveal-prev');
          prevBox.append(make('summary', '', t.revealManualPrevGroup));
          const prevList = make('div', 'craft-manual-reveal-prev-list');
          for (const prevOpt of manualRevealOffer.previousOptions) {
            const pRow = make('div', 'craft-manual-reveal-prev-row');
            pRow.append(sideBadge(prevOpt.affixType));
            if (prevOpt.tier != null) {
              const tb = make('span', 'affix-tier', t.tierLabel(prevOpt.tier));
              tb.dataset.tierTone = prevOpt.tier === 1 ? 'top' : prevOpt.tier <= 3 ? 'high' : 'mid';
              pRow.append(tb);
            }
            const pTxt = pick(prevOpt.templates, prevOpt.id);
            const pName = make('span', '', pTxt);
            attachEnHover(pName, prevOpt.templates?.en, pTxt);
            pRow.append(pName);
            if (prevOpt.values?.length) pRow.append(make('small', 'craft-muted-note', prevOpt.values.join(' / ')));
            prevList.append(pRow);
          }
          prevBox.append(prevList);
          manual.append(prevBox);
        }
      }
      inner.append(manual);
    }

    const applyBtn = make('button', 'button primary craft-apply-btn', applying ? t.applyingBtn : t.applyBtn);
    applyBtn.type = 'button';
    applyBtn.disabled = !previewData.complete || !previewData.previewId || applying || goalViolations.length > 0 || targetMismatch;
    applyBtn.addEventListener('click', applyStep);
    inner.append(applyBtn);
    const simTarget = simulationTargetFromCurrent();
    const canSim = canRandomSimulateCurrentAction();
    const simButton = make('button', 'button craft-simulation-start-btn', simTarget ? t.simStartBtn : t.simStartFreeBtn);
    simButton.type = 'button';
    simButton.disabled = !selectedActionId || !canSim || simulationBusy || simulationCommitting;
    simButton.addEventListener('click', () => startSimulationFromCurrent({ freeRoll: !simTarget }));
    inner.append(simButton);
    if (simulationStartError) {
      inner.append(make('p', 'craft-preview-reason is-blocked craft-sim-inline-error', simulationStartError));
    }

    box.replaceChildren(inner);
    renderStepper();
  }

  function buildSkeleton() {
    const t = ui();
    const head = make('div', 'craft-page-header');
    const titleCol = make('div', 'craft-title-col');
    const h = make('h1', '', t.heading);
    h.id = 'craft-heading';
    const sub = make('p', 'craft-sub', t.sub);
    sub.id = 'craft-sub';
    titleCol.append(h, sub);

    const workbenchToolbar = make('div', 'panel craft-workbench-toolbar');
    workbenchToolbar.id = 'craft-workbench-toolbar';
    workbenchToolbar.hidden = true;
    const toolbarLeft = make('div', 'craft-workbench-toolbar-left');
    const toolbarRight = make('div', 'craft-workbench-toolbar-right');
    const rulesMeta = make('span', 'setup-badge', '');
    rulesMeta.hidden = true;
    rulesMeta.id = 'craft-rules-meta';
    const stepBadge = make('span', 'setup-badge', '');
    stepBadge.hidden = true;
    stepBadge.id = 'craft-step-badge';
    const undoBtn = make('button', 'button craft-mini-btn craft-undo-btn', t.undoBtn);
    undoBtn.id = 'craft-undo-btn';
    undoBtn.type = 'button';
    undoBtn.disabled = true;
    undoBtn.addEventListener('click', () => undoOrRedo('undo'));
    const redoBtn = make('button', 'button craft-mini-btn craft-redo-btn', t.redoBtn);
    redoBtn.id = 'craft-redo-btn';
    redoBtn.type = 'button';
    redoBtn.disabled = true;
    redoBtn.addEventListener('click', () => undoOrRedo('redo'));
    const copyIdBtn = make('button', 'button craft-mini-btn', t.copyPlanId);
    copyIdBtn.id = 'craft-copy-plan-id';
    copyIdBtn.type = 'button';
    copyIdBtn.hidden = true;
    copyIdBtn.addEventListener('click', async () => {
      if (!plan?.planId) return;
      try {
        await navigator.clipboard.writeText(plan.planId);
        onNotice?.(`${ui().copied}: ${plan.planId}`);
      } catch { /* ignore */ }
    });
    toolbarLeft.append(stepBadge, undoBtn, redoBtn);
    toolbarRight.append(rulesMeta, copyIdBtn);
    workbenchToolbar.append(toolbarLeft, toolbarRight);
    head.append(titleCol);

    const starterBar = make('div', 'panel craft-starter-bar');
    const buildGroup = make('div', 'craft-starter-group');
    buildGroup.append(make('label', 'craft-field-label', t.fromBuildLabel));
    const buildRow = make('div', 'craft-starter-row craft-starter-build-row');
    const buildSel = make('select');
    buildSel.id = 'craft-build-select';
    buildSel.addEventListener('change', () => { starterBuildKey = buildSel.value; });
    const loadBuildBtn = make('button', 'button', t.loadBuildItem);
    loadBuildBtn.id = 'craft-load-build';
    loadBuildBtn.type = 'button';
    loadBuildBtn.addEventListener('click', () => {
      const items = collectEditableBuildItems();
      const chosen = items.find(i => i.key === buildSel.value);
      if (chosen) return openForItem(chosen.item);
    });
    buildRow.append(buildSel, loadBuildBtn);
    buildGroup.append(buildRow);

    const blankGroup = make('div', 'craft-starter-group craft-starter-blank');
    const starterHead = make('div', 'craft-template-head');
    const toggle = smallButton(t.template.open, 'craft-template-toggle', () => {
      if (!templateOpen && templateRows.length && templateBase !== starterBaseName) {
        if (!window.confirm(t.template.change)) return;
        templateRows = [];
        resetTemplateFilters();
      }
      templateOpen = !templateOpen;
      templateSeq++;
      if (templateOpen && starterRarity === 'normal' && !templateRows.length) starterRarity = 'rare';
      renderStarterControls();
    });
    toggle.id = 'craft-template-toggle';
    toggle.setAttribute('aria-controls', 'craft-template-editor');
    starterHead.append(make('label', 'craft-field-label', t.blankBaseLabel), toggle);
    blankGroup.append(starterHead);
    const blankRow = make('div', 'craft-starter-row craft-blank-grid');
    blankRow.id = 'craft-blank-grid';
    const catSel = make('select', 'craft-blank-cat');
    catSel.id = 'craft-base-cat';
    catSel.addEventListener('change', () => {
      baseCatFilter = catSel.value;
      baseSubFilter = '';
      baseOffset = 0;
      baseQueryFilter = '';
      renderStarterControls();
    });
    const subSel = make('select', 'craft-blank-sub');
    subSel.id = 'craft-base-sub';
    subSel.addEventListener('change', () => {
      baseSubFilter = subSel.value;
      baseOffset = 0;
      renderStarterControls();
    });
    const baseSearch = make('input', 'craft-blank-search');
    baseSearch.id = 'craft-base-search';
    baseSearch.type = 'search';
    baseSearch.placeholder = t.baseSearchPh;
    baseSearch.value = baseQueryFilter;
    baseSearch.addEventListener('input', () => {
      baseQueryFilter = baseSearch.value;
      baseOffset = 0;
      renderStarterControls();
    });
    const baseSel = make('select', 'craft-blank-base');
    baseSel.id = 'craft-base-select';
    baseSel.addEventListener('change', () => changeStarterBase(baseSel.value));
    const rarSel = make('select', 'craft-blank-rarity');
    rarSel.id = 'craft-base-rarity';
    rarSel.addEventListener('change', () => {
      starterRarity = rarSel.value || 'normal';
      if (templateOpen) return refreshTemplate();
    });
    const ilvlWrap = make('label', 'craft-ilvl-field');
    ilvlWrap.title = t.ilvlLabel;
    ilvlWrap.append(make('span', 'craft-ilvl-prefix', 'iLvl'));
    const ilvlIn = make('input');
    ilvlIn.id = 'craft-base-ilvl';
    ilvlIn.type = 'number';
    ilvlIn.min = '1';
    ilvlIn.max = '100';
    ilvlIn.value = String(starterItemLevel ?? 82);
    ilvlIn.title = t.ilvlLabel;
    ilvlIn.setAttribute('aria-label', t.ilvlLabel);
    ilvlIn.addEventListener('input', () => {
      const parsed = Number(ilvlIn.value);
      if (templateOpen) {
        starterItemLevel = parsed;
        return refreshTemplate();
      }
      if (Number.isFinite(parsed) && parsed > 0) starterItemLevel = Math.min(100, Math.max(1, Math.round(parsed)));
    });
    ilvlWrap.append(ilvlIn);
    const startBlankBtn = make('button', 'button primary craft-blank-submit', t.startBlankBtn);
    startBlankBtn.id = 'craft-start-blank';
    startBlankBtn.type = 'button';
    startBlankBtn.addEventListener('click', () => {
      const baseName = baseSel.value || starterBaseName;
      const slug = baseSel.selectedOptions[0]?.dataset?.slug || findSlugForBase(baseName);
      if (!baseName || !slug) return;
      const itemLevel = Math.min(100, Math.max(1, Math.round(Number(ilvlIn.value) || starterItemLevel || 82)));
      starterItemLevel = itemLevel;
      starterBaseName = baseName;
      starterRarity = rarSel.value || starterRarity || 'normal';
      const implicits = buildBaseImplicits(baseName, starterImplicitValues);
      return startPlan({ baseName, slug, rarity: starterRarity, itemLevel, implicits, affixes: [] });
    });
    blankRow.append(catSel, subSel, baseSearch, baseSel, rarSel, ilvlWrap, startBlankBtn);
    const baseImpBox = make('div', 'craft-base-implicits');
    baseImpBox.id = 'craft-base-implicits';
    baseImpBox.hidden = true;
    blankGroup.append(blankRow, baseImpBox, buildTemplateEditor());

    const recentGroup = make('div', 'craft-starter-group');
    recentGroup.append(make('label', 'craft-field-label', t.recentLabel));
    const recentSel = make('select');
    recentSel.id = 'craft-recent-select';
    recentSel.addEventListener('change', () => {
      if (recentSel.value) return resumePlanById(recentSel.value);
    });
    recentGroup.append(recentSel);

    const topRow = make('div', 'craft-starter-top-row');
    topRow.append(buildGroup, recentGroup);
    starterBar.append(topRow, blankGroup);

    const noticeEl = make('p', 'notice craft-notice');
    noticeEl.id = 'craft-notice';
    noticeEl.role = 'status';
    noticeEl.hidden = true;

    const priceBar = make('div', 'panel craft-price-toolbar');
    priceBar.id = 'craft-price-toolbar';
    const priceTitle = make('strong', 'craft-price-title', t.prices.heading);
    const priceStatus = make('span', 'craft-price-status');
    priceStatus.id = 'craft-price-status';
    priceStatus.setAttribute('role', 'status');
    const priceRefresh = make('button', 'button craft-mini-btn craft-price-refresh', t.prices.refresh);
    priceRefresh.id = 'craft-price-refresh';
    priceRefresh.type = 'button';
    priceRefresh.addEventListener('click', () => loadCraftPrices({ refresh: true }));
    priceBar.append(priceTitle, priceStatus, priceRefresh);

    const materialsBar = make('div', 'panel craft-materials-bar');
    materialsBar.id = 'craft-materials-bar';
    materialsBar.hidden = true;

    const stepperBar = make('div', 'panel craft-stepper');
    stepperBar.id = 'craft-stepper';
    stepperBar.hidden = true;

    const simModal = make('div', 'craft-sim-modal-overlay');
    simModal.id = 'craft-simulation-modal';
    simModal.hidden = true;
    const simulationPanel = make('section', 'panel craft-simulation-panel craft-sim-modal-dialog');
    simulationPanel.id = 'craft-simulation-panel';
    simulationPanel.setAttribute('role', 'dialog');
    simulationPanel.setAttribute('aria-modal', 'true');
    simulationPanel.setAttribute('aria-label', t.simHeading);
    simulationPanel.hidden = true;
    simModal.append(simulationPanel);

    const grid = make('div', 'craft-workbench');
    const itemPanel = make('article', 'panel craft-panel craft-item-panel');
    itemPanel.id = 'craft-item-card';
    const actionsPanel = make('article', 'panel craft-panel craft-actions-panel');
    actionsPanel.id = 'craft-actions-panel';
    const outcomesPanel = make('article', 'panel craft-panel craft-outcomes-panel');
    outcomesPanel.id = 'craft-outcomes-panel';
    grid.append(itemPanel, actionsPanel, outcomesPanel);

    const historyPanel = make('details', 'panel craft-history-panel');
    historyPanel.id = 'craft-history-panel';
    historyPanel.hidden = true;
    historyPanel.open = historyOpen;
    historyPanel.addEventListener('toggle', () => {
      historyOpen = Boolean(historyPanel.open);
      if (historyOpen && plan && (!historyData || !historyAllFrames.length)) return refreshHistory();
      renderHistoryPanel();
    });

    const matPopover = make('div', 'craft-mat-popover');
    matPopover.id = 'craft-material-popover';
    matPopover.setAttribute('role', 'dialog');
    matPopover.setAttribute('aria-label', ui().matDetail.secMechanism);
    matPopover.hidden = true;

    bindPopoverDismiss();
    root.replaceChildren(head, starterBar, priceBar, materialsBar, noticeEl, stepperBar, workbenchToolbar, grid, historyPanel, matPopover, simModal);
  }

  function bindPopoverDismiss() {
    if (popoverListenersBound || typeof document === 'undefined' || typeof document.addEventListener !== 'function') return;
    popoverListenersBound = true;
    document.addEventListener('click', event => {
      if (!inspectedMaterial) return;
      const pop = root.querySelector('#craft-material-popover');
      if (!pop || pop.hidden) return;
      const target = event?.target;
      if (target?.closest?.('#craft-material-popover') || target?.closest?.('.craft-mat-icon.is-inspectable')) return;
      closeMaterialPopover();
    });
    document.addEventListener('keydown', event => {
      if (event.key !== 'Escape') return;
      if (inspectedMaterial) {
        closeMaterialPopover();
        return;
      }
      if (simulationData && !simulationCommitting) {
        closeSimulationModal();
      }
    });
  }

  function resolveMaterialInfo(mat) {
    if (!mat) return null;
    const id = String(mat.id || '');
    const catGuess = materialCategory(mat);
    let fallback = id ? CORE_MATERIAL_META[id] : null;
    if (!fallback && id) {
      if (catGuess === 'essence' || /Essence/i.test(id)) {
        const isPerfect = /^Perfect_Essence_/i.test(id);
        fallback = { group: 'essence', kind: isPerfect ? 'replace' : 'upgrade', rarity: isPerfect ? ['rare'] : ['magic'], ...(isPerfect ? {} : { to: 'rare' }) };
      } else if (catGuess === 'alloy' || /Alloy$/i.test(id)) {
        fallback = { group: 'alloy', kind: 'replace', rarity: ['rare'] };
      }
    }
    const liveOmen = id
      ? (plan?.omens?.find(o => o.id === id) || visibleAuxiliaries().find(o => o.id === id))
      : null;
    const liveAction = id
      ? (actionsData?.actions?.find(a => a.id === id)
        || allActionsById.get(id)
        || (selectedActionMeta?.id === id ? selectedActionMeta : null)
        || routes?.routes?.find(r => r.actionId === id || r.id === id)
        || goalData?.actions?.find(a => a.id === id))
      : null;

    const merged = {
      ...(fallback || {}),
      ...(liveOmen || {}),
      ...(liveAction || {}),
      ...mat,
      names: mat.names || liveAction?.names || liveOmen?.names || (id ? { en: id.replaceAll('_', ' ') } : {}),
    };
    const cat = materialCategory(merged);
    merged.cat = cat;
    if (cat !== 'omen' && (!merged.omenIds || !merged.omenIds.length) && plan?.omens?.length && id) {
      merged.omenIds = plan.omens.filter(o => o.actionIds?.includes(id)).map(o => o.id);
    }
    if (cat === 'omen' && (!merged.actionIds || !merged.actionIds.length) && liveOmen?.actionIds?.length) {
      merged.actionIds = liveOmen.actionIds;
    }
    return merged;
  }

  function closeMaterialPopover() {
    inspectedMaterial = null;
    const pop = root.querySelector('#craft-material-popover');
    if (pop) {
      pop.hidden = true;
      pop.replaceChildren();
    }
  }

  function toggleMaterialPopover(mat, anchorEl) {
    const pop = root.querySelector('#craft-material-popover');
    if (inspectedMaterial && inspectedMaterial.mat?.id === mat?.id && inspectedMaterial.anchorEl === anchorEl && pop && !pop.hidden) {
      closeMaterialPopover();
      return;
    }
    openMaterialPopover(mat, anchorEl);
  }

  function openMaterialPopover(mat, anchorEl = null) {
    if (!mat) return;
    inspectedMaterial = { mat, anchorEl };
    renderMaterialPopover();
  }

  function placeMaterialPopover(pop, anchorEl) {
    if (!pop || typeof window === 'undefined' || typeof anchorEl?.getBoundingClientRect !== 'function') return;
    const margin = 12;
    const rect = anchorEl.getBoundingClientRect();
    const box = typeof pop.getBoundingClientRect === 'function' ? pop.getBoundingClientRect() : null;
    if (!rect || (!rect.width && !rect.height) || !box || !box.width) return;
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 800;
    let left = rect.right + 12;
    if (left + box.width > vw - margin) {
      left = rect.left - box.width - 12;
    }
    left = Math.max(margin, Math.min(left, vw - box.width - margin));
    const top = Math.max(margin, Math.min(rect.top - 8, vh - box.height - margin));
    pop.style.left = `${Math.round(left)}px`;
    pop.style.top = `${Math.round(top)}px`;
  }

  function renderMaterialPopover() {
    const pop = root.querySelector('#craft-material-popover');
    if (!pop) return;
    if (!inspectedMaterial?.mat) {
      pop.hidden = true;
      pop.replaceChildren();
      return;
    }
    const t = ui();
    const md = t.matDetail;
    const info = resolveMaterialInfo(inspectedMaterial.mat);
    if (!info) return;

    const cat = info.cat || materialCategory(info);
    pop.dataset.cat = cat;
    const titleStr = pick(info.names, info.id ? info.id.replaceAll('_', ' ') : '—');
    const enName = materialArtName(info);

    const head = make('div', 'craft-mat-pop-head');
    head.append(makeMaterialIcon(info, 'lg', { interactive: false }));

    const titleMain = make('div', 'craft-mat-pop-head-main');
    const h3 = make('h3', 'craft-mat-pop-title', titleStr);
    if (enName) attachEnHover(h3, enName, titleStr);
    const subRow = make('div', 'craft-mat-pop-sub');
    subRow.append(make('span', 'craft-cat-badge is-' + cat, t.catLabels[cat] || cat));
    if (enName && enName !== titleStr) {
      subRow.append(make('span', 'craft-mat-pop-en', enName));
    }
    titleMain.append(h3, subRow);

    const headActions = make('div', 'craft-mat-pop-actions');
    const dbSlug = info.id === 'Reveal_Desecrated'
      ? 'Desecrated_Modifiers'
      : (info.id || enName.replaceAll(' ', '_'));
    if (dbSlug) {
      const dbLocale = lang() === 'tw' ? 'tw' : lang() === 'cn' ? 'cn' : 'us';
      const dbLink = make('a', 'db-link db-link-labeled craft-mat-pop-db', md.viewOnDb);
      dbLink.href = `https://poe2db.tw/${dbLocale}/${encodeURIComponent(dbSlug)}`;
      dbLink.target = '_blank';
      dbLink.rel = 'noopener noreferrer';
      dbLink.addEventListener('click', ev => ev.stopPropagation());
      headActions.append(dbLink);
    }
    const closeBtn = make('button', 'craft-mat-pop-close', '×');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', md.closeLabel);
    closeBtn.addEventListener('click', ev => {
      ev.stopPropagation();
      closeMaterialPopover();
    });
    headActions.append(closeBtn);
    head.append(titleMain, headActions);

    const frag = [head, make('hr', 'craft-mat-pop-hr')];

    // Structured property rows
    const propsWrap = make('div', 'craft-mat-pop-props');
    const pushProp = (labelTxt, valTxt, cls = '') => {
      const row = make('div', 'craft-mat-pop-row');
      row.append(make('span', 'craft-mat-pop-key', labelTxt), make('strong', 'craft-mat-pop-val' + (cls ? ' ' + cls : ''), valTxt));
      propsWrap.append(row);
    };

    const opKind = cat === 'omen' ? 'omen' : info.kind;
    if (opKind && md.kinds[opKind]) pushProp(md.props.opType, md.kinds[opKind]);
    if (cat === 'omen' && info.effect) {
      pushProp(md.props.omenRule, t.omenEffect(info.effect));
    }
    if (Array.isArray(info.rarity) && info.rarity.length) {
      pushProp(md.props.rarityReq, info.rarity.map(r => t.rarity[r] || r).join(' / '));
    }
    if (info.to) pushProp(md.props.rarityTo, `→ ${t.rarity[info.to] || info.to}`);
    if (info.minLevel > 1) pushProp(md.props.minModLevel, `≥ ${info.minLevel}`);
    if (info.maxLevel && info.maxLevel < 100) pushProp(md.props.maxItemLevel, `≤ ${info.maxLevel}`);
    if (info.branchCount > 0) pushProp(md.props.branches, String(info.branchCount));
    if (info.createsMark) pushProp(md.props.specialTag, t.itemFlags.mark);
    if (info.createsCraftedFracture) pushProp(md.props.specialTag, `${t.itemFlags.fractured} · ${t.itemFlags.crafted}`);
    if (propsWrap.childNodes.length) frag.push(propsWrap, make('hr', 'craft-mat-pop-hr'));

    // Functional mechanism description
    const descLines = describeMaterialLines(info, t);
    if (descLines.length) {
      const descSec = make('div', 'craft-mat-pop-section');
      descSec.append(make('h4', '', md.secMechanism));
      for (const line of descLines) {
        descSec.append(make('p', 'craft-mat-pop-desc', line));
      }
      frag.push(descSec);
    }

    // Compatible omens or primary materials
    if (cat !== 'omen' && info.omenIds?.length && plan?.omens?.length) {
      const omenSec = make('div', 'craft-mat-pop-section');
      omenSec.append(make('h4', '', md.secCompatOmens));
      const chips = make('div', 'craft-mat-pop-chips');
      for (const oId of info.omenIds) {
        const omenObj = plan.omens.find(o => o.id === oId) || { id: oId, role: 'auxiliary', group: 'omen' };
        const chip = make('button', 'craft-mat-pop-chip');
        chip.type = 'button';
        chip.dataset.materialId = oId;
        chip.append(makeMaterialIcon(omenObj, 'xs', { interactive: false }), make('span', '', pick(omenObj.names, oId)));
        chip.addEventListener('click', ev => {
          ev.stopPropagation();
          openMaterialPopover(omenObj, inspectedMaterial?.anchorEl);
        });
        chips.append(chip);
      }
      omenSec.append(chips);
      frag.push(omenSec);
    } else if (cat === 'omen') {
      if (info.actionIds?.length) {
        const actSec = make('div', 'craft-mat-pop-section');
        actSec.append(make('h4', '', md.secCompatPrimary));
        const chips = make('div', 'craft-mat-pop-chips');
        for (const aId of info.actionIds) {
          const actObj = allActionsById.get(aId) || CORE_MATERIAL_META[aId] ? { id: aId, ...(CORE_MATERIAL_META[aId] || {}), ...(allActionsById.get(aId) || {}) } : { id: aId };
          const chip = make('button', 'craft-mat-pop-chip');
          chip.type = 'button';
          chip.dataset.materialId = aId;
          chip.append(makeMaterialIcon(actObj, 'xs', { interactive: false }), make('span', '', pick(actObj.names, aId.replaceAll('_', ' '))));
          chip.addEventListener('click', ev => {
            ev.stopPropagation();
            openMaterialPopover(actObj, inspectedMaterial?.anchorEl);
          });
          chips.append(chip);
        }
        actSec.append(chips);
        frag.push(actSec);
      }
      const stackPartners = (plan?.omens || []).filter(o => o.id !== info.id && !info.exclusiveWith?.includes(o.id)
        && info.actionIds?.some(a => o.actionIds?.includes(a)));
      if (stackPartners.length) {
        const stackSec = make('div', 'craft-mat-pop-section');
        stackSec.append(make('h4', '', md.secStackable));
        const chips = make('div', 'craft-mat-pop-chips');
        for (const partner of stackPartners) {
          const chip = make('button', 'craft-mat-pop-chip is-stackable');
          chip.type = 'button';
          chip.dataset.materialId = partner.id;
          chip.append(makeMaterialIcon(partner, 'xs', { interactive: false }), make('span', '', pick(partner.names, partner.id)));
          chip.addEventListener('click', ev => {
            ev.stopPropagation();
            openMaterialPopover(partner, inspectedMaterial?.anchorEl);
          });
          chips.append(chip);
        }
        stackSec.append(chips);
        frag.push(stackSec);
      }
    }

    if (info.status) {
      const stSec = make('div', 'craft-mat-pop-section craft-mat-pop-status');
      stSec.append(make('h4', '', md.secCurrentStatus));
      const stRow = make('div', 'craft-mat-pop-status-row');
      stRow.append(make('span', 'craft-status-badge is-' + info.status, t.statusText[info.status] || info.status));
      if (info.status !== 'available' && info.reason) {
        stRow.append(make('span', 'craft-mat-pop-reason', humanizeReason(info.reason)));
      }
      stSec.append(stRow);
      frag.push(stSec);
    }

    frag.push(make('div', 'craft-mat-pop-foot', md.footerHint));

    pop.replaceChildren(...frag);
    pop.hidden = false;
    placeMaterialPopover(pop, inspectedMaterial.anchorEl);
  }

  function formatDivineAmount(value) {
    if (!Number.isFinite(value)) return '—';
    const safe = Math.max(0, value);
    if (safe > 0 && safe < 0.0001) return safe.toExponential(2);
    return safe.toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
  }

  function materialDivineEstimate(materials) {
    const rows = Array.isArray(materials) ? materials : [];
    let total = 0;
    let pricedCount = 0;
    const unpricedIds = new Set();
    for (const material of rows) {
      const quantity = Number(material?.quantity);
      const quote = priceSnapshot?.prices?.[material?.id];
      if (!Number.isFinite(quantity) || quantity <= 0) continue;
      if (!Number.isFinite(quote?.divinePerUnit) || quote.divinePerUnit < 0) {
        unpricedIds.add(material?.id || '');
        continue;
      }
      total += quantity * quote.divinePerUnit;
      pricedCount++;
    }
    return { total, pricedCount, unpricedIds: [...unpricedIds].filter(Boolean), complete: unpricedIds.size === 0 };
  }

  function formatPriceTime(value) {
    if (value == null || value === '') return '—';
    const date = typeof value === 'number' ? new Date(value * 1000) : new Date(value);
    if (!Number.isFinite(date.getTime())) return '—';
    const locale = lang() === 'en' ? 'en-US' : lang() === 'cn' ? 'zh-CN' : 'zh-TW';
    return date.toLocaleString(locale, { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  }

  function renderPriceToolbar() {
    const bar = root.querySelector('#craft-price-toolbar');
    const status = root.querySelector('#craft-price-status');
    const refresh = root.querySelector('#craft-price-refresh');
    if (!bar || !status || !refresh) return;
    const t = ui();
    refresh.disabled = priceLoading;
    refresh.textContent = priceLoading ? t.prices.refreshing : t.prices.refresh;
    if (!priceSnapshot || priceSnapshot.status === 'missing') {
      status.textContent = priceError ? t.prices.error(priceError) : t.prices.waiting;
      status.classList.toggle('is-warning', Boolean(priceError));
      return;
    }
    const sourceHour = formatPriceTime(priceSnapshot.sourceHour);
    const checkedAt = formatPriceTime(priceSnapshot.checkedAt);
    const statusLine = t.prices.source(priceSnapshot.league, sourceHour, checkedAt);
    const lastError = priceSnapshot.lastCheck?.status === 'error'
      ? ` · ${t.prices.stale} ${priceSnapshot.lastCheck.message || ''}` : '';
    status.textContent = statusLine + lastError;
    status.classList.toggle('is-warning', Boolean(lastError) || priceSnapshot.status !== 'ready');
  }

  async function loadCraftPrices({ refresh = false, quiet = false } = {}) {
    const seq = ++priceRequestSeq;
    if (refresh && !quiet) {
      priceLoading = true;
      renderPriceToolbar();
    }
    try {
      const result = refresh
        ? await api('/api/crafting/prices/refresh', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
        : await api('/api/crafting/prices');
      if (seq !== priceRequestSeq) return result;
      priceSnapshot = result;
      priceError = result?.lastCheck?.status === 'error' ? result.lastCheck.message : '';
      return result;
    } catch (error) {
      if (seq === priceRequestSeq) priceError = error?.message || String(error);
      return null;
    } finally {
      if (seq === priceRequestSeq) {
        priceLoading = false;
        renderPriceToolbar();
        renderStepper();
        if (historyOpen) renderHistoryPanel();
      }
    }
  }

  function startCraftPricePolling() {
    if (pricePollTimer) clearInterval(pricePollTimer);
    pricePollTimer = setInterval(() => {
      if (visible) loadCraftPrices({ quiet: true });
    }, 15 * 60_000);
    pricePollTimer?.unref?.();
  }

  function renderStepper() {
    const bar = root.querySelector('#craft-stepper');
    const itemPanel = root.querySelector('#craft-item-card');
    const actionsPanel = root.querySelector('#craft-actions-panel');
    const outcomesPanel = root.querySelector('#craft-outcomes-panel');
    if (!bar) return;
    if (!plan) {
      bar.hidden = true;
      bar.replaceChildren();
      itemPanel?.classList.remove('is-step-focus');
      actionsPanel?.classList.remove('is-step-focus');
      outcomesPanel?.classList.remove('is-step-focus');
      return;
    }
    const t = ui();
    const act = currentActionObj();
    const hasStep1 = centerMode === 'targets' ? Boolean(chosenTarget) : Boolean(act);
    const hasStep2 = Boolean(act);
    const isReady = Boolean(
      hasStep2 && previewData?.complete && previewData?.previewId
      && !findGoalViolations().length && isTargetAddBound()
    );
    const activeStep = !hasStep1 ? 1 : !hasStep2 ? 2 : 3;

    let step1Sub = t.stepper.step1Idle;
    if (centerMode === 'targets' && chosenTarget) {
      const prefix = chosenTarget.operation === 'remove' ? t.stepper.step1RemovePrefix : t.stepper.step1TargetsPrefix;
      step1Sub = `${prefix}${affixText(chosenTarget.row)}`;
    } else if (act) {
      step1Sub = `${centerMode === 'goal' ? t.modeGoal : t.modeActions} · ${pick(act.names, act.id)}`;
    }

    const activeOmenNames = getSelectedOmenIds()
      .map(id => visibleAuxiliaries().find(a => a.id === id) || plan?.omens?.find(o => o.id === id))
      .filter(Boolean)
      .map(o => pick(o.names, o.id));
    let step2Sub = t.stepper.step2Idle;
    if (act) {
      const lvHint = act.minLevel > 1 ? ` · ${t.minLevelTag(act.minLevel)}` : '';
      const omenHint = activeOmenNames.length ? ` + ${activeOmenNames.join(' / ')}` : '';
      step2Sub = `${pick(act.names, act.id)}${lvHint}${omenHint}`;
    }

    let step3Sub = t.stepper.step3Idle;
    if (hasStep2) {
      step3Sub = isReady ? t.stepper.step3Ready : (previewData?.reason ? humanizeReason(previewData.reason) : t.stepper.step3Pending);
    }

    const makeStepNode = (num, title, subText, { done, active, ready, onClick }) => {
      const el = make('button', 'craft-step-node'
        + (active ? ' is-active' : '')
        + (done ? ' is-done' : '')
        + (ready ? ' is-ready' : ''), '');
      el.type = 'button';
      el.dataset.step = String(num);
      const badge = make('span', 'craft-step-num', ready || done ? '✓' : String(num));
      const body = make('span', 'craft-step-body');
      body.append(make('strong', '', title), make('small', '', subText));
      el.append(badge, body);
      if (onClick) el.addEventListener('click', onClick);
      else el.disabled = true;
      return el;
    };

    const s1 = makeStepNode(1, t.stepper.step1Title, step1Sub, {
      done: hasStep1 && activeStep > 1,
      active: activeStep === 1,
      onClick: () => browseTargets(true),
    });
    const s2 = makeStepNode(2, t.stepper.step2Title, step2Sub, {
      done: hasStep2 && isReady,
      active: activeStep === 2 || (activeStep === 3 && !isReady),
      onClick: () => {
        if (centerMode === 'targets' && !chosenTarget) browseTargets(true);
        else root.querySelector('#craft-actions-panel .craft-search-input')?.focus?.();
      },
    });
    const s3 = makeStepNode(3, t.stepper.step3Title, step3Sub, {
      done: false,
      active: activeStep === 3,
      ready: isReady,
      onClick: hasStep2 ? () => root.querySelector('#craft-outcomes-panel .craft-apply-btn')?.focus?.() : null,
    });

    bar.hidden = false;
    const totalRows = plan?.materialTotals || [];
    const totalEstimate = materialDivineEstimate(totalRows);
    const totalBox = make('div', 'craft-stepper-total');
    const totalLabel = make('span', 'craft-stepper-total-label', totalEstimate.complete ? t.prices.total : t.prices.subtotal);
    let totalText;
    if (totalRows.length && !totalEstimate.pricedCount) totalText = t.prices.noQuote;
    else if (totalEstimate.complete) totalText = t.prices.totalValue(formatDivineAmount(totalEstimate.total));
    else totalText = t.prices.subtotalValue(formatDivineAmount(totalEstimate.total), totalEstimate.unpricedIds.length);
    totalBox.append(totalLabel, make('strong', 'craft-stepper-total-value', totalText));
    const header = make('div', 'craft-stepper-header');
    header.append(make('strong', 'craft-stepper-heading', t.stepper.heading), totalBox);
    const nodes = make('div', 'craft-stepper-nodes');
    nodes.append(s1, make('span', 'craft-step-arrow', '→'), s2, make('span', 'craft-step-arrow', '→'), s3);
    bar.replaceChildren(header, nodes);

    itemPanel?.classList.toggle('is-step-focus', activeStep === 1 && centerMode === 'targets');
    actionsPanel?.classList.toggle('is-step-focus', activeStep === 1 || activeStep === 2);
    outcomesPanel?.classList.toggle('is-step-focus', activeStep === 3);
  }

  function renderMaterialsBar() {
    const bar = root.querySelector('#craft-materials-bar');
    if (!bar) return;
    const totals = plan?.materialTotals || [];
    if (!totals.length) {
      bar.hidden = true;
      bar.replaceChildren();
      return;
    }
    const t = ui();
    bar.hidden = false;
    const chips = totals.map(m => {
      const pill = make('span', 'craft-material-pill');
      pill.append(makeMaterialIcon(m, 'xs'), make('span', '', `${pick(m.names, m.id)} ×${m.quantity}`));
      attachEnHover(pill, m.names?.en || m.id, pill.textContent);
      return pill;
    });
    bar.replaceChildren(make('span', 'craft-field-label', t.materialsTotalHeading), ...chips);
  }

  function modLineText(mod) {
    if (!mod) return '';
    const lines = pickLines(mod.linesByLang, mod.lines, mod.text);
    return lines.length ? lines.join(' / ') : (mod.values?.length ? `[${mod.values.join(', ')}]` : mod.instanceId);
  }

  function computeSimulationAttemptDiff(attempt) {
    const beforeAll = [...(attempt?.before?.implicits || []), ...(attempt?.before?.affixes || [])];
    const afterAll = [...(attempt?.after?.implicits || []), ...(attempt?.after?.affixes || [])];
    const beforeById = new Map(beforeAll.map(m => [m.instanceId, m]));
    const afterById = new Map(afterAll.map(m => [m.instanceId, m]));

    const added = [];
    const removed = [];
    const fractured = [];
    const rerolled = [];
    const transformed = [];

    for (const b of beforeAll) {
      if (!afterById.has(b.instanceId)) removed.push(b);
    }
    for (const a of afterAll) {
      const b = beforeById.get(a.instanceId);
      if (!b) {
        added.push(a);
        continue;
      }
      if (!b.fractured && a.fractured) fractured.push(a);
      else if (Boolean(b.unrevealed) !== Boolean(a.unrevealed)
        || (modLineText(b) !== modLineText(a) && JSON.stringify(b.values) === JSON.stringify(a.values))) {
        transformed.push({ before: b, after: a });
      } else if (JSON.stringify(b.values) !== JSON.stringify(a.values)) {
        rerolled.push({ before: b, after: a });
      }
    }

    const stateChanges = [];
    for (const field of ['rarity', 'corrupted', 'destroyed', 'sockets', 'quality']) {
      const bv = attempt?.before?.[field];
      const av = attempt?.after?.[field];
      if (bv !== av && (bv != null || av != null)) stateChanges.push({ field, before: bv, after: av });
    }

    const candidateIds = new Set();
    for (const model of (attempt?.models || [])) {
      if (Array.isArray(model?.candidateIds)) {
        for (const id of model.candidateIds) candidateIds.add(id);
      }
      if (model?.outcomeId && beforeById.has(model.outcomeId)) candidateIds.add(model.outcomeId);
    }
    if (!candidateIds.size && fractured.length) {
      for (const m of (attempt?.before?.affixes || [])) {
        if (!m.fractured && !m.desecrated && !m.mark) candidateIds.add(m.instanceId);
      }
    }

    const affectedAfterIds = new Set([
      ...added.map(m => m.instanceId),
      ...fractured.map(m => m.instanceId),
      ...rerolled.map(x => x.after.instanceId),
      ...transformed.map(x => x.after.instanceId),
    ]);
    return {
      added, removed, fractured, rerolled, transformed, stateChanges,
      candidateIds, affectedAfterIds,
      addedSides: new Set(added.map(m => m.affixType).filter(Boolean)),
      fracturedIds: new Set(fractured.map(m => m.instanceId)),
      addedIds: new Set(added.map(m => m.instanceId)),
      removedIds: new Set(removed.map(m => m.instanceId)),
      rerolledIds: new Set(rerolled.map(x => x.after.instanceId)),
      transformedIds: new Set(transformed.map(x => x.after.instanceId)),
    };
  }

  function summarizeAttemptOutcome(attempt, diff, t) {
    const parts = [];
    const label = mod => `${mod.tier ? `T${mod.tier} ` : ''}${modLineText(mod)}`;
    for (const m of diff.fractured) parts.push(`${t.simDiffFractured}：${label(m)}`);
    for (const m of diff.added) {
      const side = m.affixType === 'prefix' ? t.affixSide.prefix : m.affixType === 'suffix' ? t.affixSide.suffix : '';
      parts.push(`${t.simDiffAdded}${side}：${label(m)}`);
    }
    for (const m of diff.removed) {
      const side = m.affixType === 'prefix' ? t.affixSide.prefix : m.affixType === 'suffix' ? t.affixSide.suffix : '';
      parts.push(`${t.simDiffRemoved}${side}：${label(m)}`);
    }
    for (const x of diff.rerolled) parts.push(`${t.simDiffRerolled}：${label(x.after)}`);
    for (const x of diff.transformed) parts.push(`${t.simDiffTransformed}：${label(x.after)}`);
    for (const s of diff.stateChanges) {
      const fv = v => (s.field === 'rarity' ? (t.rarity?.[v] || String(v)) : typeof v === 'boolean' ? (v ? '✓' : '—') : String(v ?? '—'));
      parts.push(t.simStateChanged(s.field, fv(s.after)));
    }
    return parts.join(' · ') || '—';
  }

  function getActiveSimulationAttempt() {
    const attempts = simulationData?.attempts || [];
    if (!attempts.length) return null;
    if (simPlayback.selectedAttemptIndex != null) {
      const hit = attempts.find(a => a.index === simPlayback.selectedAttemptIndex);
      if (hit) return hit;
    }
    return attempts.at(-1);
  }

  function computeMaterialsUpTo(data, activeAttempt) {
    if (!data) return { list: [], count: 0, bases: 0 };
    const showAll = !simPlayback.active
      || (simPlayback.queueIndex >= simPlayback.queue.length - 1 && simPlayback.phase !== 'before');
    if (showAll || !activeAttempt) {
      return {
        list: data.materialTotals || [],
        count: data.attemptCount || 0,
        bases: data.baseUnitsUsed || 1,
      };
    }
    const tally = new Map();
    let count = 0;
    let bases = 1;
    for (const a of (data.attempts || [])) {
      if (a.index > activeAttempt.index) break;
      count += 1;
      if (!a.targetHit && data.stages?.[a.stageIndex]?.resetOnMiss) bases += 1;
      for (const m of (a.materials || [])) {
        const prev = tally.get(m.id);
        if (prev) prev.quantity += m.quantity;
        else tally.set(m.id, { ...m });
      }
    }
    return { list: [...tally.values()], count, bases };
  }

  function formatAttemptProbText(attempt, t) {
    const models = (attempt?.models || []).map(model => model.status === 'estimated'
      ? '≈ ' + formatPct(model.probability)
      : model.status === 'known' && Number.isFinite(model.probability)
        ? formatPct(model.probability)
        : t.prob.goalPending);
    return models.join(' · ');
  }

  function renderSimulationEquipCard(item, attempt, diff, phase, t, stage = null) {
    const card = make('div', 'craft-sim-equip-card craft-simulation-result-card');
    const freeOutcome = Boolean(simulationData?.target?.anyOutcome);
    const targetHit = Boolean(attempt?.targetHit && !freeOutcome);
    const freeRollComplete = Boolean(attempt?.targetHit && freeOutcome);
    const fxStage = stage?.kind || '';
    const fxTheme = stage?.theme || '';
    card.dataset.rarity = item?.rarity || 'normal';
    card.dataset.phase = phase;
    if (fxStage) card.dataset.fxStage = fxStage;
    if (fxTheme) card.dataset.fxTheme = fxTheme;
    if (phase === 'before') card.classList.add('is-phase-before');
    else if (phase === 'reveal') card.classList.add('is-phase-reveal');
    else if (phase === 'verdict') {
      card.classList.add('is-phase-verdict');
      if (targetHit) card.classList.add('is-verdict-hit', 'is-sim-sheen');
      else if (freeRollComplete) card.classList.add('is-verdict-complete', 'is-sim-sheen');
      else card.classList.add('is-verdict-miss');
    } else if (targetHit) {
      card.classList.add('is-verdict-hit', 'is-static');
    } else if (freeRollComplete) {
      card.classList.add('is-verdict-complete', 'is-static');
    } else if (attempt && !attempt.targetHit) {
      card.classList.add('is-verdict-miss', 'is-static');
    } else if (simulationData && ['blocked', 'pending', 'stopped'].includes(simulationData.status)) {
      card.classList.add('is-verdict-stopped');
    }

    // Top currency cast strip
    if (attempt) {
      const castBar = make('div', 'craft-sim-cast-bar');
      const matsWrap = make('div', 'craft-sim-cast-mats');
      for (const mat of (attempt.materials || [])) {
        const chip = make('span', 'craft-sim-cast-chip' + (phase === 'before' ? ' is-casting' : ''));
        chip.append(makeMaterialIcon(mat, 'xs'), make('span', '', pick(mat.names, mat.id)));
        matsWrap.append(chip);
      }
      if (!matsWrap.childNodes.length) {
        const actObj = simulationData?.actions?.find(a => a.id === attempt.actionId) || allActionsById.get(attempt.actionId);
        if (actObj) matsWrap.append(make('span', 'craft-sim-cast-chip', pick(actObj.names, actObj.id)));
      }
      const badge = make('span', 'craft-sim-attempt-badge', `#${attempt.index}`);
      castBar.append(matsWrap, badge);
      const probTxt = formatAttemptProbText(attempt, t);
      if (probTxt) castBar.append(make('span', 'craft-sim-prob-chip', probTxt));
      card.append(castBar);
    }

    if (!item) {
      card.append(make('p', 'craft-empty-hint', '—'));
      return card;
    }

    const displayMeta = getItemDisplayMeta(item);
    const prefixes = (item.affixes || []).filter(m => m.affixType === 'prefix');
    const suffixes = (item.affixes || []).filter(m => m.affixType === 'suffix');
    const cap = {
      prefix: item.rarity === 'rare' ? 3 : item.rarity === 'magic' ? 1 : 0,
      suffix: item.rarity === 'rare' ? 3 : item.rarity === 'magic' ? 1 : 0,
    };

    // Header
    const head = make('div', 'craft-sim-card-head');
    head.dataset.rarity = item.rarity || 'normal';
    const art = makeArtThumb([displayMeta?.title, item.baseName], (item.slug || '◇').slice(0, 1));
    art.classList.add('craft-sim-card-art');
    const headMain = make('div', 'craft-sim-card-head-main');
    const titleRow = make('div', 'craft-sim-card-title-row');
    const titleLabel = displayMeta?.names
      ? pick(displayMeta.names, displayMeta.title || item.baseName)
      : localizedBaseTitle(item.baseName);
    const titleEl = make('strong', 'craft-sim-card-title', titleLabel);
    attachEnHover(titleEl, displayMeta?.names?.en || displayMeta?.title || item.baseName, titleLabel);
    titleRow.append(titleEl, make('span', `craft-rarity-pill is-${item.rarity || 'normal'}`, t.rarity[item.rarity] || item.rarity));
    headMain.append(titleRow);
    const subMeta = make('div', 'craft-sim-card-submeta');
    if (item.itemLevel) subMeta.append(make('span', 'craft-meta-pill', `iLvl ${item.itemLevel}`));
    if (item.slug) subMeta.append(make('span', 'craft-meta-pill', localizedSlugLabel(item.slug)));
    if (item.quality) subMeta.append(make('span', 'craft-meta-pill', `Q${item.quality}%`));
    const socketsBadge = formatSocketsBadge(item.sockets);
    if (socketsBadge) subMeta.append(make('span', 'craft-meta-pill', socketsBadge));
    for (const [k, label] of Object.entries({
      corrupted: t.itemFlags.corrupted,
      destroyed: t.itemFlags.destroyed,
      fractured: t.itemFlags.fractured,
      mirrored: t.itemFlags.mirrored,
      sanctified: t.itemFlags.sanctified,
      unidentified: t.itemFlags.unidentified,
    })) {
      if (item[k]) subMeta.append(make('span', `craft-flag-pill is-${k}`, label));
    }
    headMain.append(subMeta);
    head.append(art, headMain);
    card.append(head);

    // Capacity pips
    const capBar = make('div', 'craft-sim-cap-bar');
    for (const [side, mods] of [['prefix', prefixes], ['suffix', suffixes]]) {
      const maxCap = Math.max(cap[side], mods.length);
      const pill = make('span', 'craft-cap-pill craft-side-label');
      pill.dataset.side = side;
      pill.append(make('span', '', side === 'prefix' ? t.prefixCap(mods.length, maxCap) : t.suffixCap(mods.length, maxCap)));
      if (maxCap > 0) {
        const pips = make('span', 'craft-slot-pips');
        for (let i = 0; i < maxCap; i++) {
          const m = mods[i];
          pips.append(make('i', 'craft-slot-pip' + (m
            ? (m.fractured ? ' is-fractured' : m.unrevealed ? ' is-unrevealed' : m.desecrated ? ' is-desecrated' : ' is-filled')
            : ' is-open')));
        }
        pill.append(pips);
      }
      capBar.append(pill);
    }
    card.append(capBar);

    // Mod sections
    const modsWrap = make('div', 'craft-sim-mods');
    const isRouletteStage = fxStage === 'roulette';
    const isBurnStage = fxStage === 'burn';
    const isImpactStage = fxStage === 'impact';
    const isInsertStage = fxStage === 'insert';
    const rouletteSet = isRouletteStage ? new Set(stage.candidateIds || []) : null;
    const burnSet = isBurnStage ? new Set(stage.hitIds || []) : null;
    const impactSet = isImpactStage ? new Set(stage.hitIds || []) : null;
    const insertSet = isInsertStage ? new Set(stage.addedIds || []) : null;

    const renderModRow = (mod, isImplicit = false) => {
      const id = mod.instanceId;
      const isCandidate = isRouletteStage
        ? Boolean(rouletteSet?.has(id))
        : (phase === 'before' && Boolean(diff?.candidateIds.has(id)));
      const isBurning = Boolean(burnSet?.has(id));
      const isInserting = Boolean(insertSet?.has(id));
      const isImpactHit = Boolean(impactSet?.has(id));
      const isRevealedHit = phase !== 'before' && !isBurnStage && Boolean(diff?.affectedAfterIds.has(id));
      const isFractureReveal = isRevealedHit && Boolean(diff?.fracturedIds.has(id));
      const isAddedReveal = (isRevealedHit && Boolean(diff?.addedIds.has(id))) || isInserting;
      const isRerollReveal = isRevealedHit && Boolean(diff?.rerolledIds.has(id));
      const isTransformReveal = isRevealedHit && Boolean(diff?.transformedIds.has(id));

      const row = make('div', 'craft-sim-mod');
      row.dataset.instanceId = id;
      if (mod.affixType) row.dataset.side = mod.affixType;
      if (mod.fractured) row.classList.add('is-fractured');
      if (mod.desecrated && !mod.unrevealed) row.classList.add('is-desecrated');
      if (mod.unrevealed) row.classList.add('is-unrevealed');
      if (isCandidate) row.classList.add('is-sim-candidate');
      if (isRouletteStage && isCandidate) {
        row.classList.add('is-fx-pool-dim');
        row.dataset.fxTheme = fxTheme;
      }
      if (isBurning) {
        row.classList.add('is-fx-burning');
        row.dataset.fxTheme = 'burn';
      }
      if (isImpactHit) {
        row.classList.add('is-fx-hit-impact');
        row.dataset.fxTheme = fxTheme;
      }
      if (isInserting) {
        row.classList.add('is-fx-grow-ltr');
        row.dataset.fxTheme = fxTheme;
      }
      if (isRevealedHit) row.classList.add('is-sim-hit-mod');
      if (isFractureReveal) row.classList.add('is-sim-fracture-reveal');
      if (isAddedReveal) row.classList.add('is-sim-added-reveal');
      if (isRerollReveal || isTransformReveal) row.classList.add('is-sim-reroll-reveal');
      if ((phase === 'reveal' || phase === 'verdict') && isRevealedHit && !isImpactHit && !isInserting) {
        row.classList.add('is-sim-sheen');
      }

      const top = make('div', 'craft-sim-mod-top');
      const badges = make('div', 'craft-affix-badges');
      if (mod.tier != null) {
        const tb = make('span', 'affix-tier', t.tierLabel(mod.tier));
        tb.dataset.tierTone = mod.tier === 1 ? 'top' : mod.tier <= 3 ? 'high' : 'mid';
        badges.append(tb);
      } else if (!isImplicit && mod.origin?.actionId && !mod.unrevealed && !mod.mark) {
        const tb = make('span', 'affix-tier', t.tierLabel(null));
        tb.dataset.tierTone = 'top';
        badges.append(tb);
      }
      const modLevel = mod.level ?? mod.ilvlReq;
      if (Number.isFinite(modLevel) && modLevel > 1) {
        badges.append(make('span', 'affix-level-pill', `L${modLevel}`));
      }
      if (mod.pool && mod.pool !== 'normal' && mod.pool !== 'base_implicit' && mod.pool !== 'unrevealed') {
        badges.append(make('span', `affix-tag is-pool-${mod.pool}`, t.poolLabels?.[mod.pool] || mod.pool));
      }
      if (mod.fractured) {
        badges.append(make(
          'span',
          'affix-tag is-fractured' + (isFractureReveal ? (isImpactHit ? ' is-sim-badge-pop is-fx-lock-stamp' : ' is-sim-badge-pop') : ''),
          t.itemFlags.fractured
        ));
      }
      if (mod.desecrated && !mod.unrevealed) badges.append(make('span', 'affix-tag is-desecrated', t.itemFlags.desecrated));
      if (mod.unrevealed) badges.append(make('span', 'affix-tag is-unrevealed', t.itemFlags.unrevealed));
      if (mod.mark) badges.append(make('span', 'affix-tag is-mark', t.itemFlags.mark));
      if (isCandidate) badges.append(make('span', 'affix-tag is-sim-cand-tag', t.simCandidateBadge));
      if (isAddedReveal) badges.append(make('span', 'affix-tag is-sim-new-tag is-sim-badge-pop', `+ ${t.simDiffAdded}`));
      if (isRerollReveal) badges.append(make('span', 'affix-tag is-sim-reroll-tag is-sim-badge-pop', `~ ${t.simDiffRerolled}`));
      top.append(badges);

      if (mod.ranges?.length) {
        const rTxt = mod.ranges.map(([a, b]) => (a === b ? `${a}` : `${a}–${b}`)).join(' / ');
        top.append(make('span', 'craft-mini-range', `(${rTxt})`));
      }
      row.append(top);

      const textStr = modLineText(mod);
      const enLines = mod.linesByLang?.en || mod.lines || [];
      const textEl = make('div', 'craft-sim-mod-text', textStr);
      if (enLines.length) attachEnHover(textEl, enLines.join(' / '), textStr);
      row.append(textEl);

      const pctRaw = resolveAffixRollPct(mod);
      if (pctRaw != null) {
        const pct = Math.max(0, Math.min(100, Math.round(pctRaw)));
        const rollWrap = make('div', 'craft-roll-bar');
        rollWrap.title = t.rollPctTip(pct);
        const track = make('div', 'craft-roll-track');
        const fill = make('div', 'craft-roll-fill' + (pct === 100 ? ' is-max' : pct >= 70 ? ' is-high' : ''));
        fill.style.width = `${pct}%`;
        track.append(fill);
        rollWrap.append(track, make('span', 'craft-roll-pct', `${pct}%`));
        row.append(rollWrap);
      }

      if (isBurning) {
        const slot = make('div', 'craft-fx-burn-slot');
        const inner = make('div', 'craft-fx-burn-slot-inner');
        inner.append(row);
        slot.append(inner);
        return slot;
      }
      if (isInserting) {
        const slot = make('div', 'craft-fx-insert-slot');
        slot.dataset.open = canAnimateDom() ? 'false' : 'true';
        const inner = make('div', 'craft-fx-insert-slot-inner');
        inner.append(row);
        slot.append(inner);
        return slot;
      }
      return row;
    };

    const appendSection = (heading, mods, side, isImplicit = false) => {
      const showGhost = !isImplicit && phase === 'before' && !isRouletteStage && diff?.addedSides.has(side);
      if (!mods.length && !showGhost) return;
      const sec = make('div', 'craft-sim-mod-section');
      sec.append(make('div', 'craft-sim-sec-head', heading));
      for (const m of mods) sec.append(renderModRow(m, isImplicit));
      if (showGhost) sec.append(make('div', 'craft-sim-slot-ghost is-sim-candidate', t.simAddedSlotHint(side)));
      modsWrap.append(sec);
    };

    appendSection(t.implicitHeading, item.implicits || [], null, true);
    appendSection(`${t.prefixHeading} (${prefixes.length})`, prefixes, 'prefix');
    appendSection(`${t.suffixHeading} (${suffixes.length})`, suffixes, 'suffix');

    if (phase !== 'before' && !isBurnStage && !isInsertStage && diff?.removed?.length) {
      const remSec = make('div', 'craft-sim-removed-strip');
      for (const m of diff.removed) {
        remSec.append(make('span', 'craft-diff-line is-removed', `− ${t.simDiffRemoved}：${m.tier ? `T${m.tier} ` : ''}${modLineText(m)}`));
      }
      modsWrap.append(remSec);
    }

    if (!modsWrap.childNodes.length) {
      modsWrap.append(make('p', 'craft-empty-hint', t.noMods || '—'));
    }
    card.append(modsWrap);

    // Verdict banner inside card footer
    if (attempt) {
      const outcome = summarizeAttemptOutcome(attempt, diff, t);
      const verdict = make('div', 'craft-sim-verdict');
      let vText = outcome;
      if (phase === 'before') {
        verdict.classList.add('is-scanning');
        vText = t.simPhaseBefore;
      } else if (phase === 'reveal') {
        verdict.classList.add('is-revealing');
        vText = `${t.simPhaseReveal} ${outcome}`;
      } else if (attempt.targetHit) {
        if (simulationData.target?.anyOutcome) {
          verdict.classList.add('is-complete');
          vText = `${t.simPhaseRollComplete} ${outcome}`;
        } else {
          verdict.classList.add('is-hit');
          vText = `${t.simPhaseHit} ${outcome}`;
        }
      } else {
        verdict.classList.add('is-miss');
        vText = `${t.simPhaseMiss} ${outcome}`;
      }
      verdict.textContent = vText;
      card.append(verdict);
    } else if (simulationData && ['blocked', 'pending', 'stopped'].includes(simulationData.status)) {
      const verdict = make('div', 'craft-sim-verdict is-miss', t.simPhaseStopped);
      card.append(verdict);
    }

    return card;
  }

  function renderRevealOfferCards(model, t, { phase = 'verdict' } = {}) {
    const group = make('div', 'craft-sim-reveal-group');
    group.append(make('strong', '', model.offerIndex === 2 ? t.revealOfferEcho : t.revealOfferFirst));
    const options = make('div', 'craft-sim-reveal-options');
    for (const [index, option] of (model.options || []).entries()) {
      const rank = option.priorityRank || 0;
      const isScan = phase === 'before';
      const isRevealPop = phase === 'reveal' && option.selected;
      const card = make('div', 'craft-sim-reveal-option'
        + (option.selected ? ' is-selected' : '')
        + (option.isGuaranteedPool ? ' is-guaranteed' : '')
        + (rank ? ` is-priority-${rank}` : '')
        + (isScan ? ' is-sim-scanning' : '')
        + (isRevealPop ? ' is-sim-chosen-reveal' : ''));
      card.dataset.stagger = String(index);
      const top = make('div', 'craft-sim-reveal-option-top');
      const leftBadges = make('div', 'craft-affix-badges');
      leftBadges.append(sideBadge(option.affixType));
      if (option.isGuaranteedPool) {
        const poolLbl = t.revealPools?.[option.guaranteedPool]
          ? `${t.revealPools[option.guaranteedPool]} · ${t.revealGuaranteed}`
          : t.revealGuaranteed;
        leftBadges.append(make('span', 'craft-status-badge is-available craft-guaranteed-badge', poolLbl));
      }
      if (rank) leftBadges.append(make('span', `craft-reveal-priority-pill is-priority-${rank}`, t.revealPriorityLabels[rank]));
      top.append(leftBadges);
      if (option.selected) top.append(make('span', 'craft-sim-reveal-chosen-pill', `✓ ${t.revealOfferSelected}`));
      card.append(top);
      const optText = pick(option.templates, option.id);
      const textEl = make('div', 'craft-sim-reveal-option-text', optText);
      attachEnHover(textEl, option.templates?.en, optText);
      card.append(textEl);
      if (option.tier != null || option.values?.length) {
        const metaRow = make('div', 'craft-sim-reveal-option-meta');
        if (option.tier != null) {
          const tb = make('span', 'affix-tier', t.tierLabel(option.tier));
          tb.dataset.tierTone = option.tier === 1 ? 'top' : option.tier <= 3 ? 'high' : 'mid';
          metaRow.append(tb);
        }
        if (option.values?.length) metaRow.append(make('small', 'craft-simulation-models', option.values.join(' / ')));
        card.append(metaRow);
      }
      options.append(card);
    }
    group.append(options);
    return group;
  }

  function refreshSimulationStage() {
    const panel = root.querySelector('#craft-simulation-panel');
    if (!panel || !simulationData) return;
    const leftHost = panel.querySelector('#craft-sim-stage-left');
    const summaryHost = panel.querySelector('#craft-sim-summary-box');
    if (!leftHost || !summaryHost) return;
    const t = ui();
    const attempt = getActiveSimulationAttempt();
    const stage = currentSimStage();
    const phase = attempt ? simPlayback.phase : 'idle';
    const diff = attempt ? computeSimulationAttemptDiff(attempt) : null;
    const showBeforeItem = Boolean(
      attempt && (phase === 'before' || stage?.kind === 'roulette' || stage?.kind === 'burn' || stage?.kind === 'prepare_insert')
    );
    const shownItem = attempt
      ? (showBeforeItem ? attempt.before : attempt.after)
      : simulationData.item;

    // 1. Left column: Equipment Card + Reveal 3-choice tray (when applicable) + Playback controls
    const card = renderSimulationEquipCard(shownItem, attempt, diff, phase, t, stage);
    const leftChildren = [card];
    const revealModels = (attempt?.models || []).filter(m => m.type === 'reveal_three_choice' && Array.isArray(m.options));
    const recoveryModels = (attempt?.models || []).filter(m => m.type === 'reveal_recovery');
    if (revealModels.length || recoveryModels.length) {
      const tray = make('div', 'craft-sim-stage-reveal-tray');
      tray.append(make('div', 'craft-sim-stage-reveal-title', t.revealStageTrayTitle));
      for (const m of revealModels) tray.append(renderRevealOfferCards(m, t, { phase }));
      for (const r of recoveryModels) tray.append(make('div', 'craft-sim-recovery-note', `↻ ${r.event}`));
      leftChildren.push(tray);
    }
    const controls = make('div', 'craft-sim-playback-bar');
    controls.id = 'craft-sim-playback-bar';
    if (simPlayback.active && simPlayback.queue.length) {
      const progressText = t.simPlayProgress(simPlayback.queueIndex + 1, simPlayback.queue.length, attempt?.index ?? 0);
      controls.append(make('span', 'craft-sim-play-progress', progressText));
      const isLast = simPlayback.queueIndex >= simPlayback.queue.length - 1;
      const skipBtn = make('button', 'button craft-mini-btn craft-sim-skip-btn', isLast ? t.simSkipToEnd : t.simSkipAnim);
      skipBtn.type = 'button';
      skipBtn.id = 'craft-sim-skip';
      skipBtn.addEventListener('click', skipSimPlayback);
      controls.append(skipBtn);
    } else if (simulationData.attempts?.length) {
      const finalAttempt = simulationData.attempts.at(-1);
      if (attempt && attempt.index !== finalAttempt.index) {
        const replayCur = make('button', 'button craft-mini-btn', t.simReplayCurrent(attempt.index));
        replayCur.type = 'button';
        replayCur.id = 'craft-sim-replay-current';
        replayCur.addEventListener('click', () => {
          simExpandedAttemptIndex = attempt.index;
          syncSimulationAttemptAccordion(panel);
          startSimPlayback([attempt], { totalInBatch: 1 });
        });
        const jumpLatest = make('button', 'button craft-mini-btn', t.simJumpLatest(finalAttempt.index));
        jumpLatest.type = 'button';
        jumpLatest.id = 'craft-sim-jump-latest';
        jumpLatest.addEventListener('click', () => {
          stopSimPlayback();
          simExpandedAttemptIndex = null;
          simPlayback.selectedAttemptIndex = finalAttempt.index;
          simPlayback.phase = 'idle';
          simPlayback.stages = [];
          simPlayback.stageIndex = 0;
          syncSimulationAttemptAccordion(panel);
          refreshSimulationStage();
        });
        controls.append(replayCur, jumpLatest);
      }
      const replayFinal = make('button', 'button craft-mini-btn', t.simReplayFinal);
      replayFinal.type = 'button';
      replayFinal.id = 'craft-sim-replay-final';
      replayFinal.addEventListener('click', () => startSimPlayback([finalAttempt], { totalInBatch: 1 }));
      controls.append(replayFinal);
      if (simulationData.attempts.length > 1) {
        const replayAll = make('button', 'button craft-mini-btn', t.simReplayAll);
        replayAll.type = 'button';
        replayAll.id = 'craft-sim-replay-all';
        replayAll.addEventListener('click', () => startSimPlayback(simulationData.attempts, { totalInBatch: simulationData.attempts.length }));
        controls.append(replayAll);
      }
    }
    if (simPlayback.totalInBatch > simPlayback.queue.length && simPlayback.queue.length > 0 && simPlayback.active) {
      controls.append(make('small', 'craft-sim-compressed-hint', t.simCompressedHint(simPlayback.queue.length, simPlayback.totalInBatch)));
    }
    if (controls.childNodes.length) leftChildren.push(controls);
    leftHost.replaceChildren(...leftChildren);

    if (canAnimateDom() && stage) {
      if (stage.kind === 'roulette') {
        startRouletteHopping(card, stage, attempt);
      } else if (stage.kind === 'burn') {
        globalThis.requestAnimationFrame(() => {
          for (const slot of (card.querySelectorAll?.('.craft-fx-burn-slot') || [])) {
            slot.classList.add('is-burning');
          }
        });
      } else if (stage.kind === 'insert') {
        globalThis.requestAnimationFrame(() => {
          for (const slot of (card.querySelectorAll?.('.craft-fx-insert-slot') || [])) {
            slot.dataset.open = 'true';
          }
        });
      }
    }

    // 2. Right column summary & progressive material totals
    const matState = computeMaterialsUpTo(simulationData, attempt);
    const summaryLine = make('p', 'craft-counts-line craft-sim-summary-line', t.simRunSummary(matState.count, matState.bases));
    const materials = make('div', 'craft-simulation-materials');
    materials.append(make('strong', '', t.simMaterials));
    for (const material of matState.list) {
      const pill = make('span', 'craft-material-pill');
      pill.append(makeMaterialIcon(material, 'xs'), make('span', '', `${pick(material.names, material.id)} ×${material.quantity}`));
      materials.append(pill);
    }
    if (!matState.list.length) materials.append(make('span', 'craft-empty-hint', '—'));
    summaryHost.replaceChildren(summaryLine, materials);

    // 3. Highlight active attempt card in right column log without rebuilding list
    for (const el of panel.querySelectorAll('.craft-simulation-attempt')) {
      el.classList.toggle('is-active', Boolean(attempt && Number(el.dataset.attemptIndex) === attempt.index));
    }
  }

  function syncSimulationAttemptAccordion(panel) {
    if (!panel) return;
    const rows = panel.querySelectorAll('.craft-simulation-attempt');
    for (const row of rows) {
      const idx = Number(row.dataset.attemptIndex);
      const shouldOpen = simExpandedAttemptIndex === idx;
      row.classList.toggle('is-expanded', shouldOpen);
      const slot = row._collapseSlot;
      const host = row._previewHost;
      if (!slot || !host) continue;
      const prevTimer = simCollapseTimers.get(idx);
      if (shouldOpen) {
        if (prevTimer) { clearTimeout(prevTimer); simCollapseTimers.delete(idx); }
        const attempt = row._attempt;
        const diff = row._diff;
        if (!host.childElementCount && attempt?.after) {
          const cardPreview = make('div', 'craft-sim-attempt-card-preview');
          cardPreview.append(renderSnapshotMiniCard(attempt.after, {
            role: 'after',
            cornerLabel: `#${attempt.index}`,
            addedIds: diff.addedIds,
            changedAfterIds: new Set([...diff.fracturedIds, ...diff.rerolledIds, ...diff.transformedIds]),
          }));
          host.replaceChildren(cardPreview);
        } else if (host.firstChild?.classList && !host.firstChild.classList.contains('craft-sim-attempt-card-preview')) {
          host.firstChild.classList.add('craft-sim-attempt-card-preview');
        }
        slot.dataset.open = 'true';
      } else {
        slot.dataset.open = 'false';
        if (host.firstChild?.classList) {
          host.firstChild.classList.remove('craft-sim-attempt-card-preview');
        }
        if (prevTimer) clearTimeout(prevTimer);
        if (canAnimateDom()) {
          const timer = setTimeout(() => {
            simCollapseTimers.delete(idx);
            if (slot.dataset.open === 'false') host.replaceChildren();
          }, 320);
          simCollapseTimers.set(idx, timer);
        } else {
          host.replaceChildren();
        }
      }
    }
  }

  function selectSimulationAttempt(attempt) {
    if (!attempt) return;
    stopSimPlayback();
    simExpandedAttemptIndex = simExpandedAttemptIndex === attempt.index ? null : attempt.index;
    simPlayback.selectedAttemptIndex = attempt.index;
    simPlayback.phase = 'idle';
    simPlayback.stages = [];
    simPlayback.stageIndex = 0;
    const panel = root.querySelector('#craft-simulation-panel');
    syncSimulationAttemptAccordion(panel);
    refreshSimulationStage();
  }

  function renderSimulationPanel() {
    const modal = root.querySelector('#craft-simulation-modal');
    const panel = root.querySelector('#craft-simulation-panel');
    if (!panel) return;
    if (modal) modal.hidden = !simulationData;
    panel.hidden = !simulationData;
    if (!simulationData) {
      stopSimPlayback();
      panel.replaceChildren();
      return;
    }
    const t = ui();
    const title = make('h3', 'craft-panel-heading', t.simHeading);
    const heading = make('div', 'craft-simulation-heading');
    const badgeStatus = simulationData.target?.anyOutcome && simulationData.status === 'complete'
      ? 'available'
      : simulationData.status;
    const badgeText = simulationData.status === 'complete'
      ? (simulationData.target?.anyOutcome ? t.simStepBadge(simulationData.attemptCount, 'single_roll') : t.simHit)
      : ['blocked', 'pending', 'stopped'].includes(simulationData.status) ? t.simBlocked : t.simMiss;
    heading.append(title, make('span', `craft-status-badge is-${badgeStatus}`, badgeText));
    const close = make('button', 'button craft-mini-btn', t.simClose);
    close.type = 'button';
    close.id = 'craft-sim-close';
    close.disabled = simulationCommitting;
    close.addEventListener('click', closeSimulationModal);
    heading.append(close);

    // Two-column modal stage: Left = PoE2 Equip Card + playback bar; Right = summary/materials + interactive attempt log with full item cards
    const stageGrid = make('div', 'craft-sim-stage-grid');
    const leftHost = make('div', 'craft-sim-stage-left');
    leftHost.id = 'craft-sim-stage-left';
    const rightCol = make('div', 'craft-sim-stage-right');
    const summaryBox = make('div', 'craft-sim-summary-box');
    summaryBox.id = 'craft-sim-summary-box';

    const logWrap = make('div', 'craft-sim-log-wrap');
    const logHead = make('div', 'craft-sim-log-head');
    logHead.append(make('strong', '', t.simAttemptsHeading));
    if (simulationData.attempts?.length) logHead.append(make('small', 'craft-muted-note', t.simAttemptsHint));
    const log = make('div', 'craft-simulation-attempts');
    for (const attempt of (simulationData.attempts || []).slice(-20)) {
      const diff = computeSimulationAttemptDiff(attempt);
      const completedClass = attempt.targetHit
        ? (simulationData.target?.anyOutcome ? ' is-complete' : ' is-hit')
        : '';
      const row = make('article', 'craft-simulation-attempt' + completedClass);
      row.dataset.attemptIndex = String(attempt.index);
      row._attempt = attempt;
      row._diff = diff;
      const topRow = make('div', 'craft-sim-attempt-top');
      topRow.append(make('strong', '', `#${attempt.index} · ${attempt.targetHit
        ? (simulationData.target?.anyOutcome ? t.simStepBadge(1, 'single_roll') : t.simHit)
        : t.simMiss}`));
      const probTxt = formatAttemptProbText(attempt, t);
      if (probTxt) topRow.append(make('small', 'craft-simulation-models', probTxt));
      const replayRowBtn = make('button', 'button craft-mini-btn craft-sim-row-replay', `▶ ${t.simReplayRowBtn}`);
      replayRowBtn.type = 'button';
      replayRowBtn.addEventListener('click', event => {
        event.stopPropagation();
        simExpandedAttemptIndex = attempt.index;
        syncSimulationAttemptAccordion(panel);
        startSimPlayback([attempt], { totalInBatch: 1 });
      });
      topRow.append(replayRowBtn);
      row.append(topRow);

      const changes = make('div', 'craft-simulation-attempt-diff');
      for (const m of diff.fractured) {
        changes.append(make('span', 'craft-diff-line is-fractured', `✦ ${t.simDiffFractured}：${m.tier ? `T${m.tier} ` : ''}${modLineText(m)}`));
      }
      for (const m of diff.removed) {
        changes.append(make('span', 'craft-diff-line is-removed', `− ${t.simDiffRemoved}：${m.tier ? `T${m.tier} ` : ''}${modLineText(m)}`));
      }
      for (const m of diff.added) {
        changes.append(make('span', 'craft-diff-line is-added', `+ ${t.simDiffAdded}：${m.tier ? `T${m.tier} ` : ''}${modLineText(m)}`));
      }
      for (const x of diff.rerolled) {
        changes.append(make('span', 'craft-diff-line is-changed', `~ ${t.simDiffRerolled}：${x.after.tier ? `T${x.after.tier} ` : ''}${modLineText(x.after)}`));
      }
      for (const x of diff.transformed) {
        changes.append(make('span', 'craft-diff-line is-changed', `~ ${t.simDiffTransformed}：${x.after.tier ? `T${x.after.tier} ` : ''}${modLineText(x.after)}`));
      }
      for (const s of diff.stateChanges) {
        const fv = v => (s.field === 'rarity' ? (t.rarity?.[v] || String(v)) : typeof v === 'boolean' ? (v ? '✓' : '—') : String(v ?? '—'));
        changes.append(make('span', 'craft-diff-line is-changed', t.simStateChanged(s.field, fv(s.after))));
      }
      if (!changes.childNodes.length) changes.append(make('span', 'craft-empty-hint', '—'));
      row.append(changes);

      for (const model of attempt.models || []) {
        if (model.type === 'reveal_three_choice' && Array.isArray(model.options)) {
          row.append(renderRevealOfferCards(model, t, { phase: 'verdict' }));
        } else if (model.type === 'reveal_recovery') {
          row.append(make('small', 'craft-sim-recovery-note', `↻ ${model.event}`));
        }
      }

      const collapseSlot = make('div', 'craft-motion-collapse craft-sim-attempt-collapse');
      collapseSlot.dataset.open = 'false';
      const collapseInner = make('div', 'craft-motion-collapse-inner');
      const previewHost = make('div', 'craft-sim-attempt-preview-host');
      collapseInner.append(previewHost);
      collapseSlot.append(collapseInner);
      row._collapseSlot = collapseSlot;
      row._previewHost = previewHost;
      row.append(collapseSlot);

      row.addEventListener('click', () => selectSimulationAttempt(attempt));
      log.append(row);
    }
    logWrap.append(logHead, log);
    rightCol.append(summaryBox, logWrap);
    stageGrid.append(leftHost, rightCol);

    // Footer action bar: continue/reroll on left; cancel & confirm-as-next-step on right
    const footer = make('div', 'craft-sim-modal-footer');
    const footerLeft = make('div', 'craft-sim-footer-left');
    const footerRight = make('div', 'craft-sim-footer-right');

    const isFreeMode = Boolean(simulationData.target?.anyOutcome);
    if (isFreeMode && !simulationBusy && !simulationCommitting) {
      const rerollBtn = make('button', 'button craft-sim-reroll-btn', t.simRerollFreeBtn);
      rerollBtn.type = 'button';
      rerollBtn.id = 'craft-sim-reroll-free';
      rerollBtn.addEventListener('click', () => startSimulationFromCurrent({ freeRoll: true }));
      footerLeft.append(rerollBtn);
    } else if (simulationData.status === 'ready' && !simulationBusy && !simulationCommitting) {
      const limitLabel = make('label', 'craft-simulation-limit-label');
      limitLabel.append(make('span', '', t.simLimitLabel));
      const limit = make('input');
      limit.id = 'craft-sim-limit'; limit.type = 'number'; limit.min = '1'; limit.max = '500'; limit.value = '100';
      limitLabel.append(limit);
      const run = make('button', 'button', t.simRunBtn);
      run.type = 'button';
      run.addEventListener('click', () => runSimulationBatch(Number(limit.value) || 100));
      footerLeft.append(limitLabel, run);
    }

    const cancelBtn = make('button', 'button', t.simCancelBtn);
    cancelBtn.type = 'button';
    cancelBtn.id = 'craft-sim-cancel';
    cancelBtn.disabled = simulationCommitting;
    cancelBtn.addEventListener('click', closeSimulationModal);

    const canCommit = !simulationBusy && !simulationCommitting
      && (simulationData.attemptCount || 0) > 0
      && (simulationData.status === 'complete' || !simulationData.resetOnMiss);
    const confirmBtn = make('button', 'button primary craft-sim-confirm-btn', simulationCommitting ? t.simConfirmingBtn : t.simConfirmBtn);
    confirmBtn.type = 'button';
    confirmBtn.id = 'craft-sim-confirm';
    confirmBtn.disabled = !canCommit;
    confirmBtn.addEventListener('click', commitSimulationToPlan);

    footerRight.append(cancelBtn, confirmBtn);
    footer.append(footerLeft, footerRight);

    panel.replaceChildren(heading, stageGrid,
      simulationData.reason ? make('p', 'craft-preview-reason is-' + simulationData.status, simulationData.reason) : '', footer);
    syncSimulationAttemptAccordion(panel);
    refreshSimulationStage();
  }

  async function refreshHistory({ followCursor = true } = {}) {
    if (!plan) return;
    const seq = ++historySeq;
    try {
      const first = await craftCall('history', { ...tokenPayload(), offset: 0, limit: 100 });
      if (seq !== historySeq) return;
      const allFrames = [...(first.frames || [])];
      let total = first.total ?? allFrames.length;
      let nextOff = allFrames.length;
      while (nextOff < total && (first.frames?.length || 0) > 0) {
        const nextPage = await craftCall('history', { ...tokenPayload(), offset: nextOff, limit: 100 });
        if (seq !== historySeq) return;
        const batch = nextPage.frames || [];
        if (!batch.length) break;
        allFrames.push(...batch);
        total = nextPage.total ?? allFrames.length;
        nextOff += batch.length;
      }
      historyData = { ...first, total, frames: allFrames };
      historyAllFrames = allFrames;
      const maxOffset = Math.floor(Math.max(0, allFrames.length - 1) / HISTORY_PAGE_SIZE) * HISTORY_PAGE_SIZE;
      if (followCursor) {
        const cursorIdx = Number.isInteger(first.cursor) ? first.cursor : Math.max(0, allFrames.length - 1);
        historyOffset = Math.min(maxOffset, Math.floor(Math.max(0, cursorIdx) / HISTORY_PAGE_SIZE) * HISTORY_PAGE_SIZE);
      } else {
        historyOffset = Math.max(0, Math.min(maxOffset, historyOffset));
      }
      if (!allFrames.some(f => f.snapshotId === compareFromId)) compareFromId = allFrames[0]?.snapshotId || '';
      if (!allFrames.some(f => f.snapshotId === compareToId)) compareToId = first.snapshotId || allFrames.at(-1)?.snapshotId || '';
      renderHistoryPanel();
    } catch (error) {
      if (seq !== historySeq) return;
      if (error?.status === 409 && plan?.planId) await resumePlanById(plan.planId);
      else setLocalNotice(error?.message || '读取历史时间线失败', 'error');
    }
  }

  async function runCompare(fromId = compareFromId, toId = compareToId) {
    if (!plan || !fromId || !toId) return;
    compareFromId = fromId;
    compareToId = toId;
    compareData = null;
    const seq = ++compareSeq;
    renderHistoryPanel();
    try {
      const res = await craftCall('compare', {
        ...tokenPayload(),
        fromSnapshotId: fromId,
        toSnapshotId: toId,
      });
      if (seq !== compareSeq) return;
      compareData = res;
      renderHistoryPanel();
    } catch (error) {
      if (seq !== compareSeq) return;
      if (error?.status === 409 && plan?.planId) await resumePlanById(plan.planId);
      else setLocalNotice(error?.message || '对比快照失败', 'error');
    }
  }

  function stepActionName(step) {
    if (!step) return '—';
    const act = actionsData?.actions?.find(a => a.id === step.actionId) || allActionsById.get(step.actionId);
    const namesMap = step.materialUse?.names ?? act?.names;
    const fallback = step.actionId === 'Reveal_Desecrated' ? ui().revealAffix : (step.actionId || '—');
    return pick(namesMap, fallback);
  }

  function formatStateVal(field, val, t) {
    if (field === 'rarity') return t.rarity?.[val] || String(val);
    if (typeof val === 'boolean') return val ? '✓' : '—';
    if (Array.isArray(val)) return String(val.length);
    return val == null ? '—' : String(val);
  }

  function formatStepOddsBadge(step, t) {
    const path = step?.pathChance;
    if (path) return path.probability == null ? { text: t.prob.goalPending, tone: 'pending' }
      : path.status === 'estimated' ? { text: '≈ ' + formatPct(path.probability), tone: 'weight' }
        : { text: formatPct(path.probability), tone: 'known' };
    const events = step?.probability?.events || [];
    for (const ev of events) {
      if ((ev.model === 'uniform_choice' || ev.model === 'uniform_subset_without_replacement')
        && ev.status === 'known' && Number.isFinite(ev.numerator) && Number.isFinite(ev.denominator) && Number.isFinite(ev.probability)) {
        return { text: `${ev.numerator}/${ev.denominator} (${formatPct(ev.probability)})`, tone: 'known' };
      }
      if (ev.model === 'directed' && ev.status === 'known') {
        return { text: t.probKnownTag, tone: 'known' };
      }
      if (ev.model === 'weight_share' && Number.isFinite(ev.weightShare)) {
        return { text: t.probWeightTag(formatPct(ev.weightShare)), tone: 'weight' };
      }
      if (ev.model === 'uniform_choice' && ev.candidateIds?.length) {
        return { text: `1/${ev.candidateIds.length} (${formatPct(1 / ev.candidateIds.length)})`, tone: 'known' };
      }
      if (ev.status === 'pending') {
        return { text: t.prob.goalPending, tone: 'pending' };
      }
    }
    return null;
  }

  function extractDiffSets(changes = null, step = null) {
    const removedList = changes?.removed || step?.removed || [];
    const addedList = changes?.added || step?.added || [];
    const modifiedList = changes?.modified || step?.changed || [];
    const statesList = changes?.states || [];
    return {
      removedIds: new Set(removedList.map(m => m.instanceId).filter(Boolean)),
      addedIds: new Set(addedList.map(m => m.instanceId).filter(Boolean)),
      changedBeforeIds: new Set(modifiedList.map(m => m.before?.instanceId || m.instanceId).filter(Boolean)),
      changedAfterIds: new Set(modifiedList.map(m => m.after?.instanceId || m.instanceId).filter(Boolean)),
      changedFields: new Set(statesList.map(s => s.field).filter(Boolean)),
    };
  }

  function renderSnapshotMiniCard(item, opts = {}) {
    const t = ui();
    const {
      role = 'initial',
      cornerLabel = '',
      removedIds = new Set(),
      addedIds = new Set(),
      changedBeforeIds = new Set(),
      changedAfterIds = new Set(),
      changedFields = new Set(),
    } = opts;

    const card = make('div', `craft-mini-card is-${role}`);
    if (!item) {
      card.classList.add('is-empty');
      card.textContent = '—';
      return card;
    }
    card.dataset.rarity = item.rarity || 'normal';

    const displayMeta = getItemDisplayMeta(item);
    const prefixes = (item.affixes || []).filter(m => m.affixType === 'prefix');
    const suffixes = (item.affixes || []).filter(m => m.affixType === 'suffix');

    const head = make('div', 'craft-mini-card-head');
    const art = makeArtThumb([displayMeta?.title, item.baseName], (item.slug || '◇').slice(0, 1));
    art.classList.add('craft-mini-art');
    const headMain = make('div', 'craft-mini-head-main');

    const titleRow = make('div', 'craft-mini-title-row');
    if (cornerLabel) titleRow.append(make('span', `craft-mini-role-tag is-${role}`, cornerLabel));
    const titleLabel = displayMeta?.names
      ? pick(displayMeta.names, displayMeta.title || item.baseName)
      : localizedBaseTitle(item.baseName);
    const titleEl = make('strong', 'craft-mini-title', titleLabel);
    attachEnHover(titleEl, displayMeta?.names?.en || displayMeta?.title || item.baseName, titleLabel);
    titleRow.append(titleEl);
    const rarChanged = role === 'after' && changedFields.has('rarity');
    titleRow.append(make('span', `craft-rarity-pill is-${item.rarity || 'normal'}${rarChanged ? ' is-state-changed' : ''}`, t.rarity[item.rarity] || item.rarity));
    headMain.append(titleRow);

    const submeta = make('div', 'craft-mini-submeta');
    if (item.itemLevel) {
      submeta.append(make('span', `craft-meta-pill${role === 'after' && changedFields.has('itemLevel') ? ' is-state-changed' : ''}`, `iLvl ${item.itemLevel}`));
    }
    submeta.append(make('span', 'craft-meta-pill', `${t.timeline.prefixShort(prefixes.length)} · ${t.timeline.suffixShort(suffixes.length)}`));
    if (item.quality) {
      submeta.append(make('span', `craft-meta-pill${role === 'after' && changedFields.has('quality') ? ' is-state-changed' : ''}`, `Q${item.quality}%`));
    }
    const socketsBadge = formatSocketsBadge(item.sockets);
    if (socketsBadge) {
      submeta.append(make('span', `craft-meta-pill${role === 'after' && changedFields.has('sockets') ? ' is-state-changed' : ''}`, socketsBadge));
    }
    for (const [k, label] of Object.entries({
      corrupted: t.itemFlags.corrupted,
      destroyed: t.itemFlags.destroyed,
      fractured: t.itemFlags.fractured,
      mirrored: t.itemFlags.mirrored,
      sanctified: t.itemFlags.sanctified,
      unidentified: t.itemFlags.unidentified,
    })) {
      if (item[k]) {
        const flagChanged = role === 'after' && changedFields.has(k);
        submeta.append(make('span', `craft-flag-pill is-${k}${flagChanged ? ' is-state-changed' : ''}`, label));
      }
    }
    headMain.append(submeta);
    head.append(art, headMain);
    card.append(head);

    const modsWrap = make('div', 'craft-mini-mods');
    const renderMiniModRow = (mod, isImplicit = false) => {
      const id = mod.instanceId;
      const isRemoved = role === 'before' && removedIds.has(id);
      const isAdded = role === 'after' && addedIds.has(id);
      const isChangedBefore = role === 'before' && changedBeforeIds.has(id);
      const isChangedAfter = role === 'after' && changedAfterIds.has(id);
      const diffCls = isRemoved ? ' is-diff-removed'
        : isAdded ? ' is-diff-added'
          : (isChangedBefore || isChangedAfter) ? ' is-diff-changed'
            : ' is-unchanged';
      const stateCls = (mod.fractured ? ' is-fractured' : '')
        + (mod.desecrated && !mod.unrevealed ? ' is-desecrated' : '')
        + (mod.unrevealed ? ' is-unrevealed' : '');
      const row = make('div', 'craft-mini-mod' + diffCls + stateCls);
      const badges = make('div', 'craft-mini-mod-top');
      const leftBadges = make('div', 'craft-affix-badges');
      if (isRemoved) leftBadges.append(make('span', 'craft-mini-diff-tag is-removed', `− ${t.timeline.diffRemovedTag}`));
      else if (isAdded) leftBadges.append(make('span', 'craft-mini-diff-tag is-added', `+ ${t.timeline.diffAddedTag}`));
      else if (isChangedBefore) leftBadges.append(make('span', 'craft-mini-diff-tag is-changed', `~ ${t.timeline.diffBeforeTag}`));
      else if (isChangedAfter) leftBadges.append(make('span', 'craft-mini-diff-tag is-changed', `~ ${t.timeline.diffAfterTag}`));

      if (mod.tier != null) {
        const tb = make('span', 'affix-tier', t.tierLabel(mod.tier));
        tb.dataset.tierTone = mod.tier === 1 ? 'top' : mod.tier <= 3 ? 'high' : 'mid';
        leftBadges.append(tb);
      } else if (!isImplicit && mod.origin?.actionId && !mod.unrevealed && !mod.mark) {
        const tb = make('span', 'affix-tier', t.tierLabel(null));
        tb.dataset.tierTone = 'top';
        leftBadges.append(tb);
      }
      const modLevel = mod.level ?? mod.ilvlReq;
      if (Number.isFinite(modLevel) && modLevel > 1) {
        leftBadges.append(make('span', 'affix-level-pill', `L${modLevel}`));
      }
      if (mod.pool && mod.pool !== 'normal' && mod.pool !== 'base_implicit' && mod.pool !== 'unrevealed') {
        leftBadges.append(make('span', `affix-tag is-pool-${mod.pool}`, t.poolLabels?.[mod.pool] || mod.pool));
      }
      if (mod.fractured) leftBadges.append(make('span', 'affix-tag is-fractured', t.itemFlags.fractured));
      if (mod.desecrated && !mod.unrevealed) leftBadges.append(make('span', 'affix-tag is-desecrated', t.itemFlags.desecrated));
      if (mod.unrevealed) leftBadges.append(make('span', 'affix-tag is-unrevealed', t.itemFlags.unrevealed));
      if (mod.mark) leftBadges.append(make('span', 'affix-tag is-mark', t.itemFlags.mark));
      if (mod.crafted) leftBadges.append(make('span', 'affix-tag is-crafted', t.itemFlags.crafted));

      badges.append(leftBadges);
      if (mod.ranges?.length) {
        const rTxt = mod.ranges.map(([a, b]) => (a === b ? `${a}` : `${a}–${b}`)).join(' / ');
        badges.append(make('span', 'craft-mini-range', `(${rTxt})`));
      }
      row.append(badges);

      const modLines = pickLines(mod.linesByLang, mod.lines, mod.text);
      const enLines = mod.linesByLang?.en || mod.lines || [];
      const textStr = modLines.length ? modLines.join(' / ') : (mod.values?.length ? `[${mod.values.join(', ')}]` : mod.instanceId);
      const textEl = make('div', 'craft-mini-mod-text', textStr);
      if (enLines.length) attachEnHover(textEl, enLines.join(' / '), textStr);
      row.append(textEl);
      return row;
    };

    const appendSection = (heading, mods, isImplicit = false) => {
      if (!mods?.length) return;
      const sec = make('div', 'craft-mini-section');
      sec.append(make('div', 'craft-mini-sec-head', heading));
      for (const m of mods) sec.append(renderMiniModRow(m, isImplicit));
      modsWrap.append(sec);
    };

    appendSection(t.implicitHeading, item.implicits, true);
    appendSection(`${t.prefixHeading} (${prefixes.length})`, prefixes, false);
    appendSection(`${t.suffixHeading} (${suffixes.length})`, suffixes, false);
    appendSection(t.otherHeading, item.supplemental, true);
    if (!prefixes.length && !suffixes.length) {
      modsWrap.append(make('div', 'craft-mini-empty', t.timeline.noAffixes));
    }

    card.append(modsWrap);
    return card;
  }

  function renderStepActionHub(step, stepIndex, t) {
    const hub = make('div', 'craft-step-action-hub');
    hub.append(make('span', 'craft-step-hub-index', t.stepLabel(stepIndex)));

    const primaryMat = step?.materialUse || allActionsById.get(step?.actionId) || { id: step?.actionId, names: { en: step?.actionId } };
    const matCat = materialCategory(primaryMat);
    const matWrap = make('div', 'craft-step-hub-material');
    matWrap.append(makeMaterialIcon(primaryMat, 'lg'));
    const actName = make('strong', 'craft-step-hub-name', stepActionName(step));
    attachEnHover(actName, primaryMat.names?.en || step?.actionId, actName.textContent);
    matWrap.append(actName, make('span', 'craft-cat-badge is-' + matCat, t.catLabels[matCat] || matCat));
    hub.append(matWrap);

    if (step?.omens?.length) {
      const omensWrap = make('div', 'craft-step-hub-omens');
      for (const omen of step.omens) {
        const pill = make('span', 'craft-step-hub-omen-pill');
        const labelText = `+ ${pick(omen.names, omen.id)}`;
        pill.append(makeMaterialIcon(omen, 'xs'), make('span', '', labelText));
        attachEnHover(pill, omen.names?.en || omen.id, labelText);
        omensWrap.append(pill);
      }
      hub.append(omensWrap);
    }

    const arrow = make('div', 'craft-step-hub-arrow');
    arrow.setAttribute('aria-hidden', 'true');
    arrow.append(make('span', '', ''));
    hub.append(arrow);

    if (step?.simulation) {
      const sim = step.simulation;
      const simBadge = make('span', 'craft-step-hub-sim-badge', t.simStepBadge(sim.attemptCount, sim.mode));
      hub.append(simBadge);
      if ((sim.baseUnitsUsed || 1) > 1) {
        hub.append(make('span', 'craft-step-hub-sim-base', t.simBaseUsedBadge(sim.baseUnitsUsed)));
      }
    }

    if (step?.materials?.length) {
      const matsWrap = make('div', 'craft-step-hub-sim-mats');
      for (const m of step.materials) {
        const pill = make('span', 'craft-material-pill');
        pill.append(makeMaterialIcon(m, 'xs'), make('span', '', `${pick(m.names, m.id)} ×${m.quantity}`));
        matsWrap.append(pill);
      }
      hub.append(matsWrap);
      const estimate = materialDivineEstimate(step.materials);
      const costText = estimate.pricedCount
        ? estimate.complete
          ? ui().prices.stepValue(formatDivineAmount(estimate.total))
          : ui().prices.stepSubtotal(formatDivineAmount(estimate.total), estimate.unpricedIds.length)
        : ui().prices.stepMissing;
      hub.append(make('span', 'craft-step-cost' + (estimate.complete ? '' : ' is-partial'), costText));
    }

    const odds = formatStepOddsBadge(step, t);
    if (odds) {
      hub.append(make('span', `craft-step-hub-odds is-${odds.tone}`, odds.text));
    }

    if (step?.changes?.states?.length) {
      const stWrap = make('div', 'craft-step-hub-states');
      for (const st of step.changes.states) {
        const fLabel = t.timeline.stateFields[st.field] || st.field;
        stWrap.append(make('span', 'craft-state-diff-pill', `${fLabel}: ${formatStateVal(st.field, st.before, t)} → ${formatStateVal(st.field, st.after, t)}`));
      }
      hub.append(stWrap);
    }

    return hub;
  }

  function renderHistoryPanel() {
    const panel = root.querySelector('#craft-history-panel');
    if (!panel) return;
    const t = ui();
    if (!plan) {
      panel.hidden = true;
      panel.replaceChildren();
      return;
    }
    panel.hidden = false;
    panel.open = historyOpen;
    const summary = make('summary', 'craft-history-summary');
    summary.append(
      make('span', '', `${t.timeline.heading} · ${t.stepLabel(plan.stepCount ?? 0)}`),
      make('span', 'craft-history-summary-hint', t.timeline.linearHint)
    );
    if (!historyOpen) {
      panel.replaceChildren(summary);
      return;
    }

    const body = make('div', 'craft-history-body');
    const allFrames = historyAllFrames.length ? historyAllFrames : (historyData?.frames || []);
    const frameLabel = f => {
      if (!f) return '—';
      return f.index === 0
        ? `0 · ${t.timeline.initialFrame}`
        : `${f.index} · ${stepActionName(f.step)}`;
    };
    const toolbar = make('div', 'craft-history-toolbar');
    toolbar.append(smallButton(t.timeline.refresh, 'craft-history-refresh', () => refreshHistory({ followCursor: false })));

    if (allFrames.length) {
      const cmpWrap = make('div', 'craft-compare-controls');
      const fromSel = make('select', 'craft-compare-select');
      fromSel.id = 'craft-compare-from';
      fromSel.setAttribute('aria-label', t.timeline.compareFrom);
      const toSel = make('select', 'craft-compare-select');
      toSel.id = 'craft-compare-to';
      toSel.setAttribute('aria-label', t.timeline.compareTo);
      for (const f of allFrames) {
        const o1 = make('option', '', frameLabel(f));
        o1.value = f.snapshotId;
        const o2 = make('option', '', frameLabel(f));
        o2.value = f.snapshotId;
        fromSel.append(o1);
        toSel.append(o2);
      }
      if (!allFrames.some(f => f.snapshotId === compareFromId)) compareFromId = allFrames[0].snapshotId;
      if (!allFrames.some(f => f.snapshotId === compareToId)) compareToId = historyData?.snapshotId || allFrames.at(-1).snapshotId;
      fromSel.value = compareFromId;
      toSel.value = compareToId;
      const invalidateCompareSelection = () => {
        compareSeq++;
        compareData = null;
        renderHistoryPanel();
      };
      fromSel.addEventListener('change', () => {
        compareFromId = fromSel.value;
        invalidateCompareSelection();
      });
      toSel.addEventListener('change', () => {
        compareToId = toSel.value;
        invalidateCompareSelection();
      });

      const cmpBtn = make('button', 'button craft-mini-btn primary', t.timeline.compareBtn);
      cmpBtn.id = 'craft-compare-btn';
      cmpBtn.type = 'button';
      cmpBtn.addEventListener('click', () => runCompare(fromSel.value, toSel.value));
      cmpWrap.append(
        make('span', 'craft-counts-line', t.timeline.compareFrom),
        fromSel,
        make('span', 'craft-counts-line', t.timeline.compareTo),
        toSel,
        cmpBtn
      );
      toolbar.append(cmpWrap);
    }
    body.append(toolbar);

    if (!historyData) {
      body.append(make('p', 'craft-empty-hint', t.loading));
    } else if (!allFrames.length) {
      body.append(make('p', 'craft-empty-hint', t.timeline.empty));
    } else {
      const maxOffset = Math.floor(Math.max(0, allFrames.length - 1) / HISTORY_PAGE_SIZE) * HISTORY_PAGE_SIZE;
      const safeOffset = Math.max(0, Math.min(maxOffset, historyOffset));
      const pageFrames = allFrames.slice(safeOffset, safeOffset + HISTORY_PAGE_SIZE);
      const list = make('div', 'craft-history-list');
      for (const [idx, frame] of pageFrames.entries()) {
        const isInitial = frame.index === 0;
        const row = make('div', 'craft-history-frame'
          + (isInitial ? ' is-initial' : ' is-step-card')
          + (frame.isCurrent ? ' is-current' : '')
          + (frame.isRedo ? ' is-redo' : ''));
        const top = make('div', 'craft-history-frame-top');
        const title = isInitial
          ? `0 · ${t.timeline.initialFrame}`
          : `${t.stepLabel(frame.index)} · ${stepActionName(frame.step)}`;
        top.append(make('strong', '', title));
        const tags = make('div', 'craft-affix-badges');
        if (frame.isCurrent) tags.append(make('span', 'craft-status-badge is-available', t.timeline.currentTag));
        if (frame.isRedo) tags.append(make('span', 'craft-status-badge is-pending', t.timeline.redoTag));
        if (frame.step?.omens?.length) {
          tags.append(make('span', 'craft-cap-pill', frame.step.omens.map(o => pick(o.names, o.id)).join(' + ')));
        }
        if (frame.index > 0) {
          tags.append(smallButton(t.timeline.quickCompareInitial, 'craft-quick-compare', () => runCompare(allFrames[0].snapshotId, frame.snapshotId)));
        }
        top.append(tags);
        row.append(top);

        if (isInitial) {
          row.append(renderSnapshotMiniCard(frame.item, {
            role: 'initial',
            cornerLabel: t.timeline.initialFrame,
          }));
        } else {
          appendPathChance(row, frame.step?.pathChance);
          const beforeFrame = allFrames[frame.index - 1];
          const diffSets = extractDiffSets(frame.step?.changes, frame.step);
          const stage = make('div', 'craft-step-compare-stage');
          const beforeLabel = `${t.timeline.beforeState} · ${beforeFrame?.index === 0 ? t.timeline.initialFrame : t.stepLabel(beforeFrame?.index ?? frame.index - 1)}`;
          const afterLabel = `${t.timeline.afterState} · ${t.stepLabel(frame.index)}`;
          stage.append(
            renderSnapshotMiniCard(beforeFrame?.item, {
              role: 'before',
              cornerLabel: beforeLabel,
              removedIds: diffSets.removedIds,
              changedBeforeIds: diffSets.changedBeforeIds,
            }),
            renderStepActionHub(frame.step, frame.index, t),
            renderSnapshotMiniCard(frame.item, {
              role: 'after',
              cornerLabel: afterLabel,
              addedIds: diffSets.addedIds,
              changedAfterIds: diffSets.changedAfterIds,
              changedFields: diffSets.changedFields,
            })
          );
          row.append(stage);
        }

        list.append(row);
        if (idx < pageFrames.length - 1) {
          const conn = make('div', 'craft-timeline-connector');
          conn.setAttribute('aria-hidden', 'true');
          conn.append(make('span', '', '↓'));
          list.append(conn);
        }
      }
      body.append(list);

      if (allFrames.length > HISTORY_PAGE_SIZE) {
        const curIdx = allFrames.findIndex(f => f.isCurrent);
        const pager = make('div', 'craft-pagination craft-history-pager');
        const prevBtn = smallButton(t.prevPage, 'craft-history-prev', () => {
          historyOffset = Math.max(0, safeOffset - HISTORY_PAGE_SIZE);
          renderHistoryPanel();
        });
        prevBtn.disabled = safeOffset <= 0;
        const nextBtn = smallButton(t.nextPage, 'craft-history-next', () => {
          historyOffset = Math.min(maxOffset, safeOffset + HISTORY_PAGE_SIZE);
          renderHistoryPanel();
        });
        nextBtn.disabled = safeOffset + HISTORY_PAGE_SIZE >= allFrames.length;
        const jumpBtn = smallButton(t.timeline.jumpCurrent, 'craft-history-jump-current', () => {
          if (curIdx >= 0) {
            historyOffset = Math.floor(curIdx / HISTORY_PAGE_SIZE) * HISTORY_PAGE_SIZE;
            renderHistoryPanel();
          }
        });
        jumpBtn.disabled = curIdx < 0 || (curIdx >= safeOffset && curIdx < safeOffset + HISTORY_PAGE_SIZE);
        const endIdx = safeOffset + pageFrames.length - 1;
        const rightBtns = make('div', 'craft-affix-badges');
        rightBtns.append(jumpBtn, nextBtn);
        pager.append(prevBtn, make('span', '', t.timeline.pageInfo(safeOffset, endIdx, allFrames.length)), rightBtns);
        body.append(pager);
      }
    }

    if (compareData) {
      const cmpBox = make('div', 'craft-compare-result');
      cmpBox.id = 'craft-compare-result';
      const head = make('div', 'craft-compare-head');
      const fromF = allFrames.find(f => f.snapshotId === compareData.fromSnapshotId);
      const toF = allFrames.find(f => f.snapshotId === compareData.toSnapshotId);
      head.append(
        make('span', 'craft-cap-pill', compareData.direction === 'backward' ? t.timeline.compareBackward : t.timeline.compareForward),
        make('span', 'craft-counts-line', t.timeline.compareStepsCount(compareData.steps?.length ?? 0)),
        make('span', 'craft-compare-endpoints', `${frameLabel(fromF)} → ${frameLabel(toF)}`)
      );
      cmpBox.append(head);

      if (compareData.materialTotals?.length) {
        const matRow = make('div', 'craft-compare-materials');
        matRow.append(make('span', 'craft-counts-line', t.timeline.compareMaterials + '：'));
        for (const m of compareData.materialTotals) {
          const pill = make('span', 'craft-material-pill');
          pill.append(makeMaterialIcon(m, 'xs'), make('span', '', `${pick(m.names, m.id)} ×${m.quantity}`));
          matRow.append(pill);
        }
        cmpBox.append(matRow);
      }

      if (compareData.from && compareData.to) {
        const rangeDiffs = extractDiffSets(compareData.changes);
        const rangeStage = make('div', 'craft-step-compare-stage is-range-compare');
        const rangeHub = make('div', 'craft-step-action-hub is-range-hub');
        rangeHub.append(make('span', 'craft-step-hub-index', t.timeline.compareStepsCount(compareData.steps?.length ?? 0)));
        if (compareData.materialTotals?.length) {
          const mats = make('div', 'craft-step-hub-omens');
          for (const m of compareData.materialTotals) {
            const pill = make('span', 'craft-step-hub-omen-pill');
            const mText = `${pick(m.names, m.id)} ×${m.quantity}`;
            pill.append(makeMaterialIcon(m, 'xs'), make('span', '', mText));
            attachEnHover(pill, m.names?.en || m.id, mText);
            mats.append(pill);
          }
          rangeHub.append(mats);
        }
        const arrow = make('div', 'craft-step-hub-arrow');
        arrow.setAttribute('aria-hidden', 'true');
        arrow.append(make('span', '', ''));
        rangeHub.append(arrow);

        rangeStage.append(
          renderSnapshotMiniCard(compareData.from, {
            role: 'before',
            cornerLabel: frameLabel(fromF),
            removedIds: rangeDiffs.removedIds,
            changedBeforeIds: rangeDiffs.changedBeforeIds,
          }),
          rangeHub,
          renderSnapshotMiniCard(compareData.to, {
            role: 'after',
            cornerLabel: frameLabel(toF),
            addedIds: rangeDiffs.addedIds,
            changedAfterIds: rangeDiffs.changedAfterIds,
            changedFields: rangeDiffs.changedFields,
          })
        );
        cmpBox.append(rangeStage);
      }

      const { removed = [], added = [], modified = [], states = [] } = compareData.changes || {};
      if (!removed.length && !added.length && !modified.length && !states.length) {
        cmpBox.append(make('p', 'craft-empty-hint', t.timeline.compareNoDiff));
      } else {
        if (states.length) {
          const sRow = make('div', 'craft-compare-states');
          for (const st of states) {
            const fLabel = t.timeline.stateFields[st.field] || st.field;
            sRow.append(make('span', 'craft-state-diff-pill', `${fLabel}: ${formatStateVal(st.field, st.before, t)} → ${formatStateVal(st.field, st.after, t)}`));
          }
          cmpBox.append(sRow);
        }
        const diffGrid = make('div', 'craft-compare-diffs');
        for (const r of removed) {
          diffGrid.append(make('div', 'craft-diff-line is-removed', `− [${t.timeline.compareRemoved}] ${pickLines(r.linesByLang, r.lines, r.text).join(' / ') || r.instanceId}`));
        }
        for (const a of added) {
          diffGrid.append(make('div', 'craft-diff-line is-added', `+ [${t.timeline.compareAdded}] ${pickLines(a.linesByLang, a.lines, a.text).join(' / ') || a.instanceId}`));
        }
        for (const m of modified) {
          const bTxt = pickLines(m.before?.linesByLang, m.before?.lines, m.before?.text).join(' / ');
          const aTxt = pickLines(m.after?.linesByLang, m.after?.lines, m.after?.text).join(' / ');
          diffGrid.append(make('div', 'craft-diff-line is-changed', `~ [${t.timeline.compareModified}] ${bTxt} → ${aTxt}`));
        }
        cmpBox.append(diffGrid);
      }
      body.append(cmpBox);
    }

    panel.replaceChildren(summary, body);
  }

  function renderAll() {
    if (!root.firstChild) buildSkeleton();
    renderBanner();
    renderStarterControls();
    renderPriceToolbar();
    renderMaterialsBar();
    renderSimulationPanel();
    renderItemPanel();
    renderActionsPanel();
    renderOutcomesPanel();
    renderPreviewBox();
    renderStepper();
    renderHistoryPanel();
  }

  async function setVisible(isVisible) {
    visible = Boolean(isVisible);
    if (!visible) {
      if (pricePollTimer) clearInterval(pricePollTimer);
      pricePollTimer = null;
      stopSimPlayback();
      closeMaterialPopover();
      return;
    }
    if (!booted) {
      booted = true;
      buildSkeleton();
      await Promise.all([loadBasesAndMeta(), loadCraftPrices()]);
      const savedId = loadActivePlanId();
      if (!plan && savedId) {
        await resumePlanById(savedId);
      } else if (!plan) {
        renderAll();
      }
      if (plan) await restoreActiveSimulation();
    } else {
      renderStarterControls();
      await loadCraftPrices();
    }
    startCraftPricePolling();
  }

  function rerenderLang() {
    if (!booted) return;
    const prevInspect = inspectedMaterial;
    buildSkeleton();
    renderAll();
    if (prevInspect) {
      inspectedMaterial = prevInspect;
      renderMaterialPopover();
    }
  }

  function syncBuildItems() {
    if (!booted) return;
    renderStarterControls();
  }

  return { setVisible, openForItem, rerenderLang, syncBuildItems };
}
