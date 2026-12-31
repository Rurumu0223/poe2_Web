import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createTradeMarket } from '../trade-market.mjs';
import { readListingPrices, readListingSnapshot, listingKeys, listingModText, setupMarketPanel } from '../dist/trade-market.js';
import { buildTradeDraftFromItem, compileTradeLink, tradeListingLabels } from '../trade-search.mjs';
import { parseGameItemClipboard } from '../game-item-import.mjs';

const ctx = { baseRoot: fileURLToPath(new URL('..', import.meta.url)) };
const spec = { realm: 'intl', league: 'Standard', isUnique: true, uniqueName: 'Mageblood', baseName: 'Utility Belt' };
const row = { CategoryApiId: 'accessory', Name: 'Mageblood', Type: 'Utility Belt', CurrentPrice: 2000 };
const ex = { CategoryApiId: 'currency', ApiId: 'exalted', CurrentPrice: 1 };
const divine = { CategoryApiId: 'currency', ApiId: 'divine', CurrentPrice: 250 };
const response = (...rows) => ({ ok: true, body: Buffer.from(JSON.stringify(rows)) });

test('clipboard jewel uses exact unique and base, only league is sent to the provider', async () => {
  const { item } = parseGameItemClipboard(['物品種類: 珠寶', '稀有度: 傳奇', '蒼白君主的號令', '鑽石',
    '--------', '物品等級: 82', '--------', '{ 傳奇詞綴 }', '賦予高階不屈親和'].join('\n'), ctx);
  const draft = buildTradeDraftFromItem(item, { ctx, league: 'Standard', realm: 'intl' });
  const requests = [];
  const lookup = createTradeMarket({ fetchRemote: async (url, opts) => {
    requests.push([url, opts.body]);
    const jewel = { Name: 'Pale Sovereign’s Demand', Type: 'Diamond', CategoryApiId: 'jewel', CurrentPrice: 800 };
    return response(ex, divine, { ...jewel, Type: 'Ruby', CurrentPrice: 1 }, jewel);
  } });
  const result = await lookup(draft, ctx);
  assert.equal(result.price, 800);
  assert.equal(result.scope, 'unique-base');
  assert.equal(result.divineRate, 250);
  assert.deepEqual(requests, [['https://api.poe2scout.com/poe2/Leagues/Standard/Items', undefined]]);
});

test('other realms, unknown leagues, mismatched bases and rares do not trigger any external query', async () => {
  let calls = 0;
  const lookup = createTradeMarket({ fetchRemote: async () => { calls++; return response(ex, row); } });
  for (const [overrides, status] of [
    [{ realm: 'cn' }, 'unsupported-realm'], [{ realm: 'tw' }, 'unsupported-realm'],
    [{ league: 'not a league' }, 'unsupported-league'], [{ baseName: 'Iron Ring' }, 'unmatched'],
    [{ isUnique: false, uniqueName: null, rarity: 'rare' }, 'listings-only'],
  ]) {
    const result = await lookup({ ...spec, ...overrides }, ctx);
    assert.equal(result.status, status);
    assert.ok(!('price' in result));
  }
  assert.equal(calls, 0);
});

test('concurrent requests share a league snapshot, cache expires and failed refresh returns no stale price', async () => {
  let clock = 100, calls = 0;
  const lookup = createTradeMarket({ now: () => clock, fetchRemote: async () => {
    if (++calls > 2) throw Error('offline');
    return response(ex, row);
  } });
  const [first, second] = await Promise.all([lookup(spec, ctx), lookup(spec, ctx)]);
  assert.equal(calls, 1);
  assert.equal(first.price, 2000);
  assert.equal(second.divineRate, null);
  clock += 1000;
  assert.deepEqual(await lookup(spec, ctx), first);
  assert.equal((await lookup({ ...spec, league: 'Hardcore' }, ctx)).price, 2000);
  clock += 300_000;
  assert.equal((await lookup(spec, ctx)).status, 'unavailable');
  assert.equal((await lookup(spec, ctx)).price, undefined);
  assert.equal(calls, 3);
});

