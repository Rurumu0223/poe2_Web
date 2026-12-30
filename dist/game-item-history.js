import { affixTagLabel } from './affix-origin.js';

export function setupGameItemHistory({ $, make, api, makeInlineCopyButton, makeDbLink, getLang, onTrade, onCraft, onNotice }) {
  const root = $('game-items-page');
  const countBadge = $('nav-game-item-count');
  if (!root) return { setVisible() {}, rerenderLang() {} };
  let visible = false;
  let timer = null;
  let entries = [];
  let captureMode = 'manual';
  let hotkey = null;
  let savingKey = false;
  let recordingKey = false;
  let busy = false;
  let requestSeq = 0;
  let lastRenderSig = '';

  const copy = {
    tw: {
      keyLabel: '快速辨識', keyEdit: '修改快捷鍵', keyReset: '恢復預設', keyOff: '停用', keyDisabled: '已停用',
      keyPrompt: '按下新組合鍵 · Esc 取消', keyHint: '可用 F1–F11 或 Ctrl / Alt 加字母、數字（保留 C）。僅在遊戲前景生效。辨識成功後移除本次裝備文字，還原先前純文字。剪貼簿含圖片、檔案或格式時跳過。',
      title: '遊戲裝備', subtitle: '把遊戲複製的裝備文字轉成可用的裝備快照。資料只保存在本機。',
      desktop: '桌面版會在背景監聽遊戲複製。遊戲中將游標移到裝備上按 Ctrl+C，高級複製可用 Ctrl+Alt+C。',
      manual: '瀏覽器版請先在遊戲中複製裝備，再點「從剪貼簿讀取」。',
      paste: '從剪貼簿讀取', refresh: '刷新歷史', clear: '清空歷史', empty: '還沒有讀取過裝備。',
      processing: '正在解析…', status: n => `已保存 ${n} 條裝備紀錄`,
      level: '物等', prefixShort: n => `前 ${n}`, suffixShort: n => `後 ${n}`,
      sockets: '插槽', req: '需求', maxRoll: '滿',
      implicit: '基底與隱式', implicitsRune: '基底與符文', runesOnly: '符文與附魔', anointImplicits: '塗油與基底',
      prefix: '前綴', suffix: '後綴', uniqueMods: '傳奇詞綴', other: '其他詞條', unknown: '原文待核',
      toTrade: '市集搜尋', toCraft: '通貨製作', remove: '移除紀錄', raw: '查看遊戲複製原文',
      viewOnDb: '在流放編年史查看',
      tierTip: (t, n, lv) => `${t}${n ? ` / 共 ${n} 階` : ''}${lv > 1 ? ` · 需求物等 ${lv}` : ''}`,
      rollTip: p => `當前 Roll 位置 ${p}%`,
      confirming: '確認清空全部裝備歷史？', clipboardError: '讀取剪貼簿失敗，請檢查瀏覽器權限。',
      rarity: { NORMAL: '普通', MAGIC: '魔法', RARE: '稀有', UNIQUE: '傳奇' },
      flags: { fractured: '含破裂詞', corrupted: '已汙染', mirrored: '已複製', sanctified: '已聖化', unidentified: '未鑑定' },
      capture: '自動讀取已接通', manualStatus: '可用手動剪貼簿讀取', captured: '已讀取並保存遊戲裝備。',
      missingBase: '底材未能匹配，請保留原文並核對名稱。', actionsDisabled: '底材未匹配，暫不能跳轉。',
      craftUnsupported: '此底材暫不支援通貨製作，可使用市集搜尋。',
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
      keyLabel: '快捷识别', keyEdit: '修改快捷键', keyReset: '恢复默认', keyOff: '停用', keyDisabled: '已停用',
      keyPrompt: '按下新组合键 · Esc 取消', keyHint: '可用 F1–F11 或 Ctrl / Alt 加字母、数字（保留 C）。仅在游戏前台生效。识别成功后移除本次装备文本，恢复之前的纯文本。剪贴板含图片、文件或格式时跳过。',
      title: '游戏装备', subtitle: '把游戏复制的装备文本转成可用的装备快照。数据只保存在本机。',
      desktop: '桌面版会在后台监听游戏复制。在游戏中将鼠标移到装备上按 Ctrl+C，高级复制可用 Ctrl+Alt+C。',
      manual: '浏览器版请先在游戏中复制装备，再点“从剪贴板读取”。',
      paste: '从剪贴板读取', refresh: '刷新历史', clear: '清空历史', empty: '还没有读取过装备。',
      processing: '正在解析…', status: n => `已保存 ${n} 条装备记录`,
      level: '物等', prefixShort: n => `前 ${n}`, suffixShort: n => `后 ${n}`,
      sockets: '插槽', req: '需求', maxRoll: '满',
      implicit: '基底与隐式', implicitsRune: '基底与符文', runesOnly: '符文与附魔', anointImplicits: '涂灌与基底',
      prefix: '前缀', suffix: '后缀', uniqueMods: '传奇词缀', other: '其他词条', unknown: '原文待核',
      toTrade: '市集搜索', toCraft: '通货制作', remove: '移除记录', raw: '查看游戏复制原文',
      viewOnDb: '在流放编年史查看',
      tierTip: (t, n, lv) => `${t}${n ? ` / 共 ${n} 阶` : ''}${lv > 1 ? ` · 需求物等 ${lv}` : ''}`,
      rollTip: p => `当前 Roll 位置 ${p}%`,
      confirming: '确认清空全部装备历史？', clipboardError: '读取剪贴板失败，请检查浏览器权限。',
      rarity: { NORMAL: '普通', MAGIC: '魔法', RARE: '稀有', UNIQUE: '传奇' },
      flags: { fractured: '含破裂词', corrupted: '已污染', mirrored: '已复制', sanctified: '已圣化', unidentified: '未鉴定' },
      capture: '自动读取已接通', manualStatus: '可用手动剪贴板读取', captured: '已读取并保存游戏装备。',
      missingBase: '底材未能匹配，请保留原文并核对名称。', actionsDisabled: '底材未匹配，暂不能跳转。',
      craftUnsupported: '此底材暂不支持通货制作，可使用市集搜索。',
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
      keyLabel: 'Quick capture', keyEdit: 'Change shortcut', keyReset: 'Reset', keyOff: 'Disable', keyDisabled: 'Disabled',
      keyPrompt: 'Press shortcut · Esc to cancel', keyHint: 'Use F1–F11 or Ctrl / Alt with a letter or digit (except C). In-game only. Successful capture removes the item text and restores prior plain text. Skips images, files and formatted content.',
      title: 'Game Items', subtitle: 'Turn copied in-game item text into local item snapshots. Data stays on this device.',
      desktop: 'The desktop app listens for game copies in the background. Hover an item and press Ctrl+C, or Ctrl+Alt+C for advanced copy.',
      manual: 'In browser mode, copy an item in game, then choose Read Clipboard.',
      paste: 'Read Clipboard', refresh: 'Refresh History', clear: 'Clear History', empty: 'No captured items yet.',
      processing: 'Parsing…', status: n => `${n} item record(s) saved`,
      level: 'iLvl', prefixShort: n => `P${n}`, suffixShort: n => `S${n}`,
      sockets: 'Sockets', req: 'Req', maxRoll: 'Max',
      implicit: 'Implicits', implicitsRune: 'Implicits & Runes', runesOnly: 'Runes & Enchants', anointImplicits: 'Anoint & Implicits',
      prefix: 'Prefixes', suffix: 'Suffixes', uniqueMods: 'Unique Mods', other: 'Other Mods', unknown: 'Needs review',
      toTrade: 'Search Trade', toCraft: 'Craft Item', remove: 'Remove record', raw: 'Show copied game text',
      viewOnDb: 'View on PoE2DB',
      tierTip: (t, n, lv) => `${t}${n ? ` / ${n} tiers` : ''}${lv > 1 ? ` · iLvl ${lv}` : ''}`,
      rollTip: p => `Roll position ${p}%`,
      confirming: 'Clear all captured item history?', clipboardError: 'Clipboard read failed. Check browser permissions.',
      rarity: { NORMAL: 'Normal', MAGIC: 'Magic', RARE: 'Rare', UNIQUE: 'Unique' },
      flags: { fractured: 'Fractured', corrupted: 'Corrupted', mirrored: 'Mirrored', sanctified: 'Sanctified', unidentified: 'Unidentified' },
      capture: 'Automatic capture connected', manualStatus: 'Manual clipboard import available', captured: 'Game item captured and saved.',
      missingBase: 'Base did not match. Keep the original text and review the name.', actionsDisabled: 'Cannot open tools until the base is matched.',
      craftUnsupported: 'Currency crafting is not yet supported for this base; use Search Trade instead.',
      prop: {},
      reqWord: { level: 'Lv', str: 'Str', dex: 'Dex', int: 'Int', augmented: '', unmet: 'unmet' },
    },
  };

  const lang = () => getLang?.() ?? 'tw';
  const t = () => copy[lang()] ?? copy.tw;
  const pickMap = (map, fallback = '') => map?.[lang()] ?? map?.tw ?? map?.cn ?? map?.en ?? fallback;
  const itemTitle = item => pickMap(item?.names, item?.title || item?.name || '');
  const itemBase = item => pickMap(item?.bases, item?.baseName || '');
  const pickDbUrl = (urls, fallback) => pickMap(urls, fallback);

  function localizedLines(affix) {
    const raw = pickMap(affix?.linesByLang, null);
    if (Array.isArray(raw) && raw.length) return raw.filter(Boolean);
    if (Array.isArray(affix?.lines) && affix.lines.length) return affix.lines.filter(Boolean);
    return affix?.text ? [String(affix.text)] : [];
  }

  function englishLines(affix) {
    const raw = affix?.linesByLang?.en ?? affix?.lines;
    if (Array.isArray(raw) && raw.length) return raw.filter(Boolean);
    return affix?.text ? [String(affix.text)] : [];
  }

  function formatSockets(rawSockets) {
    if (!rawSockets) return '';
    const cleaned = String(rawSockets).replace(/^Sockets:\s*/i, '').trim();
    return cleaned ? `${t().sockets} ${cleaned}` : '';
  }

  function formatReqValue(rawValue) {
    const words = t().reqWord;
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
  }

  function formatPropertyPill(line) {
    const index = line.indexOf(':');
    if (index < 0) return line;
    const key = line.slice(0, index).trim();
    const val = line.slice(index + 1).trim();
    if (!val) return '';
    if (/^Requirements?$/i.test(key)) return `${t().req} ${formatReqValue(val)}`;
    const label = t().prop?.[key] || key;
    const cleanVal = val.replace(/\s*\(augmented\)\s*/gi, '').trim();
    return `${label} ${cleanVal}`;
  }

  function renderModRow(row, side, isUnique) {
    const ui = t();
    const tagKeys = Array.isArray(row?.tagKeys) ? row.tagKeys : [];
    const sourceFlags = Array.isArray(row?.sourceFlags) ? row.sourceFlags : [];
    const isFractured = sourceFlags.includes('fractured') || tagKeys.includes('fractured');
    const isDesecrated = sourceFlags.includes('desecrated') || tagKeys.includes('desecrated');
    const isUnresolved = !row?.families?.length && side !== 'implicit' && !isUnique;

    const card = make('div', 'game-item-mod');
    if (isFractured) card.classList.add('is-fractured');
    if (isDesecrated) card.classList.add('is-desecrated');
    if (isUnresolved) card.classList.add('is-unresolved');

    const top = make('div', 'game-item-mod-top');
    const badges = make('div', 'game-item-mod-badges');
    const copied = row?.clipboard;
    if (copied?.raw) card.title = [copied.raw, ...copied.lines].join('\n');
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
      const label = affixTagLabel(tag, key, row?.origin, lang());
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
      card.append(top);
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
    card.append(textWrap);
    return card;
  }

  function renderAffixGroup(parent, title, rows, side, isUnique) {
    if (!rows?.length) return;
    const group = make('section', `game-item-mod-group is-${side}`);
    group.append(make('h3', 'game-item-mod-group-title', `${title} (${rows.length})`));
    const list = make('div', 'game-item-mod-list');
    for (const row of rows) list.append(renderModRow(row, side, isUnique));
    group.append(list);
    parent.append(group);
  }

  function implicitHeading(implicits) {
    const ui = t();
    const keys = new Set((implicits ?? []).flatMap(row => row?.tagKeys ?? []));
    const hasRune = keys.has('rune') || keys.has('bonded');
    const hasImplicit = keys.has('implicit') || keys.has('corrupted') || keys.has('enchant');
    if (hasRune) return hasImplicit ? ui.implicitsRune : ui.runesOnly;
    if (keys.has('anoint')) return ui.anointImplicits;
    return ui.implicit;
  }

  function renderRecord(record) {
    const ui = t();
    const item = record.item;
    const rarity = item?.rarity ? item.rarity.toLowerCase() : '';
    const card = make('article', 'panel game-item-card');
    card.dataset.recordId = record.id;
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
    const captured = new Date(record.capturedAt);
    const when = Number.isFinite(captured.getTime())
      ? captured.toLocaleString(lang() === 'en' ? 'en-US' : lang() === 'cn' ? 'zh-CN' : 'zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
      : '';
    if (when) subRow.append(make('time', 'game-item-captured-at', when));
    headMain.append(subRow);

    const headTools = make('div', 'game-item-head-tools');
    const itemDbUrl = pickDbUrl(item?.affixData?.dbUrls, item?.affixData?.dbUrl);
    if (itemDbUrl && typeof makeDbLink === 'function') {
      const dbLink = makeDbLink(itemDbUrl, `${ui.viewOnDb} ${item?.rarity === 'UNIQUE' ? shownTitle : (shownBase || shownTitle)}`);
      if (dbLink) headTools.append(dbLink);
    }
    const remove = make('button', 'button game-item-remove', '×');
    remove.type = 'button';
    remove.setAttribute('aria-label', ui.remove);
    remove.title = ui.remove;
    remove.addEventListener('click', () => removeRecord(record.id));
    headTools.append(remove);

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
        if (/^(?:Item Level|Quality|Sockets|Rune):/i.test(line)) continue;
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

    const controls = make('div', 'game-item-card-actions');
    const trade = make('button', 'button', ui.toTrade);
    trade.type = 'button';
    trade.disabled = !item?.baseName || item?.tradeable === false;
    trade.title = trade.disabled ? ui.actionsDisabled : '';
    trade.addEventListener('click', () => item && onTrade?.(item));
    const canCraft = Boolean(item?.baseName)
      && item?.craftable !== false
      && !/^(?:Time-Lost\s+|Timeless\s+Jewel$|Diamond$)/i.test(String(item?.baseName ?? ''));
    const craft = make('button', 'button primary', ui.toCraft);
    craft.type = 'button';
    craft.disabled = !canCraft;
    craft.title = !item?.baseName ? ui.actionsDisabled : !canCraft ? ui.craftUnsupported : '';
    craft.addEventListener('click', () => item && canCraft && onCraft?.(item));
    controls.append(trade, craft);
    card.append(controls);

    const details = make('details', 'game-item-raw');
    details.append(make('summary', '', ui.raw));
    details.append(make('pre', '', record.rawText || item?.raw || ''));
    card.append(details);
    return card;
  }

  function computeRenderSig() {
    if (recordingKey) return lastRenderSig;
    return JSON.stringify([lang(), captureMode, hotkey, busy, entries.map(e =>
      [e.id, e.parserVersion, e.capturedAt, e.item?.importInfo?.mappingVersion, e.warnings])]);
  }

  async function saveKey(value) {
    if (savingKey) return;
    recordingKey = false;
    savingKey = true;
    ++requestSeq;
    render({ force: true });
    try {
      const status = await api('/api/game-items/hotkey', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hotkey: value }),
      });
      hotkey = status.hotkey;
    } catch (error) { onNotice?.(error.message); }
    finally {
      savingKey = false;
      render({ force: true });
    }
  }

  function renderShortcut(info, ui) {
    const bar = make('div', 'game-item-shortcut');
    bar.append(make('strong', '', ui.keyLabel), make('kbd', '', hotkey === 'off' ? ui.keyDisabled : hotkey));
    function button(label, handler) {
      const el = make('button', 'button', label);
      el.type = 'button';
      el.disabled = savingKey;
      el.addEventListener('click', handler);
      bar.append(el);
      return el;
    }
    const edit = button(ui.keyEdit, () => {
      recordingKey = true;
      edit.textContent = ui.keyPrompt;
      edit.focus?.();
    });
    const cancel = () => { recordingKey = false; edit.textContent = ui.keyEdit; };
    edit.addEventListener('blur', cancel);
    edit.addEventListener('keydown', event => {
      if (!recordingKey) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.key === 'Escape' || event.key === 'Tab') return cancel();
      if (event.repeat || ['Control', 'Alt', 'Shift', 'Meta'].includes(event.key)) return;
      const code = event.code.replace(/^(Key|Digit)/, '');
      if (event.metaKey || event.shiftKey || !(/^F(?:[1-9]|10|11)$/.test(code)
        || ((event.ctrlKey || event.altKey) && /^[A-BD-Z0-9]$/.test(code)))) {
        onNotice?.(ui.keyHint);
        return;
      }
      return saveKey((event.ctrlKey ? 'Ctrl+' : '') + (event.altKey ? 'Alt+' : '') + code);
    });
    if (hotkey !== 'Ctrl+Alt+F9') button(ui.keyReset, () => saveKey('Ctrl+Alt+F9'));
    if (hotkey !== 'off') button(ui.keyOff, () => saveKey('off'));
    info.append(bar, make('small', 'game-item-shortcut-hint', ui.keyHint));
  }

  function render({ force = false } = {}) {
    if (!root) return;
    if (force) recordingKey = false;
    const sig = computeRenderSig();
    if (!force && sig === lastRenderSig) return;
    lastRenderSig = sig;
    const ui = t();

    const header = make('div', 'game-item-page-head');
    const title = make('div', 'game-item-page-title');
    title.append(make('h1', '', ui.title), make('p', '', ui.subtitle));
    const actions = make('div', 'game-item-page-actions');
    const paste = make('button', 'button primary', busy ? ui.processing : ui.paste);
    paste.type = 'button';
    paste.disabled = busy;
    paste.addEventListener('click', importClipboard);
    const refresh = make('button', 'button', ui.refresh);
    refresh.type = 'button';
    refresh.disabled = busy;
    refresh.addEventListener('click', () => loadHistory());
    const clear = make('button', 'button', ui.clear);
    clear.type = 'button';
    clear.disabled = busy || !entries.length;
    clear.addEventListener('click', clearHistory);
    actions.append(paste, refresh, clear);
    header.append(title, actions);

    const info = make('div', 'panel game-item-capture-info');
    info.append(make('p', '', captureMode === 'desktop' ? ui.desktop : ui.manual));
    info.append(make('small', 'game-item-capture-status', captureMode === 'desktop' ? ui.capture : ui.manualStatus));
    if (captureMode === 'desktop' && hotkey) renderShortcut(info, ui);
    const listHead = make('div', 'game-item-history-heading');
    listHead.append(make('h2', '', ui.status(entries.length)));
    const list = make('div', 'game-item-history-list');
    if (!entries.length) list.append(make('div', 'panel game-item-empty', ui.empty));
    else for (const record of entries) list.append(renderRecord(record));
    root.replaceChildren(header, info, listHead, list);
    if (countBadge) {
      countBadge.textContent = entries.length ? String(entries.length) : '';
      countBadge.hidden = !entries.length;
    }
  }

  async function loadHistory({ quiet = false } = {}) {
    if (savingKey) return;
    const seq = ++requestSeq;
    try {
      const [history, status] = await Promise.all([
        api('/api/game-items/history'),
        api('/api/game-items/status').catch(() => null),
      ]);
      if (seq !== requestSeq) return;
      entries = Array.isArray(history.items) ? history.items : [];
      captureMode = status?.nativeCapture ? 'desktop' : 'manual';
      const changed = hotkey !== (status?.hotkey ?? null);
      hotkey = status?.hotkey ?? null;
      render({ force: !quiet || changed });
    } catch (error) {
      if (!quiet && seq === requestSeq) onNotice?.(error.message || '读取游戏装备历史失败。');
    }
  }

  async function importClipboard() {
    if (busy) return;
    if (!navigator.clipboard?.readText) {
      onNotice?.(t().clipboardError);
      return;
    }
    busy = true;
    render({ force: true });
    try {
      const text = await navigator.clipboard.readText();
      const record = await api('/api/game-items/import', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, source: 'manual' }),
      });
      entries = [record, ...entries.filter(row => row.id !== record.id)].slice(0, 100);
      onNotice?.(t().captured);
    } catch (error) {
      onNotice?.(error.message || t().clipboardError);
    } finally {
      busy = false;
      render({ force: true });
    }
  }

  async function removeRecord(id) {
    try {
      await api(`/api/game-items/history/${encodeURIComponent(id)}`, { method: 'DELETE' });
      entries = entries.filter(row => row.id !== id);
      render({ force: true });
    } catch (error) { onNotice?.(error.message || '移除装备历史失败。'); }
  }

  async function clearHistory() {
    if (!entries.length || !globalThis.confirm?.(t().confirming)) return;
    try {
      await api('/api/game-items/history', { method: 'DELETE' });
      entries = [];
      render({ force: true });
    } catch (error) { onNotice?.(error.message || '清空装备历史失败。'); }
  }

  function setVisible(next) {
    visible = Boolean(next);
    if (timer) clearInterval(timer);
    timer = null;
    if (visible) {
      loadHistory();
      timer = setInterval(() => loadHistory({ quiet: true }), 2500);
      timer.unref?.();
    }
  }

  render({ force: true });
  loadHistory({ quiet: true });
  return { setVisible, rerenderLang: () => render({ force: true }) };
}
