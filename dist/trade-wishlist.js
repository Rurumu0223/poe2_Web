import { groupTradeStats } from './trade-stat-groups.js';
import { canReadListings, searchListings } from './trade-market.js';

const WISHLIST_UI = {
  tw: {
    dockWishlist: '清單',
    dockManual: '手動',
    expandTip: '展開查看預購清單詳情',
    collapseTip: '收起為裝備圖示豎條',
    title: '市集預購清單',
    statsLine: (pending, total) => total ? `待購 ${pending} 件 · 共 ${total} 件` : '尚未加入預購目標',
    newManualBtn: '+ 手動篩選',
    refreshBtn: '刷新連結',
    copyAllBtn: '複製全部',
    copiedAll: '已複製 ✓',
    clearDoneBtn: '清已購',
    clearAllBtn: '清空',
    emptyTitle: '預購清單還是空的',
    emptyDesc: '點擊右上「+ 手動篩選」即可不依賴任何配裝自由構造條件，或在任意裝備/珠寶點擊購物車加入。',
    railEmptyTip: '預購清單為空，點擊手動新建市集篩選',
    sourceLabels: { manual: '手動', current: '當前', reference: '參照', batch: '批量' },
    cartOpenTip: '直接前往官方市集搜尋',
    cartPortalTip: '開啟官方市集入口',
    cartBlockedTip: '尚有待確認詞條，請點擊卡片編輯處理',
    editTip: '點擊直接編輯篩選（關閉自動儲存）',
    delTip: '移出清單',
    purchasedTip: '標記為已購買',
    noStats: '僅按類別 / 底材 / 暗金名稱搜尋',
    weaponFilters: { damage: '平均傷害', dps: '總 DPS', pdps: '物理 DPS', edps: '元素 DPS' },
    hybridGroup: { prefix: '複合前綴', suffix: '複合後綴', other: '複合詞綴' },
    gemSummary: sum => {
      const parts = [];
      if (sum.gemLevelMin != null || sum.gemLevelMax != null) parts.push(`等級 ${sum.gemLevelMin ?? 1}${sum.gemLevelMax != null ? `–${sum.gemLevelMax}` : '+'}`);
      if (sum.gemQualityMin != null || sum.gemQualityMax != null) parts.push(`品質 ${sum.gemQualityMin ?? 0}${sum.gemQualityMax != null ? `–${sum.gemQualityMax}` : '+'}%`);
      if (sum.gemSocketsMin != null) parts.push(`孔數 ≥${sum.gemSocketsMin}`);
      return parts.length ? parts.join(' · ') : '技能寶石搜尋（不限等級與品質）';
    },
    anyCurrencyShort: '不限通貨',
    moreStats: n => `+${n} 條詞條`,
    pricePrefix: '≤',
    unresolvedWarn: n => `${n} 條待確認`,
    feasWarn: n => `${n} 條提示`,
    modeChipWeight: (v2, bounds) => `${v2 ? '加權 V2' : '加權'}${bounds}`,
    modeChipCount: bounds => `計數${bounds}`,
    modeChipNot: '排除模式',
    rolePrefixAnd: '[必選] ',
    rolePrefixNot: '[排除] ',
    footHint: '點擊裝備編輯並自動儲存 · 點右側購物車直達市集',
  },
  cn: {
    dockWishlist: '清单',
    dockManual: '手动',
    expandTip: '展开查看预购清单详情',
    collapseTip: '收起为装备图标竖条',
    title: '市集预购清单',
    statsLine: (pending, total) => total ? `待购 ${pending} 件 · 共 ${total} 件` : '尚未加入预购目标',
    newManualBtn: '+ 手动筛选',
    refreshBtn: '刷新链接',
    copyAllBtn: '复制全部',
    copiedAll: '已复制 ✓',
    clearDoneBtn: '清已购',
    clearAllBtn: '清空',
    emptyTitle: '预购清单还是空的',
    emptyDesc: '点击右上「+ 手动筛选」即可不依赖任何配装自由构造条件，或在任意装备/宝珠点击购物车加入。',
    railEmptyTip: '预购清单为空，点击手动新建市集筛选',
    sourceLabels: { manual: '手动', current: '当前', reference: '参照', batch: '批量' },
    cartOpenTip: '直接前往官方市集搜索',
    cartPortalTip: '打开官方市集入口',
    cartBlockedTip: '尚有待确认词条，请点击卡片编辑处理',
    editTip: '点击直接编辑筛选（关闭自动保存）',
    delTip: '移出清单',
    purchasedTip: '标记为已购买',
    noStats: '仅按类别 / 底材 / 暗金名称搜索',
    weaponFilters: { damage: '平均伤害', dps: '总 DPS', pdps: '物理 DPS', edps: '元素 DPS' },
    hybridGroup: { prefix: '复合前缀', suffix: '复合后缀', other: '复合词缀' },
    gemSummary: sum => {
      const parts = [];
      if (sum.gemLevelMin != null || sum.gemLevelMax != null) parts.push(`等级 ${sum.gemLevelMin ?? 1}${sum.gemLevelMax != null ? `–${sum.gemLevelMax}` : '+'}`);
      if (sum.gemQualityMin != null || sum.gemQualityMax != null) parts.push(`品质 ${sum.gemQualityMin ?? 0}${sum.gemQualityMax != null ? `–${sum.gemQualityMax}` : '+'}%`);
      if (sum.gemSocketsMin != null) parts.push(`孔数 ≥${sum.gemSocketsMin}`);
      return parts.length ? parts.join(' · ') : '技能宝石搜索（不限等级与品质）';
    },
    anyCurrencyShort: '不限通货',
    moreStats: n => `+${n} 条词条`,
    pricePrefix: '≤',
    unresolvedWarn: n => `${n} 条待确认`,
    feasWarn: n => `${n} 条提示`,
    modeChipWeight: (v2, bounds) => `${v2 ? '加权 V2' : '加权'}${bounds}`,
    modeChipCount: bounds => `计数${bounds}`,
    modeChipNot: '排除模式',
    rolePrefixAnd: '[必选] ',
    rolePrefixNot: '[排除] ',
    footHint: '点击装备编辑并自动保存 · 点右侧购物车直达市集',
  },
  en: {
    dockWishlist: 'List',
    dockManual: 'New',
    expandTip: 'Expand shopping list details',
    collapseTip: 'Collapse to gear icon strip',
    title: 'Trade Shopping List',
    statsLine: (pending, total) => total ? `${pending} pending · ${total} total` : 'No saved items yet',
    newManualBtn: '+ Manual',
    refreshBtn: 'Refresh',
    copyAllBtn: 'Copy All',
    copiedAll: 'Copied ✓',
    clearDoneBtn: 'Clear Done',
    clearAllBtn: 'Clear All',
    emptyTitle: 'Shopping list is empty',
    emptyDesc: 'Click "+ Manual" to build Trade2 filters without any build loaded, or add items from any gear/jewel cart icon.',
    railEmptyTip: 'Shopping list is empty — click to create a manual Trade2 filter',
    sourceLabels: { manual: 'Manual', current: 'Current', reference: 'Ref', batch: 'Batch' },
    cartOpenTip: 'Open directly on Official Trade2',
    cartPortalTip: 'Open Official Trade2 portal',
    cartBlockedTip: 'Unresolved stats present — click card to edit',
    editTip: 'Click to edit filter (auto-saves on close)',
    delTip: 'Remove from list',
    purchasedTip: 'Mark as purchased',
    noStats: 'Category / base / unique name only',
    weaponFilters: { damage: 'Average Damage', dps: 'Total DPS', pdps: 'Physical DPS', edps: 'Elemental DPS' },
    hybridGroup: { prefix: 'Hybrid prefix', suffix: 'Hybrid suffix', other: 'Hybrid modifier' },
    gemSummary: sum => {
      const parts = [];
      if (sum.gemLevelMin != null || sum.gemLevelMax != null) parts.push(`Lv ${sum.gemLevelMin ?? 1}${sum.gemLevelMax != null ? `–${sum.gemLevelMax}` : '+'}`);
      if (sum.gemQualityMin != null || sum.gemQualityMax != null) parts.push(`Q ${sum.gemQualityMin ?? 0}${sum.gemQualityMax != null ? `–${sum.gemQualityMax}` : '+'}%`);
      if (sum.gemSocketsMin != null) parts.push(`Sockets ≥${sum.gemSocketsMin}`);
      return parts.length ? parts.join(' · ') : 'Skill Gem search (any level & quality)';
    },
    anyCurrencyShort: 'Any',
    moreStats: n => `+${n} more`,
    pricePrefix: '≤',
    unresolvedWarn: n => `${n} unresolved`,
    feasWarn: n => `${n} hints`,
    modeChipWeight: (v2, bounds) => `${v2 ? 'Weight V2' : 'Weighted'}${bounds}`,
    modeChipCount: bounds => `Count${bounds}`,
    modeChipNot: 'NOT',
    rolePrefixAnd: '[AND] ',
    rolePrefixNot: '[NOT] ',
    footHint: 'Click item to edit (auto-saves) · Click cart to jump to Trade2',
  },
};

