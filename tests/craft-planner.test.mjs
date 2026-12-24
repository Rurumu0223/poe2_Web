import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { craftCatalog } from '../craft-catalog.mjs';
import { listTargets } from '../craft-intent.mjs';
import { createCraftWorkspace } from '../craft-planner.mjs';
import { enrichItemAffixes } from '../mod-affixes.mjs';
import { normalizeBuildSnapshot } from '../analysis-snapshot.mjs';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { checkAdd, normalizeCraftItem, plannedAffix, renderValues } from '../craft-item.mjs';
import { craftActions, evaluateCraft, goalMatches } from '../craft-rules.mjs';
import { executeCraft, verifyCraftResult } from '../craft-execution.mjs';
import { validateCraft } from '../craft-validation.mjs';

const rootDir = fileURLToPath(new URL('..', import.meta.url));
const ctx = { rootDir, dataDir: join(rootDir, 'tests', 'isolated-data') };
const ring = { baseName: 'Iron Ring', slug: 'Rings', rarity: 'magic', itemLevel: 82 };
const shoes = { ...ring, baseName: 'Vaal Greaves', slug: 'Boots_str' };
const mod = (instanceId, affixType, family, extra) => ({ instanceId, affixType, family, ...extra });
const fire = mod('fire', 'suffix', 'FireResistance', { values: [34] });
const life = mod('life', 'prefix', 'IncreasedLife', { values: [94] });
const rare = { ...ring, rarity: 'rare', affixes: [fire, life] };
const mind = 'Perfect_Essence_of_the_Mind';
const body = 'Essence_of_the_Body';
const pick = (row, values) => ({ id: row.id, values });
const expectStatus = status => e => e.status === status;

function start(item) {
  const api = createCraftWorkspace();
  let state = api('start', { item }, ctx);
  const call = (operation, data) => api(operation, { planId: state.planId, snapshotId: state.snapshotId,
    generation: state.generation, revision: state.revision, ...data }, ctx);
  const move = (operation, data) => state = call(operation, data);
  const outcomes = (actionId, selection, filter) => call('outcomes', { actionId, selection, filter });
  const preview = (actionId, selection) => call('preview', { actionId, selection });
  const commit = (actionId, selection) => {
    const p = preview(actionId, selection);
    assert.equal(p.complete, true, p.reason);
    return move('apply', { actionId, selection, previewId: p.previewId });
  };
  return { call, outcomes, preview, commit, move, get state() { return state; } };
}

test('catalog round trips all directed class/material branches, including duplicates and pending reviews', () => {
  const { records, materials, summary } = JSON.parse(readFileSync(join(rootDir, 'scripts/craft-evidence.json')));
  const classes = new Set(records.flatMap(r => r.classes));
  const unique = new Set();
  const unresolved = {};
  let defences = 0, attributes = 0;
  let rows = 0, pairs = 0;
  for (const slug of classes) {
    const catalog = craftCatalog(ctx, { slug });
    for (const { id, results, metadata } of catalog.directed.values()) {
      if (!materials[id]) {
        assert.equal(metadata, null);
        assert.ok(results.every(row => row.pending), id + ' must remain unavailable until its PoB source is reviewed');
        continue;
      }
      pairs++;
      unique.add(id);
      assert.equal(metadata, materials[id].metadata);
      for (const row of results) {
        assert.equal(row.weight, 0);
        assert.ok(row.evidence);
        if (row.evidence === 'trap_base_pending') {
          assert.equal(slug, 'Traps');
          assert.match(row.pending, /陷阱/);
          assert.equal(row.pobModId, null);
          unresolved.traps = (unresolved.traps ?? 0) + 1;
        } else if (row.pending) unresolved[id] = (unresolved[id] ?? 0) + 1;
        else assert.ok(row.pobGroup && row.pobModId, slug + ' ' + id);
        if (row.evidence === 'resolved_defences') defences++;
        if (row.evidence === 'resolved_attributes') attributes++;
        rows += row.sourceCount;
      }
    }
  }
  assert.deepEqual([...new Set([...classes].flatMap(slug => [...craftCatalog(ctx, { slug }).directed.keys()]
    .filter(id => !materials[id])))].sort(), ['Bloodbound_Essence', 'Essence_of_the_Sanguar']);
  assert.deepEqual([classes.size, unique.size, pairs, rows], [51, 95, 1660, 2483]);
  assert.deepEqual([defences, attributes], [90, 453]);
  assert.deepEqual(unresolved, { Essence_of_Delirium: 7, Adaptive_Alloy: 1, traps: 12 });
  let mapped = 0, missing = 0;
  const pendingByClass = {};
  for (const slug of [...classes, 'Ruby', 'Sapphire', 'Emerald', 'Diamond']) {
    const catalog = craftCatalog(ctx, { slug });
    for (const row of catalog.normal) {
      if (row.pending) {
        pendingByClass[slug] = (pendingByClass[slug] ?? 0) + 1;
        if (slug === 'Traps') assert.equal(catalog.bases.length, 0);
        else assert.ok(catalog.bases.length > 0);
        missing++;
      } else {
        assert.ok(row.pobGroup && row.pobModId, slug + ' ' + row.id);
        mapped++;
      }
    }
  }
  assert.deepEqual([mapped, missing], [7857, 151]);
  assert.deepEqual(pendingByClass, { Sceptres: 2, Traps: 149 });
  assert.equal(summary.sourceRows, rows);
  const sceptre = craftCatalog(ctx, { slug: 'Sceptres' });
  assert.match(sceptre.directed.get('Adaptive_Alloy').results[0].pending, /权杖/);
  assert.equal(start({ slug: 'Traps' }).call('actions').directed.pending, 33);
  assert.throws(() => start({ ...ring, slug: shoes.slug }), expectStatus(400));
});

test('material filtering, trilingual names and stat goals use the same true branch and range', () => {
  const p = start({ ...ring, affixes: [fire] });
  const q = start(shoes);
  assert.deepEqual(p.call('actions').directed, { total: 30, available: 20, pending: 0, blocked: 10, rarityMatch: 23 });
  assert.equal(q.call('actions').directed.total, 34);
  assert.equal(q.call('actions').directed.rarityMatch, 27);
  assert.equal(start({ ...shoes, rarity: 'rare' }).call('actions').directed.rarityMatch, 7);
  assert.throws(() => p.outcomes('Greater_' + body), expectStatus(400));
  assert.deepEqual(q.outcomes('Greater_' + body).options[0].ranges, [[100, 119]]);
  assert.deepEqual(p.outcomes('Lesser_' + body).options[0].ranges, [[20, 29]]);
  const row = p.outcomes(body).options[0];
  assert.equal(row.pobModId, 'IncreasedLife6');
  assert.deepEqual(row.ranges, [[80, 99]]);
  for (const [min, status] of [[80, 'available'], [90, 'available'], [100, 'blocked']]) {
    const goal = { family: 'IncreasedLife', min, statCategory: 'resources', affixType: 'prefix' };
    const result = p.call('goal', { goal }).actions.find(a => a.id === body);
    assert.equal(result.status, status);
    assert.equal(result.options[0].id, row.id);
    if (min === 90) assert.deepEqual(result.options[0].targetRange, [90, 99]);
  }
  for (const query of ['生命上限', '最大生命', 'maximum Life', '身躯精华', '肉體精髓']) {
    assert.ok(p.call('goal', { goal: { query } }).actions.some(a => a.id === body));
  }
  assert.equal(p.outcomes('Essence_of_Insulation').status, 'blocked');
  const fractional = p.call('goal', { goal: { family: 'IncreasedLife', min: 81.1, max: 81.9 } });
  assert.equal(fractional.actions.find(a => a.id === body).status, 'blocked');
  assert.throws(() => p.call('goal', { goal: { scope: 'character', min: 90 } }), expectStatus(400));
  assert.equal(p.preview(body, { adds: [pick(row)] }).complete, false);
  for (const v of [79, 93.4, 100, '92']) assert.equal(p.preview(body, { adds: [pick(row, [v])] }).status, 'blocked');
  assert.equal(p.preview(body, { adds: [pick(q.outcomes(body).options[0], [94])] }).status, 'blocked');
});

test('alchemy accepts normal and magic items and replaces their old modifiers', () => {
  const normal = start({ ...ring, rarity: 'normal' });
  assert.equal(normal.outcomes('Orb_of_Alchemy').status, 'available');
  assert.deepEqual(normal.outcomes('Orb_of_Alchemy').capacityAfter, { prefix: 3, suffix: 3 });
  const magic = start({ ...ring, affixes: [fire] });
  assert.equal(magic.outcomes('Orb_of_Alchemy').status, 'available');
  assert.deepEqual(magic.outcomes('Orb_of_Alchemy').capacityAfter, { prefix: 3, suffix: 3 });
});

