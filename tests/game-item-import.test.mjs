import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createGameItemHistory } from '../game-item-history.mjs';
import { parseGameItemClipboard } from '../game-item-import.mjs';
import { enumerateClassAffixes, parseBaseImplicits, translateTradeStatReverse } from '../mod-affixes.mjs';
import { affinityClientLines } from '../unique-l10n.mjs';
import { affinityCatalog } from '../encyclopedia-effects.mjs';
import { buildTradeDraftFromItem, compileTradeLink, listTradeUniques, queryTradeBases } from '../trade-search.mjs';
import { craftCatalog } from '../craft-catalog.mjs';
import { normalizeCraftItem } from '../craft-item.mjs';
import { evaluateCraft, craftActions } from '../craft-rules.mjs';
import { GAME_ITEM_PARSER_VERSION } from '../game-item-import.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const ctx = { baseRoot: root, dataDir: root };

const jewelInstructions = '放置到一個天賦樹的珠寶插槽中以產生效果。右鍵點擊以移出插槽。';
const paleCopy = [
  '物品種類: 珠寶', '稀有度: 傳奇', '蒼白君主的號令', '鑽石', '--------', '僅限: 1',
  '--------', '物品等級: 82', '--------',
  '{ 傳奇詞綴 }', '賦予低階閃避親和(...) — 無法變動的值',
  '{ 傳奇詞綴 }', '賦予中階渴望親和(...) — 無法變動的值',
  '{ 傳奇詞綴 }', '賦予高階不屈親和(...) — 無法變動的值',
  '--------', '她為了阻止甦醒衰敗所做的努力需要鮮血，', '而各國爭先恐後地響應她的號召。',
  '每一份貢品都是一縷新絲，助她解開血肉之瑕，', '不過，開拓未知領域，難免會有些失敗……',
  '--------', jewelInstructions,
].join('\n');

test('v10 Pale Sovereign history reparses eight apparent groups into exactly three verified options', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'poe2-affinity-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const history = createGameItemHistory({ filePath: join(dir, 'history.json'), reparse: text => parseGameItemClipboard(text, ctx) });
  await history.add({ id: 'record', parserVersion: 10, item: { id: 'pale' }, rawText: paleCopy, warnings: ['8 组词缀尚未匹配，已保留原文。'] });
  const [{ item, rawText, warnings, id }] = await history.list();
  assert.equal(rawText, paleCopy);
  assert.equal(id, 'record');
  assert.equal(item.id, 'pale');
  assert.deepEqual(warnings, []);
  assert.ok(item.properties.includes('Limited to: 1'));
  assert.doesNotMatch(item.raw, /珠寶插槽|鮮血|失敗|無法變動/);
  assert.deepEqual(item.affixData.groups.others.map(m => m.linesByLang.tw[0]),
    ['賦予低階閃避親和', '賦予中階渴望親和', '賦予高階不屈親和']);
  assert.equal(item.affixData.groups.others[0].clipboard.lines[0], '賦予低階閃避親和(...) — 無法變動的值');
  const draft = buildTradeDraftFromItem(item, { ctx });
  assert.deepEqual(draft.stats.map(r => r.statId), ['explicit.stat_1867001943|10', 'explicit.stat_3850797892|22', 'explicit.stat_2541588780|17']);
  for (const lang of ['tw', 'cn', 'en']) {
    assert.deepEqual(draft.stats.map(r => r.textByLang[lang]), item.affixData.groups.others.map(m => m.linesByLang[lang][0]));
  }
  assert.equal(draft.stats[2].officialTextByLang.en, 'Grants Greater Defiance Affinity');
  assert.ok(draft.stats.every(r => r.matchStatus === 'matched'));
  const unknown = parseGameItemClipboard(paleCopy.replace('低階閃避', '低階未收錄'), ctx);
  assert.match(unknown.warnings.join(), /1 组词缀/);
  assert.equal(unknown.item.affixData.groups.others[0].clipboard.mapping, 'unmapped');
});

test('all affinity options resolve independently in client and project wording without rank collisions', () => {
  const options = affinityCatalog();
  assert.equal(options.length, 97);
  for (const { names } of options) {
    const en = 'Grants ' + names.en;
    const client = affinityClientLines(en);
    for (const line of [en, client.tw, client.cn, '賦予' + names.tw, '赋予' + names.cn]) {
      assert.equal(translateTradeStatReverse({ rootDir: root }, line, ['explicit'], { requireMatch: true }), en, line);
    }
  }
});

test('jewel instructions and fixed-value annotations do not become stats or hide real modifiers', () => {
  const jewel = ['物品種類: 珠寶', '稀有度: 稀有', '暮色精華', '藍寶石', '--------', '物品等級: 81', '--------',
    '{ 前綴 "怨恨的"(階層：1) — 傷害,暴擊,異常狀態 }', '增加17(12-18)%你以暴擊施加之傷害型異常狀態的幅度',
    '{ 後綴 "能量之"(階層：1) — 魔力 }', '增加12(8-12)%魔力回復率',
    '{ 後綴 "習慣之"(階層：1) — 異常狀態 }', '增加等同於你8(8-12)%最大能量護盾的異常狀態門檻', '--------'];
  for (const footer of [jewelInstructions, '放置到一个天赋树的珠宝插槽中以产生效果。右键点击以移出插槽。',
    'Place into an allocated Jewel Socket on the Passive Skill Tree. Right click to remove from the Socket.']) {
    const { item, warnings } = parseGameItemClipboard([...jewel, footer].join('\n'), ctx);
    assert.deepEqual(warnings, []);
    const { prefixes, suffixes, others } = item.affixData.groups;
    assert.deepEqual([prefixes.length, suffixes.length, others.length], [1, 2, 0]);
    assert.equal(buildTradeDraftFromItem(item, { ctx }).stats.length, 3);
  }
  const { item, warnings } = parseGameItemClipboard(['稀有度: 傳奇', '藍焰護腕', '金鑄腕帶', '--------',
    '物品等級: 79', '--------', '{ 傳奇詞綴 — 元素,火焰,異常狀態 }',
    '擊中造成的冰冷傷害也會貢獻至易燃和點燃幅度 — 無法變動的值'].join('\n'), ctx);
  assert.deepEqual(warnings, []);
  assert.equal(buildTradeDraftFromItem(item, { ctx }).stats[0].statId, 'explicit.stat_1888494262');
  const effect = 'Recover Energy Shield equal to 2% of Armour over 4 seconds when you Block';
  const aegis = parseGameItemClipboard(['Rarity: Unique', 'Aegis Aurora', 'Deified Crest Shield', '--------',
    'Item Level: 82', '--------', '{ Unique Modifier }', effect + ' — Unscalable Value'].join('\n'), ctx);
  assert.equal(aegis.item.affixData.groups.others[0].text, effect);
  assert.deepEqual(aegis.warnings, []);
  for (const [name, variant] of [['眼', 'Eye'], ['心', 'Heart'], ['靈', 'Mind']]) {
    const result = parseGameItemClipboard(['稀有度: 傳奇', '引導之掌：' + name, '神殿權杖', '--------',
      '物品等級: 82', '--------', '50% reduced Spirit'].join('\n'), ctx);
    assert.equal(result.item.name, 'Guiding Palm of the ' + variant);
    assert.deepEqual(result.warnings, []);
  }
});