const CURRENCY_SHORT = {
  divine: 'D',
  exalted: 'E',
  chaos: 'C',
  alchemy: 'A',
  mirror: 'M',
};

function weaponFilterLines(summary, labels) {
  return Object.entries(labels).flatMap(([key, label]) => {
    const bounds = summary.equipmentFilters?.[key];
    if (!bounds || (bounds.min == null && bounds.max == null)) return [];
    const values = [bounds.min != null ? `≥${bounds.min}` : '', bounds.max != null ? `≤${bounds.max}` : ''].filter(Boolean);
    return [`${label} ${values.join(' ')}`];
  });
}

function createCartSvg(size = 15) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  const c1 = document.createElementNS(ns, 'circle');
  c1.setAttribute('cx', '9');
  c1.setAttribute('cy', '20');
  c1.setAttribute('r', '1.4');
  const c2 = document.createElementNS(ns, 'circle');
  c2.setAttribute('cx', '18');
  c2.setAttribute('cy', '20');
  c2.setAttribute('r', '1.4');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', 'M2.5 3.5h2.7l2.2 10.6a1.8 1.8 0 0 0 1.75 1.4h8.6a1.8 1.8 0 0 0 1.73-1.35L21 7.5H6.2');
  svg.append(c1, c2, path);
  return svg;
}

