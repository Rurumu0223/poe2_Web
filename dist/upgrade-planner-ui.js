const DRAFT_STORAGE_KEY = 'poe2_upgrade_planner_draft_v1';

const MANUAL_SLUG_PRESETS = [
  { slug: 'Wands', label: { tw: '法杖 (Wands)', cn: '法杖 (Wands)', en: 'Wand' }, positionKind: 'equipment' },
  { slug: 'Foci', label: { tw: '法器 (Foci)', cn: '法器 (Foci)', en: 'Focus' }, positionKind: 'equipment' },
  { slug: 'Staves', label: { tw: '長杖 (Staves)', cn: '长杖 (Staves)', en: 'Staff' }, positionKind: 'equipment' },
  { slug: 'Rings', label: { tw: '戒指 (Rings)', cn: '戒指 (Rings)', en: 'Ring' }, positionKind: 'equipment' },
  { slug: 'Amulets', label: { tw: '護身符 (Amulets)', cn: '项链 (Amulets)', en: 'Amulet' }, positionKind: 'equipment' },
  { slug: 'Belts', label: { tw: '腰帶 (Belts)', cn: '腰带 (Belts)', en: 'Belt' }, positionKind: 'equipment' },
  { slug: 'Helmets', label: { tw: '頭盔 (Helmets)', cn: '头盔 (Helmets)', en: 'Helmet' }, positionKind: 'equipment' },
  { slug: 'Body_Armours', label: { tw: '胸甲 (Body Armours)', cn: '胸甲 (Body Armours)', en: 'Body Armour' }, positionKind: 'equipment' },
  { slug: 'Gloves', label: { tw: '手套 (Gloves)', cn: '手套 (Gloves)', en: 'Gloves' }, positionKind: 'equipment' },
  { slug: 'Boots', label: { tw: '鞋子 (Boots)', cn: '鞋履 (Boots)', en: 'Boots' }, positionKind: 'equipment' },
  { slug: 'Sapphire', label: { tw: '藍寶石珠寶 (Sapphire)', cn: '蓝宝石珠宝 (Sapphire)', en: 'Sapphire Jewel' }, positionKind: 'jewel' },
  { slug: 'Ruby', label: { tw: '紅寶石珠寶 (Ruby)', cn: '红宝石珠宝 (Ruby)', en: 'Ruby Jewel' }, positionKind: 'jewel' },
  { slug: 'Emerald', label: { tw: '翠綠珠寶 (Emerald)', cn: '翠绿珠宝 (Emerald)', en: 'Emerald Jewel' }, positionKind: 'jewel' },
];

const TEXT = {
  tw: {
    eyebrow: '目標配裝計算器 · 詞條達標與最少換件規劃',
    title: '目標配裝計算器',
    backBtn: '返回配裝查看器',
    modeBuild: '目前角色模式',
    modeManual: '空白手工建池',
    weaponSet: '武器組',
    set1: '武器組 I',
    set2: '武器組 II',
    sourceLabels: { equipment: '裝備', tree: '天賦', jewel: '珠寶' },
    secGoals: '1. 設定目標與保底',
    addTripleRes: '+ 三抗同步目標',
    searchMetricPlaceholder: '搜尋詞條新增目標（繁中 / 簡中 / English，如 施法速度、法傷、稀有度）…',
    modeAbsolute: '絕對值 ≥',
    modeDelta: '目前再加 +N',
    modeMatchRef: '達到參照',
    modeRefPlus: '參照再加 +N',
    curLabel: '目前',
    refLabel: '參照',
    noRefTip: '尚未載入可對比的參照配裝',
    guardsHeading: '現有詞條保底策略（非目標行）',
    guardAllBtn: '恢復預設保底',
    guardOnlyGoalBtn: '僅保已勾選',
    allowAllLossBtn: '全部允許損失',
    guardKeep: '總量保底',
    allowLoss: '允許損失',
    confirmHeading: '未建模 / 需確認機制',
    manualBaselineTitle: '手工基數設定',
    manualFixedMode: '池外固定值（天賦/固定裝備合計）',
    manualTotalMode: '含舊件目前合計（先扣舊件再反推固定基數）',
    manualNote: '缺輸入視為未知，明確輸入 0 才是 0；手填假設將隨規劃結果標明。',
    manualAddSlot: '+ 新增手工槽位',
    manualAddBaseMetric: '+ 新增基數詞條',
    manualItemMetrics: '舊件提供的詞條',
    manualSearchMetric: '搜尋並新增詞條',
    manualBase: '底材名稱（英文）',
    manualItemLevel: '物品等級',
    manualIncomplete: '請填寫每件底材與物等，並填寫基數及舊件的目標和已列詞條數值；沒有加值請明確填 0。',
    secPositions: '2. 選擇可換部位與詞綴鎖',
    sortByLabel: '按目標淨提升排序',
    sortDefault: '預設順序',
    baseModeLabel: '底材策略',
    baseHelpful: '同佔位有益底材（優先抵扣）',
    baseOriginal: '僅原底材',
    maxChangeLabel: '最多換件數',
    solveBtn: '開始規劃計算',
    solvingBtn: '搜尋最佳組合中…',
    cancelBtn: '取消計算',
    lockAffixesBtn: '鎖詞綴',
    secPlans: '3. 方案對照與市集交付',
    staleBanner: '配置已變更，下方舊方案已過期，請重新點擊「開始規劃計算」（精確直達連結已鎖定）。',
    noPlansYet: '設定至少 1 個目標並選擇可換部位後，點擊「開始規劃計算」即可獲得最少換件與最寬鬆採購方案。',
    roleBadges: {
      default_easy: '預設 · 容易達成',
      extreme_min_affixes: '極值 · 最省詞綴',
      min_changes: '對照 · 最少換件',
      alternative: '備選方案',
    },
    numStatus: { feasible: '數值達標', infeasible: '未達標', incomplete_data: '資料不全' },
    mechStatus: { clean: '機制無損', tradeoff_notice: '含普通取捨', needs_review: '待獨立復核' },
    tradeStatus: { exact: '精確可編譯', broad_review: '需人工復核/寬搜', unmapped: '部分無映射', blocked: '已攔截', none: '無需更換' },
    changedN: n => (n === 0 ? '無需更換 (0 件)' : `更換 ${n} 件`),
    proofTruncated: '已找到方案（候選池曾截斷，僅代表當前樣本範圍，非全局證明）',
    proofMinimal: '已證當前範圍內最少換件',
    proofOptimal: '已窮盡當前範圍',
    proofBudget: '已找到（未搜完所有組合）',
    tblMetric: '詞條',
    tblCur: '目前',
    tblTarget: '目標/保底',
    tblAfter: '替換後',
    tblDelta: '淨變',
    tblShortfall: '仍缺',
    oldRemoved: '舊件移除',
    newNeeded: '新件至少需要（可直接微調門檻即時復驗）',
    editTradeBtn: '編輯市集篩選',
    openTradeExactBtn: '在官方市集搜尋 ↗',
    openTradeBroadBtn: '開啟寬搜草稿（須人工復核）↗',
    addWishlistBtn: '將此方案加入預購清單',
    addingWishlistBtn: '加入中…',
    acceptLossBtn: '已知悉上述取捨',
    reviewWarnNote: '注意：「接受損失」僅記錄偏好，不能把未知數值或天賦改寫變成已驗證達標，仍需 PoB2 獨立試算或手動核對。',
    nearMissTitle: '在目前硬約束範圍內暫未找到全達標方案，最接近組合如下：',
  },
  cn: {
    eyebrow: '目标配装计算器 · 词条达标与最少换件规划',
    title: '目标配装计算器',
    backBtn: '返回配装查看器',
    modeBuild: '当前角色模式',
    modeManual: '空白手工建池',
    weaponSet: '武器组',
    set1: '武器组 I',
    set2: '武器组 II',
    sourceLabels: { equipment: '装备', tree: '天赋', jewel: '珠宝' },
    secGoals: '1. 设定目标与保底',
    addTripleRes: '+ 三抗同步目标',
    searchMetricPlaceholder: '搜索词条新增目标（简中 / 繁中 / English，如 施法速度、法伤、稀有度）…',
    modeAbsolute: '绝对值 ≥',
    modeDelta: '当前再加 +N',
    modeMatchRef: '达到参照',
    modeRefPlus: '参照再加 +N',
    curLabel: '当前',
    refLabel: '参照',
    noRefTip: '尚未加载可对比的参照配装',
    guardsHeading: '现有词条保底策略（非目标行）',
    guardAllBtn: '恢复默认保底',
    guardOnlyGoalBtn: '仅保已勾选',
    allowAllLossBtn: '全部允许损失',
    guardKeep: '总量保底',
    allowLoss: '允许损失',
    confirmHeading: '未建模 / 需确认机制',
    manualBaselineTitle: '手工基数设定',
    manualFixedMode: '池外固定值（天赋/固定装备合计）',
    manualTotalMode: '含旧件当前合计（先扣旧件再反推固定基数）',
    manualNote: '缺输入视为未知，明确输入 0 才是 0；手填假设将随规划结果标明。',
    manualAddSlot: '+ 新增手工槽位',
    manualAddBaseMetric: '+ 新增基数词条',
    manualItemMetrics: '旧件提供的词条',
    manualSearchMetric: '搜索并新增词条',
    manualBase: '底材名称（英文）',
    manualItemLevel: '物品等级',
    manualIncomplete: '请填写每件底材与物等，并填写基数及旧件的目标和已列词条数值；没有加值请明确填 0。',
    secPositions: '2. 选择可换部位与词缀锁',
    sortByLabel: '按目标净提升排序',
    sortDefault: '默认顺序',
    baseModeLabel: '底材策略',
    baseHelpful: '同占位有益底材（优先抵扣）',
    baseOriginal: '仅原底材',
    maxChangeLabel: '最多换件数',
    solveBtn: '开始规划计算',
    solvingBtn: '搜索最佳组合中…',
    cancelBtn: '取消计算',
    lockAffixesBtn: '锁词缀',
    secPlans: '3. 方案对照与市集交付',
    staleBanner: '配置已变更，下方旧方案已过期，请重新点击「开始规划计算」（精确市集直达已锁定）。',
    noPlansYet: '设定至少 1 个目标并选择可换部位后，点击「开始规划计算」即可获得最少换件与最宽松采购方案。',
    roleBadges: {
      default_easy: '默认 · 容易达成',
      extreme_min_affixes: '极值 · 最省词缀',
      min_changes: '对照 · 最少换件',
      alternative: '备选方案',
    },
    numStatus: { feasible: '数值达标', infeasible: '未达标', incomplete_data: '资料不全' },
    mechStatus: { clean: '机制无损', tradeoff_notice: '含普通取舍', needs_review: '待独立复核' },
    tradeStatus: { exact: '精确可编译', broad_review: '需人工复核/宽搜', unmapped: '部分无映射', blocked: '已拦截', none: '无需更换' },
    changedN: n => (n === 0 ? '无需更换 (0 件)' : `更换 ${n} 件`),
    proofTruncated: '已找到方案（候选池曾截断，仅代表当前样本范围，非全局证明）',
    proofMinimal: '已证当前范围内最少换件',
    proofOptimal: '已穷尽当前范围',
    proofBudget: '已找到（未搜完所有组合）',
    tblMetric: '词条',
    tblCur: '当前',
    tblTarget: '目标/保底',
    tblAfter: '替换后',
    tblDelta: '净变',
    tblShortfall: '仍缺',
    oldRemoved: '旧件移除',
    newNeeded: '新件至少需要（可直接微调门槛即时复验）',
    editTradeBtn: '编辑市集筛选',
    openTradeExactBtn: '在官方市集搜索 ↗',
    openTradeBroadBtn: '打开宽搜草稿（须人工复核）↗',
    addWishlistBtn: '将该方案加入预购清单',
    addingWishlistBtn: '加入中…',
    acceptLossBtn: '已知悉上述取舍',
    reviewWarnNote: '注意：「接受损失」仅记录偏好，不能把未知数值或天赋改写变成已验证达标，仍需 PoB2 独立试算或手动核对。',
    nearMissTitle: '在当前硬约束范围内暂未找到全达标方案，最接近组合如下：',
  },
  en: {
    eyebrow: 'Target Upgrade Planner · Bounded Search & Trade Bridge',
    title: 'Target Upgrade Planner',
    backBtn: 'Back to Viewer',
    modeBuild: 'Current Build',
    modeManual: 'Blank / Manual',
    weaponSet: 'Weapon Set',
    set1: 'Weapon Set I',
    set2: 'Weapon Set II',
    sourceLabels: { equipment: 'Gear', tree: 'Passives', jewel: 'Jewels' },
    secGoals: '1. Goals & Guard Floors',
    addTripleRes: '+ Triple Elemental Resist',
    searchMetricPlaceholder: 'Search metric to add goal (EN / 中文)…',
    modeAbsolute: 'Target ≥',
    modeDelta: 'Current +N',
    modeMatchRef: 'Match Ref',
    modeRefPlus: 'Ref +N',
    curLabel: 'Cur',
    refLabel: 'Ref',
    noRefTip: 'No comparable reference build loaded',
    guardsHeading: 'Baseline Guard Policy (Non-Goal Metrics)',
    guardAllBtn: 'Reset Default Guards',
    guardOnlyGoalBtn: 'Guard Checked Only',
    allowAllLossBtn: 'Allow All Losses',
    guardKeep: 'Guard Floor',
    allowLoss: 'Allow Loss',
    confirmHeading: 'Unmodeled / Review Mechanisms',
    manualBaselineTitle: 'Manual Baseline',
    manualFixedMode: 'Fixed Outside Swappable Slots',
    manualTotalMode: 'Current Total (Including Swappable Slots)',
    manualNote: 'Missing values remain unknown; explicit 0 means zero. Manual assumptions stay tagged on results.',
    manualAddSlot: '+ Add Manual Slot',
    manualAddBaseMetric: '+ Add Baseline Metric',
    manualItemMetrics: 'Old item contributions',
    manualSearchMetric: 'Search and add a metric',
    manualBase: 'Base name (English)',
    manualItemLevel: 'Item level',
    manualIncomplete: 'Enter each base and item level, plus baseline and old item values for every target and listed metric. Enter 0 explicitly when absent.',
    secPositions: '2. Swappable Slots & Affix Locks',
    sortByLabel: 'Sort by Max Net Gain',
    sortDefault: 'Default Order',
    baseModeLabel: 'Base Strategy',
    baseHelpful: 'Helpful Same-Slot Bases',
    baseOriginal: 'Original Bases Only',
    maxChangeLabel: 'Max Swaps',
    solveBtn: 'Calculate Plans',
    solvingBtn: 'Searching Plans…',
    cancelBtn: 'Cancel',
    lockAffixesBtn: 'Lock Mods',
    secPlans: '3. Plans & Trade Delivery',
    staleBanner: 'Configuration changed — shown results are stale. Click "Calculate Plans" to refresh (direct exact Trade links paused).',
    noPlansYet: 'Add at least 1 goal and select swappable positions, then click "Calculate Plans".',
    roleBadges: {
      default_easy: 'Default · Easiest',
      extreme_min_affixes: 'Extreme · Fewest Affixes',
      min_changes: 'Ref · Min Swaps',
      alternative: 'Alternative',
    },
    numStatus: { feasible: 'Feasible', infeasible: 'Infeasible', incomplete_data: 'Incomplete' },
    mechStatus: { clean: 'Clean', tradeoff_notice: 'Tradeoff', needs_review: 'Needs Review' },
    tradeStatus: { exact: 'Exact Trade2', broad_review: 'Broad / Review', unmapped: 'Unmapped', blocked: 'Blocked', none: 'No Swap' },
    changedN: n => (n === 0 ? 'Keep All (0)' : `Swap ${n}`),
    proofTruncated: 'Found within truncated pool sample (not a global proof)',
    proofMinimal: 'Proven minimal in scope',
    proofOptimal: 'Exhausted allowed scope',
    proofBudget: 'Found within budget',
    tblMetric: 'Metric',
    tblCur: 'Current',
    tblTarget: 'Goal/Floor',
    tblAfter: 'After',
    tblDelta: 'Net',
    tblShortfall: 'Shortfall',
    oldRemoved: 'Old Removed',
    newNeeded: 'New Item Thresholds (edit to revalidate live)',
    editTradeBtn: 'Edit Filter',
    openTradeExactBtn: 'Search on Official Trade ↗',
    openTradeBroadBtn: 'Open Broad Draft (Review Needed) ↗',
    addWishlistBtn: 'Add Plan to Wishlist',
    addingWishlistBtn: 'Adding…',
    acceptLossBtn: 'Acknowledge Tradeoff',
    reviewWarnNote: 'Accepting loss records preference only — unmodeled or tree-impact changes still require PoB2/manual review.',
    nearMissTitle: 'No plan satisfies all hard constraints; closest candidates:',
  },
};