const fallenFormation = `物品種類: 胸甲
稀有度: 傳奇
殞落之形
分層鎖甲
--------
品質: +20% (augmented)
護甲值: 596 (augmented)
閃避值: 539 (augmented)
--------
需求: 等級 54, 48 (unmet) 力量, 48 (unmet) 敏捷
--------
插槽: S S
--------
物品等級: 81
--------
增加5%最大生命 (rune)
生命值所受的15%傷害由魔力扣除 (rune)
--------
{ 固定詞綴 }
增加20(15-20)%冷卻時間恢復率
--------
賦予技能: 等級 20 傳承堅決
--------
{ 傳奇詞綴 — 護甲,閃避 }
增加116(90-125)%護甲值和閃避
{ 傳奇詞綴 }
+60精魂
{ 傳奇詞綴 — 能力 }
+20(10-20)點力量與敏捷
{ 傳奇詞綴 — 生命 }
9(8-12)每秒生命回復
{ 傳奇詞綴 — 攻擊,光環 }
你存在範圍內的友方獲得等同於
你主手武器傷害14(10-15)%的附加攻擊傷害
--------
"原諒我，弟兄們。我沒辦法帶上你們所有人。
我將背負奪走你們性命的帝國之刃，
直到帝國為每一條性命付出代價！"
- 奧格姆起義軍指揮官亞泰爾
--------
已汙染`;

test('The Fallen Formation separates flavour and corruption, and trades the actual wrapped main-hand roll once', () => {
  const { item, rawText, warnings } = parseGameItemClipboard(fallenFormation.replaceAll('\n', '\r\n'), ctx);
  assert.equal(rawText, fallenFormation);
  assert.equal(item.title, 'The Fallen Formation');
  assert.equal(item.corrupted, true);
  assert.equal(item.itemLevel, 81);
  assert.equal(item.runes.length, 2);
  assert.deepEqual(warnings, []);
  assert.ok(item.properties.includes('Armour: 596 (augmented)'));
  assert.ok(item.properties.includes('Evasion: 539 (augmented)'));
  assert.doesNotMatch(item.raw, /弟兄|帝國|指揮官|已汙染|14\(10-15\)/);
  assert.match(item.raw, /\nCorrupted$/);
  const { implicits, others } = item.affixData.groups;
  assert.equal(implicits.length, 4);
  assert.equal(implicits.find(r => r.text.includes('Cooldown Recovery Rate')).rollPct, 100);
  assert.equal(implicits.filter(r => r.text === 'Grants Skill: Level 20 Enduring Legacy').length, 1);
  assert.deepEqual(others.map(r => r.values), [[116], [60], [20], [9], [14]]);
  assert.deepEqual(others.map(r => r.rangeText), ['90–125', null, '10–20', '8–12', '10–15']);
  assert.equal(others.at(-1).rollPct, 80);
  assert.match(others.at(-1).linesByLang.tw[0], /主手武器傷害14%/);
  const draft = buildTradeDraftFromItem(item, { ctx });
  const damageId = 'explicit.stat_3868419741';
  assert.equal(draft.stats.length, 9);
  assert.equal(draft.stats.filter(s => s.statId === damageId).length, 1);
  const damage = draft.stats.find(s => s.statId === damageId);
  assert.equal(damage.matchStatus, 'matched');
  damage.enabled = true;
  const filters = compileTradeLink(draft, ctx).queryPayload.query.stats.flatMap(g => g.filters);
  assert.deepEqual(filters.filter(row => row.id === damageId), [{ id: damageId, value: { min: 14 } }]);
});

test('normal and advanced copies use complete localized templates, never joining independent rows or header boundaries', () => {
  const en = "Allies in your Presence gain added Attack Damage equal\nto 14% of your main hand Weapon's damage";
  const cn = '你存在范围内的友方获得等同于\n你主手武器伤害14(10-15)%的附加攻击伤害';
  const unique = mods => parseGameItemClipboard(`Rarity: Unique\nThe Fallen Formation\nLamellar Mail\n--------\nItem Level: 81\n--------\n${mods}`, ctx).item;
  for (const text of [en, cn]) {
    const item = unique(`+60 to Spirit\n${text}\n9 Life Regeneration per second\n--------\nA short story.\n--------\n已污染`);
    assert.deepEqual(item.affixData.groups.others.map(r => r.values), [[60], [14], [9]]);
    assert.equal(item.corrupted, true);
    assert.doesNotMatch(item.raw, /short story/);
    for (const delimiter of ['--------', '{ Unique Modifier }']) {
      const separated = unique(text.replace('\n', '\n' + delimiter + '\n'));
      assert.equal(separated.affixData.groups.others.length, 2);
    }
  }
  const separate = unique('{ Unique Modifier }\n+60 to Spirit\n9 Life Regeneration per second\n--------\nUnknown modifier\n--------\n已聖化');
  assert.equal(separate.sanctified, true);
  assert.equal(separate.affixData.groups.others.length, 3);
  assert.equal(separate.affixData.groups.others.at(-1).text, 'Unknown modifier');
  const simplified = parseGameItemClipboard('稀有度：传奇\n溃灭之阵\n层叠锁甲\n--------\n护甲值：596\n闪避值：539\n--------\n物品等级：81\n--------\n' + cn + '\n--------\n“文案 1”\n— 作者\n--------\n已腐化', ctx).item;
  assert.deepEqual(simplified.properties.slice(0, 2), ['Armour: 596', 'Evasion: 539']);
  assert.equal(simplified.affixData.groups.others.length, 1);
  assert.equal(simplified.corrupted, true);
});

test('v8 captured uniques are re-parsed from the saved clipboard without replacing history identity', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'poe2-unique-copy-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const filePath = join(directory, 'history.json');
  const previous = await createGameItemHistory({ filePath }).add({
    parserVersion: 8, rawText: fallenFormation, item: { id: 'old-chest', corrupted: false },
  });
  const history = createGameItemHistory({ filePath, reparse: text => parseGameItemClipboard(text, ctx) });
  await history.list();
  const [saved] = await createGameItemHistory({ filePath }).list();
  assert.equal(saved.parserVersion, GAME_ITEM_PARSER_VERSION);
  assert.equal(saved.id, previous.id);
  assert.equal(saved.capturedAt, previous.capturedAt);
  assert.equal(saved.rawText, previous.rawText);
  assert.equal(saved.item.id, previous.item.id);
  assert.equal(saved.item.corrupted, true);
  assert.equal(saved.item.affixData.groups.others.length, 5);
});

