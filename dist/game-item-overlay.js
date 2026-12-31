import { renderGameItemCard } from './game-item-card.js';
import { renderTermHelpContent, TERM_POP_COPY } from './term-popover.js';
import { initTheme } from './theme.js';
import { renderListings } from './trade-market.js';

const LANG_KEY = 'poe2_item_lang';

const OVERLAY_COPY = Object.freeze({
  tw: {
    lookup: '重新查價', market: '開啟市集 ↗',
    live: '即時辨識',
    drag: '按住頂欄拖動',
    blocked: '目前的剪貼簿內容無法安全暫存，已保留原內容。請稍後重試或在遊戲中手動複製裝備。',
    updated: '已更新',
    loading: '正在讀取裝備快照…',
    close: '關閉',
    closeTip: '關閉懸浮卡 (Esc)',
    rawShow: '查看原文',
    rawHide: '收起原文',
    copyRaw: '複製原文',
    openWeb: '前往遊戲裝備',
    openWebTip: '在網頁版「遊戲裝備」中檢視並操作（市集 / 製作）',
    copyEn: '複製',
    copied: '已複製',
    copyFail: '複製失敗',
    enLabel: '英文原文',
    escHint: 'Esc 關閉',
    missingId: '缺少本次裝備紀錄編號，未顯示舊結果。',
    loadFail: '未能讀取本次裝備快照，請重試。',
    langLabels: { tw: '繁', cn: '简', en: 'EN' },
  },
  cn: {
    lookup: '重新查价', market: '打开市集 ↗',
    live: '实时识别',
    drag: '按住顶栏拖动',
    blocked: '当前剪贴板内容无法安全暂存，已保留原内容。请稍后重试或在游戏中手动复制装备。',
    updated: '已更新',
    loading: '正在读取装备快照…',
    close: '关闭',
    closeTip: '关闭悬浮卡 (Esc)',
    rawShow: '查看原文',
    rawHide: '收起原文',
    copyRaw: '复制原文',
    openWeb: '前往游戏装备',
    openWebTip: '在网页版「游戏装备」中查看并操作（市集 / 制作）',
    copyEn: '复制',
    copied: '已复制',
    copyFail: '复制失败',
    enLabel: '英文原文',
    escHint: 'Esc 关闭',
    missingId: '缺少本次装备记录编号，未显示旧结果。',
    loadFail: '未能读取本次装备快照，请重试。',
    langLabels: { tw: '繁', cn: '简', en: 'EN' },
  },
  en: {
    lookup: 'Refresh prices', market: 'Open Trade ↗',
    live: 'Captured',
    drag: 'Drag the title bar to move',
    blocked: 'Cannot safely back up the clipboard. Its contents were preserved. Retry or copy the item manually in game.',
    updated: 'Updated',
    loading: 'Loading item snapshot…',
    close: 'Close',
    closeTip: 'Close overlay (Esc)',
    rawShow: 'Show raw',
    rawHide: 'Hide raw',
    copyRaw: 'Copy raw',
    openWeb: 'Game Items',
    openWebTip: 'Open this item in the web Game Items page (Trade / Craft)',
    copyEn: 'Copy',
    copied: 'Copied',
    copyFail: 'Copy failed',
    enLabel: 'English original',
    escHint: 'Esc to close',
    missingId: 'Missing item record ID. Previous item was cleared.',
    loadFail: 'Could not load this item snapshot. Please try again.',
    langLabels: { tw: '繁', cn: '简', en: 'EN' },
  },
});

