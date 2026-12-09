import { gemIconNames, groupActiveGems, groupWeaponPresentation, renderSkillComparison } from './skill-compare.js';

const $ = id => document.getElementById(id);
const make = (tag, className, content) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (content != null) node.textContent = content;
  return node;
};
const number = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 1 });
const signedNumber = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 1, signDisplay: 'exceptZero' });
const display = value => Number.isFinite(value) ? number.format(value) : '—';
const tooltip = $('tooltip');
const dialog = $('import-dialog');
let build;
let reference;
let referenceSlot;
let referenceRequest;
let weaponSet = 1;
let referenceWeaponSet = 1;
let comparing = false;
let tiledSkills = false;
let renderedSkillTiles;
let importRole = 'current';
let pinned = null;
let highlightedGear;

async function api(path, options) {
  const response = await fetch(path, options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? '本机服务暂时不可用。');
  return data;
}

function notice(message) {
  $('notice').textContent = message;
  $('notice').hidden = !message;
}

function placeTooltip(x, y, alignLeft = false) {
  const margin = 10;
  const box = tooltip.getBoundingClientRect();
  const left = alignLeft ? x - box.width - 13 : x + 13;
  tooltip.style.left = Math.max(margin, Math.min(left, innerWidth - box.width - margin)) + 'px';
  const top = y + 15 + box.height < innerHeight ? y + 15 : y - box.height - 12;
  tooltip.style.top = Math.max(margin, Math.min(top, innerHeight - box.height - margin)) + 'px';
}

function highlightGear(tile) {
  highlightedGear?.classList.remove('source-highlight');
  highlightedGear = tile;
  highlightedGear?.classList.add('source-highlight');
}

function linkGearSource(row, entry, equipmentPanel) {
  if (!pinned || !equipmentPanel || !entry.slotKey || entry.itemId == null) return;
  const tile = [...equipmentPanel.querySelectorAll('.gear-tile[data-item-id]')].find(element =>
    element.dataset.slotKey === entry.slotKey && element.dataset.itemId === String(entry.itemId));
  if (!tile) return;
  row.classList.add('tooltip-gear-source');
  row.addEventListener('pointerenter', () => highlightGear(tile));
  row.addEventListener('pointerleave', () => highlightGear());
}

function showTooltip(details, x, y) {
  highlightGear();
  tooltip.classList.toggle('stat-tooltip', Boolean(details.sections));
  tooltip.classList.toggle('scrollable', Boolean(details.sections && pinned));
  tooltip.replaceChildren(make('h3', '', details.title));
  if (details.subtitle) tooltip.append(make('p', 'detail', details.subtitle));
  for (const [key, lines] of [['properties', details.properties], ['mods', details.mods]]) {
    if (!lines?.length) continue;
    tooltip.append(make('hr'));
    for (const line of lines) tooltip.append(make('p', key, line));
  }
  for (const section of details.sections ?? []) {
    const group = make('section', 'tooltip-section');
    group.append(make('h4', '', section.title));
    for (const entry of section.entries) {
      const row = make('div', 'tooltip-source');
      row.append(make('span', '', entry.label));
      if (entry.value) row.append(make('strong', '', entry.value));
      if (entry.note) row.append(make('small', '', entry.note));
      linkGearSource(row, entry, details.equipmentPanel);
      group.append(row);
    }
    tooltip.append(group);
  }
  tooltip.hidden = false;
  tooltip.scrollTop = 0;
  placeTooltip(x, y, details.alignLeft);
}

function hideTooltip() {
  highlightGear();
  pinned = null;
  tooltip.hidden = true;
}

function describeOnHover(button, details) {
  const locate = () => {
    const box = button.getBoundingClientRect();
    showTooltip(details, details.alignLeft ? box.left : box.right, box.top);
  };
  button.addEventListener('pointerenter', event => {
    if (event.pointerType !== 'touch' && !pinned) showTooltip(details, event.clientX, event.clientY);
  });
  button.addEventListener('pointermove', event => {
    if (!pinned && !tooltip.hidden) placeTooltip(event.clientX, event.clientY, details.alignLeft);
  });
  button.addEventListener('pointerleave', () => { if (!pinned) hideTooltip(); });
  button.addEventListener('focus', () => { if (!pinned) locate(); });
  button.addEventListener('blur', () => { if (pinned !== button) hideTooltip(); });
  button.addEventListener('click', event => {
    event.stopPropagation();
    if (pinned === button) hideTooltip();
    else {
      pinned = button;
      locate();
    }
  });
}

function art(names, className, fallback) {
  const container = make('span', className);
  const glyph = make('span', 'gear-glyph', fallback);
  container.append(glyph);
  const candidates = [...new Set(names.filter(Boolean))];
  if (!candidates.length) return container;
  const image = make('img');
  image.alt = '';
  image.decoding = 'async';
  image.hidden = true;
  let at = 0;
  const next = () => {
    if (at >= candidates.length) return image.remove();
    image.src = '/api/icon?name=' + encodeURIComponent(candidates[at++]);
  };
  image.addEventListener('load', () => { glyph.hidden = true; image.hidden = false; });
  image.addEventListener('error', next);
  container.append(image);
  next();
  return container;
}