test('ambiguous, invalid and missing rows or a different reference currency cannot return a price', async () => {
  for (const rows of [[ex, row, row], [ex, { ...row, CurrentPrice: 0 }], [ex, { ...row, Type: 'Other' }],
    [ex, { ...row, CurrentPrice: null }], [{ ...ex, CurrentPrice: 3 }, row]]) {
    const lookup = createTradeMarket({ fetchRemote: async () => response(...rows) });
    assert.equal((await lookup(spec, ctx)).price, undefined);
  }
});

test('user-pasted listing prices retain currency and repetitions, excluding stats and missing units', () => {
  assert.deepEqual(readListingPrices('Item Level: 80\n+29% Fire Resistance\nBuyout Price: 1× Divine Orb\n~b/o 500 exalted\n直購價：2 神聖石\n2×\nChaos Orb\n1,200 崇高石\n0 ex\n2 神圣石\n1/2 ex\n5'), [
    { amount: 1, currency: 0 }, { amount: 500, currency: 1 }, { amount: 2, currency: 0 },
    { amount: 2, currency: 2 }, { amount: 1200, currency: 1 }, { amount: 2, currency: 0 },
  ]);
});

function listing(amount = 120) {
  return {
    id: 'test-id', listing: { price: { amount, currency: 'divine' }, fee: 1234,
      account: { name: 'private-name' }, hideout_token: 'private-value', indexed: '2026-12-29T12:00:00Z' },
    item: { baseType: 'Roaring Staff', name: 'Test Staff', ilvl: 80, league: 'Standard', realm: 'poe2',
      note: '~b/o 1 exalted', grantedSkills: [{ values: [['Level 18 Unleash', 25]] }],
      explicitMods: [
        { description: '+4 to Level of all [Spell|Spell] Skills', hash: 'stat.fractured.stat_124131830', flags: { fractured: true }, mods: [{ tier: 'P1' }] },
        { description: '+1 to Level of all [Spell|Spell] Skills', hash: 'stat.crafted.stat_124131830', domain: 'crafted', mods: [{ tier: 'P1' }] },
        { description: '35% reduced [Attributes|Attribute] Requirements', hash: 'stat.explicit.stat_3639275092', mods: [{ tier: 'S1' }] },
      ],
      runeMods: [{ description: '+1 to Level of all [Spell|Spell] Skills', hash: 'stat.rune.stat_124131830' }] },
  };
}

test('large snapshots use listing prices, preserve independent tiers and omit private fields', () => {
  const record = listing();
  record.item.padding = 'x'.repeat(73098);
  const snap = readListingSnapshot(JSON.stringify({ result: [record, record, null, listing(0),
    { ...listing(3), id: 'second' }, { ...listing(7), id: 'third' }] }));
  assert.equal(snap.skipped, 3);
  assert.deepEqual(snap.rows.map(r => r.amount), [120, 3, 7]);
  assert.doesNotMatch(JSON.stringify(snap), /private|padding|test-id|hideout|~b\/o/);
  const keys = listingKeys(snap.rows);
  assert.equal(keys.stats.length, 4);
  assert.doesNotMatch(JSON.stringify(keys), /private|Test Staff|Standard|divine/);
  const dict = tradeListingLabels(ctx, keys);
  assert.equal(dict.bases['Roaring Staff'].tw, '咆哮長杖');
  assert.equal(dict.skills.Unleash.cn, '释出');
  const mods = snap.rows[0].mods;
  assert.deepEqual(mods.map(m => m.domain), ['fractured', 'crafted', 'explicit', 'rune']);
  assert.deepEqual(mods.map(m => m.tiers), [['P1'], ['P1'], ['S1'], []]);
  assert.deepEqual(mods.map(m => listingModText(m, dict.stats[m.id], 'cn')),
    ['+4全部法术技能等级', '+1全部法术技能等级', '属性需求降低 35%', '+1全部法术技能等级']);
  assert.equal(listingModText(mods[1], dict.stats[mods[2].id], 'cn'), mods[1].text);
  assert.throws(() => readListingSnapshot('{}'));
});