const sampleEnglish = `Rarity: Rare
Doom Loop
Iron Ring
--------
Quality: +20% (augmented)
--------
Requires Level 82
--------
Item Level: 82
--------
Adds 1 to 4 Physical Damage to Attacks
--------
+94 to maximum Life
+34% to Fire Resistance
--------
Corrupted`;

const sampleAdvancedTraditional = `物品種類: 長杖
稀有度: 稀有
遺忘 靈曲
麻木長杖
--------
品質: +20% (augmented)
--------
需求: 等級 64, 62 (augmented) 智慧
--------
插槽: S S
--------
物品等級: 81
--------
增加50%法術傷害 (rune)
+1全部法術技能等級 (rune)
--------
賦予技能: 等級 17 超能新星
--------
{ 已破裂 前綴 "巫師的"(階層：1) — 法術,寶石 }
+4全部法術技能等級
{ 前綴 "通電的"(階層：2) — 傷害,元素,閃電 }
獲得等同於傷害49(49-54)%的額外閃電傷害
{ 已褻瀆 前綴 "霜縛的"(階層：1) — 傷害,元素,冰冷 }
獲得等同於傷害60(55-60)%的額外冰冷傷害
{ 後綴 "滅絕之"(階層：2) — 法術,暴擊 }
增加83(80-89)%法術暴擊率
{ 後綴 "熟習之"(階層：1) }
減少35%能力值需求
{ 已工藝 後綴 "星辰之"(階層：1) }
獲得等同於15(11-16)%元素傷害的額外冰冷傷害
增加40(39-47)%施法速度
--------
破裂之物`;

test('clipboard sections preserve advanced groups without an item level, in any section order', () => {
  const missing = fallenFormation.replace('物品等級: 81', '');
  for (const text of [missing, missing + '\n--------\n物品等級: 81']) {
    const { item } = parseGameItemClipboard(text, ctx);
    assert.equal(item.itemLevel, text === missing ? null : 81);
    assert.equal(item.affixData.groups.others.length, 5);
    assert.equal(item.affixData.groups.implicits.length, 4);
    assert.equal(item.affixData.groups.others.at(-1).rollPct, 80);
    assert.deepEqual(item.affixData.groups.others.at(-1).clipboard.keywords, ['攻擊', '光環']);
  }
  const conflict = parseGameItemClipboard(fallenFormation.replace('胸甲', '戒指'), ctx);
  assert.equal(conflict.item.importInfo.identity, 'conflict');
  assert.match(conflict.warnings.join(), /冲突/);
  assert.equal(conflict.item.tradeable, false);
  assert.equal(conflict.item.craftable, false);
  assert.throws(() => buildTradeDraftFromItem(conflict.item, { ctx }), /核对/);
  assert.throws(() => normalizeCraftItem(conflict.item, {}), /核对/);
  const unknown = fallenFormation.replace('殞落之形', '新的名字').replace('分層鎖甲', '新的甲');
  assert.throws(() => parseGameItemClipboard(unknown, ctx), /底材/);
  assert.equal(parseGameItemClipboard(unknown, { ...ctx, manual: true }).item.importInfo.identity, 'unmapped');
});

test('unknown multi-line effects retain a single advanced instance and numeric bounds', () => {
  const replaced = fallenFormation.replace(/你存在範圍內[^]*?的附加攻擊傷害/, '本季新詞\n未收錄14(10-15)%');
  const { item, warnings } = parseGameItemClipboard(replaced, ctx);
  const rows = item.affixData.groups.others;
  assert.equal(rows.length, 5);
  assert.equal(rows.at(-1).clipboard.mapping, 'unmapped');
  assert.equal(rows.at(-1).clipboard.lines.length, 2);
  assert.deepEqual(rows.at(-1).values, [14]);
  assert.deepEqual(rows.at(-1).ranges, [[10, 15]]);
  assert.match(warnings.join(), /保留原文/);
});

test('advanced titles preserve named sides, tier and source even without translations', () => {
  const { item } = parseGameItemClipboard(sampleAdvancedTraditional.replace('品質:', '長杖\n元素傷害: 10-20\n品質:'), ctx);
  assert.ok(item.properties.includes('Elemental Damage: 10-20'));
  assert.deepEqual(item.affixData.groups.others, []);
  const { prefixes, suffixes } = item.affixData.groups;
  assert.equal(prefixes[0].clipboard.name, '巫師的');
  assert.equal(prefixes[1].clipboard.tier, 2);
  assert.equal(suffixes[2].clipboard.lines.length, 2);
  assert.equal(suffixes[2].clipboard.side, 'suffix');
  const modified = sampleAdvancedTraditional.replace('增加40(39-47)%施法速度', '本季新效果40(39-47)%');
  const row = parseGameItemClipboard(modified, ctx).item.affixData.groups.suffixes.at(-1);
  assert.equal(row.clipboard.name, '星辰之');
  assert.equal(row.clipboard.mapping, 'unmapped');
  assert.deepEqual(row.sourceFlags, ['crafted']);
  assert.deepEqual(row.values, [15, 40]);
  const ring = parseGameItemClipboard('Item Class: Rings\nRarity: Rare\nName\nIron Ring\n--------\n{ Fractured Prefix Modifier "Virile" (Tier: 1) — Life }\n+132(120-139)生命上限\n{ 后缀 “测试之”（阶层：3） }\n新词条 9%', ctx).item;
  assert.equal(ring.importInfo.category, 'accessory.ring');
  assert.deepEqual(ring.affixData.groups.prefixes[0].families, ['IncreasedLife']);
  assert.equal(ring.affixData.groups.suffixes[0].clipboard.name, '测试之');
  assert.equal(ring.affixData.groups.suffixes[0].clipboard.tier, 3);
});

test('split socket headers preserve all sockets and count only S towards rune capacity', () => {
  for (const headers of ['Sockets: S\nSockets: S\nSockets: J', '插槽: J\n插槽: S\n插槽: S']) {
    const { item } = parseGameItemClipboard(sampleAdvancedTraditional.replace('插槽: S S', headers), ctx);
    assert.equal(item.sockets, headers.startsWith('Sockets') ? 'Sockets: S S J' : 'Sockets: J S S');
    assert.equal(item.affixData.sockets, item.sockets);
    assert.equal(item.runes.length, 2);
  }
  const { item } = parseGameItemClipboard(sampleAdvancedTraditional.replace('插槽: S S', '插槽: S\n插槽: J'), ctx);
  assert.equal(item.runes.length, 0);
});