const gearSlots = [
  ['Weapon 1', '主手', 'mainhand'], ['Weapon 2', '副手', 'offhand'],
  ['Helmet', '头盔', 'helmet'], ['Body Armour', '胸甲', 'body'],
  ['Amulet', '项链', 'amulet'], ['Ring 1', '戒指 I', 'ring1'],
  ['Ring 2', '戒指 II', 'ring2'], ['Belt', '腰带', 'belt'],
  ['Gloves', '手套', 'gloves'], ['Boots', '鞋履', 'boots'],
];
const rarity = { RARE: '稀有', UNIQUE: '传奇', MAGIC: '魔法', NORMAL: '普通' };
const propertyLabels = { Quality: '品质', 'Item Level': '物品等级', LevelReq: '需求等级', Armour: '护甲', Armor: '护甲', Evasion: '闪避', 'Energy Shield': '能量护盾', Spirit: '精魂', Sockets: '插槽', 'Physical Damage': '物理伤害', 'Critical Strike Chance': '暴击率', 'Attacks per Second': '每秒攻击次数', 'Block Chance': '格挡率' };

function localProperty(line) {
  const index = line.indexOf(':');
  const name = line.slice(0, index);
  return propertyLabels[name] ? propertyLabels[name] + ' ' + line.slice(index + 1).trim() : line;
}

function makeGear(item, label, area, slotKey) {
  const tile = make('button', 'gear-tile ' + area);
  tile.type = 'button';
  if (!item) {
    tile.disabled = true;
    tile.classList.add('empty');
    tile.append(art([], 'gear-art', '◇'), make('span', 'gear-label', label));
    return tile;
  }
  const name = item.titleZh || item.title || item.nameZh || item.name;
  const base = item.baseNameZh || item.baseName;
  const iconNames = item.rarity === 'UNIQUE' ? [item.title, item.baseName] : [item.baseName, item.name];
  tile.dataset.rarity = item.rarity;
  tile.dataset.slotKey = slotKey;
  tile.dataset.itemId = item.id;
  tile.setAttribute('aria-label', label + ' · ' + name);
  tile.append(art(iconNames, 'gear-art', label.slice(0, 1)), make('span', 'gear-label', label));
  describeOnHover(tile, {
    title: name,
    subtitle: [rarity[item.rarity], base, item.corrupted ? '已腐化' : ''].filter(Boolean).join(' · '),
    properties: item.properties.map(localProperty),
    mods: item.mods,
  });
  return tile;
}

function renderEquipment(data = build, isReference = false) {
  hideTooltip();
  const set = isReference ? referenceWeaponSet : weaponSet;
  const slots = new Map(data.equipment.slots.map(slot => [slot.name, slot]));
  const items = new Map(data.equipment.items.map(item => [item.id, item]));
  const gear = gearSlots.map(([name, label, area]) => {
    const lookup = name.startsWith('Weapon ') && set === 2 ? name + ' Swap' : name;
    return makeGear(items.get(slots.get(lookup)?.selItemId), label, area, lookup);
  });
  $(isReference ? 'reference-grid' : 'gear-grid').replaceChildren(...gear);
  const extras = [...slots.values()].filter(slot => slot.isFlask || /^Charm \d+$/i.test(slot.name));
  const supplementary = extras.map(slot => makeGear(items.get(slot.selItemId),
    slot.name.replace(/^Flask /i, '药剂 ').replace(/^Charm /i, '护符 '), '', slot.name));
  $(isReference ? 'reference-accessories' : 'accessories').replaceChildren(...supplementary);
  const prefix = isReference ? 'ref-' : '';
  for (const [id, index] of [['set-one', 1], ['set-two', 2]]) {
    $(prefix + id).classList.toggle('active', set === index);
    $(prefix + id).setAttribute('aria-pressed', String(set === index));
  }
}

const attributes = [['力量', 'Str'], ['敏捷', 'Dex'], ['智慧', 'Int']];
const statGroups = [
  ['基础属性', [['生命', 'Life'], ['能量护盾', 'EnergyShield'], ['魔力', 'Mana'], ['精魂', 'Spirit']]],
  ['防御', [['护甲', 'Armour'], ['格挡率', 'EffectiveBlockChance', true], ['有效生命池', 'TotalEHP']]],
  ['抗性', [['火焰', 'FireResist', true], ['冰冷', 'ColdResist', true], ['闪电', 'LightningResist', true], ['混沌', 'ChaosResist', true]]],
  ['伤害', [['当前技能每秒伤害', 'CombinedDPS']]],
];

function statValue(value, percent) {
  return display(value) + (percent && Number.isFinite(value) ? '%' : '');
}

function sourceValue(entry) {
  const value = entry.number;
  if (!Number.isFinite(value)) return entry.text ?? '';
  const signed = signedNumber.format(value);
  if (entry.kind === 'points') return signed + ' 个百分点';
  if (entry.kind === 'cap') return signed + '% 上限';
  if (entry.kind === 'increased' || entry.kind === 'more') {
    const label = value < 0 ? '降低 ' : '提高 ';
    return (entry.kind === 'more' ? '额外' : '') + label + display(Math.abs(value)) + '%';
  }
  return signed;
}

