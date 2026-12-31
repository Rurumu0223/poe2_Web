import { affixTagLabel } from './affix-origin.js';
import {
  canCompareCombinedDps,
  canCompareLedgerRow,
  isPlannerAdditiveRow,
  plannerSourceValue,
  projectLedgerRow,
  roundVal,
} from './modifier-projection.js';

export { canCompareCombinedDps };

const numberFmt = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 });
const signedFmt = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2, signDisplay: 'exceptZero' });

const ITEM_META_RE = /(?:(?:allowed|permitted)\s+(?:prefix|suffix)(?:\s+modifiers?)?|(?:prefix|suffix)(?:es)?(?:\s+modifiers?)?\s+(?:allowed|permitted)|maximum\s+(?:number\s+of\s+)?(?:prefix|suffix)(?:es)?(?:\s+modifiers?)?|effect\s+of\s+(?:prefix|suffix)es|允許(?:的)?(?:前|後)綴|允许(?:的)?(?:前|后)缀|(?:前|後|后)(?:綴|缀)效果)/i;

const UI_TEXT = {
  tw: {
    allOff: '請選擇至少一種來源（裝備、天賦或珠寶）',
    noMatch: '沒有符合目前篩選條件的詞條。',
    loading: '載入角色配裝後顯示詞條總覽。',
    summary: (rows, sources) => `共 ${rows} 種詞條 · ${sources} 處來源`,
    searchPlaceholder: '篩選詞條（繁中 / 簡中 / English）…',
    colExpand: '',
    colTags: '標籤',
    colModifier: '詞條',
    colCurrent: '當前',
    colSheet: '面板值',
    colSheetTip: 'PoB2 整角最終面板值，不受裝備 / 珠寶 / 天賦勾選篩選影響',
    colAction: '操作',
    colPlanTarget: '計畫值',
    colLock: '鎖',
    colItemTotal: '裝備值',
    colGain: '提升值',
    rangePlanningTip: '點傷按傷害下限計算。計畫值填換裝後下限，提升值為下限的變化量。',
    colReference: '參照',
    colDelta: '差值',
    sourceCount: n => `${n} 處`,
    panelRef: val => `${val}`,
    panelRefOnly: '面板參考值',
    localWeapon: '武器局部',
    localArmour: '防具局部',
    conditional: '條件',
    tagImplicit: '基底',
    tagRune: '符文',
    tagEnchant: '附魔',
    tagCorrupt: '腐化',
    tagDesecrated: '褻瀆',
    tagFractured: '破裂',
    tagUnique: '傳奇',
    tagItemMeta: '物品詞綴',
    tagUnparsed: '未解析',
    tagFixed: '固定',
    poolSectionHeading: '已選物品關聯詞條',
    splitAllSources: (count, total) => total ? `全部來源 (${count}) · ${total}` : `全部來源 (${count})`,
    splitPoolSources: (count, total) => total ? `已選計算來源 (${count}) · ${total}` : `已選計算來源 (${count})`,
    splitPoolEmpty: '目前所選裝備無此詞條',
    otherSectionPrefix: '',
    expandTip: '展開來源明細',
    collapseTip: '收起來源明細',
    subLockLocked: '已計入詞條下限保底（允許跨部位互補；若需鎖定單件詞綴請用左側「物品詞綴鎖」）',
    subLockUnlocked: '點擊把此來源數值計入總下限保底（可跨部位互補；鎖單件請用「物品詞綴鎖」）',
    subLockFullTip: '已隨總鎖保底（點擊取消此來源額度以設定允許降低範圍；鎖單件請用「物品詞綴鎖」）',
    subLockGoalDisabled: '已設定明確計畫目標，無需再按來源額度設保底',
    subFloorBtnActive: '已計下限',
    subFloorBtnInactive: '計入下限',
    groupEquipment: '穿戴裝備',
    groupTree: '天賦樹',
    groupJewel: '天賦珠寶',
    groupPobTree: 'PoB2 天賦小計（參考）',
    groupPobOther: 'PoB2 其他來源（參考）',
    groupFormula: 'PoB2 引擎計算',
    basisAggregate: '配裝彙總',
    basisPob: 'PoB2 明細',
    pobValueNote: val => `PoB2 計入 ${val}`,
    pobItemTotalNote: val => `PoB2 整件合計 ${val}`,
    expandMore: n => `展開其餘 ${n} 條 ▾`,
    collapseBack: '收起 ▴',
    sourceLabels: { equipment: '裝備', tree: '天賦', jewel: '珠寶' },
    sourceTips: {
      equipment: '裝備來源（穿戴裝備、符文與附魔）',
      tree: '天賦來源（已分配天賦節點）',
      jewel: '珠寶來源（已鑲嵌天賦寶珠）',
    },
    currentSide: '當前配裝',
    refSide: '參照配裝',
    deltaTitle: '差值來源對比',
    missingZeroNote: '該側無此詞條來源',
    treeUnavailableNote: '天賦資料讀取失敗，未計入天賦貢獻',
    treePartialNote: n => `部分天賦節點缺失（${n} 個），未計入完整天賦貢獻`,
    treeDeltaPausedNote: '天賦讀取失敗，全域詞條差值已暫停（關閉天賦篩選後可比對裝備與珠寶）',
    treePartialDeltaPausedNote: n => `部分天賦節點缺失（${n} 個），全域詞條差值已暫停（關閉天賦篩選後可比對裝備與珠寶）`,
    treeOnlyUnavailable: '天賦資料讀取失敗，無法統計天賦來源。',
    addGoalBtn: '+目標',
    addGoalTip: '將此詞條加入目標配裝計算器',
  },
  cn: {
    allOff: '请选择至少一种来源（装备、天赋或珠宝）',
    noMatch: '没有符合当前筛选条件的词条。',
    loading: '导入角色配装后显示词条总览。',
    summary: (rows, sources) => `共 ${rows} 种词条 · ${sources} 处来源`,
    searchPlaceholder: '筛选词条（简中 / 繁中 / English）…',
    colExpand: '',
    colTags: '标签',
    colModifier: '词条',
    colCurrent: '当前',
    colSheet: '面板值',
    colSheetTip: 'PoB2 整角最终面板值，不受装备 / 珠宝 / 天赋勾选筛选影响',
    colAction: '操作',
    colPlanTarget: '计划值',
    colLock: '锁',
    colItemTotal: '装备值',
    colGain: '提升值',
    rangePlanningTip: '点伤按伤害下限计算。计划值填换装后下限，提升值为下限的变化量。',
    colReference: '参照',
    colDelta: '差值',
    sourceCount: n => `${n} 处`,
    panelRef: val => `${val}`,
    panelRefOnly: '面板参考值',
    localWeapon: '武器局部',
    localArmour: '防具局部',
    conditional: '条件',
    tagImplicit: '基底',
    tagRune: '符文',
    tagEnchant: '附魔',
    tagCorrupt: '腐化',
    tagDesecrated: '亵渎',
    tagFractured: '破裂',
    tagUnique: '传奇',
    tagItemMeta: '物品词缀',
    tagUnparsed: '未解析',
    tagFixed: '固定',
    poolSectionHeading: '已选物品关联词条',
    splitAllSources: (count, total) => total ? `全部来源 (${count}) · ${total}` : `全部来源 (${count})`,
    splitPoolSources: (count, total) => total ? `已选计算来源 (${count}) · ${total}` : `已选计算来源 (${count})`,
    splitPoolEmpty: '当前所选装备无此词条',
    otherSectionPrefix: '',
    expandTip: '展开来源明细',
    collapseTip: '收起来源明细',
    subLockLocked: '已计入词条下限保底（允许跨部位互补；若需锁定单件词缀请用左侧「物品词缀锁」）',
    subLockUnlocked: '点击把此来源数值计入总下限保底（可跨部位互补；锁单件请用「物品词缀锁」）',
    subLockFullTip: '已随总锁保底（点击取消此来源额度以设置允许降低范围；锁单件请用「物品词缀锁」）',
    subLockGoalDisabled: '已设置明确计划目标，无需再按来源额度设保底',
    subFloorBtnActive: '已计下限',
    subFloorBtnInactive: '计入下限',
    groupEquipment: '穿戴装备',
    groupTree: '天赋树',
    groupJewel: '天赋宝珠',
    groupPobTree: 'PoB2 天赋小计（参考）',
    groupPobOther: 'PoB2 其他来源（参考）',
    groupFormula: 'PoB2 引擎计算',
    basisAggregate: '配装汇总',
    basisPob: 'PoB2 明细',
    pobValueNote: val => `PoB2 计入 ${val}`,
    pobItemTotalNote: val => `PoB2 整件合计 ${val}`,
    expandMore: n => `展开其余 ${n} 条 ▾`,
    collapseBack: '收起 ▴',
    sourceLabels: { equipment: '装备', tree: '天赋', jewel: '珠宝' },
    sourceTips: {
      equipment: '装备来源（穿戴装备、符文与附魔）',
      tree: '天赋来源（已分配天赋节点）',
      jewel: '珠宝来源（已镶嵌天赋宝珠）',
    },
    currentSide: '当前配装',
    refSide: '参照配装',
    deltaTitle: '差值来源对比',
    missingZeroNote: '该侧无此词条来源',
    treeUnavailableNote: '天赋数据读取失败，未计入天赋贡献',
    treePartialNote: n => `部分天赋节点缺失（${n} 个），未计入完整天赋贡献`,
    treeDeltaPausedNote: '天赋读取失败，全局词条差值已暂停（关闭天赋筛选后可比对装备与珠宝）',
    treePartialDeltaPausedNote: n => `部分天赋节点缺失（${n} 个），全局词条差值已暂停（关闭天赋筛选后可比对装备与珠宝）`,
    treeOnlyUnavailable: '天赋数据读取失败，无法统计天赋来源。',
    addGoalBtn: '+目标',
    addGoalTip: '将此词条加入目标配装计算器',
  },
  en: {
    allOff: 'Select at least one source (Gear, Passives, or Jewels)',
    noMatch: 'No modifiers match the current filter.',
    loading: 'Import a build to inspect aggregated modifiers.',
    summary: (rows, sources) => `${rows} modifiers · ${sources} sources`,
    searchPlaceholder: 'Filter modifiers (EN / 中文)…',
    colExpand: '',
    colTags: 'Tags',
    colModifier: 'Modifier',
    colCurrent: 'Current',
    colSheet: 'Sheet',
    colSheetTip: 'Final PoB2 character sheet value (unaffected by source filters)',
    colAction: 'Action',
    colPlanTarget: 'Target',
    colLock: 'Lock',
    colItemTotal: 'Item value',
    colGain: 'Gain',
    rangePlanningTip: 'Damage ranges use the lower endpoint. Target sets the new minimum damage, and Gain changes that minimum.',
    colReference: 'Reference',
    colDelta: 'Delta',
    sourceCount: n => `${n}`,
    panelRef: val => `${val}`,
    panelRefOnly: 'PoB2 Sheet',
    localWeapon: 'Local Wep',
    localArmour: 'Local Arm',
    conditional: 'Cond',
    tagImplicit: 'Base',
    tagRune: 'Rune',
    tagEnchant: 'Enchant',
    tagCorrupt: 'Corrupt',
    tagDesecrated: 'Desecrated',
    tagFractured: 'Fractured',
    tagUnique: 'Unique',
    tagItemMeta: 'Item Mod',
    tagUnparsed: 'Unparsed',
    tagFixed: 'Fixed',
    poolSectionHeading: 'Selected Items Modifiers',
    splitAllSources: (count, total) => total ? `All sources (${count}) · ${total}` : `All sources (${count})`,
    splitPoolSources: (count, total) => total ? `Selected pool (${count}) · ${total}` : `Selected pool (${count})`,
    splitPoolEmpty: 'No selected gear source',
    otherSectionPrefix: '',
    expandTip: 'Expand sources',
    collapseTip: 'Collapse sources',
    subLockLocked: 'Counted in metric floor (cross-slot interchangeable; use Item Affix Locks for single-item pinning)',
    subLockUnlocked: 'Click to count this source in metric floor (cross-slot; use Item Affix Locks to pin one item)',
    subLockFullTip: 'Covered by full metric lock (click to unlock this share into a partial floor)',
    subLockGoalDisabled: 'Explicit target is set; source floor quota is disabled',
    subFloorBtnActive: 'In Floor',
    subFloorBtnInactive: 'Floor',
    groupEquipment: 'Equipped Gear',
    groupTree: 'Passive Tree',
    groupJewel: 'Socketed Jewels',
    groupPobTree: 'PoB2 Tree Subtotal (Ref)',
    groupPobOther: 'PoB2 Other Sources (Ref)',
    groupFormula: 'PoB2 Formula',
    basisAggregate: 'Build Sum',
    basisPob: 'PoB2 Verified',
    pobValueNote: val => `PoB2 ${val}`,
    pobItemTotalNote: val => `PoB2 item total ${val}`,
    expandMore: n => `Show ${n} more ▾`,
    collapseBack: 'Collapse ▴',
    sourceLabels: { equipment: 'Gear', tree: 'Passives', jewel: 'Jewels' },
    sourceTips: {
      equipment: 'Gear sources (equipped items, runes & enchants)',
      tree: 'Passive tree sources (allocated nodes)',
      jewel: 'Jewel sources (socketed jewels)',
    },
    currentSide: 'Current Build',
    refSide: 'Reference Build',
    deltaTitle: 'Comparison Sources',
    missingZeroNote: 'No source on this side',
    treeUnavailableNote: 'Passive tree failed to load; tree contributions omitted',
    treePartialNote: n => `Partial passive tree (${n} missing node(s)); tree sum incomplete`,
    treeDeltaPausedNote: 'Passive tree unavailable; global deltas paused (turn off Tree filter to compare gear & jewels)',
    treePartialDeltaPausedNote: n => `Partial passive tree (${n} missing node(s)); global deltas paused (turn off Tree filter to compare gear & jewels)`,
    treeOnlyUnavailable: 'Passive tree data failed to load; tree sources are unavailable.',
    addGoalBtn: '+Goal',
    addGoalTip: 'Add modifier to Target Upgrade Planner',
  },
};

