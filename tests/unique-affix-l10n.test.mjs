import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { gunzipSync, gzipSync } from 'node:zlib';
import { jewelModsByLang } from '../dist/jewel-compare.js';
import { translateStatFallback } from '../l10n.mjs';
import { clearAffixCache, enrichItemAffixes, translateTradeStatReverse } from '../mod-affixes.mjs';
import { buildTradeDraftFromItem, compileTradeLink, getTradeUniqueTemplate, listTradeUniques, searchTradeStats } from '../trade-search.mjs';
import { parseGameItemClipboard } from '../game-item-import.mjs';
import { tradeRolls } from '../trade-affix-links.mjs';

const rootDir = fileURLToPath(new URL('..', import.meta.url));
const ctx = { baseRoot: rootDir };
const tradeFile = 'trade2-mapping.json.gz';

test('every indexed unique template reverses without leaving a placeholder or inventing a roll', () => {
  const { stats } = JSON.parse(gunzipSync(readFileSync(join(rootDir, 'l10n', tradeFile))));
  const byId = new Map(stats.map(s => [s.id, s]));
  const uniques = listTradeUniques(ctx);
  assert.ok(uniques.length >= 508);
  assert.equal(translateTradeStatReverse({ rootDir }, '起手打擊目標時造成冰凍', ['explicit'], { requireMatch: true }),
    'Freezes targets with Opening Blows, no more than once per enemy');
  const roll = t => t.replace(/\(([+-]?\d+(?:\.\d+)?)\s*[-–—]\s*([+-]?\d+(?:\.\d+)?)\)/g, '$1').replaceAll('+-', '-');
  const numbers = t => (t.match(/[+-]?\d+(?:\.\d+)?/g) ?? []).map(Number);
  for (const uniqueRecord of uniques) {
    for (const [group, domains] of [['imp', ['implicit', 'skill', 'enchant']], ['exp', ['explicit', 'desecrated']]]) {
      for (const mod of uniqueRecord[group]) {
        for (const lang of ['tw', 'cn']) assert.match(mod[lang] ?? '', /\p{Script=Han}/u, uniqueRecord.name + ' ' + mod.en);
        const en = roll(mod.en);
        const rolls = tradeRolls(byId.get(mod.statId)?.en ?? '', en) ?? [];
        for (const template of [mod.en, mod.tw, mod.cn, ...(mod.localeAliases ?? [])]) {
          let i = 0;
          const actual = roll(template).replace(/[+-]?#/g, () => String(rolls[i++]?.[0] ?? '#'));
          const mapped = translateTradeStatReverse({ rootDir }, actual, domains, { uniqueRecord, requireMatch: true });
          const context = uniqueRecord.name + ' / ' + actual;
          assert.ok(mapped && !mapped.includes('#'), context);
          assert.deepEqual(numbers(mapped), numbers(en), context);
        }
      }
    }
  }
});

test('supplemental unique translations survive copy, market drafts and offline item cards', () => {
  const read = (name, lines) => {
    const unique = listTradeUniques(ctx).find(x => x.name === name);
    const { item, warnings } = parseGameItemClipboard(['Rarity: Unique', name, unique.baseName, '--------',
      'Item Level: 82', '--------', ...lines].join('\n'), ctx);
    assert.deepEqual(warnings, []);
    return item;
  };
  const dual = read('Double Vision', ['{ 傳奇詞綴 }', '當你裝填時，觸發雙靈波動，交替獲得3(2-6)冰冷波動或6(2-6)火焰波動']);
  assert.deepEqual(dual.affixData.groups.others.map(row => row.values), [[3, 6]]);
  assert.match(dual.affixData.groups.others[0].linesByLang.cn[0], /3 次冰霜.*6 次火焰/);
  const negative = getTradeUniqueTemplate(ctx, { name: 'Blistering Bond' }).stats.find(r => r.statId === 'explicit.stat_4220027924');
  assert.deepEqual([negative.tierLadder.minRoll, negative.tierLadder.maxRoll], [-15, -10]);
  const shield = read('Aegis Aurora', ['賦予技能: 舉盾']);
  assert.equal(shield.affixData.groups.implicits[0].text, 'Grants Skill: Raise Shield');
  for (const [name, skill, id] of [
    ['Choir of the Storm', '雷彈', 'skill.unique_breach_lightning_bolt'],
    ['Earthbound', '雷彈', 'skill.lightning_bolt'],
    ['Corpsewade', '分解', 'skill.corpse_cloud_triggered'],
    ['Cursecarver', '分解', 'skill.corpse_cloud'],
  ]) {
    const [row] = buildTradeDraftFromItem(read(name, ['賦予技能: 等級 17 ' + skill]), { ctx }).stats;
    assert.deepEqual([row.statId, row.matchStatus, row.min], [id, 'matched', 17]);
  }
  const storm = getTradeUniqueTemplate(ctx, { name: 'Byrnabas' }).stats.find(x => x.domain === 'skill');
  assert.equal(storm.matchStatus, 'ambiguous');
  assert.equal(storm.candidates.length, 2);
  assert.deepEqual([storm.tierLadder.minRoll, storm.tierLadder.maxRoll], [1, 20]);
  const draft = { realm: 'intl', league: 'Standard', isUnique: true, uniqueName: 'Byrnabas', stats: [{ ...storm, enabled: true, min: 17 }] };
  assert.equal(compileTradeLink(draft, ctx).requiresConfirmation, true);
  for (const u of listTradeUniques(ctx)) for (const group of ['imp', 'exp']) {
    for (const mod of u[group].filter(m => m.localeSource)) {
      const line = mod.en.replace(/\(([+-]?\d+(?:\.\d+)?)-([+-]?\d+(?:\.\d+)?)\)/g, '$2').replaceAll('+-', '-');
      const item = uniqueItem(u.name, u.baseName, u.category, [line], group === 'imp' ? 1 : 0);
      const [row] = Object.values(enrichItemAffixes({ rootDir }, item).affixData.groups).flat();
      for (const lang of ['cn', 'tw']) assert.match(row.linesByLang[lang].join(''), /\p{Script=Han}/u, u.name + ' ' + line);
    }
  }
});

function uniqueItem(title, baseName, type, lines, implicitCount = 0) {
  return { rarity: 'UNIQUE', title, baseName, type, raw: [`Implicits: ${implicitCount}`, ...lines].join('\n') };
}

test('Heart of the Well, Prism and passive options localize only the actual jewel rolls', () => {
  const item = uniqueItem('Heart of the Well', 'Diamond', 'Jewel', [
    '{desecrated}{range:1}(1-2)% increased Movement Speed',
    '{desecrated}{range:0.666667}Gain (9-15)% of Damage as Extra Cold Damage',
    '{desecrated}{range:0}(2-3)% increased Cast Speed',
    '{desecrated}{range:0.6}(15-25)% increased Exposure Effect',
  ]);
  const enriched = enrichItemAffixes({ rootDir }, item);
  for (const lang of ['tw', 'cn']) {
    const result = jewelModsByLang(enriched, lang);
    assert.equal(result.translated.length, 4);
    assert.ok(result.translated.every(text => /\p{Script=Han}/u.test(text)));
    assert.deepEqual(result.translated.map(text => Number(text.match(/\d+/)[0])), [2, 13, 2, 21]);
  }
  const draft = buildTradeDraftFromItem({ ...item, ...enriched }, { ctx });
  assert.ok(draft.stats.every(x => x.statId.startsWith('desecrated.stat_')));
  assert.deepEqual(draft.stats.map(x => x.min), [2, 13, 2, 21]);
  for (const [name, line, id] of [
    ['Megalomaniac', '{enchant}Allocates Vial of Blood', 'enchant.stat_2954116742|6475'],
    ['Prism of Belief', '{range:0.5}+(1-3) to Level of all Firestorm Skills', 'explicit.stat_448592698|29'],
  ]) {
    const input = uniqueItem(name, 'Diamond', 'Jewel', [line], name === 'Megalomaniac' ? 1 : 0);
    const jewel = enrichItemAffixes({ rootDir }, input);
    for (const lang of ['cn', 'tw']) assert.doesNotMatch(jewelModsByLang(jewel, lang).translated[0], /[a-z]{3}/i);
    assert.equal(buildTradeDraftFromItem({ ...input, ...jewel }, { ctx }).stats[0].statId, id);
  }
});

test('PoB group and version selections exclude old or inactive jewel effects', () => {
  const item = uniqueItem('The Adorned', 'Diamond', 'Jewel', [
    '{version:1}Historical',
    '{version:2}{variant:1}{group:1}Inactive',
    '{version:2}{variant:2}{group:1}{range:0.5}(3-29)% increased Effect of Jewel Socket Passive Skills',
    '{version:2}{variant:2}{group:1}containing Corrupted Rare Jewels',
  ]);
  item.raw = 'Selected Version: 2\nSelected Variant Group: 1=2\n' + item.raw;
  const jewel = enrichItemAffixes({ rootDir }, item);
  const { stats, translated } = jewelModsByLang(jewel, 'cn');
  assert.equal(stats.length, 2);
  assert.match(translated[0], /16%/);
  assert.match(translated[1], /稀有/);
  assert.doesNotMatch(translated.join(''), /魔法/);
});

test('all eight ordinary and time-lost jewel pools render both Chinese locales from rolled PoB templates', () => {
  const { classes } = JSON.parse(gunzipSync(readFileSync(join(rootDir, 'l10n/poe2db-mods.json.gz'))));
  const slugs = Object.keys(classes).filter(k => /^(?:Time-Lost_)?(?:Ruby|Emerald|Diamond|Sapphire)$/.test(k));
  assert.equal(slugs.length, 8);
  for (const slug of slugs) for (const [pool, rows] of Object.entries(classes[slug])) for (const row of rows) {
    const implicit = pool.startsWith('corrupt');
    const tags = (implicit ? '{corrupted}' : '') + (pool === 'normal' ? '' : '{' + pool + '}')
      + (row.g === 1 ? '{prefix}' : row.g === 2 ? '{suffix}' : '');
    const lines = row.en.replace('minion area of effect +% [3,6]', 'Minions have (3-6)% increased Area of Effect').split('\n');
    const item = { rarity: 'RARE', baseName: slug.replaceAll('_', ' '), type: 'Jewel',
      raw: ['Implicits: ' + (implicit ? lines.length : 0), ...lines.map(l => tags + '{range:0.5}' + l)].join('\n') };
    const result = enrichItemAffixes({ rootDir }, item);
    assert.equal(result.affixData.slug, slug);
    const records = Object.values(result.affixData.groups).flat();
    assert.equal(records.length, 1, row.en);
    assert.equal(records[0].pool, pool, row.en);
    for (const lang of ['cn', 'tw']) {
      const { stats, translated } = jewelModsByLang(result, lang);
      assert.equal(stats.length, lines.length, row.en);
      assert.ok(translated.every(s => /\p{Script=Han}/u.test(s) && !/[a-z]{3}|\(\d+-\d+\)/i.test(s)), row.en + ' / ' + translated);
    }
  }
});

test('all 97 named affinity options keep distinct English identities, Chinese names and Trade2 IDs', () => {
  const { stats } = JSON.parse(gunzipSync(readFileSync(join(rootDir, 'l10n', tradeFile))));
  const options = stats.filter(row => row.d === 'explicit' && /^Grants (Lesser|Moderate|Greater) .+ Affinity$/.test(row.en));
  assert.equal(options.length, 97);

  for (const [lang, query] of [['cn', '亲和词缀'], ['tw', '親和詞綴'], ['en', 'Affinity']]) {
    const result = searchTradeStats(ctx, { query, domain: 'explicit', limit: 80 });
    const page2 = searchTradeStats(ctx, { query, domain: 'explicit', limit: 80, offset: result.nextOffset });
    const byId = new Map([...result.items, ...page2.items].map(row => [row.id, row]));
    const displayNames = new Set();
    for (const row of options) {
      const hit = byId.get(row.id);
      assert.equal(hit?.texts.en, row.en);
      displayNames.add(hit.texts[lang]);
      if (lang !== 'en') assert.ok(!/Affinity/.test(hit.texts[lang]), row.id);
    }
    assert.equal(displayNames.size, options.length);
  }
});

test('an imported Pale Sovereign keeps the selected branches and never treats random grants as search options', () => {
  const lines = [
    'Grants Lesser Molten Affinity',
    'Grants Moderate Molten Affinity',
    'Grants Greater Molten Affinity',
    'Grants a random Lesser Affinity',
    'Grants a random Moderate Affinity',
    'Grants (0-1) random Greater Affinity',
    'Grants Lesser Unknown Affinity',
  ];
  const item = uniqueItem("Pale Sovereign's Demand", 'Diamond', 'Jewel', lines);
  const enriched = enrichItemAffixes({ rootDir }, item);
  assert.equal(enriched.names.tw, '蒼白君主的號令');
  assert.equal(enriched.names.cn, '苍白王谕');
  assert.deepEqual(enriched.affixData.groups.others.map(mod => mod.linesByLang.en[0]), lines);
  const mods = enriched.affixData.groups.others;
  assert.equal(mods[0].linesByLang.cn[0], '赋予次级熔火亲和词缀');
  assert.equal(mods[1].linesByLang.tw[0], '賦予中階熔火親和詞綴');
  assert.equal(mods[2].linesByLang.cn[0], '赋予高阶熔火亲和词缀');
  assert.match(mods[3].linesByLang.cn[0], /1 个随机次级/);
  assert.match(mods[4].linesByLang.tw[0], /1 個隨機中階/);
  assert.match(mods[5].linesByLang.tw[0], /\(0-1\) 個隨機高階/);
  assert.equal(mods[6].linesByLang.cn[0], lines[6]);
  const single = uniqueItem(item.title, item.baseName, item.type, [lines[0]]);
  const jewel = enrichItemAffixes({ rootDir }, single);
  assert.deepEqual(jewelModsByLang(jewel, 'tw'), {
    stats: [lines[0]], translated: ['賦予次級熔火親和詞綴'],
  });

  const draft = buildTradeDraftFromItem({ ...item, ...enriched }, { ctx, league: 'Standard' });
  const ids = ['explicit.stat_1867001943|1', 'explicit.stat_3850797892|1', 'explicit.stat_2541588780|1'];
  assert.deepEqual(draft.stats.map(row => row.statId), [...ids, null, null, null, null]);
  assert.equal(draft.stats[0].officialTextByLang.en, lines[0]);
  const compiled = compileTradeLink({
    ...draft, stats: draft.stats.slice(0, 3).map(row => ({ ...row, enabled: true })),
  }, ctx);
  assert.deepEqual(compiled.queryPayload.query.stats[0].filters, ids.map(id => ({ id })));
});

test('unique display fallback preserves actual rolls, fixed constants and slot group', () => {
  const lines = [
    '34% increased Stun Buildup',
    '1% more Unarmed Damage per 5 Strength',
    '2% more Unarmed Damage per 5 Strength',
    "Has 8 to 12 Physical damage, +3 to +4 per Boss's Face Broken",
  ];
  const item = uniqueItem('Facebreaker', 'Stocky Mitts', 'Gloves', lines);
  const enriched = enrichItemAffixes({ rootDir }, item);
  const { others } = enriched.affixData.groups;
  assert.deepEqual(others.map(mod => mod.lines[0]), lines);
  assert.deepEqual(others[0].linesByLang, { en: [lines[0]], tw: ['增加34%暈眩累積'], cn: ['增加34%晕眩累积'] });
  assert.deepEqual(others[0].values, [34]);
  assert.equal(others[0].affixType, 'other');
  assert.equal(others[0].modId, null);
  assert.match(others[1].linesByLang.cn[0], /5.*1%/);
  assert.equal(others[2].linesByLang.cn[0], lines[2]);
  assert.equal(others[3].linesByLang.cn[0], lines[3]);
});

test('PoB parameter IDs preserve reordered rolls, fixed conditions and signed values', t => {
  const dir = mkdtempSync(join(tmpdir(), 'poe2-stats-l10n-'));
  const locale = join(dir, 'Data', 'poe2', 'zh-rCN');
  const path = join(locale, 'stats.json');
  mkdirSync(locale, { recursive: true });
  writeFileSync(path, JSON.stringify({ entries: {
    "the enemy's Power for {1} seconds, up to a total of {0}": '上限 {0}，持续 {1} 秒',
    'Adds 1 per {2} Items': '每 {2} 件物品增加 1',
    '{0} to Accuracy Rating': '{0:+d} 命中值',
    'Gain {1} Explosive Rhythm every {0} time you use a Grenade Skill': '每使用 {0} 次，获得 {1} 层',
  } }));
  t.after(() => {
    clearAffixCache();
    unlinkSync(path);
    for (const target of [locale, join(dir, 'Data', 'poe2'), join(dir, 'Data'), dir]) rmdirSync(target);
  });
  const translate = text => translateStatFallback(dir, undefined, text, 'cn');
  assert.equal(translate("the enemy's Power for 20 seconds, up to a total of 500"), '上限 500，持续 20 秒');
  assert.equal(translate('Adds 1 per 4 Items'), '每 4 件物品增加 1');
  assert.equal(translate('Adds 2 per 4 Items'), 'Adds 2 per 4 Items');
  assert.equal(translate('+75 to Accuracy Rating'), '+75 命中值');
  assert.equal(translate('-300 to Accuracy Rating'), '-300 命中值');
  assert.equal(translate('Gain 1 Explosive Rhythm every 2 time you use a Grenade Skill'), '每使用 2 次，获得 1 层');
});

test('unique grant and reduction descriptions use the correct language, conditions and sign', () => {
  const item = uniqueItem("Berek's Grip", 'Two-Stone Ring', 'Ring', [
    'Hits against you have 47% reduced Critical Hit Chance while you are Chilled',
    'Wind Skills which can be boosted by Elemental Ground Surfaces count',
    'as being boosted by Shocked Ground',
  ]);
  const { others } = enrichItemAffixes({ rootDir }, item).affixData.groups;
  assert.match(others[0].linesByLang.tw[0], /冰緩.*減少 47%/);
  assert.match(others[1].linesByLang.tw[0], /疾風技能/);
  assert.match(others[2].linesByLang.tw[0], /感電地面/);
  const grantItem = uniqueItem('Sands of Silk', 'Silk Slippers', 'Boots', ['Grants Skill: Level 1 Sand Blink']);
  const [grant] = enrichItemAffixes({ rootDir }, grantItem).affixData.groups.others;
  assert.match(grant.linesByLang.cn[0], /1 沙之闪现/);
  assert.match(grant.linesByLang.tw[0], /1 沙影之瞬/);
});

test('complete unique sentences retain per-line rolls and reject missing, unrelated or tagged fragments', () => {
  const lines = [
    'Wind Skills which can be boosted by Elemental Ground Surfaces have:',
    '27% chance to count as being boosted by Ignited Ground,',
    '35% chance to count as being boosted by Shocked Ground,',
    '49% chance to count as being boosted by Chilled Ground',
  ];
  const localize = texts => enrichItemAffixes({ rootDir },
    uniqueItem('The Taming', 'Prismatic Ring', 'Ring', texts)).affixData.groups.others;
  const mods = localize(lines);
  assert.deepEqual(mods.map(mod => mod.linesByLang.en[0]), lines);
  assert.deepEqual(mods.map(mod => mod.values), [[], [27], [35], [49]]);
  for (const lang of ['cn', 'tw']) {
    assert.match(mods[0].linesByLang[lang][0], /元素地面/);
    assert.match(mods[1].linesByLang[lang][0], /27%.*[点點]燃/);
    assert.match(mods[2].linesByLang[lang][0], /35%.*感[电電]/);
    assert.match(mods[3].linesByLang[lang][0], /49%.*冰[缓緩]/);
  }
  assert.equal(localize(lines.slice(0, 3))[0].linesByLang.cn[0], lines[0]);
  assert.equal(localize([...lines.slice(0, 3), '{custom}' + lines[3]])[0].linesByLang.cn[0], lines[0]);
  assert.equal(localize(['Has 4 Augment Sockets'])[0].linesByLang.tw[0], '具有 4 個增幅插槽');
});

test('unique display fallback separates domains, skips conflicts and reloads its cache', t => {
  const dir = mkdtempSync(join(tmpdir(), 'poe2-unique-l10n-'));
  const cache = join(dir, '.l10n-cache');
  const mapping = join(cache, tradeFile);
  mkdirSync(cache);
  t.after(() => {
    clearAffixCache();
    unlinkSync(mapping);
    rmdirSync(cache);
    rmdirSync(dir);
  });

  const en = '#% increased Test Value';
  const mappings = [
    { d: 'implicit', en, cn: '试验值提高 #%', tw: '試驗值提高 #%' },
    { d: 'explicit', en, cn: '样本值提高 #%', tw: '樣本值提高 #%' },
  ];
  const writeMappings = rows => writeFileSync(mapping, gzipSync(JSON.stringify({ stats: rows })));
  const line = '21% increased Test Value';
  const item = uniqueItem('Fixture Unique', 'Diamond', 'Jewel', [line, line], 1);
  const localize = () => enrichItemAffixes({ rootDir: dir }, item).affixData.groups;
  writeMappings(mappings);
  const groups = localize();
  assert.equal(groups.implicits[0].linesByLang.cn[0], '试验值提高 21%');
  assert.equal(groups.others[0].linesByLang.tw[0], '樣本值提高 21%');
  assert.equal(groups.implicits[0].affixType, 'implicit');

  writeMappings([...mappings, { d: 'explicit', en, cn: '另一个值提高 #%', tw: '另一個值提高 #%' }]);
  clearAffixCache();
  assert.equal(localize().others[0].linesByLang.cn[0], line);
});