function sourceTotals(entries) {
  const totals = new Map();
  const multipliers = [];
  for (const entry of entries) {
    if (!Number.isFinite(entry.number)) continue;
    if (entry.kind === 'more') multipliers.push(sourceValue(entry));
    else totals.set(entry.kind, (totals.get(entry.kind) ?? 0) + entry.number);
  }
  return [...totals].map(([kind, number]) => sourceValue({ kind, number })).concat(multipliers).join(' · ');
}

function sourceFormula(line) {
  const phrases = {
    'base': '基础值', 'increased/reduced': '提高与降低', 'more/less': '额外倍率',
    'average hit': '平均击中伤害', 'cast rate': '施法速率', 'attack rate': '攻击速率',
    'total average number of hits you can take': '平均可承受击中次数',
    'total incoming damage': '每次计入的来袭伤害', 'total damage you can take': '有效生命池',
  };
  return line.replace(/\(([^()]+)\)/g, (whole, word) => phrases[word] ? '（' + phrases[word] + '）' : whole)
    .replace(/^Base:/i, '基础值 ').replace(/^Min:/i, '下限 ').replace(/^Max:/i, '上限 ').replace(/^Total:/i, '合计 ');
}

function statButton(data, label, key, percent, isReference = false) {
  const value = data?.summary.coreStats?.[key];
  const text = statValue(value, percent);
  if (!Number.isFinite(value)) return document.createTextNode(text);
  const side = isReference ? '参照配装' : '当前配装';
  const button = make('button', 'stat-value' + (percent && value < 0 ? ' negative' : ''), text);
  button.type = 'button';
  button.setAttribute('aria-label', side + ' ' + label + ' ' + text + '，查看来源');
  const source = data.statSources?.stats[key];
  const sections = [];
  const makeEntry = entry => ({
    label: [entry.slot, entry.label].filter(Boolean).join(' · '),
    value: sourceValue(entry),
    note: Number.isFinite(entry.applied) && entry.applied !== entry.number ? '计入倍率后 ' + display(entry.applied) : entry.detail,
    slotKey: entry.slotKey,
    itemId: entry.itemId,
  });
  if (source) {
    const totals = sourceTotals(source.equipment);
    if (source.equipment.length) {
      sections.push({ title: totals ? '装备小计 · ' + totals : '装备来源', entries: source.equipment.map(makeEntry) });
    } else if (source.related?.length) {
      const gear = new Map();
      for (const entry of source.related) {
        const label = [entry.slot, entry.label].filter(Boolean).join(' · ');
        const identity = entry.slotKey ?? label;
        if (!gear.has(identity)) gear.set(identity, { label, slotKey: entry.slotKey, itemId: entry.itemId, factors: new Set() });
        gear.get(identity).factors.add(entry.factor + ' ' + sourceValue(entry));
      }
      sections.push({
        title: '已追溯到的相关装备',
        entries: [...gear.values()].map(({ factors, ...entry }) => ({ ...entry, note: [...factors].join(' · ') })),
      });
    } else if (key === 'CombinedDPS' || key === 'TotalEHP') {
      sections.push({ title: '装备来源', entries: [{ label: '引擎未列出可单独归因的装备。' }] });
    }
    const tree = sourceTotals(source.tree);
    if (tree) sections.push({ title: '天赋小计', entries: [{ label: '已生效的天赋', value: tree }] });
    if (source.other.length) sections.push({ title: '其他来源', entries: source.other.map(makeEntry) });
    if (source.formula.length) {
      sections.push({ title: '引擎计算', entries: source.formula.map(line => ({ label: sourceFormula(line) })) });
    }
    if (key === 'CombinedDPS' && data.slotGate?.required) {
      sections.push({ title: '计算限制', entries: [{ label: '当前面板有核心机制未计入伤害。' }] });
    }
    if (!sections.length) sections.push({ title: '引擎计算', entries: [{ label: '本项为 ' + text + '。' }] });
  } else {
    sections.push({ title: '来源', entries: [{ label: '本次引擎未返回来源明细。' }] });
  }
  const set = data.statSources?.weaponSet;
  describeOnHover(button, {
    title: label + ' · ' + text,
    subtitle: side + (set ? ' · 按武器组 ' + (set === 2 ? 'II' : 'I') + ' 计算' : ''),
    sections,
    equipmentPanel: isReference ? $('reference-panel') : $('gear-grid').closest('.gear-panel'),
    alignLeft: isReference,
  });
  return button;
}

function mainSkill(data) {
  const group = data?.skills.groups?.find(group => group.isMain);
  return group?.displayLabelZh || group?.displayLabel;
}