function pickLang(map, lang, fallback = '') {
  if (!map || typeof map !== 'object') return fallback;
  return map[lang] || map.tw || map.cn || map.en || fallback;
}

function formatRowValue(row, val, valMin, valMax, signed = false) {
  const fmt = signed ? signedFmt : numberFmt;
  if (row.kind === 'panel_reference') {
    if (!Number.isFinite(val)) return '—';
    return numberFmt.format(val);
  }
  if (row.kind === 'range') {
    if (!Number.isFinite(valMin) || !Number.isFinite(valMax)) return '—';
    return `${signed ? signedFmt.format(valMin) : numberFmt.format(valMin)}–${numberFmt.format(valMax)}`;
  }
  if (row.kind === 'numeric') {
    if (!Number.isFinite(val)) return '—';
    const prefix = !signed && row.operation === 'flat' && val > 0 ? '+' : (!signed && (row.operation === 'points' || row.operation === 'increased' || row.operation === 'cap') && val > 0 ? '+' : '');
    return `${prefix}${fmt.format(val)}${row.unit || ''}`;
  }
  if (row.kind === 'multiplicative') {
    return val || '—';
  }
  if (row.kind === 'mechanic') {
    return val ? String(val) : '—';
  }
  return '—';
}

function formatPanelRef(statKey, value) {
  if (!Number.isFinite(value)) return '';
  const isPct = /Resist$|BlockChance$/.test(statKey ?? '');
  return `${numberFmt.format(value)}${isPct ? '%' : ''}`;
}

/**
 * Pure filter projection: applies the 3 source toggles to a single ledger row.
 * Exported so unit tests can verify exact 300% + 200% + 50% filtering math directly!
 */
export function shouldIncludeFilteredRow(filtered, allSourcesOn) {
  if (!filtered) return false;
  if (filtered.hasActiveSources) return true;
  if (filtered.kind === 'panel_reference') return Number.isFinite(filtered.panelRefValue);
  // Preserve all 15 original character panel stats that have a PoB2 panel reading when all 3 source switches are on
  if (allSourcesOn && filtered.statKey && Number.isFinite(filtered.panelRefValue)) return true;
  return false;
}

export function computeModifierDelta(curRow, refRow, curLedger, refLedger, activeSources = null) {
  const sample = curRow || refRow;
  const check = canCompareLedgerRow(sample, curLedger, refLedger, activeSources);
  if (!check.comparable) return { text: '—', tone: 'stat-neutral' };
  if (sample.kind === 'panel_reference') {
    const a = curRow?.filteredValue;
    const b = refRow?.filteredValue;
    if (!Number.isFinite(a) || !Number.isFinite(b)) return { text: '—', tone: 'stat-neutral' };
    const diff = roundVal(a - b);
    const text = diff === 0 ? '0' : `${signedFmt.format(diff)}`;
    return { text, tone: diff > 0 ? 'stat-higher' : diff < 0 ? 'stat-lower' : 'stat-neutral' };
  }
  if (sample.kind === 'numeric') {
    const a = curRow?.filteredValue;
    const b = refRow?.filteredValue;
    // Only treat absent side as 0 when one side has a verified numeric sum and the other has 0 active sources
    const left = Number.isFinite(a) ? a : ((!curRow || curRow.filteredSourceCount === 0) && Number.isFinite(b) ? 0 : null);
    const right = Number.isFinite(b) ? b : ((!refRow || refRow.filteredSourceCount === 0) && Number.isFinite(a) ? 0 : null);
    if (!Number.isFinite(left) || !Number.isFinite(right)) return { text: '—', tone: 'stat-neutral' };
    const diff = roundVal(left - right);
    if (!Number.isFinite(diff)) return { text: '—', tone: 'stat-neutral' };
    const unit = sample.unit || '';
    const text = diff === 0 ? '0' : `${signedFmt.format(diff)}${unit}`;
    return { text, tone: diff > 0 ? 'stat-higher' : diff < 0 ? 'stat-lower' : 'stat-neutral' };
  }
  if (sample.kind === 'range') {
    const aMin = curRow?.filteredValueMin;
    const aMax = curRow?.filteredValueMax;
    const bMin = refRow?.filteredValueMin;
    const bMax = refRow?.filteredValueMax;
    if (Number.isFinite(aMin) && Number.isFinite(aMax) && Number.isFinite(bMin) && Number.isFinite(bMax)) {
      const dMid = roundVal(((aMin + aMax) - (bMin + bMax)) / 2);
      return {
        text: dMid === 0 ? '0' : `${signedFmt.format(dMid)}`,
        tone: dMid > 0 ? 'stat-higher' : dMid < 0 ? 'stat-lower' : 'stat-neutral',
      };
    }
    return { text: '≠', tone: 'stat-neutral' };
  }
  const leftCount = curRow?.filteredSourceCount ?? 0;
  const rightCount = refRow?.filteredSourceCount ?? 0;
  if (leftCount === rightCount) return { text: '＝', tone: 'stat-neutral' };
  return { text: signedFmt.format(leftCount - rightCount), tone: leftCount > rightCount ? 'stat-higher' : 'stat-lower' };
}