function defaultMake(tag, className = '', text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

async function copyTextSafe(text) {
  const value = String(text ?? '');
  if (!value) return false;
  try {
    if (navigator?.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch { /* fall back to textarea */ }
  try {
    if (typeof document !== 'undefined' && typeof document.execCommand === 'function') {
      const ta = document.createElement('textarea');
      ta.value = value;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.append(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return Boolean(ok);
    }
  } catch { /* ignore */ }
  return false;
}

function createInlineCopyBtn(make, text, copyLabel, copiedLabel) {
  const btn = make('button', 'item-overlay-inline-copy', '⧉');
  btn.type = 'button';
  btn.title = `${copyLabel}: ${text}`;
  btn.setAttribute('aria-label', `${copyLabel} ${text}`);
  let timer = null;
  btn.addEventListener('click', async event => {
    event?.stopPropagation?.();
    const ok = await copyTextSafe(text);
    if (!ok) return;
    if (timer) clearTimeout(timer);
    btn.textContent = '✓';
    btn.title = copiedLabel;
    btn.classList?.add('is-copied');
    timer = setTimeout(() => {
      btn.textContent = '⧉';
      btn.title = `${copyLabel}: ${text}`;
      btn.classList?.remove?.('is-copied');
    }, 1100);
    timer.unref?.();
  });
  return btn;
}

function createOverlayDbLink(make, url, label) {
  if (!url) return null;
  const link = make('a', 'db-link item-overlay-db-link', '↗');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.title = label || 'PoE2DB';
  link.setAttribute('aria-label', label || 'PoE2DB');
  return link;
}

export function setupGameItemOverlay({
  root,
  popover = null,
  make = defaultMake,
  api = async (path, options = {}) => {
    const response = await fetch(path, { headers: { Accept: 'application/json' }, ...options });
    if (!response.ok) {
      let message = `HTTP ${response.status}`;
      try {
        const body = await response.json();
        if (body?.error) message = body.error;
      } catch { /* keep HTTP status */ }
      const err = new Error(message);
      err.status = response.status;
      throw err;
    }
    return response.json();
  },
  initialLang = 'tw',
  onOpenInWeb = (_record, url) => {
    try { window.open(url, '_blank', 'noopener,noreferrer'); } catch { /* ignore */ }
  },
  onClose = () => {
    try { window.close(); } catch { /* ignore */ }
  },
  closeDelayMs = 155,
  copyText = copyTextSafe,
} = {}) {
  if (!root) return null;
  let lang = ['tw', 'cn', 'en'].includes(initialLang) ? initialLang : 'tw';
  let side = 'right';
  let currentRecord = null;
  let quote = null;
  let quoteController;
  let errorMessage = '';
  let loading = false;
  let rawExpanded = false;
  let swapCount = 0;
  let loadSeq = 0;
  let closing = false;
  let closeTimer = null;
  let copyTimer = null;
  let popoverHideTimer = null;
  let activeCopyFeedback = '';
  let shellEl = null;

  const ui = () => OVERLAY_COPY[lang] ?? OVERLAY_COPY.tw;

  function setSide(nextSide) {
    side = nextSide === 'left' ? 'left' : 'right';
    if (root.dataset) root.dataset.side = side;
    root.setAttribute?.('data-side', side);
  }

  function hidePopover(immediate = false) {
    if (!popover) return;
    if (popoverHideTimer) {
      clearTimeout(popoverHideTimer);
      popoverHideTimer = null;
    }
    if (immediate) {
      popover.classList?.remove?.('is-visible');
      popover.hidden = true;
      return;
    }
    popoverHideTimer = setTimeout(() => {
      popover.classList?.remove?.('is-visible');
      popoverHideTimer = setTimeout(() => {
        if (!popover.classList?.contains?.('is-visible')) popover.hidden = true;
      }, 150);
      popoverHideTimer.unref?.();
    }, 180);
    popoverHideTimer.unref?.();
  }

  function showPopoverFor(target) {
    if (!popover || typeof target?.getBoundingClientRect !== 'function') return;
    const termHelp = target?._termHelp || null;
    const text = target?.dataset?.enOriginal || '';
    const dbUrl = target?.dataset?.dbUrl || '';
    if (!termHelp && !text) return;
    if (popoverHideTimer) {
      clearTimeout(popoverHideTimer);
      popoverHideTimer = null;
    }
    const t = ui();
    const termUi = TERM_POP_COPY[lang] ?? TERM_POP_COPY.tw;
    popover.classList?.toggle?.('is-rich', Boolean(termHelp));

    const parts = [];
    if (termHelp) {
      const richBody = renderTermHelpContent(termHelp, { make, lang });
      if (richBody) parts.push(richBody);
    }

    if (text) {
      const head = make('div', termHelp ? 'item-overlay-en-head is-footer' : 'item-overlay-en-head');
      head.append(make('span', 'item-overlay-en-label', termHelp ? termUi.en : t.enLabel));
      const actions = make('div', 'item-overlay-en-actions');
      if (!termHelp && dbUrl) {
        const dbLink = make('a', 'term-pop-db-link', `${termUi.db} ↗`);
        dbLink.href = dbUrl;
        dbLink.target = '_blank';
        dbLink.rel = 'noopener noreferrer';
        dbLink.title = termUi.dbTip;
        actions.append(dbLink);
      }
      const btn = make('button', 'item-overlay-en-copy', t.copyEn);
      btn.type = 'button';
      btn.addEventListener('click', async event => {
        event?.stopPropagation?.();
        const ok = await copyText(text);
        btn.textContent = ok ? `✓ ${t.copied}` : t.copyFail;
        if (ok) btn.classList?.add('is-copied');
      });
      actions.append(btn);
      head.append(actions);
      parts.push(head, make('div', 'item-overlay-en-text', text));
    }

    popover.replaceChildren(...parts);
    popover.hidden = false;

    const rect = target.getBoundingClientRect();
    const vw = typeof window !== 'undefined' ? window.innerWidth : 416;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 560;
    const popWidth = Math.min(termHelp ? 380 : 340, vw - 24);
    const left = Math.max(12, Math.min(vw - popWidth - 12, rect.left));
    if (popover.style) {
      popover.style.left = `${Math.round(left)}px`;
      popover.style.maxWidth = `${Math.round(popWidth)}px`;
      popover.style.maxHeight = `${Math.round(Math.max(140, vh - 24))}px`;
    }
    const measuredH = Math.ceil(popover.getBoundingClientRect?.().height || (termHelp ? 220 : 72));
    const placeAbove = rect.bottom + measuredH + 10 > vh - 12 && rect.top > measuredH + 12;
    const top = placeAbove
      ? Math.max(12, rect.top - measuredH - 6)
      : Math.max(12, Math.min(vh - measuredH - 12, rect.bottom + 6));
    if (popover.style) {
      popover.style.top = `${Math.round(top)}px`;
    }
    popover.classList?.add('is-visible');
  }

  function wirePopoverHandlers() {
    if (!popover) return;
    const selector = '[data-en-copyable], [data-has-term-help="1"]';
    root.addEventListener('pointerover', event => {
      const target = event?.target?.closest?.(selector);
      if (target) showPopoverFor(target);
    });
    root.addEventListener('pointerout', event => {
      const from = event?.target?.closest?.(selector);
      if (!from) return;
      const to = event?.relatedTarget;
      if (to && (from.contains?.(to) || popover.contains?.(to))) return;
      hidePopover(false);
    });
    popover.addEventListener('pointerenter', () => {
      if (popoverHideTimer) {
        clearTimeout(popoverHideTimer);
        popoverHideTimer = null;
      }
    });
    popover.addEventListener('pointerleave', event => {
      const to = event?.relatedTarget;
      if (to && to.closest?.(selector)) return;
      hidePopover(false);
    });
  }

  function requestClose() {
    if (closing) return;
    ++loadSeq;
    quoteController?.abort();
    closing = true;
    hidePopover(true);
    if (closeDelayMs === 0) {
      onClose?.();
      return;
    }
    shellEl?.classList?.add('is-closing');
    if (closeTimer) clearTimeout(closeTimer);
    closeTimer = setTimeout(() => {
      closing = false;
      onClose?.();
    }, closeDelayMs);
    closeTimer.unref?.();
  }

  function setLang(next) {
    if (!['tw', 'cn', 'en'].includes(next) || next === lang) return;
    lang = next;
    try { localStorage?.setItem?.(LANG_KEY, lang); } catch { /* ignore */ }
    hidePopover(true);
    render({ animate: false });
  }

  let prices;
  const tradeable = () => currentRecord?.item?.baseName && currentRecord.item.tradeable !== false;
  function updatePrices() {
    if (!prices) return;
    prices.replaceChildren();
    prices.hidden = !currentRecord?.item?.baseName;
    if (prices.hidden) return;
    const t = ui();
    const market = make('button', 'item-overlay-btn item-overlay-market', t.market);
    market.type = 'button';
    market.addEventListener('click', () => {
      if (!tradeable()) return;
      const origin = typeof location !== 'undefined' ? location.origin : '';
      onOpenInWeb?.(currentRecord, origin + '/?page=game-items&action=trade&recordId=' + encodeURIComponent(currentRecord.id));
      requestClose();
    });
    if (tradeable()) prices.append(market);
    const compare = make('button', 'item-overlay-btn item-overlay-compare',
      { tw: '對比與試穿 ↗', cn: '对比与试穿 ↗', en: 'Compare ↗' }[lang] ?? '對比與試穿 ↗');
    compare.type = 'button';
    compare.addEventListener('click', () => {
      if (!currentRecord?.id) return;
      const origin = typeof location !== 'undefined' ? location.origin : '';
      onOpenInWeb?.(currentRecord, origin + '/?page=game-items&action=compare&recordId=' + encodeURIComponent(currentRecord.id));
      requestClose();
    });
    prices.append(compare);
    if (!tradeable()) return;
    if (!currentRecord.overlayListings || !quote) return;
    if (quote.status !== 'pending') {
      const lookup = make('button', 'item-overlay-btn', t.lookup);
      lookup.type = 'button';
      lookup.addEventListener('click', requestPrices);
      prices.append(lookup);
    }
    const list = make('div', 'trade-market-list trade-live');
    renderListings(list, quote, make, lang);
    prices.append(list);
  }

  async function requestPrices() {
    if (!tradeable() || !currentRecord.overlayListings || quote?.status === 'pending' || closing) return;
    const seq = loadSeq;
    const recordId = currentRecord.id;
    quoteController = new AbortController();
    quote = { status: 'pending' };
    updatePrices();
    let result;
    try {
      result = await api('/api/trade/overlay-quote', { method: 'POST', signal: quoteController.signal,
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ recordId }) });
    } catch { result = { status: 'failed' }; }
    if (seq !== loadSeq || closing) return;
    quote = result?.status === 'offline' ? null : result;
    updatePrices();
  }

  function render({ animate = true, isSwap = false } = {}) {
    const t = ui();
    const rarity = currentRecord?.item?.rarity?.toLowerCase() || '';
    const shell = make('section', 'item-overlay-shell');
    shell.dataset.side = side;
    if (rarity) shell.dataset.rarity = rarity;
    if (animate) shell.classList.add(isSwap ? 'is-swapping' : 'is-entering');
    shellEl = shell;

    // Top bar
    const bar = make('header', 'item-overlay-bar');
    bar.setAttribute('data-tauri-drag-region', 'deep');
    bar.title = t.drag;
    const badge = make('span', `item-overlay-badge${errorMessage ? ' is-error' : ''}${isSwap ? ' is-pulse' : ''}`);
    const dot = make('span', 'item-overlay-dot');
    badge.append(dot, make('span', '', errorMessage ? t.close : (isSwap ? t.updated : t.live)));

    const barRight = make('div', 'item-overlay-bar-right');
    barRight.setAttribute('data-tauri-drag-region', 'false');
    barRight.title = '';
    const langGroup = make('div', 'item-overlay-lang');
    for (const code of ['tw', 'cn', 'en']) {
      const btn = make('button', `item-overlay-lang-btn${lang === code ? ' is-active' : ''}`, t.langLabels[code]);
      btn.type = 'button';
      btn.setAttribute('aria-pressed', String(lang === code));
      btn.addEventListener('click', () => setLang(code));
      langGroup.append(btn);
    }
    const closeBtn = make('button', 'item-overlay-close', '×');
    closeBtn.type = 'button';
    closeBtn.title = t.closeTip;
    closeBtn.setAttribute('aria-label', t.close);
    closeBtn.addEventListener('click', requestClose);
    barRight.append(langGroup, closeBtn);
    bar.append(badge, barRight);

    // Body
    const body = make('div', 'item-overlay-body');
    if (loading && !currentRecord) {
      const state = make('div', 'item-overlay-state is-loading');
      state.append(make('span', 'item-overlay-spinner'), make('p', '', t.loading));
      body.append(state);
    } else if (errorMessage) {
      const state = make('div', 'item-overlay-state is-error');
      state.append(make('p', '', errorMessage));
      body.append(state);
    } else if (currentRecord) {
      const card = renderGameItemCard(currentRecord, {
        make,
        lang,
        makeInlineCopyButton: text => createInlineCopyBtn(make, text, t.copyEn, t.copied),
        makeDbLink: (url, label) => createOverlayDbLink(make, url, label),
        showRaw: false,
        staggerMods: animate,
      });
      body.append(card);

      if (rawExpanded) {
        const rawWrap = make('div', 'item-overlay-raw-drawer');
        rawWrap.append(make('pre', '', currentRecord.rawText || currentRecord.item?.raw || ''));
        body.append(rawWrap);
      }
    }

    // Footer
    const foot = make('footer', 'item-overlay-foot');
    const footLeft = make('div', 'item-overlay-foot-actions');
    if (currentRecord) {
      const rawBtn = make('button', `item-overlay-btn${rawExpanded ? ' is-active' : ''}`, rawExpanded ? t.rawHide : t.rawShow);
      rawBtn.type = 'button';
      rawBtn.addEventListener('click', () => {
        rawExpanded = !rawExpanded;
        render({ animate: false });
      });

      const copyRawLabel = activeCopyFeedback === 'ok'
        ? `✓ ${t.copied}`
        : activeCopyFeedback === 'fail'
          ? t.copyFail
          : t.copyRaw;
      const copyBtn = make('button', `item-overlay-btn${activeCopyFeedback === 'ok' ? ' is-copied' : ''}`, copyRawLabel);
      copyBtn.type = 'button';
      copyBtn.addEventListener('click', async () => {
        const seq = loadSeq;
        const ok = await copyText(currentRecord?.rawText || currentRecord?.item?.raw || '');
        if (seq !== loadSeq) return;
        if (copyTimer) clearTimeout(copyTimer);
        activeCopyFeedback = ok ? 'ok' : 'fail';
        render({ animate: false });
        copyTimer = setTimeout(() => {
          if (seq !== loadSeq) return;
          activeCopyFeedback = '';
          render({ animate: false });
        }, 1400);
        copyTimer.unref?.();
      });
      footLeft.append(rawBtn, copyBtn);
    }

    const footRight = make('div', 'item-overlay-foot-right');
    if (currentRecord?.id) {
      const openBtn = make('button', 'item-overlay-btn is-primary item-overlay-open-web');
      openBtn.type = 'button';
      openBtn.title = t.openWebTip;
      openBtn.append(
        make('span', '', t.openWeb),
        make('span', 'item-overlay-arrow', '↗'),
      );
      openBtn.addEventListener('click', () => {
        const origin = typeof location !== 'undefined' ? location.origin : '';
        const targetUrl = `${origin}/?page=game-items&recordId=${encodeURIComponent(currentRecord.id)}`;
        onOpenInWeb?.(currentRecord, targetUrl);
        requestClose();
      });
      footRight.append(openBtn);
    } else {
      footRight.append(make('span', 'item-overlay-hint', t.escHint));
    }
    const dismissBtn = make('button', 'item-overlay-btn', t.close);
    dismissBtn.type = 'button';
    dismissBtn.title = t.closeTip;
    dismissBtn.addEventListener('click', requestClose);
    footRight.append(dismissBtn);
    foot.append(footLeft, footRight);

    prices = make('section', 'item-overlay-quote');
    updatePrices();
    shell.append(bar, body, prices, foot);
    if (animate && !isSwap && currentRecord) {
      shell.append(make('span', 'item-overlay-sheen'));
    }
    root.replaceChildren(shell);
  }

  function clear() {
    ++loadSeq;
    quoteController?.abort();
    quote = null;
    closing = false;
    if (closeTimer) {
      clearTimeout(closeTimer);
      closeTimer = null;
    }
    currentRecord = null;
    errorMessage = '';
    loading = false;
    rawExpanded = false;
    hidePopover(true);
    root.replaceChildren();
  }

  async function loadRecord(recordId, { side: nextSide = side } = {}) {
    const seq = ++loadSeq;
    quoteController?.abort();
    quote = null;
    closing = false;
    if (closeTimer) {
      clearTimeout(closeTimer);
      closeTimer = null;
    }
    hidePopover(true);
    setSide(nextSide);
    const id = String(recordId ?? '').trim();
    if (!id) {
      currentRecord = null;
      loading = false;
      errorMessage = recordId === null ? ui().blocked : ui().missingId;
      rawExpanded = false;
      render({ animate: true });
      return null;
    }
    const hadRecord = Boolean(currentRecord);
    currentRecord = null;
    rawExpanded = false;
    loading = true;
    errorMessage = '';
    render({ animate: !hadRecord });
    try {
      const record = await api('/api/game-items/history/' + encodeURIComponent(id), { headers: { 'X-Item-Overlay': '1' } });
      if (seq !== loadSeq) return null;
      if (record?.id !== id) {
        throw new Error(ui().loadFail);
      }
      currentRecord = record;
      loading = false;
      errorMessage = '';
      rawExpanded = false;
      activeCopyFeedback = '';
      const isSwap = swapCount > 0 && hadRecord;
      swapCount += 1;
      render({ animate: true, isSwap });
      void requestPrices();
      return record;
    } catch (error) {
      if (seq !== loadSeq) return null;
      currentRecord = null;
      loading = false;
      rawExpanded = false;
      errorMessage = error?.message || ui().loadFail;
      render({ animate: true });
      return null;
    }
  }

  root.addEventListener('click', event => {
    if (event?.target === root) requestClose();
  });
  wirePopoverHandlers();
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('keydown', event => {
      if (event?.key === 'Escape') {
        event.preventDefault?.();
        requestClose();
      }
    });
  }

  return {
    loadRecord,
    clear,
    setLang,
    requestClose,
    getState: () => ({ lang, side, loading, errorMessage, recordId: currentRecord?.id ?? null }),
  };
}

export function bindOverlayHost(host, controller) {
  let lastSequence = -1;
  let active = false;
  const signal = async (seq, visible) => {
    try {
      if (!host.__TAURI_INTERNALS__?.invoke) throw new Error('No desktop host');
      await host.__TAURI_INTERNALS__.invoke('overlay_visibility', { seq, visible });
    } catch {
      // Older hosts show their window directly and only support window.close().
      if (!visible && seq === lastSequence) host.close?.();
    }
  };
  host.__poe2OverlayLoad = async (recordId, side, seq) => {
    if (!Number.isSafeInteger(seq) || seq <= lastSequence) return;
    lastSequence = seq;
    active = true;
    try {
      await controller.loadRecord(recordId, { side });
    } catch {
      if (seq === lastSequence) return close();
      return;
    }
    if (active && seq === lastSequence) await signal(seq, true);
  };
  host.__poe2OverlayClear = () => {
    active = false;
    controller.clear();
  };
  function close() {
    active = false;
    return signal(lastSequence, false);
  }
  return close;
}

if (typeof document !== 'undefined') {
  initTheme();
  const root = document.getElementById('overlay-root');
  if (root) {
    const popover = document.getElementById('overlay-en-popover');
    let savedLang = 'tw';
    try {
      const stored = localStorage.getItem(LANG_KEY);
      if (['tw', 'cn', 'en'].includes(stored)) savedLang = stored;
    } catch { /* ignore */ }
    const params = new URLSearchParams(location.search);
    const controller = setupGameItemOverlay({
      root,
      popover,
      initialLang: params.get('lang') || savedLang,
      closeDelayMs: 0,
      onClose: () => closeOverlay(),
    });
    const closeOverlay = bindOverlayHost(window, controller);
    const initial = [params.has('clipboardBlocked') ? null : params.get('recordId') || '', params.get('side') || 'right', Number(params.get('seq')) || 0];
    const pending = window.__poe2PendingOverlay;
    delete window.__poe2PendingOverlay;
    window.__poe2OverlayLoad(...(pending?.[2] > initial[2] ? pending : initial));
  }
}