function renderComparisonStats() {
  const currentStats = build.summary.coreStats ?? {};
  const referenceStats = reference?.summary.coreStats ?? {};
  const table = make('table', 'comparison-stats');
  table.setAttribute('aria-label', '当前和参照配装的角色属性');
  const headings = table.createTHead().insertRow();
  for (const label of ['属性', '当前', '参照', '差值']) {
    const header = make('th', '', label);
    header.scope = 'col';
    headings.append(header);
  }
  const currentSkill = mainSkill(build);
  const referenceSkill = mainSkill(reference);
  const sameSkill = Boolean(currentSkill && currentSkill === referenceSkill);
  const limited = build.slotGate?.required || reference?.slotGate?.required;
  for (const [index, [title, rows]] of statGroups.entries()) {
    const body = table.createTBody();
    const heading = make('th', 'stat-group-title', title);
    heading.scope = 'rowgroup';
    heading.colSpan = 4;
    body.insertRow().append(heading);
    for (const [label, key, percent] of index === 0 ? [...attributes, ...rows] : rows) {
      const current = currentStats[key];
      const other = referenceStats[key];
      const row = body.insertRow();
      const name = make('th', '', key === 'CombinedDPS' ? '技能每秒伤害' : label);
      name.scope = 'row';
      const canCompare = Number.isFinite(current) && Number.isFinite(other) &&
        (key !== 'CombinedDPS' || (sameSkill && !limited));
      const delta = canCompare ? current - other : null;
      const difference = make('td', delta > 0 ? 'stat-higher' : delta < 0 ? 'stat-lower' : 'stat-neutral',
        canCompare ? signedNumber.format(delta) + (percent ? ' 点' : '') : '—');
      if (percent && canCompare) difference.title = '百分点';
      const currentCell = make('td');
      const referenceCell = make('td');
      currentCell.append(statButton(build, name.textContent, key, percent));
      referenceCell.append(statButton(reference, name.textContent, key, percent, true));
      row.append(name, currentCell, referenceCell, difference);
    }
  }
  $('stats').replaceChildren(table);
  $('stat-context').textContent = '差值为当前减参照，百分比属性以百分点计';
  const warnings = [];
  if (build.slotGate?.required) warnings.push('当前配装有核心机制未计入 PoB2 计算。');
  if (reference?.slotGate?.required) warnings.push('参照配装有核心机制未计入 PoB2 计算。');
  if (reference && !sameSkill) {
    warnings.push('当前主技能为' + (currentSkill ?? '未识别') + '，参照主技能为' + (referenceSkill ?? '未识别') + '。');
  }
  if (reference && (limited || !sameSkill)) warnings.push('伤害栏显示各自的面板值。');
  $('model-limit').hidden = warnings.length === 0;
  $('model-limit').textContent = warnings.join('');
}

function renderStats() {
  if (comparing) return renderComparisonStats();
  $('stats').replaceChildren(...statGroups.map(([title, rows], index) => {
    const group = make('section', 'stats-section');
    group.append(make('h3', '', title));
    if (index === 0) {
      const row = make('div', 'stat-row');
      const values = make('strong');
      for (const [i, [label, key]] of attributes.entries()) {
        if (i) values.append(' / ');
        values.append(statButton(build, label, key));
      }
      row.append(make('span', '', '力量 / 敏捷 / 智慧'), values);
      group.append(row);
    }
    for (const [label, key, percent] of rows) {
      const row = make('div', 'stat-row');
      const numeric = make('strong');
      numeric.append(statButton(build, label, key, percent));
      row.append(make('span', '', label), numeric);
      group.append(row);
    }
    return group;
  }));
  const selected = mainSkill(build);
  $('stat-context').textContent = selected ? '本机 PoB2 · ' + selected : '本机 PoB2 计算';
  const blocked = build.slotGate?.required;
  $('model-limit').hidden = !blocked;
  $('model-limit').textContent = blocked ? 'PoB2 检测到未计入计算的核心机制。面板仅显示引擎已模拟的结果。' : '';
}

