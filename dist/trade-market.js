const labels = {
  cn: {
    offline: '请在已启用挂牌扩展的浏览器中保持配装页打开。', busy: '上一笔查价仍在进行，请稍后重试。',
    verify: '请切到浏览器中的官方市集完成验证，再点查价。',
    pending: '正在后台读取官方市集首批挂牌…', ok: '官网首批挂牌', partial: '部分挂牌可识别', refresh: '后台查价',
    empty: '官网未找到符合条件的挂牌。', closed: '市集标签页已关闭。', changed: '官网搜索已改变，本次读取已停止。',
    timeout: '未收到挂牌，请检查官网是否需要登录或验证。', failed: '无法打开市集，请刷新查看器后重试。', unreadable: '无法识别官网的价格格式，请以市集页为准。',
    title: '查市场价', close: '收起行情', wait: '正在查询同款行情…', lookup: '按当前条件看挂牌 ↗',
    exact: '同名同底材行情，未区分词缀、数值、腐化或其他筛选。', time: '获取于',
    manual: '查看挂牌价', paste: '导入挂牌结果', placeholder: '粘贴含 result 数组的完整 JSON，或每行一条报价，例如 2 神圣石',
    snapshot: '导入快照 · 未重新核验在售状态', invalid: '请检查 JSON 是否完整，需包含 result 数组、装备和挂牌价格。', mismatch: '赛季不同',
    skip: '条已略过', prefix: '前', suffix: '后', ilvl: '物等', fractured: '破裂', crafted: '工艺', desecrated: '亵渎', rune: '符文', implicit: '固有', forgemarked: '锻印',
    local: '仅在本机整理粘贴的报价，不保存原文。', noLines: '未识别出带通货单位的报价。', count: '条挂牌价',
    'listings-only': '此类装备需按词缀核对挂牌，请打开官方市集查看匹配结果。',
    'unsupported-realm': '同款行情仅支持国际服，请在当前区服的官方市集查看挂牌。',
    'unsupported-league': '当前赛季暂无可用行情。', unmatched: '未找到名称和底材都一致的有效行情。',
    unavailable: '行情源暂时不可用，请稍后重试。', blocked: '请先处理筛选提示，再打开官方市集。',
    units: ['神圣石', '崇高石', '混沌石', '卡兰德的魔镜', '点金石'],
  },
  tw: {
    offline: '請在已啟用掛牌擴充功能的瀏覽器中保持配裝頁開啟。', busy: '上一筆查價仍在進行，請稍後重試。',
    verify: '請切換到瀏覽器的官方市集完成驗證，再點查價。',
    pending: '正在背景讀取官方市集首批掛牌…', ok: '官網首批掛牌', partial: '部分掛牌可辨識', refresh: '背景查價',
    empty: '官網未找到符合條件的掛牌。', closed: '市集分頁已關閉。', changed: '官網搜尋已改變，已停止讀取。',
    timeout: '未收到掛牌，請檢查官網是否需要登入或驗證。', failed: '無法開啟市集，請重新整理查看器後重試。', unreadable: '無法辨識官網價格格式，請以市集頁為準。',
    title: '查市場價', close: '收起行情', wait: '正在查詢同款行情…', lookup: '依目前條件看掛牌 ↗',
    exact: '同名同基底行情，未區分詞綴、數值、汙染或其他篩選。', time: '取得於',
    manual: '查看掛牌價', paste: '匯入掛牌結果', placeholder: '貼上包含 result 陣列的完整 JSON，或每行一筆報價，例如 2 神聖石',
    snapshot: '匯入快照 · 未重新核對在售狀態', invalid: '請檢查 JSON 是否完整，須包含 result 陣列、裝備和掛牌價格。', mismatch: '聯盟不同',
    skip: '筆已略過', prefix: '前', suffix: '後', ilvl: '物等', fractured: '破裂', crafted: '工藝', desecrated: '褻瀆', rune: '符文', implicit: '固定', forgemarked: '鍛印',
    local: '僅在本機整理貼上的報價，不儲存原文。', noLines: '未辨識出含通貨單位的報價。', count: '筆掛牌價',
    'listings-only': '此類裝備需依詞綴核對掛牌，請開啟官方市集查看符合條件的結果。',
    'unsupported-realm': '同款行情僅支援國際服，請在目前伺服器的官方市集查看掛牌。',
    'unsupported-league': '目前聯盟暫無可用行情。', unmatched: '找不到名稱及基底都相符的有效行情。',
    unavailable: '行情來源暫時無法使用，請稍後再試。', blocked: '請先處理篩選提示，再開啟官方市集。',
    units: ['神聖石', '崇高石', '混沌石', '卡蘭德的魔鏡', '點金石'],
  },
  en: {
    offline: 'Keep the viewer open in a browser with the listing extension enabled.', busy: 'A lookup is already in progress.',
    verify: 'Complete verification in the official trade tab, then try again.',
    pending: 'Reading the first listings in a background tab…', ok: 'First listings', partial: 'Some listings could be read', refresh: 'Check in background',
    empty: 'No matching listings.', closed: 'Trade tab closed.', changed: 'The search changed. Reading stopped.',
    timeout: 'No response. Check the trade page for sign-in or verification.', failed: 'Could not open trade. Reload the viewer and try again.', unreadable: 'Unrecognized price format. Check the trade page.',
    title: 'Check market price', close: 'Hide prices', wait: 'Looking up this unique…', lookup: 'View matching listings ↗',
    exact: 'Same unique and base only. Rolls, modifiers, corruption and other filters are excluded.', time: 'Retrieved',
    manual: 'View listing prices', paste: 'Import listings', placeholder: 'Paste the complete JSON with a result array, or one price per line, e.g. 2 Divine Orbs',
    snapshot: 'Imported snapshot · Availability not rechecked', invalid: 'Expected complete JSON with a result array, items and listing prices.', mismatch: 'Different league',
    skip: 'skipped', prefix: 'Prefix', suffix: 'Suffix', ilvl: 'ilvl', fractured: 'Fractured', crafted: 'Crafted', desecrated: 'Desecrated', rune: 'Rune', implicit: 'Implicit', forgemarked: 'Forgemarked',
    local: 'Processed locally. Pasted text is not saved.', noLines: 'No prices with a supported currency found.', count: 'listing prices',
    'listings-only': 'Compare listings on the official market using your current filters.',
    'unsupported-realm': 'Unique prices cover Global only. Open your regional market for listings.',
    'unsupported-league': 'No market data for this league.', unmatched: 'No unambiguous price for this unique and base.',
    unavailable: 'Market data unavailable. Try again later.', blocked: 'Resolve filter warnings before opening trade.',
    units: ['Divine', 'Exalted', 'Chaos', 'Mirror', 'Alchemy'],
  },
};