test('immutable previews, explicit rolls, rejection, undo, redo and changed history', () => {
  const original = { ...ring, affixes: [fire] };
  const p = start(original);
  const before = p.state;
  const row = p.outcomes(body).options[0];
  const selection = { adds: [pick(row, [94])] };
  const preview = p.preview(body, selection);
  assert.deepEqual(preview, p.preview(body, selection));
  assert.equal(preview.next.item.affixes[1].lines[0], '+94 to maximum Life');
  assert.equal(preview.next.item.affixes[1].crafted, false);
  assert.deepEqual(before, p.state);
  const request = { actionId: body, selection, previewId: preview.previewId };
  assert.throws(() => p.call('apply', { ...request, revision: 'stale' }), expectStatus(409));
  assert.throws(() => p.call('apply', { ...request, selection: { adds: [pick(row, [83])] } }), expectStatus(409));
  assert.throws(() => p.call('apply', { ...request, selection: { adds: [pick(row, [103])] } }), expectStatus(422));
  preview.next.item.affixes.length = 0;
  const applied = p.move('apply', request);
  assert.equal(applied.item.rarity, 'rare');
  assert.equal(applied.item.affixes.length, 2);
  assert.equal(applied.item.affixes[1].origin.actionId, body);
  assert.deepEqual(applied.step.materialUse, {
    id: body, names: { cn: '身躯精华', tw: '肉體精髓', en: 'Essence of the Body' }, quantity: 1,
  });
  assert.equal(applied.step.probability.status, 'pending');
  assert.equal(applied.step.pathChance.probability, 1);
  assert.ok(applied.step.pathChance.excludesValues);
  assert.ok(applied.step.probability.events.some(event => event.event === '随机数值命中指定分量'));
  assert.equal(p.call('actions').directed.rarityMatch, 7);
  assert.equal(p.move('undo').snapshotId, before.snapshotId);
  assert.throws(() => p.call('apply', request), expectStatus(409));
  assert.deepEqual(p.move('redo').item, applied.item);
  p.move('undo');
  assert.equal(p.commit(body, { adds: [pick(row, [83])] }).canRedo, false);
  assert.throws(() => p.move('redo'), expectStatus(409));
  assert.equal(original.affixes.length, 1);
  assert.equal(original.rarity, 'magic');
});

test('replace paths are checked after removal, omens constrain actual losses, keeping does not', () => {
  const full = { ...rare, affixes: [...rare.affixes, mod('a', 'prefix', 'Armour'), mod('b', 'prefix', 'Mana'),
    mod('c', 'suffix', 'Strength'), mod('d', 'suffix', 'Intelligence', { fractured: true })] };
  const p = start(full);
  assert.equal(p.outcomes('Exalted_Orb').status, 'blocked');
  const choices = p.outcomes(mind, { keepIds: ['life'] });
  assert.deepEqual(choices.possibleLossIds, ['fire', 'life', 'a', 'b', 'c']);
  assert.deepEqual(choices.options[0].removeIds, ['a', 'b']);
  assert.deepEqual(p.call('goal', { goal: { family: choices.options[0].families[0] }, selection: { keepIds: ['life'] } })
    .actions.find(a => a.id === mind).options[0].removeIds, ['a', 'b']);
  const adds = [pick(choices.options[0], [6])];
  assert.match(p.preview(mind, { removeId: 'fire', adds }).reason, /前缀/);
  assert.match(p.preview(mind, { removeId: 'd', adds }).reason, /不可移除/);
  assert.equal(p.commit(mind, { removeId: 'a', adds }).item.affixes.length, 6);
  const q = start(rare);
  const omen = 'Omen_of_Dextral_Crystallisation';
  assert.deepEqual(q.outcomes(mind, { omen }).possibleLossIds, ['fire']);
  assert.equal(q.outcomes('Exalted_Orb', { omen }).status, 'blocked');
  assert.deepEqual(q.commit(mind, { omen, removeId: 'fire', adds }).item.affixes.map(m => m.values), [[94], [6]]);
  assert.equal(q.state.step.selection.omen, omen);
  assert.ok(q.outcomes('Exalted_Orb', { omen: 'Omen_of_Sinistral_Exaltation' }).options.every(o => o.affixType === 'prefix'));
});

test('specified removal odds use every in-game eligible modifier, independent of keep filters', () => {
  const p = start(rare);
  const row = p.outcomes(mind).options.find(option => option.status === 'available');
  const adds = [pick(row, [6])];
  const incomplete = p.preview(mind, { adds });
  assert.equal(incomplete.complete, false);
  assert.equal(incomplete.status, 'available');
  assert.equal(incomplete.requiredSelection, 'removeId');
  assert.equal(incomplete.next, undefined);
  assert.equal(incomplete.previewId, undefined);

  const selected = p.preview(mind, { adds, removeId: 'fire', keepIds: ['life'] });
  const removal = selected.probability.events.find(event => event.event === '随机移除指定词缀');
  assert.equal(removal.status, 'known');
  assert.deepEqual(removal.candidateIds, ['fire', 'life']);
  assert.equal(removal.denominator, 2);
  assert.equal(removal.probability, 0.5);
  assert.equal(selected.probability.status, 'pending');
  assert.equal(selected.probability.probability, null);
});

test('different bases and exclusive attribute branches, special base capacities and jewel caps', () => {
  const p = start(rare);
  const q = start({ ...shoes, rarity: 'rare', affixes: [fire] });
  const hysteria = 'Essence_of_Hysteria';
  assert.equal(p.outcomes(hysteria).options[0].affixType, 'suffix');
  assert.deepEqual(p.outcomes(hysteria).options[0].ranges, [[50, 59]]);
  assert.equal(q.outcomes(hysteria).options[0].affixType, 'prefix');
  assert.deepEqual(q.outcomes(hysteria).options[0].ranges, [[30, 30]]);
  const essence = 'Essence_of_the_Infinite';
  const a = start(ring);
  const result = a.outcomes(essence).options;
  assert.equal(result.length, 3);
  assert.equal(a.preview(essence, { adds: result.map(r => pick(r, [19])) }).status, 'blocked');
  const selected = a.commit(essence, { adds: [pick(result.find(r => r.families[0] === 'Dexterity'), [19])] });
  assert.deepEqual(selected.item.affixes[0].lines, ['+19 to Dexterity']);
  assert.deepEqual(start({ ...rare, baseName: 'Dusk Ring' }).state.capacity, { prefix: 4, suffix: 2 });
  assert.deepEqual(start({ ...ring, baseName: 'Penumbra Ring' }).state.capacity, { prefix: 2, suffix: 0 });
  assert.deepEqual(start({ ...rare, baseName: 'Ruby', slug: 'Ruby' }).state.capacity, { prefix: 2, suffix: 2 });
});

test('Abyss mark replaces one mod, desecration only consumes the mark, reveal preserves protection rules', () => {
  const p = start({ ...rare, affixes: [...rare.affixes, mod('a', 'prefix', 'Mana'), mod('b', 'suffix', 'Strength')] });
  const abyss = 'Essence_of_the_Abyss';
  const marks = p.outcomes(abyss).options;
  assert.equal(marks.length, 2);
  const mark = p.commit(abyss, { removeId: 'fire', adds: [pick(marks.find(r => r.affixType === 'suffix'))] }).item.affixes.at(-1);
  assert.equal(mark.contributes, false);
  const bone = 'Preserved_Collarbone';
  const options = p.outcomes(bone);
  assert.equal(options.forcedRemoveId, mark.instanceId);
  assert.equal(options.options.length, 1);
  assert.equal(p.preview(bone, { removeId: 'a', adds: [pick(options.options[0])] }).status, 'blocked');
  const hidden = p.commit(bone, { adds: [pick(options.options[0])] });
  assert.equal(hidden.item.affixes.length, 4);
  assert.equal(hidden.item.affixes.at(-1).contributes, false);
  assert.equal(hidden.item.affixes.at(-1).elevated, true);
  assert.equal(p.outcomes(bone).status, 'blocked');
  const reveal = 'Reveal_Desecrated';
  const row = p.outcomes(reveal, {}, { query: 'Fire Resistance', availableOnly: true }).options[0];
  const revealed = p.commit(reveal, { adds: [pick(row, [row.ranges[0][0]])] }).item.affixes.at(-1);
  assert.ok(revealed.desecrated && revealed.contributes && !revealed.unrevealed);
  assert.match(p.outcomes('Fracturing_Orb').reason, /仅 3 条/);
  assert.deepEqual(p.outcomes('Orb_of_Annulment', { omen: 'Omen_of_Light' }).removeIds, [revealed.instanceId]);
  p.commit('Orb_of_Annulment', { omen: 'Omen_of_Light', removeId: revealed.instanceId });
  assert.equal(p.outcomes(bone).status, 'available');
  assert.equal(p.move('undo').item.affixes.at(-1).desecrated, true);
});

test('bone thresholds are independent, Iron Ring uses 22 reviewed exclusive mods and normal positive weights', () => {
  const bone = 'Gnawed_Collarbone';
  assert.equal(start({ ...rare, itemLevel: 64 }).outcomes(bone).status, 'available');
  assert.match(start({ ...rare, itemLevel: 65 }).outcomes(bone).reason, /65.*64/);
  const catalog = craftCatalog(ctx, ring);
  assert.equal(catalog.exclusive.length, 22);
  assert.equal(craftCatalog(ctx, { ...ring, baseName: 'Gold Ring' }).exclusive.length, 0);
  assert.ok(catalog.normal.every(row => row.weight > 0));
  const p = start(rare);
  const actionId = 'Ancient_Collarbone';
  p.commit(actionId, { adds: [pick(p.outcomes(actionId).options[0])] });
  const { options } = p.outcomes('Reveal_Desecrated', {}, { limit: 200 });
  assert.ok(options.length && options.every(row => row.level >= 40 && row.level <= 82));
  assert.ok(options.some(row => row.pool === 'desecrated'));
});

