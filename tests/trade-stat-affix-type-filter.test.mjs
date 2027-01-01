import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { readFile, writeFile, mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { buildTradeDraftFromItem, compileTradeLink, evaluateTradeStats, getTradeMeta, searchTradeStats } from '../trade-search.mjs';
import { enrichItemAffixes } from '../mod-affixes.mjs';
import { parseGameItemClipboard } from '../game-item-import.mjs';
import { affixLinkKey, readTradeAffixInputs } from '../trade-affix-links.mjs';
import { listTradeWishlist, upsertTradeWishlistItem } from '../trade-wishlist.mjs';
import { setupTradeModal } from '../dist/trade-modal.js';

const ctx = { baseRoot: fileURLToPath(new URL('..', import.meta.url)) };
const target = {
  query: 'life',
  category: 'armour.gloves',
  statCategory: 'resources',
  includeAffixes: true,
  limit: 5,
};

function optionAffixType(option) {
  return option.affixType ?? option.slotInfo?.affixType ?? null;
}

const ring = { category: 'accessory.ring', baseName: 'Iron Ring', limitBaseType: true, league: 'Standard' };
const rarity = 'explicit.stat_3917489142';

test('all verified equipment stats keep both sides, including hybrid components, independent of cache order', () => {
  const { mods, links } = readTradeAffixInputs(ctx);
  const shared = new Map();
  for (const [slug, pools] of Object.entries(mods.payload.classes)) {
    for (const pool of ['normal', 'desecrated']) for (const row of pools[pool] ?? []) {
      const link = links.payload.links[affixLinkKey(pool, row)];
      if (!link || ![1, 2].includes(row.g)) continue;
      for (const part of link.parts) {
        const key = slug + '/' + part.id;
        const sides = shared.get(key) ?? new Set();
        sides.add(row.g === 1 ? 'prefix' : 'suffix');
        shared.set(key, sides);
      }
    }
  }
  const both = [];
  for (const [key, sides] of shared) {
    if (sides.size !== 2) continue;
    both.push(key);
    const [slug, query] = key.split('/');
    const input = { slug, lockPoolSlug: true, query, availableOnly: true };
    const option = affixType => searchTradeStats(ctx, { ...input, affixType }).items.find(x => x.id === query);
    const suffix = option('suffix');
    const all = option('');
    const prefix = option('prefix');
    assert.equal(prefix.slotInfo.affixType, 'prefix', key);
    assert.equal(suffix.slotInfo.affixType, 'suffix', key);
    assert.deepEqual(all.sideLadders.prefix.tiers, prefix.tierLadder.tiers, key);
    assert.deepEqual(all.sideLadders.suffix.tiers, suffix.tierLadder.tiers, key);
    const expectedCombined = Math.max(prefix.slotInfo.maxRoll, suffix.slotInfo.maxRoll)
      + Math.max(0, Math.min(prefix.slotInfo.maxRoll, suffix.slotInfo.maxRoll));
    assert.equal(all.tierLadder.combinedMaxRoll, expectedCombined, key);
  }
  assert.ok(both.includes('Rings/' + rarity));
  assert.ok(both.includes('Boots_dex/explicit.stat_915769802'));
  assert.ok(both.includes('Bows/explicit.stat_803737631'));
});

test('manual ring rarity choices survive re-evaluation, saved drafts and compile to a single total', async t => {
  const dataDir = await mkdtemp(join(tmpdir(), 'poe2-shared-stat-'));
  t.after(() => rm(dataDir, { recursive: true, force: true }));
  const local = { ...ctx, dataDir };
  const stats = ['prefix', 'suffix'].map(side => {
    const found = searchTradeStats(local, { ...ring, query: '稀有度', domain: 'explicit', availableOnly: true, affixType: side });
    const [item] = found.items;
    assert.equal(item.id, rarity);
    assert.equal(item.affixType, side);
    assert.equal(found.categories.find(c => c.id === 'other').availableCount, 1);
    return { rowId: side, statId: item.id, domain: item.domain, affixType: item.affixType, matchMethod: item.matchMethod,
      min: side === 'prefix' ? 17 : 16, max: side === 'prefix' ? 19 : 18 };
  });
  const spec = { ...ring, stats };
  const { item } = await upsertTradeWishlistItem(local, { spec });
  const saved = (await listTradeWishlist(local)).items.find(entry => entry.id === item.id);
  const refreshed = evaluateTradeStats(saved.spec, local).stats;
  assert.deepEqual(refreshed.map(r => r.group), ['prefix', 'suffix']);
  assert.deepEqual(refreshed[1].tierLadder.tiers.map(r => [r.min, r.max, r.ilvlReq]), [[15, 18, 40], [11, 14, 24], [6, 10, 3]]);
  const compiled = compileTradeLink({ ...ring, stats: refreshed }, local);
  assert.deepEqual(compiled.queryPayload.query.stats[0].filters, [{ id: rarity, value: { min: 33, max: 37 } }]);
  assert.deepEqual([compiled.appliedSummary.prefixCount, compiled.appliedSummary.suffixCount], [1, 1]);
  assert.equal(compileTradeLink({ ...spec, statGroupType: 'count', countMin: 1 }, local).queryPayload.query.stats[0].filters.length, 2);
  assert.equal(compileTradeLink({ ...ring, stats: [{ ...stats[1], min: 19, max: null }] }, local).feasibilityIssues[0].maxRoll, 18);
  assert.equal(searchTradeStats(local, { ...ring, query: 'desecrated.stat_3917489142', availableOnly: true }).total, 0);
});

test('imported rarity honours side tags and original roll ranges, marking ambiguous raw pairs', () => {
  for (const [lines, inferred] of [
    [['{suffix}17', '{prefix}18'], false],
    [['{range:1}(15-18)', '{range:0}(16-19)'], false],
    [['17', '18'], true],
  ]) {
    const base = { type: 'Ring', baseName: 'Iron Ring', rarity: 'RARE',
      raw: 'Item Level: 82\nImplicits: 0\n' + lines.map(s => s + '% increased Rarity of Items found').join('\n') };
    const item = { ...base, ...enrichItemAffixes({ rootDir: ctx.baseRoot }, base) };
    const draft = buildTradeDraftFromItem(item, { ctx });
    assert.deepEqual(draft.stats.map(r => [r.group, r.tierLadder.maxRoll, r.tagKeys.includes('inferred_side')]),
      [['prefix', 19, inferred], ['suffix', 18, inferred]]);
    assert.deepEqual(compileTradeLink(draft, ctx).queryPayload.query.stats[0].filters,
      [{ id: rarity, value: { min: draft.stats.reduce((sum, s) => sum + s.min, 0) } }]);
  }
});

test('stat catalog filters prefixes and suffixes before paging', () => {
  const all = searchTradeStats(ctx, target);
  const prefixes = searchTradeStats(ctx, { ...target, affixType: 'prefix' });
  const suffixes = searchTradeStats(ctx, { ...target, affixType: 'suffix' });

  assert.ok(prefixes.total > 0);
  assert.ok(suffixes.total > 0);
  assert.ok(prefixes.total < all.total);
  assert.ok(suffixes.total < all.total);
  assert.ok(prefixes.options.every(option => optionAffixType(option) === 'prefix'));
  assert.ok(suffixes.options.every(option => optionAffixType(option) === 'suffix'));

  const nextPrefixPage = searchTradeStats(ctx, {
    ...target,
    affixType: 'prefix',
    offset: prefixes.nextOffset,
  });
  assert.equal(nextPrefixPage.total, prefixes.total);
  assert.ok(nextPrefixPage.options.every(option => optionAffixType(option) === 'prefix'));
});

test('time-lost jewel opposite-signed prefix and suffix merge into exact net interval across languages', () => {
  const small = 'explicit.stat_1060572482';
  const large = 'explicit.stat_3891355829|2';
  const forms = {
    en: ['Upgrades Radius to Large\n25% reduced Effect of Small Passive Skills in Radius', '@% increased Effect of Small Passive Skills in Radius'],
    tw: ['升級範圍至大\n減少25%範圍內小型天賦的效果', '增加@%範圍內小型天賦的效果'],
    cn: ['将范围升级为大型\n范围内的小型天赋效果降低 25%', '范围内的小型天赋效果提高 @%'],
  };
  const bases = [
    { en: 'Time-Lost Ruby', tw: '時迭紅寶石', cn: '失落的红玉' },
    { en: 'Time-Lost Emerald', tw: '時迭綠寶石', cn: '失落的翡翠' },
    { en: 'Time-Lost Sapphire', tw: '時迭藍寶石', cn: '失落的蓝玉' },
    { en: 'Time-Lost Diamond', tw: '時迭鑽石', cn: '失落的宝钻' },
  ];
  const makeJewel = (base, raw) => parseGameItemClipboard(
    ['Rarity: Rare', 'Storm Eye', base, '--------', 'Item Level: 82', '--------', raw].join('\n'),
    ctx,
  ).item;

  for (const base of bases) {
    for (const [lang, [prefix, suffix]] of Object.entries(forms)) {
      for (const val of [16, 20, 24]) {
        const item = makeJewel(base[lang], `${prefix}\n${suffix.replace('@', String(val))}`);
        const draft = buildTradeDraftFromItem(item, { ctx, league: 'Standard' });
        const compiled = compileTradeLink(draft, ctx);
        assert.equal(compiled.ready, true, `${base.en} ${lang} ${val}`);
        assert.ok(compiled.tradeUrl, `${base.en} ${lang} ${val}`);
        assert.deepEqual(
          compiled.queryPayload.query.stats[0].filters,
          [{ id: large }, { id: small, value: { min: val - 25, max: -1 } }],
          `${base.en} ${lang} ${val}`,
        );
        assert.deepEqual([compiled.appliedSummary.prefixCount, compiled.appliedSummary.suffixCount], [1, 1]);
      }
    }
  }

  // Single-side controls, unchecking either side, and COUNT mode staying unmerged
  const pairItem = makeJewel('Time-Lost Ruby', `${forms.en[0]}\n${forms.en[1].replace('@', '24')}`);
  const pairDraft = buildTradeDraftFromItem(pairItem, { ctx, league: 'Standard' });
  const withoutSuffix = compileTradeLink({
    ...pairDraft,
    stats: pairDraft.stats.map(s => (s.group === 'suffix' ? { ...s, enabled: false } : s)),
  }, ctx);
  assert.equal(withoutSuffix.ready, true);
  assert.deepEqual(withoutSuffix.queryPayload.query.stats[0].filters, [{ id: large }, { id: small, value: { max: -25 } }]);

  const withoutPrefix = compileTradeLink({
    ...pairDraft,
    stats: pairDraft.stats.map(s => (s.group === 'prefix' ? { ...s, enabled: false } : s)),
  }, ctx);
  assert.equal(withoutPrefix.ready, true);
  assert.deepEqual(withoutPrefix.queryPayload.query.stats[0].filters, [{ id: small, value: { min: 24 } }]);

  const countMode = compileTradeLink({ ...pairDraft, statGroupType: 'count', countMin: 1 }, ctx);
  assert.equal(countMode.ready, true);
  assert.equal(countMode.queryPayload.query.stats[0].filters.filter(f => f.id === small).length, 2);

  // Contradictory required `and` bounds must be blocked (both merged impossible and unmerged duplicate)
  const mergedImpossible = compileTradeLink({
    ...pairDraft,
    stats: pairDraft.stats.map(s => (s.statId === small && s.group === 'prefix' ? { ...s, max: -30 } : s)),
  }, ctx);
  assert.equal(mergedImpossible.ready, false);
  assert.equal(mergedImpossible.tradeUrl, null);
  assert.ok(mergedImpossible.unresolvedFilters.some(f => f.blocking));

  const unmergedDuplicate = compileTradeLink({
    category: 'jewel',
    league: 'Standard',
    stats: [
      { rowId: 'a', statId: small, domain: 'explicit', max: -25, enabled: true },
      { rowId: 'b', statId: small, domain: 'explicit', min: 24, enabled: true },
    ],
  }, ctx);
  assert.equal(unmergedDuplicate.ready, false);
  assert.equal(unmergedDuplicate.tradeUrl, null);
  assert.ok(unmergedDuplicate.unresolvedFilters.some(f => f.blocking));
});

async function withTradeModal(check) {
  class El extends EventTarget {
    constructor(tag, cls = '', label = '') {
      super();
      Object.assign(this, {
        tag, className: cls, textContent: label, options: [], children: [],
        open: false, hidden: true, value: '', disabled: false, dataset: {}, validity: {},
        style: { setProperty() {} },
        classList: { add() {}, remove() {}, toggle: (name, on) => {
          if (name === 'is-active') this.active = on;
        }, contains() { return false; } },
      });
    }
    replaceChildren(...children) { this.children = children; }
    append(...nodes) { this.children.push(...nodes); }
    prepend(...nodes) { this.children.unshift(...nodes); }
    querySelectorAll(selector) {
      if (!/^\.[\w-]+$/.test(selector)) return [];
      return this.children.flatMap(el => el instanceof El
        ? [...(el.className.split(' ').includes(selector.slice(1)) ? [el] : []), ...el.querySelectorAll(selector)] : []);
    }
    querySelector() { return new El('div'); }
    closest() { return new El('section'); }
    setAttribute() {} removeAttribute() {} focus() {} blur() {} select() {} remove() {}
    showModal() { this.open = true; }
    click() { if (!this.disabled) this.dispatchEvent(new Event('click')); }
  }
  const origDoc = globalThis.document;
  const origLs = globalThis.localStorage;
  const map = new Map();
  const $ = id => {
    if (!map.has(id)) map.set(id, new El('div'));
    return map.get(id);
  };
  globalThis.document = { getElementById: $ };
  globalThis.localStorage = { getItem() { return null; }, setItem() {} };
  const delay = ms => new Promise(r => setTimeout(r, ms));
  try {
    const logs = [];
    const api = async (path, opts) => {
      if (path.startsWith('/api/trade/meta')) return getTradeMeta(ctx);
      const body = JSON.parse(opts.body);
      if (path === '/api/trade/draft') return buildTradeDraftFromItem(body.item, { ...body, ctx, league: 'Standard' });
      if (path === '/api/trade/evaluate') return evaluateTradeStats(body, ctx);
      if (path === '/api/trade/link') {
        const link = compileTradeLink(body, ctx);
        logs.push({ body, link });
        return link;
      }
      throw new Error(path);
    };
    const panel = setupTradeModal({
      api,
      getLang: () => 'cn',
      make: (...args) => new El(...args),
      onNotice() {},
      makeInlineCopyButton: () => new El('button'),
    });
    await check({ panel, logs, $, delay });
  } finally {
    globalThis.document = origDoc;
    globalThis.localStorage = origLs;
  }
}

test('without a browser extension the modal and overlay open the same official listing search', () =>
  withTradeModal(async ({ panel, logs, $ }) => {
    const ring = parseGameItemClipboard([
      'Rarity: Rare', 'Storm Loop', 'Iron Ring', '--------', 'Item Level: 82', '--------',
      '+94 to maximum Life', '+34% to Fire Resistance',
    ].join('\n'), ctx).item;
    const previous = globalThis.window;
    const visits = [];
    globalThis.window = { open: url => visits.push(url), location: { replace: url => visits.push(url) } };
    try {
      await panel.openForItem(ring);
      const link = logs.at(-1).link;
      assert.ok(link.ready && link.tradeUrl.includes('?q='));
      assert.equal($('trade-market-toggle').hidden, true);
      $('trade-open-btn').click();
      assert.equal($('trade-market').hidden, true);
      await panel.openForItem(ring, { openOfficial: true });
      assert.deepEqual(visits, [link.tradeUrl, link.tradeUrl]);
    } finally {
      if (previous) globalThis.window = previous;
      else delete globalThis.window;
    }
  }));

test('live damage tiers keep the clicked tier at overlapping minima and infer only on manual edits', () =>
  withTradeModal(async ({ panel, logs, $, delay }) => {
    const ring = parseGameItemClipboard([
      'Rarity: Rare', 'Storm Loop', 'Iron Ring', '--------', 'Item Level: 82', '--------',
      '{ Prefix Modifier (Tier: 2) }', 'Adds 12(10-15) to 24(18-26) Physical Damage to Attacks',
    ].join('\n'), ctx).item;
    await panel.openForItem(ring);
    const all = name => $('trade-stats-list').querySelectorAll('.' + name);
    const badge = () => all('trade-live-tier-pill')[0]?.textContent;
    const active = () => all('trade-tier-chip').filter(c => c.active).map(c => Number(c.dataset.tier));
    const enter = value => {
      const input = all('trade-num-input')[0];
      input.value = String(value);
      input.dispatchEvent(new Event('input'));
    };
    assert.equal(badge(), 'T1 / T2');
    assert.match(all('trade-stat-sub')[0].textContent, /原装备 T2/);
    assert.match(all('trade-ladder-hint')[0].textContent, /17–20.5/);
    assert.deepEqual(active(), [1, 2]);
    enter(21);
    assert.equal(badge(), 'T1');
    assert.deepEqual(active(), [1]);
    enter(16);
    assert.equal(badge(), 'T2');
    enter('');
    assert.deepEqual(active(), []);
    enter(26);
    assert.deepEqual(active(), []);
    assert.equal(badge(), undefined);
    assert.equal(all('trade-fix-cap-btn').length, 1);
    for (const [i, chip] of all('trade-tier-chip').entries()) {
      chip.click();
      assert.equal(badge(), 'T' + (i + 1));
      assert.deepEqual(active(), [i + 1]);
    }
    all('trade-tier-chip')[0].click();
    assert.equal(all('trade-num-input')[0].value, '17');
    assert.equal(badge(), 'T1');
    assert.deepEqual(active(), [1]);
    assert.match(all('trade-ladder-hint')[0].textContent, /^T1 区间 .*iLvl 75.*也可能搜到 T2/);
    await delay(230);
    assert.deepEqual(logs.at(-1).link.queryPayload.query.stats[0].filters,
      [{ id: 'explicit.stat_3032590688', value: { min: 17 } }]);
    await panel.openFromSpec(logs.at(-1).body);
    assert.equal(badge(), 'T1');
    assert.deepEqual(active(), [1]);
    assert.match(all('trade-stat-sub')[0].textContent, /原装备 T2/);
    enter(17);
    assert.equal(badge(), 'T1 / T2');
    assert.deepEqual(active(), [1, 2]);
    enter(20.5);
    assert.deepEqual(active(), [1, 2]);
    await delay(230);
    assert.deepEqual(logs.at(-1).link.queryPayload.query.stats[0].filters,
      [{ id: 'explicit.stat_3032590688', value: { min: 20.5 } }]);
  }));

test('applyRelax respects bound direction, fixed rolls, single-side signed stats and granted skills', () =>
  withTradeModal(async ({ panel, logs, $, delay }) => {
    const small = 'explicit.stat_1060572482';
    const large = 'explicit.stat_3891355829|2';
    const jewel = parseGameItemClipboard([
      'Rarity: Rare',
      'Storm Eye',
      'Time-Lost Ruby',
      '--------',
      'Item Level: 82',
      '--------',
      'Upgrades Radius to Large',
      '25% reduced Effect of Small Passive Skills in Radius',
      '24% increased Effect of Small Passive Skills in Radius',
    ].join('\n'), ctx).item;

    await panel.openForItem(jewel);
    assert.deepEqual(logs.at(-1).link.queryPayload.query.stats[0].filters, [{ id: large }, { id: small, value: { min: -1, max: -1 } }]);

    for (const [pct, expectedMin] of [[90, -4], [80, -6], [100, -1]]) {
      const before = logs.length;
      $(`trade-relax-${pct}`).click();
      await delay(230);
      assert.equal(logs.length, before + 1);
      const { body, link } = logs.at(-1);
      assert.equal(link.ready, true, `relax ${pct}`);
      assert.equal(link.requiresConfirmation, false, `relax ${pct}`);
      assert.equal($('trade-open-btn').disabled, false, `relax ${pct}`);
      const prefixRow = body.stats.find(r => r.statId === small && r.group === 'prefix');
      assert.equal(prefixRow.min, null, `prefix min untouched at ${pct}`);
      assert.equal(prefixRow.max, -25, `prefix max stays -25 at ${pct}`);
      assert.deepEqual(
        link.queryPayload.query.stats[0].filters,
        [{ id: large }, { id: small, value: { min: expectedMin, max: -1 } }],
        `relax ${pct}`,
      );
    }

    // Negative single-side upper bound, positive single-side, unique negative lower bound, granted skill
    const slowJewel = parseGameItemClipboard([
      'Rarity: Rare',
      'Slow Eye',
      'Time-Lost Emerald',
      '--------',
      'Item Level: 82',
      '--------',
      'Notable Passive Skills in Radius also grant 5% reduced Slowing Potency of Debuffs on You',
    ].join('\n'), ctx).item;
    await panel.openForItem(slowJewel);
    const slowBefore = logs.length;
    $('trade-relax-90').click();
    await delay(230);
    assert.equal(logs.length, slowBefore + 1);
    assert.equal(logs.at(-1).body.stats[0].min, null);
    assert.equal(logs.at(-1).body.stats[0].max, -4);
    assert.equal(logs.at(-1).link.ready, true);

    const lifeRing = parseGameItemClipboard([
      'Rarity: Rare',
      'Life Band',
      'Iron Ring',
      '--------',
      'Item Level: 82',
      '--------',
      '+120 to maximum Life',
    ].join('\n'), ctx).item;
    await panel.openForItem(lifeRing);
    for (const [pct, expectedMin] of [[90, 108], [80, 96], [100, 120]]) {
      $('trade-relax-' + pct).click();
      await delay(230);
      assert.equal(logs.at(-1).body.stats[0].min, expectedMin);
      assert.equal(logs.at(-1).body.stats[0].max, null);
    }

    const negUnique = parseGameItemClipboard([
      'Rarity: Unique',
      'Blistering Bond',
      'Ruby Ring',
      '--------',
      'Item Level: 82',
      '--------',
      '-12% to Cold Resistance',
    ].join('\n'), ctx).item;
    const negDraft100 = buildTradeDraftFromItem(negUnique, { ctx, league: 'Standard', relaxPct: 100 });
    const negDraft90 = buildTradeDraftFromItem(negUnique, { ctx, league: 'Standard', relaxPct: 90 });
    const cold100 = negDraft100.stats.find(r => r.actualValues?.[0] === -12);
    const cold90 = negDraft90.stats.find(r => r.actualValues?.[0] === -12);
    assert.ok(cold100 && cold90);
    assert.equal(cold100.min, -12);
    assert.equal(cold90.min, -14);
    assert.equal(cold90.max, null);

    const staff = parseGameItemClipboard([
      'Rarity: Rare',
      'Storm Stick',
      'Paralysing Staff',
      '--------',
      'Item Level: 82',
      '--------',
      'Grants Skill: Level 17 Enervating Nova',
    ].join('\n'), ctx).item;
    await panel.openForItem(staff);
    const skillBefore = logs.length;
    $('trade-relax-80').click();
    await delay(230);
    assert.equal(logs.length, skillBefore + 1);
    const skillRow80 = logs.at(-1).body.stats.find(r => r.domain === 'skill');
    assert.ok(skillRow80);
    assert.equal(skillRow80.min, 17);
  }));

test('dual-side manual intervals intersect pool ranges and block unattainable sides', () => {
  const small = 'explicit.stat_1060572482';
  const large = 'explicit.stat_3891355829|2';
  const item = parseGameItemClipboard([
    'Rarity: Rare',
    'Storm Eye',
    'Time-Lost Ruby',
    '--------',
    'Item Level: 82',
    '--------',
    'Upgrades Radius to Large',
    '25% reduced Effect of Small Passive Skills in Radius',
    '20% increased Effect of Small Passive Skills in Radius',
  ].join('\n'), ctx).item;
  const baseDraft = buildTradeDraftFromItem(item, { ctx, league: 'Standard' });
  const withBounds = (preMax, sufMin, sufMax) => ({
    ...baseDraft,
    stats: baseDraft.stats.map(r => (r.statId !== small ? r : {
      ...r,
      ...(r.group === 'prefix' ? { max: preMax } : { min: sufMin, max: sufMax }),
    })),
  });

  const exact20 = compileTradeLink(withBounds(-20, 20, 20), ctx);
  assert.equal(exact20.ready, true);
  assert.deepEqual(exact20.queryPayload.query.stats[0].filters, [{ id: large }, { id: small, value: { min: -5, max: -5 } }]);

  const range16to20 = compileTradeLink(withBounds(-20, 16, 20), ctx);
  assert.equal(range16to20.ready, true);
  assert.deepEqual(range16to20.queryPayload.query.stats[0].filters, [{ id: large }, { id: small, value: { min: -9, max: -5 } }]);

  for (const sufMin of [16, 24]) {
    const impossible = compileTradeLink(withBounds(-30, sufMin, null), ctx);
    assert.equal(impossible.ready, false);
    assert.equal(impossible.tradeUrl, null);
    assert.ok(impossible.unresolvedFilters.some(f => f.blocking));
  }

  // Single-row over-max manual search continues to use feasibilityIssues warning convention
  const singleOverMax = compileTradeLink({
    ...ring,
    stats: [{
      rowId: 'suffix',
      statId: rarity,
      domain: 'explicit',
      affixType: 'suffix',
      matchMethod: 'affix-side',
      min: 19,
      max: null,
      enabled: true,
    }],
  }, ctx);
  assert.equal(singleOverMax.ready, true);
  assert.equal(singleOverMax.feasibilityIssues[0].maxRoll, 18);
});

test('wishlist v10 conflicting cached link auto-recompiles on first read preserving metadata', async t => {
  const dataDir = await mkdtemp(join(tmpdir(), 'poe2-wishlist-v11-'));
  t.after(() => rm(dataDir, { recursive: true, force: true }));
  const local = { ...ctx, dataDir };
  const small = 'explicit.stat_1060572482';
  const large = 'explicit.stat_3891355829|2';
  const item = parseGameItemClipboard([
    'Rarity: Rare',
    'Storm Eye',
    'Time-Lost Ruby',
    '--------',
    'Item Level: 82',
    '--------',
    'Upgrades Radius to Large',
    '25% reduced Effect of Small Passive Skills in Radius',
    '24% increased Effect of Small Passive Skills in Radius',
  ].join('\n'), ctx).item;
  const spec = buildTradeDraftFromItem(item, { ctx, league: 'Standard' });
  const { item: saved } = await upsertTradeWishlistItem(local, {
    spec,
    label: 'My Jewel',
    note: 'Keep this note',
    purchased: true,
  });
  const storePath = join(dataDir, '.trade-wishlist.json');
  const persisted = JSON.parse(await readFile(storePath, 'utf8'));
  const cached = persisted.items[0].compiled;
  const url = new URL(cached.tradeUrl);
  url.searchParams.set('q', JSON.stringify({
    query: {
      status: { option: 'securable' },
      stats: [{ type: 'and', filters: [{ id: large }, { id: small, value: { max: -25 } }, { id: small, value: { min: 24 } }] }],
      type: 'Time-Lost Ruby',
      filters: { type_filters: { filters: { category: { option: 'jewel' } } } },
    },
    sort: { price: 'asc' },
  }));
  cached.tradeUrl = url.href;
  cached.validationVersion = 10;
  await writeFile(storePath, JSON.stringify(persisted));

  const reloaded = (await listTradeWishlist(local)).items.find(it => it.id === saved.id);
  assert.equal(reloaded.label, 'My Jewel');
  assert.equal(reloaded.note, 'Keep this note');
  assert.equal(reloaded.purchased, true);
  assert.equal(reloaded.compiled.validationVersion, 12);
  assert.equal(reloaded.compiled.ready, true);
  assert.deepEqual(
    JSON.parse(new URL(reloaded.compiled.tradeUrl).searchParams.get('q')).query.stats[0].filters,
    [{ id: large }, { id: small, value: { min: -1, max: -1 } }],
  );
});

test('fractured and revealed normal hybrid rolls keep their original tiers and official domains', () =>
  withTradeModal(async ({ panel, logs, $, delay }) => {
    for (const domain of ['fractured', 'desecrated']) {
      const tag = domain === 'fractured' ? 'Fractured' : 'Desecrated';
      const item = parseGameItemClipboard([
        'Rarity: Rare', 'Storm Shroud', 'Sacramental Robe', '--------', 'Item Level: 82', '--------',
        '{ ' + tag + ' Prefix Modifier (Tier: 1) }', '+28(26-30) to maximum Energy Shield',
        '41(39-42)% increased Energy Shield',
      ].join('\n'), ctx).item;
      await panel.openForItem(item);
      const all = name => $('trade-stats-list').querySelectorAll('.' + name);
      assert.equal(all('trade-tier-chip').length, 12);
      all('trade-tier-chip')[1].click();
      assert.deepEqual(all('trade-tier-chip').filter(c => c.active).map(c => c.dataset.tier), ['2', '2']);
      await delay(260);
      assert.deepEqual(logs.at(-1).link.queryPayload.query.stats[0].filters, [
        { id: domain + '.stat_4052037485', value: { min: 21 } },
        { id: domain + '.stat_4015621042', value: { min: 33 } },
      ]);
    }
  }));
