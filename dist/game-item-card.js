import { affixTagLabel } from './affix-origin.js';

export const GAME_ITEM_CARD_COPY = Object.freeze({
  tw: {
    level: '物等', prefixShort: n => `前 ${n}`, suffixShort: n => `後 ${n}`,
    sockets: '插槽', req: '需求', maxRoll: '滿',
    implicit: '基底與隱式', implicitsRune: '基底與符文', runesOnly: '符文與附魔', anointImplicits: '塗油與基底',
    prefix: '前綴', suffix: '後綴', uniqueMods: '傳奇詞綴', other: '其他詞條', unknown: '原文待核',
    remove: '移除紀錄', raw: '查看遊戲複製原文',
    viewOnDb: '在流放編年史查看',
    tierTip: (t, n, lv) => `${t}${n ? ` / 共 ${n} 階` : ''}${lv > 1 ? ` · 需求物等 ${lv}` : ''}`,
    rollTip: p => `當前 Roll 位置 ${p}%`,
    rarity: { NORMAL: '普通', MAGIC: '魔法', RARE: '稀有', UNIQUE: '傳奇' },
    flags: { fractured: '含破裂詞', corrupted: '已汙染', mirrored: '已複製', sanctified: '已聖化', unidentified: '未鑑定' },
    prop: {
      Armour: '護甲', Armor: '護甲', Evasion: '閃避', 'Energy Shield': '能量護盾',
      'Runic Ward': '符文護衛', Spirit: '精魂', 'Physical Damage': '物理傷害',
      'Critical Strike Chance': '暴擊率', 'Attacks per Second': '每秒攻擊次數',
      'Block Chance': '格擋率', Radius: '範圍', 'Limited to': '上限',
      'Charm Slots': '護符欄位', Requirements: '需求',
    },
    reqWord: { level: '等級', str: '力量', dex: '敏捷', int: '智慧', augmented: '含詞綴', unmet: '未達需求' },
  },
  cn: {
    level: '物等', prefixShort: n => `前 ${n}`, suffixShort: n => `后 ${n}`,
    sockets: '插槽', req: '需求', maxRoll: '满',
    implicit: '基底与隐式', implicitsRune: '基底与符文', runesOnly: '符文与附魔', anointImplicits: '涂灌与基底',
    prefix: '前缀', suffix: '后缀', uniqueMods: '传奇词缀', other: '其他词条', unknown: '原文待核',
    remove: '移除记录', raw: '查看游戏复制原文',
    viewOnDb: '在流放编年史查看',
    tierTip: (t, n, lv) => `${t}${n ? ` / 共 ${n} 阶` : ''}${lv > 1 ? ` · 需求物等 ${lv}` : ''}`,
    rollTip: p => `当前 Roll 位置 ${p}%`,
    rarity: { NORMAL: '普通', MAGIC: '魔法', RARE: '稀有', UNIQUE: '传奇' },
    flags: { fractured: '含破裂词', corrupted: '已污染', mirrored: '已复制', sanctified: '已圣化', unidentified: '未鉴定' },
    prop: {
      Armour: '护甲', Armor: '护甲', Evasion: '闪避', 'Energy Shield': '能量护盾',
      'Runic Ward': '符文护卫', Spirit: '精魂', 'Physical Damage': '物理伤害',
      'Critical Strike Chance': '暴击率', 'Attacks per Second': '每秒攻击次数',
      'Block Chance': '格挡率', Radius: '范围', 'Limited to': '上限',
      'Charm Slots': '咒符槽位', Requirements: '需求',
    },
    reqWord: { level: '等级', str: '力量', dex: '敏捷', int: '智慧', augmented: '含词缀', unmet: '未达需求' },
  },
  en: {
    level: 'iLvl', prefixShort: n => `P${n}`, suffixShort: n => `S${n}`,
    sockets: 'Sockets', req: 'Req', maxRoll: 'Max',
    implicit: 'Implicits', implicitsRune: 'Implicits & Runes', runesOnly: 'Runes & Enchants', anointImplicits: 'Anoint & Implicits',
    prefix: 'Prefixes', suffix: 'Suffixes', uniqueMods: 'Unique Mods', other: 'Other Mods', unknown: 'Needs review',
    remove: 'Remove record', raw: 'Show copied game text',
    viewOnDb: 'View on PoE2DB',
    tierTip: (t, n, lv) => `${t}${n ? ` / ${n} tiers` : ''}${lv > 1 ? ` · iLvl ${lv}` : ''}`,
    rollTip: p => `Roll position ${p}%`,
    rarity: { NORMAL: 'Normal', MAGIC: 'Magic', RARE: 'Rare', UNIQUE: 'Unique' },
    flags: { fractured: 'Fractured', corrupted: 'Corrupted', mirrored: 'Mirrored', sanctified: 'Sanctified', unidentified: 'Unidentified' },
    prop: {},
    reqWord: { level: 'Lv', str: 'Str', dex: 'Dex', int: 'Int', augmented: '', unmet: 'unmet' },
  },
});