test('Desecration and reveal use different auxiliary triggers, costs, and probability evidence', () => {
  const bone = 'Preserved_Collarbone', reveal = 'Reveal_Desecrated';
  const left = 'Omen_of_Sinistral_Necromancy', right = 'Omen_of_Dextral_Necromancy', echo = 'Omen_of_Abyssal_Echoes';
  const bossOmens = ['Omen_of_the_Liege', 'Omen_of_the_Blackblooded', 'Omen_of_the_Sovereign'];
  const p = start({ ...rare, affixes: [] });
  const auxiliaries = (actionId, intent) => p.call('auxiliaries', { actionId, intent }).auxiliaries;
  assert.deepEqual(auxiliaries(bone, { operation: 'add', affixType: 'suffix' }).map(row => [row.id, row.status]),
    [[left, 'blocked'], [right, 'available']]);
  assert.deepEqual(auxiliaries(reveal).map(row => [row.id, row.status]),
    [[echo, 'blocked'], ...bossOmens.map(id => [id, 'blocked'])]);
  assert.equal(p.preview(bone, { omen: echo }).status, 'blocked');
  assert.equal(p.preview(bone, { omens: [left, right] }).status, 'blocked');
  const side = { omen: right, adds: [{ id: 'unrevealed-suffix' }] };
  assert.equal(p.preview(bone, side).probability.probability, 1); // Occupied side only
  assert.equal(p.commit(bone, side).item.affixes[0].contributes, false);
  assert.deepEqual(auxiliaries(reveal).map(row => [row.id, row.status]),
    [[echo, 'available'], ...bossOmens.map(id => [id, 'available'])]);
  assert.equal(p.preview(reveal, { omen: right }).status, 'blocked');
  const pickable = p.outcomes(reveal, { omen: echo }, { availableOnly: true });
  assert.equal(pickable.revealRerolls, 1);
  assert.ok(pickable.options.length && pickable.options.every(row => row.affixType === 'suffix'));
  const row = pickable.options[0];
  assert.equal(row.chance.probability, null);
  assert.equal(row.chance.revealRerolls, 1);
  assert.equal(p.outcomes(reveal).revealRerolls, 0);
  const final = p.commit(reveal, { omen: echo, adds: [pick(row, row.ranges.map(([min]) => min))] });
  assert.equal(final.step.materialUse, null);
  assert.equal(final.item.affixes[0].unrevealed, false);
  assert.deepEqual(final.materialTotals.map(m => [m.id, m.quantity]), [[bone, 1], [right, 1], [echo, 1]]);
  assert.deepEqual(p.move('undo').materialTotals.map(m => m.id), [bone, right]);

  const marked = start({ ...rare, affixes: [mod('mark', 'suffix', 'AbyssTargetMod', { mark: true })] });
  assert.match(marked.preview(bone, { omen: left }).reason, /原位置/);
  assert.equal(marked.preview(bone, { omen: right }).forcedRemoveId, 'mark');
  const full = start({ ...rare, affixes: [life, fire, mod('p2', 'prefix', 'Mana', { fractured: true }),
    mod('p3', 'prefix', 'Damage'), mod('s2', 'suffix', 'Strength'), mod('s3', 'suffix', 'Dexterity')] });
  const direction = full.preview(bone, { omen: left, removeId: 'p3', adds: [{ id: 'unrevealed-prefix' }] });
  assert.equal(direction.complete, true);
  assert.deepEqual(direction.possibleLossIds, ['life', 'p3']);
  assert.equal(direction.probability.probability, null);
  assert.equal(full.preview(bone, { omen: left, removeId: 'fire', adds: [{ id: 'unrevealed-prefix' }] }).status, 'blocked');
  const sideFull = start({ ...rare, affixes: [life, mod('p2', 'prefix', 'Mana'), mod('p3', 'prefix', 'Damage'), fire] });
  assert.deepEqual(sideFull.outcomes(bone, { omen: left }).possibleLossIds, ['life', 'p2', 'p3']);
  assert.deepEqual(sideFull.outcomes(bone, { omen: right }).possibleLossIds, []);
});

test('ring weights match the reviewed base pool and tiered currency uses its minimum modifier level', () => {
  const p = start({ ...rare, affixes: [] });
  const query = { family: 'IncreasedLife', availableOnly: true };
  const bundles = [
    [{}, 203, 0, 156605],
    [{ omen: 'Omen_of_Sinistral_Exaltation' }, 100, 0, 69500],
  ];
  for (const [selection, count, pendingCount, totalWeight] of bundles) {
    const outcome = p.outcomes('Exalted_Orb', selection, query).options.find(row => row.ranges[0][0] === 80);
    const [branch] = outcome.chance.branches;
    assert.equal(branch.candidateCount, count);
    assert.equal(branch.pendingCount, pendingCount);
    assert.equal(branch.totalWeight, totalWeight);
    assert.equal(branch.hitWeight, 1000);
    assert.equal(outcome.chance.status, 'pending');
    assert.ok(outcome.chance.weightShare > 0);
    assert.equal(outcome.chance.probability, null);
  }
  const double = 'Omen_of_Greater_Exaltation';
  const ordinary = p.outcomes('Exalted_Orb', {}, { availableOnly: true, limit: 200 }).options;
  for (const [id, floor] of [['Exalted_Orb', 1], ['Greater_Exalted_Orb', 35], ['Perfect_Exalted_Orb', 50]]) {
    const outcome = p.outcomes(id, {}, { availableOnly: true });
    assert.ok(outcome.total > 0 && outcome.options.every(row => row.level >= floor));
    assert.ok(p.call('auxiliaries', { actionId: id, availableOnly: true }).auxiliaries.some(o => o.id === double));
    const pool = p.outcomes(id, { omen: double }, { availableOnly: true, limit: 200 });
    assert.equal(pool.requiredAdds, 2);
    const a = pool.options.find(row => row.affixType === 'prefix');
    const b = pool.options.find(row => row.affixType === 'suffix' && row.pobGroup !== a.pobGroup);
    const selection = { omen: double, adds: [a, b].map(row => pick(row, row.ranges.map(([min]) => min))) };
    const preview = p.preview(id, selection);
    assert.equal(preview.complete, true);
    assert.deepEqual(preview.next.step.materials.map(m => m.id), [id, double]);
    if (floor > 1) {
      const low = ordinary.find(row => row.affixType === 'suffix' && row.level < floor && row.pobGroup !== a.pobGroup);
      const invalid = p.preview(id, { ...selection, adds: [selection.adds[0], pick(low, low.ranges.map(([min]) => min))] });
      assert.equal(invalid.complete, false);
      assert.match(invalid.reason, /不属于.*动作、物等或位置/);
    }
  }
});

test('validation supplies only the chosen effect and execution rejects a changed result', () => {
  const input = { ...rare, affixes: [life, mod('locked', 'suffix', 'Strength', { fractured: true }), fire] };
  const catalog = craftCatalog(ctx, input);
  const item = normalizeCraftItem(input, catalog);
  const [chaos, exalt] = ['Chaos_Orb', 'Perfect_Exalted_Orb'].map(id => craftActions(catalog).find(a => a.id === id));
  const omen = 'Omen_of_Dextral_Erasure';
  const parent = 'layering-test';
  const draft = evaluateCraft(item, catalog, chaos, { omen });
  const row = draft.options.find(row => row.status === 'available' && row.affixType === 'suffix'
    && row.ranges.some(([lo, hi]) => lo !== hi));
  const values = row.ranges.map(([lo]) => lo);
  const selection = { omen, removeId: 'fire', adds: [pick(row, values)] };
  const validation = { options: [], warnings: [] };
  const error = validateCraft(item, catalog, chaos, selection, parent, validation, [], true);
  assert.equal(error, null);
  assert.equal(validation.after, undefined);
  assert.deepEqual(validation.effect.removeIds, ['fire']);
  const { after } = executeCraft(item, catalog, chaos, parent, validation.effect);
  assert.deepEqual(after.affixes.slice(0, -1), item.affixes.slice(0, -1));
  assert.deepEqual(after.affixes.at(-1).values, values);
  const response = evaluateCraft(item, catalog, chaos, selection, parent);
  assert.deepEqual(response.after, after);
  assert.equal('effect' in response, false);
  assert.equal(evaluateCraft(item, catalog, chaos, selection, parent, false).after, undefined);
  const verify = next => verifyCraftResult(item, next, catalog, chaos, parent, validation.effect);
  for (const corrupt of [
    next => { next.affixes[0] = structuredClone(item.affixes[2]); },
    next => { next.affixes.at(-1).values[0] = row.ranges[0][1] + 1; },
    next => { next.affixes.at(-1).tier = 'unexpected'; },
    next => { next.affixes.at(-1).affixType = 'prefix'; },
  ]) {
    const next = structuredClone(after);
    corrupt(next);
    assert.equal(verify(next).code, 'invalid_craft_result');
  }

  const low = catalog.normal.find(row => row.level < exalt.minLevel && row.affixType === 'suffix'
    && !checkAdd(item, row, catalog));
  const lowValues = low.ranges.map(([lo]) => lo);
  const lowEffect = { kind: 'affixes', additions: [pick(low, lowValues)], removeIds: [] };
  const lowResult = { ...item, affixes: [...item.affixes, plannedAffix(low, lowValues, exalt, parent, 0)] };
  assert.equal(verifyCraftResult(item, lowResult, catalog, exalt, parent, lowEffect).code, 'invalid_craft_result');
  assert.equal(executeCraft(item, catalog, exalt, parent, lowEffect).failure.code, 'invalid_craft_result');
});