function renderSkillCards(data, container, { tiled = false } = {}) {
  const allGroups = data?.skills?.groups ?? [];
  const groups = tiled ? allGroups.filter(group => group.gems?.length || group.skills?.length) : allGroups;
  const bindings = new Map((data?.skills?.skillWeaponSets ?? []).map(binding => [binding.index, binding]));
  if (tiled && !groups.length) {
    container.replaceChildren(make('p', 'skill-tiles-empty', data ? '没有可展示的技能。' : '导入参照配装后显示技能石。'));
    return 0;
  }
  container.replaceChildren(...groups.map(group => {
    const binding = bindings.get(group.index);
    const active = tiled ? groupActiveGems(group, binding) : null;
    let label = group.displayLabelZh || group.displayLabel;
    if (active && !group.label && [...active.values()].some(entry => entry.copies > 1)) {
      const names = [...active.keys()].map(gem => gem.nameZh || gem.nameSpec || gem.name).filter(Boolean);
      label = [...new Set(names)].join('、') || label;
    }
    const name = (tiled ? passiveText(label) : label) || '技能组 ' + group.index;
    const row = make('article', 'skill-card' + (group.isMain ? ' is-main' : ''));
    const heading = make('div', 'skill-heading');
    heading.append(make('h3', '', name));
    if (group.isMain) heading.append(make('span', 'skill-state', '面板主技能'));
    else if (group.enabled === false) heading.append(make('span', 'skill-state muted', '已关闭'));
    row.append(heading);
    if (tiled) {
      const weapon = groupWeaponPresentation(group, binding);
      row.dataset.weaponSet = weapon.tone;
      row.append(make('span', 'skill-tiles-weapon', weapon.label));
    }
    const gems = make('div', 'gem-row');
    for (const gem of group.gems ?? []) {
      const entry = active?.get(gem);
      if (active && !gem.support && !entry) continue;
      const label = gem.nameZh || gem.nameSpec || gem.name || name;
      const button = make('button', 'gem' + (gem.support ? '' : ' is-active') + (gem.enabled === false ? ' muted' : ''));
      button.type = 'button';
      button.setAttribute('aria-label', label);
      button.append(art(gemIconNames(gem, group.displayLabel), 'gear-art', gem.support ? '辅' : '技'));
      const copies = entry?.copies > 1 ? entry.copies : null;
      if (copies) button.append(make('small', 'gem-count', '×' + copies));
      describeOnHover(button, {
        title: label,
        subtitle: gem.support ? '辅助技能' : '主动技能',
        properties: ['等级 ' + display(gem.level), '品质 ' + display(gem.quality) + '%',
          gem.reqLevel ? '需求等级 ' + gem.reqLevel : '', gem.enabled === false ? '已关闭' : '',
          gem.fromItem ? '由装备授予' : '', copies ? 'PoB2 记录数 ' + copies : ''].filter(Boolean),
      });
      gems.append(button);
    }
    row.append(gems);
    return row;
  }));
  return groups.length;
}

function renderSkills() {
  $('skill-count').textContent = renderSkillCards(build, $('skill-grid')) + ' 组';
}

function renderSkillTiles() {
  if (renderedSkillTiles && renderedSkillTiles.current === build && renderedSkillTiles.reference === reference) return;
  for (const [id, data] of [['current', build], ['reference', reference]]) {
    const prefix = 'skill-tiles-' + id;
    const count = renderSkillCards(data, $(prefix), { tiled: true });
    $(prefix + '-count').textContent = data ? count + ' 组' : '';
  }
  renderedSkillTiles = { current: build, reference };
}

function renderSkillComparisonArea() {
  renderSkillComparison($('skill-comparison-grid'), build, reference, { make, art, describeOnHover });
  if (tiledSkills) renderSkillTiles();
}

function showSkillView(tiled) {
  tiledSkills = tiled;
  hideTooltip();
  $('skill-comparison-grid').hidden = tiled;
  $('skill-tiles').hidden = !tiled;
  $('skill-comparison-hint').textContent = tiled ? '悬停宝石查看等级和品质' : '点击技能查看详情，悬停宝石或差值定位来源';
  for (const [id, selected] of [['skill-view-list', !tiled], ['skill-view-tiles', tiled]]) {
    $(id).classList.toggle('active', selected);
    $(id).setAttribute('aria-pressed', String(selected));
  }
  if (tiled) renderSkillTiles();
}

const canvas = $('tree-canvas');
const context = canvas.getContext('2d');
const camera = { x: 0, y: 0, zoom: 1, fit: 1, overview: false };
const atlases = new Map();
let treeNodes = [];
let treeEdges = [];
let treeAtlases = [];
let nodeMap = new Map();
let allocated = new Set();
let drag;
let frame = 0;

function passiveText(value) {
  return value?.replace(/\[[^|\]]+\|([^\]]+)\]/g, '$1').replace(/<[\w-]+>\{([^{}]*)\}/g, '$1');
}

function transform(node) {
  return [node.x * camera.zoom + camera.x, node.y * camera.zoom + camera.y];
}

function prepareEdge([from, to, orbitX, orbitY]) {
  const start = nodeMap.get(from);
  const end = nodeMap.get(to);
  const edge = { start, end, lit: allocated.has(from) && allocated.has(to) };
  if (orbitX === undefined) return edge;
  const radius = Math.hypot(start.x - orbitX, start.y - orbitY);
  if (!radius || Math.abs(radius - Math.hypot(end.x - orbitX, end.y - orbitY)) > 3) return edge;
  const angle = Math.atan2(start.y - orbitY, start.x - orbitX);
  const target = Math.atan2(end.y - orbitY, end.x - orbitX);
  const sweep = Math.atan2(Math.sin(target - angle), Math.cos(target - angle));
  edge.orbit = { x: orbitX, y: orbitY, radius, angle, sweep };
  edge.padding = radius * (1 - Math.cos(sweep / 2));
  return edge;
}

function drawEdges(width, height) {
  const inactive = new Path2D();
  const active = new Path2D();
  for (const edge of treeEdges) {
    const [x, y] = transform(edge.start);
    const [tx, ty] = transform(edge.end);
    const padding = 3 + (edge.padding ?? 0) * camera.zoom;
    if (Math.max(x, tx) < -padding || Math.max(y, ty) < -padding ||
      Math.min(x, tx) > width + padding || Math.min(y, ty) > height + padding) continue;
    const path = edge.lit ? active : inactive;
    path.moveTo(x, y);
    if (edge.orbit) {
      const { radius, angle, sweep } = edge.orbit;
      const [cx, cy] = transform(edge.orbit);
      path.arc(cx, cy, radius * camera.zoom, angle, angle + sweep, sweep < 0);
    } else {
      path.lineTo(tx, ty);
    }
  }
  context.strokeStyle = '#536368';
  context.lineWidth = Math.max(.6, Math.min(2.1, camera.zoom * 15));
  context.stroke(inactive);
  context.strokeStyle = '#e4bb69';
  context.lineWidth = Math.max(1, Math.min(3.3, camera.zoom * 23));
  context.stroke(active);
}