function buildGearIconImg(item) {
  const img = document.createElement('img');
  img.alt = item.label || '';
  img.loading = 'lazy';
  img.decoding = 'async';
  const primary = item.iconName || item.spec?.uniqueName || item.spec?.baseName || 'Sapphire';
  const fallback = item.fallbackIconName || 'Sapphire';
  img.src = '/api/icon?name=' + encodeURIComponent(primary);
  img.addEventListener('error', () => {
    if (!img.dataset.triedFallback && fallback && fallback !== primary) {
      img.dataset.triedFallback = '1';
      img.src = '/api/icon?name=' + encodeURIComponent(fallback);
      return;
    }
    if (!img.dataset.triedFinal && primary !== 'Sapphire' && fallback !== 'Sapphire') {
      img.dataset.triedFinal = '1';
      img.src = '/api/icon?name=Sapphire';
      return;
    }
    img.hidden = true;
  });
  return img;
}

function formatCompactPrice(priceMax, currency) {
  if (priceMax == null) return '';
  const unit = CURRENCY_SHORT[String(currency || '').toLowerCase()] || '';
  return `${priceMax}${unit}`;
}

function resolveItemRarity(item) {
  if (item.spec?.isGem || item.rarity === 'gem' || String(item.spec?.category || '').startsWith('gem')) return 'gem';
  if (item.spec?.isUnique || item.rarity === 'unique') return 'unique';
  const r = String(item.rarity || item.spec?.source?.rarity || 'rare').toLowerCase();
  if (r === 'magic' || r === 'normal' || r === 'unique' || r === 'gem') return r;
  return 'rare';
}

function createCardCompareSvg(size = 14) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  const r1 = document.createElementNS(ns, 'rect');
  r1.setAttribute('x', '3.5');
  r1.setAttribute('y', '4');
  r1.setAttribute('width', '11');
  r1.setAttribute('height', '15');
  r1.setAttribute('rx', '2');
  const p = document.createElementNS(ns, 'path');
  p.setAttribute('d', 'M8.5 19.5h9a2 2 0 0 0 2-2V7');
  svg.append(r1, p);
  return svg;
}

