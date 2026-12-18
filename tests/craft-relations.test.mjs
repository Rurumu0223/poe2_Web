import assert from 'node:assert/strict';
import { test } from 'node:test';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createCraftWorkspace } from '../craft-planner.mjs';
import { compileRelations } from '../craft-effects.mjs';

const rootDir = fileURLToPath(new URL('..', import.meta.url));
const ctx = { rootDir, dataDir: join(rootDir, 'tests', 'isolated-data') };
const data = () => JSON.parse(readFileSync(join(rootDir, 'scripts/craft-relations.json')));
const mod = (id, side, extra = {}) => ({ instanceId: id, family: id, affixType: side, ...extra });
const ring = { baseName: 'Iron Ring', slug: 'Rings', rarity: 'rare', itemLevel: 82 };
const locked = mod('locked', 'suffix', { fractured: true });
const suffixes = [locked, mod('first', 'suffix', { level: 17 }), mod('second', 'suffix', { level: 23 })];
const primary = 'Test_Replace';
const auxiliary = 'Test_Suffix';
const status = n => e => e.status === n;

function fixture() {
  const rows = data();
  rows.primary.push({ id: primary, cn: '测试替换', kind: 'replace', rarity: ['rare'],
    tags: ['test_replace'], add: 'prefix', categories: ['accessory'] });
  rows.auxiliary.push({ id: auxiliary, cn: '测试定向', requires: 'test_replace', effect: { remove: 'suffix' } });
  return rows;
}

function start(item, config = {}) {
  const api = createCraftWorkspace(config);
  const state = api('start', { item }, ctx);
  const call = (operation, args = {}) => api(operation, { ...state, ...args }, ctx);
  return { state, call };
}

test('only data adds a primary and auxiliary through lookup, actual effects, history and restart', t => {
  const storageDir = mkdtempSync(join(tmpdir(), 'craft-relations-'));
  t.after(() => rmSync(storageDir, { recursive: true, force: true }));
  const relationData = fixture();
  const item = { ...ring, affixes: [...suffixes, mod('other', 'prefix')] };
  const { call, state } = start(item, { relationData, storageDir });
  const plain = start(item);
  assert.notEqual(state.revision, plain.state.revision);
  assert.ok(!plain.call('actions').actions.some(a => a.id === primary));
  assert.throws(() => plain.call('preview', { actionId: primary }), status(400));
  relationData.primary.at(-1).add = 'suffix'; // the compiled workspace has its own immutable input
  const list = (operation, affixType) => call('actions', { intent: { operation, affixType } }).actions;
  const action = list('add', 'prefix').find(a => a.id === primary);
  assert.equal(action.role, 'primary');
  assert.deepEqual(action.scopeTags.sort(), ['add:prefix', 'remove:prefix', 'remove:suffix']);
  assert.deepEqual(action.omenIds, [auxiliary]);
  assert.ok(!list('add', 'suffix').some(a => a.id === primary));
  assert.ok(list('remove', 'suffix').some(a => a.id === primary));
  assert.ok(!list('remove', 'suffix').some(a => a.id === auxiliary));
  const aux = call('auxiliaries', { actionId: primary, intent: { operation: 'remove', targetId: 'first' } });
  assert.deepEqual(aux.auxiliaries.map(a => a.id), [auxiliary]);
  assert.deepEqual(aux.auxiliaries[0].possibleLossIds, ['first', 'second']);
  assert.deepEqual(aux.auxiliaries[0].targetIds, ['first']);
  assert.deepEqual(aux.auxiliaries[0].scopeTags, ['adjust:remove:side']);
  const selection = { omen: auxiliary };
  const options = call('outcomes', { actionId: primary, selection, filter: { availableOnly: true } });
  assert.ok(options.total > 0 && options.options.every(row => row.affixType === 'prefix'));
  const target = call('targets', { filter: { family: 'IncreasedLife', affixType: 'prefix' } }).options
    .find(row => row.variants.some(v => v.pool === 'normal'));
  const goal = call('goal', { selection, goal: { targetId: target.id } }).actions.find(a => a.id === primary);
  const [outcome] = goal.options;
  assert.equal(outcome.status, 'available');
  const add = { id: outcome.id, values: outcome.ranges.map(([lo]) => lo) };
  const args = { actionId: primary, selection: { ...selection, removeId: 'first', adds: [add] } };
  const preview = call('preview', args);
  assert.ok(preview.complete, preview.reason);
  assert.deepEqual(preview.impact.removal.candidateIds, ['first', 'second']);
  assert.equal(preview.probability.events[0].probability, 0.5);
  for (const removeId of ['locked', 'other']) {
    const invalid = { ...args, selection: { ...args.selection, removeId } };
    assert.equal(call('preview', invalid).status, 'blocked');
    assert.throws(() => call('apply', { ...invalid, previewId: preview.previewId }), status(422));
  }
  assert.equal(call('history').total, 1);
  const applied = call('apply', { ...args, previewId: preview.previewId });
  assert.deepEqual(applied.materialTotals.map(m => m.id), [primary, auxiliary]);
  assert.deepEqual(applied.step.removed.map(m => m.instanceId), ['first']);
  assert.equal(applied.equipmentScope.prefix.used, 2);
  assert.deepEqual(applied.equipmentScope.suffix.removableIds, ['second']);
  const resume = rows => createCraftWorkspace({ storageDir, relationData: rows })('resume', { planId: state.planId }, ctx);
  assert.deepEqual(resume(fixture()), applied);
  assert.throws(() => resume(relationData), status(409));
  assert.deepEqual(resume(fixture()), applied);
  const shoes = start({ ...ring, baseName: 'Vaal Greaves', slug: 'Boots_str' }, { relationData: fixture() });
  assert.ok(!shoes.call('actions').actions.some(a => a.id === primary));
});