export function renderGameItemCard(record, {
  make,
  lang = 'tw',
  makeInlineCopyButton = null,
  makeDbLink = null,
  onRemove = null,
  actions = null,
  showRaw = true,
  staggerMods = false,
  changedRows = null,
} = {}) {
  const ui = GAME_ITEM_CARD_COPY[lang] ?? GAME_ITEM_CARD_COPY.tw;
  const pickMap = (map, fallback = '') => map?.[lang] ?? map?.tw ?? map?.cn ?? map?.en ?? fallback;
  const itemTitle = item => pickMap(item?.names, item?.title || item?.name || '');
  const itemBase = item => pickMap(item?.bases, item?.baseName || '');
  const pickDbUrl = (urls, fallback) => pickMap(urls, fallback);

  const localizedLines = affix => {
    const raw = pickMap(affix?.linesByLang, null);
    if (Array.isArray(raw) && raw.length) return raw.filter(Boolean);
    if (Array.isArray(affix?.lines) && affix.lines.length) return affix.lines.filter(Boolean);
    return affix?.text ? [String(affix.text)] : [];
  };

  const englishLines = affix => {
    const raw = affix?.linesByLang?.en ?? affix?.lines;
    if (Array.isArray(raw) && raw.length) return raw.filter(Boolean);
    return affix?.text ? [String(affix.text)] : [];
  };

  const formatSockets = rawSockets => {
    if (!rawSockets) return '';
    if (Array.isArray(rawSockets)) {
      const joined = rawSockets
        .map(s => (typeof s === 'string' ? s.trim() : String(s?.attr || s?.color || 'S').trim()))
        .filter(Boolean)
        .join(' ');
      return joined ? `${ui.sockets} ${joined}` : '';
    }
    const cleaned = String(rawSockets).replace(/^Sockets:\s*/i, '').trim();
    return cleaned ? `${ui.sockets} ${cleaned}` : '';
  };

  const formatReqValue = rawValue => {
    const words = ui.reqWord;
    return String(rawValue ?? '')
      .replace(/\s*\(augmented\)\s*/gi, ' ')
      .replace(/\(unmet\)/gi, '(' + words.unmet + ')')
      .replace(/\bLevel\b|等級|等级/gi, words.level)
      .replace(/\bStr(?:ength)?\b|力量/gi, words.str)
      .replace(/\bDex(?:terity)?\b|敏捷/gi, words.dex)
      .replace(/\bInt(?:elligence)?\b|智慧/gi, words.int)
      .replace(/\s*,\s*/g, ', ')
      .replace(/\s+/g, ' ')
      .trim();
  };

  const formatPropertyPill = line => {
    const index = line.indexOf(':');
    if (index < 0) return line;
    const key = line.slice(0, index).trim();
    const val = line.slice(index + 1).trim();
    if (!val) return '';
    if (/^Requirements?$/i.test(key)) return `${ui.req} ${formatReqValue(val)}`;
    const label = ui.prop?.[key] || key;
    const cleanVal = val.replace(/\s*\(augmented\)\s*/gi, '').trim();
    return `${label} ${cleanVal}`;
  };

  let staggerIndex = 0;

  const renderModRow = (row, side, isUnique) => {
    const tagKeys = Array.isArray(row?.tagKeys) ? row.tagKeys : [];
    const sourceFlags = Array.isArray(row?.sourceFlags) ? row.sourceFlags : [];
    const isFractured = sourceFlags.includes('fractured') || tagKeys.includes('fractured');
    const isDesecrated = sourceFlags.includes('desecrated') || tagKeys.includes('desecrated');
    const isUnresolved = !row?.families?.length && side !== 'implicit' && !isUnique;

    const mod = make('div', 'game-item-mod');
    if (changedRows?.has(row)) mod.classList.add('is-changed');
    if (isFractured) mod.classList.add('is-fractured');
    if (isDesecrated) mod.classList.add('is-desecrated');
    if (isUnresolved) mod.classList.add('is-unresolved');
    if (staggerMods && mod.style?.setProperty) {
      mod.style.setProperty('--stagger', String(Math.min(staggerIndex, 6)));
      staggerIndex += 1;
    }

    const top = make('div', 'game-item-mod-top');
    const badges = make('div', 'game-item-mod-badges');
    const copied = row?.clipboard;
    if (copied?.raw) mod.title = [copied.raw, ...copied.lines].join('\n');
    if (copied?.tier || row?.tierNote || row?.tier) {
      const tierText = copied?.tier ? 'T' + copied.tier : row.tierNote ?? 'T' + row.tier;
      const tb = make('span', 'affix-tier', tierText);
      const tier = copied?.tier ?? row.tier;
      tb.dataset.tierTone = tier === 1 || row.tierNote ? 'top' : tier <= 3 ? 'high' : 'mid';
      tb.title = ui.tierTip(tierText, row.tierCount, row.ilvlReq);
      badges.append(tb);
    }
    if (copied?.name) badges.append(make('span', 'affix-tag', copied.name));
    if (Number.isFinite(row?.ilvlReq) && row.ilvlReq > 1) {
      badges.append(make('span', 'affix-level-pill', `L${row.ilvlReq}`));
    }
    const tags = pickMap(row?.tagsByLang, row?.tags) ?? [];
    for (const [index, tag] of (Array.isArray(tags) ? tags : []).entries()) {
      const key = tagKeys[index] ?? '';
      const label = affixTagLabel(tag, key, row?.origin, lang);
      const chip = make('span', 'affix-tag', label);
      chip.dataset.tagKey = key;
      if (key === 'fractured') chip.classList.add('is-fractured');
      if (key === 'desecrated') chip.classList.add('is-desecrated');
      if (key === 'alloy') chip.classList.add('is-pool-alloy');
      if (key === 'crafted') chip.classList.add('is-pool-crafted');
      badges.append(chip);
    }

    const right = make('div', 'game-item-mod-right');
    if (row?.rangeText) {
      const isMax = row.rollPct === 100;
      const rangeLabel = isMax ? `(${row.rangeText} · ${ui.maxRoll})` : `(${row.rangeText})`;
      const rangeEl = make('span', `game-item-mod-range${isMax ? ' is-max-roll' : ''}`, rangeLabel);
      if (row.rollPct != null) rangeEl.title = ui.rollTip(row.rollPct);
      right.append(rangeEl);
    }
    const modDbUrl = pickDbUrl(row?.dbUrls, row?.dbUrl);
    if (modDbUrl && typeof makeDbLink === 'function') {
      const parts = [ui.viewOnDb];
      if (row?.origin?.names) parts.push(pickMap(row.origin.names));
      if (row?.tierNote || row?.tier) parts.push(row.tierNote ?? `T${row.tier}`);
      if (row?.ilvlReq > 1) parts.push(`iLvl ${row.ilvlReq}`);
      const link = makeDbLink(modDbUrl, parts.join(' · '));
      if (link) right.append(link);
    }
    if (badges.children.length || right.children.length) {
      top.append(badges, right);
      mod.append(top);
    }

    const lines = localizedLines(row);
    const enList = englishLines(row);
    const shownText = lines.length ? lines.join(' / ') : '—';
    const enText = enList.join(' / ');
    const textWrap = make('div', 'game-item-mod-text', lines.length <= 1 ? shownText : '');
    if (lines.length > 1) {
      lines.forEach((line, idx) => {
        if (idx) textWrap.append(make('br'));
        textWrap.append(typeof document !== 'undefined' ? document.createTextNode(line) : make('span', '', line));
      });
    }
    if (enText && enText !== shownText) {
      textWrap.dataset.enOriginal = enText;
      textWrap.dataset.enCopyable = '1';
    }
    if (modDbUrl) {
      textWrap.dataset.dbUrl = modDbUrl;
    }
    if (row?.termHelp) {
      textWrap._termHelp = row.termHelp;
      textWrap.dataset.hasTermHelp = '1';
      textWrap.classList?.add?.('has-term-help');
    }
    mod.append(textWrap);
    return mod;
  };

  const renderAffixGroup = (parent, title, rows, side, isUnique) => {
    if (!rows?.length) return;
    const group = make('section', `game-item-mod-group is-${side}`);
    group.append(make('h3', 'game-item-mod-group-title', `${title} (${rows.length})`));
    const list = make('div', 'game-item-mod-list');
    for (const row of rows) list.append(renderModRow(row, side, isUnique));
    group.append(list);
    parent.append(group);
  };

  const implicitHeading = implicits => {
    const keys = new Set((implicits ?? []).flatMap(row => row?.tagKeys ?? []));
    const hasRune = keys.has('rune') || keys.has('bonded');
    const hasImplicit = keys.has('implicit') || keys.has('corrupted') || keys.has('enchant');
    if (hasRune) return hasImplicit ? ui.implicitsRune : ui.runesOnly;
    if (keys.has('anoint')) return ui.anointImplicits;
    return ui.implicit;
  };

  const item = record?.item;
  const rarity = item?.rarity ? item.rarity.toLowerCase() : '';
  const card = make('article', 'panel game-item-card');
  if (record?.id) card.dataset.recordId = record.id;
  if (rarity) card.dataset.rarity = rarity;

  const head = make('div', 'game-item-card-head');
  const icon = make('span', 'game-item-icon');
  const iconFallback = make('span', 'game-item-icon-fallback', '◇');
  icon.append(iconFallback);
  const iconNames = [...new Set([item?.rarity === 'UNIQUE' ? item?.title : '', item?.names?.en, item?.baseName, item?.bases?.en, item?.name].filter(Boolean))];
  if (iconNames.length) {
    const image = make('img');
    image.alt = '';
    image.decoding = 'async';
    image.hidden = true;
    image.addEventListener('load', () => { iconFallback.hidden = true; image.hidden = false; });
    image.addEventListener('error', () => image.remove());
    image.src = '/api/icon?v=2&name=' + encodeURIComponent(iconNames.join('|'));
    icon.append(image);
  }

  const headMain = make('div', 'game-item-head-main');
  const titleRow = make('div', 'game-item-title-row');
  const shownTitle = item ? itemTitle(item) : ui.unknown;
  const enTitle = item?.names?.en || item?.title || item?.name || '';
  const titleEl = make('h2', 'game-item-title', shownTitle);
  if (enTitle && enTitle !== shownTitle) {
    titleEl.dataset.enOriginal = enTitle;
    titleEl.dataset.enCopyable = '1';
  }
  titleRow.append(titleEl);
  if (item && enTitle && enTitle !== shownTitle && typeof makeInlineCopyButton === 'function') {
    const copyBtn = makeInlineCopyButton(enTitle);
    if (copyBtn) titleRow.append(copyBtn);
  }
  if (rarity) titleRow.append(make('span', `game-item-rarity is-${rarity}`, ui.rarity?.[item.rarity] || rarity));
  headMain.append(titleRow);

  const subRow = make('div', 'game-item-sub-row');
  const shownBase = itemBase(item);
  const enBase = item?.bases?.en || item?.baseName || '';
  if (shownBase) {
    const baseEl = make('span', 'game-item-base', shownBase);
    if (enBase && enBase !== shownBase) {
      baseEl.dataset.enOriginal = enBase;
      baseEl.dataset.enCopyable = '1';
    }
    subRow.append(baseEl);
  }
  const captured = new Date(record?.capturedAt);
  const when = Number.isFinite(captured.getTime())
    ? captured.toLocaleString(lang === 'en' ? 'en-US' : lang === 'cn' ? 'zh-CN' : 'zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
    : '';
  if (when) subRow.append(make('time', 'game-item-captured-at', when));
  headMain.append(subRow);

  const headTools = make('div', 'game-item-head-tools');
  const itemDbUrl = pickDbUrl(item?.affixData?.dbUrls, item?.affixData?.dbUrl);
  if (itemDbUrl && typeof makeDbLink === 'function') {
    const dbLink = makeDbLink(itemDbUrl, `${ui.viewOnDb} ${item?.rarity === 'UNIQUE' ? shownTitle : (shownBase || shownTitle)}`);
    if (dbLink) headTools.append(dbLink);
  }
  if (typeof onRemove === 'function') {
    const remove = make('button', 'button game-item-remove', '×');
    remove.type = 'button';
    remove.setAttribute('aria-label', ui.remove);
    remove.title = ui.remove;
    remove.addEventListener('click', () => onRemove(record.id));
    headTools.append(remove);
  }

  head.append(icon, headMain, headTools);
  card.append(head);

  if (item) {
    const groups = item.affixData?.groups ?? {};
    const isUnique = Boolean(item.affixData?.isUnique || item.rarity === 'UNIQUE');
    const hasGrantedSkillInImplicits = (groups.implicits ?? []).some(m => /^Grants Skill:/i.test(m?.text ?? ''));

    const specs = make('div', 'game-item-specs');
    if (item.itemLevel != null) specs.append(make('span', 'game-item-spec', `${ui.level} ${item.itemLevel}`));
    if (!isUnique && (groups.prefixes?.length || groups.suffixes?.length)) {
      specs.append(make('span', 'game-item-spec', `${ui.prefixShort(groups.prefixes?.length ?? 0)} · ${ui.suffixShort(groups.suffixes?.length ?? 0)}`));
    }
    if (item.quality) specs.append(make('span', 'game-item-spec', `Q${item.quality}%`));
    const socketPill = formatSockets(item.sockets ?? item.affixData?.sockets);
    if (socketPill) specs.append(make('span', 'game-item-spec', socketPill));

    for (const line of item.properties || []) {
      if (/^(?:Item Level|Quality|Sockets|Rune):/i.test(line) || /^LevelReq:\s*0$/i.test(line)) continue;
      if (hasGrantedSkillInImplicits && /^(?:Granted Skill|Grants Skill):/i.test(line)) continue;
      const formatted = formatPropertyPill(line);
      if (formatted) specs.append(make('span', 'game-item-spec', formatted));
    }

    const isFractured = Boolean(item.fractured || item.affixData?.fractured);
    if (isFractured) specs.append(make('span', 'game-item-flag is-fractured', ui.flags.fractured));
    for (const flag of ['corrupted', 'mirrored', 'sanctified', 'unidentified']) {
      if (item[flag] || item.affixData?.[flag]) {
        specs.append(make('span', `game-item-flag is-${flag}`, ui.flags[flag] || flag));
      }
    }
    if (specs.children.length) card.append(specs);

    if (record.warnings?.length) {
      const warnings = make('ul', 'game-item-warnings');
      for (const message of record.warnings) warnings.append(make('li', '', message));
      card.append(warnings);
    }

    const modsWrap = make('div', 'game-item-mods');
    renderAffixGroup(modsWrap, implicitHeading(groups.implicits), groups.implicits, 'implicit', isUnique);
    renderAffixGroup(modsWrap, ui.prefix, groups.prefixes, 'prefix', isUnique);
    renderAffixGroup(modsWrap, ui.suffix, groups.suffixes, 'suffix', isUnique);
    renderAffixGroup(modsWrap, isUnique ? ui.uniqueMods : ui.other, groups.others, 'other', isUnique);
    card.append(modsWrap);
  }

  if (Array.isArray(actions) && actions.length) {
    const controls = make('div', 'game-item-card-actions');
    controls.append(...actions);
    card.append(controls);
  }

  if (showRaw) {
    const details = make('details', 'game-item-raw');
    details.append(make('summary', '', ui.raw));
    details.append(make('pre', '', record?.rawText || item?.raw || ''));
    card.append(details);
  }
  return card;
}
