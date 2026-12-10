const WISHLIST_UI = {
  tw: {
    dockWishlist: '預購清單',
    dockManual: '手動篩選',
    eyebrow: '解耦市集工具 · 支援手動與批量匯入',
    title: '市集預購清單',
    statsLine: (pending, total) => total ? `待購 ${pending} 件 · 共 ${total} 件` : '尚未加入預購目標',
    newManualBtn: '+ 手動新建篩選',
    refreshBtn: '刷新連結',
    copyAllBtn: '複製全部',
    copiedAll: '已複製 ✓',
    clearDoneBtn: '清已購',
    clearAllBtn: '清空',
    emptyTitle: '預購清單還是空的',
    emptyDesc: '點擊上方「+ 手動新建篩選」即可不依賴任何配裝自由構造條件，或在任意裝備/珠寶卡片點擊購物車加入清單。',
    sourceLabels: { manual: '手動', current: '當前', reference: '參照', batch: '批量' },
    openBtn: '去市集 ↗',
    portalBtn: '入口 ↗',
    editBtn: '編輯',
    delTip: '移出清單',
    purchasedTip: '標記為已購買',
    noStats: '僅按類別 / 底材 / 暗金名稱搜尋',
    moreStats: n => `+${n} 條詞條`,
    pricePrefix: '預算 ≤',
    unresolvedWarn: n => `${n} 條待確認`,
    feasWarn: n => `${n} 條提示`,
  },
  cn: {
    dockWishlist: '预购清单',
    dockManual: '手动筛选',
    eyebrow: '解耦市集工具 · 支持手动与批量导入',
    title: '市集预购清单',
    statsLine: (pending, total) => total ? `待购 ${pending} 件 · 共 ${total} 件` : '尚未加入预购目标',
    newManualBtn: '+ 手动新建筛选',
    refreshBtn: '刷新链接',
    copyAllBtn: '复制全部',
    copiedAll: '已复制 ✓',
    clearDoneBtn: '清已购',
    clearAllBtn: '清空',
    emptyTitle: '预购清单还是空的',
    emptyDesc: '点击上方「+ 手动新建筛选」即可不依赖任何配装自由构造条件，或在任意装备/宝珠卡片点击购物车加入清单。',
    sourceLabels: { manual: '手动', current: '当前', reference: '参照', batch: '批量' },
    openBtn: '去市集 ↗',
    portalBtn: '入口 ↗',
    editBtn: '编辑',
    delTip: '移出清单',
    purchasedTip: '标记为已购买',
    noStats: '仅按类别 / 底材 / 暗金名称搜索',
    moreStats: n => `+${n} 条词条`,
    pricePrefix: '预算 ≤',
    unresolvedWarn: n => `${n} 条待确认`,
    feasWarn: n => `${n} 条提示`,
  },
  en: {
    dockWishlist: 'Shopping List',
    dockManual: 'Manual Filter',
    eyebrow: 'Decoupled Trade2 Builder · Manual & Batch Ready',
    title: 'Trade Shopping List',
    statsLine: (pending, total) => total ? `${pending} pending · ${total} total` : 'No saved items yet',
    newManualBtn: '+ Manual Filter',
    refreshBtn: 'Refresh',
    copyAllBtn: 'Copy All',
    copiedAll: 'Copied ✓',
    clearDoneBtn: 'Clear Done',
    clearAllBtn: 'Clear All',
    emptyTitle: 'Shopping list is empty',
    emptyDesc: 'Click "+ Manual Filter" to build Trade2 filters without loading any build, or add items via the cart icon on any gear/jewel.',
    sourceLabels: { manual: 'Manual', current: 'Current', reference: 'Ref', batch: 'Batch' },
    openBtn: 'Trade2 ↗',
    portalBtn: 'Portal ↗',
    editBtn: 'Edit',
    delTip: 'Remove from list',
    purchasedTip: 'Mark as purchased',
    noStats: 'Category / base / unique name only',
    moreStats: n => `+${n} more`,
    pricePrefix: '≤',
    unresolvedWarn: n => `${n} unresolved`,
    feasWarn: n => `${n} hints`,
  },
};

