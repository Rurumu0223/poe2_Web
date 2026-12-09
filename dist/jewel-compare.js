import { passiveEffectName, passiveText, treeVersion } from './passive-data.js';
import { alignGems as alignEntries } from './skill-compare.js';

const rarities = ['UNIQUE', 'RARE', 'MAGIC', 'NORMAL'];
const rarityNames = { UNIQUE: '独特', RARE: '稀有', MAGIC: '魔法', NORMAL: '普通' };
const sides = ['当前', '参照'];
const normal = value => (value ?? '').trim().toLowerCase();
const jewelName = item => item.titleZh || item.title || item.nameZh || item.name || item.baseNameZh || item.baseName || '宝珠';
const baseName = item => item.baseNameZh || item.baseName;
const uniqueName = item => normal(item.title || item.titleZh || item.name || item.nameZh);
const number = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 3, signDisplay: 'exceptZero' });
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

function modifier(text) {
  const line = cleanMod(text);
  if (!line) return null;
  const values = [...line.matchAll(/(?<![\w.])[-+]?\d+(?:\.\d+)?%?(?![\w.])/g)];
  const entry = values[0];
  if (values.length !== 1 || !/(?:%|^[+-])/.test(entry[0])) {
    return { key: normal(line), label: line, line, value: null };
  }
  const { 0: token, index } = entry;
  const unit = token.endsWith('%') ? '%' : '';
  const prefix = line.slice(0, index).trim();
  let suffix = line.slice(index + token.length).trim();
  let value = Number(token.replace('%', ''));
  if (/^reduced\b/i.test(suffix)) {
    suffix = suffix.replace(/^reduced\b/i, 'increased');
    value *= -1;
  }
  const label = [prefix, suffix].filter(Boolean).join(' ');
  return { key: normal(label) + ':' + unit, label: passiveEffectName(label), line, value, unit };
}

export function jewelModifierRows(current, reference) {
  const mods = [current, reference].map(jewel => (jewel?.item.mods ?? []).map(modifier).filter(Boolean));
  return alignEntries(...mods, entry => entry.key, (left, right) => Number(left.line === right.line))
    .map(([left, right]) => {
      const entry = left ?? right;
      const numeric = entry.value !== null;
      const known = [left, right].map(mod => mod && (numeric ? number.format(mod.value) + mod.unit : '有'));
      const delta = numeric ? number.format((left?.value ?? 0) - (right?.value ?? 0)) + entry.unit
        : left && right ? '＝' : '≠';
      return { label: entry.label, sides: known, sources: [left?.line, right?.line], delta, differs: !(left && right) || left.value !== right.value };
    });
}

function counterpart(jewel, other, matchingTree) {
  if (jewel.item.rarity === 'UNIQUE') {
    const same = other.find(candidate => candidate.item.rarity === 'UNIQUE' && uniqueName(candidate.item) === uniqueName(jewel.item));
    if (same) return same;
  }
  return (matchingTree ? other.find(candidate => candidate.nodeId === jewel.nodeId) : null)
    ?? other.find(candidate => candidate.item.rarity === jewel.item.rarity &&
      normal(candidate.item.baseName || candidate.item.baseNameZh) === normal(jewel.item.baseName || jewel.item.baseNameZh))
    ?? (other.length === 1 ? other[0] : null);
}

const socketLabel = jewel => jewel.socketIndex ? '天赋孔 #' + jewel.socketIndex : '天赋孔 ' + jewel.nodeId;