test('crafted fracture, four eligible instances, corruption and destruction', () => {
  const p = start(rare);
  const breach = 'Essence_of_the_Breach';
  const row = p.outcomes(breach).options[0];
  const affix = p.commit(breach, { removeId: 'life', adds: [pick(row)] }).item.affixes.at(-1);
  assert.ok(affix.fractured && affix.crafted);
  assert.equal(p.state.item.quality, null);
  assert.equal(p.outcomes(breach).status, 'blocked');
  assert.equal(p.outcomes('Orb_of_Annulment', { removeId: affix.instanceId }).status, 'blocked');
  const q = start({ ...rare, affixes: [...rare.affixes, mod('a', 'prefix', 'Mana'), mod('b', 'suffix', 'Strength'),
    mod('c', 'suffix', 'Dexterity', { desecrated: true })] });
  const open = q.outcomes('Fracturing_Orb');
  assert.equal(open.probability.status, 'incomplete');
  assert.deepEqual(open.targetProbabilities.map(outcome => outcome.probability), [0.25, 0.25, 0.25, 0.25]);
  const selected = q.preview('Fracturing_Orb', { targetId: 'life' });
  assert.equal(selected.probability.status, 'known');
  assert.equal(selected.probability.probability, 0.25);
  assert.equal(q.preview('Fracturing_Orb', { targetId: 'c' }).status, 'blocked');
  assert.ok(q.commit('Fracturing_Orb', { targetId: 'life' }).item.affixes[1].fractured);
  assert.equal(q.outcomes('Fracturing_Orb').status, 'blocked');
  assert.ok(q.commit('Vaal_Orb', { branch: 'unchanged' }).item.corrupted);
  assert.equal(q.outcomes('Exalted_Orb').status, 'blocked');
  assert.ok(q.commit('Architects_Orb', { branch: 'destroyed' }).item.destroyed);
  assert.ok(q.call('actions').actions.every(a => a.status === 'blocked'));
});

test('ordinary pool paging and alchemy sequentially recheck every chosen family on normal and magic items', () => {
  const actionId = 'Orb_of_Alchemy';
  for (const item of [{ ...ring, rarity: 'normal' }, { ...ring, affixes: [fire] }]) {
    const p = start(item);
    const first = p.outcomes(actionId, {}, { limit: 20 });
    assert.ok(first.total > 20);
    assert.notEqual(p.outcomes(actionId, {}, { limit: 20, offset: 20 }).options[0].id, first.options[0].id);
    const adds = [];
    for (let i = 0; i < 4; i++) {
      const row = p.outcomes(actionId, { adds }, { availableOnly: true }).options[0];
      adds.push(pick(row, row.ranges.map(([lo]) => lo)));
      if (i < 3) assert.equal(p.preview(actionId, { adds }).complete, false);
    }
    assert.equal(p.preview(actionId, { adds: Array(4).fill(adds[0]) }).status, 'blocked');
    const after = p.commit(actionId, { adds }).item;
    assert.equal(after.affixes.length, 4);
    assert.equal(after.rarity, 'rare');
    assert.ok(!after.affixes.some(m => m.instanceId === 'fire'));
  }
});

test('composite modifiers roll as one instance and cannot be partially removed or rerolled', () => {
  const p = start({ ...rare, affixes: [] });
  const exalt = 'Exalted_Orb';
  const row = p.outcomes(exalt, {}, { statCategory: 'added_damage' }).options.find(r => r.ranges.length === 2 && r.ranges[0][0] < r.ranges[0][1]);
  const values = row.ranges.map(([lo]) => lo);
  assert.equal(p.preview(exalt, { adds: [pick(row, [values[0]])] }).status, 'blocked');
  const m = p.commit(exalt, { adds: [pick(row, values)] }).item.affixes[0];
  const rolls = { [m.instanceId]: row.ranges.map(([, hi]) => hi) };
  assert.deepEqual(p.commit('Divine_Orb', { rolls }).item.affixes[0].values, rolls[m.instanceId]);
  assert.equal(p.commit('Orb_of_Annulment', { removeId: m.instanceId }).item.affixes.length, 0);
});

test('PoB flags, socket state and rune identities survive enrichment and the canonical snapshot', () => {
  const item = { ...rare, id: 1, rarity: 'RARE', raw: 'Rarity: RARE\nExample\nIron Ring\nItem Level: 82\nSockets: 2\nRune: Perfect Iron Rune\nRune: None\nImplicits: 0\n{fractured}{crafted}+20% to Maximum Quality\n+94 to maximum Life\n+34% to Fire Resistance' };
  delete item.affixes;
  const enriched = { ...item, ...enrichItemAffixes(ctx, item) };
  const snapshot = normalizeBuildSnapshot({ summary: { build: {} }, equipment: { items: [enriched] } });
  const snapshotItem = snapshot.equipment.items[0];
  assert.equal(snapshotItem.sockets, 'Sockets: 2');
  assert.deepEqual(snapshotItem.runes, ['Perfect Iron Rune', 'None']);
  const p = start(snapshotItem);
  assert.equal(p.state.item.sockets, 'Sockets: 2');
  assert.deepEqual(p.state.item.runes, ['Perfect Iron Rune', 'None']);
  const fixed = p.state.item.affixes.find(m => m.fractured);
  assert.ok(fixed.crafted);
  assert.ok(!p.state.item.affixes.find(m => m.values[0] === 94).origin?.slug);
  assert.equal(start({ ...rare, fractured: true }).outcomes(mind).status, 'pending');
  assert.equal(start({ ...rare, affixes: [{ affixType: 'other' }] }).outcomes(mind).status, 'pending');
});

test('incomplete or invalid imports cannot silently start a clean crafting path', () => {
  assert.equal(start({ ...ring, raw: 'Item Level: 82' }).outcomes(body).status, 'pending');
  assert.equal(start({ ...ring, affixData: { patch: '0.5' } }).outcomes(body).status, 'pending');
  assert.throws(() => start({ ...rare, affixes: [life, life] }), expectStatus(400));
  assert.throws(() => start({ ...rare, affixes: [{ ...life, ranges: [[2, 1]] }] }), expectStatus(400));
  const p = start(rare);
  assert.throws(() => p.outcomes(mind, { adds: false }), expectStatus(400));
  assert.equal(p.outcomes(mind, { omen: 'Unknown_Omen' }).status, 'pending');
  assert.equal(p.state.stepCount, 0);
});

test('decimal goal boundaries snap only floating point noise, never a true gap between steps', () => {
  const row = { status: 'available', ranges: [[1.05, 1.35]] };
  const check = (min, max) => goalMatches([row], { min, max })[0];
  for (const v of [1.13, 1.14, 1.15]) assert.deepEqual(check(v, v).targetRange, [v, v]);
  assert.deepEqual(check(1.13, 1.14).targetRange, [1.13, 1.14]);
  assert.equal(check(1.130001, 1.139999).status, 'blocked');
  assert.deepEqual(check(1.1301, 1.1401).targetRange, [1.14, 1.14]);
});

function imported(baseName, lines, implicit = []) {
  const item = { baseName, rarity: 'RARE', raw: ['Rarity: RARE', 'Example', baseName, 'Item Level: 82',
    'Implicits: ' + implicit.length, ...implicit, ...lines].join('\n') };
  return { ...item, ...enrichItemAffixes(ctx, item) };
}

test('PoB import preserves actual source domains, visible unknowns and non-affix metadata', () => {
  for (const raw of ['25% increased Spell Damage', '+25% increased Spell Damage', '{essence}25% increased Spell Damage']) {
    const item = imported('Twig Focus', [raw]);
    assert.equal(item.affixData.groups.others[0].pool, null);
    assert.equal(start(item).outcomes('Exalted_Orb').status, 'pending');
  }
  const valid = imported('Twig Focus', ['{essence}16% more Spell Damage', '--------', 'Quality: +10%']);
  const p = start(valid);
  assert.equal(p.state.item.affixes.length, 1);
  assert.equal(p.state.item.affixes[0].origin.slug, 'Essence_of_Sorcery');
  assert.equal(p.state.item.affixes[0].pobGroup, 'FocusMoreSpellDamage');
  assert.equal(p.outcomes('Exalted_Orb').status, 'available');
  const corrupt = imported('Twig Focus', ['Corrupted'], ['{corrupted}25% increased Spell Damage']);
  assert.equal(corrupt.affixData.groups.implicits[0].pool, 'corrupted');
  assert.equal(start(corrupt).outcomes('Exalted_Orb').status, 'blocked');
  const tagged = imported('Iron Ring', ['{essence}+19 to Dexterity']);
  assert.equal(tagged.affixData.groups.suffixes[0].origin.slug, 'Essence_of_the_Infinite');
  assert.equal(start(tagged).state.item.affixes[0].pobGroup, 'Dexterity');
  const perfect = start(imported('Iron Ring', ['{essence}6% increased maximum Mana'])).state.item.affixes[0];
  assert.equal(perfect.origin.slug, mind);
  assert.equal(perfect.pobGroup, 'MaximumManaIncreasePercent');
  const alloy = imported('Iron Ring', ['{essence}8% increased Attack Speed']);
  assert.equal(alloy.affixData.groups.others[0].pool, null);
});

