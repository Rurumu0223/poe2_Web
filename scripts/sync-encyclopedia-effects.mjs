import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { setTimeout as delay } from 'node:timers/promises';
import { join, resolve } from 'node:path';
import { foldToSimplified, translateStatFallback } from '../l10n.mjs';
import { fetchGemCards, parseAffinityCards } from '../encyclopedia-effects.mjs';
import { translateAffinityLine } from '../unique-l10n.mjs';
import { smartFetch } from '../net-fetch.mjs';

const read = name => JSON.parse(gunzipSync(readFileSync(new URL('../l10n/' + name + '.json.gz', import.meta.url))));
const { patch, gems } = read('poe2db-mods');
const { stats } = read('trade2-mapping');
const languages = ['en', 'cn', 'tw'];
const [input, install, ...extras] = process.argv.slice(2);
if (!input || !install) throw new Error('用法 node scripts/sync-encyclopedia-effects.mjs 导出.json pob4agents2目录 [更多宝石英文名...]');
const output = new URL('./encyclopedia-effects.json.gz', import.meta.url);
const previous = JSON.parse(gunzipSync(readFileSync(output)));
const installRoot = resolve(install);
const engine = join(installRoot, 'runtime', 'engine');
const engineVersion = readFileSync(join(engine, 'PoE2', 'manifest.xml'), 'utf8').match(/<Version number="([^"]+)"/)?.[1];
const localized = Object.fromEntries(['cn','tw'].map(lang => [lang, JSON.parse(readFileSync(
  join(engine, 'Data', 'poe2', lang === 'tw' ? 'zh-rTW' : 'zh-rCN', 'gems.json'), 'utf8')).entries]));
