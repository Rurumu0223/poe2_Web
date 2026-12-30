export const TERM_POP_COPY = Object.freeze({
  tw: {
    db: '編年史',
    dbTip: '在流放編年史查看詳情',
    count: n => `${n} 件`,
    en: 'EN',
  },
  cn: {
    db: '编年史',
    dbTip: '在流放编年史查看详情',
    count: n => `${n} 件`,
    en: 'EN',
  },
  en: {
    db: 'PoE2DB',
    dbTip: 'View details on PoE2DB',
    count: n => `${n} pcs`,
    en: 'EN',
  },
});

export function pickTermLang(map, lang = 'tw', fallback = '') {
  if (!map || typeof map !== 'object') return fallback;
  return map[lang] || map.tw || map.cn || map.en || fallback;
}

function makeDefaultDbLink(make, url, label, text) {
  if (!url) return null;
  const link = make('a', 'term-pop-db-link');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.title = label;
  link.setAttribute('aria-label', label);
  link.textContent = `${text} ↗`;
  link.addEventListener?.('click', event => event?.stopPropagation?.());
  return link;
}

export function renderTermHelpContent(termHelp, { make, lang = 'tw', makeDbLink = null } = {}) {
  if (!termHelp || typeof termHelp !== 'object' || typeof make !== 'function') return null;
  const ui = TERM_POP_COPY[lang] ?? TERM_POP_COPY.tw;
  const wrap = make('div', 'term-pop-body');

  const head = make('div', 'term-pop-head');
  const titleWrap = make('div', 'term-pop-head-main');
  const badgeText = pickTermLang(termHelp.badge, lang);
  if (badgeText) titleWrap.append(make('span', 'term-pop-badge', badgeText));
  const titleText = pickTermLang(termHelp.title, lang);
  if (titleText) titleWrap.append(make('strong', 'term-pop-title', titleText));
  head.append(titleWrap);

  const dbUrl = pickTermLang(termHelp.dbUrls, lang);
  if (dbUrl) {
    const label = `${ui.dbTip}${titleText ? ` · ${titleText}` : ''}`;
    const link = typeof makeDbLink === 'function'
      ? makeDbLink(dbUrl, label, ui.db)
      : makeDefaultDbLink(make, dbUrl, label, ui.db);
    if (link) head.append(link);
  }
  wrap.append(head);

  if (Array.isArray(termHelp.rewards) && termHelp.rewards.length > 0) {
    const rewards = make('div', 'term-pop-rewards');
    for (const [idx, row] of termHelp.rewards.entries()) {
      const text = pickTermLang(row, lang);
      if (!text) continue;
      rewards.append(
        make('span', 'term-pop-count', ui.count(idx + 1)),
        make('span', 'term-pop-reward-text', text),
      );
    }
    if (rewards.childNodes?.length || rewards.children?.length) wrap.append(rewards);
  }

  const desc = pickTermLang(termHelp.description, lang);
  if (desc) {
    wrap.append(make('p', 'term-pop-desc', desc));
  }

  if (Array.isArray(termHelp.effects) && termHelp.effects.length > 0) {
    const list = make('ul', 'term-pop-effects');
    for (const item of termHelp.effects) {
      const line = pickTermLang(item, lang);
      if (line) list.append(make('li', '', line));
    }
    if (list.childNodes?.length || list.children?.length) wrap.append(list);
  }

  const note = pickTermLang(termHelp.note, lang);
  if (note) {
    wrap.append(make('p', 'term-pop-note', note));
  }

  return wrap;
}
