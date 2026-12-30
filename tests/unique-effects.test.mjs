import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdtemp, rmdir, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { encyclopediaEntry, searchEncyclopedia } from '../encyclopedia.mjs';
import { enrichItemAffixes } from '../mod-affixes.mjs';
import { buildTradeDraftFromItem, compileTradeLink, evaluateTradeStats, getTradeMeta, getTradeUniqueTemplate,
  searchTradeStats, searchTradeUniques } from '../trade-search.mjs';
import { listTradeWishlist, upsertTradeWishlistItem } from '../trade-wishlist.mjs';
import { uniqueEffectCatalog } from '../unique-effects.mjs';
import { affinityClientLines } from '../unique-l10n.mjs';
import { parseGameItemClipboard } from '../game-item-import.mjs';
import { listTradeUniques } from '../trade-search.mjs';

const ctx = { baseRoot: fileURLToPath(new URL('..', import.meta.url)) };
const pale = "Pale Sovereign's Demand";
const ruby = 'explicit.stat_264262054|9';
const lesser = 'explicit.stat_1867001943|1';
const search = (uniqueName, query, options) => searchTradeStats(ctx, { isUnique: true, uniqueName, query, ...options });
const spec = (uniqueName, ids, extra) => ({ isUnique: true, uniqueName, league: 'Standard',
  stats: ids.map(statId => ({ statId, enabled: true })), ...extra });
const queryOf = compiled => JSON.parse(new URL(compiled.tradeUrl).searchParams.get('q')).query;

test('clipboard, hover help and market agree for every reviewed unique option in all three locales', () => {
  const { stats } = JSON.parse(gunzipSync(readFileSync(new URL('../l10n/trade2-mapping.json.gz', import.meta.url))));
  const byId = new Map(stats.map(row => [row.id, row]));
  const uniques = listTradeUniques(ctx);
  const { entries } = uniqueEffectCatalog(stats);
  assert.ok(entries.length >= 157);
  const compact = s => s.replace(/\s/g, '');
  for (const option of entries) {
    const base = uniques.find(item => item.name === option.owner.en);
    const lines = option.subKind === 'Mageblood' ? option.names : option.displayTexts ?? byId.get(option.tradeId);
    for (const lang of ['en', 'tw', 'cn']) {
      const text = ['Rarity: Unique', base.name, base.baseName, '--------', 'Item Level: 82', '--------', lines[lang]].join('\n');
      const { item, warnings } = parseGameItemClipboard(text, ctx);
      assert.deepEqual(warnings, [], text);
      const mod = item.affixData.groups.others[0];
      const row = buildTradeDraftFromItem(item, { ctx }).stats[0];
      assert.equal(row?.statId, option.tradeId, text);
      assert.ok(mod.termHelp, text);
      for (const locale of ['tw', 'cn']) {
        assert.equal(compact(mod.linesByLang[locale].join('')), compact(row.textByLang[locale]), text);
        assert.match(row.textByLang[locale], /\p{Script=Han}/u, text);
      }
    }
  }
});

test('every reviewed option is reachable in its own group and compiles to a distinct unmodified Trade2 ID', async () => {
  const { uniqueEffects } = await getTradeMeta(ctx);
  const expected = { Mageblood: [14], [pale]: [19, 59, 19], 'Controlled Metamorphosis': [8], 'From Nothing': [38] };
  const ids = new Set();
  for (const [name, counts] of Object.entries(expected)) {
    const template = getTradeUniqueTemplate(ctx, { name });
    assert.deepEqual(template.effectGroups.map(g => g.count), counts);
    assert.deepEqual(uniqueEffects.find(info => info.names.en === name).groups, template.effectGroups);
    assert.ok(template.stats.every(row => !row.tierLadder.uniqueEffect && !row.textByLang.en.startsWith('Version:')));
    assert.ok(search(name, '').items[0].tierLadder.uniqueEffect);
    for (const group of template.effectGroups) {
      let offset = 0;
      let total = 0;
      do {
        const page = search(name, '', { statCategory: group.id, availableOnly: true, offset, limit: 13 });
        assert.equal(page.categories.find(c => c.id === group.id).availableCount, group.count);
        for (const item of page.items) {
          assert.ok(!ids.has(item.id));
          ids.add(item.id);
          assert.equal(item.tierLadder.uniqueEffect.group.id, group.id);
          if (name === pale) {
            const client = affinityClientLines(item.texts.en);
            assert.ok(client);
            assert.deepEqual(item.texts, { ...client, en: item.texts.en });
            assert.deepEqual(item.tierLadder.uniqueEffect.displayTexts, item.texts);
          }
          assert.ok(item.slotInfo.available && !item.slotInfo.foreignUnique);
          const compiled = compileTradeLink(spec(name, [item.id]), ctx);
          assert.equal(compiled.ready, true);
          assert.deepEqual(queryOf(compiled).stats[0].filters, [{ id: item.id }]);
          total++;
        }
        offset = page.nextOffset;
      } while (offset !== null);
      assert.equal(total, group.count);
    }
  }
  assert.equal(ids.size, 157);
  const mage = getTradeUniqueTemplate(ctx, { name: '法血' });
  assert.equal(mage.stats.find(row => row.statId === 'explicit.stat_3874491706').rangeText, '25–50');
  assert.ok(!getTradeUniqueTemplate(ctx, { name: 'Controlled Metamorphosis' }).stats.some(r => /Chaos Resistance/.test(r.textByLang.en)));
});

