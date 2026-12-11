import { isPlannerAdditiveRow, plannerRowValue, plannerSourceValue } from './modifier-projection.js';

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
    nearMissTitle: '尚未找到同時滿足全部目標與鎖定保底的組合',
    jointConflictTitle: '在目前候選範圍內，這些目標與鎖定保底無法同時滿足',
    boundExceededTitle: '部分單項要求已超出目前候選範圍',
    boundScopeNote: '以下按每項屬性獨立估計。各項可能取自不同候選，仍需驗證同一套裝備能否同時達標。',
    boundSummary: (before, target) => `目前 ${before}，要求 ${target}`,
    boundRange: (after, gap, lower) => `目前候選的單項樂觀${lower ? '下' : '上'}限 ${after}${gap ? `，仍差 ${gap}` : ''}`,
    boundFormula: (fixed, selected, target) => `固定來源 ${fixed} ＋ 所選物品至少 ${selected} ＝ 要求 ${target}`,
    boundCarriers: (max, count) => `所選物品單件最高 ${max}，至少 ${count} 件需帶有此屬性`,
    boundChanges: count => `僅考慮此項要求，至少需更換 ${count} 件`,
    checkedExamples: '已檢查的未達標組合示例',
    unchangedGaps: '未更換物品時的目標缺口',
    exampleChanges: count => `更換 ${count} 件`,
    exampleGap: (after, target, gap) => `換後 ${after}，要求 ${target}，仍差 ${gap}`,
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
    nearMissTitle: '尚未找到同时满足全部目标与锁定保底的组合',
    jointConflictTitle: '在当前候选范围内，这些目标与锁定保底无法同时满足',
    boundExceededTitle: '部分单项要求已超出当前候选范围',
    boundScopeNote: '以下按每项属性独立估计。各项可能取自不同候选，仍需验证同一套装备能否同时达标。',
    boundSummary: (before, target) => `当前 ${before}，要求 ${target}`,
    boundRange: (after, gap, lower) => `当前候选的单项乐观${lower ? '下' : '上'}限 ${after}${gap ? `，仍差 ${gap}` : ''}`,
    boundFormula: (fixed, selected, target) => `固定来源 ${fixed} ＋ 所选物品至少 ${selected} ＝ 要求 ${target}`,
    boundCarriers: (max, count) => `所选物品单件最高 ${max}，至少 ${count} 件需带有此属性`,
    boundChanges: count => `仅考虑此项要求，至少需更换 ${count} 件`,
    checkedExamples: '已检查的未达标组合示例',
    unchangedGaps: '未更换物品时的目标缺口',
    exampleChanges: count => `更换 ${count} 件`,
    exampleGap: (after, target, gap) => `换后 ${after}，要求 ${target}，仍差 ${gap}`,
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
    nearMissTitle: 'No combination found meeting all goals and locked floors together',
    jointConflictTitle: 'These goals and locked floors cannot be satisfied together within the current candidates',
    boundExceededTitle: 'Some individual requirements exceed the current candidate range',
    boundScopeNote: 'Each metric is estimated independently and may use different candidates. A single loadout must still satisfy all requirements together.',
    boundSummary: (before, target) => `Current ${before}, required ${target}`,
    boundRange: (after, gap, lower) => `Optimistic individual ${lower ? 'lower' : 'upper'} bound in current candidates ${after}${gap ? `, shortfall ${gap}` : ''}`,
    boundFormula: (fixed, selected, target) => `Fixed sources ${fixed} + selected items at least ${selected} = required ${target}`,
    boundCarriers: (max, count) => `Selected items contribute at most ${max} each, requiring at least ${count} items with this stat`,
    boundChanges: count => `This requirement alone needs at least ${count} replacements`,
    checkedExamples: 'Examples of checked combinations with unmet requirements',
    unchangedGaps: 'Goal shortfalls with all current items kept',
    exampleChanges: count => `${count} replacements`,
    exampleGap: (after, target, gap) => `After ${after}, required ${target}, shortfall ${gap}`,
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
    constraintSourcesByMetric: {},
    lockedSourcesByMetric: {},
    guardOnlyKeys: undefined,
    swappablePositionIds: null,
    affixLocksByPos: {},
    baseMode: 'helpful_and_original',
    rankingMode: 'default_easy',
    allowMaxRoll: true,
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

