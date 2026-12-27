// Build import-only PoB identities. A PoB weight of 1 means eligible, not a
// drop probability. Omit unmatched trade definitions and mixed eligibility.
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';

const root = fileURLToPath(new URL('..', import.meta.url));
const engine = process.env.POB2_ENGINE_DIR || join(process.env.POB2_INSTALL_ROOT || resolve(root, '..', 'pob4agents2'), 'runtime', 'engine');
const readGz = file => JSON.parse(gunzipSync(readFileSync(join(root, file))));
const { baseTags, patch } = readGz('scripts/craft-normal-groups.json.gz');
const { bases } = readGz('l10n/bases-index.json.gz');
const market = readGz('l10n/trade2-mapping.json.gz');
if (patch !== market.gamePatch) throw Error('PoB base tags and Trade2 patch differ');
const stats = new Map(market.stats.map(row => [row.id, row]));
const classes = new Map();
for (const { n, slug } of bases) {
  if (!classes.has(slug)) classes.set(slug, []);
  classes.get(slug).push(baseTags[n]);
}
const source = readFileSync(join(engine, 'PoE2/Data/ModBloodmarked.lua'));
const records = [];
const skipped = [];
const tokens = /[+-]?\([+-]?\d+(?:\.\d+)?-[+-]?\d+(?:\.\d+)?\)|[+-]?\d+(?:\.\d+)?/g;
for (const line of source.toString().split(/\r?\n/)) {
  if (!line.includes('weightKey')) continue;
  const [, id, side, name, raw, level, group] = line.match(/^\s*\["([^"]+)"\] = \{ type = "(Prefix|Suffix)", affix = "(.*?)", (.*?)statOrder = .*?level = (\d+), group = "([^"]+)"/);
  const keys = [...line.match(/weightKey = \{([^}]*)\}/)[1].matchAll(/"([^"]+)"/g)].map(m => m[1]);
  const weights = line.match(/weightVal = \{([^}]*)\}/)[1].split(',').filter(x => x.trim()).map(Number);
  if (keys.length !== weights.length || !weights.every(Number.isFinite)) throw Error(id);
  const slugs = [...classes].filter(([, tags]) => tags.every(list =>
    list && weights[keys.findIndex(key => list.includes(key))] > 0)).map(([slug]) => slug);
  const hash = line.match(/tradeHashes = \{ \[(\d+)\]/)?.[1];
  const stat = stats.get('explicit.stat_' + hash);
  const en = [...raw.matchAll(/"([^"]+)"/g)].map(m => m[1]).join('\n')
    .replace(/-\((\d+)-(\d+)\)/g, '(-$1--$2)');
  const rolls = en.match(tokens) ?? [];
  const localize = text => {
    if (!text || (text.match(/#/g) ?? []).length !== rolls.length) return null;
    let i = 0;
    return text.replace(/\+?#/g, () => rolls[i++]);
  };
  const tw = localize(stat?.tw), cn = localize(stat?.cn);
  if (!slugs.length || !tw || !cn || stat.en.replace(/\+#/g, '#') !== en.replace(tokens, '#')) {
    skipped.push(id);
    continue;
  }
  records.push({ id, g: side === 'Prefix' ? 1 : 2, n: name, l: Number(level), f: [group],
    en, tw, cn, classes: slugs, tradeHash: hash });
}
if (!records.length) throw Error('No verified bloodmarked modifiers');
const result = { patch, source: 'ModBloodmarked.lua', sha256: createHash('sha256').update(source).digest('hex'), records };
writeFileSync(join(root, 'scripts/bloodmarked-imports.json'), JSON.stringify(result, null, 2) + '\n');
console.log({ verified: records.length, skipped });