export function setupTradeWishlist({ api, make, getLang, onNotice, makeInlineCopyButton, onOpenBlank, onEditItem, onOpenWorkbench }) {
  const $ = id => document.getElementById(id);
  const rail = $('trade-wishlist-drawer');
  const collapsedView = $('trade-wl-collapsed');
  const expandedView = $('trade-wl-expanded');
  const backdrop = $('trade-wishlist-backdrop');

  let state = { count: 0, purchasedCount: 0, items: [] };
  let isOpen = false;

  const ui = () => WISHLIST_UI[getLang?.()] || WISHLIST_UI.cn;
  const lang = () => getLang?.() || 'tw';

  function setOpen(open) {
    isOpen = Boolean(open);
    rail.classList.toggle('is-open', isOpen);
    collapsedView.hidden = isOpen;
    expandedView.hidden = !isOpen;
    backdrop.hidden = !isOpen;
    $('trade-dock-toggle')?.setAttribute('aria-expanded', String(isOpen));
  }

  function renderLabels() {
    const t = ui();
    $('trade-dock-wishlist-label').textContent = t.dockWishlist;
    $('trade-dock-manual-label').textContent = t.dockManual;
    $('trade-dock-toggle').title = t.expandTip;
    $('trade-wl-close').title = t.collapseTip;
    $('trade-wl-title').textContent = t.title;
    $('trade-wl-new-btn').textContent = t.newManualBtn;
    $('trade-wl-refresh-btn').textContent = t.refreshBtn;
    $('trade-wl-copy-all-btn').textContent = t.copyAllBtn;
    $('trade-wl-clear-done-btn').textContent = t.clearDoneBtn;
    $('trade-wl-clear-all-btn').textContent = t.clearAllBtn;
    const footEl = $('trade-wl-foot');
    if (footEl) footEl.textContent = t.footHint;
  }

  function renderCollapsedRail(items, t, l) {
    const railIcons = $('trade-wl-rail-icons');
    if (!railIcons) return;
    if (!items.length) {
      const placeholder = make('button', 'trade-rail-empty-slot');
      placeholder.type = 'button';
      placeholder.title = t.railEmptyTip;
      placeholder.append(createCartSvg(16));
      placeholder.addEventListener('click', () => onOpenBlank?.());
      railIcons.replaceChildren(placeholder);
      return;
    }

    railIcons.replaceChildren(...items.map(item => {
      const rarity = resolveItemRarity(item);
      const comp = item.compiled || {};
      const sum = comp.appliedSummary || {};
      const slotBtn = make('button', 'trade-rail-slot' + (item.purchased ? ' is-purchased' : ''));
      slotBtn.type = 'button';
      slotBtn.dataset.id = item.id;
      slotBtn.dataset.rarity = rarity;

      const statPreview = [...weaponFilterLines(sum, t.weaponFilters), ...(sum.stats ?? []).slice(0, 2).map(s => {
        const txt = s.texts?.[l] || s.texts?.en || s.id;
        return s.min != null ? `${txt} ≥${s.min}` : txt;
      })].join(' | ');
      const priceText = sum.priceMax != null ? ` · ${t.pricePrefix}${sum.priceMax} ${sum.currency || ''}` : '';
      slotBtn.title = `${item.label || '—'}${priceText}${statPreview ? `\n${statPreview}` : ''}\n${t.editTip}`;

      slotBtn.append(buildGearIconImg(item));

      if (item.purchased) {
        slotBtn.append(make('span', 'trade-rail-badge is-done', '✓'));
      } else if (sum.priceMax != null) {
        slotBtn.append(make('span', 'trade-rail-badge is-price', formatCompactPrice(sum.priceMax, sum.currency)));
      } else if (comp.unresolvedCount > 0) {
        slotBtn.append(make('span', 'trade-rail-badge is-warn', '!'));
      }

      slotBtn.addEventListener('click', () => onEditItem?.(item));
      return slotBtn;
    }));
  }

  function renderExpandedList(items, t, l) {
    const listEl = $('trade-wl-list');
    if (!items.length) {
      const empty = make('div', 'trade-wl-empty');
      empty.append(make('strong', '', t.emptyTitle), make('p', '', t.emptyDesc));
      listEl.replaceChildren(empty);
      return;
    }

    listEl.replaceChildren(...items.map(item => {
      const rarity = resolveItemRarity(item);
      const comp = item.compiled || {};
      const sum = comp.appliedSummary || {};

      const card = make('article', 'trade-wl-card' + (item.purchased ? ' is-purchased' : ''));
      card.dataset.id = item.id;
      card.dataset.rarity = rarity;
      card.tabIndex = 0;
      card.title = t.editTip;

      card.addEventListener('click', () => onEditItem?.(item));
      card.addEventListener('keydown', event => {
        if (event.target !== card) return;
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onEditItem?.(item);
        }
      });

      // Left: 46x46 Square PoE2 Gear Icon Slot
      const iconSlot = make('div', 'trade-wl-icon-slot');
      iconSlot.dataset.rarity = rarity;
      iconSlot.append(buildGearIconImg(item));

      // Center: Details (title, source, price, stats)
      const body = make('div', 'trade-wl-card-body');
      const titleRow = make('div', 'trade-wl-card-title-wrap');
      const srcTag = make('span', 'trade-wl-source-pill', t.sourceLabels[item.sourceTag] || item.sourceTag || t.sourceLabels.manual);
      srcTag.dataset.source = item.sourceTag || 'manual';
      const titleEl = make('strong', 'trade-wl-card-title', item.label || '—');
      const enName = item.spec?.uniqueName || item.spec?.gemName || item.spec?.baseName || '';
      if (enName && enName !== titleEl.textContent) {
        titleEl.dataset.enOriginal = enName;
      }
      const copyBtn = enName ? makeInlineCopyButton?.(enName) : null;
      titleRow.append(titleEl, ...[copyBtn, srcTag].filter(Boolean));

      const metaRow = make('div', 'trade-wl-meta');
      metaRow.append(make('span', 'trade-wl-meta-chip', `${(comp.realm || item.spec?.realm || 'intl').toUpperCase()} · ${comp.league || item.spec?.league || 'Standard'}`));
      if (sum.priceMax != null) {
        metaRow.append(make('span', 'trade-wl-meta-chip is-price', `${t.pricePrefix} ${sum.priceMax} ${sum.currency || t.anyCurrencyShort}`));
      } else if (sum.currency) {
        metaRow.append(make('span', 'trade-wl-meta-chip is-price', sum.currency));
      }
      const formatBounds = (min, max) => `${min != null ? ` ≥${min}` : ''}${max != null ? ` ≤${max}` : ''}`;
      if (sum.statGroupType === 'weight' || sum.statGroupType === 'weight2') {
        metaRow.append(make('span', 'trade-wl-meta-chip is-mode', t.modeChipWeight(sum.statGroupType === 'weight2', formatBounds(sum.weightMin, sum.weightMax))));
      } else if (sum.statGroupType === 'count') {
        metaRow.append(make('span', 'trade-wl-meta-chip is-mode', t.modeChipCount(formatBounds(sum.countMin, sum.countMax))));
      } else if (sum.statGroupType === 'not') {
        metaRow.append(make('span', 'trade-wl-meta-chip is-mode', t.modeChipNot));
      }
      if (comp.unresolvedCount > 0) {
        metaRow.append(make('span', 'trade-wl-meta-chip is-warn', t.unresolvedWarn(comp.unresolvedCount)));
      }
      if (comp.feasibilityCount > 0) {
        metaRow.append(make('span', 'trade-wl-meta-chip is-hint', t.feasWarn(comp.feasibilityCount)));
      }

      const statsEl = make('div', 'trade-wl-stats');
      const appliedStats = sum.stats ?? [];
      const weaponLines = weaponFilterLines(sum, t.weaponFilters);
      for (const line of weaponLines) statsEl.append(make('span', 'trade-wl-stat-line', line));
      if (sum.isGem) {
        statsEl.append(make('span', 'trade-wl-stat-line', t.gemSummary(sum)));
      } else if (!appliedStats.length) {
        if (!weaponLines.length) statsEl.append(make('span', 'trade-wl-stat-empty', t.noStats));
      } else {
        const groups = groupTradeStats(appliedStats);
        for (const group of groups.slice(0, 3)) {
          const container = make('div', group.hybridGroupId ? 'trade-wl-hybrid' : '');
          if (group.hybridGroupId) {
            const label = t.hybridGroup[group.rows[0].group] || t.hybridGroup.other;
            container.append(make('strong', 'trade-wl-hybrid-title', label));
          }
          for (const s of group.rows) {
            const bounds = [];
            if (s.weight != null) bounds.push(`×${s.weight}`);
            if (s.min != null) bounds.push(`≥${s.min}`);
            if (s.max != null) bounds.push(`≤${s.max}`);
            const text = s.texts?.[l] || s.texts?.en || s.id;
            const prefix = s.effectiveGroup === 'not' ? t.rolePrefixNot : (s.groupRole === 'and' && sum.statGroupType !== 'and' ? t.rolePrefixAnd : '');
            container.append(make('div', 'trade-wl-stat-line', `${prefix}${text}${bounds.length ? ` (${bounds.join(', ')})` : ''}`));
          }
          statsEl.append(container);
        }
        if (groups.length > 3) {
          const hiddenCount = groups.slice(3).reduce((count, group) => count + group.rows.length, 0);
          statsEl.append(make('span', 'trade-wl-stat-more', t.moreStats(hiddenCount)));
        }
      }

      body.append(titleRow, metaRow, statsEl);

      // Right: Direct Official Trade2 Cart Icon Button + Purchased Checkbox + Delete
      const sideActions = make('div', 'trade-wl-side-actions');
      sideActions.addEventListener('click', event => event.stopPropagation());

      const cartBtn = make('button', 'trade-wl-cart-btn');
      cartBtn.type = 'button';
      const blocked = !comp.tradeUrl || Boolean(comp.requiresConfirmation);
      cartBtn.disabled = blocked;
      cartBtn.title = blocked
        ? t.cartBlockedTip
        : (comp.prefillVerified ? t.cartOpenTip : t.cartPortalTip);
      cartBtn.setAttribute('aria-label', cartBtn.title);
      cartBtn.append(createCartSvg(15));
      const prices = make('div', 'trade-market-list trade-live');
      prices.setAttribute('aria-live', 'polite');
      body.append(prices);
      cartBtn.addEventListener('click', event => {
        event.stopPropagation();
        if (!blocked && comp.tradeUrl && !(canReadListings(comp) && searchListings(cartBtn, comp, prices, make, l))) {
          window.open(comp.tradeUrl, '_blank', 'noopener,noreferrer');
        }
      });

      const subBtns = make('div', 'trade-wl-side-sub');
      const check = make('input', 'trade-stat-check');
      check.type = 'checkbox';
      check.checked = Boolean(item.purchased);
      check.title = t.purchasedTip;
      check.setAttribute('aria-label', t.purchasedTip);
      check.addEventListener('click', event => event.stopPropagation());
      check.addEventListener('change', async () => {
        try {
          const res = await api('/api/trade/wishlist/update', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: item.id, purchased: check.checked }),
          });
          if (res?.wishlist) applyState(res.wishlist);
        } catch (err) {
          check.checked = !check.checked;
          onNotice?.(err.message || '更新预购状态失败。');
        }
      });

      const delBtn = make('button', 'trade-wl-del-btn', '×');
      delBtn.type = 'button';
      delBtn.title = t.delTip;
      delBtn.setAttribute('aria-label', t.delTip);
      delBtn.addEventListener('click', async event => {
        event.stopPropagation();
        try {
          const res = await api('/api/trade/wishlist/delete', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: item.id }),
          });
          if (res?.wishlist) applyState(res.wishlist);
        } catch (err) {
          onNotice?.(err.message || '删除条目失败。');
        }
      });

      subBtns.append(check, delBtn);
      if (onOpenWorkbench && !sum.isGem) {
        const cardBtn = make('button', 'trade-wl-card-btn');
        cardBtn.type = 'button';
        cardBtn.title = l === 'en' ? 'Generate editable card & simulate DPS' : l === 'tw' ? '反向生成裝備卡並試穿對比' : '反向生成装备卡并试穿对比';
        cardBtn.setAttribute('aria-label', cardBtn.title);
        cardBtn.append(createCardCompareSvg(14));
        cardBtn.addEventListener('click', event => {
          event.stopPropagation();
          setOpen(false);
          onOpenWorkbench(item);
        });
        sideActions.append(cartBtn, cardBtn, subBtns);
      } else {
        sideActions.append(cartBtn, subBtns);
      }

      card.append(iconSlot, body, sideActions);
      return card;
    }));
  }

  function render() {
    renderLabels();
    const t = ui();
    const l = lang();
    const items = state.items ?? [];
    const purchasedCount = items.filter(i => i.purchased).length;
    const pendingCount = items.length - purchasedCount;

    const badge = $('trade-dock-count');
    badge.textContent = String(pendingCount);
    badge.classList.toggle('has-items', pendingCount > 0);

    $('trade-wl-sub').textContent = t.statsLine(pendingCount, items.length);
    $('trade-wl-clear-done-btn').disabled = purchasedCount === 0;
    $('trade-wl-clear-all-btn').disabled = items.length === 0;
    $('trade-wl-copy-all-btn').disabled = items.length === 0;
    $('trade-wl-refresh-btn').disabled = items.length === 0;

    renderCollapsedRail(items, t, l);
    renderExpandedList(items, t, l);
  }

  function applyState(nextWishlist, { openDrawer = false } = {}) {
    if (!nextWishlist) return;
    state = nextWishlist;
    render();
    if (openDrawer) setOpen(true);
  }

  async function load() {
    try {
      const res = await api('/api/trade/wishlist?lang=' + encodeURIComponent(lang()));
      applyState(res);
    } catch { /* ignore on boot */ }
  }

  // Bindings
  $('trade-dock-toggle').addEventListener('click', () => setOpen(true));
  $('trade-dock-manual').addEventListener('click', () => onOpenBlank?.());
  $('trade-wl-close').addEventListener('click', () => setOpen(false));
  backdrop.addEventListener('click', () => setOpen(false));
  $('trade-wl-new-btn').addEventListener('click', () => onOpenBlank?.());

  $('trade-wl-refresh-btn').addEventListener('click', async () => {
    const btn = $('trade-wl-refresh-btn');
    btn.disabled = true;
    try {
      const res = await api('/api/trade/wishlist/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lang: lang() }),
      });
      if (res?.wishlist) applyState(res.wishlist);
    } catch (err) {
      onNotice?.(err.message || '刷新预购清单链接失败。');
    } finally {
      btn.disabled = (state.items?.length ?? 0) === 0;
    }
  });

  $('trade-wl-copy-all-btn').addEventListener('click', async () => {
    const active = (state.items ?? []).filter(i => !i.purchased);
    const list = active.length ? active : (state.items ?? []);
    if (!list.length) return;
    const text = list.map((item, i) => [
      `[${i + 1}] ${item.label}${item.purchased ? ' (已购)' : ''}`,
      item.compiled?.ready ? item.compiled.copyChecklist : ui().cartBlockedTip,
      item.compiled?.ready && item.compiled.tradeUrl ? `链接：${item.compiled.tradeUrl}` : '',
    ].filter(Boolean).join('\n')).join('\n\n---\n\n');
    try {
      await navigator.clipboard.writeText(text);
      const btn = $('trade-wl-copy-all-btn');
      btn.textContent = ui().copiedAll;
      setTimeout(() => { btn.textContent = ui().copyAllBtn; }, 1400);
    } catch {
      onNotice?.('无法自动复制预购清单。');
    }
  });

  $('trade-wl-clear-done-btn').addEventListener('click', async () => {
    try {
      const res = await api('/api/trade/wishlist/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clearPurchased: true }),
      });
      if (res?.wishlist) applyState(res.wishlist);
    } catch (err) {
      onNotice?.(err.message || '清理已购条目失败。');
    }
  });

  $('trade-wl-clear-all-btn').addEventListener('click', async () => {
    try {
      const res = await api('/api/trade/wishlist/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clearAll: true }),
      });
      if (res?.wishlist) applyState(res.wishlist);
    } catch (err) {
      onNotice?.(err.message || '清空预购清单失败。');
    }
  });

  render();

  return {
    load,
    applyState,
    setOpen,
    rerenderLang: () => render(),
  };
}