function makeSourceIcon(kind) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '15');
  svg.setAttribute('height', '15');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.8');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  const p = d => {
    const el = document.createElementNS(ns, 'path');
    el.setAttribute('d', d);
    return el;
  };
  if (kind === 'equipment') {
    svg.append(p('M8 4 5 6.5 3 10l3 1.5V20h12v-8.5L21 10l-2-3.5L16 4a4 3 0 0 1-8 0Z'), p('M19.5 4.5 9.5 14.5M8 13l3 3'));
  } else if (kind === 'tree') {
    svg.append(p('M9.5 2.5 11 8l5.5 1.5L11 11 9.5 16.5 8 11 2.5 9.5 8 8Z'), p('M17.5 12.5 18.5 16l3.5 1-3.5 1-1 3.5-1-3.5-3.5-1 3.5-1Z'));
  } else {
    svg.append(p('M6.5 5h11L21 9.5 12 20 3 9.5 6.5 5Z'), p('M3 9.5h18M9 5l3 15 3-15'));
  }
  return svg;
}

function createDefaultDraft() {
  return {
    sourceMode: 'build',
    sourceMask: null,
    weaponSet: 1,
    goals: [],
    allowLossKeys: [],
    explicitGuards: {},
    guardOnlyKeys: null,
    swappablePositionIds: null,
    affixLocksByPos: {},
    baseMode: 'helpful_and_original',
    maxChangedPositions: null,
    sortGoalMetric: '',
    acceptedTradeoffs: {},
    manual: {
      baselineMode: 'fixed_plus_positions',
      fixedContributions: {},
      currentTotal: {},
      positions: [],
    },
  };
}

function loadSavedDraft() {
  try {
    const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return createDefaultDraft();
    const parsed = JSON.parse(raw);
    const def = createDefaultDraft();
    return {
      ...def,
      ...parsed,
      manual: { ...def.manual, ...(parsed?.manual ?? {}) },
    };
  } catch {
    return createDefaultDraft();
  }
}