export function setupJewelComparison(container, { make, art, describeOnHover, hideTooltip, canFocusNode, focusNode }) {
  let rendered;

  function render(current, reference, comparing) {
    if (rendered && rendered.current === current && rendered.reference === reference && rendered.comparing === comparing) return;
    rendered = { current, reference, comparing };
    const builds = comparing ? [current, reference] : [current];
    const jewels = builds.map(socketedJewels);
    const version = treeVersion(current?.tree);
    const matchingTree = Boolean(version && version === treeVersion(reference?.tree));
    const selected = [null, null];
    const cards = [new Map(), new Map()];
    let linked;
    const layout = make('div', 'jewel-layout' + (comparing ? '' : ' jewel-single'));
    const pane = make('section', 'jewel-pane');
    const detail = make('div', 'compare-skill-content');
    detail.id = 'jewel-comparison-detail';
    pane.append(make('h3', 'compare-skill-label', '词条明细'), detail);

    function clearHighlights() {
      if (!linked) return;
      for (const card of linked.cards) card.classList.remove(linked.style);
      linked = null;
    }

    function valueButton(text, label, sourceSides, mods, difference = false) {
      const visible = sourceSides.map(side => cards[side].get(selected[side]?.nodeId)?.card).filter(Boolean);
      if (!visible.length) return make('span', '', text);
      const button = make('button', 'stat-value' + (difference ? ' skill-difference-trigger' : ''), text);
      button.type = 'button';
      button.setAttribute('aria-label', label + ' ' + text);
      describeOnHover(button, {
        title: label,
        properties: sourceSides.map(side => sides[side] + ' · ' + jewelName(selected[side].item) + ' · ' + socketLabel(selected[side])),
        mods,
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

    function renderDetail() {
      clearHighlights();
      if (!selected.some(Boolean)) {
        const message = jewels.some(list => list?.length) ? '点击宝珠查看词条。' : '镶嵌的宝珠会在这里显示词条。';
        detail.replaceChildren(make('p', 'compare-skill-empty', message));
        return;
      }
      const effects = jewelModifierRows(...selected);
      const known = reference && selected.every((jewel, side) => jewel || jewels[side]?.length === 0);
      if (!effects.length) {
        detail.replaceChildren(make('p', 'compare-skill-empty', 'PoB2 未返回所选宝珠的词条。'));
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
        const title = make('th', '', effect.label);
        title.scope = 'row';
        row.append(title);
        const contributing = [];
        for (const side of builds.keys()) {
          const raw = effect.sources[side];
          const text = effect.sides[side] ?? '—';
          if (raw) contributing.push(side);
          row.insertCell().append(raw
            ? valueButton(text, sides[side] + '词条来源', [side], [raw])
            : make('span', '', text));
        }
        if (comparing) {
          const cell = row.insertCell();
          const raw = contributing.map(side => sides[side] + ' · ' + effect.sources[side]);
          cell.append(known
            ? valueButton(effect.delta, '词条差异', contributing, raw, effect.differs)
            : make('span', '', '—'));
        }
      }
      detail.replaceChildren(table);
    }

    function select(jewel, side) {
      const first = !selected.some(Boolean);
      selected[side] = selected[side] === jewel ? null : jewel;
      if (first && comparing) selected[1 - side] = counterpart(jewel, jewels[1 - side] ?? [], matchingTree) ?? null;
      for (const [index, entries] of cards.entries()) {
        for (const [id, { card, picker }] of entries) {
          const checked = selected[index]?.nodeId === id;
          picker.setAttribute('aria-pressed', String(checked));
          card.classList.toggle('is-selected', checked);
        }
      }
      hideTooltip();
      renderDetail();
    }

    function makeCard(jewel, side) {
      const { item } = jewel;
      const card = make('article', 'jewel-card');
      card.dataset.rarity = item.rarity ?? '';
      const name = jewelName(item);
      const picker = make('button', 'jewel-picker');
      picker.type = 'button';
      picker.setAttribute('aria-pressed', 'false');
      picker.setAttribute('aria-controls', detail.id);
      const icon = make('span', 'jewel-icon');
      icon.setAttribute('aria-hidden', 'true');
      icon.append(art(item.rarity === 'UNIQUE' ? [item.title, item.baseName] : [item.baseName], 'gear-art', '珠'));
      const label = make('span', 'jewel-name');
      label.append(make('strong', '', name), make('small', '', [rarityNames[item.rarity], baseName(item)].filter(Boolean).join(' · ')));
      picker.append(icon, label);
      describeOnHover(picker, {
        title: name,
        subtitle: [rarityNames[item.rarity], baseName(item), item.corrupted ? '已腐化' : null].filter(Boolean).join(' · '),
        properties: [socketLabel(jewel), ...(item.properties ?? [])],
        mods: (item.mods ?? []).map(cleanMod).filter(Boolean),
      }, { pinOnClick: false });
      picker.addEventListener('click', () => select(jewel, side));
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
      card.append(picker, location);
      cards[side].set(jewel.nodeId, { card, picker });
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
    renderDetail();
  }

  return { render };
}