test('game clipboard import resolves base, implicit, actual rolls and craft affix sides', () => {
  const result = parseGameItemClipboard(sampleEnglish, ctx);
  const { item } = result;
  assert.equal(item.baseName, 'Iron Ring');
  assert.equal(item.rarity, 'RARE');
  assert.equal(item.itemLevel, 82);
  assert.equal(item.quality, 20);
  assert.equal(item.corrupted, true);
  assert.equal(item.affixData.slug, 'Rings');
  assert.deepEqual(item.affixData.groups.implicits[0].values, [1, 4]);
  assert.deepEqual(item.affixData.groups.prefixes.map(row => [row.values, row.families]), [[[94], ['IncreasedLife']]]);
  assert.deepEqual(item.affixData.groups.suffixes.map(row => [row.values, row.families]), [[[34], ['FireResistance']]]);
  assert.deepEqual(result.warnings, []);
});

test('localized clipboard names and modifier sentences resolve through the bundled trilingual pools', () => {
  const base = queryTradeBases(ctx, {}).items.find(row => row.name === 'Iron Ring');
  const implicit = parseBaseImplicits(base.name, base.imp, { rootDir: root, dataDir: root }).implicitAffixes[0];
  const fire = enumerateClassAffixes({ rootDir: root, dataDir: root }, { slug: 'Rings', itemLevel: 82, pools: ['normal'] })
    .affixes.find(row => row.families.includes('FireResistance') && row.rollRanges[0][0] <= 34 && row.rollRanges[0][1] >= 34);
  const localizedImplicit = implicit.templates.cn.replace(/\([+-]?\d+(?:\.\d+)?-[+-]?\d+(?:\.\d+)?\)/, '1');
  const localizedFire = fire.cnTemplate.replace(/\([+-]?\d+(?:\.\d+)?-[+-]?\d+(?:\.\d+)?\)/, '34');
  const result = parseGameItemClipboard(`稀有度: 稀有
悲鸣指环
${base.names.cn}
--------
物品等级: 82
--------
${localizedImplicit}
--------
+94 最大生命
${localizedFire}`, ctx);
  assert.equal(result.item.baseName, 'Iron Ring');
  assert.equal(result.item.affixData.groups.implicits.length, 1);
  assert.equal(result.item.affixData.groups.suffixes[0].families.includes('FireResistance'), true);
  assert.equal(result.item.affixData.groups.suffixes[0].values[0], 34);
});

test('advanced Traditional Chinese clipboard keeps affix tags, rune effects, rolls and granted skill separate', () => {
  const { item, warnings, parserVersion } = parseGameItemClipboard(sampleAdvancedTraditional, ctx);
  assert.equal(parserVersion, GAME_ITEM_PARSER_VERSION);
  const groups = item.affixData.groups;
  assert.equal(item.baseName, 'Paralysing Staff');
  assert.equal(item.affixData.fractured, true);
  assert.deepEqual([groups.prefixes.length, groups.suffixes.length, groups.implicits.length, groups.others.length], [3, 3, 3, 0]);
  assert.deepEqual(groups.prefixes.map(row => [row.values, row.families[0], row.tier]), [
    [[4], 'IncreaseSocketedGemLevel', 1],
    [[49], 'LightningDamage', 2],
    [[60], 'ColdDamage', 1],
  ]);
  assert.deepEqual(groups.prefixes.map(row => row.sourceFlags), [['fractured'], [], ['desecrated']]);
  assert.deepEqual(groups.suffixes.map(row => row.affixType), ['suffix', 'suffix', 'suffix']);
  assert.deepEqual(groups.suffixes.map(row => row.values), [[83], [35], [15, 40]]);
  assert.equal(groups.suffixes[2].sourceFlags.includes('crafted'), true);
  assert.deepEqual(groups.implicits.map(row => row.tagKeys), [['rune'], ['rune'], ['implicit']]);
  assert.deepEqual(groups.implicits.slice(0, 2).map(row => row.origin?.names?.en), [
    'Greater Iron Rune',
    "Hedgewitch Assandra's Rune of Wisdom",
  ]);
  assert.deepEqual(groups.implicits.slice(0, 2).map(row => row.origin?.evidence), ['socket', 'socket']);
  assert.deepEqual(groups.implicits[0].linesByLang.cn, ['法术伤害提高 50%']);
  assert.equal(groups.implicits[2].linesByLang.en[0], 'Grants Skill: Level 17 Enervating Nova');
  assert.equal(groups.implicits[2].linesByLang.tw[0], '賦予技能: 等級 17 超能新星');
  assert.equal(groups.implicits[2].linesByLang.cn[0], '赋予技能: 等级 17 超能新星');
  assert.deepEqual(item.runes, ['Greater Iron Rune', "Hedgewitch Assandra's Rune of Wisdom"]);
  assert.equal(item.runeNames['Greater Iron Rune'].tw, '高階鍛鐵符文');
  // Resolved Granted Skill lives in implicits only (not duplicated in properties).
  assert.equal(item.properties.some(line => /^Granted Skill:/i.test(line)), false);
  assert.equal(item.properties.some(line => /^Requirements:\s\S/.test(line)), true);
  assert.deepEqual(warnings, []);

  // Divine Orb validation treats fixed Granted Skill implicit as non-rerollable base implicit.
  const catalog = craftCatalog({ rootDir: root }, item);
  const craft = normalizeCraftItem(item, catalog);
  const skillImp = craft.implicits.find(m => /^Grants Skill:/i.test(m.text ?? ''));
  assert.equal(skillImp?.baseImplicit, false);
  const divine = craftActions(catalog).find(a => a.kind === 'divine');
  assert.ok(divine);
  const check = evaluateCraft(craft, catalog, divine, {}, '');
  assert.ok(!check.impact?.excluded?.some(e => e.instanceId === skillImp.instanceId && e.reason === 'unresolved'));

  // Trade2 draft picks up the granted skill filter.
  const draft = buildTradeDraftFromItem(item, { ctx });
  assert.ok(draft.stats.some(r => r.statId === 'skill.enervating_nova' && r.min === 17));
});

test('advanced amulet anoint resolves into implicits and property normalization strips extra whitespace', () => {
  const { item, warnings } = parseGameItemClipboard(`物品種類: 項鍊
稀有度: 稀有
暴風 護心符
赤紅項鍊
--------
需求: 等級 43
--------
物品等級: 83
--------
{ 附魔 }
配置謹慎施法
--------
{ 固定詞綴 — 生命 }
2.9(2-4)每秒生命回復
--------
{ 前綴 "微光的"(階層：9) — 能量護盾 }
+20(15-20)最大能量護盾`, ctx);
  assert.deepEqual(warnings, []);
  assert.equal(item.affixData.groups.others.length, 0);
  assert.equal(item.affixData.groups.implicits.length, 2);
  const anoint = item.affixData.groups.implicits[0];
  assert.deepEqual(anoint.tagKeys, ['anoint']);
  assert.equal(anoint.linesByLang.en[0], 'Allocates Conservative Casting');
  assert.equal(anoint.linesByLang.tw[0], '配置謹慎施法');
  assert.equal(anoint.linesByLang.cn[0], '配置谨慎施法');
  assert.equal(item.properties[0], 'Requirements: 等級 43');

  const eng = parseGameItemClipboard(sampleEnglish, ctx);
  assert.ok(eng.item.properties.includes('Requirements: Level 82'));
});