const currencies = [
  /^(?:div(?:ine)?(?: orbs?)?|神[圣聖]石)$/i, /^(?:ex(?:alt(?:ed)?)?(?: orbs?)?|崇高石)$/i,
  /^(?:chaos(?: orbs?)?|混沌石)$/i, /^(?:mirror(?: of kalandra)?|卡[兰蘭]德的魔[镜鏡])$/i,
  /^(?:alch(?:emy)?|orbs? of alchemy|[点點]金石)$/i,
];

// Only explicit prices. Ignore item stats, seller names, dates and unknown units.
export function readListingPrices(text) {
  const prices = [];
  const lines = text.slice(0, 30000).normalize('NFKC').split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].replace(/^(?:(?:buyout(?: price)?|asking price|price|note|一口价|一口價|直購價|直购价|售價|售价|价格|價格|備註|备注)\s*:\s*)?/i, '')
      .replace(/^~(?:b\/o|price)\s+/i, '');
    const match = line.match(/^(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?\s*[×x]?\s*([^\d,./]*)$/i);
    if (!match) continue;
    const amount = Number(match[1].replaceAll(',', '') + (match[2] || ''));
    const unit = match[3].trim() || (/[×x]$/i.test(line) && lines[i + 1]);
    const currency = currencies.findIndex(pattern => pattern.test(unit));
    if (Number.isFinite(amount) && amount > 0 && currency >= 0) prices.push({ amount, currency });
  }
  return prices;
}