test('defence essence resolves the actual base and complete PoB groups block cross-family duplicates', () => {
  const act = 'Essence_of_Enhancement';
  const p = start(shoes);
  const row = p.outcomes(act).options[0];
  assert.equal(row.evidence, 'resolved_defences');
  assert.equal(row.templates.en, '(56-67)% increased Armour');
  assert.equal(row.pobGroup, 'LocalPhysicalDamageReductionRatingPercent');
  assert.deepEqual(p.commit(act, { adds: [pick(row, [58])] }).item.affixes[0].linesByLang.cn, ['护甲提高 58%']);
  const fromPoB = imported('Vaal Greaves', ['{essence}58% increased Armour']);
  assert.equal(fromPoB.affixData.groups.prefixes[0].origin.slug, act);
  const hybrid = craftCatalog(ctx, { slug: 'Boots_dex_int' }).directed.get(act).results[0];
  assert.equal(hybrid.templates.en, '(56-67)% increased Evasion and Energy Shield');
  const rendered = renderValues({ templates: { en: '+(1-2) to Strength', tw: null } }, [1]);
  assert.deepEqual(rendered.linesByLang.cn, ['+1 to Strength']);
  assert.deepEqual(rendered.linesByLang.tw, rendered.lines);
  const cat = craftCatalog(ctx, { slug: 'Body_Armours_str' });
  const thorns = cat.normal.find(r => r.families.includes('Thorns'));
  assert.equal(thorns.pobGroup, 'ThornsPhysicalDamage');
  const existing = start(imported('Warlord Cuirass', ['1 to 3 Physical Thorns damage'])).state.item;
  assert.equal(existing.affixes[0].pobGroup, thorns.pobGroup);
  assert.equal(checkAdd(existing, { ...thorns, families: ['Different'], groupReview: true }, cat).status, 'blocked');
});

test('Abyss cannot create a dead-end mark over a revealed or unrevealed desecrated modifier', () => {
  const actionId = 'Essence_of_the_Abyss';
  const ambiguous = start(imported('Iron Ring', ['{essence}Mark of the Abyssal Lord']));
  assert.equal(ambiguous.outcomes('Preserved_Collarbone').status, 'pending');
  assert.equal(ambiguous.state.item.affixes[0].contributes, false);
  for (const unrevealed of [false, true]) {
    const p = start({ ...rare, affixes: [{ ...fire, desecrated: true, unrevealed }, life] });
    assert.equal(p.outcomes(actionId).status, 'blocked');
    for (const removeId of ['life', 'fire']) assert.match(p.preview(actionId, { removeId }).reason, /互斥/);
  }
});

test('capacity follows target rarity, legal rows are first, category facets precede paging and category selection', () => {
  const penumbra = start({ ...ring, baseName: 'Penumbra Ring', rarity: 'normal' });
  const transmute = 'Orb_of_Transmutation';
  const first = penumbra.outcomes(transmute);
  assert.equal(first.options.length, 40);
  assert.ok(first.options.every(o => o.status === 'available' && o.affixType === 'prefix'));
  assert.ok(first.counts.available > 40 && first.counts.blocked > 0);
  const category = first.categories.find(c => c.id === 'resources');
  assert.ok(category.labels.en && category.labels.tw && category.labels.cn);
  const filtered = penumbra.outcomes(transmute, {}, { statCategory: 'resources', availableOnly: true, limit: 1 });
  assert.equal(filtered.total, category.availableCount);
  assert.deepEqual(first.categories, filtered.categories);
  const absent = start({ ...ring, slug: 'Amulets', baseName: 'Absent Amulet', rarity: 'normal' });
  assert.equal(absent.outcomes(transmute).status, 'blocked');
  const alchemy = 'Orb_of_Alchemy';
  assert.deepEqual(absent.outcomes(alchemy).capacityAfter, { prefix: 2, suffix: 2 });
  assert.deepEqual(penumbra.outcomes(alchemy).capacityAfter, { prefix: 5, suffix: 1 });
  for (const p of [absent, penumbra]) {
    const adds = [];
    assert.equal(p.outcomes(alchemy).requiredAdds, 4);
    for (let i = 0; i < 4; i++) {
      const row = p.outcomes(alchemy, { adds }).options[0];
      adds.push(pick(row, row.ranges.map(([lo]) => lo)));
    }
    assert.equal(p.commit(alchemy, { adds }).item.affixes.length, 4);
  }
});

test('Divine Orb rerolls true base implicits and explicit modifiers together, preserving fractures and enchantments', () => {
  const divine = 'Divine_Orb';
  const original = imported('Ruby Ring', ['+94 to maximum Life', '{fractured}+34% to Fire Resistance'],
    ['+25% to Fire Resistance', '{enchant}10% increased Movement Speed']);
  const snap = normalizeBuildSnapshot({ equipment: { items: [original] } }).equipment.items[0];
  const p = start(snap);
  assert.deepEqual(p.outcomes(divine).targetIds, ['implicit-0', 'original-0']);
  assert.deepEqual(p.outcomes(divine, { omen: 'Omen_of_the_Blessed' }).targetIds, ['implicit-0']);
  assert.equal(p.preview(divine, { rolls: { 'implicit-0': [31], 'original-0': [99] } }).status, 'blocked');
  const now = p.commit(divine, { rolls: { 'implicit-0': [28], 'original-0': [99] } });
  assert.equal(now.step.pathChance.status, 'pending');
  assert.equal(now.step.pathChance.probability, null);
  assert.equal(now.step.changed.length, 2);
  assert.deepEqual(now.item.implicits[0].values, [28]);
  assert.equal(now.item.implicits[0].rollPct, 80);
  assert.deepEqual(now.item.implicits[0].templates?.en, '+(20-30)% to Fire Resistance');
  assert.match(now.item.implicits[0].templates?.tw || '', /\(20-30\)%.*火焰抗性/);
  assert.match(now.item.implicits[0].templates?.cn || '', /火焰抗性.*\(20-30\)%/);
  assert.deepEqual(now.item.implicits[0].linesByLang?.tw, ['+28%火焰抗性']);
  assert.deepEqual(now.item.implicits[0].linesByLang?.cn, ['火焰抗性 +28%']);
  assert.deepEqual(now.item.affixes[0].values, [99]);
  assert.deepEqual(now.item.affixes[1].values, [34]);
  assert.deepEqual(now.item.implicits[1].values, [10]);
  assert.deepEqual(p.move('undo').item.implicits[0].values, [25]);
  const q = start({ ...rare, affixes: [life, mod('u', 'suffix', 'Unverified', { values: [9] })] });
  assert.deepEqual(q.outcomes(divine).unresolvedIds, ['u']);
  assert.equal(q.commit(divine, { rolls: { life: [95] } }).item.affixes[1].contributes, false);
});

test('goals expose prerequisite rarities without matching entire random pools by currency name', () => {
  const p = start({ ...ring, rarity: 'normal' });
  const matches = p.call('goal', { goal: { family: 'IncreasedLife', min: 90 } });
  const locked = matches.actions.find(a => a.id === body);
  assert.deepEqual(locked.requiredRarity, ['magic']);
  assert.equal(locked.status, 'blocked');
  assert.equal(locked.options[0].status, 'blocked');
  assert.equal(p.call('goal', { goal: { query: '蜕变石' } }).counts.total, 0);
  assert.equal(p.call('actions', { materialQuery: '蜕变石' }).actions[0].id, 'Orb_of_Transmutation');
  const q = start(rare);
  const { omens, actions } = q.call('actions');
  const right = 'Omen_of_Dextral_Crystallisation';
  assert.deepEqual(omens, q.state.omens);
  assert.ok(omens.every(o => o.names.cn && o.names.tw && o.names.en && o.actionIds.length));
  assert.ok(omens.find(o => o.id === right).exclusiveWith.includes('Omen_of_Sinistral_Crystallisation'));
  assert.ok(actions.find(a => a.id === mind).omenIds.includes(right));
  const incomplete = q.preview(mind, { adds: [pick(q.outcomes(mind).options[0], [6])] });
  assert.equal(incomplete.requiredSelection, 'removeId');
  assert.deepEqual(incomplete.removeIds, ['fire', 'life']);
  const magic = start({ ...ring, affixes: [fire, mod('mana', 'prefix', 'IncreasedMana')] });
  assert.equal(magic.commit(body, { adds: [pick(magic.outcomes(body).options[0], [94])] }).item.affixes.length, 3);
});

