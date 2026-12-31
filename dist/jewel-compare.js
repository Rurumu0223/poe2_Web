import { benefitDisplay, passiveBenefitRows, passiveText } from './passive-data.js';

const rarities = ['UNIQUE', 'RARE', 'MAGIC', 'NORMAL'];
const rarityNames = { UNIQUE: '独特', RARE: '稀有', MAGIC: '魔法', NORMAL: '普通' };
const sides = ['当前', '参照'];
export const jewelName = item => item.titleZh || item.title || item.nameZh || item.name || item.baseNameZh || item.baseName || '宝珠';
const baseName = item => item.baseNameZh || item.baseName;
const cleanMod = text => passiveText(text)?.replace(/^(?:\{[^{}]+\}\s*)+/, '').replace(/\s+/g, ' ');

export function socketedJewels(data) {
  const { slots, items } = data?.equipment ?? {};
  if (!Array.isArray(slots) || !Array.isArray(items)) return null;
  const allocated = Array.isArray(data.tree?.allocatedNodes) ? new Set(data.tree.allocatedNodes.map(Number)) : null;
  const byId = new Map(items.map(item => [Number(item.id), item]));
  const jewels = slots.flatMap(slot => {
    const key = slot.name?.match(/^Jewel\s+(\d+)$/i);
    if (!key) return [];
    const nodeId = Number(slot.nodeId ?? key[1]);
    const item = Number(slot.selItemId) > 0 ? byId.get(Number(slot.selItemId)) : null;
    const active = allocated?.has(nodeId) || slot.active === true ||
      (slot.inactive !== true && (slot.shown === true && Number(slot.socketIndex) > 0 || !allocated && slot.shown !== false));
    if (!item || !Number.isInteger(nodeId) || !active) return [];
    return [{ nodeId, item, socketIndex: Number(slot.socketIndex) || null }];
  });
  const rank = item => rarities.includes(item.rarity) ? rarities.indexOf(item.rarity) : rarities.length;
  return jewels.sort((a, b) => rank(a.item) - rank(b.item) ||
    (a.socketIndex ?? Infinity) - (b.socketIndex ?? Infinity) || a.nodeId - b.nodeId);
}

export function jewelIconNames(item) {
  return item.rarity === 'UNIQUE' ? [item.title || item.name, item.baseName] : [item.baseName];
}

export function jewelMods(item) {
  const stats = [];
  for (const raw of item.mods ?? []) {
    const line = cleanMod(raw);
    if (!line || /^(?:corrupted|mirrored|已腐化|已复制)$/i.test(line)) continue;
    if (stats.length && /^without being connected to your tree\b/i.test(line)) stats[stats.length - 1] += ' ' + line;
    else stats.push(line);
  }
  return stats;
}

export function jewelModsByLang(item, lang = 'tw') {
  const groups = item?.affixData?.groups;
  if (groups) {
    const stats = [];
    const translated = [];
    for (const key of ['implicits', 'prefixes', 'suffixes', 'others']) {
      for (const entry of groups[key] ?? []) {
        const enLines = entry.lines ?? [entry.text];
        const locLines = entry.linesByLang?.[lang] ?? enLines;
        for (let i = 0; i < enLines.length; i++) {
          const en = cleanMod(enLines[i]);
          if (!en) continue;
          stats.push(en);
          translated.push(cleanMod(locLines[i] ?? en));
        }
      }
    }
    if (stats.length) return { stats, translated };
  }
  const fallback = jewelMods(item);
  return { stats: fallback, translated: fallback };
}

export function jewelBenefitRows(jewels, lang = 'tw') {
  const sourceMap = list => new Map((list ?? []).map(jewel => {
    const { stats, translated } = jewelModsByLang(jewel.item, lang);
    return [jewel.nodeId, { id: jewel.nodeId, jewel, stats, translated }];
  }));
  return passiveBenefitRows(sourceMap(jewels[0]), sourceMap(jewels[1]), { lang });
}

const socketLabel = jewel => jewel.socketIndex ? '天赋孔 #' + jewel.socketIndex : '天赋孔 ' + jewel.nodeId;