const clean = text => typeof text === 'string' ? text.slice(0, 600)
  .replace(/\[([^\]|]+)(?:\|([^\]]+))?\]/g, (_, key, label) => label || key).replace(/\s+/g, ' ').trim() : '';
const array = value => Array.isArray(value) ? value.slice(0, 64) : [];

// Project the pasted data locally. Never keep accounts, tokens, stash locations,
// raw item blobs, whispers, or URLs in the view model or translation request.
export function readListingSnapshot(text) {
  const data = JSON.parse(text.trim());
  if (!Array.isArray(data?.result)) throw new Error('result');
  const rows = [];
  const seen = new Set();
  for (const entry of data.result.slice(0, 100)) {
    const item = entry?.item;
    const price = entry?.listing?.price;
    if (!item || (item.realm && item.realm !== 'poe2') || !Number.isFinite(price?.amount) || price.amount <= 0
      || typeof price.currency !== 'string' || !/^[a-z0-9_-]{1,64}$/i.test(price.currency)) continue;
    const base = clean(item.baseType) || clean(item.typeLine);
    if (!base || (entry.id && seen.has(entry.id))) continue;
    if (entry.id) seen.add(entry.id);
    const mods = [];
    for (const [field, fallback] of [['implicitMods', 'implicit'], ['explicitMods', 'explicit'],
      ['fracturedMods', 'fractured'], ['craftedMods', 'crafted'], ['runeMods', 'rune']]) {
      for (const mod of array(item[field])) {
        const text = clean(mod?.description ?? mod);
        if (!text) continue;
        const id = clean(mod?.hash).replace(/^stat\./, '');
        const domain = ['fractured', 'desecrated', 'crafted', 'rune', 'implicit'].find(d =>
          mod?.flags?.[d] || mod?.domain === d || id.startsWith(d + '.')) || fallback;
        const tiers = [...new Set(array(mod?.mods).map(m => m?.tier).filter(v => /^[PS]\d+$/.test(v)))];
        mods.push({ text, id: /^[a-z]+\.stat_\d+(?:\|\d+)?$/.test(id) ? id : '', domain,
          tiers, forgemarked: mod?.flags?.forgemarked === true });
      }
    }
    const skills = array(item.grantedSkills).flatMap(s => array(s?.values).map(v => clean(v?.[0])).filter(Boolean)
      .map(value => {
        const parts = value.match(/^Level (\d+) (.+)$/i);
        return { raw: value, level: parts?.[1], name: parts?.[2] };
      }));
    const date = Date.parse(entry.listing.indexed);
    rows.push({ name: clean(item.name), base, league: clean(item.league), ilvl: Number.isInteger(item.ilvl) ? item.ilvl : null,
      indexed: Number.isFinite(date) ? date : null, amount: price.amount, currency: price.currency, mods, skills });
  }
  return { rows, skipped: data.result.length - rows.length };
}

export function listingKeys(rows) {
  const distinct = values => [...new Set(values.filter(Boolean))].slice(0, 512);
  return { stats: distinct(rows.flatMap(row => row.mods.map(m => m.id))), bases: distinct(rows.map(row => row.base)),
    skills: distinct(rows.flatMap(row => row.skills.map(s => s.name))) };
}