function nodeRadius(node) {
  const size = node.major ? 76 : node.notable ? 57 : 39;
  return Math.max(allocated.has(node.id) ? 1.8 : 1.15, Math.min(23, camera.zoom * size));
}

function drawNode(node, x, y, radius) {
  const lit = allocated.has(node.id);
  const [atlas, sx, sy, sw, sh] = node.icon ?? [];
  const image = treeAtlases[atlas];
  const showIcon = radius >= 2.35 && image?.complete && image.naturalWidth;
  context.beginPath();
  context.arc(x, y, radius, 0, Math.PI * 2);
  context.fillStyle = showIcon ? '#111a1c' : lit ? '#e6c580' : '#617376';
  context.fill();
  if (!showIcon) return;
  context.save();
  context.clip();
  context.globalAlpha = lit ? 1 : .72;
  context.drawImage(image, sx, sy, sw, sh, x - radius, y - radius, radius * 2, radius * 2);
  context.restore();
  context.lineWidth = lit ? 1.35 : .65;
  context.strokeStyle = lit ? '#f4ce82' : '#84909390';
  context.stroke();
}

function draw() {
  frame = 0;
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const ratio = devicePixelRatio || 1;
  if (!width || !height) return;
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  if (build?.tree.ascendancyStart) {
    context.beginPath();
    context.arc(camera.x, camera.y, 1470 * camera.zoom, 0, Math.PI * 2);
    context.fillStyle = '#1e292b';
    context.fill();
    context.lineWidth = 1;
    context.strokeStyle = '#3f4c46';
    context.stroke();
  }
  drawEdges(width, height);
  for (const node of treeNodes) {
    const [x, y] = transform(node);
    const radius = nodeRadius(node);
    if (x < -radius || y < -radius || x > width + radius || y > height + radius) continue;
    drawNode(node, x, y, radius);
  }
}

function drawSoon() {
  if (!frame) frame = requestAnimationFrame(draw);
}

function resetTree(overview = false) {
  camera.overview = overview;
  if (!treeNodes.length) return drawSoon();
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const xs = treeNodes.map(node => node.x);
  const ys = treeNodes.map(node => node.y);
  const bounds = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  camera.fit = Math.min((width - 24) / (bounds[1] - bounds[0]), (height - 24) / (bounds[3] - bounds[2]));
  if (camera.fit <= 0) return;
  const classStart = nodeMap.get(build.tree.classStart);
  if (overview || !classStart) {
    camera.zoom = camera.fit;
    camera.x = width / 2 - (bounds[0] + bounds[1]) * camera.zoom / 2;
    camera.y = height / 2 - (bounds[2] + bounds[3]) * camera.zoom / 2;
  } else {
    camera.zoom = Math.min(width / 3500, height / 4950);
    camera.x = width / 2 - classStart.x * camera.zoom * .35;
    camera.y = height / 2 - classStart.y * camera.zoom * .35;
  }
  hideTooltip();
  drawSoon();
}

function zoom(factor, x = canvas.clientWidth / 2, y = canvas.clientHeight / 2) {
  if (!treeNodes.length) return;
  const next = Math.max(camera.fit * .7, Math.min(.65, factor * camera.zoom));
  camera.x = x - (x - camera.x) * next / camera.zoom;
  camera.y = y - (y - camera.y) * next / camera.zoom;
  camera.zoom = next;
  hideTooltip();
  drawSoon();
}

function renderTree() {
  const { tree } = build;
  treeNodes = tree.nodes ?? [];
  nodeMap = new Map(treeNodes.map(node => [node.id, node]));
  allocated = new Set(tree.allocatedNodes ?? []);
  treeEdges = (tree.edges ?? []).map(prepareEdge);
  treeAtlases = (tree.atlases ?? []).map(url => {
    if (!atlases.has(url)) {
      const image = new Image();
      image.addEventListener('load', drawSoon, { once: true });
      image.src = url;
      atlases.set(url, image);
    }
    return atlases.get(url);
  });
  $('tree-empty').hidden = treeNodes.length > 0;
  $('tree-summary').textContent = display(tree.points?.used) + ' 天赋点 · ' + display(tree.points?.ascUsed) + ' 升华点 · 可拖动查看';
  const notables = [...(tree.ascendancyNotables ?? []), ...(tree.keystones ?? [])];
  if (!notables.length) notables.push(...treeNodes.filter(node => allocated.has(node.id) && node.notable).slice(0, 8));
  $('tree-notables').replaceChildren(...notables.map(node => {
    const card = make('article', 'node-card');
    card.append(make('strong', '', passiveText(node.nameZh || node.name)));
    for (const text of node.statsZh ?? node.stats ?? []) card.append(make('p', '', passiveText(text)));
    return card;
  }));
  resetTree();
}