test('stacked and ambiguous rune lines distinguish unique stacks from ambiguous candidates', () => {
  const ambig = parseGameItemClipboard(`物品種類: 長杖
稀有度: 稀有
測試長杖
麻木長杖
--------
插槽: S S
--------
物品等級: 81
--------
增加50%法術傷害 (rune)`, ctx);
  const ambigImp = ambig.item.affixData.groups.implicits[0];
  assert.equal(ambigImp.origin?.evidence, 'inferred');
  assert.ok(ambigImp.origin?.candidates?.length >= 2);
  assert.equal(ambig.item.properties.some(p => /^Rune:/i.test(p)), false);

  const uniqueStack = parseGameItemClipboard(`物品種類: 長杖
稀有度: 稀有
測試長杖
麻木長杖
--------
插槽: S S
--------
物品等級: 81
--------
增加80%法術傷害 (rune)`, ctx);
  assert.deepEqual(uniqueStack.item.runes, ['Iron Rune', 'Iron Rune']);
  assert.equal(uniqueStack.item.affixData.groups.implicits[0].origin?.names?.en, 'Iron Rune');
  assert.equal(uniqueStack.item.affixData.groups.implicits[0].origin?.evidence, 'socket');

  // Mixed-tier stacking (20+20 vs 16+24, and 50+50 vs 40+60) must NOT be claimed as identical runes.
  for (const line of ['增加40%法術暴擊率 (rune)', '增加100%法術傷害 (rune)']) {
    const mixedTier = parseGameItemClipboard(`物品種類: 長杖\n稀有度: 稀有\n疊插測試\n麻木長杖\n--------\n插槽: S S\n--------\n物品等級: 81\n--------\n${line}`, ctx);
    assert.deepEqual(mixedTier.item.runes, []);
    assert.equal(mixedTier.item.affixData.groups.implicits[0].origin?.evidence, 'inferred');
    assert.ok(mixedTier.item.affixData.groups.implicits[0].origin?.candidates?.length >= 2);
  }

  // Mixed known + unknown rune must preserve ALL {rune} lines without emitting partial Rune: headers.
  const mixedUnknown = parseGameItemClipboard(`物品種類: 長杖
稀有度: 稀有
混合測試
麻木長杖
--------
插槽: S S
--------
物品等級: 81
--------
增加50%法術傷害 (rune)
自訂未知符文效果+7 (rune)`, ctx);
  assert.deepEqual(mixedUnknown.item.runes, []);
  assert.equal(mixedUnknown.item.affixData.groups.implicits.length, 2);
  assert.equal(mixedUnknown.item.affixData.groups.implicits[0].text, '50% increased Spell Damage');
  assert.equal(mixedUnknown.item.affixData.groups.implicits[1].text, '自訂未知符文效果+7');

  // Multi-line Rune of Foundations (3 lines) must resolve to ONE rune, not three.
  const bodyBase = queryTradeBases(ctx, {}).items.find(b => b.slug === 'Body_Armours_str');
  const foundations = parseGameItemClipboard(`Rarity: Rare
Test Plate
${bodyBase.names.cn}
--------
插槽: S
--------
物品等级: 81
--------
+30 护甲 (rune)
+30 点闪避值 (rune)
+10 能量护盾上限 (rune)`, ctx);
  assert.deepEqual(foundations.item.runes, ['Rune of Foundations']);
  assert.equal(foundations.item.affixData.groups.implicits.length, 3);
  assert.ok(foundations.item.affixData.groups.implicits.every(m => m.origin?.names?.en === 'Rune of Foundations'));
});

test('unresolved granted skill remains in properties while resolved granted skill lives only in implicits', () => {
  const res = parseGameItemClipboard(`物品種類: 長杖
稀有度: 稀有
未知技能測試
麻木長杖
--------
物品等級: 81
--------
賦予技能: 等級 10 不存在的測試技能`, ctx);
  assert.equal(res.item.properties.some(line => /^Granted Skill:/i.test(line)), true);
  assert.equal(res.item.affixData.groups.implicits.some(m => /^Grants Skill:/i.test(m.text ?? '')), false);
});

