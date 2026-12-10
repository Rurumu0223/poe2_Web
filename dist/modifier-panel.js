const numberFmt = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 });
const signedFmt = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2, signDisplay: 'exceptZero' });

const UI_TEXT = {
  tw: {
    allOff: '請選擇至少一種來源（裝備、天賦或珠寶）',
    noMatch: '沒有符合目前篩選條件的詞條。',
    loading: '載入角色配裝後顯示詞條總覽。',
    summary: (rows, sources) => `共 ${rows} 種詞條 · ${sources} 處來源`,
    searchPlaceholder: '篩選詞條（繁中 / 簡中 / English）…',
    colModifier: '詞條',
    colCurrent: '當前',
    colReference: '參照',
    colDelta: '差值',
    sourceCount: n => `${n} 處`,
    panelRef: val => `面板 ${val}`,
    panelRefOnly: '面板參考值',
    localWeapon: '武器局部',
    localArmour: '防具局部',
    conditional: '條件',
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
  },
  cn: {
    allOff: '请选择至少一种来源（装备、天赋或珠宝）',
    noMatch: '没有符合当前筛选条件的词条。',
    loading: '导入角色配装后显示词条总览。',
    summary: (rows, sources) => `共 ${rows} 种词条 · ${sources} 处来源`,
    searchPlaceholder: '筛选词条（简中 / 繁中 / English）…',
    colModifier: '词条',
    colCurrent: '当前',
    colReference: '参照',
    colDelta: '差值',
    sourceCount: n => `${n} 处`,
    panelRef: val => `面板 ${val}`,
    panelRefOnly: '面板参考值',
    localWeapon: '武器局部',
    localArmour: '防具局部',
    conditional: '条件',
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
  },
  en: {
    allOff: 'Select at least one source (Gear, Passives, or Jewels)',
    noMatch: 'No modifiers match the current filter.',
    loading: 'Import a build to inspect aggregated modifiers.',
    summary: (rows, sources) => `${rows} modifiers · ${sources} sources`,
    searchPlaceholder: 'Filter modifiers (EN / 中文)…',
    colModifier: 'Modifier',
    colCurrent: 'Current',
    colReference: 'Reference',
    colDelta: 'Delta',
    sourceCount: n => `${n}`,
    panelRef: val => `Sheet ${val}`,
    panelRefOnly: 'PoB2 Sheet',
    localWeapon: 'Local Weapon',
    localArmour: 'Local Armour',
    conditional: 'Conditional',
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
  },
};

function pickLang(map, lang, fallback = '') {
  if (!map || typeof map !== 'object') return fallback;
  return map[lang] || map.tw || map.cn || map.en || fallback;
}