function render(data) {
  build = data;
  weaponSet = 1;
  const info = data.summary.build;
  $('profile-title').textContent = info.ascendClassNameZh || info.classNameZh || info.ascendClassName || info.className || '当前配装';
  $('profile-info').textContent = '本地 PoB2 · 配装详情';
  $('profile-note').textContent = [
    info.level ? info.level + ' 级' : '',
    (info.classNameZh || info.className) !== $('profile-title').textContent ? info.classNameZh || info.className : '',
    data.summary.gamePatch ? '游戏数据 ' + data.summary.gamePatch : '',
  ].filter(Boolean).join(' · ');
  $('empty').hidden = true;
  $('viewer').hidden = false;
  $('view-switch').hidden = false;
  renderEquipment();
  renderStats();
  renderSkills();
  if (comparing) renderSkillComparisonArea();
  renderTree();
}

function renderReference(data) {
  reference = data;
  referenceWeaponSet = 1;
  const { build: info } = data.summary;
  const ascendancy = info.ascendClassName && info.ascendClassName !== 'None' && (info.ascendClassNameZh || info.ascendClassName);
  const name = ascendancy || info.classNameZh || info.className;
  $('reference-character').textContent = [name, info.level && info.level + ' 级'].filter(Boolean).join(' · ');
  $('reference-character').hidden = false;
  $('reference-prompt').hidden = true;
  $('reference-equipment').hidden = false;
  $('replace-reference').hidden = false;
  renderEquipment(reference, true);
  if (comparing) {
    renderStats();
    renderSkillComparisonArea();
  }
}

function readReference() {
  if (!referenceSlot || reference || referenceRequest) return;
  const message = $('reference-notice');
  message.textContent = '正在读取参照配装…';
  message.hidden = false;
  referenceRequest = api('/api/build?slot=' + encodeURIComponent(referenceSlot))
    .then(data => { if (!reference) renderReference(data); })
    .catch(error => { message.textContent = error.message; })
    .finally(() => { referenceRequest = null; });
}

function showView(compare) {
  comparing = compare;
  $('dashboard').classList.toggle('is-comparing', compare);
  $('gear-heading').textContent = compare ? '当前装备' : '装备';
  $('reference-panel').hidden = !compare;
  $('current-skills').hidden = compare;
  $('skill-comparison').hidden = !compare;
  $('current-tree').hidden = compare;
  for (const [id, selected] of [['show-current', !compare], ['show-comparison', compare]]) {
    $(id).classList.toggle('active', selected);
    $(id).setAttribute('aria-pressed', String(selected));
  }
  hideTooltip();
  renderStats();
  if (compare) {
    renderSkillComparisonArea();
    readReference();
  }
}

async function fetchBuild(slot) {
  notice('正在读取装备、技能和天赋…');
  try {
    render(await api('/api/build?slot=' + encodeURIComponent(slot)));
    notice('');
  } catch (error) {
    notice(error.message);
  }
}

async function refresh() {
  try {
    const state = await api('/api/status');
    referenceSlot = state.reference?.id;
    $('connection').classList.toggle('ready', state.installed && state.engine);
    $('connection').textContent = state.engine ? '本地引擎就绪' : (state.installed ? '引擎待初始化' : '未找到 pob4agents2');
    const options = state.slots.map(slot => new Option([slot.name, slot.level && slot.level + ' 级', slot.id].filter(Boolean).join(' · '), slot.id));
    $('slot-select').replaceChildren(...options);
    $('slot-field').hidden = options.length === 0;
    if (build && state.slots.some(slot => slot.id === build.slot)) $('slot-select').value = build.slot;
    if (!state.engine) notice('工区需要已初始化的 pob4agents2。请先在本机检查安装。');
    return state;
  } catch {
    $('connection').textContent = '本地服务不可用';
    notice('无法连接本机服务，请重新启动配装查看器。');
    return null;
  }
}

function openImport(role) {
  if ($('submit').disabled) return;
  hideTooltip();
  if (role !== importRole) {
    $('source').value = '';
    $('build-file').value = '';
    $('file-name').hidden = true;
  }
  importRole = role;
  $('import-title').textContent = role === 'reference' ? '导入参照配装' : '导入配装';
  $('import-error').hidden = true;
  dialog.showModal();
  $('source').focus();
}