test('all 189 normal jewel affixes, all 14 unique jewel bases and all 14 Mageblood legacies round-trip in EN, TW and CN', () => {
  // 1) Normal jewels (Ruby, Emerald, Sapphire): 189/189 in EN, TW and CN
  for (const slug of ['Ruby', 'Emerald', 'Sapphire']) {
    const rows = enumerateClassAffixes({ rootDir: root, dataDir: root }, { slug, pools: ['normal'], itemLevel: 82 }).affixes;
    for (const row of rows) {
      for (const [lang, tpl] of [['en', row.template], ['tw', row.twTemplate], ['cn', row.cnTemplate]]) {
        assert.ok(tpl, `${slug} ${row.modId} ${lang}`);
        const filled = tpl.replace(/\(([+-]?\d+(?:\.\d+)?)-([+-]?\d+(?:\.\d+)?)\)/g, (_, a) => a);
        const res = parseGameItemClipboard(`Rarity: Magic\n${slug}\n--------\nItem Level: 82\n--------\n${filled}`, ctx);
        const count = res.item.affixData.groups.prefixes.length + res.item.affixData.groups.suffixes.length;
        assert.equal(count, 1, `normal jewel ${slug} ${lang} ${row.modId}: ${filled}`);
        assert.equal(res.item.affixData.groups.others.length, 0, `unexpected others for ${slug} ${lang} ${row.modId}`);
      }
    }
  }

  // 2) All 14 unique jewel bases: 14/14 in EN, TW and CN
  const uniqueJewels = listTradeUniques(ctx).filter(u => u.category === 'jewel');
  assert.equal(uniqueJewels.length, 14);
  for (const u of uniqueJewels) {
    for (const [lang, rarityLbl, name, baseName] of [
      ['en', 'Rarity: Unique', u.names.en, u.bases.en],
      ['tw', '稀有度: 傳奇', u.names.tw, u.bases.tw],
      ['cn', '稀有度: 传奇', u.names.cn, u.bases.cn],
    ]) {
      const res = parseGameItemClipboard(`${rarityLbl}\n${name}\n${baseName}\n--------\nItem Level: 82`, ctx);
      assert.equal(res.item.rarity, 'UNIQUE', `${u.name} ${lang}`);
      assert.equal(res.item.baseName, u.baseName, `${u.name} ${lang}`);
      assert.equal(res.item.type, 'Jewel', `${u.name} ${lang}`);
    }
  }

  // 3) Mageblood all 14 legacies: 14/14 in EN, TW and CN
  const legacyPairs = [
    ['explicit.stat_264262054|1', 'Legacy of Amethyst', '紫晶之遺', '紫晶之遗'],
    ['explicit.stat_264262054|2', 'Legacy of Basalt', '堅岩之遺', '坚岩之遗'],
    ['explicit.stat_264262054|3', 'Legacy of Bismuth', '灰岩之遺', '灰岩之遗'],
    ['explicit.stat_264262054|4', 'Legacy of Diamond', '寶鑽之遺', '宝钻之遗'],
    ['explicit.stat_264262054|5', 'Legacy of Gold', '黃金之遺', '黄金 继承'],
    ['explicit.stat_264262054|6', 'Legacy of Granite', '石化之遺', '石化之遗'],
    ['explicit.stat_264262054|7', 'Legacy of Jade', '翠玉之遺', '翠玉之遗'],
    ['explicit.stat_264262054|8', 'Legacy of Quicksilver', '水銀之遺', '水银之遗'],
    ['explicit.stat_264262054|9', 'Legacy of Ruby', '紅玉之遺', '红玉 继承'],
    ['explicit.stat_264262054|10', 'Legacy of Sapphire', '藍玉之遺', '蓝玉之遗'],
    ['explicit.stat_264262054|11', 'Legacy of Silver', '真銀之遺', '真银之遗'],
    ['explicit.stat_264262054|12', 'Legacy of Stibnite', '迷霧之遺', '迷雾之遗'],
    ['explicit.stat_264262054|13', 'Legacy of Sulphur', '硫磺之遺', '硫磺之遗'],
    ['explicit.stat_264262054|14', 'Legacy of Topaz', '黃玉之遺', '黄玉之遗'],
  ];
  for (const [statId, en, tw, cn] of legacyPairs) {
    for (const [lang, rarityLbl, title, baseName, line] of [
      ['en', 'Rarity: Unique', 'Mageblood', 'Utility Belt', en],
      ['tw', '稀有度: 傳奇', '魔血', '實用腰帶', tw],
      ['cn', '稀有度: 传奇', '法师之血', '万用腰带', cn],
    ]) {
      const res = parseGameItemClipboard(`${rarityLbl}\n${title}\n${baseName}\n--------\nItem Level: 82\n--------\n${line}`, ctx);
      const draft = buildTradeDraftFromItem(res.item, { ctx });
      assert.ok(draft.stats.some(s => s.statId === statId), `Mageblood ${lang} ${statId} (${line})`);
    }
  }
});

test('advanced rings retain intrinsic resistance, signed bloodmarked roll and all six slots through crafting and trade', () => {
  for (const [base, implicit, value, range, hash, rarity, life, mana, storm, cast, resistance, tiers] of [
    ['藍玉戒指', '+26(20-30)%冰冷抗性', 26, [20, 30], '4220027924', 17, '+116(100-119)', '+91(90-104)', -23, 19, '+33(31-35)%閃電抗性', [1, 2, 5]],
    ['三相戒指', '+7(7-10)%全元素抗性', 7, [7, 10], '2901986750', 19, '+40(40-59)', '+124(105-124)', -25, 20, '+35(31-35)%火焰抗性', [1, 5, 4]],
  ]) {
    const { item, warnings } = parseGameItemClipboard(`物品種類: 戒指
稀有度: 稀有
測試戒指
${base}
--------
需求: 等級 48
--------
物品等級: 79
--------
{ 固定詞綴 — 元素,冰冷,抗性 }
${implicit}
--------
{ 前綴 "囤積者的"(階層：1) — 丟置 }
增加${rarity}(16-19)%找到的物品稀有度
{ 已褻瀆 前綴 — 生命 }
${life}最大生命
{ 前綴 — 魔力 }
${mana}最大魔力
{ 已破裂 後綴 "鮮血之"(階層：1) }
位於你風暴中的敵人會${storm}(-25--15)%全元素抗性
{ 後綴 — 法術,速度 }
增加${cast}(19-20)%施法速度
{ 已工藝 後綴 — 元素,抗性 }
${resistance}
--------
破裂之物`, ctx);
    const { implicits, prefixes, suffixes, others } = item.affixData.groups;
    assert.deepEqual(warnings, []);
    assert.deepEqual([implicits.length, prefixes.length, suffixes.length, others.length], [1, 3, 3, 0]);
    assert.equal(implicits[0].pool, 'base_implicit');
    assert.deepEqual(implicits[0].ranges, [range]);
    assert.deepEqual(implicits[0].values, [value]);
    assert.equal(implicits[0].linesByLang.tw[0], implicit.replace(/\(.*\)/, ''));
    assert.deepEqual(prefixes.map(m => m.tier), tiers);
    assert.deepEqual(suffixes.map(m => m.tier), [null, 1, 3]);
    assert.deepEqual(suffixes[0].ranges, [[-25, -15]]);
    assert.deepEqual(suffixes[0].values, [storm]);
    const catalog = craftCatalog({ rootDir: root }, item);
    const craft = normalizeCraftItem(item, catalog);
    assert.equal(craft.unknown, undefined);
    assert.equal(craft.affixes.length, 6);
    assert.ok(craft.affixes[1].desecrated && craft.affixes[3].fractured && craft.affixes[5].crafted);
    assert.equal(craft.affixes[3].pool, 'bloodmarked');
    assert.equal(suffixes[0].origin?.names, undefined);
    assert.ok(!catalog.normal.some(row => row.families.includes('EnemyElementalResistanceInStorms')));
    const compiled = compileTradeLink(buildTradeDraftFromItem(item, { ctx }), ctx);
    assert.deepEqual(compiled.feasibilityIssues, []);
    const filters = compiled.queryPayload.query.stats[0].filters;
    assert.equal(filters.length, 7);
    assert.deepEqual(filters[0], { id: 'implicit.stat_' + hash, value: { min: value } });
    assert.deepEqual(filters[4], { id: 'fractured.stat_1427421137', value: { max: storm } });
  }
});

test('base inference respects explicit tags, ranges, separators and unrecognized implicit text', () => {
  const read = lines => parseGameItemClipboard('Rarity: Rare\nName\nRuby Ring\n--------\nItem Level: 81\n--------\n' + lines, ctx).item.affixData.groups;
  const both = read('{ 固定词缀 }\n火焰抗性 +26(20-30)%\n--------\n+33% to Fire Resistance');
  assert.deepEqual(both.implicits.map(m => m.values), [[26]]);
  assert.deepEqual(both.suffixes.map(m => m.values), [[33]]);
  const explicit = read('{ Suffix Modifier "of the Drake" }\n+26% to Fire Resistance');
  assert.equal(explicit.implicits.length, 0);
  assert.deepEqual(explicit.suffixes[0].values, [26]);
  assert.deepEqual(read('+23% to Fire Resistance (implicit)').implicits[0].values, [23]);
  assert.equal(read('+35% to Fire Resistance').implicits.length, 0);
  const unknown = read('{ Implicit Modifier }\nUnknown stat\n--------\n+94 to maximum Life');
  assert.equal(unknown.implicits[0].text, 'Unknown stat');
  assert.equal(unknown.implicits[0].pool, null);
  assert.equal(unknown.prefixes[0].families[0], 'IncreasedLife');
});