function roundVal(n) {
  return Number.isFinite(n) ? Number(n.toFixed(4)) : null;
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

export function canCompareCombinedDps(curLedger, refLedger) {
  if (!curLedger || !refLedger) return false;
  const c = curLedger.context ?? {};
  const r = refLedger.context ?? {};
  if (c.coreStatsMatchesWeaponSet === false || r.coreStatsMatchesWeaponSet === false) return false;
  if (c.slotGateRequired || r.slotGateRequired) return false;
  if (!c.mainSkillKey || !r.mainSkillKey || c.mainSkillKey !== r.mainSkillKey) return false;
  return true;
}

export function computeModifierDelta(curRow, refRow, curLedger, refLedger, activeSources = null) {
  if (!curLedger || !refLedger) return { text: '—', tone: 'stat-neutral' };
  const sample = curRow || refRow;
  if (!sample) return { text: '—', tone: 'stat-neutral' };
  if (sample.statKey === 'CombinedDPS' && !canCompareCombinedDps(curLedger, refLedger)) {
    return { text: '—', tone: 'stat-neutral' };
  }
  const treeIncluded = activeSources ? Boolean(activeSources.tree) : true;
  const isGlobalRow = !sample.scope?.locality || sample.scope.locality === 'global';
  if (
    treeIncluded
    && sample.kind !== 'panel_reference'
    && isGlobalRow
    && (curLedger.context?.treeAvailable === false || refLedger.context?.treeAvailable === false)
  ) {
    return { text: '—', tone: 'stat-neutral' };
  }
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
  if (!row) return null;
  if (row.kind === 'panel_reference') {
    return {
      ...row,
      filteredSourceCount: 0,
      filteredValue: row.panelRefValue,
      filteredValueMin: null,
      filteredValueMax: null,
      filteredGroups: {
        equipment: { count: 0, value: null, valueMin: null, valueMax: null, sources: [] },
        tree: { count: 0, value: null, valueMin: null, valueMax: null, sources: [] },
        jewel: { count: 0, value: null, valueMin: null, valueMax: null, sources: [] },
      },
      hasActiveSources: false,
    };
  }

  let count = 0;
  let sum = 0;
  let sumMin = 0;
  let sumMax = 0;
  let hasNumeric = false;
  let hasUnknown = false;
  const multParts = [];
  const filteredGroups = {};

  for (const type of ['equipment', 'tree', 'jewel']) {
    const enabled = Boolean(activeSources?.[type]);
    const g = row.groups?.[type];
    if (!enabled || !g || !g.sources?.length) {
      filteredGroups[type] = { count: 0, value: null, valueMin: null, valueMax: null, hasUnknown: false, sources: [] };
      continue;
    }
    filteredGroups[type] = g;
    count += g.sources.length;
    if (g.hasUnknown) hasUnknown = true;

    if (row.kind === 'range') {
      if (Number.isFinite(g.valueMin) && Number.isFinite(g.valueMax)) {
        sumMin += g.valueMin;
        sumMax += g.valueMax;
        sum += (g.valueMin + g.valueMax) / 2;
        hasNumeric = true;
      }
    } else if (row.kind === 'numeric') {
      if (Number.isFinite(g.value)) {
        sum += g.value;
        hasNumeric = true;
      }
    } else if (row.kind === 'multiplicative') {
      for (const s of g.sources) {
        if (Number.isFinite(s.rawValue)) {
          multParts.push(`${s.rawValue > 0 ? '+' : ''}${numberFmt.format(s.rawValue)}${row.unit || '%'}`);
        }
      }
    }
  }

  return {
    ...row,
    filteredSourceCount: count,
    filteredValue: row.kind === 'multiplicative'
      ? (multParts.length ? multParts.join(' · ') : null)
      : row.kind === 'mechanic'
        ? (count > 0 ? count : null)
        : (hasNumeric ? roundVal(sum) : null),
    filteredValueMin: row.kind === 'range' && hasNumeric ? roundVal(sumMin) : null,
    filteredValueMax: row.kind === 'range' && hasNumeric ? roundVal(sumMax) : null,
    filteredHasUnknown: hasUnknown,
    filteredGroups,
    hasActiveSources: count > 0,
  };
}

export function setupModifierPanel({
  $, make, getLang, describeOnHover, hideTooltip, getPinnedKey, refreshPinnedTooltip,
  clearSourceHighlight, highlightEquipment, focusNode, canFocusNode,
  pickDbUrl, openTradeForItem, openTradeForPassive, getItemById,
  getEquipmentPanel,
}) {
  const activeSources = { equipment: true, tree: true, jewel: true };
  let searchQuery = '';
  let lastRenderArgs = null;
  const pinnedRefreshers = new Map();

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
      const on = Boolean(activeSources[key]);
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
        tags: localTags.slice(0, 2),
        tagKeys: (src.tagKeys ?? []).slice(0, 2),
        basisTag,
        note: [lineText, pobDiffNote].filter(Boolean).join(' · '),
        noteEn: lineEn && lineEn !== lineText ? lineEn : '',
        slotKey: src.slotKey,
        itemId: src.itemId,
        equipmentPanel: getEquipmentPanel?.(isRef),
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
        tags: localTags.slice(0, 2),
        tagKeys: (src.tagKeys ?? []).slice(0, 2),
        basisTag,
        note: [lineText, pobDiffNote].filter(Boolean).join(' · '),
        noteEn: lineEn && lineEn !== lineText ? lineEn : '',
        nodeId: src.nodeId,
        onFocus: src.nodeId != null && canFocusNode?.(src.nodeId, sideIdx)
          ? () => { hideTooltip?.(); focusNode?.(src.nodeId, sideIdx); }
          : null,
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
      nodeId: src.nodeId,
      onFocus: src.nodeId != null && canFocusNode?.(src.nodeId, sideIdx)
        ? () => { hideTooltip?.(); focusNode?.(src.nodeId, sideIdx); }
        : null,
      tradePassive,
      tradeSide: sideName,
      dbUrl: pickDbUrl?.(src.dbUrls),
    };
  }

  function buildSectionsForSide(filteredRow, sideIdx, lang, t, sidePrefix = '') {
    if (!filteredRow) return [];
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
        entries: g.sources.map(src => buildSourceEntryForTooltip(filteredRow, src, sideIdx, lang, t)),
      });
    }

    // PoB2 supplementary tree subtotal (strictly separate, never added to local sum)
    if (activeSources.tree && Array.isArray(filteredRow.pobTreeSubtotal) && filteredRow.pobTreeSubtotal.length) {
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
    const hay = [
      row.labelByLang?.tw,
      row.labelByLang?.cn,
      row.labelByLang?.en,
      row.statKey,
      row.scope?.condition,
    ].filter(Boolean).join(' ').toLowerCase();
    return hay.includes(q);
  }

  function buildNameCell(row, lang, t) {
    const wrap = make('div', 'mod-row-name-wrap');
    const nameText = pickLang(row.labelByLang, lang, row.rowKey);
    const nameSpan = make('span', 'mod-row-name', nameText);
    const enName = row.labelByLang?.en || '';
    if (enName && enName !== nameText) {
      nameSpan.dataset.enOriginal = enName;
      nameSpan.dataset.enCopyable = '1';
    }
    wrap.append(nameSpan);
    const badges = make('span', 'mod-row-badges');
    const localSlotText = row.scope?.slotByLang ? pickLang(row.scope.slotByLang, lang, row.scope.slotKey || '') : '';
    if (row.scope?.locality === 'local_weapon') {
      badges.append(make('span', 'mod-scope-pill is-local', localSlotText ? `${t.localWeapon} · ${localSlotText}` : t.localWeapon));
    } else if (row.scope?.locality === 'local_armour') {
      badges.append(make('span', 'mod-scope-pill is-local', localSlotText ? `${t.localArmour} · ${localSlotText}` : t.localArmour));
    }
    if (row.scope?.conditional) {
      const condPill = make('span', 'mod-scope-pill is-cond', t.conditional);
      if (row.scope.condition) condPill.title = row.scope.condition;
      badges.append(condPill);
    }
    if (row.kind === 'panel_reference') {
      badges.append(make('span', 'mod-scope-pill is-panel', t.panelRefOnly));
    }
    if (badges.childNodes.length) wrap.append(badges);
    return wrap;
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

  function render(currentBuild, referenceBuild, comparing = false, weaponSet = 1, referenceWeaponSet = 1) {
    lastRenderArgs = { current: currentBuild, reference: referenceBuild, comparing, weaponSet, referenceWeaponSet };
    syncToggleUI();
    pinnedRefreshers.clear();
    const lang = getLang?.() ?? 'tw';
    const t = ui();

    const curLedger = currentBuild?.modifierLedgers?.[weaponSet] ?? currentBuild?.modifierLedger ?? null;
    const refLedger = comparing ? (referenceBuild?.modifierLedgers?.[referenceWeaponSet] ?? referenceBuild?.modifierLedger ?? null) : null;

    if (!curLedger) {
      summaryBar.textContent = '';
      listEl.replaceChildren(make('p', 'modifier-empty', t.loading));
      return;
    }

    const anySourceOn = activeSources.equipment || activeSources.tree || activeSources.jewel;
    if (!anySourceOn) {
      summaryBar.textContent = t.summary(0, 0);
      listEl.replaceChildren(make('p', 'modifier-empty is-warn', t.allOff));
      return;
    }

    const allSourcesOn = Boolean(activeSources.equipment && activeSources.tree && activeSources.jewel);
    const curByKey = new Map();
    for (const r of curLedger.rows ?? []) {
      const f = filterLedgerRow(r, activeSources);
      if (shouldIncludeFilteredRow(f, allSourcesOn)) curByKey.set(r.rowKey, f);
    }
    const refByKey = new Map();
    if (refLedger) {
      for (const r of refLedger.rows ?? []) {
        const f = filterLedgerRow(r, activeSources);
        if (shouldIncludeFilteredRow(f, allSourcesOn)) refByKey.set(r.rowKey, f);
      }
    }

    const allKeys = [...new Set([...curByKey.keys(), ...refByKey.keys()])];
    const categories = curLedger.categories ?? [];
    const catOrder = new Map(categories.map((c, i) => [c.id, i]));
    const pairedRows = allKeys
      .map(key => ({ key, cur: curByKey.get(key) ?? null, ref: refByKey.get(key) ?? null }))
      .filter(({ cur, ref }) => matchesQuery(cur || ref, searchQuery))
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
    const treeMissingWithTreeOn = Boolean(activeSources.tree && (curTreeUnavailable || refTreeUnavailable));
    const missingNodeCount = (curTreeUnavailable ? (Number(curLedger.context?.missingTreeNodeCount) || 0) : 0)
      + (refTreeUnavailable ? (Number(refLedger?.context?.missingTreeNodeCount) || 0) : 0);
    const treeNotice = treeMissingWithTreeOn
      ? (missingNodeCount > 0
        ? (comparing ? t.treePartialDeltaPausedNote(missingNodeCount) : t.treePartialNote(missingNodeCount))
        : (comparing ? t.treeDeltaPausedNote : t.treeUnavailableNote))
      : null;
    summaryBar.textContent = treeNotice
      ? `${t.summary(pairedRows.length, totalSourcesShown)} · ${treeNotice}`
      : t.summary(pairedRows.length, totalSourcesShown);

    if (!pairedRows.length) {
      const onlyTreeSelected = activeSources.tree && !activeSources.equipment && !activeSources.jewel && !searchQuery;
      listEl.replaceChildren(make('p', onlyTreeSelected && treeMissingWithTreeOn ? 'modifier-empty is-warn' : 'modifier-empty', onlyTreeSelected && treeMissingWithTreeOn ? t.treeOnlyUnavailable : t.noMatch));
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
          nameTh.append(buildNameCell(sample, lang, t));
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

          const delta = computeModifierDelta(cur, ref, curLedger, refLedger, activeSources);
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

    // Single character view
    const sections = [];
    for (const cat of categories) {
      const rowsInCat = byCategory.get(cat.id);
      if (!rowsInCat?.length) continue;
      const sec = make('section', 'stats-section modifier-category');
      sec.dataset.category = cat.id;
      sec.append(make('h3', '', `${pickLang(cat.labels, lang, cat.id)} (${rowsInCat.length})`));
      for (const { key, cur } of rowsInCat) {
        const rowEl = make('div', 'stat-row modifier-row');
        rowEl.dataset.rowKey = key;
        const left = make('div', 'mod-row-left');
        left.append(buildNameCell(cur, lang, t));

        const right = make('div', 'mod-row-right');
        if (cur.statKey && cur.kind !== 'panel_reference' && cur.filteredSourceCount > 0 && Number.isFinite(cur.panelRefValue)) {
          right.append(make('span', 'mod-panel-ref', t.panelRef(formatPanelRef(cur.statKey, cur.panelRefValue))));
        }
        if (cur.kind !== 'panel_reference' && cur.filteredSourceCount > 0) {
          right.append(make('span', 'mod-src-count', t.sourceCount(cur.filteredSourceCount)));
        }
        const valText = displayValueForRow(cur, t);
        const btn = make('button', 'stat-value', valText);
        btn.type = 'button';
        const pinKey = `mod-row:0:${key}`;
        const details = makeTooltipDetails(cur, 0, lang, t, curLedger);
        describeOnHover(btn, { ...details, pinKey });
        pinnedRefreshers.set(pinKey, () => refreshPinnedTooltip?.(pinKey, details));
        const valStrong = make('strong', '');
        valStrong.append(btn);
        right.append(valStrong);

        rowEl.append(left, right);
        sec.append(rowEl);
      }
      sections.push(sec);
    }
    listEl.replaceChildren(...sections);
  }

  syncToggleUI();
  return {
    render,
    getActiveSources: () => ({ ...activeSources }),
    rerender: () => {
      if (lastRenderArgs) render(lastRenderArgs.current, lastRenderArgs.reference, lastRenderArgs.comparing, lastRenderArgs.weaponSet, lastRenderArgs.referenceWeaponSet);
    },
  };
}