test('crafting coverage accounts for published auxiliary triggers and every reviewed Essence / Alloy identity', () => {
  const coverage = JSON.parse(readFileSync(join(rootDir, 'scripts/craft-coverage.json')));
  const evidence = JSON.parse(readFileSync(join(rootDir, 'scripts/craft-evidence.json')));
  const compiled = data();
  assert.equal(new Set(coverage.auxiliaries.map(row => row.id)).size, 49);
  assert.equal(coverage.auxiliaries.length, 49);
  assert.deepEqual(coverage.auxiliaries.filter(row => row.status === 'simulated').map(row => [row.id, row.trigger]).sort(),
    compiled.auxiliary.map(row => [row.id, row.requires]).sort());
  assert.ok(coverage.auxiliaries.filter(row => row.status !== 'other_system')
    .every(row => Object.hasOwn(coverage.operationBindings, row.trigger) && row.description));
  const pools = new Map();
  for (const { key: [pool, id] } of evidence.records) if (id) pools.set(id, pool);
  assert.deepEqual(coverage.essenceAndAlloy.map(row => row.id).sort(), Object.keys(evidence.materials).sort());
  for (const row of coverage.essenceAndAlloy) {
    assert.equal(row.trigger, compiled.sources.find(source => source.pool === pools.get(row.id)).tags[0]);
  }
  assert.equal(coverage.essenceAndAlloy.filter(row => row.kind === 'alloy').length, 13);
  assert.equal(coverage.unmodeledEquipment.find(row => row.group === 'bloodmarks').materials.length, 4);
  for (const { trigger, actions } of coverage.crossCheckedBindings) {
    assert.deepEqual(compiled.primary.filter(row => row.tags.includes(trigger)).map(row => row.id).sort(), [...actions].sort());
  }
  for (const { trigger, knownAction, candidateActions } of coverage.unverifiedTierBindings) {
    assert.ok(compiled.primary.find(row => row.id === knownAction).tags.includes(trigger));
    assert.ok(candidateActions.every(id => compiled.primary.some(row => row.id === id && !row.tags.includes(trigger))));
  }
});

test('side occupancy is independent of locked instances, whole-item gates and exceptional corruption', () => {
  for (const affixes of [[], [locked], suffixes]) {
    const { state, call } = start({ ...ring, affixes });
    const scope = state.equipmentScope;
    assert.equal(scope.suffix.used, affixes.length);
    assert.equal(scope.suffix.free, 3 - affixes.length);
    assert.deepEqual(scope.suffix.removableIds, affixes.slice(1).map(m => m.instanceId));
    const intent = { operation: 'remove', affixType: 'suffix' };
    const actions = call('actions', { intent, availableOnly: true });
    const outcomes = call('outcomes', { actionId: 'Orb_of_Annulment', selection: { omen: 'Omen_of_Dextral_Annulment' } });
    const targets = call('targets', { operation: 'remove' });
    for (const r of [targets, actions, outcomes]) assert.deepEqual(r.equipmentScope, scope);
    assert.equal(targets.total, affixes.length);
    assert.equal(Boolean(actions.counts.total), affixes.length > 1);
    assert.deepEqual(outcomes.impact.removal.candidateIds, scope.suffix.removableIds);
  }
  for (const flag of ['corrupted', 'mirrored', 'sanctified', 'unidentified', 'destroyed']) {
    const { state, call } = start({ ...ring, affixes: suffixes, [flag]: true });
    assert.equal(state.equipmentScope.regular.code, flag);
    assert.deepEqual(state.equipmentScope.suffix.removableIds, []);
    assert.equal(call('actions', { intent: { operation: 'remove' }, availableOnly: true }).counts.total, 0);
    const candidates = call('actions', { intent: { operation: 'state' }, availableOnly: true });
    assert.deepEqual(candidates.actions.map(a => a.id), flag === 'corrupted' ? ['Architects_Orb'] : []);
  }
});