test('aliases and multilingual effect text find the reviewed variants in trade and encyclopedia', async () => {
  assert.equal(searchTradeUniques(ctx, { query: '法血' }).items[0].effectCount, 14);
  assert.equal(searchTradeUniques(ctx, { query: '苍白君主号令' }).items[0].name, pale);
  assert.equal(searchTradeUniques(ctx, { query: '蒼白君主的号令' }).items[0].name, pale);
  assert.equal(search('Mageblood', '宝石之遗').total, 14);
  assert.equal(search('Mageblood', '法血 暴擊', { statCategory: 'critical' }).items[0].id, 'explicit.stat_264262054|4');
  assert.equal(search('Mageblood', '火抗').items[0].id, ruby);
  assert.equal(search('Mageblood', '護甲 2000').items[0].id, 'explicit.stat_264262054|6');
  assert.equal(search('Mageblood', '护甲 150%').items[0].id, 'explicit.stat_264262054|2');
  const branch = search(pale, '次級 Molten 火焰抗性上限').items[0];
  assert.equal(branch.id, lesser);
  assert.equal(search(pale, '中階渴望親和').items[0].id, 'explicit.stat_3850797892|22');
  for (const query of ['高階抗爭親和詞綴', '高階不屈親和']) {
    const hit = search(pale, query).items[0];
    assert.equal(hit.id, 'explicit.stat_2541588780|17');
    assert.equal(hit.texts.tw, '賦予高階不屈親和');
  }
  assert.equal((await searchEncyclopedia(ctx, { type: 'unique', query: '高階不屈親和' })).items[0].tradeId, 'explicit.stat_2541588780|17');
  assert.equal(branch.tierLadder.uniqueEffect.rewards[2].cn, '+1% 火焰抗性上限');
  const directory = await searchEncyclopedia(ctx, { type: 'unique' });
  assert.equal(directory.count, 157);
  assert.deepEqual(directory.subKinds.map(k => k.count), [14, 97, 8, 38]);
  for (const kind of directory.subKinds) {
    const page = await searchEncyclopedia(ctx, { type: 'unique', subKind: kind.id, limit: 100 });
    assert.equal(page.count, kind.count);
    for (const row of page.items) {
      assert.ok(row.tradeId && row.owner.en === kind.names.en);
      for (const lang of ['cn', 'tw', 'en']) assert.ok(row.note[lang] && row.names[lang] &&
        (row.description?.[lang] || row.rewards.every(r => r[lang])));
    }
  }
  const hit = await searchEncyclopedia(ctx, { type: 'unique', query: '法血 Ruby 火抗' });
  assert.equal(hit.count, 1);
  const detail = await encyclopediaEntry(ctx, hit.items[0].id);
  assert.equal(detail.tradeId, ruby);
  assert.match(detail.description.cn, /60%.*5%/);
  assert.equal((await searchEncyclopedia(ctx, { type: 'unique', query: '蒼白君主 次级 Molten' })).items[0].tradeId, lesser);
});