const exported = JSON.parse(readFileSync(input, 'utf8'));
const engineCards = {};
const required = [];
// Some locale templates concatenate a damage range or repeat the first
// placeholder after a line break. Reject them before publishing the snapshot.
const valuesOf = text => (text.match(/-?\d+(?:\.\d+)?%?/g) ?? []);
function translatedEffect(text, lang) {
  if (lang === 'en') return text;
  const range = text.match(/^(\d+) to (\d+) base (Physical|Cold|Fire|Lightning|Chaos) Damage$/);
  if (range) {
    const kind = { Physical: '物理', Cold: '冰霜', Fire: '火焰', Lightning: '闪电', Chaos: '混沌' }[range[3]];
    return range[1] + '–' + range[2] + (lang === 'tw' ? ' 基礎' + kind.replace('闪电', '閃電') + '傷害' : ' 基础' + kind + '伤害');
  }
  const attack = text.match(/^Attack Damage: (\d+)%$/);
  if (attack) return (lang === 'tw' ? '攻擊傷害 ' : '攻击伤害 ') + attack[1] + '%';
  for (const candidate of new Set([text.replace(/\s*\n\s*/g, ' '), text])) {
    const translated = translateStatFallback(engine, installRoot, candidate, lang);
    if (!translated || translated === candidate) continue;
    const remaining = valuesOf(translated);
    if (valuesOf(text).every(value => {
      const index = remaining.indexOf(value);
      if (index < 0) return false;
      remaining.splice(index, 1);
      return true;
    }) && !remaining.some(v => v.includes('%'))) return translated;
  }
  return text;
}
for (const [id, row] of Object.entries(exported).sort()) {
  if (row.requiresCard) { required.push(row.name); continue; }
  const cards = {};
  for (const lang of languages) {
    const name = text => lang === 'en' ? text : localized[lang][text] ||
      (lang === 'cn' && foldToSimplified(localized.tw[text], installRoot)) || text;
    const lines = list => list.filter(s => !/\{\d/.test(s)).map(s => translatedEffect(s, lang));
    cards[lang] = {
      description: row.description ? [name(row.description)] : [],
      sections: row.sections.map(s => ({ title: name(s.title), effects: lines(s.effects) })).filter(s => s.effects.length),
      quality: lines(row.quality), alternateQuality: lines(row.alternateQuality),
    };
  }
  const { name, variantId, level, castTime, cooldown, mana, crit } = row;
  engineCards[id] = { name, variantId, level, castTime, cooldown, mana, crit, cards };
}
if (!engineVersion || Object.keys(engineCards).length < 1000) throw new Error('PoB2 宝石导出不完整');
if (extras.includes('--engine-only')) {
  if (previous.patch !== patch || required.some(name => !previous.gems[gems[name]?.s]?.cards?.en)) {
    throw new Error('编年史快照版本或必需卡片不匹配，请执行完整同步');
  }
  writeFileSync(output, gzipSync(JSON.stringify({ ...previous, patch, engineVersion, engineCards }), { level: 9 }));
  console.log('已重建 PoB2 宝石', Object.keys(engineCards).length);
  process.exit(0);
}
const byLang = {};
for (const lang of languages) {
  try {
    const page = await smartFetch('https://poe2db.tw/' + (lang === 'en' ? 'us' : lang) + '/Pale_Sovereigns_Demand');
    byLang[lang] = page.ok ? parseAffinityCards(page.body.toString('utf8'), lang) : {};
  } catch { byLang[lang] = {}; }
}
const affinities = {};
const options = stats.filter(row => row.d === 'explicit' && /^Grants (Lesser|Moderate|Greater) .+ Affinity$/.test(row.en));
if (!options.length || Object.keys(byLang.en).length !== options.length) throw new Error('英文亲和目录数量与 Trade2 不一致');
const affinityOrder = Object.keys(byLang.en);
const localizedAffinityRows = Object.fromEntries(languages.filter(lang => lang !== 'en').map(lang => {
  const rows = Object.values(byLang[lang]);
  if (rows.length !== affinityOrder.length) throw new Error('编年史亲和目录数量与英文目录不一致 ' + lang);
  return [lang, Object.fromEntries(affinityOrder.map((name, index) => [name, rows[index]]))];
}));
for (const { en, id } of options) {
  const expected = { Lesser: 3, Moderate: 5, Greater: 7 }[en.split(' ')[1]];
  const english = byLang.en[en];
  const prior = previous.affinities?.[en];
  if (prior && prior.id !== id) throw new Error('亲和身份变化，需要重新核对译文 ' + en);
  const translatedLine = translateAffinityLine(en, 'cn')?.replace(/^赋予/, '').replace(/亲和词缀$/, '亲和');
  const traditionalLine = translateAffinityLine(en, 'tw')?.replace(/^賦予/, '').replace(/親和詞綴$/, '親和');
  const priorMatches = prior && JSON.stringify(prior.en) === JSON.stringify(english);
  const record = { id };
  for (const lang of languages) {
    const key = lang === 'en' ? en : lang === 'cn' ? translatedLine : traditionalLine;
    const row = byLang[lang][key] ?? (lang === 'en' ? null : localizedAffinityRows[lang]?.[en])
      ?? (lang !== 'en' && priorMatches ? prior?.[lang] : null);
    if (!row?.tag || row.rewards.length !== expected || row.rewards.some(r => !r)
      || (lang !== 'en' && !translateAffinityLine(en, lang))) {
      throw new Error('请复核亲和分支 ' + en + ' ' + lang);
    }
    record[lang] = row;
  }
  affinities[en] = record;
}
// 1.0.1 corrected the English wording for Assault's attack-speed reward. The
// old translated pages still carry the correct meaning for this wording-only
// change. Keep the reviewed translations after matching the stable official ID.
const assault = affinities['Grants Greater Assault Affinity'];
if (assault?.en.rewards.includes('1% increased Attack Speed per Attack used Recently, up to 12%')) {
  assault.cn.rewards[4] = '近期每使用一次攻击，攻击速度提高 1%，上限为 12%';
  assault.tw.rewards[4] = '近期每使用一次攻擊，增加 1% 攻擊速度，最高 12%';
}

// Keep full three-language range cards for common gems and PoB formatting exceptions.
const bundled = {};
const names = ['Fireball', 'Lightning Arrow', 'Spark', 'Arc', 'Frostbolt', 'Comet', 'Frost Bomb', 'Raise Zombie',
  'Herald of Ice', 'Cast on Critical', 'Abiding Hex', 'Rapid Attacks I', 'Rapid Attacks II', 'Frantic Rapid Attacks',
  'Arcane Surge', 'Controlled Destruction', 'Bloodlust', 'Soul Extraction', 'Soulrend',
  'Daze', 'Reflection', 'Time Snap', 'Wild Protector', 'Azmerian Wolf', 'Abyssal Pact',
  'Skeletal Arsonist', 'Skeletal Sniper', 'Skeletal Reaver', 'Skeletal Brute', 'Skeletal Cleric',
  'Skeletal Frost Mage', 'Skeletal Storm Mage', ...required, ...extras];
for (const en of new Set(names)) {
  const slug = gems[en]?.s;
  const cards = await fetchGemCards(slug, { en });
  if (languages.some(lang => !cards[lang])) throw new Error('宝石三语不完整 ' + en + ' ' + Object.keys(cards));
  // The TW exclusion says Frenzy once although EN, CN and the PoB2 rule all require Power.
  if (en === 'Abiding Hex' && cards.en.description.join(' ').includes('already consume Power Charges')) {
    cards.tw.description = cards.tw.description.map(line =>
      line.replace('無法輔助本身已經會消耗狂怒球的技能', '無法輔助本身已經會消耗暴擊球的技能'));
  }
  bundled[slug] = { en, cards: Object.fromEntries(languages.map(lang => [lang, cards[lang]])) };
  await delay(350);
}
writeFileSync(output, gzipSync(JSON.stringify({ patch, affinities, engineVersion, engineCards, gems: bundled }), { level: 9 }));
console.log('亲和分支', options.length, 'PoB2 宝石', Object.keys(engineCards).length, '编年史完整卡片', Object.keys(bundled).length);
