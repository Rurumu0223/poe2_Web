import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { allocatedPassiveIds, passiveText } from './dist/passive-data.js';

// Ascendancy notables in tree inspect are allocated. The graph also contains
// unallocated nodes, so only consult it for IDs in the active spec.
export function hasBondedModifiers(tree) {
  if (!tree) return false;
  const grants = node => node?.stats?.some(line =>
    /gain the benefits of bonded modifiers on runes and idols/i.test(passiveText(line)));
  const notable = node => grants(node) || node?.name === 'Wisdom of the Maji'
    || Number(node?.nodeId ?? node?.id) === 42253;
  if (tree.ascendancyNotables?.some(node => notable(tree.overrides?.[node.nodeId] ?? node))) return true;
  const allocated = new Set(allocatedPassiveIds(tree));
  if (allocated.has(42253) && !tree.overrides?.[42253]) return true;
  return tree.nodes?.some(node => allocated.has(node.id) && notable(tree.overrides?.[node.id] ?? node)) ?? false;
}

export function sourceNames(row) {
  const clean = html => String(html ?? '').replace(/<[^>]*>/g, '').replace(/&(?:#39|apos);/g, "'")
    .replace(/&amp;/g, '&').trim();
  const en = clean(row.n ?? row.name);
  const tw = clean(row.twName);
  const cn = clean(row.cnName) || tw || en;
  const reviewed = {
    Bloodbound_Essence: { cn: '血缚精髓', tw: '血縛精髓' },
    Essence_of_the_Sanguar: { cn: '桑古尔精髓', tw: '桑古爾精髓' },
  }[sourceSlug(row)];
  return { en, tw: reviewed?.tw || tw || en, cn: reviewed?.cn || cn };
}

export function sourceSlug(row) {
  const href = String(row.n ?? row.name ?? '').match(/href="([\w%-]+)"/i)?.[1];
  if (!href) return null;
  try { return decodeURIComponent(href); } catch { return null; }
}

const nameKey = name => name.normalize('NFKD').replace(/\p{M}/gu, '').replace(/’/g, "'").toLowerCase();
// PoB combines equal socket stats and applies effect modifiers. Use the
// template to identify contributors and retain the value on the imported line.
const effectText = text => passiveText(text).toLowerCase()
  .replace('fire an additional arrow', 'fire 1 additional arrow')
  .replace(/(charm slot|additional crafted modifier|additional arrow)s$/, '$1')
  .replace(/spirit reservation efficiency of skills$/, 'spirit reservation efficiency')
  .replace(/\+(?=\d)/g, '')
  .replace(/\s+/g, ' ').trim();
const effectKey = text => text.replace(/\d+(?:\.\d+)?/g, '#');

function readRuneCatalog(installRoot) {
  if (!installRoot) return new Map();
  for (const dir of ['bin', '']) {
    const file = join(installRoot, dir, 'assets', 'ssot', 'data', 'rune_instill_catalog.json.gz');
    if (!existsSync(file)) continue;
    try {
      const { runes } = JSON.parse(gunzipSync(readFileSync(file)));
      return new Map(runes.map(r => [nameKey(r.name), r]));
    } catch { /* Older installs may only have the bundled PoE2DB data. */ }
  }
  return new Map();
}

function buildSocketIndex(db, installRoot) {
  const catalog = readRuneCatalog(installRoot);
  const bySlug = new Map();
  const known = new Map();
  for (const [slug, pools] of Object.entries(db.rawClasses)) {
    if (!pools.socketable?.length) continue;
    const byName = new Map();
    for (const pool of ['socketable', 'bonded']) {
      const rows = pools[pool] ?? [];
      for (const row of rows) {
        // Bucklers inherit the shield list. A dedicated buckler row (e.g.
        // Idol of Silk) supersedes the inherited row for that effect type.
        if (slug === 'Bucklers' && rows.some(other => other !== row && other.n === row.n)
          && db.rawClasses.Shields_str?.[pool]?.some(other => other.n === row.n && other.en === row.en)) continue;
        const names = sourceNames(row);
        const key = nameKey(names.en);
        if (!key) continue;
        if (!known.has(key)) known.set(key, new Set());
        const rune = catalog.get(key);
        const type = rune?.kind ?? (/\bIdol\b|^Carved (?:Cunning|Majesty|Mischief|Tenacity)$/i.test(names.en) ? 'Idol' : 'Rune');
        if (!byName.has(key)) byName.set(key, { names, type, slug: sourceSlug(row), socketable: new Map(), bonded: new Map() });
        const lines = String(row.en ?? row.stat_text ?? '').split(/\r?\n/)
          .filter(line => !/^(?:display additional socketable mods|local maximum mods allowed)/i.test(line));
        if (lines.length > 1) lines.push(lines.join(' '));
        const effects = byName.get(key)[pool];
        for (const line of lines) {
          const text = effectText(line);
          const template = effectKey(text);
          if (!effects.has(template)) effects.set(template, new Set());
          effects.get(template).add(text);
          known.get(key).add(pool + ':' + text);
        }
      }
    }
    bySlug.set(slug, byName);
  }
  return { bySlug, known };
}

const localIdolGrant = 'Other Idols socketed in this item gain the benefits of their Bonded modifiers';
const bondedPrefix = /^Bonded:\s*/i;

// Older snapshots and synthetic items can bypass raw import. Active bonded
// lines have already been resolved and have no Bonded: prefix.
export function unresolvedBondedLine(line) {
  return /^(?:\{[^{}]+\}\s*)*Bonded:\s*/i.test(String(line ?? '').trim());
}

export function isEffectiveAffix(entry) {
  if (entry?.tagKeys?.includes('bonded') && !entry.origin?.grantedBy) return false;
  return !unresolvedBondedLine(entry?.text) && !(Array.isArray(entry?.lines) && entry.lines.some(unresolvedBondedLine));
}

// Resolve against the item's own sockets. A grant on a Fox Idol in body
// armour applies to other idols in that item only, including non-Shamans.
export function resolveItemEffects(parsed, { db, slug, type, installRoot, bonded }) {
  const entries = [...parsed.implicitEntries, ...parsed.explicitEntries];
  const runeLine = entry => entry.tags.includes('rune') || entry.tags.includes('bonded') || bondedPrefix.test(entry.text);
  if (!entries.some(runeLine)) return parsed;
  db.socketIndex ??= buildSocketIndex(db, installRoot);
  const { bySlug, known } = db.socketIndex;
  // A raw armour export can lack both a recognised base and defence totals.
  // Socket effects are shared by the attribute variants of a given slot.
  const armourSlots = { 'Body Armour': 'Body_Armours', Helmet: 'Helmets', Gloves: 'Gloves', Boots: 'Boots', Shield: 'Shields' };
  const socketSlug = slug || (armourSlots[type] && [...bySlug.keys()].find(s => s.startsWith(armourSlots[type] + '_')));
  const pool = bySlug.get(socketSlug);
  const sockets = parsed.runes.flatMap((name, i) => {
    if (/^(?:none|empty)$/i.test(name)) return [];
    const key = nameKey(name);
    return [{ index: i + 1, key, record: pool?.get(key) }];
  });
  const complete = pool && sockets.length && sockets.every(s => known.has(s.key));
  const grantKey = effectKey(effectText(localIdolGrant));
  const grants = sockets.filter(s => s.record?.socketable.has(grantKey));
  const implicitEntries = [];
  const explicitEntries = [];
  const implicit = new Set(parsed.implicitEntries);
  for (const entry of entries) {
    if (!runeLine(entry)) {
      (implicit.has(entry) ? implicitEntries : explicitEntries).push(entry);
      continue;
    }
    if (parsed.runes.length && !sockets.length) continue;
    const isBonded = entry.tags.includes('bonded') || bondedPrefix.test(entry.text);
    const text = entry.text.replace(bondedPrefix, '');
    if (/^(?:display additional socketable mods for idols|local maximum mods allowed \+) \[\d+\]$/i.test(text)) continue;
    const normalized = effectText(text);
    const key = effectKey(normalized);
    const bucket = isBonded ? 'bonded' : 'socketable';
    const matches = sockets.filter(s => s.record?.[bucket].has(key));
    if (!matches.length && complete) continue;
    // Some slots grant the same stat with a different fixed value. A single
    // Mind Rune grants 30 mana on armour and 60 on a staff. Two on armour
    // also yield 60, so only reject a conflicting single-source value.
    if (matches.length === 1) {
      const [source] = matches;
      if (!source.record[bucket].get(key).has(normalized) && known.get(source.key).has(bucket + ':' + normalized)) continue;
    }
    if (isBonded && !bonded) {
      if (!matches.length || !matches.every(s => s.record.type === 'Idol' && grants.some(g => g.index !== s.index))) continue;
    }
    const contributors = new Map(matches.map(s => [s.key, s.record.names]));
    const origin = {
      kind: isBonded ? 'bonded' : 'rune',
      evidence: matches.length ? 'socket' : 'unresolved',
      socketIndexes: matches.map(s => s.index),
      ...(contributors.size === 1 ? { names: matches[0].record.names, slug: matches[0].record.slug } : {}),
      ...(contributors.size > 1 ? { candidates: [...contributors.values()] } : {}),
      ...(isBonded ? { grantedBy: bonded ? 'Wisdom of the Maji' : 'Fox Idol' } : {}),
    };
    implicitEntries.push({
      ...entry, text, origin,
      tags: [...new Set([...entry.tags, 'rune', ...(isBonded ? ['bonded'] : [])])],
      raw: isBonded ? '{rune}' + text : entry.raw,
    });
  }
  return { ...parsed, implicitEntries, explicitEntries };
}