export function setupUpgradePlanner({
  $, api, make, art, getLang, getBuild, getReference,
  getWeaponSet, getReferenceWeaponSet, getModifierSources,
  describeOnHover, hideTooltip, highlightSource,
  onOpenTradeSpec, onWishlistUpdated, onNotice, onClose,
}) {
  const host = $('upgrade-planner-page');
  if (!host) return null;

  let isOpenFlag = false;
  let draft = loadSavedDraft();
  let inspectData = null;
  let metricCatalog = [];
  let solveResponse = null;
  let resultStale = false;
  let configRevision = 0;
  let inspectRevision = 0;
  let solving = false;
  let activeRequestId = null;
  let openAffixLockPos = null;
  let searchDropdownItems = [];
  let editedThresholdsByPlanPos = {}; // planId -> { posId -> thresholdMap }
  let revalidatedByPlan = {}; // planId -> { validated, difficulty, tradeBatch }

  const fmtNum = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 });
  const fmtSigned = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2, signDisplay: 'exceptZero' });
  const ui = () => TEXT[getLang?.() ?? 'tw'] || TEXT.tw;

  function persistDraft() {
    try { localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft)); } catch { /* ignore */ }
  }

  function markConfigChanged({ rerenderPlansOnly = true } = {}) {
    configRevision++;
    persistDraft();
    if (solveResponse && !resultStale) {
      resultStale = true;
      if (rerenderPlansOnly && isOpenFlag) renderPlansSection();
      else if (isOpenFlag) renderAll();
    }
  }

  function pickLangLabel(labelByLang, fallback = '') {
    const l = getLang?.() ?? 'tw';
    if (!labelByLang || typeof labelByLang !== 'object') return fallback;
    return labelByLang[l] || labelByLang.tw || labelByLang.cn || labelByLang.en || fallback;
  }

  function effectiveSourceMask() {
    if (draft.sourceMask) return { ...draft.sourceMask };
    const modSrc = getModifierSources?.() ?? { equipment: true, tree: true, jewel: true };
    return {
      equipment: modSrc.equipment !== false,
      tree: modSrc.tree !== false,
      jewel: modSrc.jewel !== false,
    };
  }

  function buildProblemPayload() {
    const mask = effectiveSourceMask();
    const curBuild = getBuild?.();
    const refBuild = getReference?.();
    const useBuild = draft.sourceMode === 'build' && Boolean(curBuild);

    const affixLocks = [];
    for (const [posId, list] of Object.entries(draft.affixLocksByPos ?? {})) {
      for (const l of list ?? []) {
        if (l?.enabled) affixLocks.push({ positionId: posId, ...l });
      }
    }

    const guards = [];
    for (const [metricKey, floorVal] of Object.entries(draft.explicitGuards ?? {})) {
      if (Number.isFinite(Number(floorVal))) {
        guards.push({ metricKey, floorValue: Number(floorVal) });
      }
    }

    if (!useBuild) {
      const enteredValues = values => Object.fromEntries(Object.entries(values ?? {}).filter(([, value]) =>
        typeof value === 'number' && Number.isFinite(value)
      ));
      return {
        sourceMode: 'manual',
        baselineMode: draft.manual.baselineMode || 'fixed_plus_positions',
        fixedContributions: enteredValues(draft.manual.fixedContributions),
        currentTotal: enteredValues(draft.manual.currentTotal),
        referenceTotals: {},
        sourceMask: mask,
        positions: (draft.manual.positions ?? []).map(p => ({
          positionId: p.positionId,
          slotKey: p.slotKey || p.positionId,
          positionKind: p.positionKind || 'equipment',
          currentItem: {
            candidateId: `keep:${p.positionId}`,
            slug: p.slug,
            baseName: p.baseName,
            itemLevel: p.itemLevel ?? null,
            contributions: enteredValues(p.contributions),
          },
        })),
        swappablePositionIds: draft.swappablePositionIds,
        goals: (draft.goals ?? []).map(g => ({ ...g })),
        guards,
        allowLossKeys: draft.allowLossKeys ?? [],
        guardOnlyKeys: draft.guardOnlyKeys ?? null,
        defaultGuardExisting: true,
        affixLocks,
      };
    }

    return {
      sourceMode: 'build',
      weaponSet: Number(draft.weaponSet || getWeaponSet?.() || 1) === 2 ? 2 : 1,
      referenceWeaponSet: Number(getReferenceWeaponSet?.() || draft.weaponSet || 1) === 2 ? 2 : 1,
      wantReference: Boolean(refBuild),
      currentSlot: curBuild?.slot || 'guide',
      currentHistoryId: curBuild?.historyId || null,
      referenceSlot: refBuild?.slot || 'guide-reference',
      referenceHistoryId: refBuild?.historyId || null,
      sourceMask: mask,
      swappablePositionIds: draft.swappablePositionIds,
      goals: (draft.goals ?? []).map(g => ({ ...g })),
      guards,
      allowLossKeys: draft.allowLossKeys ?? [],
      guardOnlyKeys: draft.guardOnlyKeys ?? null,
      defaultGuardExisting: true,
      affixLocks,
    };
  }

  async function refreshInspect() {
    const revision = ++inspectRevision;
    try {
      const payload = buildProblemPayload();
      // Pass inspect request without throwing on initial incomplete reference goals
      const inspectPayload = { ...payload, goals: (payload.goals ?? []).filter(g => g.mode === 'absolute' ? Number.isFinite(Number(g.target)) : true) };
      let data;
      try {
        data = await api('/api/upgrade/inspect', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ problemInput: inspectPayload }),
        });
      } catch {
        data = await api('/api/upgrade/inspect', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ problemInput: { ...inspectPayload, goals: [] } }),
        });
      }
      if (revision !== inspectRevision) return;
      inspectData = data;
      if (Array.isArray(data.metrics) && data.metrics.length) {
        metricCatalog = data.metrics;
      }
      if (!metricCatalog.length) {
        const mRes = await api('/api/upgrade/metrics?limit=100');
        if (revision !== inspectRevision) return;
        metricCatalog = mRes?.items ?? [];
      }
    } catch (err) {
      if (revision !== inspectRevision) return;
      onNotice?.(err.message || '检视规划状态失败');
    }
    renderAll();
  }

  async function startSolve() {
    if (solving) return;
    const problemInput = buildProblemPayload();
    if (!(problemInput.goals?.length)) {
      onNotice?.(ui().noPlansYet);
      return;
    }
    if (problemInput.sourceMode === 'manual') {
      const base = problemInput.baselineMode === 'current_total' ? problemInput.currentTotal : problemInput.fixedContributions;
      const keys = new Set([
        ...problemInput.goals.flatMap(goal => goal.type === 'tripleResist' || goal.metricKey === 'tripleResist'
          ? ['stat:FireResist:points:global', 'stat:ColdResist:points:global', 'stat:LightningResist:points:global']
          : [goal.metricKey]),
        ...Object.keys(base),
        ...problemInput.positions.flatMap(position => Object.keys(position.currentItem.contributions)),
      ]);
      const maps = [base, ...problemInput.positions.map(position => position.currentItem.contributions)];
      const enteredBase = problemInput.baselineMode === 'current_total' ? draft.manual.currentTotal : draft.manual.fixedContributions;
      const enteredMaps = [enteredBase, ...draft.manual.positions.map(position => position.contributions)];
      if (!problemInput.positions.length || !keys.size || draft.manual.positions.some(position =>
        !position.baseName?.trim() || !Number.isInteger(position.itemLevel) || position.itemLevel < 1 || position.itemLevel > 100
      ) || enteredMaps.some(map => Object.values(map ?? {}).some(value =>
        typeof value !== 'number' || !Number.isFinite(value)
      )) || maps.some(map => [...keys].some(key =>
        typeof map[key] !== 'number' || !Number.isFinite(map[key])
      ))) {
        onNotice?.(ui().manualIncomplete);
        return;
      }
    }
    const unlockedCount = (inspectData?.problem?.positions ?? []).filter(p => !p.locked).length;
    if (draft.sourceMode === 'build' && inspectData && unlockedCount === 0) {
      onNotice?.('请先至少勾选 1 个允许替换的部位。');
      return;
    }

    solving = true;
    const solveRevision = configRevision;
    activeRequestId = `upg_ui_${Date.now().toString(36)}`;
    editedThresholdsByPlanPos = {};
    revalidatedByPlan = {};
    renderAll();

    try {
      const lang = ['tw', 'cn', 'en'].includes(getLang?.()) ? getLang() : 'cn';
      const realm = (() => { try { return localStorage.getItem('poe2_trade_realm') || 'intl'; } catch { return 'intl'; } })();
      const league = (() => { try { return localStorage.getItem(`poe2_trade_league_${realm}`) || null; } catch { return null; } })();

      const res = await api('/api/upgrade/solve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requestId: activeRequestId,
          problemInput,
          catalogOptions: {
            maxCandidatesPerPosition: 45,
            baseMode: draft.baseMode || 'helpful_and_original',
          },
          searchLimits: {
            maxPlans: 3,
            timeoutMs: 5000,
            ...(draft.maxChangedPositions ? { maxChangedPositions: Number(draft.maxChangedPositions) } : {}),
          },
          realm,
          league,
          lang,
        }),
      });
      solveResponse = res;
      resultStale = solveRevision !== configRevision;
    } catch (err) {
      onNotice?.(err.message || '求解失败');
    } finally {
      solving = false;
      activeRequestId = null;
      renderAll();
    }
  }

  async function cancelSolve() {
    if (!solving || !activeRequestId) return;
    try {
      await api('/api/upgrade/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requestId: activeRequestId }),
      });
    } catch { /* ignore */ }
  }

  async function triggerRevalidate(plan) {
    if (!solveResponse?.cacheKey) return;
    const planId = plan.planId;
    const ov = editedThresholdsByPlanPos[planId] ?? {};
    const realm = (() => { try { return localStorage.getItem('poe2_trade_realm') || 'intl'; } catch { return 'intl'; } })();
    const league = (() => { try { return localStorage.getItem(`poe2_trade_league_${realm}`) || null; } catch { return null; } })();
    const lang = ['tw', 'cn', 'en'].includes(getLang?.()) ? getLang() : 'cn';

    try {
      const reval = await api('/api/upgrade/revalidate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cacheKey: solveResponse.cacheKey,
          planId,
          replacements: plan.replacements,
          thresholdOverridesByPos: ov,
          requiredAffixIndexesByPos: plan.difficulty?.requiredAffixIndexesByPos ?? {},
          realm,
          league,
          lang,
        }),
      });
      revalidatedByPlan[planId] = reval;
      renderPlansSection();
    } catch (err) {
      onNotice?.(err.message || '复验采购门槛失败');
    }
  }

  async function fetchFreshTradeDraft(plan, posId, allowBroad = false) {
    if (!solveResponse?.cacheKey) return null;
    const realm = (() => { try { return localStorage.getItem('poe2_trade_realm') || 'intl'; } catch { return 'intl'; } })();
    const league = (() => { try { return localStorage.getItem(`poe2_trade_league_${realm}`) || null; } catch { return null; } })();
    const lang = ['tw', 'cn', 'en'].includes(getLang?.()) ? getLang() : 'cn';
    const posOv = editedThresholdsByPlanPos?.[plan.planId]?.[posId] ?? null;

    return api('/api/upgrade/trade-draft', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        cacheKey: solveResponse.cacheKey,
        planId: plan.planId,
        positionId: posId,
        thresholdOverrides: posOv,
        realm,
        league,
        lang,
        allowBroad,
      }),
    });
  }

  function addGoalByMetric(metricKey, preset = {}) {
    if (!metricKey) return;
    const existing = draft.goals.find(g => g.metricKey === metricKey || (metricKey === 'tripleResist' && g.type === 'tripleResist'));
    if (existing) return;
    if (metricKey === 'tripleResist') {
      draft.goals.push({
        type: 'tripleResist',
        metricKey: 'tripleResist',
        mode: preset.mode || 'absolute',
        target: preset.target ?? 95,
      });
    } else {
      const curVal = Number.isFinite(inspectData?.problem?.baselineValues?.[metricKey])
        ? inspectData.problem.baselineValues[metricKey]
        : (preset.curValue ?? 0);
      draft.goals.push({
        type: 'metric',
        metricKey,
        mode: preset.mode || 'absolute',
        target: preset.target ?? Math.round((curVal + 20) * 10) / 10,
        delta: preset.delta ?? 20,
      });
    }
    draft.allowLossKeys = (draft.allowLossKeys ?? []).filter(k => k !== metricKey);
    markConfigChanged();
    refreshInspect();
  }

  function renderHeader() {
    const t = ui();
    const mask = effectiveSourceMask();
    const curBuild = getBuild?.();
    const hasBuild = Boolean(curBuild);

    const header = make('div', 'upg-header');
    const titleBox = make('div', 'upg-title-box');
    titleBox.append(make('p', 'eyebrow', t.eyebrow));
    const h2 = make('h2', '', t.title);
    h2.id = 'upg-heading';
    titleBox.append(h2);

    const controls = make('div', 'upg-top-controls');

    // Source Mode Toggle
    const modeSeg = make('div', 'segmented');
    const bBtn = make('button', draft.sourceMode === 'build' && hasBuild ? 'active' : '', t.modeBuild);
    bBtn.type = 'button';
    bBtn.disabled = !hasBuild;
    bBtn.addEventListener('click', () => {
      draft.sourceMode = 'build';
      draft.swappablePositionIds = null;
      markConfigChanged();
      refreshInspect();
    });
    const mBtn = make('button', draft.sourceMode === 'manual' || !hasBuild ? 'active' : '', t.modeManual);
    mBtn.type = 'button';
    mBtn.addEventListener('click', () => {
      draft.sourceMode = 'manual';
      draft.swappablePositionIds = null;
      markConfigChanged();
      refreshInspect();
    });
    modeSeg.append(bBtn, mBtn);
    controls.append(modeSeg);

    // 3 Source Icons (independent toggles after inheriting)
    const srcWrap = make('div', 'modifier-source-toggles');
    for (const key of ['equipment', 'tree', 'jewel']) {
      const btn = make('button', 'mod-src-btn' + (mask[key] ? ' is-active' : ''));
      btn.type = 'button';
      btn.dataset.source = key;
      btn.setAttribute('aria-pressed', String(Boolean(mask[key])));
      btn.append(makeSourceIcon(key), make('span', 'mod-src-label', t.sourceLabels[key]));
      btn.addEventListener('click', () => {
        const next = effectiveSourceMask();
        next[key] = !next[key];
        draft.sourceMask = next;
        markConfigChanged();
        refreshInspect();
      });
      srcWrap.append(btn);
    }
    controls.append(srcWrap);

    if (draft.sourceMode === 'build' && hasBuild) {
      const wsSeg = make('div', 'segmented');
      for (const ws of [1, 2]) {
        const btn = make('button', (Number(draft.weaponSet || 1) === ws) ? 'active' : '', ws === 1 ? t.set1 : t.set2);
        btn.type = 'button';
        btn.addEventListener('click', () => {
          draft.weaponSet = ws;
          markConfigChanged();
          refreshInspect();
        });
        wsSeg.append(btn);
      }
      controls.append(wsSeg);
    }

    const backBtn = make('button', 'button', t.backBtn);
    backBtn.type = 'button';
    backBtn.addEventListener('click', () => close());
    controls.append(backBtn);

    header.append(titleBox, controls);
    return header;
  }

  function renderManualMetricEditor(values, heading) {
    const box = make('div', 'upg-manual-metrics');
    box.append(make('h4', '', heading));
    const grid = make('div', 'upg-manual-kv-grid');
    const labels = new Map([
      ...metricCatalog,
      ...(inspectData?.problem?.metrics ?? []),
    ].map(metric => [metric.metricKey, metric]));
    for (const [key, value] of Object.entries(values)) {
      const row = make('label', 'upg-manual-kv');
      row.append(make('span', '', pickLangLabel(labels.get(key)?.labelByLang, key)));
      const input = make('input', 'trade-num-input upg-mini-num');
      input.type = 'number';
      input.step = 'any';
      input.value = value ?? '';
      input.addEventListener('change', () => {
        values[key] = input.value.trim() === '' ? null : Number(input.value);
        markConfigChanged();
        refreshInspect();
      });
      const remove = make('button', 'upg-tiny-x', '×');
      remove.type = 'button';
      remove.addEventListener('click', () => {
        delete values[key];
        markConfigChanged();
        refreshInspect();
      });
      row.append(input, remove);
      grid.append(row);
    }
    box.append(grid);

    const searchWrap = make('div', 'upg-metric-search-wrap');
    const search = make('input', 'trade-stat-search upg-manual-metric-search');
    search.type = 'search';
    search.placeholder = ui().manualSearchMetric;
    const results = make('div', 'trade-search-results upg-metric-results');
    results.hidden = true;
    let revision = 0;
    const searchMetrics = async () => {
      const query = search.value.trim();
      const current = ++revision;
      if (!query) { results.hidden = true; return; }
      let remote = [];
      try {
        remote = (await api(`/api/upgrade/metrics?q=${encodeURIComponent(query)}&limit=100`))?.items ?? [];
      } catch { /* local metrics remain available */ }
      if (current !== revision || !search.isConnected) return;
      const all = new Map([...metricCatalog, ...remote].map(metric => [metric.metricKey, metric]));
      const needle = query.toLowerCase();
      const matches = [...all.values()].filter(metric =>
        metric.metricKey !== 'tripleResist' && !Object.hasOwn(values, metric.metricKey)
        && `${metric.metricKey} ${Object.values(metric.labelByLang ?? {}).join(' ')} ${metric.aliases ?? ''}`.toLowerCase().includes(needle)
      ).slice(0, 14);
      results.replaceChildren(...matches.map(metric => {
        const button = make('button', 'trade-search-item', pickLangLabel(metric.labelByLang, metric.metricKey));
        button.type = 'button';
        button.addEventListener('mousedown', event => {
          event.preventDefault();
          values[metric.metricKey] = null;
          if (!metricCatalog.some(entry => entry.metricKey === metric.metricKey)) metricCatalog.push(metric);
          markConfigChanged();
          refreshInspect();
        });
        return button;
      }));
      results.hidden = matches.length === 0;
    };
    search.addEventListener('input', searchMetrics);
    search.addEventListener('focus', searchMetrics);
    search.addEventListener('blur', () => { revision++; setTimeout(() => { results.hidden = true; }, 180); });
    searchWrap.append(search, results);
    box.append(searchWrap);
    return box;
  }

  function renderGoalsAndGuardsSection() {
    const t = ui();
    const problem = inspectData?.problem ?? null;
    const metricsMap = new Map((problem?.metrics ?? metricCatalog).map(m => [m.metricKey, m]));
    for (const m of metricCatalog) if (!metricsMap.has(m.metricKey)) metricsMap.set(m.metricKey, m);

    const sec = make('section', 'panel upg-section upg-goals-sec');
    const head = make('div', 'upg-sec-head');
    head.append(make('h3', '', t.secGoals));
    const headBtns = make('div', 'upg-sec-actions');
    const triBtn = make('button', 'button upg-mini-btn', t.addTripleRes);
    triBtn.type = 'button';
    triBtn.addEventListener('click', () => addGoalByMetric('tripleResist'));
    headBtns.append(triBtn);
    head.append(headBtns);
    sec.append(head);

    // Search autocomplete for any metric
    const searchWrap = make('div', 'upg-metric-search-wrap');
    const searchInput = make('input', 'trade-stat-search upg-metric-search');
    searchInput.type = 'search';
    searchInput.placeholder = t.searchMetricPlaceholder;
    const resultsBox = make('div', 'trade-search-results upg-metric-results');
    resultsBox.hidden = true;

    let searchRevision = 0;
    const renderDropdown = (q, remoteItems = []) => {
      const tokens = String(q || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
      const allMetrics = new Map([...metricCatalog, ...remoteItems].map(m => [m.metricKey, m]));
      const list = [...allMetrics.values()].filter(m => {
        if (!tokens.length) return true;
        const hay = `${m.metricKey} ${m.labelByLang?.tw || ''} ${m.labelByLang?.cn || ''} ${m.labelByLang?.en || ''} ${m.aliases || ''}`.toLowerCase();
        return tokens.every(tok => hay.includes(tok));
      }).slice(0, 14);
      searchDropdownItems = list;
      if (!list.length) {
        resultsBox.hidden = true;
        return;
      }
      resultsBox.replaceChildren(...list.map(m => {
        const item = make('button', 'trade-search-item');
        item.type = 'button';
        item.append(make('strong', '', pickLangLabel(m.labelByLang, m.metricKey)));
        item.append(make('small', '', m.labelByLang?.en || m.metricKey));
        item.addEventListener('mousedown', event => {
          event.preventDefault();
          resultsBox.hidden = true;
          searchInput.value = '';
          addGoalByMetric(m.metricKey);
        });
        return item;
      }));
      resultsBox.hidden = false;
    };
    const searchMetrics = async () => {
      const query = searchInput.value;
      const revision = ++searchRevision;
      renderDropdown(query);
      if (!query.trim()) return;
      try {
        const response = await api(`/api/upgrade/metrics?q=${encodeURIComponent(query)}&limit=100`);
        if (revision !== searchRevision || !searchInput.isConnected) return;
        renderDropdown(query, response?.items ?? []);
      } catch {
        // Keep locally available metrics searchable when the request fails.
      }
    };
    searchInput.addEventListener('focus', searchMetrics);
    searchInput.addEventListener('input', searchMetrics);
    searchInput.addEventListener('blur', () => {
      searchRevision++;
      setTimeout(() => { resultsBox.hidden = true; }, 180);
    });
    searchWrap.append(searchInput, resultsBox);
    sec.append(searchWrap);

    // Tree completeness notice
    if (problem?.context?.treeCompleteness && problem.context.treeCompleteness.available === false) {
      const treeWarn = make('p', 'notice upg-inline-notice');
      treeWarn.textContent = `当前天赋树数据不完整（缺失 ${problem.context.treeCompleteness.missingNodeCount || 0} 节点），含天赋的全局合计已锁定保底计算；关闭上方「天赋」图标可仅基于装备与珠宝计算。`;
      sec.append(treeWarn);
    }

    // Active Goals list
    const goalList = make('div', 'upg-goal-list');
    if (!(draft.goals ?? []).length) {
      goalList.append(make('p', 'upg-empty-hint', t.noPlansYet));
    } else {
      for (let idx = 0; idx < draft.goals.length; idx++) {
        const g = draft.goals[idx];
        const isTri = g.type === 'tripleResist' || g.metricKey === 'tripleResist';
        const meta = metricsMap.get(g.metricKey);
        const label = isTri ? t.addTripleRes.replace('+ ', '') : pickLangLabel(meta?.labelByLang, g.metricKey);

        const row = make('div', 'upg-goal-row');
        const nameEl = make('div', 'upg-goal-name');
        nameEl.append(make('strong', '', label));
        if (meta?.labelByLang?.en) nameEl.append(make('small', '', ` · ${meta.labelByLang.en}`));

        // Current & Reference values
        let curValText = '—';
        let refValText = '—';
        let canUseRef = false;
        if (!isTri && problem) {
          const curVal = problem.baselineValues?.[g.metricKey];
          if (Number.isFinite(curVal)) curValText = fmtNum.format(curVal);
          const refRow = problem.metrics?.find(m => m.metricKey === g.metricKey);
          const refBuild = getReference?.();
          const refLedger = refBuild?.modifierLedgers?.[getReferenceWeaponSet?.() || problem.context.weaponSet] ?? refBuild?.modifierLedger;
          const rRow = refLedger?.rows?.find(r => r.rowKey === g.metricKey);
          if (rRow) {
            const mask = effectiveSourceMask();
            const gEquip = mask.equipment ? (rRow.groups?.equipment?.value ?? 0) : 0;
            const gTree = mask.tree ? (rRow.groups?.tree?.value ?? 0) : 0;
            const gJewel = mask.jewel ? (rRow.groups?.jewel?.value ?? 0) : 0;
            refValText = fmtNum.format(gEquip + gTree + gJewel);
            canUseRef = Boolean(refBuild && problem.context?.sourceMode === 'build');
          }
          if (draft.sourceMode === 'build' && getReference?.() && refRow) canUseRef = Boolean(rRow);
        }

        const valsEl = make('span', 'upg-goal-vals', `${t.curLabel} ${curValText} / ${t.refLabel} ${refValText}`);
        nameEl.append(valsEl);
        row.append(nameEl);

        const modeSel = make('select', 'upg-goal-mode');
        const modeOpts = [
          ['absolute', t.modeAbsolute],
          ['delta', t.modeDelta],
          ['match_reference', t.modeMatchRef],
          ['reference_plus', t.modeRefPlus],
        ];
        for (const [mv, ml] of modeOpts) {
          const opt = new Option(ml, mv);
          if ((mv === 'match_reference' || mv === 'reference_plus') && (!getReference?.() || draft.sourceMode !== 'build' || isTri)) {
            opt.disabled = true;
          }
          modeSel.append(opt);
        }
        modeSel.value = g.mode || 'absolute';
        modeSel.addEventListener('change', () => {
          g.mode = modeSel.value;
          markConfigChanged();
          refreshInspect();
        });

        const numInput = make('input', 'trade-num-input upg-goal-num');
        numInput.type = 'number';
        numInput.step = 'any';
        const showDelta = g.mode === 'delta' || g.mode === 'reference_plus';
        numInput.hidden = g.mode === 'match_reference';
        numInput.value = showDelta ? (g.delta ?? 0) : (g.target ?? 0);
        const commitGoalNum = (doInspect) => {
          const v = Number(numInput.value);
          if (showDelta) g.delta = Number.isFinite(v) ? v : 0;
          else g.target = Number.isFinite(v) ? v : 0;
          markConfigChanged();
          if (doInspect) refreshInspect();
        };
        numInput.addEventListener('input', () => commitGoalNum(false));
        numInput.addEventListener('change', () => commitGoalNum(true));

        const delBtn = make('button', 'button upg-icon-btn', '×');
        delBtn.type = 'button';
        delBtn.addEventListener('click', () => {
          draft.goals.splice(idx, 1);
          markConfigChanged();
          refreshInspect();
        });

        row.append(modeSel, numInput, delBtn);
        goalList.append(row);
      }
    }
    sec.append(goalList);

    // Manual baseline editor when in manual mode
    if (draft.sourceMode === 'manual' || !getBuild?.()) {
      const mBox = make('div', 'upg-manual-box');
      const mHead = make('div', 'upg-sub-head');
      mHead.append(make('h4', '', t.manualBaselineTitle));
      const mToggle = make('div', 'segmented');
      for (const [bm, lbl] of [['fixed_plus_positions', t.manualFixedMode], ['current_total', t.manualTotalMode]]) {
        const b = make('button', (draft.manual.baselineMode || 'fixed_plus_positions') === bm ? 'active' : '', lbl);
        b.type = 'button';
        b.addEventListener('click', () => {
          draft.manual.baselineMode = bm;
          markConfigChanged();
          refreshInspect();
        });
        mToggle.append(b);
      }
      mHead.append(mToggle);
      mBox.append(mHead, make('p', 'upg-hint-small', t.manualNote));

      const baseMap = draft.manual.baselineMode === 'current_total' ? (draft.manual.currentTotal ??= {}) : (draft.manual.fixedContributions ??= {});
      mBox.append(renderManualMetricEditor(baseMap, t.manualAddBaseMetric));
      sec.append(mBox);
    }

    // Guards & Allow Loss policies
    const goalKeySet = new Set((problem?.goals ?? []).map(g => g.metricKey));
    const guardKeys = (problem?.metrics ?? []).filter(m =>
      !goalKeySet.has(m.metricKey)
      && Number.isInteger(problem?.baselineScaled?.[m.metricKey])
      && problem.baselineScaled[m.metricKey] !== 0
      && (m.direction === 'higher_is_better' || m.direction === 'lower_is_better'),
    );

    if (guardKeys.length) {
      const gWrap = make('div', 'upg-guards-wrap');
      const gHead = make('div', 'upg-sub-head');
      gHead.append(make('h4', '', `${t.guardsHeading} (${guardKeys.length})`));
      const gActions = make('div', 'upg-sec-actions');

      const resetBtn = make('button', 'button upg-mini-btn', t.guardAllBtn);
      resetBtn.type = 'button';
      resetBtn.addEventListener('click', () => {
        draft.allowLossKeys = [];
        draft.explicitGuards = {};
        draft.guardOnlyKeys = null;
        markConfigChanged();
        refreshInspect();
      });

      const onlyBtn = make('button', 'button upg-mini-btn', t.guardOnlyGoalBtn);
      onlyBtn.type = 'button';
      onlyBtn.addEventListener('click', () => {
        const guarded = guardKeys.map(m => m.metricKey).filter(k => !(draft.allowLossKeys ?? []).includes(k));
        draft.guardOnlyKeys = guarded;
        markConfigChanged();
        refreshInspect();
      });

      const allowAllBtn = make('button', 'button upg-mini-btn', t.allowAllLossBtn);
      allowAllBtn.type = 'button';
      allowAllBtn.addEventListener('click', () => {
        draft.allowLossKeys = guardKeys.map(m => m.metricKey);
        draft.explicitGuards = {};
        markConfigChanged();
        refreshInspect();
      });

      gActions.append(resetBtn, onlyBtn, allowAllBtn);
      gHead.append(gActions);
      gWrap.append(gHead);

      const gGrid = make('div', 'upg-guard-grid');
      for (const m of guardKeys) {
        const isAllowLoss = (draft.allowLossKeys ?? []).includes(m.metricKey) || (problem?.metricPolicies?.[m.metricKey] === 'allow_loss');
        const curNum = problem.baselineValues?.[m.metricKey] ?? 0;
        const guardObj = (problem.guards ?? []).find(gd => gd.metricKey === m.metricKey);
        const floorNum = draft.explicitGuards?.[m.metricKey] ?? guardObj?.floorValue ?? curNum;

        const card = make('div', 'upg-guard-chip' + (isAllowLoss ? ' is-loss' : ' is-guarded'));
        const lbl = make('span', 'upg-guard-lbl', `${pickLangLabel(m.labelByLang, m.metricKey)} (${fmtNum.format(curNum)})`);
        const polBtn = make('button', 'upg-guard-toggle', isAllowLoss ? t.allowLoss : t.guardKeep);
        polBtn.type = 'button';
        polBtn.addEventListener('click', () => {
          const set = new Set(draft.allowLossKeys ?? []);
          if (isAllowLoss) set.delete(m.metricKey);
          else {
            set.add(m.metricKey);
            delete draft.explicitGuards[m.metricKey];
          }
          draft.allowLossKeys = [...set];
          markConfigChanged();
          refreshInspect();
        });
        card.append(lbl, polBtn);
        if (!isAllowLoss) {
          const fInp = make('input', 'trade-num-input upg-guard-num');
          fInp.type = 'number';
          fInp.step = 'any';
          fInp.value = floorNum;
          fInp.addEventListener('change', () => {
            const v = Number(fInp.value);
            if (Number.isFinite(v)) draft.explicitGuards[m.metricKey] = v;
            markConfigChanged();
            refreshInspect();
          });
          card.append(fInp);
        }
        gGrid.append(card);
      }
      gWrap.append(gGrid);
      sec.append(gWrap);
    }

    // Unmodeled / ConfirmRequired mechanisms
    if (problem?.confirmRequired?.length) {
      const cBox = make('div', 'upg-confirm-list');
      cBox.append(make('h4', '', `${t.confirmHeading} (${problem.confirmRequired.length})`));
      for (const c of problem.confirmRequired.slice(0, 6)) {
        cBox.append(make('div', 'upg-confirm-item', `[${c.positionId}] ${c.text}`));
      }
      sec.append(cBox);
    }

    return sec;
  }

  function renderPositionsSection() {
    const t = ui();
    const problem = inspectData?.problem ?? null;
    const potentials = inspectData?.positionPotentials ?? [];
    const potById = new Map(potentials.map(p => [p.positionId, p]));
    const unlockedSet = Array.isArray(draft.swappablePositionIds)
      ? new Set(draft.swappablePositionIds)
      : null;

    const sec = make('section', 'panel upg-section upg-positions-sec');
    const head = make('div', 'upg-sec-head');
    head.append(make('h3', '', t.secPositions));

    const opts = make('div', 'upg-pos-controls');

    // Sort by net gain metric
    if (problem?.goals?.length) {
      const sortSel = make('select', 'compact-select');
      sortSel.append(new Option(t.sortDefault, ''));
      for (const g of problem.goals) {
        const meta = problem.metrics?.find(m => m.metricKey === g.metricKey);
        sortSel.append(new Option(`${t.sortByLabel}: ${pickLangLabel(meta?.labelByLang, g.metricKey)}`, g.metricKey));
      }
      sortSel.value = draft.sortGoalMetric || '';
      sortSel.addEventListener('change', () => {
        draft.sortGoalMetric = sortSel.value;
        persistDraft();
        renderAll();
      });
      opts.append(sortSel);
    }

    // Base mode
    const baseSel = make('select', 'compact-select');
    baseSel.append(new Option(`${t.baseModeLabel}: ${t.baseHelpful}`, 'helpful_and_original'));
    baseSel.append(new Option(`${t.baseModeLabel}: ${t.baseOriginal}`, 'original_only'));
    baseSel.value = draft.baseMode || 'helpful_and_original';
    baseSel.addEventListener('change', () => {
      draft.baseMode = baseSel.value;
      markConfigChanged();
    });
    opts.append(baseSel);

    // Max changed positions
    const maxWrap = make('label', 'upg-max-swap-lbl');
    maxWrap.append(make('span', '', t.maxChangeLabel));
    const maxInp = make('input', 'trade-num-input upg-mini-num');
    maxInp.type = 'number';
    maxInp.min = '1';
    maxInp.max = '12';
    maxInp.placeholder = '∞';
    maxInp.value = draft.maxChangedPositions ?? '';
    maxInp.addEventListener('change', () => {
      const v = Number(maxInp.value);
      draft.maxChangedPositions = Number.isInteger(v) && v >= 1 ? v : null;
      markConfigChanged();
    });
    maxWrap.append(maxInp);
    opts.append(maxWrap);

    if (draft.sourceMode === 'manual') {
      const addSlotBtn = make('button', 'button upg-mini-btn', t.manualAddSlot);
      addSlotBtn.type = 'button';
      addSlotBtn.addEventListener('click', () => {
        let nextIdx = 1;
        while (draft.manual.positions.some(position => position.positionId === `Slot${nextIdx}`)) nextIdx++;
        draft.manual.positions.push({
          positionId: `Slot${nextIdx}`,
          slotKey: `Custom ${nextIdx}`,
          positionKind: 'equipment',
          slug: 'Rings',
          baseName: '',
          itemLevel: null,
          contributions: {},
        });
        if (Array.isArray(draft.swappablePositionIds)) draft.swappablePositionIds.push(`Slot${nextIdx}`);
        markConfigChanged();
        refreshInspect();
      });
      opts.append(addSlotBtn);
    }

    head.append(opts);
    sec.append(head);

    const grid = make('div', 'upg-slot-grid');
    let posList = [...(problem?.positions ?? [])];
    if (draft.sortGoalMetric) {
      const mk = draft.sortGoalMetric;
      posList.sort((a, b) => (potById.get(b.positionId)?.maxNetGainByMetric?.[mk] ?? 0) - (potById.get(a.positionId)?.maxNetGainByMetric?.[mk] ?? 0));
    }

    for (const pos of posList) {
      const cur = pos.currentItem ?? {};
      const pot = potById.get(pos.positionId);
      const isSourceLocked = pos.locked && (pos.lockReason === 'source_excluded' || pos.lockReason === 'requires_tree_recalc');
      const isSelected = !isSourceLocked && (unlockedSet ? unlockedSet.has(pos.positionId) : !pos.locked);

      const card = make('div', 'upg-slot-card' + (isSelected ? ' is-selected' : ' is-locked'));
      card.dataset.positionId = pos.positionId;

      const topRow = make('div', 'upg-slot-top');
      const iconNames = cur.iconNames?.length ? cur.iconNames : [cur.baseName, pos.positionKind === 'jewel' ? 'Sapphire' : 'Iron Ring'].filter(Boolean);
      topRow.append(art(iconNames, 'upg-slot-art', pos.positionKind === 'jewel' ? '珠' : '装'));

      const titleCol = make('div', 'upg-slot-title-col');
      const itemTitle = pickLangLabel(cur.names, cur.title || cur.name || '') || pickLangLabel(cur.bases, cur.baseName || '') || pos.positionId;
      titleCol.append(make('strong', '', pos.slotKey || pos.positionId));
      titleCol.append(make('span', 'upg-slot-sub', itemTitle));
      if (isSourceLocked) {
        const reasonTxt = pos.lockReason === 'source_excluded' ? '来源已关闭' : '改树珠宝锁定';
        titleCol.append(make('span', 'upg-lock-badge', reasonTxt));
      } else if (draft.sortGoalMetric && pot?.maxNetGainByMetric?.[draft.sortGoalMetric] != null) {
        titleCol.append(make('span', 'upg-pot-badge', `可净增 +${fmtNum.format(pot.maxNetGainByMetric[draft.sortGoalMetric])}`));
      }
      topRow.append(titleCol);

      if (!isSourceLocked) {
        const chk = make('input', 'upg-slot-check');
        chk.type = 'checkbox';
        chk.checked = isSelected;
        chk.setAttribute('aria-label', `允许更换 ${pos.positionId}`);
        chk.addEventListener('change', () => {
          const allIds = posList.filter(p => !(p.locked && (p.lockReason === 'source_excluded' || p.lockReason === 'requires_tree_recalc'))).map(p => p.positionId);
          const next = new Set(draft.swappablePositionIds ?? allIds);
          if (chk.checked) next.add(pos.positionId);
          else next.delete(pos.positionId);
          draft.swappablePositionIds = [...next];
          markConfigChanged();
          refreshInspect();
        });
        topRow.append(chk);
      }

      // Hover tooltip details showing current contributions, known T-tiers, and maxNetGain
      if (describeOnHover && pot) {
        const curEntries = Object.entries(pot.currentContributions ?? {}).map(([k, v]) => {
          const m = problem?.metrics?.find(x => x.metricKey === k);
          return { badge: '当前', label: pickLangLabel(m?.labelByLang, k), value: fmtSigned.format(v) };
        });
        const tierEntries = (pot.knownAffixTiers ?? []).map(a => ({
          badge: a.tier ? `T${a.tier}` : (a.affixType || '词缀'),
          label: pickLangLabel(a.linesByLang, a.lines?.join(' / ') || a.modId || '词缀'),
          value: a.rangeText || '',
        }));
        const gainEntries = Object.entries(pot.maxAchievableByMetric ?? {})
          .filter(([, v]) => v !== null)
          .map(([k, maxV]) => {
            const m = problem?.metrics?.find(x => x.metricKey === k);
            return { badge: '同类极限', label: pickLangLabel(m?.labelByLang, k), value: `最高 ${fmtNum.format(maxV)} (净增 +${fmtNum.format(pot.maxNetGainByMetric[k] ?? 0)})` };
          });
        describeOnHover(topRow, {
          title: `${pos.slotKey || pos.positionId} · ${itemTitle}`,
          subtitle: `物等 ${cur.itemLevel ?? '—'} · ${pot.slug || '未识别子类'}`,
          sections: [
            ...(curEntries.length ? [{ title: '当前贡献', entries: curEntries }] : []),
            ...(tierEntries.length ? [{ title: '当前词缀 T 档', entries: tierEntries }] : []),
            ...(gainEntries.length ? [{ title: '同底材 / 同类可提高空间', entries: gainEntries }] : []),
          ],
        });
      }

      card.append(topRow);

      // Manual mode class preset & remove button
      if (draft.sourceMode === 'manual') {
        const mSlotBar = make('div', 'upg-manual-slot-bar');
        const mPosIdx = (draft.manual.positions ?? []).findIndex(mp => mp.positionId === pos.positionId);
        if (mPosIdx >= 0) {
          const mp = draft.manual.positions[mPosIdx];
          const slugSel = make('select', 'compact-select upg-manual-slug-sel');
          for (const pr of MANUAL_SLUG_PRESETS) {
            slugSel.append(new Option(pickLangLabel(pr.label, pr.slug), pr.slug));
          }
          slugSel.value = mp.slug || 'Wands';
          slugSel.addEventListener('change', () => {
            const picked = MANUAL_SLUG_PRESETS.find(pr => pr.slug === slugSel.value);
            mp.slug = slugSel.value;
            mp.positionKind = picked?.positionKind ?? 'equipment';
            mp.baseName = '';
            markConfigChanged();
            refreshInspect();
          });
          mSlotBar.append(slugSel);

          const baseInput = make('input', 'upg-manual-base');
          baseInput.type = 'text';
          baseInput.value = mp.baseName ?? '';
          baseInput.placeholder = t.manualBase;
          baseInput.setAttribute('aria-label', t.manualBase);
          baseInput.addEventListener('change', () => {
            mp.baseName = baseInput.value.trim();
            markConfigChanged();
            refreshInspect();
          });
          const levelInput = make('input', 'trade-num-input upg-mini-num');
          levelInput.type = 'number';
          levelInput.min = '1';
          levelInput.max = '100';
          levelInput.value = mp.itemLevel ?? '';
          levelInput.placeholder = t.manualItemLevel;
          levelInput.setAttribute('aria-label', t.manualItemLevel);
          levelInput.addEventListener('change', () => {
            mp.itemLevel = levelInput.value === '' ? null : Number(levelInput.value);
            markConfigChanged();
            refreshInspect();
          });
          mSlotBar.append(baseInput, levelInput);

          {
            const rmBtn = make('button', 'upg-tiny-x', '×');
            rmBtn.type = 'button';
            rmBtn.title = '移除该手工槽位';
            rmBtn.addEventListener('click', () => {
              draft.manual.positions.splice(mPosIdx, 1);
              markConfigChanged();
              refreshInspect();
            });
            mSlotBar.append(rmBtn);
          }
          card.append(mSlotBar);
          mp.contributions ??= {};
          card.append(renderManualMetricEditor(mp.contributions, t.manualItemMetrics));
        }
      }

      // Affix lock toggle & inline drawer
      if (isSelected && (cur.affixes ?? []).length) {
        const activeLocks = (draft.affixLocksByPos?.[pos.positionId] ?? []).filter(l => l.enabled);
        const lockBtn = make('button', 'button upg-mini-btn', activeLocks.length ? `${t.lockAffixesBtn} (${activeLocks.length})` : t.lockAffixesBtn);
        lockBtn.type = 'button';
        lockBtn.addEventListener('click', () => {
          openAffixLockPos = openAffixLockPos === pos.positionId ? null : pos.positionId;
          renderAll();
        });
        card.append(lockBtn);

        if (openAffixLockPos === pos.positionId) {
          const lockDrawer = make('div', 'upg-affix-lock-drawer');
          for (let aIdx = 0; aIdx < cur.affixes.length; aIdx++) {
            const aff = cur.affixes[aIdx];
            const affKey = aff.modId || aff.affixLinkKey || `idx_${aIdx}`;
            const existingLock = (draft.affixLocksByPos?.[pos.positionId] ?? []).find(l => l.affixKey === affKey);
            const row = make('label', 'upg-affix-lock-row');
            const cbox = make('input');
            cbox.type = 'checkbox';
            cbox.checked = Boolean(existingLock?.enabled);
            cbox.addEventListener('change', () => {
              const list = [...(draft.affixLocksByPos[pos.positionId] ?? [])].filter(l => l.affixKey !== affKey);
              if (cbox.checked) {
                list.push({
                  affixKey: affKey,
                  enabled: true,
                  modId: aff.modId ?? null,
                  affixLinkKey: aff.affixLinkKey ?? null,
                  families: aff.families ?? [],
                  exactModOnly: false,
                  allowHigherTier: true,
                });
              }
              draft.affixLocksByPos[pos.positionId] = list;
              markConfigChanged();
            });
            const txt = pickLangLabel(aff.linesByLang, aff.lines?.join(' / ') || affKey);
            row.append(cbox, make('span', '', `${aff.tier ? `[T${aff.tier}] ` : ''}${txt}`));
            lockDrawer.append(row);
          }
          card.append(lockDrawer);
        }
      }

      grid.append(card);
    }
    sec.append(grid);

    // Solve / Cancel bar
    const solveBar = make('div', 'upg-solve-bar');
    const solveBtn = make('button', 'button primary upg-solve-btn', solving ? t.solvingBtn : t.solveBtn);
    solveBtn.type = 'button';
    solveBtn.id = 'upg-solve-btn';
    solveBtn.disabled = solving;
    solveBtn.addEventListener('click', () => startSolve());
    solveBar.append(solveBtn);
    if (solving) {
      const cancelBtn = make('button', 'button upg-cancel-btn', t.cancelBtn);
      cancelBtn.type = 'button';
      cancelBtn.id = 'upg-cancel-btn';
      cancelBtn.addEventListener('click', () => cancelSolve());
      solveBar.append(cancelBtn);
    }
    sec.append(solveBar);

    return sec;
  }

  function renderPlansSection() {
    const existing = host.querySelector('#upg-plans-sec');
    const sec = buildPlansSectionNode();
    if (existing) existing.replaceWith(sec);
    else host.append(sec);
  }

  function buildPlansSectionNode() {
    const t = ui();
    const sec = make('section', 'panel upg-section upg-plans-sec');
    sec.id = 'upg-plans-sec';
    const head = make('div', 'upg-sec-head');
    head.append(make('h3', '', t.secPlans));
    sec.append(head);

    if (resultStale) {
      const stale = make('p', 'notice upg-stale-banner', t.staleBanner);
      stale.id = 'upg-stale-banner';
      sec.append(stale);
    }

    if (!solveResponse) {
      sec.append(make('p', 'upg-empty-hint', t.noPlansYet));
      return sec;
    }

    const { problem, catalogMeta, solution, tradeBatchesByPlan } = solveResponse;
    const proofs = solution?.proofs ?? {};
    const stats = solution?.stats ?? {};

    // Proof & scope banner (NEVER over-claim when truncated/cancelled/timeout!)
    const proofBar = make('div', 'upg-proof-bar');
    const proofText = proofs.catalogTruncated
      ? t.proofTruncated
      : (proofs.minChanges === 'proven_minimal' ? t.proofMinimal : (proofs.exhaustedAllAllowedLayers ? t.proofOptimal : t.proofBudget));
    proofBar.append(make('span', 'upg-proof-chip', proofText));
    proofBar.append(make('span', 'upg-proof-meta', `耗时 ${stats.elapsedMs ?? 0} ms · 已搜索层 [${(stats.completedLayers ?? []).join(', ')}] · 候选 ${stats.feasibleCount ?? 0} 个可行组合`));
    if (proofs.searchScopeNote) {
      proofBar.append(make('small', 'upg-proof-note', proofs.searchScopeNote));
    }
    sec.append(proofBar);

    const plans = solution?.plans ?? [];
    if (!plans.length) {
      const nearBox = make('div', 'upg-nearmiss-box');
      nearBox.append(make('h4', '', t.nearMissTitle));
      for (const nm of solution?.nearMisses ?? []) {
        const card = make('div', 'upg-nearmiss-card');
        card.append(make('strong', '', `${nm.planId} (更换 ${nm.changedPositionCount} 件)`));
        for (const mm of nm.missingMetrics ?? []) {
          const meta = problem?.metrics?.find(m => m.metricKey === mm.metricKey);
          card.append(make('div', 'upg-nearmiss-line', `${pickLangLabel(meta?.labelByLang, mm.metricKey)}：换后 ${mm.after} / 要求 ${mm.target}（仍差 ${mm.shortfall}）`));
        }
        nearBox.append(card);
      }
      sec.append(nearBox);
      return sec;
    }

    const planGrid = make('div', 'upg-plan-list');
    for (const plan of plans) {
      const reval = revalidatedByPlan[plan.planId] ?? null;
      const validated = reval?.validated ?? plan.validated;
      const difficulty = reval?.difficulty ?? plan.difficulty;
      const batch = reval?.tradeBatch ?? tradeBatchesByPlan?.[plan.planId] ?? { items: [] };

      const card = make('article', 'upg-plan-card');
      card.dataset.planId = plan.planId;

      // Card header with roles + 3 independent status badges
      const pHead = make('div', 'upg-plan-head');
      const roleWrap = make('div', 'upg-plan-roles');
      for (const r of plan.roles ?? ['alternative']) {
        roleWrap.append(make('span', `upg-role-pill is-${r}`, t.roleBadges[r] || r));
      }
      roleWrap.append(make('span', 'upg-swap-count-pill', t.changedN(validated?.changedPositionCount ?? plan.changedPositionCount)));
      pHead.append(roleWrap);

      const statusWrap = make('div', 'upg-status-badges');
      const nStat = validated?.feasibility || 'feasible';
      const mStat = validated?.mechanismStatus || 'clean';
      const trStat = validated?.tradeReadiness?.overall || 'none';
      statusWrap.append(
        make('span', `upg-badge is-num-${nStat}`, t.numStatus[nStat] || nStat),
        make('span', `upg-badge is-mech-${mStat}`, t.mechStatus[mStat] || mStat),
        make('span', `upg-badge is-trade-${trStat}`, t.tradeStatus[trStat] || trStat),
      );
      pHead.append(statusWrap);
      card.append(pHead);

      // Metric comparison table
      const tbl = make('table', 'upg-metric-table');
      const thead = tbl.createTHead().insertRow();
      for (const h of [t.tblMetric, t.tblCur, t.tblTarget, t.tblAfter, t.tblDelta, t.tblShortfall]) {
        const th = make('th', '', h);
        thead.append(th);
      }
      const tbody = tbl.createTBody();
      const involvedPosIds = new Set((validated?.positions ?? []).filter(p => p.changed).map(p => p.positionId));
      for (const m of validated?.metrics ?? []) {
        const netDelta = Number(m.worstCaseAfter ?? m.after ?? 0) - Number(m.before ?? 0);
        const hasGoalOrGuard = m.target != null || m.floor != null || netDelta !== 0;
        if (!hasGoalOrGuard) continue;
        const meta = problem?.metrics?.find(x => x.metricKey === m.metricKey);
        const tr = tbody.insertRow();
        if (m.shortfall > 0) tr.classList.add('is-shortfall');
        const tdName = make('td', '', pickLangLabel(meta?.labelByLang, m.metricKey));
        tr.append(
          tdName,
          make('td', '', fmtNum.format(m.before ?? 0)),
          make('td', '', fmtNum.format(m.target ?? m.floor ?? 0)),
          make('td', '', fmtNum.format(m.worstCaseAfter ?? 0)),
          make('td', netDelta > 0 ? 'stat-higher' : (netDelta < 0 ? 'stat-lower' : ''), netDelta === 0 ? '0' : fmtSigned.format(netDelta)),
          make('td', m.shortfall > 0 ? 'stat-lower' : '', m.shortfall > 0 ? fmtNum.format(m.shortfall) : '—'),
        );
        // Hover metric row to highlight participating slot cards cleanly without crash
        if (involvedPosIds.size) {
          tr.addEventListener('pointerenter', () => {
            for (const el of host.querySelectorAll('.upg-slot-card[data-position-id]')) {
              if (involvedPosIds.has(el.dataset.positionId)) el.classList.add('source-highlight');
            }
          });
          tr.addEventListener('pointerleave', () => {
            for (const el of host.querySelectorAll('.upg-slot-card.source-highlight')) {
              el.classList.remove('source-highlight');
            }
          });
        }
        tbody.append(tr);
      }
      card.append(tbl);

      // Losses & mechanism tradeoffs
      const mechs = validated?.mechanismChanges ?? [];
      if (mechs.length) {
        const mechBox = make('div', 'upg-mech-box');
        for (const mc of mechs) {
          const item = make('div', 'upg-mech-item' + (mc.needsReview ? ' is-review' : ''), `[${mc.positionId}] ${mc.text}`);
          mechBox.append(item);
        }
        if (mechs.some(mc => mc.needsReview)) {
          mechBox.append(make('p', 'upg-review-warn', t.reviewWarnNote));
        }
        card.append(mechBox);
      }

      // Per-position replacement cards + editable relaxed purchase thresholds
      const posBox = make('div', 'upg-plan-positions');
      for (const batchEntry of batch.items ?? []) {
        const posId = batchEntry.positionId;
        const posSummary = validated?.positions?.find(p => p.positionId === posId);
        const reqAffixIdxs = new Set(difficulty?.requiredAffixIndexesByPos?.[posId] ?? []);
        const thMap = editedThresholdsByPlanPos?.[plan.planId]?.[posId] ?? difficulty?.relaxedThresholdsByPos?.[posId] ?? {};
        const posCard = make('div', 'upg-pos-delivery-card');

        const pTop = make('div', 'upg-pos-del-top');
        pTop.append(make('strong', '', `${batchEntry.slotKey || posId}: ${batchEntry.draft?.baseName || batchEntry.label}`));
        const rdPill = make('span', `upg-badge is-trade-${batchEntry.readiness}`, t.tradeStatus[batchEntry.readiness] || batchEntry.readiness);
        pTop.append(rdPill);
        posCard.append(pTop);

        if (posSummary?.removed && Object.keys(posSummary.removed).length) {
          const rmTxt = Object.entries(posSummary.removed).map(([k, v]) => {
            const meta = problem?.metrics?.find(x => x.metricKey === k);
            return `${pickLangLabel(meta?.labelByLang, k)} ${fmtSigned.format(-v)}`;
          }).join(' · ');
          posCard.append(make('div', 'upg-pos-removed', `${t.oldRemoved}：${rmTxt}`));
        }

        // Editable thresholds per active affix
        const bottlenecks = (difficulty?.bottlenecks ?? []).filter(b => b.positionId === posId);
        const thList = make('div', 'upg-th-list');
        const entries = Object.entries(thMap ?? {});
        if (entries.length) {
          thList.append(make('div', 'upg-th-title', t.newNeeded));
          const langNow = getLang?.() || 'cn';
          const affixRows = batchEntry.draft?.stats ?? [];
          let fallbackCursor = 0;
          for (const [idxStr, comps] of entries) {
            const idxNum = Number(idxStr);
            const isReq = reqAffixIdxs.has(idxNum);
            const statRow = affixRows.find(r => r.origAffixIdx === idxNum)
              ?? (isReq ? affixRows[fallbackCursor++] : null);
            const bItem = (statRow?.modId ? bottlenecks.find(b => b.modId === statRow.modId) : null)
              ?? (isReq ? bottlenecks.find(b => String(b.modId) === String(statRow?.modId)) : null)
              ?? null;
            if (!statRow && !isReq) continue;
            const implicitLabel = { cn: '基底 · ', tw: '基底 · ', en: 'Implicit · ' }[langNow] || '基底 · ';
            const rowTitle = (statRow?.group === 'implicit' ? implicitLabel : '') + (statRow?.textByLang?.[langNow]
              || statRow?.textByLang?.cn
              || bItem?.modId
              || `词缀 #${idxNum + 1}`);
            for (let c = 0; c < (comps?.length ?? 0); c++) {
              const comp = comps[c];
              const thRow = make('div', 'upg-th-row');
              thRow.append(make('span', 'upg-th-lbl', `${rowTitle} ≥`));
              const minInp = make('input', 'trade-num-input upg-th-num');
              minInp.type = 'number';
              minInp.step = 'any';
              minInp.value = comp.min ?? '';
              minInp.addEventListener('change', () => {
                if (!editedThresholdsByPlanPos[plan.planId]) editedThresholdsByPlanPos[plan.planId] = JSON.parse(JSON.stringify(difficulty?.relaxedThresholdsByPos ?? {}));
                if (!editedThresholdsByPlanPos[plan.planId][posId]) editedThresholdsByPlanPos[plan.planId][posId] = {};
                if (!editedThresholdsByPlanPos[plan.planId][posId][idxStr]) editedThresholdsByPlanPos[plan.planId][posId][idxStr] = JSON.parse(JSON.stringify(comps));
                editedThresholdsByPlanPos[plan.planId][posId][idxStr][c].min = minInp.value === '' ? null : Number(minInp.value);
                triggerRevalidate(plan);
              });
              thRow.append(minInp);
              const tierNum = statRow?.tier ?? bItem?.tier ?? null;
              if (tierNum) thRow.append(make('span', 'upg-tier-pill', `T${tierNum}`));
              thList.append(thRow);
            }
          }
        }
        posCard.append(thList);

        if (batchEntry.manualReviewItems?.length) {
          const revBox = make('ul', 'upg-manual-rev-list');
          for (const mr of batchEntry.manualReviewItems) {
            revBox.append(make('li', '', `复核：${mr.text} — ${mr.reason}`));
          }
          posCard.append(revBox);
        }

        // Per-piece trade actions
        const pActions = make('div', 'upg-pos-del-actions');
        const editBtn = make('button', 'button upg-mini-btn', t.editTradeBtn);
        editBtn.type = 'button';
        editBtn.disabled = resultStale;
        editBtn.addEventListener('click', async () => {
          const fresh = await fetchFreshTradeDraft(plan, posId, batchEntry.readiness !== 'exact');
          if (fresh?.draft) onOpenTradeSpec?.(fresh.draft, { label: fresh.label });
        });
        pActions.append(editBtn);

        const openExact = batchEntry.readiness === 'exact' && !resultStale;
        const linkBtn = make('button', openExact ? 'button primary upg-mini-btn' : 'button upg-mini-btn', openExact ? t.openTradeExactBtn : t.openTradeBroadBtn);
        linkBtn.type = 'button';
        linkBtn.disabled = resultStale || batchEntry.readiness === 'blocked' || batchEntry.readiness === 'unmapped';
        linkBtn.addEventListener('click', async () => {
          const fresh = await fetchFreshTradeDraft(plan, posId, !openExact);
          const url = fresh?.compiled?.tradeUrl;
          if (url) window.open(url, '_blank', 'noopener,noreferrer');
          else onNotice?.('暂无可用的官方市集链接。');
        });
        pActions.append(linkBtn);

        posCard.append(pActions);
        posBox.append(posCard);
      }
      card.append(posBox);

      // Plan-level Add to Wishlist (this single plan ONLY, with dedupeKey)
      if ((batch.items ?? []).length) {
        const wlBtn = make('button', 'button primary upg-wl-plan-btn', t.addWishlistBtn);
        wlBtn.type = 'button';
        wlBtn.disabled = resultStale;
        wlBtn.addEventListener('click', async () => {
          wlBtn.disabled = true;
          wlBtn.textContent = t.addingWishlistBtn;
          try {
            const lang = ['tw', 'cn', 'en'].includes(getLang?.()) ? getLang() : 'cn';
            const res = await api('/api/trade/wishlist/batch', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                mode: 'append',
                sourceTag: 'upgrade-planner',
                allowDropUnresolved: true,
                lang,
                items: batch.items.map(it => ({
                  id: it.candidateId,
                  label: it.label,
                  dedupeKey: it.dedupeKey,
                  planTag: it.planTag,
                  note: [it.acceptedLossesNote, ...it.manualReviewItems.map(m => m.text)].filter(Boolean).join(' | '),
                  spec: it.draft,
                })),
              }),
            });
            if (res?.wishlist) onWishlistUpdated?.(res.wishlist, { openDrawer: true });
            onNotice?.(`预购清单已更新：新增 ${res.addedCount ?? 0} 件，去重更新 ${res.dedupedCount ?? 0} 件${res.failedCount ? `，失败 ${res.failedCount} 件` : ''}。`);
          } catch (err) {
            onNotice?.(err.message || '加入预购清单失败');
          } finally {
            wlBtn.disabled = resultStale;
            wlBtn.textContent = t.addWishlistBtn;
          }
        });
        card.append(wlBtn);
      }

      planGrid.append(card);
    }
    sec.append(planGrid);
    return sec;
  }

  function renderAll() {
    if (!isOpenFlag) return;
    hideTooltip?.();
    host.replaceChildren(
      renderHeader(),
      renderGoalsAndGuardsSection(),
      renderPositionsSection(),
      buildPlansSectionNode(),
    );
  }

  async function open({ mode = null, prefillGoal = null } = {}) {
    const previousInputs = JSON.stringify({
      sourceMode: draft.sourceMode,
      sourceMask: draft.sourceMask,
      weaponSet: draft.weaponSet,
    });
    if (mode === 'manual' || !getBuild?.()) draft.sourceMode = 'manual';
    else if (mode === 'build') draft.sourceMode = 'build';
    if (!draft.sourceMask && getBuild?.()) {
      const m = getModifierSources?.();
      if (m) draft.sourceMask = { ...m };
    }
    if (draft.sourceMode === 'build') {
      draft.weaponSet = getWeaponSet?.() ?? draft.weaponSet ?? 1;
    }
    if (previousInputs !== JSON.stringify({
      sourceMode: draft.sourceMode,
      sourceMask: draft.sourceMask,
      weaponSet: draft.weaponSet,
    })) markConfigChanged();
    isOpenFlag = true;
    host.hidden = false;
    await refreshInspect();
    if (prefillGoal?.metricKey) {
      addGoalByMetric(prefillGoal.metricKey, prefillGoal);
    }
    renderAll();
  }

  function close() {
    isOpenFlag = false;
    host.hidden = true;
    hideTooltip?.();
    onClose?.();
  }

  return {
    open,
    close,
    isOpen: () => isOpenFlag,
    rerenderLang: () => { if (isOpenFlag) renderAll(); },
    onContextChanged: () => {
      markConfigChanged();
      if (isOpenFlag) refreshInspect();
    },
  };
}