test('market panel discards late replies, reuses official CTA and clears imported prices on invalidation', async () => {
  const make = (tag, className, textContent) => Object.assign(new EventTarget(), {
    tag, className, textContent, children: [], setAttribute() {},
    replaceChildren(...nodes) { this.children = nodes; }, append(...nodes) { this.children.push(...nodes); },
    addEventListener(type, fn) {
      if (type.startsWith('poe2-')) return EventTarget.prototype.addEventListener.call(this, type, fn);
      this[type] = fn;
    },
  });
  const nodes = new Map();
  const $ = id => { if (!nodes.has(id)) nodes.set(id, make('div')); return nodes.get(id); };
  let complete, opened = 0, calls = 0, installed = false;
  const market = setupMarketPanel({ $, make, lang: () => 'cn', available: () => installed, api: () => {
    calls++;
    return new Promise(resolve => { complete = resolve; });
  } });
  const panel = $('trade-market'), toggle = $('trade-market-toggle');
  const quote = { status: 'ok', price: 2000, divineRate: 250, fetchedAt: 1000, name: 'Mageblood' };
  market.bind(compileTradeLink(spec, ctx));
  assert.equal(toggle.hidden, true);
  assert.equal(market.search($('trade-open-btn')), false);
  assert.equal(panel.hidden, true);
  assert.equal(calls, 0);
  installed = true;
  toggle.addEventListener('poe2-listings-open', event => {
    event.preventDefault();
    toggle.dispatchEvent(new CustomEvent('poe2-listings-result', { detail: { id: event.detail.id, status: 'empty' } }));
  });
  market.bind(compileTradeLink(spec, ctx));
  assert.equal(toggle.hidden, false);
  toggle.click();
  assert.equal(calls, 0);
  const pending = panel.children[0].children.at(-1).click();
  market.bind(compileTradeLink({ realm: 'intl', league: 'Standard', category: 'accessory.ring', rarity: 'rare' }, ctx));
  await toggle.click();
  complete(quote);
  await pending;
  assert.equal(calls, 1);
  assert.equal(panel.children[0].children[0].textContent, 'Standard');
  const previousWindow = globalThis.window;
  globalThis.window = { open(url) { assert.ok(url.includes('/trade2/search/poe2/Standard?q=')); opened++; } };
  try { panel.children[0].children[1].click(); }
  finally { if (previousWindow) globalThis.window = previousWindow; else delete globalThis.window; }
  assert.equal(opened, 1);
  const input = panel.children.at(-1).children[1];
  input.value = '2 div';
  input.input();
  assert.equal(panel.children.at(-1).children.at(-1).children[1].textContent, '2 神圣石');
  input.value = JSON.stringify({ result: [listing()] });
  const rendering = input.input();
  assert.equal(input.value, '');
  complete(tradeListingLabels(ctx, listingKeys([readListingSnapshot(JSON.stringify({ result: [listing()] })).rows[0]])));
  await rendering;
  const card = panel.children.at(-1).children.at(-1).children[2];
  assert.equal(card.children[0].children[0].textContent, '120 神圣石');
  assert.match(card.children[0].children[1].textContent, /咆哮长杖/);
  assert.match(card.children[2].children[0].textContent, /前 T1 · 破裂/);
  market.reset();
  assert.equal(panel.hidden, true);
  assert.equal(panel.children.length, 0);
  market.bind(compileTradeLink(spec, ctx));
  toggle.click();
  const next = panel.children[0].children.at(-1).click();
  complete(quote);
  await next;
  assert.match(panel.children[0].children[0].textContent, /8 神圣石/);
});