export function setupUpgradePlanner({
  $, api, make, art, getLang, getBuild, getReference,
  getWeaponSet, getReferenceWeaponSet, getModifierSources,
  projectLedgerRow, shouldIncludeFilteredRow, canCompareLedgerRow,
  describeOnHover, hideTooltip, highlightSource,
  onOpenTradeSpec, onWishlistUpdated, onNotice, onClose,
  onWorkspaceRender,
}) {
  const host = $('upgrade-planner-page');
  if (!host) return null;

  let isOpenFlag = false;
  let draft = createDefaultDraft();
  let inspectData = null;
  let metricCatalog = [];
  let solveResponse = null;
  let resultStale = false;
  let configRevision = 0;
  let sessionRevision = 0;
  let inspectRevision = 0;
  let solving = false;
  let activeRequestId = null;
  let openAffixLockPos = null;
  let changedPoolKeys = new Set();
  let workspaceSearch = '';
  let workspaceSearchRevision = 0;
  let workspaceSearchDebounceTimer = null;
  const searchedWorkspaceMetrics = new Map();
  let workspaceReviewOpen = false;
  let inspectError = null;
  let inspecting = false;
  let workspaceSolveButton = null;
  let latestPlanningOverlay = null;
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

  function unavailableGoalReason(goal) {
    if (draft.sourceMode !== 'build' || !getBuild?.()) return '';
    const keys = goal.type === 'tripleResist' || goal.metricKey === 'tripleResist'
      ? ['stat:FireResist:points:global', 'stat:ColdResist:points:global', 'stat:LightningResist:points:global']
      : [goal.metricKey];
    const lang = getLang?.() ?? 'tw';
    const sourceReason = keys.map(inactiveConstraintReason).find(Boolean);
    if (sourceReason) return sourceReason;
    if (goal.mode === 'delta' && keys.some(key => !Number.isFinite(inspectData?.problem?.baselineValues?.[key]))) {
      return lang === 'en' ? 'No calculable baseline for the current sources'
        : lang === 'tw' ? '目前來源沒有可計算的基準值' : '当前来源没有可计算的基线值';
    }
    if (['match_reference', 'reference_plus'].includes(goal.mode)) {
      const ref = getReference?.();
      if (!ref) return lang === 'en' ? 'Load a reference build to use this goal'
        : lang === 'tw' ? '需要載入參照配裝' : '需要加载参照配装';
      const cur = getBuild?.();
      const ledger = cur?.modifierLedgers?.[draft.weaponSet] ?? cur?.modifierLedger;
      const refLedger = ref.modifierLedgers?.[getReferenceWeaponSet?.() || draft.weaponSet] ?? ref.modifierLedger;
      const mask = effectiveSourceMask();
      if (keys.some(key => {
        const refRow = refLedger?.rows?.find(row => row.rowKey === key);
        const curRow = ledger?.rows?.find(row => row.rowKey === key) ?? refRow;
        return !refRow || !Number.isFinite(plannerRowValue(projectLedgerRow?.(refRow, mask)))
          || (canCompareLedgerRow && !canCompareLedgerRow(curRow, ledger, refLedger, mask).comparable);
      })) return lang === 'en' ? 'No comparable reference value for the current sources'
        : lang === 'tw' ? '目前來源下無可比較的參照值' : '当前来源下无可比较的参照值';
    }
    return '';
  }

  function inactiveConstraintReason(metricKey) {
    if (draft.sourceMode !== 'build') return '';
    const build = getBuild?.();
    const ledger = build?.modifierLedgers?.[draft.weaponSet] ?? build?.modifierLedger;
    const row = ledger?.rows?.find(entry => entry.rowKey === metricKey);
    const groups = row?.groups ?? row?.filteredGroups;
    const sources = draft.constraintSourcesByMetric?.[metricKey]
      ?? ['equipment', 'tree', 'jewel'].filter(type => groups?.[type]?.sources?.length);
    const mask = effectiveSourceMask();
    if (!sources.length || sources.some(type => mask[type])) return '';
    const lang = getLang?.() ?? 'tw';
    return lang === 'en' ? 'The sources for this constraint are disabled'
      : lang === 'tw' ? '此約束對應的來源已關閉' : '此约束对应的来源已关闭';
  }

  function bindConstraintSources(metricKey, sourceKeys = null) {
    if (draft.sourceMode !== 'build') return;
    const build = getBuild?.();
    const ledger = build?.modifierLedgers?.[draft.weaponSet] ?? build?.modifierLedger;
    const row = ledger?.rows?.find(entry => entry.rowKey === metricKey);
    const groups = row?.groups ?? row?.filteredGroups;
    const mask = effectiveSourceMask();
    const enabled = ['equipment', 'tree', 'jewel'].filter(type => mask[type]);
    const contributing = enabled.filter(type => groups?.[type]?.sources?.some(source =>
      !sourceKeys || sourceKeys.includes(source.sourceKey)));
    draft.constraintSourcesByMetric[metricKey] = contributing.length ? contributing : enabled;
  }

  function getExplicitGuardFloor(metricKey) {
    const floor = draft.explicitGuards?.[metricKey];
    if (!Number.isFinite(floor) || inactiveConstraintReason(metricKey)) return null;
    if (draft.sourceMode !== 'build' || !onWorkspaceRender) return floor;
    const baseline = inspectData?.problem?.baselineValues?.[metricKey];
    if (!Number.isFinite(baseline)) return floor;
    const lockedKeys = draft.lockedSourcesByMetric?.[metricKey];
    if (!lockedKeys?.length) return baseline;
    const build = getBuild?.();
    const ledger = build?.modifierLedgers?.[draft.weaponSet] ?? build?.modifierLedger;
    const row = ledger?.rows?.find(entry => entry.rowKey === metricKey);
    const projected = row && projectLedgerRow?.(row, effectiveSourceMask());
    if (!projected) return floor;
    const selectedSlots = new Set((inspectData?.problem?.positions ?? [])
      .filter(position => draft.swappablePositionIds?.includes(position.positionId)
        && position.lockReason !== 'source_excluded' && position.lockReason !== 'requires_tree_recalc')
      .map(position => position.slotKey));
    const sources = [...(projected?.filteredGroups?.equipment?.sources ?? []), ...(projected?.filteredGroups?.jewel?.sources ?? [])]
      .filter(source => selectedSlots.has(source.slotKey));
    const unlockedValue = sources.filter(source => !lockedKeys.includes(source.sourceKey))
      .reduce((sum, source) => sum + (plannerSourceValue(row, source) || 0), 0);
    return Number((baseline - unlockedValue).toFixed(4));
  }

  function getReferenceGoalTarget(goal) {
    if (!goal || unavailableGoalReason(goal)) return null;
    const ref = getReference?.();
    const ledger = ref?.modifierLedgers?.[getReferenceWeaponSet?.() || draft.weaponSet] ?? ref?.modifierLedger;
    const row = ledger?.rows?.find(entry => entry.rowKey === goal.metricKey);
    const value = plannerRowValue(projectLedgerRow?.(row, effectiveSourceMask()));
    if (!Number.isFinite(value)) return null;
    return Number((value + (goal.mode === 'reference_plus' ? Number(goal.delta || 0) : 0)).toFixed(4));
  }

  function expandBuildGoals() {
    const goals = draft.goals.flatMap(goal => goal.type === 'tripleResist' || goal.metricKey === 'tripleResist'
      ? ['stat:FireResist:points:global', 'stat:ColdResist:points:global', 'stat:LightningResist:points:global']
        .map(metricKey => ({ ...goal, type: 'metric', metricKey }))
      : [goal]);
    draft.goals = [...new Map(goals.map(goal => [goal.metricKey, goal])).values()];
  }

  function renderPausedGoals() {
    const paused = draft.goals.filter(goal => unavailableGoalReason(goal));
    for (const metricKey of Object.keys(draft.explicitGuards ?? {})) {
      if (inactiveConstraintReason(metricKey) && !paused.some(goal => goal.metricKey === metricKey)) {
        paused.push({ metricKey, mode: 'guard' });
      }
    }
    if (!paused.length) return null;
    const lang = getLang?.() ?? 'tw';
    const box = make('div', 'notice upg-paused-goals');
    box.setAttribute('role', 'status');
    box.append(make('strong', '', lang === 'en' ? 'Paused goals and floors (excluded from this calculation)'
      : lang === 'tw' ? '暫停的目標與保底（此次不參與計算）' : '暂停的目标与保底（本次不参与计算）'));
    for (const goal of paused) {
      const metric = (inspectData?.problem?.metrics ?? []).find(entry => entry.metricKey === goal.metricKey)
        ?? metricCatalog.find(entry => entry.metricKey === goal.metricKey)
        ?? searchedWorkspaceMetrics.get(goal.metricKey) ?? goal.metricMeta;
      const row = make('div', 'upg-paused-goal');
      row.dataset.metricKey = goal.metricKey;
      const label = pickLangLabel(metric?.labelByLang, goal.metricKey);
      row.append(make('span', '', `${label} · ${unavailableGoalReason(goal)}`));
      const remove = make('button', 'button upg-mini-btn', lang === 'en' ? 'Remove' : '移除');
      remove.type = 'button';
      remove.setAttribute('aria-label', `${remove.textContent} ${label}`);
      remove.addEventListener('click', () => {
        const index = draft.goals.indexOf(goal);
        if (index >= 0) draft.goals.splice(index, 1);
        delete draft.explicitGuards[goal.metricKey];
        delete draft.lockedSourcesByMetric[goal.metricKey];
        delete draft.constraintSourcesByMetric[goal.metricKey];
        draft.guardOnlyKeys = draft.guardOnlyKeys?.filter(key => key !== goal.metricKey) ?? draft.guardOnlyKeys;
        draft.allowLossKeys = [...new Set([...(draft.allowLossKeys ?? []), goal.metricKey])];
        markConfigChanged();
        renderAll();
      });
      row.append(remove);
      box.append(row);
    }
    return box;
  }

  function buildProblemPayload() {
    const mask = effectiveSourceMask();
    const curBuild = getBuild?.();
    const refBuild = getReference?.();
    const useBuild = draft.sourceMode === 'build' && Boolean(curBuild);

    const activeSwappableIds = useBuild && inspectData?.problem?.positions?.length
      ? (draft.swappablePositionIds ?? []).filter(id => {
          const pos = inspectData.problem.positions.find(p => p.positionId === id);
          return pos && pos.lockReason !== 'source_excluded' && pos.lockReason !== 'requires_tree_recalc'
            && (!onWorkspaceRender || pos.currentItem?.instanceId);
        })
      : draft.swappablePositionIds;
    const swappableSet = Array.isArray(activeSwappableIds) ? new Set(activeSwappableIds) : null;

    const affixLocks = [];
    for (const [posId, list] of Object.entries(draft.affixLocksByPos ?? {})) {
      if (useBuild && swappableSet && !swappableSet.has(posId)) continue;
      for (const l of list ?? []) {
        if (!l?.enabled) continue;
        if (useBuild && onWorkspaceRender) {
          const item = inspectData?.problem?.positions?.find(pos => pos.positionId === posId)?.currentItem;
          if (!l.preserveCurrent || item?.instanceId !== l.instanceId) continue;
        }
        affixLocks.push({ positionId: posId, ...l });
      }
    }

    const guards = [];
    for (const metricKey of Object.keys(draft.explicitGuards ?? {})) {
      const floorValue = getExplicitGuardFloor(metricKey);
      if (Number.isFinite(floorValue)) {
        guards.push({ metricKey, floorValue });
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
      swappablePositionIds: activeSwappableIds,
      goals: (draft.goals ?? []).filter(goal => !unavailableGoalReason(goal)).map(g => ({ ...g })),
      guards,
      allowLossKeys: draft.allowLossKeys ?? [],
      guardOnlyKeys: draft.guardOnlyKeys?.filter(key => !inactiveConstraintReason(key)) ?? null,
      defaultGuardExisting: true,
      affixLocks,
    };
  }

  async function refreshInspect() {
    const revision = ++inspectRevision;
    inspecting = true;
    inspectError = null;
    if (workspaceSolveButton) workspaceSolveButton.disabled = true;
    try {
      const payload = buildProblemPayload();
      // Pass inspect request without throwing on initial incomplete reference goals
      const inspectPayload = { ...payload, affixLocks: [], goals: draft.sourceMode === 'build' ? []
        : (payload.goals ?? []).filter(g => g.mode === 'absolute' ? Number.isFinite(Number(g.target)) : true) };
      let data;
      try {
        data = await api('/api/upgrade/inspect', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ problemInput: inspectPayload, includePositionPotentials: draft.sourceMode !== 'build' }),
        });
      } catch {
        data = await api('/api/upgrade/inspect', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ problemInput: { ...inspectPayload, goals: [] }, includePositionPotentials: draft.sourceMode !== 'build' }),
        });
      }
      if (revision !== inspectRevision) return;
      inspectData = data;
      if (draft.sourceMode === 'build' && onWorkspaceRender) {
        const allPositions = data.problem?.positions ?? [];
        const validBuildPosIds = new Set(allPositions
          .filter(pos => pos.lockReason !== 'requires_tree_recalc' && pos.currentItem?.instanceId)
          .map(pos => pos.positionId));
        const eligible = allPositions.filter(pos =>
          pos.lockReason !== 'source_excluded' && pos.lockReason !== 'requires_tree_recalc' && pos.currentItem?.instanceId
        );
        const eligibleIds = new Set(eligible.map(pos => pos.positionId));
        draft.swappablePositionIds = (draft.swappablePositionIds ?? []).filter(id => validBuildPosIds.has(id));
        const activeCount = draft.swappablePositionIds.filter(id => eligibleIds.has(id)).length;
        if (!activeCount && eligible.length) {
          draft.swappablePositionIds = [...new Set([...draft.swappablePositionIds, eligible[0].positionId])];
        }
        persistDraft();
      }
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
      inspectData = null;
      inspectError = err.message || '检视规划状态失败';
      onNotice?.(inspectError);
    }
    if (revision !== inspectRevision) return;
    inspecting = false;
    renderAll();
  }

  async function startSolve() {
    if (solving || inspecting) return;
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
    const unlockedCount = (inspectData?.problem?.positions ?? []).filter(p =>
      p.lockReason !== 'source_excluded' && p.lockReason !== 'requires_tree_recalc'
      && (Array.isArray(draft.swappablePositionIds) ? draft.swappablePositionIds.includes(p.positionId) : !p.locked)
    ).length;
    if (draft.sourceMode === 'build' && inspectData && unlockedCount === 0) {
      onNotice?.('请先至少勾选 1 个允许替换的部位。');
      return;
    }

    solving = true;
    onNotice?.('');
    const solveRevision = configRevision;
    const requestId = `upg_ui_${Date.now().toString(36)}_${solveRevision}`;
    activeRequestId = requestId;
    editedThresholdsByPlanPos = {};
    revalidatedByPlan = {};
    renderAll();

    try {
      const lang = ['tw', 'cn', 'en'].includes(getLang?.()) ? getLang() : 'cn';
      const realm = (() => { try { return localStorage.getItem('poe2_trade_realm') || 'intl'; } catch { return 'intl'; } })();
      const league = (() => { try { return localStorage.getItem(`poe2_trade_league_explicit_${realm}`) === '1' ? (localStorage.getItem(`poe2_trade_league_${realm}`) || null) : null; } catch { return null; } })();

      const res = await api('/api/upgrade/solve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requestId,
          problemInput,
          catalogOptions: {
            maxCandidatesPerPosition: 45,
            baseMode: draft.baseMode || 'helpful_and_original',
          },
          searchLimits: {
            maxPlans: 3,
            timeoutMs: 5000,
            rankingMode: draft.rankingMode || 'default_easy',
            allowMaxRoll: draft.allowMaxRoll !== false,
            ...(draft.maxChangedPositions ? { maxChangedPositions: Number(draft.maxChangedPositions) } : {}),
          },
          realm,
          league,
          lang,
        }),
      });
      if (activeRequestId !== requestId) return;
      solveResponse = res;
      resultStale = solveRevision !== configRevision;
    } catch (err) {
      if (activeRequestId === requestId) onNotice?.(err.message || '求解失败');
    } finally {
      if (activeRequestId === requestId) {
        solving = false;
        activeRequestId = null;
        renderAll();
      }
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
    const response = solveResponse;
    const session = sessionRevision;
    const planId = plan.planId;
    const ov = editedThresholdsByPlanPos[planId] ?? {};
    const realm = (() => { try { return localStorage.getItem('poe2_trade_realm') || 'intl'; } catch { return 'intl'; } })();
    const league = (() => { try { return localStorage.getItem(`poe2_trade_league_explicit_${realm}`) === '1' ? (localStorage.getItem(`poe2_trade_league_${realm}`) || null) : null; } catch { return null; } })();
    const lang = ['tw', 'cn', 'en'].includes(getLang?.()) ? getLang() : 'cn';

    try {
      const reval = await api('/api/upgrade/revalidate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cacheKey: response.cacheKey,
          planId,
          replacements: plan.replacements,
          thresholdOverridesByPos: ov,
          requiredAffixIndexesByPos: plan.difficulty?.requiredAffixIndexesByPos ?? {},
          realm,
          league,
          lang,
        }),
      });
      if (!isOpenFlag || session !== sessionRevision || response !== solveResponse) return;
      revalidatedByPlan[planId] = reval;
      renderPlansSection();
    } catch (err) {
      if (isOpenFlag && session === sessionRevision && response === solveResponse) {
        onNotice?.(err.message || '复验采购门槛失败');
      }
    }
  }

  async function fetchFreshTradeDraft(plan, posId, allowBroad = false) {
    if (!solveResponse?.cacheKey) return null;
    const response = solveResponse;
    const session = sessionRevision;
    const realm = (() => { try { return localStorage.getItem('poe2_trade_realm') || 'intl'; } catch { return 'intl'; } })();
    const league = (() => { try { return localStorage.getItem(`poe2_trade_league_explicit_${realm}`) === '1' ? (localStorage.getItem(`poe2_trade_league_${realm}`) || null) : null; } catch { return null; } })();
    const lang = ['tw', 'cn', 'en'].includes(getLang?.()) ? getLang() : 'cn';
    const posOv = editedThresholdsByPlanPos?.[plan.planId]?.[posId] ?? null;

    const fresh = await api('/api/upgrade/trade-draft', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        cacheKey: response.cacheKey,
        planId: plan.planId,
        positionId: posId,
        thresholdOverrides: posOv,
        realm,
        league,
        lang,
        allowBroad,
      }),
    });
    return isOpenFlag && session === sessionRevision && response === solveResponse ? fresh : null;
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
    if (draft.sourceMode === 'build') {
      expandBuildGoals();
      const keys = metricKey === 'tripleResist'
        ? ['stat:FireResist:points:global', 'stat:ColdResist:points:global', 'stat:LightningResist:points:global']
        : [metricKey];
      for (const key of keys) bindConstraintSources(key);
      persistDraft();
      renderAll();
    }
    else refreshInspect();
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
    const goalKeySet = new Set(draft.goals.filter(goal => !unavailableGoalReason(goal)).flatMap(goal =>
      goal.type === 'tripleResist' || goal.metricKey === 'tripleResist'
        ? ['stat:FireResist:points:global', 'stat:ColdResist:points:global', 'stat:LightningResist:points:global']
        : [goal.metricKey]));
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

  function renderPlanningLimits({ includeQuickGoals = false } = {}) {
    const t = ui();
    const lang = getLang?.() ?? 'tw';
    const wrap = make('div', 'upg-limits-wrap');
    const opts = make('div', 'upg-pos-controls');

    const baseSel = make('select', 'compact-select upg-base-sel');
    baseSel.setAttribute('aria-label', t.baseModeLabel);
    baseSel.append(new Option(`${t.baseModeLabel}: ${t.baseHelpful}`, 'helpful_and_original'));
    baseSel.append(new Option(`${t.baseModeLabel}: ${t.baseOriginal}`, 'original_only'));
    baseSel.value = draft.baseMode || 'helpful_and_original';
    baseSel.addEventListener('change', () => {
      draft.baseMode = baseSel.value;
      markConfigChanged();
    });
    opts.append(baseSel);

    const rankSel = make('select', 'compact-select upg-rank-sel');
    rankSel.setAttribute('aria-label', lang === 'en' ? 'Plan Ranking' : '方案排序');
    rankSel.append(new Option(lang === 'en' ? 'Sort: Easy Purchase' : lang === 'tw' ? '排序: 預設易達成' : '排序: 默认易达成', 'default_easy'));
    rankSel.append(new Option(lang === 'en' ? 'Sort: Fewest Affixes' : lang === 'tw' ? '排序: 極值最省詞綴' : '排序: 极值最省词缀', 'extreme_min_affixes'));
    rankSel.append(new Option(lang === 'en' ? 'Sort: Fewest Swaps' : lang === 'tw' ? '排序: 最少換件' : '排序: 最少换件', 'min_changes'));
    rankSel.value = draft.rankingMode || 'default_easy';
    rankSel.addEventListener('change', () => {
      draft.rankingMode = rankSel.value;
      markConfigChanged();
    });
    opts.append(rankSel);

    const maxWrap = make('label', 'upg-max-swap-lbl');
    maxWrap.append(make('span', '', t.maxChangeLabel));
    const maxInp = make('input', 'trade-num-input upg-mini-num');
    maxInp.type = 'number';
    maxInp.min = '1';
    maxInp.max = '12';
    maxInp.placeholder = '∞';
    maxInp.value = draft.maxChangedPositions ?? '';
    const updateMaxChanges = () => {
      const v = Number(maxInp.value);
      const next = Number.isInteger(v) && v >= 1 ? v : null;
      if (draft.maxChangedPositions !== next) {
        draft.maxChangedPositions = next;
        markConfigChanged();
      }
    };
    maxInp.addEventListener('input', updateMaxChanges);
    maxInp.addEventListener('change', updateMaxChanges);
    maxWrap.append(maxInp);
    opts.append(maxWrap);

    const maxRollLbl = make('label', 'upg-maxroll-lbl');
    const maxRollCb = make('input');
    maxRollCb.type = 'checkbox';
    maxRollCb.checked = draft.allowMaxRoll !== false;
    maxRollCb.addEventListener('change', () => {
      draft.allowMaxRoll = Boolean(maxRollCb.checked);
      markConfigChanged();
    });
    maxRollLbl.append(maxRollCb, make('span', '', lang === 'en' ? 'Allow Max Roll' : lang === 'tw' ? '允許滿 Roll' : '允许满 Roll'));
    opts.append(maxRollLbl);
    wrap.append(opts);

    if (includeQuickGoals && draft.sourceMode === 'build') {
      const qBar = make('div', 'upg-quick-goals');
      const triBtn = make('button', 'button upg-mini-btn', t.addTripleRes);
      triBtn.type = 'button';
      triBtn.addEventListener('click', () => addGoalByMetric('tripleResist'));
      qBar.append(triBtn);

      if (getReference?.()) {
        const refBtn = make('button', 'button upg-mini-btn', lang === 'en' ? '+ Match Reference (Resist)' : lang === 'tw' ? '+ 追齊參照三抗' : '+ 对照参照三抗');
        refBtn.type = 'button';
        refBtn.addEventListener('click', () => {
          for (const rk of ['stat:FireResist:points:global', 'stat:ColdResist:points:global', 'stat:LightningResist:points:global']) {
            if (!draft.goals.some(g => g.metricKey === rk)) {
              draft.goals.push({ type: 'metric', metricKey: rk, mode: 'match_reference', delta: 0 });
            }
          }
          markConfigChanged();
          renderAll();
        });
        qBar.append(refBtn);
      }
      wrap.append(qBar);
    }

    return includeQuickGoals ? wrap : opts;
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
    const opts = renderPlanningLimits();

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
    head.append(make('h3', '', draft.sourceMode === 'build' ? t.secPlans.replace(/^\d+\.\s*/, '') : t.secPlans));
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
    const plans = solution?.plans ?? [];
    const lang = getLang?.() ?? 'tw';
    const incompleteSearch = lang === 'en' ? 'Search incomplete' : lang === 'tw' ? '搜尋尚未完成' : '搜索尚未完成';
    const noPlanTruncated = lang === 'en' ? 'No full match in the sampled candidates' : lang === 'tw'
      ? '目前候選樣本未找到全達標方案' : '当前候选样本未找到全达标方案';
    const proofText = proofs.catalogTruncated
      ? (plans.length ? t.proofTruncated : noPlanTruncated)
      : (proofs.minChanges === 'proven_minimal' ? t.proofMinimal : (proofs.exhaustedAllAllowedLayers ? t.proofOptimal : plans.length ? t.proofBudget
        : incompleteSearch));
    proofBar.append(make('span', 'upg-proof-chip', proofText));
    proofBar.append(make('span', 'upg-proof-meta', `耗时 ${stats.elapsedMs ?? 0} ms · 已搜索层 [${(stats.completedLayers ?? []).join(', ')}] · 候选 ${stats.feasibleCount ?? 0} 个可行组合`));
    if (proofs.searchScopeNote) {
      proofBar.append(make('small', 'upg-proof-note', proofs.searchScopeNote));
    }
    sec.append(proofBar);

    if (!plans.length) {
      const nearBox = make('div', 'upg-nearmiss-box');
      const nearMisses = solution?.nearMisses ?? [];
      const bounds = (solution?.requirementBounds ?? []).filter(bound => bound.shortfallAtBaseline > 0 || bound.shortfallAtOptimistic > 0);
      const failureTitle = bounds.some(bound => bound.shortfallAtOptimistic > 0) ? t.boundExceededTitle
        : proofs.minChanges === 'proven_infeasible' ? t.jointConflictTitle : t.nearMissTitle;
      nearBox.append(make('h4', '', failureTitle));
      for (const bound of bounds) {
        const meta = problem?.metrics?.find(metric => metric.metricKey === bound.metricKey);
        const value = number => `${fmtNum.format(number)}${meta?.unit ?? ''}`;
        const card = make('div', `upg-bound-card${bound.shortfallAtOptimistic > 0 ? ' is-unreachable' : ''}`);
        card.dataset.metricKey = bound.metricKey;
        card.append(make('strong', '', pickLangLabel(meta?.labelByLang, bound.metricKey)));
        card.append(make('div', '', t.boundSummary(value(bound.before), value(bound.target))));
        card.append(make('div', '', t.boundRange(value(bound.optimisticAfter), bound.shortfallAtOptimistic > 0 ? value(bound.shortfallAtOptimistic) : 0, bound.direction === 'lower_is_better')));
        if (bound.minimumContributingPositions != null) {
          card.append(make('div', '', t.boundFormula(value(bound.fixedContribution), value(bound.requiredSelectedContribution), value(bound.target))));
          card.append(make('div', '', t.boundCarriers(value(bound.maximumSingleContribution), bound.minimumContributingPositions)));
        }
        if (bound.minimumChangedPositions > 0) card.append(make('div', '', t.boundChanges(bound.minimumChangedPositions)));
        nearBox.append(card);
      }
      if (bounds.length) nearBox.append(make('small', 'upg-proof-note', t.boundScopeNote));
      if (nearMisses.some(nm => nm.changedPositionCount > 0)) nearBox.append(make('h4', '', t.checkedExamples));
      for (const nm of nearMisses.filter(nm => nm.changedPositionCount > 0 || !bounds.length)) {
        const card = make('div', 'upg-nearmiss-card');
        card.append(make('strong', '', nm.changedPositionCount === 0 ? t.unchangedGaps : t.exampleChanges(nm.changedPositionCount)));
        for (const mm of nm.missingMetrics ?? []) {
          const meta = problem?.metrics?.find(m => m.metricKey === mm.metricKey);
          card.append(make('div', 'upg-nearmiss-line', `${pickLangLabel(meta?.labelByLang, mm.metricKey)} · ${t.exampleGap(mm.after, mm.target, mm.shortfall)}`));
        }
        nearBox.append(card);
      }
      sec.append(nearBox);
      return sec;
    }

    const planGrid = make('div', 'upg-plan-list');
    const planSlotLabels = lang === 'en'
      ? ['Main hand', 'Off hand', 'Helmet', 'Body armour', 'Amulet', 'Ring I', 'Ring II', 'Belt', 'Gloves', 'Boots', 'Ring III']
      : lang === 'tw'
        ? ['主手', '副手', '頭盔', '胸甲', '項鍊', '戒指 I', '戒指 II', '腰帶', '手套', '鞋履', '戒指 III']
        : ['主手', '副手', '头盔', '胸甲', '项链', '戒指 I', '戒指 II', '腰带', '手套', '鞋履', '戒指 III'];
    const planAreaMap = {
      'Weapon 1': ['mainhand', planSlotLabels[0]],
      'Weapon 2': ['offhand', planSlotLabels[1]],
      Helmet: ['helmet', planSlotLabels[2]],
      'Body Armour': ['body', planSlotLabels[3]],
      Amulet: ['amulet', planSlotLabels[4]],
      'Ring 1': ['ring1', planSlotLabels[5]],
      'Ring 2': ['ring2', planSlotLabels[6]],
      'Ring 3': ['ring3', planSlotLabels[10]],
      Belt: ['belt', planSlotLabels[7]],
      Gloves: ['gloves', planSlotLabels[8]],
      Boots: ['boots', planSlotLabels[9]],
    };
    const isBuildPlans = draft.sourceMode === 'build' && Array.isArray(problem?.positions) && problem.positions.length > 0;
    const planBuild = isBuildPlans ? getBuild?.() : null;
    const planWeaponSet = Number(problem?.context?.weaponSet || draft.weaponSet || getWeaponSet?.() || 1) === 2 ? 2 : 1;
    const planGearOrder = [
      'Weapon 1', 'Weapon 2', 'Helmet', 'Body Armour',
      'Amulet', 'Ring 1', 'Ring 2', 'Ring 3',
      'Belt', 'Gloves', 'Boots',
    ];
    const buildSlotsMap = new Map((planBuild?.equipment?.slots ?? []).map(s => [s.name, s]));
    const buildItemsMap = new Map((planBuild?.equipment?.items ?? []).map(it => [it.id, it]));
    const hasRing3InPlan = Boolean(
      problem?.positions?.some(p => p.slotKey === 'Ring 3')
      || buildSlotsMap.get('Ring 3')?.selItemId
      || buildSlotsMap.get('Ring 3')?.shown === true
      || buildSlotsMap.get('Ring 3')?.active === true
      || /ritualist|仪式师|儀式師/i.test(String(planBuild?.summary?.build?.ascendClassName ?? planBuild?.tree?.ascendClassName ?? '')),
    );
    const planCopy = lang === 'en' ? {
      gearHead: 'Highlighted Replacements',
      jewelsHead: 'Passive Jewels',
      diffHead: 'Modifier Changes (Before → After)',
      deliveryHead: 'Replacement Specs & Trade',
      swapBadge: 'Swap',
      gainsCount: n => `+${n} Improved`,
      dropsCount: n => `${n} Tradeoff`,
      holdsCount: n => `${n} Held`,
      replacedSub: n => `${n} changed · hover or click to locate`,
    } : lang === 'tw' ? {
      gearHead: '換裝部位預覽',
      jewelsHead: '天賦珠寶',
      diffHead: '角色詞條變化（換裝前 → 換裝後）',
      deliveryHead: '替換裝備規格與市集採購',
      swapBadge: '換',
      gainsCount: n => `${n} 項提升`,
      dropsCount: n => `${n} 項取捨`,
      holdsCount: n => `${n} 項保底`,
      replacedSub: n => `高亮 ${n} 件替換部位 · 懸停或點擊對應下方採購卡`,
    } : {
      gearHead: '换装部位预览',
      jewelsHead: '天赋珠宝',
      diffHead: '角色词条变化（换装前 → 换装后）',
      deliveryHead: '替换装备规格与市集采购',
      swapBadge: '换',
      gainsCount: n => `${n} 项提升`,
      dropsCount: n => `${n} 项取舍`,
      holdsCount: n => `${n} 项保底`,
      replacedSub: n => `高亮 ${n} 件替换部位 · 悬停或点击定位采购卡`,
    };

    for (const plan of plans) {
      const reval = revalidatedByPlan[plan.planId] ?? null;
      const validated = reval?.validated ?? plan.validated;
      const difficulty = reval?.difficulty ?? plan.difficulty;
      const batch = reval?.tradeBatch ?? tradeBatchesByPlan?.[plan.planId] ?? { items: [] };

      const card = make('article', `upg-plan-card${isBuildPlans ? ' is-visual-layout' : ''}`);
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
      const trStat = batch.items.length
        ? ['blocked', 'unmapped', 'broad_review'].find(status => batch.items.some(item => item.readiness === status)) || 'exact'
        : validated?.tradeReadiness?.overall || 'none';
      statusWrap.append(
        make('span', `upg-badge is-num-${nStat}`, t.numStatus[nStat] || nStat),
        make('span', `upg-badge is-mech-${mStat}`, t.mechStatus[mStat] || mStat),
        make('span', `upg-badge is-trade-${trStat}`, t.tradeStatus[trStat] || trStat),
      );
      pHead.append(statusWrap);
      card.append(pHead);

      const involvedPosIds = new Set([
        ...(validated?.positions ?? []).filter(p => p.changed).map(p => p.positionId),
        ...(plan.replacements ?? []).filter(p => !String(p.candidateId ?? '').startsWith('keep:')
          && validated?.positions?.find(pos => pos.positionId === p.positionId)?.changed !== false).map(p => p.positionId),
      ]);
      const batchByPosId = new Map((batch.items ?? []).map(it => [it.positionId, it]));
      const highlightPlanPosition = (posId, active) => {
        for (const el of card.querySelectorAll?.('[data-plan-pos-id]') ?? []) {
          if (!posId || el.dataset.planPosId === posId) {
            el.classList.toggle?.('is-plan-focus', Boolean(active));
          }
        }
      };

      // Build compact visual two-column body matching Equipment + Character Panel layout
      const bodyWrap = make('div', isBuildPlans ? 'upg-plan-visual-body' : 'upg-plan-linear-body');

      if (isBuildPlans) {
        const gearPane = make('div', 'upg-plan-gear-pane');
        const gearPaneHead = make('div', 'upg-plan-pane-head');
        gearPaneHead.append(
          make('h4', '', planCopy.gearHead),
          make('span', 'upg-plan-pane-sub', planCopy.replacedSub(involvedPosIds.size)),
        );
        gearPane.append(gearPaneHead);

        const miniGrid = make('div', 'gear-grid upg-plan-gear-grid');
        const posByBaseSlot = new Map();
        for (const p of problem.positions ?? []) {
          if (p.positionKind === 'jewel') continue;
          const baseSlot = String(p.slotKey || p.positionId).replace(/ Swap$/, '');
          posByBaseSlot.set(baseSlot, p);
        }
        for (const baseSlot of planGearOrder) {
          if (baseSlot === 'Ring 3' && !hasRing3InPlan) continue;
          const [areaCls, areaLabel] = planAreaMap[baseSlot] ?? ['', baseSlot];
          const pos = posByBaseSlot.get(baseSlot) ?? null;
          const lookupSlot = baseSlot.startsWith('Weapon ') && planWeaponSet === 2 ? `${baseSlot} Swap` : baseSlot;
          const fallbackItem = buildItemsMap.get(buildSlotsMap.get(lookupSlot)?.selItemId) ?? null;
          const curItem = pos?.currentItem ?? fallbackItem ?? null;
          const isReplaced = Boolean(pos && involvedPosIds.has(pos.positionId));
          const batchEntry = pos ? batchByPosId.get(pos.positionId) : null;
          const tile = make('button', `gear-tile upg-plan-tile ${areaCls}${isReplaced ? ' is-replaced' : ' is-kept'}${!curItem ? ' empty' : ''}`);
          tile.type = 'button';
          if (pos) {
            tile.dataset.positionId = pos.positionId;
            tile.dataset.planPosId = pos.positionId;
          }
          if (curItem?.rarity) tile.dataset.rarity = curItem.rarity;
          const iconNames = isReplaced && batchEntry?.draft?.baseName
            ? [batchEntry.draft.baseName, ...(curItem?.iconNames ?? []), curItem?.baseName].filter(Boolean)
            : (curItem?.iconNames?.length ? curItem.iconNames : [curItem?.title, curItem?.baseName].filter(Boolean));
          tile.append(art(iconNames, 'gear-art', '◇'));
          tile.append(make('span', 'gear-label', areaLabel));
          if (isReplaced) {
            const badge = make('span', 'upg-plan-swap-badge', planCopy.swapBadge);
            badge.setAttribute('aria-hidden', 'true');
            tile.append(badge);
            const newBase = batchEntry?.draft?.baseName || batchEntry?.label || areaLabel;
            tile.title = `${areaLabel} → ${newBase}`;
            tile.addEventListener('pointerenter', () => highlightPlanPosition(pos.positionId, true));
            tile.addEventListener('pointerleave', () => highlightPlanPosition(pos.positionId, false));
            tile.addEventListener('click', () => {
              const targetCard = card.querySelector?.(`.upg-pos-delivery-card[data-plan-pos-id="${pos.positionId}"]`);
              targetCard?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
              highlightPlanPosition(pos.positionId, true);
              setTimeout(() => highlightPlanPosition(pos.positionId, false), 1400);
            });
          } else {
            tile.disabled = !curItem;
            const curName = curItem ? pickLangLabel(curItem.names, curItem.title || curItem.baseName || areaLabel) : areaLabel;
            tile.title = curName;
          }
          miniGrid.append(tile);
        }
        gearPane.append(miniGrid);

        const jewelPositions = (problem.positions ?? []).filter(p => p.positionKind === 'jewel' && p.currentItem?.instanceId);
        if (jewelPositions.length) {
          gearPane.append(make('div', 'upg-plan-jewel-head', planCopy.jewelsHead));
          const miniJewels = make('div', 'upg-workspace-jewels upg-plan-jewels');
          for (const pos of jewelPositions) {
            const curItem = pos.currentItem ?? {};
            const isReplaced = involvedPosIds.has(pos.positionId);
            const batchEntry = batchByPosId.get(pos.positionId);
            const tile = make('button', `gear-tile upg-plan-tile${isReplaced ? ' is-replaced' : ' is-kept'}`);
            tile.type = 'button';
            tile.dataset.positionId = pos.positionId;
            tile.dataset.planPosId = pos.positionId;
            if (curItem.rarity) tile.dataset.rarity = curItem.rarity;
            const label = pickLangLabel(curItem.names, curItem.title || curItem.baseName || pos.positionId);
            const iconNames = isReplaced && batchEntry?.draft?.baseName
              ? [batchEntry.draft.baseName, ...(curItem.iconNames ?? []), curItem.baseName].filter(Boolean)
              : (curItem.iconNames?.length ? curItem.iconNames : [curItem.baseName].filter(Boolean));
            tile.append(art(iconNames, 'gear-art', '◇'));
            tile.append(make('span', 'gear-label', label));
            if (isReplaced) {
              const badge = make('span', 'upg-plan-swap-badge', planCopy.swapBadge);
              badge.setAttribute('aria-hidden', 'true');
              tile.append(badge);
              tile.title = `${label} → ${batchEntry?.draft?.baseName || batchEntry?.label || label}`;
              tile.addEventListener('pointerenter', () => highlightPlanPosition(pos.positionId, true));
              tile.addEventListener('pointerleave', () => highlightPlanPosition(pos.positionId, false));
              tile.addEventListener('click', () => {
                const targetCard = card.querySelector?.(`.upg-pos-delivery-card[data-plan-pos-id="${pos.positionId}"]`);
                targetCard?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
                highlightPlanPosition(pos.positionId, true);
                setTimeout(() => highlightPlanPosition(pos.positionId, false), 1400);
              });
            } else {
              tile.title = label;
            }
            miniJewels.append(tile);
          }
          gearPane.append(miniJewels);
        }
        bodyWrap.append(gearPane);
      }

      const statsPane = make('div', 'upg-plan-stats-pane');

      // Metric comparison table (compact Character Panel diff style)
      const diffRows = [];
      let gainCount = 0;
      let dropCount = 0;
      let holdCount = 0;
      for (const m of validated?.metrics ?? []) {
        const netDelta = Number(m.worstCaseAfter ?? m.after ?? 0) - Number(m.before ?? 0);
        const hasGoalOrGuard = m.target != null || m.floor != null || netDelta !== 0;
        if (!hasGoalOrGuard) continue;
        const meta = problem?.metrics?.find(x => x.metricKey === m.metricKey);
        const lowerIsBetter = (m.direction ?? meta?.direction) === 'lower_is_better';
        const isImproved = lowerIsBetter ? netDelta < 0 : netDelta > 0;
        const isDropped = lowerIsBetter ? netDelta > 0 : netDelta < 0;
        if (isImproved) gainCount++;
        else if (isDropped) dropCount++;
        else holdCount++;
        diffRows.push({ m, meta, netDelta, isImproved, isDropped });
      }
      diffRows.sort((a, b) =>
        Number(b.m.shortfall > 0) - Number(a.m.shortfall > 0)
        || Number(b.m.target != null) - Number(a.m.target != null)
        || Number(b.isImproved) - Number(a.isImproved)
        || Number(b.isDropped) - Number(a.isDropped),
      );

      const diffWrap = make('div', 'upg-plan-diff-wrap');
      const diffHead = make('div', 'upg-plan-pane-head');
      diffHead.append(make('h4', '', planCopy.diffHead));
      const summaryPills = make('div', 'upg-plan-diff-pills');
      if (gainCount) summaryPills.append(make('span', 'upg-diff-chip is-gain', planCopy.gainsCount(gainCount)));
      if (dropCount) summaryPills.append(make('span', 'upg-diff-chip is-drop', planCopy.dropsCount(dropCount)));
      if (holdCount) summaryPills.append(make('span', 'upg-diff-chip is-hold', planCopy.holdsCount(holdCount)));
      diffHead.append(summaryPills);
      diffWrap.append(diffHead);

      const tbl = make('table', 'upg-metric-table upg-plan-diff-table');
      const thead = tbl.createTHead().insertRow();
      for (const h of [t.tblMetric, t.tblCur, t.tblTarget, t.tblAfter, t.tblDelta, t.tblShortfall]) {
        const th = make('th', '', h);
        thead.append(th);
      }
      const tbody = tbl.createTBody();
      for (const { m, meta, netDelta, isImproved, isDropped } of diffRows) {
        const unit = meta?.unit ?? '';
        const fmtU = val => `${fmtNum.format(val ?? 0)}${unit}`;
        const tr = tbody.insertRow();
        if (m.shortfall > 0) tr.classList.add('is-shortfall');
        if (isImproved) tr.classList.add('is-row-gain');
        else if (isDropped) tr.classList.add('is-row-drop');
        const tdName = make('td', 'upg-m-name', pickLangLabel(meta?.labelByLang, m.metricKey));
        const deltaText = netDelta === 0 ? '0' : `${fmtSigned.format(netDelta)}${unit}`;
        const deltaTd = make('td', `upg-m-num upg-m-delta ${isImproved ? 'stat-higher is-gain' : (isDropped ? 'stat-lower is-drop' : 'is-hold')}`, deltaText);
        tr.append(
          tdName,
          make('td', 'upg-m-num is-muted', fmtU(m.before ?? 0)),
          make('td', 'upg-m-num is-muted', m.target == null && m.floor == null ? '—' : fmtU(m.target ?? m.floor)),
          make('td', `upg-m-num upg-m-after${isImproved ? ' is-gain' : (isDropped ? ' is-drop' : '')}`, fmtU(m.worstCaseAfter ?? m.after ?? 0)),
          deltaTd,
          make('td', `upg-m-num${m.shortfall > 0 ? ' stat-lower' : ''}`, m.shortfall > 0 ? fmtU(m.shortfall) : '—'),
        );
        const contributingIds = new Set((validated?.positions ?? []).filter(p => involvedPosIds.has(p.positionId)
          && (Number(p.removed?.[m.metricKey]) || Number(p.added?.[m.metricKey])
            || Number(problem.positions?.find(pos => pos.positionId === p.positionId)?.currentItem?.contributions?.[m.metricKey])))
          .map(p => p.positionId));
        if (contributingIds.size) {
          tr.addEventListener('pointerenter', () => {
            for (const el of host.querySelectorAll?.('.upg-slot-card[data-position-id]') ?? []) {
              if (contributingIds.has(el.dataset.positionId)) el.classList.add('source-highlight');
            }
            for (const posId of contributingIds) highlightPlanPosition(posId, true);
          });
          tr.addEventListener('pointerleave', () => {
            for (const el of host.querySelectorAll?.('.upg-slot-card.source-highlight') ?? []) {
              el.classList.remove('source-highlight');
            }
            for (const posId of contributingIds) highlightPlanPosition(posId, false);
          });
        }
        tbody.append(tr);
      }
      diffWrap.append(tbl);
      statsPane.append(diffWrap);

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
        statsPane.append(mechBox);
      }

      // Per-position replacement cards + editable relaxed purchase thresholds
      if ((batch.items ?? []).length) {
        const delHead = make('div', 'upg-plan-pane-head upg-plan-delivery-head');
        delHead.append(make('h4', '', planCopy.deliveryHead));
        statsPane.append(delHead);
      }
      const posBox = make('div', 'upg-plan-positions');
      for (const batchEntry of batch.items ?? []) {
        const posId = batchEntry.positionId;
        const posMeta = (problem?.positions ?? []).find(p => p.positionId === posId);
        const posSummary = validated?.positions?.find(p => p.positionId === posId);
        const reqAffixIdxs = new Set(difficulty?.requiredAffixIndexesByPos?.[posId] ?? []);
        const thMap = editedThresholdsByPlanPos?.[plan.planId]?.[posId] ?? difficulty?.relaxedThresholdsByPos?.[posId] ?? {};
        const posCard = make('div', 'upg-pos-delivery-card');
        posCard.dataset.planPosId = posId;
        posCard.addEventListener('pointerenter', () => highlightPlanPosition(posId, true));
        posCard.addEventListener('pointerleave', () => highlightPlanPosition(posId, false));

        const pTop = make('div', 'upg-pos-del-top');
        const pTitleWrap = make('div', 'upg-pos-del-title');
        const thumbIcons = [batchEntry.draft?.baseName, ...(posMeta?.currentItem?.iconNames ?? []), posMeta?.currentItem?.baseName].filter(Boolean);
        pTitleWrap.append(art(thumbIcons, 'upg-pos-del-art', '◇'));
        const baseSlotKey = String(batchEntry.slotKey || posId).replace(/ Swap$/, '');
        const niceSlot = planAreaMap[baseSlotKey]?.[1]
          || (posMeta?.positionKind === 'jewel'
            ? pickLangLabel(posMeta?.currentItem?.names, posMeta?.currentItem?.title || batchEntry.slotKey || posId)
            : (batchEntry.slotKey || posId));
        pTitleWrap.append(make('strong', '', `${niceSlot}: ${batchEntry.draft?.baseName || batchEntry.label}`));
        pTop.append(pTitleWrap);
        const rdPill = make('span', `upg-badge is-trade-${batchEntry.readiness}`, t.tradeStatus[batchEntry.readiness] || batchEntry.readiness);
        pTop.append(rdPill);
        posCard.append(pTop);

        if (posSummary?.removed && Object.keys(posSummary.removed).length) {
          const rmTxt = Object.entries(posSummary.removed).map(([k, v]) => {
            const meta = problem?.metrics?.find(x => x.metricKey === k);
            return `${pickLangLabel(meta?.labelByLang, k)} ${fmtSigned.format(-v)}${meta?.unit ?? ''}`;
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
            const statRow = affixRows.find(r => r.origAffixIdx === idxNum || r.origAffixIndexes?.includes(idxNum))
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
            revBox.append(make('li', '', `复核：${[mr.text, mr.reason].filter(Boolean).join(' — ')}`));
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
      statsPane.append(posBox);
      bodyWrap.append(statsPane);
      card.append(bodyWrap);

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
                  note: [it.acceptedLossesNote, ...it.manualReviewItems.map(m => [m.text, m.reason].filter(Boolean).join(' — '))].filter(Boolean).join(' | '),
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

  function renderBuildWorkspace() {
    const problem = inspectData?.problem;
    const lang = getLang?.() ?? 'tw';
    const workspace = make('section', 'upg-workspace');
    if (!problem) {
      latestPlanningOverlay = null;
      if (inspectError) {
        const errWrap = make('div', 'notice is-warn upg-inspect-error');
        errWrap.setAttribute('role', 'alert');
        errWrap.append(make('span', '', inspectError));
        const retryBtn = make('button', 'button upg-mini-btn', lang === 'en' ? 'Retry' : lang === 'tw' ? '重試' : '重试');
        retryBtn.type = 'button';
        retryBtn.addEventListener('click', () => refreshInspect());
        errWrap.append(retryBtn);
        workspace.append(errWrap);
      } else {
        workspace.append(make('p', 'notice', lang === 'en' ? 'Reading build modifiers…' : lang === 'tw' ? '正在讀取配裝詞條…' : '正在读取配装词条…'));
      }
      return workspace;
    }
    const copy = lang === 'en' ? {
      gear: 'Select items to replace', jewels: 'Passive jewels', current: 'Character modifiers', pool: 'Selected items',
      columns: ['Modifier', 'Current', 'Target', '', 'Item total', 'Gain'], local: 'Local', sheet: 'Sheet',
      hint: 'Disabled fields show modifiers that cannot currently be used in planning.',
      rangePlanningTip: 'Damage ranges use the lower endpoint. Target sets the new minimum damage, and Gain changes that minimum.',
      tree: 'Passive tree data is incomplete, so global totals and protection may be incomplete.',
      lock: (value, lower, goal) => `Locked: total must be ${lower ? 'at most' : 'at least'} ${value} · Click to unlock${goal ? ' and clear target' : ''}`,
      partialLock: (value, loss, lower) => `Partial floor: total must be ${lower ? 'at most' : 'at least'} ${value} (allows losing ${loss}, cross-slot interchangeable) · Click to lock full total`,
      unlocked: 'Unlocked: click to lock the current total',
      lockUnsupported: 'This modifier cannot currently be locked', affixes: 'Item affix locks',
      unavailable: 'Source disabled or affects the passive tree', noId: 'This affix has no recognized identifier',
      empty: 'Select equipment or jewels to build the modifier pool.', solve: 'Calculate upgrades', advanced: 'Other goals and planning options',
      unmodeledTitle: 'Base / Rune / Unparsed Effects (Unlocked by Default)',
      slots: ['Main hand', 'Off hand', 'Helmet', 'Body armour', 'Amulet', 'Ring I', 'Ring II', 'Belt', 'Gloves', 'Boots', 'Ring III'],
    } : lang === 'tw' ? {
      gear: '選擇可更換裝備', jewels: '天賦珠寶', current: '角色詞條總覽', pool: '已選物品詞條池',
      columns: ['詞條', '目前', '計畫值', '', '目前加值', '提升值'], local: '局部', sheet: '面板',
      hint: '灰色輸入框表示該詞條目前只供查看，尚不能用於規劃計算。',
      rangePlanningTip: '點傷按傷害下限計算。計畫值填換裝後下限，提升值為下限的變化量。',
      tree: '天賦資料不完整，全域總值與保底可能不完整。',
      lock: (value, lower, goal) => `已鎖定：換裝後總值不得${lower ? '高於' : '低於'} ${value} · 點擊解鎖${goal ? '並清空目標' : ''}`,
      partialLock: (value, loss, lower) => `部分保底：總值不得${lower ? '高於' : '低於'} ${value}（允許最多降低 ${loss}，跨部位可互補）· 點擊鎖滿目前總值`,
      unlocked: '未鎖定：點擊鎖定目前總值',
      lockUnsupported: '此詞條目前無法鎖定', affixes: '物品詞綴鎖',
      unavailable: '來源關閉或影響天賦樹，無法更換', noId: '該詞綴缺少可識別的詞綴標識',
      empty: '點選裝備或珠寶，將其詞條加入詞條池。', solve: '開始規劃計算', advanced: '其他目標與規劃選項',
      unmodeledTitle: '已選裝備基底 / 符文 / 未解析詞綴（預設不鎖）',
      slots: ['主手', '副手', '頭盔', '胸甲', '項鍊', '戒指 I', '戒指 II', '腰帶', '手套', '鞋履', '戒指 III'],
    } : {
      gear: '选择可更换装备', jewels: '天赋珠宝', current: '角色词条总览', pool: '已选物品词条池',
      columns: ['词条', '当前', '计划值', '', '当前加值', '提升值'], local: '局部', sheet: '面板',
      hint: '灰色输入框表示该词条目前只供查看，尚不能用于规划计算。',
      rangePlanningTip: '点伤按伤害下限计算。计划值填换装后下限，提升值为下限的变化量。',
      tree: '天赋数据不完整，全局总值与保底可能不完整。',
      lock: (value, lower, goal) => `已锁定：换装后总值不得${lower ? '高于' : '低于'} ${value} · 点击解锁${goal ? '并清空目标' : ''}`,
      partialLock: (value, loss, lower) => `部分保底：总值不得${lower ? '高于' : '低于'} ${value}（允许最多降低 ${loss}，跨部位可互补）· 点击锁满当前总值`,
      unlocked: '未锁定：点击锁定当前总值',
      lockUnsupported: '此词条目前无法锁定', affixes: '物品词缀锁',
      unavailable: '来源关闭或影响天赋树，无法更换', noId: '该词缀缺少可识别的词缀标识',
      empty: '点击装备或珠宝，将其词条加入词条池。', solve: '开始规划计算', advanced: '其他目标与规划选项',
      unmodeledTitle: '已选装备基底 / 符文 / 未解析词缀（默认不锁）',
      slots: ['主手', '副手', '头盔', '胸甲', '项链', '戒指 I', '戒指 II', '腰带', '手套', '鞋履', '戒指 III'],
    };
    const positions = problem.positions ?? [];
    const unavailable = pos => pos.lockReason === 'source_excluded' || pos.lockReason === 'requires_tree_recalc'
      || (onWorkspaceRender && !pos.currentItem?.instanceId);
    const activeIds = (draft.swappablePositionIds ?? []).filter(id => {
      const pos = positions.find(entry => entry.positionId === id);
      return pos && !unavailable(pos);
    });
    const selected = new Set(activeIds);
    const changedKeys = changedPoolKeys;
    const ledger = getBuild?.()?.modifierLedgers?.[draft.weaponSet] ?? getBuild?.()?.modifierLedger;
    const mask = effectiveSourceMask();
    const allSourcesOn = mask.equipment && mask.tree && mask.jewel;
    const projectedRows = (ledger?.rows ?? []).map(row => projectLedgerRow?.(row, mask)).filter(row =>
      row && (shouldIncludeFilteredRow?.(row, allSourcesOn) ?? row.hasActiveSources)
    );
    const pool = new Map();
    for (const pos of positions) {
      if (!selected.has(pos.positionId) || unavailable(pos)) continue;
      for (const [key, value] of Object.entries(pos.currentItem?.contributions ?? {})) {
        if (Number.isFinite(value)) pool.set(key, (pool.get(key) ?? 0) + value);
      }
    }
    const selectedSlots = new Set(positions.filter(pos => selected.has(pos.positionId) && !unavailable(pos)).map(pos => pos.slotKey));
    for (const row of projectedRows) {
      if (!isPlannerAdditiveRow(row) || Number.isFinite(problem.baselineValues?.[row.rowKey])) continue;
      const sources = [...(row.filteredGroups?.equipment?.sources ?? []), ...(row.filteredGroups?.jewel?.sources ?? [])]
        .filter(source => selectedSlots.has(source.slotKey));
      const values = sources.map(source => plannerSourceValue(row, source))
        .filter(Number.isFinite);
      if (values.length) pool.set(row.rowKey, values.reduce((sum, value) => sum + value, 0));
    }

    const gear = make('div', 'panel upg-workspace-gear');
    gear.append(make('h3', '', copy.gear));
    const grid = make('div', 'gear-grid upg-workspace-gear-grid');
    const jewels = make('div', 'upg-workspace-jewels');
    const areas = {
      'Weapon 1': ['mainhand', copy.slots[0]], 'Weapon 2': ['offhand', copy.slots[1]],
      Helmet: ['helmet', copy.slots[2]], 'Body Armour': ['body', copy.slots[3]], Amulet: ['amulet', copy.slots[4]],
      'Ring 1': ['ring1', copy.slots[5]], 'Ring 2': ['ring2', copy.slots[6]], 'Ring 3': ['ring3', copy.slots[10]], Belt: ['belt', copy.slots[7]],
      Gloves: ['gloves', copy.slots[8]], Boots: ['boots', copy.slots[9]],
    };
    for (const pos of positions) {
      const item = pos.currentItem ?? {};
      const area = areas[String(pos.slotKey || pos.positionId).replace(/ Swap$/, '')];
      if (pos.positionKind !== 'jewel' && (!area || onWorkspaceRender)) continue;
      if (pos.positionKind === 'jewel' && onWorkspaceRender && !item.instanceId) continue;
      const isSelected = selected.has(pos.positionId) && !unavailable(pos);
      const tile = make('button', `gear-tile upg-workspace-tile ${area?.[0] || ''}${isSelected ? ' is-selected' : ''}`);
      tile.type = 'button';
      tile.disabled = unavailable(pos);
      tile.dataset.rarity = item.rarity || '';
      tile.dataset.positionId = pos.positionId;
      if (pos.slotKey) tile.dataset.slotKey = pos.slotKey;
      if (item.id != null) tile.dataset.itemId = String(item.id);
      if (pos.nodeId != null) tile.dataset.nodeId = String(pos.nodeId);
      tile.setAttribute('aria-pressed', String(isSelected));
      const name = pickLangLabel(item.names, item.title || item.baseName || pos.positionId);
      tile.title = `${name}${unavailable(pos) ? ` · ${copy.unavailable}` : ''}`;
      tile.append(art(item.iconNames?.length ? item.iconNames : [item.baseName].filter(Boolean), 'gear-art', '◇'));
      tile.append(make('span', 'gear-label', area?.[1] || name));
      if (isSelected) {
        const check = make('span', 'planner-check', '✓');
        check.setAttribute('aria-hidden', 'true');
        tile.append(check);
      }
      tile.addEventListener('click', () => togglePosition(pos.positionId));
      (pos.positionKind === 'jewel' ? jewels : grid).append(tile);
    }
    gear.append(grid);
    if (jewels.children.length) gear.append(make('h4', 'upg-workspace-subhead', copy.jewels), jewels);
    const locks = make('div', 'upg-workspace-locks');
    for (const pos of positions) {
      if (!selected.has(pos.positionId) || unavailable(pos) || !pos.currentItem?.affixes?.length) continue;
      const details = make('details', 'upg-item-lock');
      details.open = openAffixLockPos === pos.positionId;
      details.addEventListener('toggle', () => { if (details.open) openAffixLockPos = pos.positionId; });
      details.append(make('summary', '', `${copy.affixes} · ${pickLangLabel(pos.currentItem.names, pos.currentItem.title || pos.slotKey)}`));
      for (const [index, aff] of pos.currentItem.affixes.entries()) {
        const key = `${aff.modId || aff.affixLinkKey || 'affix'}:${index}`;
        const existing = (draft.affixLocksByPos[pos.positionId] ?? []).find(lock =>
          lock.affixKey === key && lock.instanceId === pos.currentItem.instanceId);
        const row = make('label', 'upg-affix-lock-row');
        const checkbox = make('input');
        checkbox.type = 'checkbox';
        checkbox.checked = Boolean(existing?.enabled);
        checkbox.disabled = !aff.lockComponents?.length || (!aff.modId && !aff.affixLinkKey && !aff.families?.length);
        const floorText = lang === 'en' ? 'Preserve the current roll or better'
          : lang === 'tw' ? '換裝後必須保留目前數值或更好' : '换装后必须保留当前数值或更好';
        const unsupported = lang === 'en' ? 'This affix cannot be checked numerically'
          : lang === 'tw' ? '此詞綴暫無法按數值鎖定' : '此词缀暂无法按数值锁定';
        row.title = checkbox.disabled ? unsupported : floorText;
        checkbox.addEventListener('change', () => {
          const list = (draft.affixLocksByPos[pos.positionId] ?? []).filter(lock => lock.affixKey !== key);
          if (checkbox.checked) list.push({ affixKey: key, enabled: true, preserveCurrent: true,
            affixIndex: index, instanceId: pos.currentItem.instanceId });
          draft.affixLocksByPos[pos.positionId] = list;
          markConfigChanged();
        });
        row.append(checkbox, make('span', '', pickLangLabel(aff.linesByLang, aff.lines?.join(' / ') || key)));
        details.append(row);
      }
      locks.append(details);
    }
    gear.append(locks);

    const panel = make('div', 'panel upg-workspace-stats');
    const headings = make('div', 'upg-workspace-headings');
    headings.append(make('h3', '', copy.current), make('h3', '', copy.pool));
    panel.append(headings);
    if (problem.context?.treeCompleteness?.available === false && effectiveSourceMask().tree) {
      panel.append(make('p', 'notice upg-inline-notice', copy.tree));
    }
    panel.append(make('p', 'upg-hint-small', copy.hint));
    const columns = make('div', 'upg-workspace-columns');
    for (const text of copy.columns.slice(0, 4)) columns.append(make('span', '', text));
    panel.append(columns);
    const ledgerRows = new Map((ledger?.rows ?? []).map(row => [row.rowKey, row]));
    const displayRows = new Map(projectedRows.map(row => [row.rowKey, row]));
    const order = new Map((ledger?.categories ?? []).map((category, index) => [category.id, index]));
    const catalog = new Map([...metricCatalog, ...searchedWorkspaceMetrics.values()].map(metric => [metric.metricKey, metric]));
    const goalMetadata = draft.goals.filter(goal => goal.metricMeta).map(goal => ({ ...goal.metricMeta, metricKey: goal.metricKey }));
    const metrics = new Map([...goalMetadata, ...catalog.values(), ...(problem.metrics ?? [])].map(metric => [metric.metricKey, metric]));
    const configured = new Set([
      ...draft.goals.filter(goal => !unavailableGoalReason(goal)).map(goal => goal.metricKey),
      ...Object.keys(draft.explicitGuards ?? {}).filter(key => !inactiveConstraintReason(key)),
      ...(draft.guardOnlyKeys ?? []).filter(key => !inactiveConstraintReason(key)),
    ]);
    const tokens = workspaceSearch.split(/\s+/).filter(Boolean);
    const matchesSearch = (key, meta) => {
      const text = `${key} ${Object.values(meta?.labelByLang ?? {}).join(' ')} ${catalog.get(key)?.aliases ?? ''}`.toLowerCase();
      return tokens.every(token => text.includes(token));
    };
    const matchTriple = tokens.length && matchesSearch('tripleResist', catalog.get('tripleResist'));
    const tripleKeys = matchTriple ? ['stat:FireResist:points:global', 'stat:ColdResist:points:global', 'stat:LightningResist:points:global'] : [];
    const catalogKeys = tokens.length ? [...catalog.values()]
      .filter(metric => metric.metricKey !== 'tripleResist' && matchesSearch(metric.metricKey, metric))
      .map(metric => metric.metricKey) : [];
    const keys = [...new Set([...displayRows.keys(), ...Object.keys(problem.baselineValues ?? {}), ...pool.keys(), ...configured, ...catalogKeys, ...tripleKeys])]
      .filter(key => matchesSearch(key, metrics.get(key) ?? displayRows.get(key)) || tripleKeys.includes(key));
    keys.sort((a, b) => {
      const ra = ledgerRows.get(a) ?? {};
      const rb = ledgerRows.get(b) ?? {};
      return Number(pool.has(b)) - Number(pool.has(a))
        || Number(configured.has(b)) - Number(configured.has(a))
        || (order.get(ra.category) ?? 99) - (order.get(rb.category) ?? 99)
        || (ra.priority ?? 50) - (rb.priority ?? 50)
        || (ra.labelByLang?.en || a).localeCompare(rb.labelByLang?.en || b);
    });
    const getMetricData = key => {
      const meta = metrics.get(key) ?? ledgerRows.get(key) ?? {};
      const actualBaseline = problem.baselineValues?.[key];
      const sourceRow = ledgerRows.get(key);
      // A catalogued additive modifier absent from the active sources contributes zero.
      const knownZero = Boolean(ledger) && isPlannerAdditiveRow(meta)
        && ['higher_is_better', 'lower_is_better'].includes(meta.direction)
        && (!mask.tree || problem.context?.treeCompleteness?.available !== false)
        && (!sourceRow || projectLedgerRow?.(sourceRow, mask)?.hasActiveSources === false);
      const baseline = Number.isFinite(actualBaseline) ? actualBaseline : knownZero ? 0 : null;
      const hasBaseline = Number.isFinite(baseline);
      const unit = meta.unit || displayRows.get(key)?.unit || '';
      const existing = draft.goals.find(goal => goal.metricKey === key && goal.type !== 'tripleResist');
      const goalTarget = !existing || unavailableGoalReason(existing) ? null
        : !existing.mode || existing.mode === 'absolute' ? existing.target
        : existing.mode === 'delta' && hasBaseline ? baseline + Number(existing.delta || 0) : getReferenceGoalTarget(existing);
      const canGuard = hasBaseline && ['higher_is_better', 'lower_is_better'].includes(meta.direction);
      const proj = sourceRow ? projectLedgerRow?.(sourceRow, mask) : null;
      const swappableSources = proj
        ? [...(proj.filteredGroups?.equipment?.sources ?? []), ...(proj.filteredGroups?.jewel?.sources ?? [])]
            .filter(src => selectedSlots.has(src.slotKey))
        : [];
      return { meta, actualBaseline, sourceRow, baseline, hasBaseline, unit, existing, goalTarget, canGuard, swappableSources };
    };

    const getLockState = key => {
      const { meta, actualBaseline, baseline, hasBaseline, unit, goalTarget, canGuard, swappableSources } = getMetricData(key);
      const hasGoal = Number.isFinite(goalTarget);
      const inactive = inactiveConstraintReason(key);
      const explicitGuard = getExplicitGuardFloor(key);
      const hasDefaultGuard = !inactive && canGuard && Number.isFinite(actualBaseline) && !(draft.allowLossKeys ?? []).includes(key)
        && (draft.guardOnlyKeys == null ? actualBaseline !== 0 : draft.guardOnlyKeys.includes(key));
      const guardValue = Number.isFinite(explicitGuard) ? explicitGuard : hasDefaultGuard ? baseline : null;
      const hasGuard = Number.isFinite(guardValue);
      const lower = meta.direction === 'lower_is_better';
      const threshold = hasGoal && hasGuard ? (lower ? Math.min(goalTarget, guardValue) : Math.max(goalTarget, guardValue))
        : hasGoal ? goalTarget : guardValue;
      const lockedSourceKeys = new Set(draft.lockedSourcesByMetric?.[key] ?? []);
      const activeSubLocks = swappableSources.filter(s => lockedSourceKeys.has(s.sourceKey));
      let lockedState = 'unlocked';
      if (hasGoal || (hasGuard && (!swappableSources.length || activeSubLocks.length === swappableSources.length || (!activeSubLocks.length && (guardValue === baseline || (lower ? guardValue <= baseline : guardValue >= baseline)))))) {
        lockedState = 'full';
      } else if (hasGuard) {
        lockedState = 'partial';
      }
      const allowedLoss = hasBaseline && Number.isFinite(guardValue)
        ? Math.max(0, Number((lower ? guardValue - baseline : baseline - guardValue).toFixed(4)))
        : 0;
      const lockDisabled = !canGuard && !hasGoal && !hasGuard;
      const lockTitle = lockDisabled ? copy.lockUnsupported
        : lockedState === 'full' ? copy.lock(`${fmtNum.format(threshold)}${unit}`, lower, hasGoal)
        : lockedState === 'partial' ? copy.partialLock(`${fmtNum.format(guardValue)}${unit}`, `${fmtNum.format(allowedLoss)}${unit}`, lower)
        : copy.unlocked;
      return {
        hasGoal, locked: lockedState !== 'unlocked', lockedState, threshold, lower,
        lockDisabled, lockTitle, baseline, hasBaseline, goalTarget, unit,
        canPlan: hasBaseline, isPoolMatched: pool.has(key), isPoolChanged: changedKeys.has(key),
        poolValue: pool.has(key) ? pool.get(key) : null,
        gain: hasBaseline && Number.isFinite(goalTarget) ? Number((goalTarget - baseline).toFixed(4)) : null,
      };
    };

    const list = make('div', 'upg-workspace-list');
    const poolList = make('div', 'upg-pool-list');
    let pausedGoals;

    const setMetricGoalFromValue = (key, rawValueStr, isGain) => {
      const { sourceRow, actualBaseline, baseline, hasBaseline } = getMetricData(key);
      if (!hasBaseline) return;
      const value = String(rawValueStr ?? '').trim() === '' ? null : Number(rawValueStr);
      if (value !== null && !Number.isFinite(value)) return;
      const goal = draft.goals.find(g => g.metricKey === key && g.type !== 'tripleResist');
      const wasPaused = goal && unavailableGoalReason(goal);
      if (value === null) {
        if (goal) {
          draft.goals.splice(draft.goals.indexOf(goal), 1);
          delete draft.explicitGuards[key];
          if (draft.lockedSourcesByMetric) delete draft.lockedSourcesByMetric[key];
          draft.allowLossKeys = [...new Set([...(draft.allowLossKeys ?? []), key])];
        }
      } else {
        bindConstraintSources(key);
        const absolute = Number((isGain ? baseline + value : value).toFixed(4));
        if (goal) {
          goal.mode = 'absolute';
          goal.target = absolute;
          if (!goal.metricMeta && !sourceRow && catalog.has(key) && !Number.isFinite(actualBaseline)) goal.metricMeta = catalog.get(key);
        } else {
          const newGoal = { type: 'metric', metricKey: key, mode: 'absolute', target: absolute };
          if (!sourceRow && catalog.has(key) && !Number.isFinite(actualBaseline)) newGoal.metricMeta = catalog.get(key);
          draft.goals.push(newGoal);
        }
        if (Array.isArray(draft.guardOnlyKeys) && !draft.guardOnlyKeys.includes(key)) {
          draft.allowLossKeys = (draft.allowLossKeys ?? []).filter(k => k !== key);
        }
      }
      if (wasPaused && pausedGoals) {
        const pausedRow = [...pausedGoals.children].find(child => child.dataset.metricKey === key);
        pausedRow?.remove();
        pausedGoals.hidden = pausedGoals.children.length <= 1;
      }
      markConfigChanged();
      latestPlanningOverlay?.onSyncMiddleRow?.(key);
    };

    const toggleSummaryLockForMetric = key => {
      const { baseline, hasBaseline, lockedState, hasGoal } = getLockState(key);
      if (!hasBaseline && !hasGoal) return;
      if (lockedState === 'full') {
        const goal = draft.goals.find(g => g.metricKey === key && g.type !== 'tripleResist');
        if (goal) draft.goals.splice(draft.goals.indexOf(goal), 1);
        delete draft.explicitGuards[key];
        if (draft.lockedSourcesByMetric) delete draft.lockedSourcesByMetric[key];
        draft.allowLossKeys = [...new Set([...(draft.allowLossKeys ?? []), key])];
      } else {
        bindConstraintSources(key);
        draft.allowLossKeys = (draft.allowLossKeys ?? []).filter(metricKey => metricKey !== key);
        draft.explicitGuards[key] = baseline;
        if (draft.lockedSourcesByMetric) delete draft.lockedSourcesByMetric[key];
      }
      markConfigChanged();
      latestPlanningOverlay?.onSyncMiddleRow?.(key);
    };

    const toggleSubSourceLock = (key, rawSrc) => {
      if (!rawSrc?.sourceKey) return;
      const { meta, baseline, hasBaseline, swappableSources } = getMetricData(key);
      if (!hasBaseline || getLockState(key).hasGoal) return;
      if (!draft.lockedSourcesByMetric) draft.lockedSourcesByMetric = {};
      const existingList = draft.lockedSourcesByMetric[key];
      const curSet = Array.isArray(existingList) && existingList.length
        ? new Set(existingList)
        : getLockState(key).lockedState === 'full'
          ? new Set(swappableSources.map(s => s.sourceKey))
          : new Set();
      if (curSet.has(rawSrc.sourceKey)) curSet.delete(rawSrc.sourceKey);
      else curSet.add(rawSrc.sourceKey);
      const validLocked = swappableSources.filter(s => curSet.has(s.sourceKey));
      if (validLocked.length) bindConstraintSources(key, validLocked.map(source => source.sourceKey));
      if (!validLocked.length) {
        delete draft.lockedSourcesByMetric[key];
        delete draft.explicitGuards[key];
        draft.allowLossKeys = [...new Set([...(draft.allowLossKeys ?? []), key])];
      } else if (validLocked.length === swappableSources.length) {
        delete draft.lockedSourcesByMetric[key];
        draft.explicitGuards[key] = baseline;
        draft.allowLossKeys = (draft.allowLossKeys ?? []).filter(k => k !== key);
      } else {
        const sumOf = arr => arr.reduce((acc, s) => acc + (plannerSourceValue(meta, s) || 0), 0);
        const totalSwappable = sumOf(swappableSources);
        const lockedSwappable = sumOf(validLocked);
        const floorVal = Number((baseline - totalSwappable + lockedSwappable).toFixed(4));
        draft.lockedSourcesByMetric[key] = validLocked.map(s => s.sourceKey);
        draft.explicitGuards[key] = floorVal;
        draft.allowLossKeys = (draft.allowLossKeys ?? []).filter(k => k !== key);
      }
      markConfigChanged();
      latestPlanningOverlay?.onSyncMiddleRow?.(key);
    };

    for (const key of keys) {
      const { meta, baseline, hasBaseline, unit, goalTarget } = getMetricData(key);
      const displayRow = displayRows.get(key);
      const displayValue = displayRow?.kind === 'range'
        ? (Number.isFinite(displayRow.filteredValueMin) && Number.isFinite(displayRow.filteredValueMax)
          ? `${fmtNum.format(displayRow.filteredValueMin)}–${fmtNum.format(displayRow.filteredValueMax)}` : '—')
        : (displayRow?.filteredValue ?? null);
      const row = make('div', `upg-workspace-row${pool.has(key) ? ' is-matched' : ''}${changedPoolKeys.has(key) ? ' is-changed' : ''}`);
      row.dataset.rowKey = key;
      const label = pickLangLabel(meta.labelByLang, key);
      const name = make('span', 'upg-workspace-name', label);
      name.title = label;
      if (displayRow?.scope?.locality === 'local_armour' || displayRow?.scope?.locality === 'local_weapon') {
        const slot = pickLangLabel(displayRow.scope.slotByLang, displayRow.scope.slotKey || '');
        name.append(make('small', 'upg-workspace-scope', `${copy.local}${slot ? ` · ${slot}` : ''}`));
      }
      row.append(name);
      row.append(make('span', 'upg-workspace-value', hasBaseline ? `${fmtNum.format(baseline)}${unit}`
        : displayValue == null && Number.isFinite(displayRow?.panelRefValue) ? `${copy.sheet} ${fmtNum.format(displayRow.panelRefValue)}`
          : displayValue == null ? '—' : `${typeof displayValue === 'number' ? `${fmtNum.format(displayValue)}${unit}` : displayValue}`));
      const target = make('input', 'trade-num-input upg-workspace-input');
      target.type = 'number'; target.step = 'any'; target.disabled = !hasBaseline;
      target.value = Number.isFinite(goalTarget) ? goalTarget : '';
      target.title = displayRow?.kind === 'range' ? copy.rangePlanningTip : '';
      target.setAttribute('aria-label', `${label} ${copy.columns[2]}`);
      row.append(target);
      const lock = make('button', 'db-link upg-workspace-guard');
      const ns = 'http://www.w3.org/2000/svg';
      const icon = document.createElementNS(ns, 'svg');
      icon.setAttribute('viewBox', '0 0 24 24'); icon.setAttribute('fill', 'none');
      icon.setAttribute('stroke', 'currentColor'); icon.setAttribute('stroke-width', '1.8');
      icon.setAttribute('stroke-linecap', 'round'); icon.setAttribute('stroke-linejoin', 'round');
      const shackle = document.createElementNS(ns, 'path');
      const body = document.createElementNS(ns, 'rect');
      body.setAttribute('x', '5'); body.setAttribute('y', '10'); body.setAttribute('width', '14'); body.setAttribute('height', '11'); body.setAttribute('rx', '2');
      icon.append(shackle, body); lock.append(icon);
      lock.type = 'button';
      row.append(lock);

      const gain = make('input', 'trade-num-input upg-workspace-input upg-pool-gain-input');
      gain.type = 'number'; gain.step = 'any'; gain.disabled = !hasBaseline;
      gain.value = hasBaseline && Number.isFinite(goalTarget) ? Number((goalTarget - baseline).toFixed(4)) : '';
      gain.title = displayRow?.kind === 'range' ? copy.rangePlanningTip : '';
      gain.setAttribute('aria-label', `${label} ${copy.columns[5]}`);
      const poolRow = make('div', `upg-pool-row${changedPoolKeys.has(key) ? ' is-changed' : ''}`);
      poolRow.dataset.rowKey = key;
      const poolName = make('span', 'upg-pool-name', label);
      poolName.title = label;
      poolRow.append(poolName, make('strong', 'upg-workspace-value', pool.has(key) ? `${fmtSigned.format(pool.get(key))}${unit}` : '—'), gain);

      const syncLock = () => {
        const st = getLockState(key);
        if (document.activeElement !== target) target.value = Number.isFinite(st.goalTarget) ? st.goalTarget : '';
        if (document.activeElement !== gain) gain.value = st.hasBaseline && Number.isFinite(st.goalTarget) ? Number((st.goalTarget - st.baseline).toFixed(4)) : '';
        lock.disabled = st.lockDisabled;
        lock.className = 'db-link upg-workspace-guard'
          + (st.lockedState === 'full' ? ' is-locked' : st.lockedState === 'partial' ? ' is-partial' : '');
        shackle.setAttribute('d', st.locked ? 'M7 10V7a5 5 0 0 1 10 0v3' : 'M7 10V7a5 5 0 0 1 9-3');
        lock.title = st.lockTitle;
        lock.setAttribute('aria-label', `${label} · ${st.lockTitle}`);
        lock.setAttribute('aria-pressed', String(st.locked));
      };
      syncLock();
      lock.addEventListener('click', () => { toggleSummaryLockForMetric(key); syncLock(); });
      target.addEventListener('input', () => { setMetricGoalFromValue(key, target.value, false); syncLock(); });
      gain.addEventListener('input', () => { setMetricGoalFromValue(key, gain.value, true); syncLock(); });

      list.append(row);
      if (pool.has(key)) {
        poolList.append(poolRow);
      }
    }
    if (!keys.length) list.append(make('p', 'upg-empty-hint', copy.empty));
    panel.append(list);

    const options = make('div', 'upg-workspace-options');
    options.append(renderPlanningLimits({ includeQuickGoals: true }));
    panel.append(options);

    // Selected items unmodeled / base / rune / unparsed effects box (default unlocked)
    const unmodeledRows = [];
    for (const pos of positions) {
      if (!selected.has(pos.positionId) || unavailable(pos)) continue;
      const slotLbl = pos.slotKey || pos.positionId;
      for (const eff of pos.currentItem?.unmodeledEffects ?? []) {
        const tagKind = eff.scope?.itemMeta ? 'item-meta'
          : eff.affixType === 'rune' ? 'rune'
          : eff.affixType === 'enchant' ? 'enchant'
          : eff.affixType === 'implicit' ? 'implicit'
          : eff.affixType === 'corrupted' ? 'corrupt'
          : eff.scope?.conditional ? 'cond'
          : eff.scope?.locality && eff.scope.locality !== 'global' ? 'local'
          : eff.unparsed ? 'unparsed' : 'mechanic';
        const tagText = lang === 'en' ? ({
          'item-meta': 'Item Mod', rune: 'Rune', enchant: 'Enchant', implicit: 'Base', corrupt: 'Corrupt',
          cond: 'Cond', local: 'Local', unparsed: 'Unparsed', mechanic: 'Special',
        }[tagKind]) : lang === 'tw' ? ({
          'item-meta': '物品詞綴', rune: '符文', enchant: '附魔', implicit: '基底', corrupt: '腐化',
          cond: '條件', local: '局部', unparsed: '未解析', mechanic: '機制',
        }[tagKind]) : ({
          'item-meta': '物品词缀', rune: '符文', enchant: '附魔', implicit: '基底', corrupt: '腐化',
          cond: '条件', local: '局部', unparsed: '未解析', mechanic: '机制',
        }[tagKind]);
        unmodeledRows.push({
          slotLbl,
          tagKind,
          tagText,
          text: pickLangLabel(eff.lineByLang, eff.text ?? eff.rowKey),
        });
      }
      for (const gs of pos.currentItem?.grantedSkills ?? []) {
        unmodeledRows.push({ slotLbl, tagKind: 'skill', tagText: lang === 'en' ? 'Skill' : '技能', text: `Grants Skill: ${gs}` });
      }
      if (pos.currentItem?.hasTreeImpact) {
        unmodeledRows.push({ slotLbl, tagKind: 'tree', tagText: lang === 'en' ? 'Tree' : lang === 'tw' ? '天賦' : '天赋', text: lang === 'en' ? 'Alters Passive Tree' : lang === 'tw' ? '改寫天賦樹節點' : '改写天赋树节点' });
      }
    }
    if (unmodeledRows.length) {
      const umBox = make('div', 'upg-pool-unmodeled');
      umBox.append(make('div', 'upg-pool-unmodeled-head', `${copy.unmodeledTitle} (${unmodeledRows.length})`));
      const umList = make('div', 'upg-pool-unmodeled-list');
      for (const ur of unmodeledRows) {
        const line = make('div', 'upg-pool-unmodeled-item');
        line.append(
          make('span', 'tooltip-badge', ur.slotLbl),
          make('span', `mod-scope-pill is-${ur.tagKind}`, ur.tagText),
          make('span', 'upg-pool-unmodeled-text', ur.text),
        );
        umList.append(line);
      }
      umBox.append(umList);
      panel.append(umBox);
    }

    const effects = positions.filter(pos => selected.has(pos.positionId) && !unavailable(pos)).flatMap(pos =>
      (pos.currentItem?.unmodeledEffects ?? []).filter(effect => !effect?.unparsed).map(effect => ({ ...effect, positionId: pos.slotKey || pos.positionId })));
    effects.push(...(problem.confirmRequired ?? []).filter(effect => effect.positionId == null));
    if (effects.length) {
      const review = make('details', 'upg-confirm-list upg-workspace-review');
      review.open = workspaceReviewOpen;
      review.addEventListener('toggle', () => { workspaceReviewOpen = review.open; });
      review.append(make('summary', '', `${ui().confirmHeading} (${effects.length})`));
      for (const effect of effects) {
        review.append(make('div', 'upg-confirm-item', `${effect.positionId ? `[${effect.positionId}] ` : ''}${effect.text ?? effect.rowKey}`));
      }
      panel.append(review);
    }
    const solve = make('button', 'button primary upg-workspace-solve', solving ? ui().solvingBtn : copy.solve);
    solve.type = 'button'; solve.id = 'upg-solve-btn'; solve.disabled = solving || inspecting || (onWorkspaceRender && !selected.size);
    workspaceSolveButton = solve;
    solve.addEventListener('click', () => startSolve());
    panel.append(solve);
    pausedGoals = renderPausedGoals();
    if (pausedGoals) panel.append(pausedGoals);
    if (solving) {
      const cancel = make('button', 'button upg-cancel-btn', ui().cancelBtn);
      cancel.type = 'button'; cancel.addEventListener('click', () => cancelSolve()); panel.append(cancel);
    }
    if (!poolList.children.length) poolList.append(make('p', 'upg-empty-hint', copy.empty));
    const poolPanel = make('div', 'upg-pool-content');
    const poolColumns = make('div', 'upg-pool-columns');
    for (const text of [copy.columns[0], ...copy.columns.slice(4)]) poolColumns.append(make('span', '', text));
    poolPanel.append(poolColumns, poolList);
    workspace.append(gear, panel, poolPanel);

    const poolOrderedKeys = keys.filter(k => pool.has(k));
    const extraMatchedKeys = new Set([...catalogKeys, ...tripleKeys]);
    const extraMetricsList = [...new Set([...poolOrderedKeys, ...configured, ...catalogKeys, ...tripleKeys])]
      .map(key => {
        const meta = metrics.get(key) ?? ledgerRows.get(key) ?? displayRows.get(key);
        return meta ? { ...meta, metricKey: key } : {
          metricKey: key,
          kind: 'numeric',
          scope: { locality: 'global', conditional: false },
          labelByLang: { en: key, tw: key, cn: key },
        };
      });
    latestPlanningOverlay = {
      sourceMask: mask,
      searchQuery: workspaceSearch,
      poolKeys: poolOrderedKeys,
      extraMatchedKeys,
      extraMetrics: extraMetricsList,
      getRowState: key => getLockState(key),
      isSourceSwappable: src => Boolean(src?.slotKey && selectedSlots.has(src.slotKey)),
      isSubSourceLocked: (key, src) => {
        if (!src?.sourceKey) return false;
        const list = draft.lockedSourcesByMetric?.[key];
        if (Array.isArray(list) && list.length) return list.includes(src.sourceKey);
        return getLockState(key).lockedState === 'full';
      },
      onTargetInput: (key, rawVal) => {
        setMetricGoalFromValue(key, rawVal, false);
      },
      onGainInput: (key, rawVal) => {
        setMetricGoalFromValue(key, rawVal, true);
      },
      onToggleSummaryLock: key => {
        toggleSummaryLockForMetric(key);
      },
      onToggleSubSourceLock: (key, src) => {
        toggleSubSourceLock(key, src);
      },
    };
    changedPoolKeys = new Set();
    return workspace;
  }

  function togglePosition(positionId) {
    const pos = inspectData?.problem?.positions?.find(entry => entry.positionId === positionId || entry.slotKey === positionId);
    if (!pos || (onWorkspaceRender && !pos.currentItem?.instanceId)
      || pos.lockReason === 'source_excluded' || pos.lockReason === 'requires_tree_recalc') return;
    positionId = pos.positionId;
    const allPos = inspectData?.problem?.positions ?? [];
    const activeIds = (draft.swappablePositionIds ?? []).filter(id => {
      const p = allPos.find(entry => entry.positionId === id);
      return p && p.lockReason !== 'source_excluded' && p.lockReason !== 'requires_tree_recalc'
        && (!onWorkspaceRender || p.currentItem?.instanceId);
    });
    const selected = new Set(draft.swappablePositionIds ?? []);
    if (selected.has(positionId) && activeIds.length <= 1 && onWorkspaceRender) {
      onNotice?.('请至少保留一个已选装备或珠宝。');
      return;
    }
    changedPoolKeys = new Set([...Object.keys(pos.currentItem?.contributions ?? {}),
      ...(pos.currentItem?.unmodeledEffects ?? []).map(effect => effect.rowKey).filter(Boolean)]);
    if (selected.has(positionId)) selected.delete(positionId);
    else selected.add(positionId);
    draft.swappablePositionIds = [...selected];

    if (draft.lockedSourcesByMetric && Object.keys(draft.lockedSourcesByMetric).length) {
      const nextSelectedSlots = new Set(
        allPos.filter(p => selected.has(p.positionId) && p.lockReason !== 'requires_tree_recalc')
          .map(p => p.slotKey),
      );
      const curBuild = getBuild?.();
      const ledger = curBuild?.modifierLedgers?.[draft.weaponSet] ?? curBuild?.modifierLedger;
      for (const [mKey, lockKeys] of Object.entries(draft.lockedSourcesByMetric)) {
        const baseline = inspectData?.problem?.baselineValues?.[mKey];
        const row = ledger?.rows?.find(r => r.rowKey === mKey);
        if (!Number.isFinite(baseline) || !row) continue;
        const proj = projectLedgerRow?.(row, { equipment: true, jewel: true, tree: false });
        const swappable = [
          ...(proj?.filteredGroups?.equipment?.sources ?? []),
          ...(proj?.filteredGroups?.jewel?.sources ?? []),
        ].filter(s => nextSelectedSlots.has(s.slotKey));
        const lockSet = new Set(lockKeys);
        const kept = swappable.filter(s => lockSet.has(s.sourceKey));
        if (!kept.length) {
          delete draft.lockedSourcesByMetric[mKey];
          delete draft.explicitGuards[mKey];
        } else if (kept.length === swappable.length) {
          delete draft.lockedSourcesByMetric[mKey];
          draft.explicitGuards[mKey] = baseline;
        } else {
          draft.lockedSourcesByMetric[mKey] = kept.map(s => s.sourceKey);
        }
      }
    }

    markConfigChanged();
    renderAll();
  }

  function renderAll() {
    if (!isOpenFlag) return;
    hideTooltip?.();
    if (draft.sourceMode === 'build' && getBuild?.()) {
      const workspace = renderBuildWorkspace();
      if (onWorkspaceRender) {
        const positions = inspectData?.problem?.positions ?? [];
        const activeSelected = (draft.swappablePositionIds ?? []).filter(id => {
          const p = positions.find(entry => entry.positionId === id);
          return p && p.lockReason !== 'source_excluded' && p.lockReason !== 'requires_tree_recalc'
            && p.currentItem?.instanceId;
        });
        onWorkspaceRender(workspace, { selectedIds: activeSelected, positions, sourceMask: effectiveSourceMask() });
        host.replaceChildren(buildPlansSectionNode());
      } else {
        host.replaceChildren(renderHeader(), workspace, buildPlansSectionNode());
      }
    } else {
      latestPlanningOverlay = null;
      host.replaceChildren(renderHeader(), renderGoalsAndGuardsSection(), renderPositionsSection(), buildPlansSectionNode());
    }
  }

  async function open({ mode = null, prefillGoal = null, search = '', entry = null } = {}) {
    const freshSession = !isOpenFlag;
    if (freshSession) {
      sessionRevision++;
      inspectRevision++;
      draft = createDefaultDraft();
      inspectData = null;
      metricCatalog = [];
      inspectError = null;
      inspecting = false;
      solving = false;
      activeRequestId = null;
      solveResponse = null;
      resultStale = false;
      editedThresholdsByPlanPos = {};
      revalidatedByPlan = {};
      changedPoolKeys = new Set();
      searchedWorkspaceMetrics.clear();
      workspaceReviewOpen = false;
      openAffixLockPos = null;
      searchDropdownItems = [];
      workspaceSolveButton = null;
      latestPlanningOverlay = null;
      markConfigChanged();
    }
    const session = sessionRevision;
    const previousInputs = JSON.stringify({
      sourceMode: draft.sourceMode,
      sourceMask: draft.sourceMask,
      weaponSet: draft.weaponSet,
      guardOnlyKeys: draft.guardOnlyKeys,
    });
    if (mode === 'manual' || !getBuild?.()) draft.sourceMode = 'manual';
    else if (mode === 'build') draft.sourceMode = 'build';
    if (!draft.sourceMask && getBuild?.()) {
      const m = getModifierSources?.();
      if (m) draft.sourceMask = { ...m };
    }
    if (draft.sourceMode === 'build') {
      expandBuildGoals();
      draft.weaponSet = getWeaponSet?.() ?? draft.weaponSet ?? 1;
      if (!Array.isArray(draft.swappablePositionIds)) draft.swappablePositionIds = [];
      const effectiveEntry = entry || (prefillGoal?.metricKey ? 'row_goal' : 'toolbar');
      if (freshSession || draft.guardOnlyKeys === undefined) {
        if (effectiveEntry === 'toolbar') {
          draft.guardOnlyKeys = [];
          draft.allowLossKeys = [];
        } else if (effectiveEntry === 'row_goal') {
          draft.guardOnlyKeys = null;
          draft.allowLossKeys = [];
          draft.explicitGuards = {};
          draft.lockedSourcesByMetric = {};
        }
      } else if (effectiveEntry === 'row_goal' && prefillGoal?.metricKey) {
        draft.allowLossKeys = (draft.allowLossKeys ?? []).filter(k => k !== prefillGoal.metricKey);
      }
      if (onWorkspaceRender) draft.sourceMask = { ...effectiveSourceMask(), tree: false };
    }
    if (previousInputs !== JSON.stringify({
      sourceMode: draft.sourceMode,
      sourceMask: draft.sourceMask,
      weaponSet: draft.weaponSet,
      guardOnlyKeys: draft.guardOnlyKeys,
    })) markConfigChanged();
    isOpenFlag = true;
    workspaceSearch = search.trim().toLowerCase();
    host.hidden = false;
    if (freshSession) renderAll();
    await refreshInspect();
    if (!isOpenFlag || session !== sessionRevision) return;
    if (prefillGoal?.metricKey) {
      addGoalByMetric(prefillGoal.metricKey, prefillGoal);
    }
    if (workspaceSearch && draft.sourceMode === 'build') await setWorkspaceSearch(workspaceSearch);
    else renderAll();
  }

  function close() {
    cancelSolve();
    activeRequestId = null;
    solving = false;
    inspectRevision++;
    sessionRevision++;
    isOpenFlag = false;
    workspaceSearchRevision++;
    clearTimeout(workspaceSearchDebounceTimer);
    latestPlanningOverlay = null;
    host.hidden = true;
    hideTooltip?.();
    onClose?.();
  }

  async function setWorkspaceSearch(value) {
    workspaceSearch = String(value || '').trim().toLowerCase();
    const revision = ++workspaceSearchRevision;
    clearTimeout(workspaceSearchDebounceTimer);
    if (!isOpenFlag) return;
    renderAll();
    if (!workspaceSearch || draft.sourceMode !== 'build') return;
    const runFetch = async () => {
      try {
        const response = await api(`/api/upgrade/metrics?q=${encodeURIComponent(workspaceSearch)}&limit=100`);
        if (revision !== workspaceSearchRevision || !isOpenFlag) return;
        let changed = false;
        for (const metric of response?.items ?? []) {
          if (!metricCatalog.some(entry => entry.metricKey === metric.metricKey) && !searchedWorkspaceMetrics.has(metric.metricKey)) {
            searchedWorkspaceMetrics.set(metric.metricKey, metric);
            changed = true;
          }
        }
        const activeClass = typeof document !== 'undefined' ? document.activeElement?.className || '' : '';
        const editingNumericInput = activeClass.includes('mod-plan-input') || activeClass.includes('upg-workspace-input');
        if (changed && !editingNumericInput) renderAll();
      } catch { /* locally available metrics remain searchable */ }
    };
    if (onWorkspaceRender && typeof setTimeout === 'function' && typeof document !== 'undefined' && document.getElementById) {
      workspaceSearchDebounceTimer = setTimeout(runFetch, 160);
    } else {
      await runFetch();
    }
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
    togglePosition,
    getPlanningOverlay: () => latestPlanningOverlay,
    setSearch: setWorkspaceSearch,
    setSource: (key, enabled) => {
      draft.sourceMask = { ...effectiveSourceMask(), [key]: enabled, tree: false };
      markConfigChanged();
      return refreshInspect();
    },
    setWeaponSet: value => { draft.weaponSet = value; markConfigChanged(); return refreshInspect(); },
  };
}