test('disk journals recover after eviction and restart, reject stale proposals and replay mismatches', t => {
  const storageDir = mkdtempSync(join(tmpdir(), 'poe2-craft-'));
  t.after(() => rmSync(storageDir, { recursive: true, force: true }));
  const api = createCraftWorkspace({ storageDir, maxPlans: 1 });
  const first = api('start', { item: { ...ring, affixes: [fire] } }, ctx);
  const actionId = body;
  const row = api('outcomes', { ...first, actionId }, ctx).options[0];
  const choice = { ...first, actionId, selection: { adds: [pick(row, [94])] } };
  const { previewId } = api('preview', choice, ctx);
  const applied = api('apply', { ...choice, previewId }, ctx);
  api('start', { item: shoes }, ctx);
  const { planId } = first;
  assert.equal(api('resume', { planId }, ctx).snapshotId, applied.snapshotId);
  const before = api('undo', applied, ctx);
  const stale = api('preview', { ...choice, ...before }, ctx);
  const restart = createCraftWorkspace({ storageDir });
  const recovered = restart('resume', { planId }, ctx);
  assert.equal(recovered.canRedo, true);
  assert.throws(() => restart('apply', { ...choice, ...recovered, previewId: stale.previewId }, ctx), expectStatus(409));
  assert.equal(restart('redo', recovered, ctx).snapshotId, applied.snapshotId);
  const file = join(storageDir, planId + '.json');
  const journal = JSON.parse(readFileSync(file));
  journal.steps[0].selection.adds[0].values[0] = 93;
  writeFileSync(file, JSON.stringify(journal));
  assert.throws(() => createCraftWorkspace({ storageDir })('resume', { planId }, ctx), expectStatus(409));
});

test('impact, multiselect and fracture probabilities refer to actual instance IDs', () => {
  const item = { ...rare, affixes: [fire, life, mod('cold', 'suffix', 'ColdResistance'),
    mod('skill', 'suffix', 'SkillLevel', { fractured: true }), mod('mana','prefix','Mana')] };
  const p = start(item);
  const action = 'Orb_of_Annulment';
  const omen = 'Omen_of_Dextral_Annulment';
  const open = p.outcomes(action, { omen, keepIds: ['fire'] });
  assert.deepEqual(open.removeIds, ['cold']);
  assert.deepEqual(open.impact.removal.candidateIds, ['fire','cold']);
  assert.equal(open.impact.removal.excluded.find(x => x.instanceId === 'skill').reason, 'fractured');
  assert.equal(p.preview(action, { omen, removeId: 'skill' }).complete, false);
  assert.equal(p.preview(action, { omen, removeId: 'cold', keepIds: ['fire'] }).probability.probability, 1/2);
  const two = { omen: 'Omen_of_Greater_Annulment' };
  assert.equal(p.outcomes(action, two).requiredSelection, 'removeIds');
  for (const removeIds of [['fire'], ['life','life'], ['skill','cold'], ['fire','life','mana']]) {
    assert.equal(p.preview(action, { ...two, removeIds }).complete, false);
  }
  const after = p.commit(action, { ...two, removeIds: ['mana','fire'] });
  assert.equal(after.step.probability.probability, 1/6);
  assert.equal(after.step.pathChance.probability, 1/6);
  assert.equal(after.step.pathChance.factors[0].model, 'uniform_subset_without_replacement');
  assert.equal(after.step.pathChance.factors[0].combinationCount, 6);
  assert.deepEqual(after.step.pathChance.factors[0].selectedIds, ['mana','fire']);
  assert.equal(after.step.probability.events[0].outcomes[0].probability, 1/2);
  assert.deepEqual(after.step.removed.map(x => x.instanceId), ['fire','mana']);
  assert.ok(after.item.affixes.some(x => x.instanceId === 'skill'));
  const fracture = start({ ...rare, affixes: item.affixes.filter(m => !m.fractured) }).outcomes('Fracturing_Orb');
  assert.deepEqual(fracture.targetProbabilities.map(x => x.id), fracture.targetIds);
  assert.equal(start(rare).outcomes('Fracturing_Orb').targetProbabilities, undefined);
});

test('chaos uses all post-removal pools and restricts whittling to eligible modifiers on the selected side', () => {
  const p = start({ ...rare, affixes: [life, mod('low','suffix','A',{ ilvlReq: 15 }),
    mod('high','suffix','B',{ ilvlReq: 35 }), mod('locked','suffix','C',{ fractured: true, ilvlReq: 1 })] });
  const omens = ['Omen_of_Whittling','Omen_of_Dextral_Erasure'];
  const id = 'Chaos_Orb';
  assert.deepEqual(p.outcomes(id, { omens }).possibleLossIds, ['low']);
  assert.equal(p.outcomes(id, { omens: ['Omen_of_Dextral_Erasure','Omen_of_Sinistral_Erasure'] }).status, 'blocked');
  assert.equal(p.outcomes(id, { omen:'Omen_of_Dextral_Crystallisation' }).status, 'blocked');
  const opts = p.outcomes(id, {}, { family: 'IncreasedLife', availableOnly: true });
  const row = opts.options[0];
  assert.deepEqual(row.removeIds, ['life']);
  assert.equal(row.chance.branches.length, 3);
  assert.equal(row.chance.branches.filter(b => b.matchedCount).length, 1);
  assert.equal(p.outcomes(id, { keepIds:['life'] }, { family:'IncreasedLife', availableOnly:true }).total, 0);
  assert.ok(p.outcomes('Perfect_Chaos_Orb').options.every(r => r.level >= 50));
  const target = p.outcomes(id, { omens }, { availableOnly: true }).options[0];
  const a = p.commit(id, { omens, removeId:'low', adds:[pick(target, target.ranges.map(r => r[0]))] });
  assert.equal(a.step.materials.length, 3);
  assert.equal(a.step.probability.events[0].probability, 1);
  assert.equal(a.step.probability.status,'pending');
  const missing = start({ ...rare, affixes: [mod('a','suffix','A'), mod('b','suffix','B')] });
  assert.equal(missing.outcomes(id, { omens }).status,'pending');
});

test('template is stateless, checks tiers, capacity, groups, fracture and rolls, and preserves base implicits', () => {
  const api = createCraftWorkspace();
  const item = { ...ring, baseName: 'Ruby Ring', rarity: 'rare', implicits: [{ values:[27] }] };
  const draft = (template, filter, overrides) => api('template', { item:{ ...item, ...overrides }, template, filter }, ctx);
  const opts = draft([], { family:'IncreasedLife', limit:1 });
  assert.equal(draft([], {}, { baseName:'Grand Visage', slug:'Helmets_str_dex_int' }).status, 'pending');
  assert.ok(!opts.planId && opts.total > 1 && opts.sideCounts.prefix === opts.total);
  const row = opts.options[0];
  const chosen = { ...pick(row, row.ranges.map(([lo]) => lo)), fractured:true };
  const state = draft([chosen]);
  assert.equal(state.item.implicits[0].lines[0], '+27% to Fire Resistance');
  assert.ok(state.item.fractured);
  assert.equal(draft([chosen], { family:'IncreasedLife' }).total, 0);
  assert.equal(draft([chosen], {}, { rarity:'magic' }).sideCounts.prefix, 0);
  const suffix = draft([chosen], { affixType:'suffix' }).options[0];
  const fromSource = draft([], { limit:200, family:'IncreasedLife' }).options.find(x => x.material === body);
  assert.ok(fromSource);
  const sourced = api('start', { item, template:[pick(fromSource, [94])] }, ctx);
  assert.equal(sourced.item.affixes[0].origin.slug, body);
  assert.deepEqual(sourced.materialTotals, []);
  for (const [entries, overrides] of [
    [[chosen, chosen]], [[chosen, { ...pick(suffix, suffix.ranges.map(([lo]) => lo)), fractured:true }]],
    [[chosen], { rarity:'normal' }], [[chosen], { itemLevel:row.level - 1 }],
    [[{ ...chosen, values:[999] }]], [[{ ...chosen, affixType:'suffix' }]],
    [[{ ...chosen, id:'made-up' }]], [[], { implicits:[{ values:[31] }] }],
  ]) {
    for (const op of ['template','start']) assert.throws(() => api(op, { item:{ ...item, ...overrides }, template:entries }, ctx),
      e => [400,422].includes(e.status));
  }
});

