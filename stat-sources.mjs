import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

const panelStats = [
  'Str', 'Dex', 'Int', 'Life', 'EnergyShield', 'Mana', 'Spirit', 'Armour',
  'EffectiveBlockChance', 'TotalEHP', 'FireResist', 'ColdResist', 'LightningResist', 'ChaosResist', 'CombinedDPS',
];
const damageInputs = {
  TotalDPS: '击中伤害', TotalDotDPS: '持续伤害', Speed: '攻击或施法速度',
  PreEffectiveCritChance: '暴击率', AverageHit: '平均击中伤害',
};
const defenceInputs = {
  Life: '生命', EnergyShield: '能量护盾', Armour: '护甲', EffectiveBlockChance: '格挡率',
  FireResist: '火焰抗性', ColdResist: '冰冷抗性', LightningResist: '闪电抗性', ChaosResist: '混沌抗性',
};
const percentageStats = /Resist$|BlockChance$|CritChance$/;
const sourceNames = {
  Base: '基础值', Quest: '任务奖励', Config: '配置', Custom: '自定义配置', 自定义: '自定义配置',
  Global: '全局基础值', Item: '装备', Tree: '天赋', 技能: '技能', Attribute: '属性换算',
};
const slotNames = { 'Weapon 1': '主手', 'Weapon 2': '副手', Helmet: '头盔', Boots: '鞋履', 'Ring 1': '戒指 I', 'Ring 2': '戒指 II' };

function clean(text = '') {
  return text.replace(/\^x[\da-f]{6}|\^\d/gi, '').trim();
}

function amount(text = '') {
  const match = text.match(/^([+-]?\d[\d,]*(?:\.\d+)?)(?=\s|%|$)/);
  return match ? Number(match[1].replaceAll(',', '')) : null;
}

function flatUnit(key) {
  return percentageStats.test(key) ? 'points' : 'flat';
}

function statEntry(row, label, key) {
  const text = clean(row.displayValue ?? row.base);
  const number = amount(text);
  const applied = amount(row.total);
  const kind = /(?:resist|block chance) max|抗性上限|格挡上限/i.test(row.name ?? '')
    ? 'cap'
    : /\bmore\b/i.test(label ?? '') || /\b(?:more|less)$/.test(text) ? 'more'
    : /increased|reduced/i.test(label ?? '') || /\b(?:inc|increased|reduced)$/.test(text) ? 'increased'
    : flatUnit(key);
  return { number, kind, applied, text: number === null ? text : undefined };
}

function selectedGear(armour, set) {
  const items = new Map(armour.items.map(item => [item.id, item]));
  return armour.slots.flatMap(slot => {
    if (!slot.selItemId || (slot.weaponSet && slot.weaponSet !== set)) return [];
    const item = items.get(slot.selItemId);
    if (!item) return [];
    const name = clean(item.nameZh || item.titleZh || item.name || item.title || item.baseName);
    const nameKey = slot.name.replace(/ Swap$/, '');
    return [{ item, name, slot: slotNames[nameKey] || slot.labelZh || slot.label || nameKey, slotKey: slot.name }];
  });
}

function breakdownParts(sections, key, gear) {
  const parts = { equipment: [], tree: [], other: [], formula: [] };
  for (const section of sections ?? []) {
    if (section.type === 'text') parts.formula.push(...(section.lines ?? []).map(clean));
    if (section.type !== 'table') continue;
    for (const row of section.rows ?? []) {
      const source = clean(row.source);
      const name = clean(row.sourceName ?? row.sourceLabel);
      const entry = statEntry(row, section.label, key);
      if (entry.number === null && !entry.text) continue;
      const exact = name && gear.find(g => name === g.name || name === g.item.name ||
        name === g.item.title + ', ' + g.item.baseNameZh || name === g.item.title + ', ' + g.item.baseName);
      const byTitle = gear.filter(g => name ? name.startsWith(g.item.title + ', ')
        : source && (source === g.item.title || source === g.item.titleZh));
      const matched = exact || (byTitle.length === 1 ? byTitle[0] : undefined);
      if (source === 'Item' || matched || (row.sourceLabel && row.base !== undefined)) {
        parts.equipment.push({
          ...entry, label: matched?.name || name || source, slot: matched?.slot || (row.sourceLabel ? source : undefined),
          slotKey: matched?.slotKey, itemId: matched?.item.id,
        });
      } else if (source === '天赋树' || source === 'Passive Tree' || source === 'Tree') {
        parts.tree.push(entry);
      } else {
        const label = entry.kind === 'cap' && source === 'Base' ? '基础上限' : sourceNames[source] || source || name;
        parts.other.push({ ...entry, label, detail: name && name !== label ? name : undefined });
      }
    }
  }
  parts.equipment.sort((a, b) => Math.abs(b.number ?? 0) - Math.abs(a.number ?? 0));
  return parts;
}

