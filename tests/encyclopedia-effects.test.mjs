import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { encyclopediaEntry, searchEncyclopedia } from '../encyclopedia.mjs';
import { gemEffects, parseAffinityCards, parseGemCard } from '../encyclopedia-effects.mjs';
import { craftCatalog } from '../craft-catalog.mjs';
import { craftPoolSource } from '../mod-affixes.mjs';

const ctx = { baseRoot: fileURLToPath(new URL('..', import.meta.url)) };
const search = (type, query = '', offset = 0) => searchEncyclopedia(ctx, { type, query, offset, limit: 100 });
const detail = (id, opts) => encyclopediaEntry(ctx, id, opts);

test('affinity pages parse Simplified and Traditional branch labels directly', () => {
  const page = '<div class="flex-grow-1 ms-2">低階熔火親和<div><span class="text-secondary">Tag:</span> 火焰</div>'
    + '<div><span class="text-secondary">1:</span> 火焰傷害增加 10%</div></div></div></div>';
  const rows = parseAffinityCards(page, 'tw');
  assert.deepEqual(rows['低階熔火親和'], { tag: '火焰', rewards: ['火焰傷害增加 10%'] });
  assert.deepEqual(parseAffinityCards(page.replace('低階熔火親和', '<span data-hover="detail">低階熔火親和</span>'), 'tw'), rows);
  const current = page.replace('<div><span class="text-secondary">1:</span> 火焰傷害增加 10%',
    '<div class="d-flex"><span class="text-secondary text-start">1:</span> <span class="explicitMod text-center flex-fill">[Fire|火焰]傷害增加 <span class="mod-value">10</span>%</span>');
  assert.deepEqual(parseAffinityCards(current, 'tw'), rows);
});

test('skill effects preserve subskills, quality and separate raw PoB properties even without the engine', async () => {
  const { items: [fireball] } = await search('skill', '火球 Fireball');
  const card = await detail(fireball.id, { cli: () => { throw new Error('no engine'); } });
  const cn = card.cardsByLang.cn;
  assert.deepEqual(cn.sections.map(s => s.title), ['投射物', '爆炸', '火焰弹']);
  assert.match(cn.sections[0].effects[0], /16.*266.*24.*399/);
  assert.ok(cn.sections[1].effects.some(s => s.includes('1.7')));
  assert.ok(cn.sections[2].effects.some(s => s.includes('12')));
  assert.ok(cn.quality.length && cn.alternateQuality.length);
  assert.equal(card.engineCard.level, 20);
  assert.ok(card.engineCard.cards.en.sections[0].effects.includes('Deals 266 to 399 Fire Damage'));
  const withTool = await detail(fireball.id, { cli: async () => ({ items: [
    { name: 'Fireball', gemId: 'unrelated', description: 'Wrong' },
    { name: 'Fireball', gemId: fireball.gameId, variantId: fireball.variantId, description: 'PoB', stats: ['projectile maximum range override: 120'] },
  ] }) });
  assert.equal(withTool.description, 'PoB');
  assert.equal(withTool.statsByLang.tw.length, 1);
  const mismatch = await detail(fireball.id, { cli: async () => ({ items: [{ name: 'Fireball', gemId: 'wrong', description: 'Wrong' }] }) });
  assert.equal(mismatch.description, undefined);
});

test('every indexed support has a verified offline card, including accented names, and different tiers stay distinct', async () => {
  const seen = new Set();
  for (let offset = 0; ; offset += 100) {
    const page = await search('support', '', offset);
    for (const item of page.items) {
      assert.ok(!seen.has(item.id));
      seen.add(item.id);
      const result = await detail(item.id);
      const card = result.cardsByLang.en ?? result.engineCard.cards.en;
      assert.ok(card.description.length || card.sections.length, item.names.en);
    }
    if (seen.size === page.count) break;
    assert.ok(page.items.length);
  }
  assert.ok(seen.size > 600);
  const hex = await detail((await search('support', 'Abiding Hex')).items[0].id);
  assert.match(hex.cardsByLang.cn.sections[0].effects.join(' '), /暴击球.*80%/);
  assert.doesNotMatch(hex.cardsByLang.tw.description.join(' '), /狂怒球/);
  const rapid = await detail((await search('support', 'Rapid Attacks II')).items[0].id);
  assert.match(rapid.cardsByLang.en.sections[0].effects.join(' '), /20%/);
  assert.equal((await search('support', "Oisin's Oath")).items[0].names.en, "Oisín's Oath");
});