test('auxiliary compatibility, combinations and intention are re-evaluated without changing the game pool', () => {
  const { call } = start({ ...ring, affixes: [...suffixes, ...['p', 'q', 'r'].map(id => mod(id, 'prefix', { level: 10 }))] });
  const actionId = 'Chaos_Orb';
  const right = 'Omen_of_Dextral_Erasure', left = 'Omen_of_Sinistral_Erasure';
  const q = (intent, selection, availableOnly = false) =>
    call('auxiliaries', { actionId, intent, selection, availableOnly }).auxiliaries;
  const intent = { operation: 'add', affixType: 'prefix' };
  const byId = (rows, id) => rows.find(row => row.id === id);
  assert.equal(byId(q(intent), right).status, 'blocked');
  assert.equal(byId(q(intent), right).actionStatus, 'available');
  assert.equal(byId(q(intent), left).status, 'available');
  assert.ok(!byId(q(intent, {}, true), right));
  const selected = q({ operation: 'remove', affixType: 'suffix' }, { omen: right });
  assert.equal(byId(selected, right).selected, true);
  assert.equal(byId(selected, left).status, 'blocked');
  assert.deepEqual(byId(selected, 'Omen_of_Whittling').possibleLossIds, ['first']);
  assert.equal(call('outcomes', { actionId, selection: { omens: [right, left] } }).status, 'blocked');
  assert.equal(call('outcomes', { actionId, selection: { omen: 'Omen_of_Light' } }).status, 'blocked');
  assert.equal(call('auxiliaries', { actionId, intent: { operation: 'lock' }, availableOnly: true }).counts.total, 0);
  assert.throws(() => call('preview', { actionId: right }), status(400));
  assert.equal(call('history').total, 1);
});

test('desecration, reroll and lock intents use the affected instances and respect auxiliary exclusions', () => {
  const x = mod('x', 'prefix', { values: [3], ranges: [[1, 4]] });
  const item = { ...ring, affixes: [x, mod('y', 'prefix'), mod('z', 'suffix'), mod('t', 'suffix'),
    mod('d', 'suffix', { desecrated: true })],
    implicits: [{ instanceId: 'base', values: [1], ranges: [[1, 3]] }] };
  const { state, call } = start(item);
  assert.deepEqual(state.equipmentScope.suffix.desecratedIds, ['d']);
  const actions = intent => call('actions', { intent, availableOnly: true }).actions;
  assert.equal(actions({ operation: 'lock', targetId: 'd' }).length, 0);
  assert.deepEqual(actions({ operation: 'lock', targetId: 'x' })[0].targetIds, ['x']);
  assert.equal(call('outcomes', { actionId: 'Preserved_Collarbone' }).status, 'blocked');
  const light = call('auxiliaries', { actionId: 'Orb_of_Annulment' }).auxiliaries.find(a => a.id === 'Omen_of_Light');
  assert.deepEqual(light.possibleLossIds, ['d']);
  const blessed = id => call('auxiliaries', { actionId: 'Divine_Orb', intent: { operation: 'reroll', targetId: id } });
  assert.equal(blessed('x').auxiliaries[0].status, 'blocked');
  assert.equal(blessed('base').auxiliaries[0].status, 'available');
  assert.deepEqual(call('targets', { operation: 'reroll', filter: { affixType: 'implicit' } }).options.map(m => m.id), ['base']);
  assert.throws(() => actions({ operation: 'state', targetId: 'x' }), status(400));
});

test('invalid categories, unsupported primitives and inconsistent auxiliary relationships fail closed', () => {
  for (const change of [
    x => x.primary.push(x.primary[0]),
    x => x.primary.at(-1).categories = [],
    x => x.primary.at(-1).kind = 'unknown',
    x => x.primary.at(-1).removeCount = 3,
    x => x.primary.at(-1).remove = 'prefix',
    x => x.auxiliary.at(-1).requires = 'missing',
    x => x.auxiliary.at(-1).effect = { newRule: true },
    x => x.auxiliary.at(-1).effect = { remove: 'implicit' },
    x => x.auxiliary.at(-1).stackWith = ['Omen_of_Light'],
    x => x.auxiliary.at(-1).effect = { add: 'suffix' },
    x => x.sources[0].pool = 'normal',
    x => x.flags.Essence_of_the_Abyss.fractured = true,
  ]) {
    const rows = fixture();
    change(rows);
    assert.throws(() => compileRelations(rows), /制作关系无效/);
  }
});