export async function getStatSources(runtime, target, armour, stats) {
  const { host, port, token } = JSON.parse(await readFile(join(runtime, 'daemon_poe2.json'), 'utf8'));
  if (host !== '127.0.0.1' || !Number.isInteger(port) || port < 1 || port > 65535 || typeof token !== 'string') {
    throw new Error('PoB2 breakdown service is unavailable.');
  }
  async function rpc(method, params = {}) {
    const response = await fetch('http://127.0.0.1:' + port + '/rpc', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-PoB2-Token': token },
      body: JSON.stringify({ action: 'bridge_rpc', params: { target, method, params } }),
      signal: AbortSignal.timeout(4500),
    });
    if (!response.ok) return null;
    const data = await response.json();
    return data.result?.result ?? null;
  }

  const sidebar = await rpc('get_sidebar');
  if (!Array.isArray(sidebar?.rows)) return null;
  const damageKeys = stats.CombinedDPS > 0 ? Object.keys(damageInputs) : [];
  const keys = [...new Set([...panelStats, ...damageKeys])];
  const rows = new Map();
  for (const [index, row] of sidebar.rows.entries()) {
    if (row.stat && row.hasBreakdown && row.actor !== 'minion' && row.actor !== 'enemy' && !rows.has(row.stat)) {
      rows.set(row.stat, index + 1);
    }
  }
  const [results, native] = await Promise.all([
    Promise.all(keys.map(async key => [key, rows.has(key) ? await rpc('sidebar_breakdown', { rowIndex: rows.get(key) }).catch(() => null) : null])),
    stats.EffectiveBlockChance > 0 ? rpc('get_stats').catch(() => null) : null,
  ]);
  const set = armour.slots.find(slot => slot.weaponSet && slot.shown)?.weaponSet || 1;
  const gear = selectedGear(armour, set);
  const parts = Object.fromEntries(results.flatMap(([key, result]) => (
    result?.rev === sidebar.rev && Array.isArray(result.sections) && result.sections.length
      ? [[key, breakdownParts(result.sections, key, gear)]] : []
  )));
  const blank = () => breakdownParts([], '', []);
  if (stats.EffectiveBlockChance === 0) parts.EffectiveBlockChance ??= blank();
  const shield = gear.find(item => item.slot === '副手' && item.item.type === 'Shield');
  const shieldBlock = native?.outputRevision === sidebar.rev ? native.stats?.ShieldBlockChance : undefined;
  if (shield && shieldBlock > 0 && parts.EffectiveBlockChance && !parts.EffectiveBlockChance.equipment.length) {
    parts.EffectiveBlockChance.equipment.push({
      label: shield.name, slot: shield.slot, slotKey: shield.slotKey, itemId: shield.item.id, number: shieldBlock, kind: 'points',
    });
  }

  const related = (inputs) => Object.entries(inputs).flatMap(([key, label]) =>
    (parts[key]?.equipment ?? []).map(entry => ({ ...entry, factor: label })));
  if (parts.TotalEHP) parts.TotalEHP.related = related(defenceInputs);
  if (stats.CombinedDPS === 0) parts.CombinedDPS ??= blank();
  if (!parts.CombinedDPS && Object.keys(damageInputs).some(key => parts[key])) {
    parts.CombinedDPS = blank();
    if (stats.CombinedDPS === stats.TotalDPS) parts.CombinedDPS.formula = parts.TotalDPS?.formula ?? [];
  }
  if (parts.CombinedDPS && stats.CombinedDPS > 0) parts.CombinedDPS.related = related(damageInputs);
  return { weaponSet: set, stats: Object.fromEntries(panelStats.filter(key => parts[key]).map(key => [key, parts[key]])) };
}
