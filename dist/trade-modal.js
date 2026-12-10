const TRADE_UI = {
  tw: {
    eyebrow: '官方正規市集快速篩選（不經第三方代查）',
    title: '構造市集篩選條件',
    sourceCurrent: '當前配裝',
    sourceReference: '參照配裝',
    realm: '目標服務區',
    league: '賽季',
    verifiedBadge: '已核驗預填',
    unverifiedBadge: '預留 · 入口+清單',
    category: '裝備類別',
    limitBase: '限定此底材',
    uniqueLocked: '傳奇暗金',
    ilvlMin: '物品等級 ≥',
    corrupted: '腐化狀態',
    corrAny: '不限',
    corrFalse: '未腐化',
    corrTrue: '已腐化',
    priceMax: '價格上限',
    currency: '通貨',
    matchMode: '詞條匹配方式',
    modeAnd: '全部滿足 (AND)',
    modeCount: '至少滿足 N 條 (COUNT)',
    statusMode: '掛單類型',
    statusSecurable: '一口價 (Securable)',
    statusAvailable: '全部可交易',
    affixHeading: '篩選詞條與數值範圍',
    relax100: '按原值 100%',
    relax90: '放寬 90%',
    relax80: '放寬 80%',
    clearAll: '清空詞條',
    searchPlaceholder: '搜尋並新增詞條（支援繁中 / 簡中 / English / 別名如 跑速、電抗、護盾、Movement Speed）…',
    actualValue: '裝備實測值',
    noActualValue: '無單一實測值（手動填寫）',
    minPlaceholder: '最小',
    maxPlaceholder: '最大',
    previewHeading: '即將送出的篩選預覽',
    unresolvedTitle: '以下已勾選詞條暫無法直接帶入官方市集，請先處理或確認移除：',
    removeUnresolved: '移除以上無法帶入詞條',
    copyBtn: '複製篩選清單',
    copied: '已複製篩選清單',
    openOfficial: '在官方市集搜尋 ↗',
    openPortal: '開啟官方市集入口 ↗',
    emptyStatsHint: '目前未勾選任何詞條，將僅按底材 / 類別 / 暗金名稱搜尋。',
    mappingMeta: (v, p, n) => `映射版本 v${v} · 遊戲資料 ${p} · 收錄 ${n} 條官方詞條`,
    noResults: '找不到符合的官方詞條，可嘗試改用英文或縮短關鍵字。',
    ambiguousPick: '請選擇確切官方詞條：',
  },
  cn: {
    eyebrow: '官方正规市集快速筛选（不经第三方代查）',
    title: '构造市集筛选条件',
    sourceCurrent: '当前配装',
    sourceReference: '参照配装',
    realm: '目标服务区',
    league: '赛季',
    verifiedBadge: '已核验预填',
    unverifiedBadge: '预留 · 入口+清单',
    category: '装备类别',
    limitBase: '限定此底材',
    uniqueLocked: '传奇暗金',
    ilvlMin: '物品等级 ≥',
    corrupted: '腐化状态',
    corrAny: '不限',
    corrFalse: '未腐化',
    corrTrue: '已腐化',
    priceMax: '价格上限',
    currency: '通货',
    matchMode: '词条匹配方式',
    modeAnd: '全部满足 (AND)',
    modeCount: '至少满足 N 条 (COUNT)',
    statusMode: '挂单类型',
    statusSecurable: '一口价 (Securable)',
    statusAvailable: '全部可交易',
    affixHeading: '筛选词条与数值范围',
    relax100: '按原值 100%',
    relax90: '放宽 90%',
    relax80: '放宽 80%',
    clearAll: '清空词条',
    searchPlaceholder: '搜索并添加词条（支持简中 / 繁中 / English / 别名如 跑速、电抗、护盾、Movement Speed）…',
    actualValue: '装备实测值',
    noActualValue: '无单一实测值（手动填写）',
    minPlaceholder: '最小',
    maxPlaceholder: '最大',
    previewHeading: '即将送出的筛选预览',
    unresolvedTitle: '以下已勾选词条暂无法直接带入官方市集，请先处理或确认移除：',
    removeUnresolved: '移除以上无法带入词条',
    copyBtn: '复制筛选清单',
    copied: '已复制筛选清单',
    openOfficial: '在官方市集搜索 ↗',
    openPortal: '打开官方市集入口 ↗',
    emptyStatsHint: '当前未勾选任何词条，将仅按底材 / 类别 / 暗金名称搜索。',
    mappingMeta: (v, p, n) => `映射版本 v${v} · 游戏数据 ${p} · 收录 ${n} 条官方词条`,
    noResults: '找不到匹配的官方词条，可尝试输入英文或缩短关键词。',
    ambiguousPick: '请选择确切官方词条：',
  },
  en: {
    eyebrow: 'Official Trade2 Filter Builder (Direct Official Link)',
    title: 'Trade2 Filter Builder',
    sourceCurrent: 'Current Build',
    sourceReference: 'Reference Build',
    realm: 'Target Realm',
    league: 'League',
    verifiedBadge: 'Prefill Verified',
    unverifiedBadge: 'Portal + Checklist',
    category: 'Category',
    limitBase: 'Restrict to this Base Type',
    uniqueLocked: 'Unique Item',
    ilvlMin: 'Item Level ≥',
    corrupted: 'Corrupted',
    corrAny: 'Any',
    corrFalse: 'No',
    corrTrue: 'Yes',
    priceMax: 'Max Price',
    currency: 'Currency',
    matchMode: 'Stat Group',
    modeAnd: 'Match All (AND)',
    modeCount: 'Count Min N (COUNT)',
    statusMode: 'Listing Type',
    statusSecurable: 'Instant Buyout (Securable)',
    statusAvailable: 'All Available',
    affixHeading: 'Affix Filters & Value Bounds',
    relax100: 'Actual 100%',
    relax90: 'Relax 90%',
    relax80: 'Relax 80%',
    clearAll: 'Clear All',
    searchPlaceholder: 'Search & add stat (supports EN / 简中 / 繁中 / aliases like Movement Speed, 跑速, ES)…',
    actualValue: 'Item actual',
    noActualValue: 'No single numeric value',
    minPlaceholder: 'Min',
    maxPlaceholder: 'Max',
    previewHeading: 'Effective Query Preview',
    unresolvedTitle: 'These checked mods cannot be mapped directly — fix or remove before searching:',
    removeUnresolved: 'Remove unresolved mods',
    copyBtn: 'Copy Checklist',
    copied: 'Checklist Copied',
    openOfficial: 'Search on Official Trade2 ↗',
    openPortal: 'Open Official Trade2 ↗',
    emptyStatsHint: 'No affix filters selected; searching by base type / category / unique name only.',
    mappingMeta: (v, p, n) => `Mapping v${v} · Patch ${p} · ${n} official stats`,
    noResults: 'No matching official stats found.',
    ambiguousPick: 'Select exact official stat:',
  },
};