export function listingModText(mod, texts, lang) {
  if (!texts?.en || !texts[lang] || lang === 'en') return mod.text;
  // Never guess the order of multiple values or reinterpret an unknown variant.
  const values = mod.text.match(/[+-]?\d+(?:\.\d+)?/g) || [];
  const template = mod.text.replace(/[+-]?\d+(?:\.\d+)?/g, '#');
  const normalized = s => clean(s).replaceAll('+#', '#').toLowerCase();
  const inverted = template.includes(' reduced ') && normalized(template.replace(' reduced ', ' increased ')) === normalized(texts.en);
  if ((!inverted && normalized(template) !== normalized(texts.en)) || values.length > 1
    || texts[lang].split('#').length !== values.length + 1) return mod.text;
  if (!values.length) return texts[lang];
  let target = texts[lang];
  if (inverted) {
    const flipped = target.replace('提高', '降低').replace('增加', lang === 'tw' ? '減少' : '减少');
    if (flipped === target) return mod.text;
    target = flipped;
  }
  return target.replace(/[+]?#[%]?/, token => (token.startsWith('+') && !/^[+-]/.test(values[0]) ? '+' : '')
    + values[0] + (token.endsWith('%') ? '%' : ''));
}

function showSnapshot(list, snapshot, dict, { make, lang, league, fmt }) {
  const { rows, skipped } = snapshot;
  const t = labels[lang] || labels.cn;
  list.replaceChildren(make('strong', '', rows.length + ' ' + t.count + (skipped ? ' · ' + skipped + ' ' + t.skip : '')),
    make('small', '', t.snapshot));
  for (const row of rows) {
    const card = make('details', 'trade-listing');
    const summary = make('summary', '');
    const currency = currencies.findIndex(p => p.test(row.currency));
    const base = dict.bases?.[row.base]?.[lang] || row.base;
    const price = make('b', '', fmt.format(row.amount) + ' ' + (t.units[currency] || row.currency));
    summary.append(price, make('span', '', [row.name, base, row.ilvl && t.ilvl + ' ' + row.ilvl].filter(Boolean).join(' · ')));
    const time = row.indexed == null ? '' : new Date(row.indexed).toLocaleString();
    const conflict = row.league && row.league !== league;
    summary.append(make('small', conflict ? 'trade-listing-warning' : '', [conflict && t.mismatch, row.league, time].filter(Boolean).join(' · ')));
    card.append(summary);
    for (const skill of row.skills) {
      const name = dict.skills?.[skill.name]?.[lang];
      card.append(make('div', 'trade-listing-skill', name ? name + ' · Lv.' + skill.level : skill.raw));
    }
    for (const mod of row.mods) {
      const line = make('div', 'trade-listing-mod');
      const tags = mod.tiers.map(v => (v[0] === 'P' ? t.prefix : t.suffix) + ' T' + v.slice(1));
      if (mod.domain !== 'explicit') tags.push(t[mod.domain]);
      if (mod.forgemarked) tags.push(t.forgemarked);
      const detail = make('span', '', listingModText(mod, dict.stats?.[mod.id], lang));
      detail.title = mod.text;
      line.append(make('small', '', tags.join(' · ')), detail);
      card.append(line);
    }
    list.append(card);
  }
}

export function renderListings(list, detail, make, language) {
  const t = labels[language] || labels.cn;
  const status = detail.status;
  if (!['ok', 'partial'].includes(status)) {
    list.textContent = ['empty', 'timeout', 'changed', 'closed', 'unreadable', 'offline', 'pending', 'verify', 'busy', 'blocked', 'unsupported-realm'].includes(status) ? t[status] : t.failed;
    return;
  }
  const rows = Array.isArray(detail.rows) ? detail.rows.slice(0, 10).filter(row =>
    Number.isFinite(row?.amount) && row.amount > 0 && clean(row.currency) && clean(row.base)) : [];
  if (!rows.length) { list.textContent = t.unreadable; return; }
  const fmt = new Intl.NumberFormat(language === 'en' ? 'en-US' : language === 'tw' ? 'zh-TW' : 'zh-CN',
    { maximumFractionDigits: 6 });
  list.replaceChildren(make('strong', '', [t[status], rows.length + ' ' + t.count, detail.league,
    new Date().toLocaleTimeString()].join(' · ')));
  for (const row of rows) {
    const unit = t.units[currencies.findIndex(p => p.test(row.currency))] || clean(row.currency);
    const line = make('div', 'trade-live-price');
    line.append(make('b', '', fmt.format(row.amount) + ' ' + unit),
      make('span', '', [clean(row.name), clean(row.base), Number.isInteger(row.ilvl) && t.ilvl + ' ' + row.ilvl].filter(Boolean).join(' · ')));
    list.append(line);
  }
}