test('offline skills cover the complete catalog including companion commands with no individual gem page', async () => {
  const queen = await detail((await search('skill', "Queen's Procession")).items[0].id);
  assert.match(queen.cardsByLang.cn.description.join(' '), /蝗群/);
  assert.match(queen.cardsByLang.tw.description.join(' '), /蝗蟲群/);
  for (let offset = 0; ; offset += 100) {
    const page = await search('skill', '', offset);
    for (const item of page.items) {
      const result = await detail(item.id);
      const card = result.cardsByLang.en ?? result.engineCard.cards.en;
      assert.ok(card.description.length || card.sections.length, item.names.en);
    }
    if (offset + page.items.length >= page.count) break;
    assert.ok(page.items.length);
  }
  const command = await detail((await search('skill', '热切戰吼')).items[0].id);
  assert.match(command.engineCard.cards.cn.description[0], /侍从.*耐力球/);
  assert.equal(command.gemSlug, null);
  const parry = await detail((await search('skill', 'Arcane Parry')).items[0].id);
  assert.ok(parry.engineCard.cards.cn.sections.some(section => section.effects.includes('94–141 基础物理伤害')));
});

test('tooltip extraction verifies identity and excludes hidden stats, unrelated effects and duplicate network reads', async () => {
  const html = '<div class="newItemPopup GemPopup"><div class="itemName"><span class="lc">Test Gem</span></div>' +
    '<div class="secDescrText">Use &amp; consume</div><div class="TextGem TitleBar">Stage</div>' +
    '<div class="explicitMod"><span>100%</span> chance</div><div class="explicitMod">internal flag [1]</div>' +
    '<div class="itemboximage"></div><div class="explicitMod">Other skill</div>';
  assert.equal(parseGemCard(html, 'Wrong Gem'), null);
  const card = parseGemCard(html, 'Test Gem');
  assert.deepEqual(card.sections, [{ title: 'Stage', effects: ['100% chance'] }]);
  assert.deepEqual(card.description, ['Use & consume']);
  const entry = { gemSlug: 'Test_Gem', names: { en: 'Test Gem' } };
  const requests = [];
  const api = { gemFetcher: async url => {
    requests.push(url);
    if (url.includes('/tw/')) throw new Error('offline');
    return { ok: true, body: Buffer.from(html) };
  } };
  const [a, b] = await Promise.all([gemEffects(api, entry, 'one'), gemEffects(api, entry, 'one')]);
  assert.deepEqual(a, b);
  assert.deepEqual(a.cn, card);
  assert.equal(a.tw, undefined);
  await gemEffects(api, entry, 'one');
  assert.equal(requests.length, 3);
  await gemEffects(api, entry, 'two');
  assert.equal(requests.length, 6);
});

test('affinities retain every independent option and exact reward thresholds in three languages', async () => {
  const all = await search('affinity', '蒼白君主的號令');
  assert.equal(all.count, 97);
  assert.equal(new Set(all.items.map(r => r.id)).size, 97);
  assert.equal(all.items.flatMap(r => r.rewards).length, 485);
  assert.equal(all.items.find(r => r.names.tw === '高階熔火親和').rewards[4].tw, '擊中會無視敵人的火焰抗性');
  for (const row of all.items) {
    assert.equal(row.rewards.length, { Lesser: 3, Moderate: 5, Greater: 7 }[row.names.en.split(' ')[0]]);
    for (const language of ['cn', 'tw', 'en']) assert.ok(row.tags[language] && row.rewards.every(r => r[language]));
  }
  const molten = await search('affinity', 'Lesser Molten 火焰抗性');
  assert.equal(molten.items[0].rewards[2].cn, '+1% 火焰抗性上限');
});

