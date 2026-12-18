import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync, gunzipSync } from 'node:zlib';
import { affixLinkKey, hashData } from '../trade-affix-links.mjs';

// Resolve ordinary affixes against the same PoB tables as the directed
// candidates. Never infer a group just from a translated family name.
const root = fileURLToPath(new URL('..', import.meta.url));
const engine = process.argv[2] || process.env.POB2_ENGINE_DIR
  || join(process.env.POB2_INSTALL_ROOT || resolve(root, '..', 'pob4agents2'), 'runtime', 'engine');
const data = join(engine, 'PoE2', 'Data');
const sources = {};
function load(path) {
  const bytes = readFileSync(path);
  sources[path.split(/[\\/]/).at(-1)] = hashData(bytes);
  return bytes;
}
const { classes, patch } = JSON.parse(gunzipSync(load(join(root, 'l10n', 'poe2db-mods.json.gz'))));
const { bases } = JSON.parse(gunzipSync(load(join(root, 'l10n', 'bases-index.json.gz'))));
const tagsByClass = new Map();
const baseTags = {};
const spawn = {};
const slugByName = new Map(bases.map(b => [b.n, b.slug]));
for (const file of readdirSync(join(data, 'Bases')).filter(f => f.endsWith('.lua')).sort()) {
  const text = load(join(data, 'Bases', file)).toString('utf8');
  for (const [, block] of text.matchAll(/itemBases\["[^"]+"\]\s*=\s*\{([\s\S]*?)\r?\n\}/g)) {
    const name = block.match(/^\s*name\s*=\s*"([^"]+)"/m)?.[1];
    const slug = name === 'Diamond' ? 'Diamond' : slugByName.get(name);
    if (!slug) continue;
    const tags = block.match(/tags\s*=\s*\{([^}]*)\}/)?.[1];
    if (!tags) continue;
    if (!tagsByClass.has(slug)) tagsByClass.set(slug, []);
    baseTags[name] = [...tags.matchAll(/(\w+)\s*=\s*true/g)].map(m => m[1]);
    tagsByClass.get(slug).push(new Set(baseTags[name]));
  }
}
const identity = (side, level, name, en) => JSON.stringify([side, level, name,
  en.replace('Warcries Empower 1 additional Attacks', 'Warcries Empower an additional Attack')
    .replace('Grenade Skills have +1 Cooldown Uses', 'Grenade Skills have +1 Cooldown Use')]);
const lookup = new Map();
const attributes = [];
for (const file of ['ModItem.lua', 'ModJewel.lua']) {
  for (const line of load(join(data, file)).toString('utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*\["([^"]+)"\] = \{ type = "(Prefix|Suffix)", affix = "(.*?)", (.*?)statOrder = .*?level = (\d+), group = "([^"]+)"/);
    if (!match) continue;
    const [, modId, side, name, stats, level, group] = match;
    const en = [...stats.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map(m => m[1].replaceAll('\\n', '\n')).join('\n');
    // The Infinite can force an attribute even where its ordinary weight is
    // zero. Store the actual definitions separately from weighted candidates.
    if (file === 'ModItem.lua' && /^(?:Percentage)?(?:Strength|Dexterity|Intelligence)$/.test(group)) {
      attributes.push({ modId, group, affixType: side.toLowerCase(), level: Number(level), en });
    }
    const key = identity(side === 'Prefix' ? 1 : 2, Number(level), name, en);
    const keys = [...(line.match(/weightKey = \{([^}]*)\}/)?.[1] ?? '').matchAll(/"([^"]+)"/g)].map(m => m[1]);
    const weights = (line.match(/weightVal = \{([^}]*)\}/)?.[1] ?? '').split(',').map(Number);
    if (keys.length !== weights.length && weights.at(-1) === 0) weights.pop();
    if (keys.length !== weights.length || !weights.every(Number.isFinite)) throw Error('无法核对生成标签 ' + modId);
    // PoB uses ordered tags for eligibility. Do not substitute these flags for PoE2DB drop weights.
    const tags = [...(line.match(/\btags = \{([^}]*)\}/)?.[1] ?? '').matchAll(/"([^"]+)"/g)].map(m => m[1]);
    spawn[modId] = { keys, weights, tags };
    if (!lookup.has(key)) lookup.set(key, []);
    lookup.get(key).push({ modId, group, keys, weights });
  }
}
const records = new Map();
const classCoverage = {};
let total = 0, mapped = 0;
for (const [slug, pools] of Object.entries(classes)) {
  if (!pools.essence && !['Ruby', 'Diamond', 'Emerald', 'Sapphire'].includes(slug)) continue;
  classCoverage[slug] = { total: 0, mapped: 0 };
  for (const row of pools.normal ?? []) {
    if (!(row.w > 0)) continue;
    total++;
    classCoverage[slug].total++;
    const key = affixLinkKey('normal', row);
    const tags = tagsByClass.get(slug);
    const hits = (lookup.get(identity(row.g, row.l, row.n, row.en)) ?? []).filter(candidate =>
      tags?.some(set => candidate.weights[candidate.keys.findIndex(k => set.has(k))] > 0));
    if (!key || hits.length !== 1) continue;
    const { modId, group } = hits[0];
    const id = JSON.stringify([key, modId, group]);
    if (!records.has(id)) records.set(id, { key, modId, group, classes: [] });
    records.get(id).classes.push(slug);
    classCoverage[slug].mapped++;
    mapped++;
  }
}
if (!mapped) throw new Error('缺少可确认的 PoB 普通词缀关联');
const result = { patch, sources, total, mapped, records: [...records.values()], attributes, baseTags, spawn, classCoverage };
writeFileSync(join(root, 'scripts', 'craft-normal-groups.json.gz'), gzipSync(JSON.stringify(result)));
console.log({ total, mapped, unique: records.size });