// Probe synchronously inside the original user gesture so a missing bridge
// can fall through to the regular browser action without a popup blocker.
export function canReadListings(info) {
  return Boolean(info?.tradeUrl?.includes('?q=') && !info.requiresConfirmation &&
    info.realm === 'intl' && info.prefillVerified && typeof document !== 'undefined' &&
    document.dispatchEvent && !document.dispatchEvent(new Event('poe2-listings-probe', { cancelable: true })));
}

const liveJobs = new WeakMap();
export function searchListings(button, info, list, make, language) {
  if (!info?.tradeUrl || info.requiresConfirmation) return false;
  if (info.realm !== 'intl' || !info.prefillVerified || !info.tradeUrl.includes('?q=')) return false;
  const t = labels[language] || labels.cn;
  liveJobs.get(list)?.();
  const id = crypto.randomUUID();
  const cleanup = () => {
    clearTimeout(timer);
    button.removeEventListener('poe2-listings-result', receive);
    liveJobs.delete(list);
  };
  function receive({ detail }) {
    if (detail?.id !== id) return;
    cleanup();
    renderListings(list, { ...detail, league: info.league }, make, language);
  }
  const timer = setTimeout(() => receive({ detail: { id, status: 'timeout' } }), 94000);
  liveJobs.set(list, cleanup);
  button.addEventListener('poe2-listings-result', receive);
  const unhandled = button.dispatchEvent(new CustomEvent('poe2-listings-open', {
    cancelable: true, detail: { id, url: info.tradeUrl },
  }));
  if (!unhandled) {
    if (liveJobs.get(list) === cleanup) list.textContent = t.pending;
    return true;
  }
  cleanup();
  list.replaceChildren();
  return false;
}