export function setupTradeModal({ api, make, getLang, onNotice }) {
  const dialog = document.getElementById('trade-dialog');
  const $ = id => document.getElementById(id);

  let meta = null;
  let draft = null;
  let compiled = null;
  let compileTimer = null;
  let searchTimer = null;
  let customRowCounter = 1;

  const ui = () => TRADE_UI[getLang?.()] || TRADE_UI.cn;
  const lang = () => getLang?.() || 'tw';

  function loadSavedRealm() {
    try {
      const r = localStorage.getItem('poe2_trade_realm');
      if (r === 'intl' || r === 'tw' || r === 'cn') return r;
    } catch { /* ignore */ }
    return 'intl';
  }

  function loadSavedLeague(realm) {
    try {
      return localStorage.getItem(`poe2_trade_league_${realm}`) || null;
    } catch {
      return null;
    }
  }

  function saveRealmLeague(realm, league) {
    try {
      localStorage.setItem('poe2_trade_realm', realm);
      if (league) localStorage.setItem(`poe2_trade_league_${realm}`, league);
    } catch { /* ignore */ }
  }

  async function ensureMeta(refreshLeagues = false) {
    if (meta && !refreshLeagues) return meta;
    meta = await api('/api/trade/meta' + (refreshLeagues ? '?refreshLeagues=1' : ''));
    return meta;
  }

  function formatStatText(row) {
    const l = lang();
    return row.textByLang?.[l]
      || row.officialTextByLang?.[l]
      || row.textByLang?.en
      || row.officialTextByLang?.en
      || row.statId
      || '—';
  }

  function renderHeaderAndLabels() {
    const t = ui();
    $('trade-eyebrow').textContent = t.eyebrow;
    $('trade-title').textContent = t.title;
    $('trade-lbl-realm').textContent = t.realm;
    $('trade-lbl-league').textContent = t.league;
    $('trade-lbl-category').textContent = t.category;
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
    $('trade-stat-search').placeholder = t.searchPlaceholder;
    $('trade-preview-heading').textContent = t.previewHeading;
    $('trade-copy-btn').textContent = t.copyBtn;

    const corrSel = $('trade-corrupted');
    if (corrSel.options.length === 3) {
      corrSel.options[0].textContent = t.corrAny;
      corrSel.options[1].textContent = t.corrFalse;
      corrSel.options[2].textContent = t.corrTrue;
    }
    const modeSel = $('trade-mode');
    if (modeSel.options.length === 2) {
      modeSel.options[0].textContent = t.modeAnd;
      modeSel.options[1].textContent = t.modeCount;
    }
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
    catSel.disabled = Boolean(draft.isUnique);

    const curSel = $('trade-currency');
    curSel.replaceChildren(...meta.currencies.map(c => {
      const opt = make('option', '', c.labels?.[l] || c.labels.en);
      opt.value = c.id;
      return opt;
    }));
    curSel.value = draft.currency || 'divine';

    $('trade-mapping-meta').textContent = t.mappingMeta(meta.mappingVersion, meta.gamePatch, meta.statCount);
  }

  function renderItemBanner() {
    if (!draft) return;
    const l = lang();
    const t = ui();
    const src = draft.source ?? {};
    const sideLabel = src.side === 'reference' ? t.sourceReference : t.sourceCurrent;
    const itemName = src.names?.[l] || draft.uniqueName || src.bases?.[l] || draft.baseName || '—';
    const baseDisplay = src.bases?.[l] && src.bases?.[l] !== draft.baseName
      ? `${src.bases[l]} (${draft.baseName || ''})`
      : (draft.baseName || '—');

    $('trade-item-summary').textContent = [
      sideLabel,
      src.slotKey || '',
      itemName,
      draft.isUnique ? `[${t.uniqueLocked}]` : baseDisplay,
      src.itemLevel ? `iLvl ${src.itemLevel}` : '',
    ].filter(Boolean).join(' · ');

    const baseCheck = $('trade-limit-base');
    const baseWrap = $('trade-limit-base-wrap');
    if (draft.isUnique) {
      baseWrap.hidden = false;
      baseCheck.checked = true;
      baseCheck.disabled = true;
      $('trade-limit-base-label').textContent = `${t.uniqueLocked}：${draft.uniqueName || ''} (${draft.baseName || ''})`;
    } else if (draft.baseName) {
      baseWrap.hidden = false;
      baseCheck.disabled = false;
      baseCheck.checked = Boolean(draft.limitBaseType);
      $('trade-limit-base-label').textContent = `${t.limitBase}：${baseDisplay}`;
    } else {
      baseWrap.hidden = true;
    }

    $('trade-ilvl').value = draft.minIlvl ?? '';
    $('trade-corrupted').value = draft.corrupted ?? 'any';
    $('trade-price').value = draft.priceMax ?? '';
    $('trade-mode').value = draft.statGroupType || 'and';
    $('trade-count-wrap').hidden = draft.statGroupType !== 'count';
    $('trade-count-min').value = draft.countMin ?? 1;
    $('trade-status-opt').value = draft.statusOption || 'securable';
  }

  function renderStatsList() {
    const listEl = $('trade-stats-list');
    if (!draft) return;
    const l = lang();
    const t = ui();

    if (!draft.stats.length) {
      listEl.replaceChildren(make('p', 'trade-empty-stats', t.emptyStatsHint));
      return;
    }

    const domLabels = meta?.domainLabels ?? {};
    listEl.replaceChildren(...draft.stats.map(row => {
      const el = make('div', 'trade-stat-row');
      el.dataset.status = row.matchStatus || 'matched';
      if (!row.enabled) el.classList.add('is-disabled');

      const check = make('input', 'trade-stat-check');
      check.type = 'checkbox';
      check.checked = Boolean(row.enabled);
      check.addEventListener('change', () => {
        row.enabled = check.checked;
        el.classList.toggle('is-disabled', !row.enabled);
        scheduleCompile();
      });

      const body = make('div', 'trade-stat-body');
      const lineTop = make('div', 'trade-stat-top');

      const domText = domLabels[row.domain]?.[l] || row.domain || row.group || '';
      if (domText) lineTop.append(make('span', 'trade-domain-badge', domText));
      if (row.tierLabel) lineTop.append(make('span', 'affix-tier', row.tierLabel));
      lineTop.append(make('span', 'trade-stat-text', formatStatText(row)));
      body.append(lineTop);

      const subParts = [];
      if (row.actualValues?.length) {
        subParts.push(`${t.actualValue}: ${row.actualValues.join(' – ')}`);
      } else if (row.sourceActualChecked !== false && row.group !== 'custom') {
        subParts.push(t.noActualValue);
      }
      if (row.officialTextByLang?.en) {
        const officialEn = row.officialTextByLang.en;
        if (officialEn !== formatStatText(row)) subParts.push(`Trade2: ${officialEn}`);
      }
      if (subParts.length) body.append(make('div', 'trade-stat-sub', subParts.join(' · ')));

      if (row.matchStatus === 'ambiguous' && row.candidates?.length > 1) {
        const ambWrap = make('div', 'trade-ambiguous-wrap');
        ambWrap.append(make('span', '', t.ambiguousPick));
        const sel = make('select', 'trade-ambiguous-select');
        for (const c of row.candidates) {
          const opt = make('option', '', `[${c.domain}] ${c.texts?.[l] || c.texts?.en} (${c.texts?.en})`);
          opt.value = c.id;
          sel.append(opt);
        }
        sel.value = row.statId || row.candidates[0].id;
        sel.addEventListener('change', () => {
          const chosen = row.candidates.find(c => c.id === sel.value);
          if (chosen) {
            row.statId = chosen.id;
            row.domain = chosen.domain;
            row.officialTextByLang = chosen.texts;
            row.ambiguityConfirmed = true;
            row.matchStatus = 'matched';
            row.reason = null;
            renderStatsList();
            scheduleCompile();
          }
        });
        ambWrap.append(sel);
        body.append(ambWrap);
      } else if (row.reason && row.matchStatus === 'unmatched') {
        body.append(make('div', 'trade-stat-warn', row.reason));
      }

      const bounds = make('div', 'trade-stat-bounds');
      const minIn = make('input', 'trade-num-input');
      minIn.type = 'number';
      minIn.step = 'any';
      minIn.placeholder = t.minPlaceholder;
      minIn.value = row.min ?? '';
      minIn.addEventListener('input', () => {
        row.min = minIn.value === '' ? null : Number(minIn.value);
        scheduleCompile();
      });

      const maxIn = make('input', 'trade-num-input');
      maxIn.type = 'number';
      maxIn.step = 'any';
      maxIn.placeholder = t.maxPlaceholder;
      maxIn.value = row.max ?? '';
      maxIn.addEventListener('input', () => {
        row.max = maxIn.value === '' ? null : Number(maxIn.value);
        scheduleCompile();
      });

      const delBtn = make('button', 'button icon-button trade-del-btn', '×');
      delBtn.type = 'button';
      delBtn.addEventListener('click', () => {
        draft.stats = draft.stats.filter(item => item.rowId !== row.rowId);
        renderStatsList();
        scheduleCompile();
      });

      bounds.append(minIn, make('span', 'trade-dash', '–'), maxIn, delBtn);
      el.append(check, body, bounds);
      return el;
    }));
  }

  function renderCompiledPreview() {
    const t = ui();
    const l = lang();
    const previewEl = $('trade-preview-text');
    const warnBox = $('trade-unresolved-box');
    const warnList = $('trade-unresolved-list');
    const extraWarn = $('trade-warnings');
    const openBtn = $('trade-open-btn');

    if (!compiled) {
      previewEl.textContent = '';
      warnBox.hidden = true;
      extraWarn.hidden = true;
      openBtn.disabled = true;
      return;
    }

    previewEl.textContent = compiled.copyChecklist || '';

    const unresolved = compiled.unresolvedFilters ?? [];
    warnBox.hidden = unresolved.length === 0;
    if (unresolved.length) {
      $('trade-unresolved-title').textContent = t.unresolvedTitle;
      $('trade-drop-unresolved').textContent = t.removeUnresolved;
      warnList.replaceChildren(...unresolved.map(item =>
        make('li', '', `${item.text}：${item.reason}`),
      ));
    }

    const warnings = compiled.warnings ?? [];
    extraWarn.hidden = warnings.length === 0;
    if (warnings.length) extraWarn.textContent = warnings.join(' ');

    openBtn.textContent = compiled.prefillVerified ? t.openOfficial : t.openPortal;
    openBtn.disabled = Boolean(compiled.requiresConfirmation);
  }

  async function runCompile() {
    if (!draft) return;
    try {
      compiled = await api('/api/trade/link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...draft, lang: lang() }),
      });
      renderCompiledPreview();
    } catch (error) {
      $('trade-warnings').hidden = false;
      $('trade-warnings').textContent = error.message;
      $('trade-open-btn').disabled = true;
    }
  }

  function scheduleCompile() {
    clearTimeout(compileTimer);
    compileTimer = setTimeout(runCompile, 120);
  }

  async function runStatSearch(q) {
    const box = $('trade-search-results');
    const l = lang();
    const t = ui();
    try {
      const res = await api('/api/trade/stats/search?q=' + encodeURIComponent(q) + '&limit=20');
      if (!res.items?.length) {
        box.replaceChildren(make('div', 'trade-search-empty', t.noResults));
        box.hidden = false;
        return;
      }
      const domLabels = meta?.domainLabels ?? {};
      box.replaceChildren(...res.items.map(item => {
        const btn = make('button', 'trade-search-option');
        btn.type = 'button';
        const dom = domLabels[item.domain]?.[l] || item.domain;
        const primary = item.texts?.[l] || item.texts?.en;
        const secondary = primary !== item.texts?.en ? item.texts?.en : '';
        const top = make('div', 'trade-search-opt-top');
        top.append(make('span', 'trade-domain-badge', dom), make('span', '', primary));
        btn.append(top);
        if (secondary) btn.append(make('small', '', secondary));
        btn.addEventListener('click', () => {
          draft.stats.push({
            rowId: `custom_${customRowCounter++}`,
            enabled: true,
            group: 'custom',
            affixType: item.domain,
            tagKeys: [],
            tier: null,
            tierLabel: null,
            statId: item.id,
            domain: item.domain,
            matchStatus: 'matched',
            reason: null,
            candidates: [],
            actualValues: [],
            min: null,
            max: null,
            textByLang: item.texts,
            officialTextByLang: item.texts,
          });
          $('trade-stat-search').value = '';
          box.hidden = true;
          renderStatsList();
          scheduleCompile();
        });
        return btn;
      }));
      box.hidden = false;
    } catch {
      box.hidden = true;
    }
  }

  function applyRelax(pct) {
    if (!draft) return;
    const ratio = pct / 100;
    for (const row of draft.stats) {
      if (!row.actualValues?.length) continue;
      const base = row.actualValues.length === 1
        ? row.actualValues[0]
        : Math.round(((row.actualValues[0] + row.actualValues[1]) / 2) * 10) / 10;
      row.min = pct === 100 ? base : Math.floor(base * ratio);
    }
    renderStatsList();
    scheduleCompile();
  }

  // Event bindings
  $('close-trade').addEventListener('click', () => dialog.close());
  $('trade-realm').addEventListener('change', () => {
    if (!draft || !meta) return;
    draft.realm = $('trade-realm').value;
    const realmCfg = meta.realms[draft.realm] || meta.realms.intl;
    draft.league = loadSavedLeague(draft.realm) || realmCfg.defaultLeague || 'Standard';
    saveRealmLeague(draft.realm, draft.league);
    populateMetaSelects();
    scheduleCompile();
  });
  $('trade-league').addEventListener('change', () => {
    if (!draft) return;
    draft.league = $('trade-league').value;
    saveRealmLeague(draft.realm, draft.league);
    scheduleCompile();
  });
  $('trade-category').addEventListener('change', () => {
    if (!draft) return;
    draft.category = $('trade-category').value || null;
    scheduleCompile();
  });
  $('trade-limit-base').addEventListener('change', () => {
    if (!draft) return;
    draft.limitBaseType = $('trade-limit-base').checked;
    scheduleCompile();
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
    $('trade-count-wrap').hidden = draft.statGroupType !== 'count';
    if (draft.statGroupType === 'count' && !draft.countMin) {
      draft.countMin = Math.max(1, draft.stats.filter(s => s.enabled).length - 1);
      $('trade-count-min').value = draft.countMin;
    }
    scheduleCompile();
  });
  $('trade-count-min').addEventListener('input', () => {
    if (!draft) return;
    draft.countMin = Math.max(1, Number($('trade-count-min').value) || 1);
    scheduleCompile();
  });
  $('trade-status-opt').addEventListener('change', () => {
    if (!draft) return;
    draft.statusOption = $('trade-status-opt').value;
    scheduleCompile();
  });

  $('trade-relax-100').addEventListener('click', () => applyRelax(100));
  $('trade-relax-90').addEventListener('click', () => applyRelax(90));
  $('trade-relax-80').addEventListener('click', () => applyRelax(80));
  $('trade-clear-stats').addEventListener('click', () => {
    if (!draft) return;
    for (const row of draft.stats) row.enabled = false;
    renderStatsList();
    scheduleCompile();
  });
  $('trade-drop-unresolved').addEventListener('click', () => {
    if (!draft || !compiled?.unresolvedFilters?.length) return;
    const badIds = new Set(compiled.unresolvedFilters.map(u => u.rowId));
    for (const row of draft.stats) {
      if (badIds.has(row.rowId)) row.enabled = false;
    }
    renderStatsList();
    scheduleCompile();
  });

  const searchInput = $('trade-stat-search');
  searchInput.addEventListener('focus', () => {
    if (!searchInput.value.trim()) runStatSearch('');
  });
  searchInput.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => runStatSearch(searchInput.value), 160);
  });
  dialog.addEventListener('click', event => {
    if (!event.target.closest('.trade-search-wrap')) $('trade-search-results').hidden = true;
  });

  $('trade-copy-btn').addEventListener('click', async () => {
    if (!compiled?.copyChecklist) return;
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
    if (!compiled?.tradeUrl || compiled.requiresConfirmation) return;
    window.open(compiled.tradeUrl, '_blank', 'noopener,noreferrer');
  });

  async function openForItem(item, { side = 'current', slotKey = null } = {}) {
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
      compiled = null;
      $('trade-stat-search').value = '';
      $('trade-search-results').hidden = true;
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

  function rerenderLang() {
    if (!dialog.open || !draft) return;
    renderHeaderAndLabels();
    populateMetaSelects();
    renderItemBanner();
    renderStatsList();
    runCompile();
  }

  return { openForItem, rerenderLang };
}