export function filterLedgerRow(row, activeSources) {
  return projectLedgerRow(row, activeSources);
}

export function setupModifierPanel({
  $, make, getLang, describeOnHover, hideTooltip, getPinnedKey, refreshPinnedTooltip,
  clearSourceHighlight, highlightEquipment, focusNode, canFocusNode,
  pickDbUrl, openTradeForItem, openTradeForPassive, getItemById,
  getEquipmentPanel, onAddUpgradeGoal, makeInlineCopyButton = null, panelDetails,
}) {
  const activeSources = { equipment: true, tree: true, jewel: true };
  let searchQuery = '';
  let lastRenderArgs = null;
  let planningOverlay = null;
  const expandedRowKeys = new Set();
  const pinnedRefreshers = new Map();
  const planningRowDomMap = new Map();

  const panelEl = $('modifier-panel');
  const togglesWrap = $('modifier-source-toggles');
  const searchInput = $('modifier-search');
  const summaryBar = $('modifier-summary-bar');
  const listEl = $('modifier-list');

  const ui = () => UI_TEXT[getLang?.() ?? 'tw'] || UI_TEXT.tw;

  function syncToggleUI() {
    const t = ui();
    if (searchInput) searchInput.placeholder = t.searchPlaceholder;
    for (const btn of togglesWrap?.querySelectorAll('button[data-source]') ?? []) {
      const key = btn.dataset.source;
      const on = planningOverlay ? Boolean(planningOverlay.sourceMask?.[key]) : Boolean(activeSources[key]);
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-pressed', String(on));
      btn.title = t.sourceTips[key] || key;
      btn.setAttribute('aria-label', t.sourceLabels[key] || key);
      const lbl = btn.querySelector('.mod-src-label');
      if (lbl) lbl.textContent = t.sourceLabels[key] || key;
    }
  }

  for (const btn of togglesWrap?.querySelectorAll('button[data-source]') ?? []) {
    btn.addEventListener('click', () => {
      if (planningOverlay) return;
      const key = btn.dataset.source;
      if (!key) return;
      activeSources[key] = !activeSources[key];
      syncToggleUI();
      clearSourceHighlight?.();
      if (lastRenderArgs) render(lastRenderArgs.current, lastRenderArgs.reference, lastRenderArgs.comparing, lastRenderArgs.weaponSet, lastRenderArgs.referenceWeaponSet);
      const pinnedKey = getPinnedKey?.();
      if (pinnedKey && String(pinnedKey).startsWith('mod-row:')) {
        const refresher = pinnedRefreshers.get(pinnedKey);
        if (refresher) refresher();
        else hideTooltip?.();
      }
    });
  }

  searchInput?.addEventListener('input', () => {
    if (planningOverlay) return;
    searchQuery = searchInput.value.trim().toLowerCase();
    if (lastRenderArgs) render(lastRenderArgs.current, lastRenderArgs.reference, lastRenderArgs.comparing, lastRenderArgs.weaponSet, lastRenderArgs.referenceWeaponSet);
  });

  function formatGroupSubtotal(row, group) {
    if (!group || !group.count) return '';
    if (row.kind === 'range') {
      if (!Number.isFinite(group.valueMin) || !Number.isFinite(group.valueMax)) return '';
      return `+${numberFmt.format(group.valueMin)}–${numberFmt.format(group.valueMax)}`;
    }
    if (row.kind === 'numeric') {
      if (!Number.isFinite(group.value)) return '';
      return `${group.value > 0 ? '+' : ''}${numberFmt.format(group.value)}${row.unit || ''}`;
    }
    return '';
  }

  function formatSourceValue(row, src) {
    if (row.kind === 'range' && Number.isFinite(src.valueMin) && Number.isFinite(src.valueMax)) {
      return `+${numberFmt.format(src.valueMin)}–${numberFmt.format(src.valueMax)}`;
    }
    if (row.kind === 'numeric' || row.kind === 'multiplicative') {
      const v = Number.isFinite(src.effectiveValue) ? src.effectiveValue : src.rawValue;
      if (Number.isFinite(v)) {
        return `${v > 0 ? '+' : ''}${numberFmt.format(v)}${row.unit || ''}`;
      }
    }
    return '';
  }

  function formatPobDiffNote(row, src, t) {
    if (!Number.isFinite(src?.pobValue)) return '';
    const formatted = formatSourceValue(row, { ...src, effectiveValue: src.pobValue });
    if (src.pobValueScope === 'item_total') {
      return src.valueBasis === 'pob_verified' ? '' : t.pobItemTotalNote(formatted);
    }
    if (Number.isFinite(src.rawValue) && Math.abs(src.pobValue - src.rawValue) > 0.01) {
      return t.pobValueNote(formatted);
    }
    return '';
  }

  function buildSourceEntryForTooltip(row, src, sideIdx, lang, t) {
    const isRef = sideIdx === 1;
    const sideName = isRef ? 'reference' : 'current';
    const item = src.itemId != null ? getItemById?.(src.itemId, isRef) : null;
    const basisTag = src.valueBasis === 'pob_verified' ? t.basisPob : t.basisAggregate;
    const lineText = pickLang(src.lineByLang, lang, src.lineByLang?.en || '');
    const lineEn = src.lineByLang?.en || '';

    if (src.sourceType === 'equipment') {
      const label = pickLang(src.itemNameByLang, lang, src.itemNameByLang?.en || '');
      const labelEn = src.itemNameByLang?.en || '';
      const badge = pickLang(src.slotByLang, lang, src.slotKey || '');
      const localTags = src.tagsByLang?.[lang] ?? src.tagsByLang?.tw ?? [];
      const pobDiffNote = formatPobDiffNote(row, src, t);
      return {
        badge,
        label,
        labelEn,
        value: formatSourceValue(row, src),
        tierLabel: src.tierLabel || (src.isUniqueItem ? (lang === 'en' ? 'Unique' : lang === 'tw' ? '傳奇' : '传奇') : null),
        tierTone: src.tier === 1 || src.tierNote ? 'top' : src.tier && src.tier <= 3 ? 'high' : src.isUniqueItem ? 'unique' : 'mid',
        tags: localTags.slice(0, 2).map((tag, i) => affixTagLabel(tag, src.tagKeys?.[i], src.origin, lang)),
        tagKeys: (src.tagKeys ?? []).slice(0, 2),
        basisTag,
        note: [lineText, pobDiffNote].filter(Boolean).join(' · '),
        noteEn: lineEn && lineEn !== lineText ? lineEn : '',
        sourceKey: src.sourceKey,
        sourceType: src.sourceType,
        affixType: src.affixType,
        slotKey: src.slotKey,
        itemId: src.itemId,
        equipmentPanel: getEquipmentPanel?.(isRef),
        highlightTarget: src.slotKey ? { slotKey: src.slotKey, itemId: src.itemId } : null,
        onFocus: src.slotKey ? () => highlightEquipment?.(src.slotKey, src.itemId, isRef) : null,
        tradeItem: item || null,
        tradeSide: sideName,
        tradeSlotKey: src.slotKey,
        dbUrl: pickDbUrl?.(src.dbUrls),
      };
    }

    if (src.sourceType === 'jewel') {
      const label = pickLang(src.itemNameByLang, lang, src.itemNameByLang?.en || '');
      const labelEn = src.itemNameByLang?.en || '';
      const badge = pickLang(src.slotByLang, lang, src.slotKey || '');
      const localTags = src.tagsByLang?.[lang] ?? src.tagsByLang?.tw ?? [];
      const pobDiffNote = formatPobDiffNote(row, src, t);
      return {
        badge,
        label,
        labelEn,
        value: formatSourceValue(row, src),
        tierLabel: src.tierLabel || (src.isUniqueItem ? (lang === 'en' ? 'Unique' : lang === 'tw' ? '傳奇' : '传奇') : null),
        tierTone: src.tier === 1 || src.tierNote ? 'top' : src.tier && src.tier <= 3 ? 'high' : src.isUniqueItem ? 'unique' : 'mid',
        tags: localTags.slice(0, 2).map((tag, i) => affixTagLabel(tag, src.tagKeys?.[i], src.origin, lang)),
        tagKeys: (src.tagKeys ?? []).slice(0, 2),
        basisTag,
        note: [lineText, pobDiffNote].filter(Boolean).join(' · '),
        noteEn: lineEn && lineEn !== lineText ? lineEn : '',
        sourceKey: src.sourceKey,
        sourceType: src.sourceType,
        affixType: src.affixType,
        slotKey: src.slotKey,
        itemId: src.itemId,
        nodeId: src.nodeId,
        onFocus: !planningOverlay && src.nodeId != null && canFocusNode?.(src.nodeId, sideIdx)
          ? () => { hideTooltip?.(); focusNode?.(src.nodeId, sideIdx); }
          : (src.slotKey ? () => highlightEquipment?.(src.slotKey, src.itemId, isRef) : null),
        tradeItem: item || null,
        tradeSide: sideName,
        tradeSlotKey: src.slotKey || (src.nodeId != null ? `Jewel ${src.nodeId}` : null),
        dbUrl: pickDbUrl?.(src.dbUrls),
      };
    }

    // Passive tree source (NEVER displays equipment T-tier!)
    const label = pickLang(src.nodeNameByLang, lang, src.nodeNameByLang?.en || `Node ${src.nodeId}`);
    const labelEn = src.nodeNameByLang?.en || '';
    const jewelNote = src.jewelRef
      ? `${lang === 'en' ? 'Modified by' : lang === 'tw' ? '由珠寶改寫' : '由珠宝改写'}: ${pickLang(src.jewelRef.itemNameByLang, lang)}`
      : '';
    const tradePassive = src.tradeOptionIds?.length ? {
      id: src.nodeId,
      treeVersion: src.treeVersion,
      isRenamedOverride: src.isRenamedOverride,
      name: labelEn || label,
      names: src.nodeNameByLang,
      poe2dbSlug: src.poe2dbSlug,
      tradeOptionIds: src.tradeOptionIds,
      isKeystone: Boolean(src.isKeystone),
    } : null;
    return {
      badge: src.isKeystone ? (lang === 'en' ? 'Keystone' : lang === 'tw' ? '核心' : '基石') : '',
      label,
      labelEn,
      value: formatSourceValue(row, src),
      basisTag,
      note: [lineText, src.condition ? `(${src.condition})` : '', jewelNote].filter(Boolean).join(' · '),
      noteEn: lineEn && lineEn !== lineText ? lineEn : '',
      sourceKey: src.sourceKey,
      sourceType: src.sourceType,
      nodeId: src.nodeId,
      onFocus: src.nodeId != null && canFocusNode?.(src.nodeId, sideIdx)
        ? () => { hideTooltip?.(); focusNode?.(src.nodeId, sideIdx); }
        : null,
      tradePassive,
      tradeSide: sideName,
      dbUrl: pickDbUrl?.(src.dbUrls),
    };
  }

  function buildSectionsForSide(filteredRow, sideIdx, lang, t, sidePrefix = '', maskOverride = null) {
    if (!filteredRow) return [];
    const mask = maskOverride || activeSources;
    const sections = [];
    const groupDefs = [
      ['equipment', t.groupEquipment, 'equipment'],
      ['tree', t.groupTree, 'tree'],
      ['jewel', t.groupJewel, 'jewel'],
    ];

    for (const [key, titleBase, tone] of groupDefs) {
      const g = filteredRow.filteredGroups?.[key];
      if (!g || !g.sources?.length) continue;
      const sub = formatGroupSubtotal(filteredRow, g);
      const heading = `${sidePrefix}${titleBase} (${g.count})${sub ? ` · ${sub}` : ''}`;
      sections.push({
        title: heading,
        tone,
        defaultLimit: 5,
        expandLabel: t.expandMore,
        collapseLabel: t.collapseBack,
        entries: g.sources.map(src => ({
          ...buildSourceEntryForTooltip(filteredRow, src, sideIdx, lang, t),
          _rawSource: src,
        })),
      });
    }

    // PoB2 supplementary tree subtotal (strictly separate, never added to local sum)
    if (mask.tree && Array.isArray(filteredRow.pobTreeSubtotal) && filteredRow.pobTreeSubtotal.length) {
      const vals = filteredRow.pobTreeSubtotal
        .map(e => Number.isFinite(e.number) ? `${e.number > 0 ? '+' : ''}${numberFmt.format(e.number)}${e.kind === 'increased' || e.kind === 'points' ? '%' : ''}` : e.text)
        .filter(Boolean);
      if (vals.length) {
        sections.push({
          title: `${sidePrefix}${t.groupPobTree}`,
          tone: 'tree',
          entries: [{ label: lang === 'en' ? 'PoB2 Passive Tree Subtotal' : lang === 'tw' ? 'PoB2 天賦總計（獨立口徑）' : 'PoB2 天赋总计（独立口径）', value: vals.join(' · ') }],
        });
      }
    }

    // PoB2 reference extras on panel rows (accessories, skills, conversion, other, formula)
    if (filteredRow.pobExtras) {
      const extraEntries = [];
      for (const bucket of ['accessories', 'skills', 'conversion', 'other']) {
        for (const e of (filteredRow.pobExtras[bucket] ?? [])) {
          extraEntries.push({
            badge: pickLang(e.slotByLang, lang, e.slot || ''),
            label: pickLang(e.labelByLang, lang, e.label || ''),
            labelEn: e.labelByLang?.en || '',
            value: Number.isFinite(e.number) ? `${e.number > 0 ? '+' : ''}${numberFmt.format(e.number)}${e.kind === 'increased' || e.kind === 'points' ? '%' : ''}` : (e.text || ''),
            note: e.detail || '',
          });
        }
      }
      if (extraEntries.length) {
        sections.push({
          title: `${sidePrefix}${t.groupPobOther}`,
          tone: 'other',
          defaultLimit: 5,
          expandLabel: t.expandMore,
          collapseLabel: t.collapseBack,
          entries: extraEntries,
        });
      }
      if (filteredRow.pobExtras.formula?.length) {
        sections.push({
          title: `${sidePrefix}${t.groupFormula}`,
          tone: 'formula',
          entries: filteredRow.pobExtras.formula.map(line => ({ label: line })),
        });
      }
    }

    return sections;
  }

  function makeTooltipDetails(filteredRow, sideIdx, lang, t, sideLedger = null) {
    const label = pickLang(filteredRow.labelByLang, lang, filteredRow.rowKey);
    const labelEn = filteredRow.labelByLang?.en || '';
    const valStr = formatRowValue(filteredRow, filteredRow.filteredValue, filteredRow.filteredValueMin, filteredRow.filteredValueMax);
    const subParts = [sideIdx === 1 ? t.refSide : t.currentSide];
    if (filteredRow.kind === 'panel_reference') subParts.push(t.panelRefOnly);
    else subParts.push(t.sourceCount(filteredRow.filteredSourceCount));
    if (filteredRow.statKey && filteredRow.kind !== 'panel_reference' && Number.isFinite(filteredRow.panelRefValue)) {
      subParts.push(t.panelRef(formatPanelRef(filteredRow.statKey, filteredRow.panelRefValue)));
    }
    const sections = buildSectionsForSide(filteredRow, sideIdx, lang, t);
    if (filteredRow.kind === 'panel_reference' && panelDetails && sideLedger?.context?.coreStatsMatchesWeaponSet) {
      sections.unshift(...panelDetails(sideIdx === 1, filteredRow.statKey));
    }
    const isGlobalRow = !filteredRow.scope?.locality || filteredRow.scope.locality === 'global';
    if (
      activeSources.tree
      && isGlobalRow
      && filteredRow.kind !== 'panel_reference'
      && sideLedger?.context?.treeAvailable === false
    ) {
      const missingCount = Number(sideLedger?.context?.missingTreeNodeCount) || 0;
      sections.push({
        title: t.groupTree,
        tone: 'tree',
        entries: [{ label: missingCount > 0 ? t.treePartialNote(missingCount) : t.treeUnavailableNote }],
      });
    }
    return {
      title: `${label} · ${valStr}`,
      titleEn: labelEn && labelEn !== label ? labelEn : undefined,
      copyEnText: labelEn || undefined,
      subtitle: subParts.join(' · '),
      sections: sections.length ? sections : [{ title: t.groupPobOther, tone: 'other', entries: [{ label: t.missingZeroNote }] }],
      equipmentPanel: getEquipmentPanel?.(sideIdx === 1),
      alignLeft: sideIdx === 1,
    };
  }

  function makeDeltaTooltipDetails(curRow, refRow, deltaText, lang, t) {
    const sample = curRow || refRow;
    const label = pickLang(sample.labelByLang, lang, sample.rowKey);
    const labelEn = sample.labelByLang?.en || '';
    const sections = [
      ...buildSectionsForSide(curRow, 0, lang, t, `${t.colCurrent} · `),
      ...buildSectionsForSide(refRow, 1, lang, t, `${t.colReference} · `),
    ];
    return {
      title: `${label} · ${deltaText}`,
      titleEn: labelEn && labelEn !== label ? labelEn : undefined,
      copyEnText: labelEn || undefined,
      subtitle: t.deltaTitle,
      sections: sections.length ? sections : [{ title: t.deltaTitle, tone: 'other', entries: [{ label: t.missingZeroNote }] }],
      alignLeft: true,
    };
  }

  function matchesQuery(row, q) {
    if (!q) return true;
    const tokens = String(q).trim().toLowerCase().split(/\s+/).filter(Boolean);
    const hay = [
      row.rowKey,
      row.metricKey,
      row.labelByLang?.tw,
      row.labelByLang?.cn,
      row.labelByLang?.en,
      row.statKey,
      row.aliases,
      row.scope?.condition,
    ].filter(Boolean).join(' ').toLowerCase();
    return tokens.every(tok => hay.includes(tok));
  }

  function affixTypeLabel(affixType, t) {
    if (affixType === 'rune') return { cls: 'is-rune', text: t.tagRune };
    if (affixType === 'enchant') return { cls: 'is-enchant', text: t.tagEnchant };
    if (affixType === 'implicit') return { cls: 'is-implicit', text: t.tagImplicit };
    if (affixType === 'corrupted') return { cls: 'is-corrupt', text: t.tagCorrupt };
    if (affixType === 'desecrated') return { cls: 'is-desecrated', text: t.tagDesecrated };
    if (affixType === 'fractured') return { cls: 'is-fractured', text: t.tagFractured };
    return null;
  }

  function buildTagCell(row, lang, t) {
    const cell = make('div', 'mod-tag-cell');
    const pills = [];
    const seen = new Set();
    const addPill = (cls, text, titleText = '') => {
      if (!text || seen.has(text)) return;
      seen.add(text);
      pills.push({ cls, text, titleText });
    };

    const localSlotText = row.scope?.slotByLang ? pickLang(row.scope.slotByLang, lang, row.scope.slotKey || '') : '';
    if (row.scope?.locality === 'local_weapon') {
      addPill('is-local', localSlotText ? `${t.localWeapon}·${localSlotText}` : t.localWeapon);
    } else if (row.scope?.locality === 'local_armour') {
      addPill('is-local', localSlotText ? `${t.localArmour}·${localSlotText}` : t.localArmour);
    }
    if (row.scope?.conditional) {
      addPill('is-cond', t.conditional, row.scope.condition || '');
    }
    const labelJoined = `${row.rowKey || ''} ${row.labelByLang?.en || ''} ${row.labelByLang?.tw || ''} ${row.labelByLang?.cn || ''}`;
    if (row.scope?.itemMeta || ITEM_META_RE.test(labelJoined)) {
      addPill('is-item-meta', t.tagItemMeta);
    }
    if (row.kind === 'panel_reference') {
      addPill('is-panel', t.panelRefOnly);
    }

    const eqSources = [...(row.filteredGroups?.equipment?.sources ?? []), ...(row.filteredGroups?.jewel?.sources ?? [])];
    if (eqSources.length) {
      const types = new Set(eqSources.map(s => s.affixType).filter(Boolean));
      const tagKeySet = new Set(eqSources.flatMap(s => s.tagKeys ?? []));
      if (types.has('rune')) addPill('is-rune', t.tagRune);
      if (types.has('enchant')) addPill('is-enchant', t.tagEnchant);
      if (types.has('implicit')) addPill('is-implicit', t.tagImplicit);
      if (types.has('corrupted')) addPill('is-corrupt', t.tagCorrupt);
      if (types.has('desecrated') || tagKeySet.has('desecrated')) addPill('is-desecrated', t.tagDesecrated);
      if (types.has('fractured') || tagKeySet.has('fractured')) addPill('is-fractured', t.tagFractured);
      if (eqSources.every(s => s.isUniqueItem)) addPill('is-unique', t.tagUnique);
    }

    for (const p of pills.slice(0, 2)) {
      const pill = make('span', `mod-scope-pill ${p.cls}`, p.text);
      if (p.titleText) pill.title = p.titleText;
      cell.append(pill);
    }
    if (pills.length > 2) cell.title = pills.map(p => p.text).join(' · ');
    return cell;
  }

  function buildNameCell(row, lang) {
    const wrap = make('div', 'mod-row-name-wrap');
    const nameText = pickLang(row.labelByLang, lang, row.rowKey || row.metricKey);
    const nameSpan = make('span', 'mod-row-name', nameText);
    const enName = row.labelByLang?.en || '';
    if (enName && enName !== nameText) {
      nameSpan.dataset.enOriginal = enName;
      nameSpan.dataset.enCopyable = '1';
    }
    wrap.title = nameText;
    wrap.append(nameSpan);
    return wrap;
  }

  function makeLockIconSvg() {
    const ns = 'http://www.w3.org/2000/svg';
    const icon = document.createElementNS(ns, 'svg');
    icon.setAttribute('viewBox', '0 0 24 24');
    icon.setAttribute('fill', 'none');
    icon.setAttribute('stroke', 'currentColor');
    icon.setAttribute('stroke-width', '1.8');
    icon.setAttribute('stroke-linecap', 'round');
    icon.setAttribute('stroke-linejoin', 'round');
    const shackle = document.createElementNS(ns, 'path');
    const body = document.createElementNS(ns, 'rect');
    body.setAttribute('x', '5');
    body.setAttribute('y', '10');
    body.setAttribute('width', '14');
    body.setAttribute('height', '11');
    body.setAttribute('rx', '2');
    icon.append(shackle, body);
    return { icon, shackle };
  }

  function applyLockVisual(btn, shackle, state, titleText) {
    btn.className = 'db-link upg-workspace-guard'
      + (state === 'full' ? ' is-locked' : state === 'partial' ? ' is-partial' : '');
    shackle.setAttribute('d', state === 'unlocked' ? 'M7 10V7a5 5 0 0 1 9-3' : 'M7 10V7a5 5 0 0 1 10 0v3');
    btn.title = titleText || '';
    btn.setAttribute('aria-pressed', String(state !== 'unlocked'));
  }

  function appendEntryLabelWithCopy(container, text, enText, cls = 'mod-drawer-label') {
    const lbl = make('span', cls, text || '');
    if (enText && enText !== text) {
      lbl.dataset.enOriginal = enText;
      lbl.dataset.enCopyable = '1';
      if (makeInlineCopyButton) {
        const wrap = make('span', 'name-copy-wrap');
        wrap.append(lbl);
        const copyBtn = makeInlineCopyButton(enText);
        if (copyBtn) wrap.append(copyBtn);
        container.append(wrap);
        return;
      }
    }
    container.append(lbl);
  }

  function appendEntryMetaTags(infoWrap, entry, t) {
    if (entry.badge) infoWrap.append(make('span', 'tooltip-badge', entry.badge));
    const tagKeys = entry.tagKeys ?? [];
    const affTag = affixTypeLabel(entry.affixType, t);
    if (affTag && !tagKeys.includes(entry.affixType) && !(entry.affixType === 'rune' && tagKeys.includes('bonded'))) {
      infoWrap.append(make('span', `mod-scope-pill ${affTag.cls}`, affTag.text));
    }
    for (const [ti, tk] of tagKeys.entries()) {
      const tagLabel = affixTypeLabel(tk, t);
      if (tagLabel) infoWrap.append(make('span', `mod-scope-pill ${tagLabel.cls}`, entry.tags?.[ti] || tagLabel.text));
      else if (entry.tags?.[ti]) infoWrap.append(make('span', 'mod-scope-pill', entry.tags[ti]));
    }
    if (entry.tierLabel) infoWrap.append(make('span', `tier-badge is-${entry.tierTone || 'mid'}`, entry.tierLabel));
  }

  function makeSubLockButton(key, rawSrc, overlay, canPlanRow, t, subLockEntries) {
    const subBtn = make('button', 'db-link mod-sub-lock-btn');
    subBtn.type = 'button';
    const { icon, shackle } = makeLockIconSvg();
    const subLbl = make('span', 'mod-sub-lock-text', t.subFloorBtnInactive);
    subBtn.append(icon, subLbl);
    const syncSub = () => {
      const rowSt = overlay.getRowState?.(key);
      const hasGoal = Boolean(rowSt?.hasGoal);
      const locked = !hasGoal && Boolean(overlay.isSubSourceLocked?.(key, rawSrc));
      const fullSummary = !hasGoal && rowSt?.lockedState === 'full';
      subBtn.disabled = !canPlanRow || hasGoal;
      subBtn.className = `db-link mod-sub-lock-btn${locked ? ' is-locked' : ''}`;
      shackle.setAttribute('d', locked ? 'M7 10V7a5 5 0 0 1 10 0v3' : 'M7 10V7a5 5 0 0 1 9-3');
      subLbl.textContent = locked ? t.subFloorBtnActive : t.subFloorBtnInactive;
      subBtn.title = !canPlanRow
        ? (rowSt?.lockTitle || '')
        : hasGoal
          ? t.subLockGoalDisabled
          : locked
            ? (fullSummary ? t.subLockFullTip : t.subLockLocked)
            : t.subLockUnlocked;
      subBtn.setAttribute('aria-pressed', String(locked));
    };
    syncSub();
    subBtn.addEventListener('click', ev => {
      ev.stopPropagation();
      overlay.onToggleSubSourceLock?.(key, rawSrc);
      syncPlanningRow(key);
    });
    subLockEntries.push({ rawSrc, syncSub });
    return subBtn;
  }

  function renderPlanningSplitDrawer(curRow, lang, t, overlay, canPlanRow, key) {
    const mask = overlay?.sourceMask || activeSources;
    const sections = buildSectionsForSide(curRow, 0, lang, t, '', mask);
    if (!sections.length) return null;
    const matchedEntries = [];
    const unmatchedEntries = [];
    for (const sec of sections) {
      for (const entry of sec.entries) {
        const isMatched = Boolean(
          entry._rawSource
          && (entry.sourceType === 'equipment' || entry.sourceType === 'jewel')
          && overlay.isSourceSwappable?.(entry._rawSource),
        );
        if (isMatched) matchedEntries.push(entry);
        else unmatchedEntries.push(entry);
      }
    }
    const leftEntries = [...matchedEntries, ...unmatchedEntries];
    if (!leftEntries.length) return null;

    const rowSt = overlay.getRowState?.(key);
    const leftTotalText = curRow.filteredSourceCount > 0 ? displayValueForRow(curRow, t) : '';
    const computedPoolSum = matchedEntries.reduce((sum, entry) => {
      const src = entry._rawSource;
      const v = src ? plannerSourceValue(curRow, src) : null;
      return Number.isFinite(v) ? sum + v : sum;
    }, 0);
    const poolSumVal = Number.isFinite(rowSt?.poolValue)
      ? rowSt.poolValue
      : (matchedEntries.length ? computedPoolSum : null);
    const rightTotalText = Number.isFinite(poolSumVal)
      ? `${signedFmt.format(poolSumVal)}${rowSt?.unit || curRow.unit || ''}`
      : '';

    const drawer = make('div', 'mod-sources-split');
    const subLockEntries = [];

    const leftHead = make('div', 'mod-split-head is-left', t.splitAllSources(leftEntries.length, leftTotalText));
    const rightHead = make('div', 'mod-split-head is-right', t.splitPoolSources(matchedEntries.length, rightTotalText));
    drawer.append(leftHead, rightHead);

    for (let idx = 0; idx < leftEntries.length; idx++) {
      const entry = leftEntries[idx];
      const isMatched = idx < matchedEntries.length;

      // Left cell (full build sources, matched hoisted & highlighted, unmatched dimmed below)
      const leftCell = make('div', `mod-split-cell is-left ${isMatched ? 'is-matched-source' : 'is-dimmed-source'}`);
      const leftLine = make('div', `mod-drawer-entry${isMatched ? ' is-matched-source' : ' is-dimmed-source'}`);
      const infoWrap = make('div', 'mod-drawer-main');
      appendEntryMetaTags(infoWrap, entry, t);
      appendEntryLabelWithCopy(infoWrap, entry.label || '', entry.labelEn || '', 'mod-drawer-label');
      if (entry.note) {
        const noteSpan = make('small', 'mod-drawer-note', entry.note);
        if (entry.noteEn) {
          noteSpan.dataset.enOriginal = entry.noteEn;
          noteSpan.dataset.enCopyable = '1';
        }
        infoWrap.append(noteSpan);
      }
      if (entry.onFocus) {
        leftLine.classList.add('is-clickable');
        leftLine.addEventListener('click', ev => {
          if (ev.target.closest('button, a')) return;
          ev.stopPropagation();
          entry.onFocus();
        });
      }
      const leftRight = make('div', 'mod-drawer-right');
      if (entry.value) leftRight.append(make('span', 'mod-drawer-val', entry.value));
      leftLine.append(infoWrap, leftRight);
      leftCell.append(leftLine);

      // Right cell (selected calculator sources only, aligned horizontally with top N left entries)
      const rightCell = make(
        'div',
        `mod-split-cell is-right${isMatched ? ' is-matched-source' : (idx === 0 && !matchedEntries.length ? ' is-empty-hint' : ' is-empty')}`,
      );
      if (isMatched) {
        const rightLine = make('div', 'mod-drawer-entry mod-pool-drawer-entry is-matched-source');
        const rMain = make('div', 'mod-pool-drawer-main');
        if (entry.badge) rMain.append(make('span', 'tooltip-badge', entry.badge));
        const rName = make('span', 'mod-pool-drawer-name', entry.label || '');
        rName.title = entry.label || '';
        if (entry.labelEn && entry.labelEn !== entry.label) rName.dataset.enOriginal = entry.labelEn;
        rMain.append(rName);
        if (entry.onFocus) {
          rightLine.classList.add('is-clickable');
          rightLine.addEventListener('click', ev => {
            if (ev.target.closest('button, a')) return;
            ev.stopPropagation();
            entry.onFocus();
          });
        }
        const rActions = make('div', 'mod-drawer-right mod-pool-drawer-actions');
        if (entry.value) rActions.append(make('span', 'mod-drawer-val', entry.value));
        rActions.append(makeSubLockButton(key, entry._rawSource, overlay, canPlanRow, t, subLockEntries));
        rightLine.append(rMain, rActions);
        rightCell.append(rightLine);
      } else if (idx === 0 && !matchedEntries.length) {
        rightCell.append(make('span', 'mod-split-empty-text', t.splitPoolEmpty));
      }

      drawer.append(leftCell, rightCell);
    }

    return { drawer, subLockEntries };
  }

  function renderSourcesDrawer(curRow, lang, t, overlay, canPlanRow, key) {
    if (overlay) return renderPlanningSplitDrawer(curRow, lang, t, overlay, canPlanRow, key);
    const mask = activeSources;
    const sections = buildSectionsForSide(curRow, 0, lang, t, '', mask);
    const drawer = make('div', 'mod-sources-drawer');
    if (!sections.length) return null;
    const subLockEntries = [];
    for (const sec of sections) {
      const grp = make('div', `mod-drawer-group is-${sec.tone || 'other'}`);
      grp.append(make('div', 'mod-drawer-head', sec.title));
      for (const entry of sec.entries) {
        const line = make('div', 'mod-drawer-entry');
        const infoWrap = make('div', 'mod-drawer-main');
        appendEntryMetaTags(infoWrap, entry, t);
        appendEntryLabelWithCopy(infoWrap, entry.label || '', entry.labelEn || '', 'mod-drawer-label');
        if (entry.note) {
          const noteSpan = make('small', 'mod-drawer-note', entry.note);
          if (entry.noteEn) {
            noteSpan.dataset.enOriginal = entry.noteEn;
            noteSpan.dataset.enCopyable = '1';
          }
          infoWrap.append(noteSpan);
        }
        if (entry.onFocus) {
          line.classList.add('is-clickable');
          line.addEventListener('click', ev => {
            if (ev.target.closest('button, a')) return;
            ev.stopPropagation();
            entry.onFocus();
          });
        }
        const rightWrap = make('div', 'mod-drawer-right');
        if (entry.value) rightWrap.append(make('span', 'mod-drawer-val', entry.value));
        line.append(infoWrap, rightWrap);
        grp.append(line);
      }
      drawer.append(grp);
    }
    return { drawer, subLockEntries };
  }

  function displayValueForRow(filteredRow, t) {
    if (filteredRow.kind === 'mechanic') return t.sourceCount(filteredRow.filteredSourceCount);
    if (filteredRow.kind === 'panel_reference') {
      return formatRowValue(filteredRow, filteredRow.filteredValue, null, null);
    }
    if (filteredRow.filteredSourceCount > 0) {
      return formatRowValue(filteredRow, filteredRow.filteredValue, filteredRow.filteredValueMin, filteredRow.filteredValueMax);
    }
    if (filteredRow.statKey && Number.isFinite(filteredRow.panelRefValue)) {
      return t.panelRef(formatPanelRef(filteredRow.statKey, filteredRow.panelRefValue));
    }
    return '—';
  }

  function syncPlanningRow(metricKey) {
    if (!planningOverlay) return;
    const dom = planningRowDomMap.get(metricKey);
    if (!dom) return;
    const st = planningOverlay.getRowState?.(metricKey);
    if (!st) return;
    if (dom.targetInput && document.activeElement !== dom.targetInput) {
      dom.targetInput.value = Number.isFinite(st.goalTarget) ? st.goalTarget : '';
    }
    if (dom.gainInput && document.activeElement !== dom.gainInput) {
      dom.gainInput.value = Number.isFinite(st.gain) ? st.gain : '';
    }
    if (dom.lockBtn && dom.shackle) {
      dom.lockBtn.disabled = Boolean(st.lockDisabled);
      applyLockVisual(dom.lockBtn, dom.shackle, st.lockedState, st.lockTitle);
    }
    for (const sub of dom.subLockEntries ?? []) sub.syncSub();
  }

  function render(currentBuild, referenceBuild, comparing = false, weaponSet = 1, referenceWeaponSet = 1) {
    lastRenderArgs = { current: currentBuild, reference: referenceBuild, comparing, weaponSet, referenceWeaponSet };
    const makeAddGoalButton = (sample, curRow, refRow, t) => {
      if (!onAddUpgradeGoal || !isPlannerAdditiveRow(sample)) return null;
      const btn = make('button', 'mod-add-goal-btn', t.addGoalBtn);
      btn.type = 'button';
      btn.title = t.addGoalTip;
      btn.addEventListener('click', event => {
        event.stopPropagation();
        onAddUpgradeGoal(sample, {
          curRow,
          refRow,
          comparing: Boolean(lastRenderArgs?.comparing),
          activeSources: { ...activeSources },
        });
      });
      return btn;
    };

    const overlay = !comparing ? planningOverlay : null;
    const effectiveSources = overlay?.sourceMask || activeSources;
    const activeSearch = overlay ? String(overlay.searchQuery || '').trim().toLowerCase() : searchQuery;
    panelEl?.classList.toggle('is-planning-mode', Boolean(overlay));
    syncToggleUI();
    pinnedRefreshers.clear();
    planningRowDomMap.clear();
    const lang = getLang?.() ?? 'tw';
    const t = ui();

    const curLedger = currentBuild?.modifierLedgers?.[weaponSet] ?? currentBuild?.modifierLedger ?? null;
    const refLedger = comparing ? (referenceBuild?.modifierLedgers?.[referenceWeaponSet] ?? referenceBuild?.modifierLedger ?? null) : null;

    if (!curLedger) {
      summaryBar.textContent = '';
      listEl.replaceChildren(make('p', 'modifier-empty', t.loading));
      return;
    }

    const anySourceOn = effectiveSources.equipment || effectiveSources.tree || effectiveSources.jewel;
    if (!anySourceOn) {
      summaryBar.textContent = t.summary(0, 0);
      listEl.replaceChildren(make('p', 'modifier-empty is-warn', t.allOff));
      return;
    }

    const allSourcesOn = Boolean(effectiveSources.equipment && effectiveSources.tree && effectiveSources.jewel);
    const curByKey = new Map();
    for (const r of curLedger.rows ?? []) {
      const f = filterLedgerRow(r, effectiveSources);
      if (shouldIncludeFilteredRow(f, allSourcesOn || Boolean(overlay))) curByKey.set(r.rowKey, f);
    }
    if (overlay?.extraMetrics?.length) {
      for (const m of overlay.extraMetrics) {
        if (!curByKey.has(m.metricKey)) {
          curByKey.set(m.metricKey, {
            rowKey: m.metricKey,
            metricKey: m.metricKey,
            statKey: null,
            category: m.category || 'other',
            priority: 65,
            kind: m.kind || 'numeric',
            operation: m.operation || 'flat',
            unit: m.unit || '',
            scope: m.scope || { locality: 'global', conditional: false },
            aliases: m.aliases || '',
            labelByLang: m.labelByLang || { en: m.metricKey, tw: m.metricKey, cn: m.metricKey },
            filteredSourceCount: 0,
            filteredValue: null,
            filteredValueMin: null,
            filteredValueMax: null,
            filteredGroups: {
              equipment: { count: 0, sources: [] },
              tree: { count: 0, sources: [] },
              jewel: { count: 0, sources: [] },
            },
            hasActiveSources: false,
            panelRefValue: null,
          });
        } else if (m.aliases) {
          curByKey.get(m.metricKey).aliases = m.aliases;
        }
      }
    }

    const refByKey = new Map();
    if (refLedger) {
      for (const r of refLedger.rows ?? []) {
        const f = filterLedgerRow(r, effectiveSources);
        if (shouldIncludeFilteredRow(f, allSourcesOn)) refByKey.set(r.rowKey, f);
      }
    }

    const allKeys = [...new Set([...curByKey.keys(), ...refByKey.keys(), ...(overlay?.poolKeys ?? [])])];
    const categories = curLedger.categories ?? [];
    const catOrder = new Map(categories.map((c, i) => [c.id, i]));
    const pairedRows = allKeys
      .map(key => ({ key, cur: curByKey.get(key) ?? null, ref: refByKey.get(key) ?? null }))
      .filter(({ key, cur, ref }) => (cur || ref) && (matchesQuery(cur || ref, activeSearch) || (overlay?.extraMatchedKeys?.has(key) ?? false)))
      .sort((a, b) => {
        const ra = a.cur || a.ref;
        const rb = b.cur || b.ref;
        return (catOrder.get(ra.category) ?? 99) - (catOrder.get(rb.category) ?? 99)
          || (ra.priority ?? 50) - (rb.priority ?? 50)
          || (ra.labelByLang?.en || ra.rowKey).localeCompare(rb.labelByLang?.en || rb.rowKey);
      });

    const totalSourcesShown = pairedRows.reduce((s, p) => s + (p.cur?.filteredSourceCount ?? 0), 0);
    const curTreeUnavailable = curLedger.context?.treeAvailable === false;
    const refTreeUnavailable = Boolean(comparing && refLedger?.context?.treeAvailable === false);
    const treeMissingWithTreeOn = Boolean(effectiveSources.tree && (curTreeUnavailable || refTreeUnavailable));
    const missingNodeCount = (curTreeUnavailable ? (Number(curLedger.context?.missingTreeNodeCount) || 0) : 0)
      + (refTreeUnavailable ? (Number(refLedger?.context?.missingTreeNodeCount) || 0) : 0);
    const treeNotice = treeMissingWithTreeOn
      ? (missingNodeCount > 0
        ? (comparing ? t.treePartialDeltaPausedNote(missingNodeCount) : t.treePartialNote(missingNodeCount))
        : (comparing ? t.treeDeltaPausedNote : t.treeUnavailableNote))
      : null;
    if (!overlay) {
      summaryBar.textContent = treeNotice
        ? `${t.summary(pairedRows.length, totalSourcesShown)} · ${treeNotice}`
        : t.summary(pairedRows.length, totalSourcesShown);
    }

    if (!pairedRows.length) {
      const onlyTreeSelected = effectiveSources.tree && !effectiveSources.equipment && !effectiveSources.jewel && !activeSearch;
      listEl.replaceChildren(make('p', onlyTreeSelected && treeMissingWithTreeOn ? 'modifier-empty is-warn' : 'modifier-empty', onlyTreeSelected && treeMissingWithTreeOn ? t.treeOnlyUnavailable : t.noMatch));
      overlay?.onRendered?.();
      return;
    }

    // Group by category
    const byCategory = new Map();
    for (const pair of pairedRows) {
      const catId = (pair.cur || pair.ref).category || 'other';
      if (!byCategory.has(catId)) byCategory.set(catId, []);
      byCategory.get(catId).push(pair);
    }

    if (comparing) {
      const table = make('table', 'comparison-stats modifier-compare-table');
      const thead = table.createTHead().insertRow();
      for (const col of [t.colModifier, t.colCurrent, t.colReference, t.colDelta]) {
        const th = make('th', '', col);
        th.scope = 'col';
        thead.append(th);
      }
      for (const cat of categories) {
        const rowsInCat = byCategory.get(cat.id);
        if (!rowsInCat?.length) continue;
        const tbody = table.createTBody();
        const catHead = make('th', 'stat-group-title', pickLang(cat.labels, lang, cat.id));
        catHead.scope = 'rowgroup';
        catHead.colSpan = 4;
        tbody.insertRow().append(catHead);

        for (const { key, cur, ref } of rowsInCat) {
          const sample = cur || ref;
          const tr = tbody.insertRow();
          const nameTh = make('th', 'mod-name-cell');
          nameTh.scope = 'row';
          const wrap = buildNameCell(sample, lang);
          const tagCell = buildTagCell(sample, lang, t);
          if (tagCell.childNodes.length) wrap.prepend(tagCell);
          nameTh.append(wrap);
          const goalBtn = makeAddGoalButton(sample, cur, ref, t);
          if (goalBtn) nameTh.append(goalBtn);
          tr.append(nameTh);

          for (const [sideIdx, sideRow] of [[0, cur], [1, ref]]) {
            const td = tr.insertCell();
            if (!sideRow) {
              td.textContent = '—';
              continue;
            }
            const valText = displayValueForRow(sideRow, t);
            const btn = make('button', 'stat-value', valText);
            btn.type = 'button';
            const pinKey = `mod-row:${sideIdx}:${key}`;
            const details = makeTooltipDetails(sideRow, sideIdx, lang, t, sideIdx === 1 ? refLedger : curLedger);
            describeOnHover(btn, { ...details, pinKey });
            pinnedRefreshers.set(pinKey, () => refreshPinnedTooltip?.(pinKey, details));
            td.append(btn);
          }

          const delta = computeModifierDelta(cur, ref, curLedger, refLedger, effectiveSources);
          const deltaTd = make('td', delta.tone);
          if (delta.text !== '—') {
            const dBtn = make('button', 'stat-value', delta.text);
            dBtn.type = 'button';
            const pinKey = `mod-row:delta:${key}`;
            const dDetails = makeDeltaTooltipDetails(cur, ref, delta.text, lang, t);
            describeOnHover(dBtn, { ...dDetails, pinKey });
            pinnedRefreshers.set(pinKey, () => refreshPinnedTooltip?.(pinKey, dDetails));
            deltaTd.append(dBtn);
          } else {
            deltaTd.textContent = '—';
          }
          tr.append(deltaTd);
        }
      }
      listEl.replaceChildren(table);
      return;
    }

    // Build shared single-character & in-place planning view
    const header = make('div', `mod-table-head mod-grid-row${overlay ? ' is-planning' : ''}`);
    const sheetHead = make('span', 'mod-col-sheet', t.colSheet);
    sheetHead.title = t.colSheetTip;
    if (overlay) {
      header.append(
        make('span', 'mod-col-exp', t.colExpand),
        make('span', 'mod-col-tags', t.colTags),
        make('span', 'mod-col-name', t.colModifier),
        make('span', 'mod-col-cur', t.colCurrent),
        sheetHead,
        make('span', 'mod-col-plan', t.colPlanTarget),
        make('span', 'mod-col-lock', t.colLock),
        make('span', 'mod-col-pool-value', t.colItemTotal),
        make('span', 'mod-col-pool-gain', t.colGain),
      );
    } else {
      header.append(
        make('span', 'mod-col-exp', t.colExpand),
        make('span', 'mod-col-tags', t.colTags),
        make('span', 'mod-col-name', t.colModifier),
        make('span', 'mod-col-cur', t.colCurrent),
        sheetHead,
        make('span', 'mod-col-act', t.colAction),
      );
    }

    const renderRowNode = (key, cur) => {
      const rowState = overlay?.getRowState?.(key) ?? null;
      const canPlan = Boolean(overlay && rowState?.canPlan);
      const isPoolMatched = Boolean(rowState?.isPoolMatched);
      const isPoolChanged = Boolean(rowState?.isPoolChanged);
      const rowEl = make(
        'div',
        `stat-row modifier-row mod-grid-row${overlay ? ' is-planning' : ''}${isPoolMatched ? ' is-matched' : ''}${isPoolChanged ? ' is-changed' : ''}`,
      );
      rowEl.dataset.rowKey = key;

      const wrap = make('div', 'mod-row-entry');
      const sections = buildSectionsForSide(cur, 0, lang, t, '', effectiveSources);
      const hasSources = sections.length > 0;
      const isExpanded = hasSources && expandedRowKeys.has(key);

      const expBtn = make('button', `mod-expand-btn${isExpanded ? ' is-open' : ''}`, hasSources ? (isExpanded ? '−' : '+') : '·');
      expBtn.type = 'button';
      expBtn.disabled = !hasSources;
      expBtn.setAttribute('aria-expanded', String(isExpanded));
      expBtn.title = hasSources ? (isExpanded ? t.collapseTip : t.expandTip) : '';

      const tagCell = buildTagCell(cur, lang, t);
      const nameCell = buildNameCell(cur, lang);
      nameCell.classList.add('mod-col-name');

      const curCell = make('div', 'mod-col-cur');
      if (cur.kind === 'panel_reference') {
        curCell.append(make('span', 'mod-val-muted', '—'));
      } else if (overlay && rowState && Number.isFinite(rowState.baseline) && cur.filteredSourceCount === 0) {
        curCell.append(make('span', 'mod-val-zero', `${rowState.baseline}${cur.unit || ''}`));
      } else {
        const valText = displayValueForRow(cur, t);
        const btn = make('button', 'stat-value', valText);
        btn.type = 'button';
        const pinKey = `mod-row:0:${key}`;
        const details = makeTooltipDetails(cur, 0, lang, t, curLedger);
        describeOnHover(btn, { ...details, pinKey });
        pinnedRefreshers.set(pinKey, () => refreshPinnedTooltip?.(pinKey, details));
        const valStrong = make('strong', '');
        valStrong.append(btn);
        curCell.append(valStrong);
      }

      const sheetCell = make('div', 'mod-col-sheet');
      const sheetValText = cur.kind === 'panel_reference'
        ? displayValueForRow(cur, t)
        : (cur.statKey && Number.isFinite(cur.panelRefValue) ? formatPanelRef(cur.statKey, cur.panelRefValue) : null);
      if (sheetValText) {
        if (cur.kind === 'panel_reference') {
          const sBtn = make('button', 'stat-value mod-sheet-val', sheetValText);
          sBtn.type = 'button';
          const pinKey = `mod-row:0:${key}`;
          const details = makeTooltipDetails(cur, 0, lang, t, curLedger);
          describeOnHover(sBtn, { ...details, pinKey });
          pinnedRefreshers.set(pinKey, () => refreshPinnedTooltip?.(pinKey, details));
          sheetCell.append(sBtn);
        } else {
          const sp = make('span', 'mod-sheet-val', sheetValText);
          sp.title = t.colSheetTip;
          sheetCell.append(sp);
        }
      } else {
        sheetCell.append(make('span', 'mod-sheet-empty', '—'));
      }

      rowEl.append(expBtn, tagCell, nameCell, curCell, sheetCell);

      let drawerEl = null;
      let subLockEntries = [];
      let poolExpBtn = null;
      const mountDrawer = () => {
        drawerEl?.remove();
        const rendered = renderSourcesDrawer(cur, lang, t, overlay, canPlan, key);
        if (!rendered) return;
        drawerEl = rendered.drawer;
        subLockEntries = rendered.subLockEntries;
        wrap.append(drawerEl);
      };

      if (overlay) {
        const planCell = make('div', 'mod-col-plan');
        const targetInp = make('input', 'trade-num-input upg-workspace-input mod-plan-input');
        targetInp.type = 'number';
        targetInp.step = 'any';
        targetInp.disabled = !canPlan;
        targetInp.value = Number.isFinite(rowState?.goalTarget) ? rowState.goalTarget : '';
        targetInp.title = cur.kind === 'range' ? t.rangePlanningTip : '';
        targetInp.setAttribute('aria-label', `${pickLang(cur.labelByLang, lang, key)} ${t.colPlanTarget}`);
        targetInp.addEventListener('input', () => {
          overlay.onTargetInput?.(key, targetInp.value);
          syncPlanningRow(key);
        });
        planCell.append(targetInp);

        const lockCell = make('div', 'mod-col-lock');
        const lockBtn = make('button', 'db-link upg-workspace-guard');
        lockBtn.type = 'button';
        const { icon, shackle } = makeLockIconSvg();
        lockBtn.append(icon);
        lockBtn.disabled = Boolean(rowState?.lockDisabled);
        applyLockVisual(lockBtn, shackle, rowState?.lockedState || 'unlocked', rowState?.lockTitle || '');
        lockBtn.addEventListener('click', ev => {
          ev.stopPropagation();
          overlay.onToggleSummaryLock?.(key);
          syncPlanningRow(key);
        });
        lockCell.append(lockBtn);
        rowEl.append(planCell, lockCell);

        const itemCell = make('div', 'mod-col-pool-value');
        itemCell.title = cur.kind === 'range' ? t.rangePlanningTip : '';
        const poolMatchCount = [
          ...(cur.filteredGroups?.equipment?.sources ?? []),
          ...(cur.filteredGroups?.jewel?.sources ?? []),
        ].filter(src => overlay.isSourceSwappable?.(src)).length;
        if (hasSources) {
          poolExpBtn = make(
            'button',
            `mod-expand-btn mod-pool-expand-btn${isExpanded ? ' is-open' : ''}${poolMatchCount > 0 ? ' has-pool' : ' is-empty-pool'}`,
            isExpanded ? '−' : '+',
          );
          poolExpBtn.type = 'button';
          poolExpBtn.setAttribute('aria-expanded', String(isExpanded));
          poolExpBtn.title = isExpanded ? t.collapseTip : t.expandTip;
          itemCell.append(poolExpBtn);
        }
        const poolValText = Number.isFinite(rowState?.poolValue)
          ? `${signedFmt.format(rowState.poolValue)}${rowState.unit || cur.unit || ''}`
          : '—';
        itemCell.append(make('span', 'mod-pool-val-text', poolValText));
        const gainCell = make('div', 'mod-col-pool-gain');
        const gainInp = make('input', 'trade-num-input upg-workspace-input mod-pool-gain-input');
        gainInp.type = 'number';
        gainInp.step = 'any';
        gainInp.disabled = !canPlan;
        gainInp.value = Number.isFinite(rowState?.gain) ? rowState.gain : '';
        gainInp.title = cur.kind === 'range' ? t.rangePlanningTip : '';
        gainInp.setAttribute('aria-label', `${pickLang(cur.labelByLang, lang, key)} ${t.colGain}`);
        gainInp.addEventListener('input', () => {
          overlay.onGainInput?.(key, gainInp.value);
          syncPlanningRow(key);
        });
        gainCell.append(gainInp);
        rowEl.append(itemCell, gainCell);

        wrap.append(rowEl);
        if (isExpanded) mountDrawer();
        planningRowDomMap.set(key, { targetInput: targetInp, gainInput: gainInp, lockBtn, shackle, subLockEntries });
      } else {
        const actCell = make('div', 'mod-col-act');
        const goalBtn = makeAddGoalButton(cur, cur, null, t);
        if (goalBtn) actCell.append(goalBtn);
        rowEl.append(actCell);
        wrap.append(rowEl);
        if (isExpanded) mountDrawer();
      }

      if (hasSources) {
        const toggleExpand = ev => {
          ev.stopPropagation();
          const nowOpen = !expandedRowKeys.has(key);
          if (nowOpen) expandedRowKeys.add(key);
          else expandedRowKeys.delete(key);
          for (const btn of [expBtn, poolExpBtn].filter(Boolean)) {
            btn.textContent = nowOpen ? '−' : '+';
            btn.classList.toggle('is-open', nowOpen);
            btn.setAttribute('aria-expanded', String(nowOpen));
            btn.title = nowOpen ? t.collapseTip : t.expandTip;
          }
          if (nowOpen) mountDrawer();
          else {
            drawerEl?.remove();
            drawerEl = null;
            subLockEntries = [];
          }
          if (overlay && planningRowDomMap.has(key)) {
            planningRowDomMap.get(key).subLockEntries = subLockEntries;
          }
        };
        expBtn.addEventListener('click', toggleExpand);
        poolExpBtn?.addEventListener('click', toggleExpand);
      }

      return wrap;
    };

    const sections = [header];
    if (overlay && overlay.poolKeys?.length) {
      const pairByKey = new Map(pairedRows.map(p => [p.key, p]));
      const poolRows = overlay.poolKeys.map(k => pairByKey.get(k)).filter(Boolean);
      const poolSet = new Set(overlay.poolKeys);
      if (poolRows.length) {
        const poolSec = make('section', 'stats-section modifier-category is-pool-section');
        poolSec.dataset.category = 'pool_matched';
        poolSec.append(make('h3', '', `${t.poolSectionHeading} (${poolRows.length})`));
        for (const { key, cur } of poolRows) {
          poolSec.append(renderRowNode(key, cur));
        }
        sections.push(poolSec);
      }
      for (const cat of categories) {
        const rowsInCat = (byCategory.get(cat.id) ?? []).filter(p => !poolSet.has(p.key));
        if (!rowsInCat.length) continue;
        const sec = make('section', 'stats-section modifier-category');
        sec.dataset.category = cat.id;
        sec.append(make('h3', '', `${pickLang(cat.labels, lang, cat.id)} (${rowsInCat.length})`));
        for (const { key, cur } of rowsInCat) sec.append(renderRowNode(key, cur));
        sections.push(sec);
      }
      // Also render any synthetic extra category (e.g. from search) if needed
      const renderedCats = new Set(categories.map(c => c.id));
      for (const [catId, rowsInCat] of byCategory.entries()) {
        if (renderedCats.has(catId)) continue;
        const rest = rowsInCat.filter(p => !poolSet.has(p.key));
        if (!rest.length) continue;
        const sec = make('section', 'stats-section modifier-category');
        sec.dataset.category = catId;
        sec.append(make('h3', '', `${catId} (${rest.length})`));
        for (const { key, cur } of rest) sec.append(renderRowNode(key, cur));
        sections.push(sec);
      }
    } else {
      for (const cat of categories) {
        const rowsInCat = byCategory.get(cat.id);
        if (!rowsInCat?.length) continue;
        const sec = make('section', 'stats-section modifier-category');
        sec.dataset.category = cat.id;
        sec.append(make('h3', '', `${pickLang(cat.labels, lang, cat.id)} (${rowsInCat.length})`));
        for (const { key, cur } of rowsInCat) sec.append(renderRowNode(key, cur));
        sections.push(sec);
      }
    }
    listEl.replaceChildren(...sections);
    overlay?.onRendered?.();
  }

  syncToggleUI();
  return {
    render,
    getActiveSources: () => ({ ...activeSources }),
    setPlanningOverlay: overlay => { planningOverlay = overlay || null; },
    syncPlanningRow,
    getListElement: () => listEl,
    rerender: () => {
      if (lastRenderArgs) render(lastRenderArgs.current, lastRenderArgs.reference, lastRenderArgs.comparing, lastRenderArgs.weaponSet, lastRenderArgs.referenceWeaponSet);
    },
  };
}