export function setupMarketPanel({ $, api, make, lang, available = canReadListings }) {
  const toggle = $('trade-market-toggle');
  const panel = $('trade-market');
  let active;
  let live;
  let generation = 0;
  const ui = () => labels[lang()] || labels.cn;
  const direct = info => info?.realm === 'intl' && info.appliedSummary?.isUnique;

  function reset() {
    liveJobs.get(live)?.();
    live = null;
    generation++;
    active = null;
    toggle.hidden = true;
    toggle.disabled = true;
    toggle.setAttribute('aria-expanded', 'false');
    toggle.textContent = ui().title;
    panel.hidden = true;
    panel.replaceChildren();
  }

  function bind(info) {
    if (active === info) return;
    reset();
    active = info;
    toggle.hidden = toggle.disabled = !available(info);
    toggle.textContent = ui().manual;
  }

  function search(button) {
    if (!active || !available(active)) return false;
    if (panel.hidden) expand();
    if (searchListings(button, active, live, make, lang())) return true;
    panel.hidden = true;
    panel.replaceChildren();
    toggle.setAttribute('aria-expanded', 'false');
    toggle.textContent = ui().manual;
    return false;
  }

  toggle.addEventListener('click', () => {
    if (!active) return;
    if (!panel.hidden) {
      liveJobs.get(live)?.();
      generation++;
      panel.hidden = true;
      panel.replaceChildren();
      toggle.textContent = ui().manual;
      toggle.setAttribute('aria-expanded', 'false');
      return;
    }
    if (!search(toggle) && active.tradeUrl && !active.requiresConfirmation) {
      window.open(active.tradeUrl, '_blank', 'noopener,noreferrer');
    }
  });

  function expand() {
    const current = active;
    const id = ++generation;
    const t = ui();
    const { realm, league, appliedSummary: item } = current;
    const fmt = new Intl.NumberFormat(lang() === 'en' ? 'en-US' : lang() === 'tw' ? 'zh-TW' : 'zh-CN',
      { maximumFractionDigits: 4 });
    toggle.textContent = t.close;
    toggle.setAttribute('aria-expanded', 'true');
    const head = make('div', 'trade-market-head');
    const result = make('strong', 'trade-market-price', league);
    const lookup = make('button', 'button', t.lookup);
    lookup.type = 'button';
    lookup.disabled = !current.tradeUrl || current.requiresConfirmation;
    lookup.addEventListener('click', () => {
      if (generation !== id || lookup.disabled) return;
      window.open(current.tradeUrl, '_blank', 'noopener,noreferrer');
    });
    head.append(result, lookup);
    if (!lookup.disabled && realm === 'intl' && current.prefillVerified) {
      const refresh = make('button', 'button trade-market-search', t.refresh);
      refresh.type = 'button';
      refresh.addEventListener('click', () => {
        if (generation === id && !search(refresh)) window.open(current.tradeUrl, '_blank', 'noopener,noreferrer');
      });
      head.append(refresh);
    }
    const detail = make('div', 'trade-market-note');
    const imported = make('details', 'trade-market-import');
    const input = make('textarea', 'trade-market-input');
    input.rows = 2;
    input.maxLength = 4_000_000;
    input.spellcheck = false;
    input.autocomplete = 'off';
    input.placeholder = t.placeholder;
    input.setAttribute('aria-label', t.paste);
    const list = make('div', 'trade-market-list');
    let edit = 0;
    input.addEventListener('input', async () => {
      const revision = ++edit;
      if (/^\s*[{[]/.test(input.value)) {
        let snapshot;
        try { snapshot = readListingSnapshot(input.value); }
        catch { list.textContent = t.invalid; return; }
        input.value = '';
        list.textContent = '';
        if (!snapshot.rows.length) { list.textContent = t.noLines; return; }
        let dict = {};
        try {
          dict = await api('/api/trade/listing-labels', { method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(listingKeys(snapshot.rows)) });
        } catch { /* Original text remains usable without the local dictionary. */ }
        if (revision === edit && id === generation) showSnapshot(list, snapshot, dict, { make, lang: lang(), league, fmt });
        return;
      }
      const rows = readListingPrices(input.value);
      list.replaceChildren();
      if (!rows.length) {
        list.textContent = input.value.trim() ? t.noLines : '';
        return;
      }
      list.append(make('strong', '', rows.length + ' ' + t.count));
      for (const { amount, currency } of rows) list.append(make('span', 'trade-meta-pill', fmt.format(amount) + ' ' + t.units[currency]));
    });
    imported.append(make('summary', '', t.paste), input, make('small', '', t.local), list);
    panel.replaceChildren(head, detail);
    if (lookup.disabled) panel.append(make('small', '', t.blocked));
    live = make('div', 'trade-market-list trade-live');
    panel.append(live, imported);
    panel.hidden = false;
    if (!direct(current)) return;
    const scout = make('button', 'button', 'POE2 Scout · ' + t.title);
    scout.type = 'button';
    head.append(scout);
    scout.addEventListener('click', async () => {
      if (generation !== id || scout.disabled || !available(current)) return;
      scout.disabled = true;
      detail.textContent = t.wait;
      let quote;
      try {
        quote = await api('/api/trade/market', { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ realm, league, isUnique: true, uniqueName: item.uniqueName, baseName: item.baseType }) });
      } catch { quote = { status: 'unavailable' }; }
      if (generation !== id) return;
      scout.disabled = false;
      if (quote.status !== 'ok') {
        result.textContent = league;
        detail.textContent = t[quote.status] || t.unavailable;
        return;
      }
      const price = fmt.format(quote.price) + ' ' + t.units[1];
      result.textContent = quote.divineRate && quote.price >= quote.divineRate
        ? price + '  ≈  ' + fmt.format(quote.price / quote.divineRate) + ' ' + t.units[0] : price;
      detail.textContent = [quote.name, quote.baseName, quote.league, quote.source,
        t.time + ' ' + new Date(quote.fetchedAt).toLocaleString(), t.exact].join(' · ');
    });
  }

  return { bind, reset, search };
}