test('every indexed ordinary base implicit round trips advanced rolled values in all three languages', () => {
  for (const base of queryTradeBases(ctx, {}).items.filter(b => b.implicitAffixes.length)) {
    for (const lang of ['tw', 'cn', 'en']) {
      const mods = base.implicitAffixes.map(row => {
        const template = row.templates[lang];
        assert.ok(template, base.name + ' ' + lang);
        return template.replace(/\(([+-]?\d+(?:\.\d+)?)-([+-]?\d+(?:\.\d+)?)\)/g, (token, lo, hi) => hi + token);
      });
      const raw = ['Rarity: Normal', base.name, '--------', 'Item Level: 85', '--------', '{ Implicit Modifier }', ...mods].join('\n');
      const { implicits } = parseGameItemClipboard(raw, ctx).item.affixData.groups;
      assert.deepEqual(implicits.map(row => [row.modId, row.values]),
        base.implicitAffixes.map(row => [row.modId, row.rollRanges.map(([, max]) => max)]), base.name + ' ' + lang);
    }
  }
});

test('non-item clipboard text is rejected and ambiguous base names do not guess', () => {
  assert.throws(() => parseGameItemClipboard('some text copied from another app', ctx), /游戏装备分隔线/);
  assert.throws(() => parseGameItemClipboard('Rarity: Rare\nName\nUnknown Base\n--------\nItem Level: 82', ctx), /没有匹配到已收录底材/);
});

test('game item history persists bounded records and supports one-row or full deletion', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'poe2-game-items-'));
  try {
    const history = createGameItemHistory({ filePath: join(dir, 'history.json'), limit: 2 });
    const first = await history.add({ id: 'first', rawText: 'copy 1', item: { baseName: 'Iron Ring' } });
    await history.add({ id: 'second', rawText: 'copy 2' });
    await history.add({ id: 'third', rawText: 'copy 3' });
    assert.deepEqual((await history.list()).map(row => row.id), ['third', 'second']);
    assert.equal((await history.remove(first.id)).removed, false);
    assert.equal((await history.remove('second')).removed, true);
    assert.deepEqual((await history.list()).map(row => row.id), ['third']);
    assert.deepEqual(await history.clear(), { removed: true, count: 0 });
    assert.deepEqual(await history.list(), []);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('a mapping revision replays saved text once and preserves the snapshot on failure', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'poe2-mapping-replay-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const filePath = join(dir, 'history.json');
  const old = await createGameItemHistory({ filePath }).add(parseGameItemClipboard(sampleEnglish, ctx));
  let version = 'next';
  let calls = 0;
  const history = createGameItemHistory({
    filePath, mappingVersion: () => version,
    reparse(text) {
      calls++;
      if (version === 'bad') throw new Error('unavailable');
      const parsed = parseGameItemClipboard(text, ctx);
      parsed.item.importInfo.mappingVersion = version;
      return parsed;
    },
  });
  await history.list();
  await history.list();
  assert.equal(calls, 1);
  version = 'bad';
  const [row] = await history.list();
  assert.equal(row.item.importInfo.mappingVersion, 'next');
  assert.equal(row.item.id, old.item.id);
  assert.match(row.warnings[0], /保留/);
});