$('open-import').addEventListener('click', () => openImport('current'));
$('empty-import').addEventListener('click', () => openImport('current'));
$('open-reference').addEventListener('click', () => openImport('reference'));
$('replace-reference').addEventListener('click', () => openImport('reference'));
$('close-dialog').addEventListener('click', () => dialog.close());
$('show-current').addEventListener('click', () => showView(false));
$('show-comparison').addEventListener('click', () => showView(true));
$('skill-view-list').addEventListener('click', () => showSkillView(false));
$('skill-view-tiles').addEventListener('click', () => showSkillView(true));
$('set-one').addEventListener('click', () => { weaponSet = 1; renderEquipment(); });
$('set-two').addEventListener('click', () => { weaponSet = 2; renderEquipment(); });
$('ref-set-one').addEventListener('click', () => { referenceWeaponSet = 1; renderEquipment(reference, true); });
$('ref-set-two').addEventListener('click', () => { referenceWeaponSet = 2; renderEquipment(reference, true); });
$('slot-select').addEventListener('change', event => fetchBuild(event.target.value));
$('build-file').addEventListener('change', event => {
  const file = event.target.files[0];
  $('file-name').hidden = !file;
  $('file-name').textContent = file?.name ?? '';
  if (file) $('source').value = '';
});
$('source').addEventListener('input', () => {
  if ($('source').value) {
    $('build-file').value = '';
    $('file-name').hidden = true;
  }
});
$('import-form').addEventListener('submit', async event => {
  event.preventDefault();
  if ($('submit').disabled) return;
  const file = $('build-file').files[0];
  const role = importRole;
  const errorLabel = $('import-error');
  $('submit').disabled = true;
  $('submit').textContent = '正在导入…';
  errorLabel.hidden = true;
  try {
    if (file?.size > 1_900_000) throw new Error('配装文件超过 2 MB。');
    const source = file ? await file.text() : $('source').value;
    const data = await api('/api/import', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ source, role }),
    });
    if (role === 'reference') {
      renderReference(data);
      showView(true);
    } else render(data);
    $('source').value = '';
    $('build-file').value = '';
    $('file-name').hidden = true;
    notice('');
    await refresh();
    dialog.close();
  } catch (error) {
    errorLabel.textContent = error.message;
    errorLabel.hidden = false;
  } finally {
    $('submit').disabled = false;
    $('submit').textContent = '载入配装';
  }
});

document.addEventListener('click', hideTooltip);
tooltip.addEventListener('click', event => event.stopPropagation());
document.addEventListener('keydown', event => { if (event.key === 'Escape') hideTooltip(); });
window.addEventListener('scroll', hideTooltip, { passive: true });
new ResizeObserver(() => resetTree(camera.overview)).observe(canvas);
$('tree-out').addEventListener('click', () => zoom(0.78));
$('tree-in').addEventListener('click', () => zoom(1.28));
$('tree-reset').addEventListener('click', () => resetTree());
$('tree-overview').addEventListener('click', () => resetTree(true));
canvas.addEventListener('wheel', event => {
  if (!treeNodes.length) return;
  event.preventDefault();
  zoom(event.deltaY < 0 ? 1.22 : .82, event.offsetX, event.offsetY);
}, { passive: false });
canvas.addEventListener('pointerdown', event => {
  if (!event.isPrimary || !treeNodes.length) return;
  drag = { x: event.clientX, y: event.clientY };
  canvas.setPointerCapture(event.pointerId);
  hideTooltip();
});
function inspectNode(event) {
  let near;
  let minimum = Infinity;
  for (const node of treeNodes) {
    const [x, y] = transform(node);
    const distance = Math.hypot(event.offsetX - x, event.offsetY - y);
    if (distance <= Math.max(5, nodeRadius(node) + 2) && distance < minimum) {
      minimum = distance;
      near = node;
    }
  }
  if (!near) return hideTooltip();
  const { tree } = build;
  const override = tree.overrides?.[near.id];
  const startName = near.id === tree.classStart ? tree.classNameZh || tree.className
    : near.id === tree.ascendancyStart ? tree.ascendClassNameZh || tree.ascendClassName : undefined;
  showTooltip({
    title: passiveText(startName || override?.nameZh || override?.name || near.name) || '天赋 ' + near.id,
    subtitle: allocated.has(near.id) ? '已分配天赋' : '可查看节点',
    mods: (override?.statsZh ?? override?.stats ?? near.stats ?? []).map(passiveText),
  }, event.clientX, event.clientY);
}

canvas.addEventListener('pointerup', event => {
  if (!event.isPrimary) return;
  if (event.pointerType === 'touch' && drag && !drag.moved) inspectNode(event);
  drag = null;
});
canvas.addEventListener('pointercancel', event => { if (event.isPrimary) drag = null; });
canvas.addEventListener('pointerleave', event => { if (event.pointerType !== 'touch') hideTooltip(); });
canvas.addEventListener('click', event => event.stopPropagation());
canvas.addEventListener('pointermove', event => {
  if (!event.isPrimary) return;
  if (!drag) {
    if (event.pointerType !== 'touch') inspectNode(event);
    return;
  }
  const dx = event.clientX - drag.x;
  const dy = event.clientY - drag.y;
  if (!drag.moved && Math.hypot(dx, dy) < 3) return;
  camera.x += dx;
  camera.y += dy;
  drag = { x: event.clientX, y: event.clientY, moved: true };
  drawSoon();
});

const state = await refresh();
const active = state?.slots.find(slot => slot.id === 'guide') ?? state?.slots.find(slot => slot.id === 'main') ?? state?.slots[0];
if (active) {
  $('slot-select').value = active.id;
  await fetchBuild(active.id);
}
