import { connectEngine } from './engine-rpc.mjs';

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
  Global: '全局基础值', Item: '装备', Tree: '天赋', 技能: '技能', Skill: '技能', Attribute: '属性换算',
  Conversion: '机制转化', 转化: '机制转化', 轉化: '机制转化',
};
const slotNames = {
  'Weapon 1': '主手', 'Weapon 2': '副手', Helmet: '头盔', 'Body Armour': '胸甲',
  Amulet: '项链', 'Ring 1': '戒指 I', 'Ring 2': '戒指 II', Belt: '腰带', Gloves: '手套', Boots: '鞋履',
};
const conversionTerms = {
  Life: '生命', EnergyShield: '能量护盾', 'Energy Shield': '能量护盾', Mana: '魔力',
  Armour: '护甲', Evasion: '闪避', Spirit: '精魂',
  Physical: '物理', Fire: '火焰', Cold: '冰冷', Lightning: '闪电', Chaos: '混沌',
};

function clean(text = '') {
  return String(text).replace(/\^x[\da-f]{6}|\^\d/gi, '').trim();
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

function formatSlotLabel(slot) {
  const raw = slot.name ?? '';
  if (/^Jewel\s+(\d+)$/i.test(raw)) {
    return slot.socketIndex ? `天赋孔 #${slot.socketIndex}` : `天赋孔 ${raw.match(/^Jewel\s+(\d+)$/i)[1]}`;
  }
  if (/^Flask\s+(\d+)$/i.test(raw)) return `药剂 ${raw.match(/^Flask\s+(\d+)$/i)[1]}`;
  if (/^Charm\s+(\d+)$/i.test(raw)) return `护符 ${raw.match(/^Charm\s+(\d+)$/i)[1]}`;
  const nameKey = raw.replace(/ Swap$/, '');
  return slotNames[nameKey] || slot.labelZh || slot.label || nameKey;
}

function classifySlotCategory(slot, item) {
  const raw = slot?.name ?? '';
  if (item?.type === 'Jewel' || /^Jewel\s+\d+$/i.test(raw)) return 'jewel';
  if (slot?.isFlask || item?.type === 'Flask' || item?.type === 'Charm' || /^(?:Flask|Charm)\s+\d+$/i.test(raw)) {
    return 'accessory';
  }
  return 'equipment';
}

function selectedGear(armour, set) {
  const items = new Map(armour.items.map(item => [item.id, item]));
  return armour.slots.flatMap(slot => {
    if (!slot.selItemId) return [];
    const inactiveSet = Boolean(slot.weaponSet && slot.weaponSet !== set);
    const item = items.get(slot.selItemId);
    if (!item) return [];
    const name = clean(item.nameZh || item.titleZh || item.name || item.title || item.baseName);
    const category = classifySlotCategory(slot, item);
    const jewelMatch = slot.name?.match(/^Jewel\s+(\d+)$/i);
    return [{
      item,
      name,
      category,
      inactiveSet,
      slot: formatSlotLabel(slot),
      slotKey: slot.name,
      nodeId: jewelMatch ? Number(slot.nodeId ?? jewelMatch[1]) : undefined,
      socketIndex: Number(slot.socketIndex) || undefined,
    }];
  });
}

function matchGear(gear, source, name) {
  const candidates = [];
  const check = (list) => {
    if (name) {
      const exact = list.find(g =>
        name === g.name ||
        name === g.item.name ||
        name === g.item.nameZh ||
        name === g.item.title ||
        name === g.item.titleZh ||
        name === `${g.item.title}, ${g.item.baseNameZh}` ||
        name === `${g.item.title}, ${g.item.baseName}` ||
        name === `${g.item.titleZh}, ${g.item.baseNameZh}` ||
        name === `${g.item.titleZh}, ${g.item.baseName}`
      );
      if (exact) return exact;
      const byPrefix = list.filter(g =>
        (g.item.title && name.startsWith(g.item.title + ', ')) ||
        (g.item.titleZh && name.startsWith(g.item.titleZh + ', '))
      );
      if (byPrefix.length === 1) return byPrefix[0];
    }
    const socketMatch = source.match(/^Socket\s*#(\d+)$/i);
    if (socketMatch) {
      const idx = Number(socketMatch[1]);
      const bySocket = list.find(g => g.category === 'jewel' && g.socketIndex === idx);
      if (bySocket) return bySocket;
    }
    if (source) {
      const bySource = list.filter(g => source === g.item.title || source === g.item.titleZh);
      if (bySource.length === 1) return bySource[0];
    }
    return undefined;
  };
  const active = gear.filter(g => !g.inactiveSet);
  const hit = check(active) ?? check(gear);
  if (hit) candidates.push(hit);
  return candidates[0];
}

function translateConversion(text) {
  const m = String(text ?? '').match(/^(.+?)\s+to\s+(.+)$/i);
  if (!m) return text;
  const from = conversionTerms[m[1].trim()] ?? m[1].trim();
  const to = conversionTerms[m[2].trim()] ?? m[2].trim();
  return `${from} 转化为 ${to}`;
}

function normalizeSocketSlot(source) {
  const m = source.match(/^Socket\s*#(\d+)$/i);
  return m ? `天赋孔 #${m[1]}` : source;
}

function breakdownParts(sections, key, gear) {
  const parts = {
    equipment: [],
    jewels: [],
    accessories: [],
    tree: [],
    skills: [],
    conversion: [],
    other: [],
    formula: [],
  };
  for (const section of sections ?? []) {
    if (section.type === 'text') parts.formula.push(...(section.lines ?? []).map(clean));
    if (section.type !== 'table') continue;
    for (const row of section.rows ?? []) {
      const source = clean(row.source);
      const name = clean(row.sourceName ?? row.sourceLabel);
      const entry = statEntry(row, section.label, key);
      if (entry.number === null && !entry.text) continue;

      if (/^(?:天赋树|天賦樹|Passive Tree|Tree)$/i.test(source)) {
        parts.tree.push(entry);
        continue;
      }
      if (/^(?:Conversion|转化|轉化)$/i.test(source)) {
        parts.conversion.push({
          ...entry,
          category: 'conversion',
          label: translateConversion(name || source),
        });
        continue;
      }
      if (/^(?:Skill|技能|Gem|Aura|Buff|Minion)$/i.test(source)) {
        parts.skills.push({
          ...entry,
          category: 'skill',
          label: name || sourceNames[source] || source,
        });
        continue;
      }

      const matched = matchGear(gear, source, name);
      if (matched) {
        const record = {
          ...entry,
          category: matched.category,
          label: matched.name,
          slot: matched.slot,
          slotKey: matched.slotKey,
          itemId: matched.item.id,
          nodeId: matched.nodeId,
        };
        if (matched.category === 'jewel') parts.jewels.push(record);
        else if (matched.category === 'accessory') parts.accessories.push(record);
        else parts.equipment.push(record);
        continue;
      }

      if (/^Socket\s*#\d+$/i.test(source)) {
        parts.jewels.push({
          ...entry,
          category: 'jewel',
          label: name || source,
          slot: normalizeSocketSlot(source),
        });
        continue;
      }

      if (/^(?:Flask|Charm)\s*\d*$/i.test(source)) {
        parts.accessories.push({
          ...entry,
          category: 'accessory',
          label: name || source,
          slot: source.replace(/^Flask/i, '药剂').replace(/^Charm/i, '护符'),
        });
        continue;
      }

      if (source === 'Item' || (row.sourceLabel && row.base !== undefined && !sourceNames[source])) {
        parts.equipment.push({
          ...entry,
          category: 'equipment',
          label: name || source,
          slot: row.sourceLabel && source !== 'Item' ? source : undefined,
        });
        continue;
      }

      const label = entry.kind === 'cap' && source === 'Base' ? '基础上限' : sourceNames[source] || source || name;
      parts.other.push({ ...entry, category: 'other', label, detail: name && name !== label ? name : undefined });
    }
  }
  const byImpact = (a, b) => Math.abs(b.number ?? 0) - Math.abs(a.number ?? 0);
  parts.equipment.sort(byImpact);
  parts.jewels.sort(byImpact);
  parts.accessories.sort(byImpact);
  parts.skills.sort(byImpact);
  return parts;
}

export async function getStatSources(runtime, target, armour, stats) {
  const rpc = await connectEngine(runtime, target);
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
  const shield = gear.find(item => !item.inactiveSet && item.slot === '副手' && item.item.type === 'Shield');
  const shieldBlock = native?.outputRevision === sidebar.rev ? native.stats?.ShieldBlockChance : undefined;
  if (shield && shieldBlock > 0 && parts.EffectiveBlockChance && !parts.EffectiveBlockChance.equipment.length) {
    parts.EffectiveBlockChance.equipment.push({
      category: 'equipment', label: shield.name, slot: shield.slot, slotKey: shield.slotKey,
      itemId: shield.item.id, number: shieldBlock, kind: 'points',
    });
  }

  const collectRelated = (inputs) => {
    const groups = { equipment: [], jewels: [], accessories: [], skills: [], conversion: [] };
    for (const [key, factor] of Object.entries(inputs)) {
      const part = parts[key];
      if (!part) continue;
      for (const bucket of Object.keys(groups)) {
        for (const entry of part[bucket] ?? []) {
          groups[bucket].push({ ...entry, factor });
        }
      }
    }
    return groups;
  };

  if (parts.TotalEHP) parts.TotalEHP.relatedGroups = collectRelated(defenceInputs);
  if (stats.CombinedDPS === 0) parts.CombinedDPS ??= blank();
  if (!parts.CombinedDPS && Object.keys(damageInputs).some(key => parts[key])) {
    parts.CombinedDPS = blank();
    if (stats.CombinedDPS === stats.TotalDPS) parts.CombinedDPS.formula = parts.TotalDPS?.formula ?? [];
  }
  if (parts.CombinedDPS && stats.CombinedDPS > 0) parts.CombinedDPS.relatedGroups = collectRelated(damageInputs);
  return { weaponSet: set, stats: Object.fromEntries(panelStats.filter(key => parts[key]).map(key => [key, parts[key]])) };
}