test('four existing mods cost zero, fracture and chaos store conditional path odds, replay recomputes legacy or edited evidence', () => {
  const storageDir = mkdtempSync(join(tmpdir(), 'craft-template-'));
  try {
    const api = createCraftWorkspace({ storageDir });
    const item = { slug:'Staves', baseName:'Paralysing Staff', rarity:'rare', itemLevel:82 };
    const template = [];
    for (const family of ['IncreaseSocketedGemLevel','IncreasedMana','SpellCriticalStrikeChanceIncrease','IncreasedCastSpeed']) {
      const draft = api('template', { item, template, filter:{ family } }, ctx);
      assert.equal(draft.item.affixes.length, template.length);
      const row = draft.options[0];
      template.push(pick(row, row.ranges.map(([lo]) => lo)));
    }
    assert.deepEqual(readdirSync(storageDir), []);
    const initial = api('start', { item, template }, ctx);
    assert.equal(initial.stepCount, 0);
    assert.deepEqual(initial.materialTotals, []);
    assert.equal(initial.item.affixes.length, 4);
    assert.ok(initial.item.affixes.every(m => m.origin.evidence === 'template'));
    let state = initial;
    const commit = (actionId, selection) => {
      const args = { ...state, actionId, selection };
      const preview = api('preview', args, ctx);
      assert.equal(preview.complete, true, preview.reason);
      state = api('apply', { ...args, previewId:preview.previewId }, ctx);
      assert.deepEqual(state.step.pathChance, preview.pathChance);
      return preview.pathChance;
    };
    const [skill, mana, crit] = initial.item.affixes.map(m => m.instanceId);
    assert.equal(commit('Fracturing_Orb', { targetId:skill }).probability, 1/4);
    const options = (removeId, filter) => api('outcomes', { ...state, actionId:'Chaos_Orb', selection:{ removeId },
      filter:{ availableOnly:true, limit:200, ...filter } }, ctx);
    const pool = options(crit);
    const row = pool.options.find(o => o.pobModId === 'Intelligence8');
    const total = pool.options.reduce((sum, r) => sum + r.weight, 0);
    assert.equal(pool.total, pool.options.length);
    assert.equal(row.chance.conditionalOnRemoval, crit);
    assert.equal(options(crit, { family:row.families[0], limit:1 }).options[0].chance.branches[0].totalWeight, total);
    assert.notEqual(options(mana).options[0].chance.branches[0].totalWeight, total);
    const path = commit('Chaos_Orb', { removeId:crit, adds:[pick(row, [32])] });
    assert.equal(path.status, 'estimated');
    assert.equal(path.probability, 1/3 * (row.weight / total));
    assert.ok(path.excludesValues);
    assert.equal(state.step.probability.status, 'pending');
    assert.deepEqual(path.factors[0].candidateIds, initial.item.affixes.slice(1).map(m => m.instanceId));
    assert.deepEqual(path.factors[1].removeIds, [crit]);
    assert.equal(path.factors[1].candidateCount, pool.total);
    assert.equal(path.factors[1].hitWeight, row.weight);
    const file = join(storageDir, state.planId + '.json');
    const saved = JSON.parse(readFileSync(file));
    assert.deepEqual(saved.steps[1].pathChance, path);
    delete saved.steps[0].pathChance;
    saved.steps[1].pathChance.probability = 1;
    writeFileSync(file, JSON.stringify(saved));
    const replay = createCraftWorkspace({ storageDir });
    const restored = replay('resume', { planId:state.planId }, ctx);
    assert.deepEqual(restored.step.pathChance, path);
    assert.equal(replay('history', restored, ctx).frames[1].step.pathChance.probability, 1/4);
    const back = replay('undo', replay('undo', restored, ctx), ctx);
    assert.deepEqual(back.materialTotals, []);
    assert.equal(back.snapshotId, initial.snapshotId);
    assert.equal(replay('redo', back, ctx).step.pathChance.probability, 1/4);
  } finally { rmSync(storageDir, { recursive:true, force:true }); }
});

test('drop weight shares survive UI filtering, multi-add checks conflicts, and goal constraints are validated on submit', () => {
  const p = start({ ...rare, baseName: 'Runic Fork', slug: 'Wands', affixes: [] });
  const id = 'Exalted_Orb';
  const raw = p.outcomes(id, {}, { limit: 1 }).options[0];
  const filtered = p.outcomes(id, {}, { family: raw.families[0], affixType: raw.affixType }).options.find(r => r.id === raw.id);
  assert.deepEqual(raw.chance, filtered.chance);
  assert.equal(raw.chance.status, 'pending');
  assert.equal(raw.chance.weightShare, raw.weight / raw.chance.branches[0].totalWeight);
  const reverse = p.call('goal', { goal: { family: raw.families[0] } }).actions.find(a => a.id === id);
  assert.equal(reverse.chance.branches[0].hitWeight, reverse.options.filter(o => o.status === 'available').reduce((s,o) => s + o.weight, 0));
  const omen = 'Omen_of_Greater_Exaltation';
  const add = pick(raw, raw.ranges.map(r=>r[0]));
  assert.equal(p.preview(id, { omen, adds: [add] }).complete, false);
  assert.equal(p.preview(id, { omen, adds: [add,add] }).status, 'blocked');
  const second = p.outcomes(id, { omen, adds:[add] }, { availableOnly:true }).options[0];
  assert.equal(p.commit(id, { omen, adds: [add, pick(second, second.ranges.map(r=>r[0]))] }).step.added.length, 2);
  assert.equal(p.state.step.pathChance.ordered, true);
  assert.equal(p.state.step.pathChance.probability, raw.chance.weightShare * second.chance.weightShare);
  assert.deepEqual(p.state.step.pathChance.factors.map(f => f.index), [0, 1]);
  assert.equal(p.state.step.probability.status, 'pending');
  const directional = start({ ...rare, affixes: [fire, mod('cold', 'suffix', 'ColdResistance')] });
  const directedOmen = 'Omen_of_Dextral_Exaltation';
  const directedOptions = directional.outcomes(id, { omen: directedOmen }, { availableOnly: true });
  assert.equal(directedOptions.requiredAdds, 1);
  const directedRow = directedOptions.options[0];
  assert.equal(directional.commit(id, { omen: directedOmen,
    adds: [pick(directedRow, directedRow.ranges.map(([lo]) => lo))] }).step.added.length, 1);
  const q = start(ring);
  const choice = q.outcomes(body).options[0];
  const bad = { adds: [{ id: choice.id, values: [89], goal: { component:0, min:90 } }] };
  assert.equal(q.preview(body, bad).status, 'blocked');
  assert.throws(() => q.call('apply', { actionId:body, selection:bad }), expectStatus(422));
  const uiGoal = { adds: [{ id: choice.id, values: [94], goal: { component: 0, targetRange: [90, 99] } }] };
  assert.equal(q.preview(body, uiGoal).complete, true);
  const invalidUiGoal = { adds: [{ id: choice.id, values: [89], goal: { component: 0, targetRange: [90, 99] } }] };
  assert.equal(q.preview(body, invalidUiGoal).status, 'blocked');
  for (const goal of [{ targetRange: [99, 90] }, { targetRange: [90, 99], min: 80 },
    { component: -1, min: 90 }, { targetRange: ['90', 99] }]) {
    assert.throws(() => q.preview(body, { adds: [{ ...pick(choice, [94]), goal }] }), expectStatus(400));
  }
  assert.equal(q.state.stepCount, 0);
});

test('an extra exalted modifier requires a free slot and respects the final remaining side', () => {
  const p = start({ ...rare, affixes: [fire, life, mod('cold', 'suffix', 'ColdResistance'),
    mod('attr', 'suffix', 'Strength'), mod('mana', 'prefix', 'Mana')] });
  const id = 'Exalted_Orb';
  const omen = 'Omen_of_Greater_Exaltation';
  assert.equal(p.outcomes(id, { omen: 'Omen_of_Dextral_Exaltation' }).status, 'blocked');
  const open = p.outcomes(id, { omen }, { availableOnly: true });
  assert.equal(open.requiredAdds, 1);
  assert.ok(open.options.length > 0 && open.options.every(o => o.affixType === 'prefix'));
  const add = pick(open.options[0], open.options[0].ranges.map(([lo]) => lo));
  assert.equal(p.preview(id, { omen, adds: [add, add] }).status, 'blocked');
  assert.equal(p.commit(id, { omen, adds: [add] }).item.affixes.length, 6);
  assert.equal(p.outcomes(id, { omen }).status, 'blocked');
});

test('timeline restores across restart, compares arbitrary snapshots and counts only the active path', t => {
  const storageDir = mkdtempSync(join(tmpdir(), 'craft-timeline-'));
  t.after(() => rmSync(storageDir, { recursive:true, force:true }));
  let api = createCraftWorkspace({ storageDir });
  const a = api('start', { item: { ...ring, affixes:[fire] } },ctx);
  const opt = api('outcomes', { ...a, actionId:body },ctx).options[0];
  const apply = (state,actionId,selection) => {
    const req = { ...state,actionId,selection };
    const { previewId } = api('preview',req,ctx);
    return api('apply',{...req,previewId},ctx);
  };
  const b = apply(a,body,{ adds:[pick(opt,[94])] });
  const c = apply(b,'Orb_of_Annulment',{ removeId:'fire', omen:'Omen_of_Dextral_Annulment' });
  assert.equal(c.materialTotals.length,3);
  api = createCraftWorkspace({ storageDir });
  const history = api('history', { ...c, offset:1, limit:1 },ctx);
  assert.equal(history.total,3);
  assert.deepEqual(history.frames[0].step.probability,b.step.probability);
  const diff = api('compare',{ ...c, fromSnapshotId:a.snapshotId, toSnapshotId:c.snapshotId },ctx);
  assert.deepEqual(diff.changes.states, [{ field:'rarity', before:'magic', after:'rare' }]);
  assert.equal(diff.changes.removed[0].instanceId, 'fire');
  assert.deepEqual(diff.changes.added[0].values,[94]);
  assert.equal(diff.steps.length,2);
  const undone = api('undo',c,ctx);
  assert.equal(undone.materialTotals.length,1);
  assert.ok(api('history',undone,ctx).frames[2].isRedo);
  const changed = apply(undone,'Vaal_Orb',{ branch:'unchanged' });
  assert.equal(changed.materialTotals.length,2);
  assert.throws(() => api('compare',{...changed,fromSnapshotId:c.snapshotId,toSnapshotId:changed.snapshotId},ctx),expectStatus(404));
});