test('game item history reparses older saved clipboard records without changing their history id', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'poe2-game-items-migrate-'));
  const filePath = join(dir, 'history.json');
  try {
    const initial = createGameItemHistory({ filePath });
    const old = await initial.add({ id: 'existing-copy', parserVersion: 2, rawText: sampleAdvancedTraditional, item: { id: 'existing-item', baseName: 'Paralysing Staff', affixData: { groups: { others: [{ text: 'old incorrect parse' }] } } } });
    const upgraded = createGameItemHistory({
      filePath,
      reparse: rawText => parseGameItemClipboard(rawText, ctx),
    });
    const [row] = await upgraded.list();
    assert.equal(row.id, old.id);
    assert.equal(row.item.id, old.item.id);
    assert.equal(row.capturedAt, old.capturedAt);
    assert.equal(row.parserVersion, GAME_ITEM_PARSER_VERSION);
    assert.deepEqual([row.item.affixData.groups.prefixes.length, row.item.affixData.groups.suffixes.length, row.item.affixData.groups.others.length], [3, 3, 0]);
    const persisted = JSON.parse(await (await import('node:fs/promises')).readFile(filePath, 'utf8'));
    assert.equal(persisted.items[0].parserVersion, GAME_ITEM_PARSER_VERSION);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('parser v6 fixes EN negative signs, EN fixed numbers, bonded rune accounting, time-lost bases and legacy aliases', async () => {
  // 1) English negative ranges preserve sign through parsing and Trade2 compile
  for (const line of ['-12% to Cold Resistance', '-12(-15--10)% to Cold Resistance', '-12%冰冷抗性', '冰霜抗性 -12%']) {
    const { item } = parseGameItemClipboard(`Rarity: Unique\nBlistering Bond\nRuby Ring\n--------\nItem Level: 82\n--------\n${line}`, ctx);
    assert.equal(item.affixData.groups.others[0].values[0], -12, line);
    const d = buildTradeDraftFromItem(item, { ctx });
    const row = d.stats.find(s => s.statId === 'explicit.stat_4220027924');
    assert.ok(row, line);
    row.enabled = true;
    const filter = compileTradeLink(d, ctx).queryPayload.query.stats.flatMap(g => g.filters).find(f => f.id === 'explicit.stat_4220027924');
    assert.equal(filter?.value?.min, -12, line);
  }

  // 2) English fixed-number unique jewels keep exact numbers (never #)
  for (const [name, base, line, statId, num] of [
    ['Voices', 'Sapphire', 'Allocates 4 Sinister Jewel sockets', 'explicit.stat_3929993388', 4],
    ['Grand Spectrum', 'Ruby', '2% increased Maximum Life per socketed Grand Spectrum', 'explicit.stat_332217711', 2],
  ]) {
    const { item } = parseGameItemClipboard(`Rarity: Unique\n${name}\n${base}\n--------\nItem Level: 82\n--------\n${line}`, ctx);
    const mod = item.affixData.groups.others[0];
    assert.equal(mod.text, line);
    assert.deepEqual(mod.values, [num]);
    assert.equal(buildTradeDraftFromItem(item, { ctx }).stats.find(s => s.statId === statId)?.min, num);
  }

  // 3) History migration upgrades v4 and corrupted v5 snapshots cleanly to v6
  const dir = await mkdtemp(join(tmpdir(), 'poe2-v6-migrate-'));
  try {
    const filePath = join(dir, 'history.json');
    const seed = createGameItemHistory({ filePath });
    await seed.add({
      id: 'bb-v5', parserVersion: 5,
      rawText: 'Rarity: Unique\nBlistering Bond\nRuby Ring\n--------\nItem Level: 82\n--------\n-12% to Cold Resistance',
      item: { id: 'bb-item', baseName: 'Ruby Ring', affixData: { groups: { others: [{ text: '+12% to Cold Resistance', values: [12] }] } } },
    });
    await seed.add({
      id: 'voices-v5', parserVersion: 5,
      rawText: 'Rarity: Unique\nVoices\nSapphire\n--------\nItem Level: 82\n--------\nAllocates 4 Sinister Jewel sockets',
      item: { id: 'voices-item', baseName: 'Sapphire', affixData: { groups: { others: [{ text: 'Allocates # Sinister Jewel sockets', values: [] }] } } },
    });
    const migrated = await createGameItemHistory({ filePath, reparse: raw => parseGameItemClipboard(raw, ctx) }).list();
    assert.deepEqual(migrated.map(r => r.parserVersion), [GAME_ITEM_PARSER_VERSION, GAME_ITEM_PARSER_VERSION]);
    assert.deepEqual(migrated.map(r => r.item.affixData.groups.others[0].values), [[4], [-12]]);
    assert.deepEqual(migrated.map(r => r.item.id), ['voices-item', 'bb-item']);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }

  // 4) Bonded line paired with Wisdom rune in 1- and 2-socket staves never consumes extra sockets or shifts later origins
  const wisdom = '+1 to Level of all Spell Skills (rune)';
  const bond = 'Bonded: Archon recovery period expires 30% faster (rune)';
  const mana = '+45 to maximum Mana (rune)';
  for (const n of [1, 2]) {
    const { item } = parseGameItemClipboard(`Rarity: Rare\nStaff\nParalysing Staff\n--------\nSockets: ${Array(n).fill('S').join(' ')}\n--------\nItem Level: 82\n--------\n${wisdom}\n${bond}`, ctx);
    assert.deepEqual(item.runes, ["Hedgewitch Assandra's Rune of Wisdom"]);
    assert.equal(item.affixData.groups.implicits.length, 1);
  }
  for (const order of [[wisdom, bond, mana], [bond, wisdom, mana], [wisdom, mana, bond]]) {
    const { item } = parseGameItemClipboard(`Rarity: Rare\nStaff\nParalysing Staff\n--------\nSockets: S S\n--------\nItem Level: 82\n--------\n${order.join('\n')}`, ctx);
    const manaMod = item.affixData.groups.implicits.find(m => m.text === '+45 to maximum Mana');
    assert.equal(manaMod?.origin?.names?.en, 'Lesser Mind Rune');
    assert.equal(manaMod?.origin?.kind, 'rune');
  }

  // 5) Non-unique Time-Lost jewel bases and Diamond can be imported, are marked craftable: false,
  //    and compile both negated Time-Lost affixes to official Trade2 max bounds in EN, TW and CN.
  for (const baseName of ['Time-Lost Ruby', 'Time-Lost Emerald', 'Time-Lost Sapphire', 'Time-Lost Diamond', 'Diamond']) {
    const { item } = parseGameItemClipboard(`Rarity: Rare\nStorm Eye\n${baseName}\n--------\nItem Level: 82\n--------\nUpgrades Radius to Medium`, ctx);
    assert.equal(item.baseName, baseName);
    assert.equal(item.type, 'Jewel');
    assert.equal(item.craftable, false, baseName);
  }
  for (const craftBase of ['Iron Ring', 'Paralysing Staff', 'Sapphire']) {
    const { item } = parseGameItemClipboard(`Rarity: Rare\nCheck\n${craftBase}\n--------\nItem Level: 82`, ctx);
    assert.equal(item.craftable, true, craftBase);
  }
  for (const [lang, raw] of [
    ['en', 'Upgrades Radius to Large\n25% reduced Effect of Small Passive Skills in Radius'],
    ['tw', '升級範圍至大\n減少25%範圍內小型天賦的效果'],
    ['cn', '将范围升级为大型\n范围内的小型天赋效果降低 25%'],
  ]) {
    const { item } = parseGameItemClipboard(`Rarity: Rare\nStorm Eye\nTime-Lost Sapphire\n--------\nItem Level: 82\n--------\n${raw}`, ctx);
    const compiled = compileTradeLink(buildTradeDraftFromItem(item, { ctx }), ctx);
    const filters = compiled.queryPayload.query.stats.flatMap(g => g.filters);
    assert.ok(filters.some(f => f.id === 'explicit.stat_3891355829|2'), `Large radius ${lang}`);
    assert.ok(filters.some(f => f.id === 'explicit.stat_1060572482' && f.value?.max === -25 && f.value?.min == null), `Reduced small passive effect ${lang}`);
  }
  for (const [lang, raw] of [
    ['en', 'Notable Passive Skills in Radius also grant 5% reduced Slowing Potency of Debuffs on You'],
    ['tw', '範圍內核心天賦也會賦予 減少5%你身上的減益效果緩速程度'],
    ['cn', '范围内的核心天赋同时提供 你受到的异常状态的减速强度降低 5%'],
  ]) {
    const { item } = parseGameItemClipboard(`Rarity: Rare\nStorm Eye\nTime-Lost Emerald\n--------\nItem Level: 82\n--------\n${raw}`, ctx);
    const compiled = compileTradeLink(buildTradeDraftFromItem(item, { ctx }), ctx);
    const filters = compiled.queryPayload.query.stats.flatMap(g => g.filters);
    assert.ok(filters.some(f => f.id === 'explicit.stat_2580617872' && f.value?.max === -5 && f.value?.min == null), `Reduced slowing potency ${lang}`);
  }

  // 6) Mageblood app display aliases and raw Trade2 aliases both resolve
  for (const [line, expectedId] of [
    ['红玉之遗', 'explicit.stat_264262054|9'],
    ['黄金之遗', 'explicit.stat_264262054|5'],
    ['坚岩之遗', 'explicit.stat_264262054|2'],
    ['玄武岩遗产', 'explicit.stat_264262054|2'],
    ['坚岩遗产', 'explicit.stat_264262054|6'],
    ['红玉 继承', 'explicit.stat_264262054|9'],
    ['黄金 继承', 'explicit.stat_264262054|5'],
  ]) {
    const { item } = parseGameItemClipboard(`Rarity: Unique\n法师之血\n万用腰带\n--------\nItem Level: 82\n--------\n${line}`, ctx);
    assert.equal(buildTradeDraftFromItem(item, { ctx }).stats[0]?.statId, expectedId);
  }
});
