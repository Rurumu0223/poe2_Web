import { connectEngine } from './engine-rpc.mjs';
import { translateGemName } from './l10n.mjs';

const panelStats = [
  'Str', 'Dex', 'Int', 'Life', 'EnergyShield', 'Mana', 'Spirit', 'Armour',
  'EffectiveBlockChance', 'TotalEHP', 'FireResist', 'ColdResist', 'LightningResist', 'ChaosResist', 'CombinedDPS',
];
const damageInputs = {
  TotalDPS: '击中每秒伤害',
  TotalDotDPS: '持续每秒伤害',
  IgniteDPS: '点燃每秒伤害',
  BleedDPS: '流血每秒伤害',
  PoisonDPS: '中毒每秒伤害',
  ImpaleDPS: '穿刺每秒伤害',
  AverageHit: '平均击中伤害',
  Speed: '攻击或施法速度',
  PreEffectiveCritChance: '暴击率',
  CritMultiplier: '暴击倍率',
  HitChance: '命中率',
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
const slotI18n = {
  'Weapon 1': { tw: '主手', cn: '主手', en: 'Main Hand' },
  'Weapon 2': { tw: '副手', cn: '副手', en: 'Off Hand' },
  Helmet: { tw: '頭盔', cn: '头盔', en: 'Helmet' },
  'Body Armour': { tw: '胸甲', cn: '胸甲', en: 'Body Armour' },
  Amulet: { tw: '護身符', cn: '项链', en: 'Amulet' },
  'Ring 1': { tw: '戒指 I', cn: '戒指 I', en: 'Ring 1' },
  'Ring 2': { tw: '戒指 II', cn: '戒指 II', en: 'Ring 2' },
  Belt: { tw: '腰帶', cn: '腰带', en: 'Belt' },
  Gloves: { tw: '手套', cn: '手套', en: 'Gloves' },
  Boots: { tw: '鞋子', cn: '鞋履', en: 'Boots' },
};
const conversionTermsByLang = {
  tw: { Life: '生命', EnergyShield: '能量護盾', 'Energy Shield': '能量護盾', Mana: '魔力', Armour: '護甲', Evasion: '閃避', Spirit: '精魂', Physical: '物理', Fire: '火焰', Cold: '冰冷', Lightning: '閃電', Chaos: '混沌' },
  cn: { Life: '生命', EnergyShield: '能量护盾', 'Energy Shield': '能量护盾', Mana: '魔力', Armour: '护甲', Evasion: '闪避', Spirit: '精魂', Physical: '物理', Fire: '火焰', Cold: '冰冷', Lightning: '闪电', Chaos: '混沌' },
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

function formatSlotByLang(slot) {
  const raw = slot.name ?? '';
  const jewel = raw.match(/^Jewel\s+(\d+)$/i);
  if (jewel) {
    const idx = slot.socketIndex ? `#${slot.socketIndex}` : jewel[1];
    return { tw: `天賦孔 ${idx}`, cn: `天赋孔 ${idx}`, en: `Socket ${idx}` };
  }
  const flask = raw.match(/^Flask\s+(\d+)$/i);
  if (flask) return { tw: `藥劑 ${flask[1]}`, cn: `药剂 ${flask[1]}`, en: `Flask ${flask[1]}` };
  const charm = raw.match(/^Charm\s+(\d+)$/i);
  if (charm) return { tw: `護符 ${charm[1]}`, cn: `护符 ${charm[1]}`, en: `Charm ${charm[1]}` };
  const nameKey = raw.replace(/ Swap$/, '');
  if (slotI18n[nameKey]) return slotI18n[nameKey];
  const fallback = slot.labelZh || slot.label || nameKey;
  return { tw: fallback, cn: fallback, en: slot.label || nameKey };
}

function classifySlotCategory(slot, item) {
  const raw = slot?.name ?? '';
  if (item?.type === 'Jewel' || /^Jewel\s+\d+$/i.test(raw)) return 'jewel';
  if (slot?.isFlask || item?.type === 'Flask' || item?.type === 'Charm' || /^(?:Flask|Charm)\s+\d+$/i.test(raw)) {
    return 'accessory';
  }
  return 'equipment';
}

function buildItemLabelByLang(item, enriched) {
  const names = enriched?.names;
  const bases = enriched?.bases;
  const fallback = clean(item.nameZh || item.titleZh || item.name || item.title || item.baseName);
  const joinTitleBase = (title, base) => {
    if (!title) return base || fallback;
    if (!base || title === base || title.includes(base)) return title;
    return `${title}, ${base}`;
  };
  return {
    tw: joinTitleBase(names?.tw, bases?.tw),
    cn: joinTitleBase(names?.cn, bases?.cn),
    en: joinTitleBase(names?.en || item.title, bases?.en || item.baseName),
  };
}

function selectedGear(armour, set, enrichedById) {
  const items = new Map(armour.items.map(item => [item.id, item]));
  return armour.slots.flatMap(slot => {
    if (!slot.selItemId) return [];
    const inactiveSet = Boolean(slot.weaponSet && slot.weaponSet !== set);
    const item = items.get(slot.selItemId);
    if (!item) return [];
    const enriched = enrichedById?.get(item.id);
    const labelByLang = buildItemLabelByLang(item, enriched);
    const slotByLang = formatSlotByLang(slot);
    const category = classifySlotCategory(slot, item);
    const jewelMatch = slot.name?.match(/^Jewel\s+(\d+)$/i);
    return [{
      item,
      name: labelByLang.tw,
      labelByLang,
      category,
      inactiveSet,
      slot: slotByLang.tw,
      slotByLang,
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

function translateConversionByLang(text) {
  const m = String(text ?? '').match(/^(.+?)\s+to\s+(.+)$/i);
  if (!m) return { tw: text, cn: text, en: text };
  const fromRaw = m[1].trim();
  const toRaw = m[2].trim();
  return {
    tw: `${conversionTermsByLang.tw[fromRaw] ?? fromRaw} 轉化為 ${conversionTermsByLang.tw[toRaw] ?? toRaw}`,
    cn: `${conversionTermsByLang.cn[fromRaw] ?? fromRaw} 转化为 ${conversionTermsByLang.cn[toRaw] ?? toRaw}`,
    en: `${fromRaw} to ${toRaw}`,
  };
}

function normalizeSocketSlotByLang(source) {
  const m = source.match(/^Socket\s*#(\d+)$/i);
  if (!m) return { tw: source, cn: source, en: source };
  return { tw: `天賦孔 #${m[1]}`, cn: `天赋孔 #${m[1]}`, en: `Socket #${m[1]}` };
}

function breakdownParts(sections, key, gear, ctx = {}) {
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
        const labelByLang = translateConversionByLang(name || source);
        parts.conversion.push({
          ...entry,
          category: 'conversion',
          label: labelByLang.tw,
          labelByLang,
        });
        continue;
      }
      if (/^(?:Skill|技能|Gem|Aura|Buff|Minion)$/i.test(source)) {
        const gemInfo = name ? translateGemName(ctx.rootDir, ctx.engineDir, ctx.installRoot, name, name, undefined, ctx.dataDir) : null;
        const label = gemInfo?.names?.tw || name || sourceNames[source] || source;
        parts.skills.push({
          ...entry,
          category: 'skill',
          label,
          labelByLang: gemInfo?.names ?? { tw: label, cn: label, en: name || source },
        });
        continue;
      }

      const matched = matchGear(gear, source, name);
      if (matched) {
        const record = {
          ...entry,
          category: matched.category,
          label: matched.name,
          labelByLang: matched.labelByLang,
          slot: matched.slot,
          slotByLang: matched.slotByLang,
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
        const slotByLang = normalizeSocketSlotByLang(source);
        parts.jewels.push({
          ...entry,
          category: 'jewel',
          label: name || source,
          slot: slotByLang.tw,
          slotByLang,
        });
        continue;
      }

      if (/^(?:Flask|Charm)\s*\d*$/i.test(source)) {
        const slotByLang = {
          tw: source.replace(/^Flask/i, '藥劑').replace(/^Charm/i, '護符'),
          cn: source.replace(/^Flask/i, '药剂').replace(/^Charm/i, '护符'),
          en: source,
        };
        parts.accessories.push({
          ...entry,
          category: 'accessory',
          label: name || source,
          slot: slotByLang.tw,
          slotByLang,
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

const blankBreakdown = () => breakdownParts([], '', []);

function fmtDpsSummaryValue(value) {
  return Number.isFinite(value) ? Number(value.toFixed(1)).toString() : '';
}

function collectRelatedBuckets(parts, inputs) {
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
}

export function buildCombinedDpsPart(parts, stats = {}) {
  const combined = parts.CombinedDPS ? { ...parts.CombinedDPS } : blankBreakdown();
  const formulaGroups = [];
  for (const [key, label] of Object.entries(damageInputs)) {
    const lines = (parts[key]?.formula ?? []).map(line => String(line ?? '').trim()).filter(Boolean);
    if (lines.length) formulaGroups.push({ key, label, lines });
  }
  if (!combined.formula?.length) {
    if (stats.CombinedDPS === stats.TotalDPS && parts.TotalDPS?.formula?.length) {
      combined.formula = [...parts.TotalDPS.formula];
    } else {
      const summaryLines = [];
      if (Number.isFinite(stats.TotalDPS) && stats.TotalDPS > 0 && Number.isFinite(stats.TotalDotDPS) && stats.TotalDotDPS > 0
          && Math.abs(stats.TotalDPS + stats.TotalDotDPS - stats.CombinedDPS) < Math.max(1e-7, stats.CombinedDPS * 1e-8)) {
        summaryLines.push(`${fmtDpsSummaryValue(stats.TotalDPS)} + ${fmtDpsSummaryValue(stats.TotalDotDPS)} = ${fmtDpsSummaryValue(stats.CombinedDPS)}`);
      }
      if (parts.TotalDPS?.formula?.length) {
        summaryLines.push(...parts.TotalDPS.formula.filter(line => String(line ?? '').trim()));
      } else if (formulaGroups.length) {
        summaryLines.push(...formulaGroups[0].lines);
      }
      combined.formula = summaryLines;
    }
  }
  if (formulaGroups.length) combined.formulaGroups = formulaGroups;
  if (stats.CombinedDPS > 0) combined.relatedGroups = collectRelatedBuckets(parts, damageInputs);
  return combined;
}

export async function getStatSources(runtime, target, armour, stats, { enrichedItems, rootDir, dataDir = rootDir, engineDir, installRoot } = {}) {
  const rpc = await connectEngine(runtime, target);
  const fetchSnapshot = async () => {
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
    return { sidebar, results, native };
  };
  let snapshot = await fetchSnapshot();
  if (!snapshot) return null;
  if (snapshot.results.some(([, result]) => result && result.rev !== snapshot.sidebar.rev)) {
    const retried = await fetchSnapshot();
    if (retried) snapshot = retried;
  }
  const { sidebar, results, native } = snapshot;
  const set = armour.slots.find(slot => slot.weaponSet && slot.shown)?.weaponSet || 1;
  const enrichedById = new Map((enrichedItems ?? []).map(item => [item.id, item]));
  const gear = selectedGear(armour, set, enrichedById);
  const ctx = { rootDir, dataDir, engineDir, installRoot };
  const parts = Object.fromEntries(results.flatMap(([key, result]) => (
    result?.rev === sidebar.rev && Array.isArray(result.sections) && result.sections.length
      ? [[key, breakdownParts(result.sections, key, gear, ctx)]] : []
  )));
  if (stats.EffectiveBlockChance === 0) parts.EffectiveBlockChance ??= blankBreakdown();
  const shield = gear.find(item => !item.inactiveSet && item.slotKey === 'Weapon 2' && item.item.type === 'Shield');
  const shieldBlock = native?.outputRevision === sidebar.rev ? native.stats?.ShieldBlockChance : undefined;
  if (shield && shieldBlock > 0 && parts.EffectiveBlockChance && !parts.EffectiveBlockChance.equipment.length) {
    parts.EffectiveBlockChance.equipment.push({
      category: 'equipment', label: shield.name, labelByLang: shield.labelByLang,
      slot: shield.slot, slotByLang: shield.slotByLang, slotKey: shield.slotKey,
      itemId: shield.item.id, number: shieldBlock, kind: 'points',
    });
  }

  if (parts.TotalEHP) parts.TotalEHP.relatedGroups = collectRelatedBuckets(parts, defenceInputs);
  if (stats.CombinedDPS === 0) parts.CombinedDPS ??= blankBreakdown();
  if (parts.CombinedDPS || Object.keys(damageInputs).some(key => parts[key])) {
    parts.CombinedDPS = buildCombinedDpsPart(parts, stats);
  }
  return {
    weaponSet: set,
    engineRevision: sidebar.rev ?? null,
    stats: Object.fromEntries(panelStats.filter(key => parts[key]).map(key => [key, parts[key]])),
  };
}