test('duplicate legacies, exclusive tiers, count alternatives and foreign targets use the actual enabled groups', () => {
  const compile = (name, ids, extra) => compileTradeLink(spec(name, ids, extra), ctx);
  const pair = [lesser, 'explicit.stat_1867001943|2'];
  const legacies = [1, 2, 3, 4, 5].map(n => 'explicit.stat_264262054|' + n);
  assert.equal(compile('Mageblood', legacies).tradeUrl, null);
  assert.equal(compile('Mageblood', legacies.slice(0, 4)).ready, true);
  assert.deepEqual(queryOf(compile('Mageblood', [ruby, ruby])).stats[0].filters, [{ id: ruby }]);
  assert.equal(compile(pale, pair).tradeUrl, null);
  assert.match(compile(pale, pair, { lang: 'tw' }).unresolvedFilters[0].reason, /最多同時具備 1 種/);
  assert.match(compile(pale, pair, { lang: 'en' }).unresolvedFilters[0].reason, /use COUNT/);
  assert.equal(compile(pale, pair, { statGroupType: 'count', countMin: 2 }).tradeUrl, null);
  assert.equal(compile(pale, pair, { statGroupType: 'count', countMin: 1 }).ready, true);
  assert.equal(compile(pale, pair, { statGroupType: 'weight' }).ready, true);
  const exclude = spec(pale, pair);
  exclude.stats[1].groupRole = 'not';
  assert.equal(compileTradeLink(exclude, ctx).ready, true);
  const wrong = spec(pale, [ruby]);
  wrong.stats[0].tierLadder = search('Mageblood', '火抗').items[0].tierLadder;
  assert.equal(compileTradeLink(wrong, ctx).tradeUrl, null);
  assert.equal(evaluateTradeStats(wrong, ctx).stats[0].enabled, false);
});

test('import keeps rolled effects and duplicate slots, wishlist restores the selected effect and bounds independently', async t => {
  const item = { rarity: 'UNIQUE', title: 'Mageblood', type: 'Belt', baseName: 'Utility Belt',
    raw: 'Implicits: 0\nLegacy of Ruby\nLegacy of Ruby\nLegacy of Diamond\nLegacy of Gold' };
  const enriched = enrichItemAffixes({ rootDir: ctx.baseRoot }, item);
  const draft = buildTradeDraftFromItem({ ...item, ...enriched }, { ctx, league: 'Standard' });
  assert.deepEqual(draft.stats.map(r => r.textByLang.cn), ['红玉遗产', '红玉遗产', '钻石遗产', '黄金遗产']);
  assert.ok(draft.stats.every(r => !r.defaultOnUnique && r.tierLadder.uniqueEffect));
  const dataDir = await mkdtemp(join(tmpdir(), 'poe2-options-'));
  t.after(async () => { await unlink(join(dataDir, '.trade-wishlist.json')); await rmdir(dataDir); });
  const localCtx = { ...ctx, dataDir };
  draft.stats[0].enabled = true;
  draft.stats.push({ statId: 'explicit.stat_3874491706', min: 40 });
  await upsertTradeWishlistItem(localCtx, { spec: draft });
  const [saved] = (await listTradeWishlist(localCtx)).items;
  assert.deepEqual(queryOf(saved.compiled).stats[0].filters, [{ id: ruby }, { id: 'explicit.stat_3874491706', value: { min: 40 } }]);
  assert.match(evaluateTradeStats(saved.spec, localCtx).stats[0].tierLadder.uniqueEffect.description.cn, /火焰抗性/);
});

test('a stale, omitted or new Trade2 definition cannot borrow a reviewed effect', () => {
  const { stats } = JSON.parse(gunzipSync(readFileSync(join(ctx.baseRoot, 'l10n', 'trade2-mapping.json.gz'))));
  const next = stats.filter(r => r.id !== lesser);
  next.find(r => r.id === ruby).en = 'Legacy of Gold';
  next.push({ d: 'explicit', id: 'explicit.stat_264262054|15', en: 'Legacy of Ruby' });
  const catalog = uniqueEffectCatalog(next);
  assert.equal(catalog.verified.size, 155);
  assert.equal(catalog.unverified.size, 3);
  assert.equal(catalog.entries.find(e => e.names.en === 'Legacy of Ruby').tradeId, null);
  assert.equal(catalog.entries.find(e => e.names.en === 'Lesser Molten Affinity').tradeId, null);
});