export function setupJewelComparison(container, { make, art, makeDbLink, makeTradeButton, makeCraftButton, makeWorkbenchButton, makeInlineCopyButton, localProperty, describeOnHover, hideTooltip, getLang, getUi, getItemTitle, getItemBase, pickDbUrl, openTradeSearch, canFocusNode, focusNode }) {
  let rendered;

  function render(current, reference, comparing, socketed, force = false) {
    const lang = getLang?.() ?? 'tw';
    if (!force && rendered && rendered.current === current && rendered.reference === reference && rendered.comparing === comparing && rendered.lang === lang) return;
    rendered = { current, reference, comparing, lang };
    const builds = comparing ? [current, reference] : [current];
    const jewels = socketed.slice(0, builds.length);
    const cards = [new Map(), new Map()];
    let linked;
    const layout = make('div', 'jewel-layout' + (comparing ? '' : ' jewel-single'));
    const pane = make('section', 'jewel-pane');
    const detail = make('div', 'compare-skill-content');
    pane.append(make('h3', 'compare-skill-label', '全部宝珠词条'), detail);

    function clearHighlights() {
      if (!linked) return;
      for (const card of linked.cards) card.classList.remove(linked.style);
      linked = null;
    }

    function valueButton(text, label, groups, difference = false) {
      const visible = new Set(groups.flatMap((entries, side) => entries.map(source => cards[side].get(source.node.id))).filter(Boolean));
      if (!visible.size) return make('span', '', text);
      const button = make('button', 'stat-value' + (difference ? ' skill-difference-trigger' : ''), text);
      button.type = 'button';
      button.setAttribute('aria-label', label + ' ' + text);
      describeOnHover(button, {
        title: label,
        sections: groups.flatMap((entries, side) => entries.length ? [{
          title: sides[side],
          entries: entries.map(({ node: { id, jewel }, text }) => ({
            label: getItemTitle ? getItemTitle(jewel.item) : jewelName(jewel.item), value: socketLabel(jewel), note: text, highlightTarget: cards[side].get(id),
            onHighlight: clearHighlights,
          })),
        }] : []),
      });
      const show = () => {
        clearHighlights();
        linked = { button, cards: visible, style: difference ? 'is-jewel-difference' : 'is-jewel-source' };
        for (const card of visible) card.classList.add(linked.style);
      };
      const stop = () => { if (linked?.button === button) clearHighlights(); };
      button.addEventListener('pointerenter', event => { if (event.pointerType !== 'touch') show(); });
      button.addEventListener('pointerleave', stop);
      button.addEventListener('focus', show);
      button.addEventListener('blur', stop);
      return button;
    }

    function renderSummary() {
      const effects = jewelBenefitRows(jewels, lang);
      if (!effects.length) {
        const message = jewels.some(list => list?.length) ? 'PoB2 未返回已镶嵌宝珠的词条。' : '镶嵌宝珠后显示词条总览。';
        detail.replaceChildren(make('p', 'compare-skill-empty', message));
        return;
      }
      const table = make('table', 'skill-value-table jewel-value-table');
      const heading = table.createTHead().insertRow();
      for (const label of comparing ? ['词条', ...sides, '差值'] : ['词条', '收益']) {
        const cell = make('th', '', label);
        cell.scope = 'col';
        heading.append(cell);
      }
      const body = table.createTBody();
      for (const effect of effects) {
        const row = body.insertRow();
        const title = make('th', '', effect.name);
        title.scope = 'row';
        row.append(title);
        const values = benefitDisplay(effect);
        for (const side of builds.keys()) {
          const groups = effect.sources.map((entries, index) => index === side ? entries : []);
          row.insertCell().append(valueButton(jewels[side] ? values.sides[side] : '—', effect.name + ' · ' + sides[side], groups));
        }
        if (comparing) {
          row.insertCell().append(jewels.every(Boolean)
            ? valueButton(values.delta, effect.name + ' · 差值', effect.sources, !values.equal)
            : make('span', '', '—'));
        }
      }
      detail.replaceChildren(table);
    }

    function makeCard(jewel, side) {
      const { item } = jewel;
      const ui = getUi?.();
      const card = make('article', 'jewel-card');
      card.dataset.rarity = item.rarity ?? '';
      const name = getItemTitle ? getItemTitle(item) : jewelName(item);
      const base = getItemBase ? getItemBase(item) : baseName(item);
      const rLabel = ui?.rarity?.[item.rarity] ?? rarityNames[item.rarity];
      const head = make('div', 'jewel-head');
      const icon = make('span', 'jewel-icon');
      icon.setAttribute('aria-hidden', 'true');
      icon.append(art(jewelIconNames(item), 'gear-art', '珠'));
      const labelCol = make('div', 'jewel-name');
      const enTitle = item.names?.en || item.title || item.name || item.baseName || '';
      const enBase = item.bases?.en || item.baseName || '';
      const copyEnText = item.rarity === 'UNIQUE' ? (enTitle || enBase) : (enBase || enTitle);
      const titleRow = make('div', 'jewel-title-wrap name-copy-wrap');
      const picker = make('button', 'jewel-picker');
      picker.type = 'button';
      const nameStrong = make('strong', '', name);
      if (enTitle && enTitle !== name) nameStrong.dataset.enOriginal = enTitle;
      picker.append(nameStrong);
      const inlineCopy = copyEnText && makeInlineCopyButton ? makeInlineCopyButton(copyEnText) : null;
      titleRow.append(picker, ...(inlineCopy ? [inlineCopy] : []));
      const baseSmall = make('small', '', [rLabel, base].filter(Boolean).join(' · '));
      if (enBase && enBase !== base) baseSmall.dataset.enOriginal = enBase;
      labelCol.append(titleRow, baseSmall);
      head.append(icon, labelCol);
      const affixCounts = !item.affixData?.isUnique && (item.affixData?.prefixCount || item.affixData?.suffixCount)
        ? `${item.affixData.prefixCount}${ui?.prefixShort ?? '前'} ${item.affixData.suffixCount}${ui?.suffixShort ?? '后'}` : '';
      const dbUrl = pickDbUrl ? pickDbUrl(item.affixData?.dbUrls, item.affixData?.dbUrl) : item.affixData?.dbUrl;
      const dbLabel = `${ui?.viewOnDb ?? '在流放编年史查看'} ${item.rarity === 'UNIQUE' ? name : (base || name)}`;
      describeOnHover(picker, {
        title: name,
        titleEn: enTitle,
        copyEnText,
        subtitleParts: [
          rLabel,
          base ? { text: base, en: enBase } : null,
          affixCounts,
          item.corrupted ? (ui?.corrupted ?? '已腐化') : null,
        ],
        properties: [socketLabel(jewel), ...(item.properties ?? []).map(line => localProperty ? localProperty(line, item.runeNames) : line)],
        mods: jewelMods(item),
        affixData: item.affixData,
        dbUrls: item.affixData?.dbUrls,
        dbUrl,
        dbLabel,
        tradeItem: item,
        tradeSide: side === 1 ? 'reference' : 'current',
        tradeSlotKey: 'Jewel ' + jewel.nodeId,
      });
      const actions = make('div', 'jewel-actions');
      const location = make('button', 'jewel-socket', '定位' + socketLabel(jewel));
      location.type = 'button';
      location.disabled = !canFocusNode(jewel.nodeId, side);
      if (location.disabled) {
        location.textContent = socketLabel(jewel);
        location.title = '此天赋孔缺少可用坐标';
      }
      location.addEventListener('click', () => {
        hideTooltip();
        focusNode(jewel.nodeId, side);
      });
      actions.append(location);
      if (makeTradeButton) {
        const tradeBtn = makeTradeButton(item, side === 1 ? 'reference' : 'current', 'Jewel ' + jewel.nodeId, ui?.tradeShort ?? '市集');
        if (tradeBtn) actions.append(tradeBtn);
      } else if (openTradeSearch) {
        const tradeBtn = make('button', 'db-link db-link-labeled trade-link', ui?.tradeShort ?? '市集');
        tradeBtn.type = 'button';
        tradeBtn.title = ui?.tradeTip ?? '在官方市集搜索';
        tradeBtn.addEventListener('click', () => {
          hideTooltip();
          openTradeSearch(item, side === 1 ? 'reference' : 'current', 'Jewel ' + jewel.nodeId);
        });
        actions.append(tradeBtn);
      }
      const dbLink = makeDbLink?.(dbUrl, dbLabel, ui?.dbShort ?? '編年史');
      if (dbLink) actions.append(dbLink);
      const craftBtn = makeCraftButton?.(item, ui?.craftShort ?? '制作');
      if (craftBtn) actions.append(craftBtn);
      const wbBtn = makeWorkbenchButton?.(item, side === 1 ? 'reference' : 'current', 'Jewel ' + jewel.nodeId, ui?.workbenchShort ?? '试穿');
      if (wbBtn) actions.append(wbBtn);
      card.append(head);
      const { stats, translated } = jewelModsByLang(item, lang);
      if (translated.length) {
        const mods = make('div', 'jewel-card-mods');
        translated.forEach((line, i) => {
          const stat = make('div', '', line);
          if (stats[i] !== line) stat.dataset.enOriginal = stats[i];
          mods.append(stat);
        });
        card.append(mods);
      }
      card.append(actions);
      cards[side].set(jewel.nodeId, card);
      return card;
    }

    const columns = builds.map((build, side) => {
      const list = jewels[side];
      const section = make('section', 'jewel-side');
      section.append(make('h3', 'compare-skill-label', sides[side] + (list ? ' · ' + list.length + ' 颗' : '')));
      const cards = make('div', 'jewel-list');
      if (list?.length) cards.append(...list.map(jewel => makeCard(jewel, side)));
      else cards.append(make('p', 'compare-skill-empty', build ? list ? '天赋盘尚未镶嵌宝珠。' : 'PoB2 未返回宝珠孔位数据。' : '导入参照配装后显示宝珠。'));
      section.append(cards);
      return section;
    });
    layout.append(columns[0], pane);
    if (comparing) layout.append(columns[1]);
    container.replaceChildren(layout);
    renderSummary();
  }

  return { render };
}