test('intent separates addition and removal from availability, including zero-affix Chaos', () => {
  const p = start({ ...rare, affixes: [] });
  const list = (operation, affixType, availableOnly = false) =>
    p.call('actions', { intent: { operation, affixType }, availableOnly }).actions;
  const prefix = list('add', 'prefix'), suffix = list('add', 'suffix'), remove = list('remove', 'suffix');
  assert.ok(prefix.some(a => a.id === mind) && !suffix.some(a => a.id === mind));
  assert.ok(remove.some(a => a.id === mind));
  assert.ok(!remove.some(a => a.id === 'Exalted_Orb'));
  assert.ok(!prefix.some(a => a.id === 'Orb_of_Annulment'));
  for (const rows of [prefix, suffix, remove]) {
    const chaos = rows.find(a => a.id === 'Chaos_Orb');
    assert.equal(chaos.actionStatus, 'blocked');
    assert.match(chaos.reason, /0 条/);
  }
  assert.ok(!list('add', 'suffix', true).some(a => a.id === 'Chaos_Orb'));
  assert.equal(list('remove', 'suffix', true).length, 0);
  assert.equal(p.preview('Chaos_Orb', {}).complete, false);
  const target = p.call('targets', { filter: { family:'IncreasedLife' } }).options[0];
  const unavailable = p.outcomes('Chaos_Orb', {}, { targetId:target.id });
  assert.ok(unavailable.total > 0 && unavailable.options.every(row =>
    row.status === 'blocked' && !row.chance && !row.removableSets.length));
  assert.equal(p.outcomes('Chaos_Orb', {}, { availableOnly:true }).total, 0);
  const named = p.call('goal', { goal:{ targetId:target.id } }).actions.find(a=>a.id==='Chaos_Orb');
  assert.equal(named.status, 'blocked');
  assert.equal(named.options[0].id,unavailable.options[0].id);
  const choice = named.options[0];
  assert.throws(()=>p.call('apply', { actionId:'Chaos_Orb', selection:{
    adds:[pick(choice,choice.ranges.map(([min])=>min))] } }),expectStatus(422));
  assert.equal(p.state.stepCount,0);
  assert.throws(() => p.call('actions', { intent: { operation: 'unknown' } }), expectStatus(400));
  assert.throws(() => p.call('targets', { operation: 'add', filter: { affixType:'both' } }), expectStatus(400));
});

test('target first: a staff spell level is one prefix, alternative sources share a target, replacements free groups', () => {
  const item = { baseName: 'Permafrost Staff', slug: 'Staves', rarity: 'rare', itemLevel: 82, affixes: [fire] };
  const p = start(item);
  const targets = p.call('targets', { operation:'add', filter: { query:'Level of all Spell Skills' } });
  const four = targets.options.find(t => t.templates.en === '+4 to Level of all Spell Skills');
  const three = targets.options.find(t => t.templates.en === '+3 to Level of all Spell Skills');
  assert.equal(four.affixType, 'prefix');
  const cat = craftCatalog(ctx,item);
  const normalOnly = listTargets('add', item, { ...cat, directed:new Map() }, { affixType:'prefix' });
  assert.equal(normalOnly.find(row => row.id === three.id).variants.length, 1);
  assert.equal(normalOnly.find(row => row.templates.en === '+3 to Level of all Spell Skills').id, three.id);
  assert.ok(three.variants.length > 1);
  assert.ok(three.variants.some(v => v.pool === 'normal') && three.variants.some(v => v.pool === 'perfect_essence'));
  const find = (target, id, selection) => p.call('actions', { intent:{ operation:'add',targetId:target.id },selection })
    .actions.find(a => a.id === id);
  const essence = 'Perfect_Essence_of_Sorcery';
  assert.equal(find(four, essence), undefined);
  assert.equal(find(three, essence).status, 'available');
  const exalt = 'Exalted_Orb';
  const row = p.outcomes(exalt, {}, { targetId: four.id }).options[0];
  assert.equal(row.id, find(four, exalt).targetIds[0]);
  const before = p.outcomes(exalt, {}, { family:four.families[0] }).options.find(o => o.id === row.id);
  assert.deepEqual(row.chance, before.chance);
  const added = p.commit(exalt, { adds:[pick(row,[4])] }).step.added[0];
  const after = find(four, exalt);
  assert.equal(after.actionStatus, 'available');
  assert.equal(after.status, 'blocked');
  assert.ok(after.conflicts.some(c => c.kind === 'family' && c.instanceIds.includes(added.instanceId)));
  assert.equal(p.preview(exalt, { adds: [pick(row,[4])] }).status, 'blocked');
  assert.deepEqual(find(three, essence).validSets, [[added.instanceId]]);
  assert.equal(find(three, essence, { removeId:'fire' }).status,'blocked');
  const goal = p.call('goal', { goal: { targetId: three.id } });
  assert.deepEqual(goal.actions.find(a=>a.id===essence).options[0].removeIds, [added.instanceId]);
  assert.equal(goal.actions.find(a=>a.id===exalt).status, 'blocked');
  assert.throws(() => find({id:'unknown'},exalt),expectStatus(400));
  assert.throws(() => p.call('actions',{intent:{operation:'add',affixType:'suffix',targetId:four.id}}),expectStatus(400));
  const amulet = start({ ...rare, baseName:'Scarlet Pendant',slug:'Amulets',affixes:[] });
  assert.equal(amulet.call('targets',{filter:{query:'Level of all Spell Skills'}}).options[0].affixType,'suffix');
});

test('full prefixes: deleting a suffix cannot free a prefix, and removing a prefix can allow a new one', () => {
  const p = start({ ...rare, affixes: [life, mod('x','prefix','X'),mod('y','prefix','Y'),fire,
    mod('locked','suffix','Z',{fractured:true})] });
  const actions = (intent, selection) => p.call('actions', { intent, selection }).actions;
  const add = {operation:'add',affixType:'prefix'};
  const right = {omen:'Omen_of_Dextral_Erasure'};
  const left = {omen:'Omen_of_Sinistral_Erasure'};
  const chaos = (intent,selection) => actions(intent,selection).find(a=>a.id==='Chaos_Orb');
  assert.equal(chaos(add,right).actionStatus,'available');
  assert.equal(chaos(add,right).status,'blocked');
  assert.equal(chaos(add,left).status,'available');
  assert.equal(chaos({operation:'remove',targetId:'fire'},right).status,'available');
  assert.equal(chaos({operation:'remove',targetId:'fire'},left).status,'blocked');
  assert.equal(chaos({operation:'remove',targetId:'locked'}).status,'blocked');
  assert.equal(chaos({operation:'remove',targetId:'locked'}).actionStatus,'available');
  const targets = p.call('targets',{operation:'remove',filter:{affixType:'suffix'}});
  assert.deepEqual(targets.options.map(m=>m.id), ['fire','locked']);
  const selected = actions({operation:'remove',targetId:'fire'}, {omen:'Omen_of_Greater_Annulment'})
    .find(a=>a.id==='Orb_of_Annulment');
  assert.equal(selected.validSets.length,3);
  assert.ok(selected.validSets.every(set=>set.includes('fire') && set.length===2 && !set.includes('locked')));
  assert.equal(p.state.stepCount,0);
});

test('overlapping groups are independent: two different suffixes fit, one hybrid conflicts with both', () => {
  const catalog = craftCatalog(ctx, ring);
  const hybrid = catalog.exclusive.find(r => r.families.includes('Strength') && r.families.includes('Intelligence'));
  assert.ok(hybrid);
  const strength = catalog.normal.find(r => r.families.includes('Strength'));
  const intelligence = catalog.normal.find(r => r.families.includes('Intelligence'));
  const a = {...strength,instanceId:'A'}, b = {...intelligence,instanceId:'B'};
  assert.equal(checkAdd({...rare,affixes:[a]},b,catalog),null);
  const error = checkAdd({...rare,affixes:[a,b]},hybrid,catalog);
  assert.deepEqual(error.conflicts.filter(c => c.kind==='family').flatMap(c=>c.instanceIds).sort(),['A','B']);
  const reviewed = {...catalog,groupLimits:[{key:'example',families:['Strength','Intelligence','Dexterity'],limit:2}]};
  const dex = catalog.normal.find(r=>r.families.includes('Dexterity'));
  assert.equal(checkAdd({...rare,affixes:[{...hybrid,instanceId:'AB'}]},dex,reviewed),null);
  const issue = checkAdd({...rare,affixes:[a,b]},dex,reviewed);
  assert.deepEqual(issue.conflicts,[{kind:'quota',key:'example',limit:2,instanceIds:['A','B']}]);
  assert.equal(checkAdd({...rare,affixes:[a,b]},dex,catalog),null);
});