export function setupTradeWishlist({ api, make, getLang, onNotice, onOpenBlank, onEditItem }) {
  const $ = id => document.getElementById(id);
  const drawer = $('trade-wishlist-drawer');
  const backdrop = $('trade-wishlist-backdrop');
  const dock = $('trade-wishlist-dock');

  let state = { count: 0, purchasedCount: 0, items: [] };
  let isOpen = false;

  const ui = () => WISHLIST_UI[getLang?.()] || WISHLIST_UI.cn;
  const lang = () => getLang?.() || 'tw';

  function setOpen(open) {
    isOpen = Boolean(open);
    drawer.hidden = !isOpen;
    backdrop.hidden = !isOpen;
    drawer.classList.toggle('is-open', isOpen);
    $('trade-dock-toggle')?.setAttribute('aria-expanded', String(isOpen));
    dock?.classList.toggle('is-drawer-open', isOpen);
  }

  function renderLabels() {
    const t = ui();
    $('trade-dock-wishlist-label').textContent = t.dockWishlist;
    $('trade-dock-manual-label').textContent = t.dockManual;
    $('trade-wl-eyebrow').textContent = t.eyebrow;
    $('trade-wl-title').textContent = t.title;
    $('trade-wl-new-btn').textContent = t.newManualBtn;
    $('trade-wl-refresh-btn').textContent = t.refreshBtn;
    $('trade-wl-copy-all-btn').textContent = t.copyAllBtn;
    $('trade-wl-clear-done-btn').textContent = t.clearDoneBtn;
    $('trade-wl-clear-all-btn').textContent = t.clearAllBtn;
  }

  function render() {
    renderLabels();
    const t = ui();
    const l = lang();
    const items = state.items ?? [];
    const purchasedCount = items.filter(i => i.purchased).length;
    const pendingCount = items.length - purchasedCount;

    const badge = $('trade-dock-count');
    badge.textContent = String(items.length);
    badge.classList.toggle('has-items', items.length > 0);

    $('trade-wl-sub').textContent = t.statsLine(pendingCount, items.length);
    $('trade-wl-clear-done-btn').disabled = purchasedCount === 0;
    $('trade-wl-clear-all-btn').disabled = items.length === 0;
    $('trade-wl-copy-all-btn').disabled = items.length === 0;
    $('trade-wl-refresh-btn').disabled = items.length === 0;

    const listEl = $('trade-wl-list');
    if (!items.length) {
      const empty = make('div', 'trade-wl-empty');
      empty.append(make('strong', '', t.emptyTitle), make('p', '', t.emptyDesc));
      listEl.replaceChildren(empty);
      return;
    }

    listEl.replaceChildren(...items.map(item => {
      const card = make('article', 'trade-wl-card' + (item.purchased ? ' is-purchased' : ''));
      card.dataset.id = item.id;
      if (item.spec?.isUnique) card.dataset.rarity = 'unique';

      const head = make('div', 'trade-wl-card-head');
      const left = make('div', 'trade-wl-card-title-wrap');

      const check = make('input', 'trade-stat-check');
      check.type = 'checkbox';
      check.checked = Boolean(item.purchased);
      check.title = t.purchasedTip;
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

      const srcTag = make('span', 'trade-wl-source-pill', t.sourceLabels[item.sourceTag] || item.sourceTag || t.sourceLabels.manual);
      srcTag.dataset.source = item.sourceTag || 'manual';

      left.append(check, srcTag, make('strong', 'trade-wl-card-title', item.label || '—'));

      const delBtn = make('button', 'button icon-button trade-del-btn', '×');
      delBtn.type = 'button';
      delBtn.title = t.delTip;
      delBtn.addEventListener('click', async () => {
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
      head.append(left, delBtn);

      const metaRow = make('div', 'trade-wl-meta');
      const comp = item.compiled || {};
      const sum = comp.appliedSummary || {};
      metaRow.append(make('span', 'trade-wl-meta-chip', `${(comp.realm || item.spec?.realm || 'intl').toUpperCase()} · ${comp.league || item.spec?.league || 'Standard'}`));
      if (sum.priceMax != null) {
        metaRow.append(make('span', 'trade-wl-meta-chip is-price', `${t.pricePrefix} ${sum.priceMax} ${sum.currency || ''}`));
      }
      if (comp.unresolvedCount > 0) {
        metaRow.append(make('span', 'trade-wl-meta-chip is-warn', t.unresolvedWarn(comp.unresolvedCount)));
      }
      if (comp.feasibilityCount > 0) {
        metaRow.append(make('span', 'trade-wl-meta-chip is-hint', t.feasWarn(comp.feasibilityCount)));
      }

      const statsEl = make('div', 'trade-wl-stats');
      const appliedStats = sum.stats ?? [];
      if (!appliedStats.length) {
        statsEl.append(make('span', 'trade-wl-stat-empty', t.noStats));
      } else {
        for (const s of appliedStats.slice(0, 3)) {
          const bounds = [];
          if (s.min != null) bounds.push(`≥${s.min}`);
          if (s.max != null) bounds.push(`≤${s.max}`);
          const text = s.texts?.[l] || s.texts?.en || s.id;
          statsEl.append(make('div', 'trade-wl-stat-line', `${text}${bounds.length ? ` (${bounds.join(', ')})` : ''}`));
        }
        if (appliedStats.length > 3) {
          statsEl.append(make('span', 'trade-wl-stat-more', t.moreStats(appliedStats.length - 3)));
        }
      }

      const actions = make('div', 'trade-wl-card-actions');
      const editBtn = make('button', 'button', t.editBtn);
      editBtn.type = 'button';
      editBtn.addEventListener('click', () => {
        onEditItem?.(item);
      });

      const openBtn = make('button', 'button primary', comp.prefillVerified ? t.openBtn : t.portalBtn);
      openBtn.type = 'button';
      openBtn.disabled = !comp.tradeUrl || Boolean(comp.requiresConfirmation);
      openBtn.addEventListener('click', () => {
        if (comp.tradeUrl) window.open(comp.tradeUrl, '_blank', 'noopener,noreferrer');
      });

      actions.append(editBtn, openBtn);
      card.append(head, metaRow, statsEl, actions);
      return card;
    }));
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
  $('trade-dock-toggle').addEventListener('click', () => setOpen(!isOpen));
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
      item.compiled?.copyChecklist || '',
      item.compiled?.tradeUrl ? `链接：${item.compiled.tradeUrl}` : '',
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

  function rerenderLang() {
    render();
  }

  return { load, applyState, setOpen, rerenderLang };
}