test('weight lookup indexes all sources and keeps missing and marker-only weights out of probabilities', async () => {
  const all = await search('weights');
  assert.equal(all.count, 81);
  const { classes } = JSON.parse(gunzipSync(readFileSync(new URL('../l10n/poe2db-mods.json.gz', import.meta.url))));
  assert.deepEqual(Object.fromEntries(all.items.map(row => [row.id, row.count])),
    Object.fromEntries(Object.entries(classes).map(([slug, pools]) =>
      ['weights:' + slug, Object.values(pools).reduce((sum, rows) => sum + rows.length, 0)])));
  assert.equal(all.items.reduce((sum, row) => sum + row.count, 0), 24459);
  assert.ok(all.items.every(item => !item.pools && !item.poolIndex));
  const query = await search('weights', '戒指 火焰抗性');
  assert.equal(query.items[0].id, 'weights:Rings');
  const ring = (await detail('weights:Rings', { ilvl: 82 })).craftScope;
  assert.equal(ring.summary.totalWeight, 156605);
  assert.equal(ring.familyRollup.reduce((sum, r) => sum + r.weight, 0), 156605);
  const low = (await detail('weights:Rings', { ilvl: 20 })).craftScope;
  assert.ok(low.rows.every(r => r.level <= 20));
  assert.ok(low.summary.totalWeight < ring.summary.totalWeight);
  assert.equal((await detail('weights:Charms', { ilvl: 82 })).craftScope.rows.length, 50);
  for (const [slug, pool] of [['Charms', 'normal'], ['Ruby', 'normal'], ['Rings', 'desecrated'], ['Rings', 'essence']]) {
    const scope = (await detail('weights:' + slug, { pool })).craftScope;
    assert.equal(scope.selectedPool, pool);
    assert.equal(scope.summary.totalWeight, null);
    assert.ok(scope.rows.length && scope.rows.every(r => r.weight === null && r.sideShare === null && r.totalShare === null));
    if (slug === 'Charms') assert.equal(scope.rows.length, 51);
  }
});

test('directed rows keep their own material and effective result when no trade link key exists', async () => {
  const query = await search('weights', '戒指 身躯精华');
  assert.equal(query.items[0].match.pool, 'essence');
  const ring = (await detail('weights:Rings', { pool: 'essence' })).craftScope;
  const life = ring.rows.find(r => r.sourceNames.en === 'Essence of the Body');
  assert.equal(life.templates.cn, '+(80-99) 生命上限');
  assert.equal(life.pobGroup, 'IncreasedLife');
  const chest = (await detail('weights:Body_Armours_str', { pool: 'essence' })).craftScope;
  const armour = chest.rows.filter(r => r.sourceNames.en === 'Greater Essence of Enhancement');
  assert.equal(armour.length, 1);
  assert.equal(armour[0].templates.en, '(68-79)% increased Armour');
  const other = (await detail('weights:Rings', { pool: 'breach_minion' })).craftScope;
  assert.ok(other.rows.some(r => r.templates.en.includes('Minion')));
});

test('each source in every class keeps its own effects, including unlinked and resolved rows', async () => {
  const sourceCtx = { rootDir: ctx.baseRoot };
  const all = await search('weights');
  for (const { slug, id } of all.items) {
    const cat = craftCatalog(sourceCtx, { slug });
    const pools = craftPoolSource(sourceCtx, slug).compiled.pools;
    for (const [pool, raw] of pools) {
      const scope = (await detail(id, { pool })).craftScope;
      const expected = cat.registry.sources.some(r => r.pool === pool)
        ? [...cat.byId.values()].filter(r => r.pool === pool).map(r => r.templates.en)
        : raw.allEntries.map(r => r.enTemplate);
      assert.deepEqual(scope.rows.map(r => r.templates.en).sort(), expected.sort(), slug + '/' + pool);
    }
  }
});

test('all slot weights use the detail constraints and never report state changes, blocked or directed actions as random adds', async () => {
  for (const id of ['Exalted_Orb','Omen_of_Dextral_Exaltation','Omen_of_Dextral_Erasure','Gnawed_Collarbone']) {
    const opts = { primary: 'Greater_Exalted_Orb', ilvl: id === 'Gnawed_Collarbone' ? 64 : 82 };
    const { craftScope } = await detail('currency:' + id, opts);
    for (const slot of craftScope.slotWeights) {
      const { craftScope: target } = await detail('currency:' + id, { ...opts, slug: slot.slug });
      for (const key of ['prefixWeight', 'suffixWeight', 'totalWeight', 'totalCount', 'exclusiveCount']) {
        assert.equal(target.summary[key], slot[key], id + '/' + slot.slug + '/' + key);
      }
    }
    if (id === 'Omen_of_Dextral_Exaltation') assert.equal(craftScope.summary.totalWeight, 41403);
    if (id === 'Omen_of_Dextral_Erasure') assert.equal(craftScope.summary.totalWeight, 156605);
  }
  for (const id of ['Gnawed_Collarbone','Divine_Orb','Adaptive_Alloy']) {
    assert.equal((await detail('currency:' + id)).craftScope.slotWeights, undefined);
  }
});
