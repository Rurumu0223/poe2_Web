import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createCraftWorkspace } from '../craft-planner.mjs';
import { craftCatalog } from '../craft-catalog.mjs';
import { simulationTargetMatches } from '../craft-simulation.mjs';

const ctx = { rootDir: process.cwd(), dataDir: join(process.cwd(), 'tests', 'isolated-data') };
const item = { baseName: 'Iron Ring', slug: 'Rings', rarity: 'rare', itemLevel: 82,
  affixes: [
    { instanceId: 'life', affixType: 'prefix', family: 'IncreasedLife', values: [94] },
    { instanceId: 'fire', affixType: 'suffix', family: 'FireResistance', values: [34] },
  ] };

function startPlan(api) {
  return api('start', { item }, ctx);
}

function reference(state) {
  return { planId: state.planId, snapshotId: state.snapshotId,
    generation: state.generation, revision: state.revision };
}

test('simulation retries random removals to a structural target and records every attempt and cost', () => {
  const api = createCraftWorkspace();
  const plan = startPlan(api);
  const simulation = api('simulate-start', { ...reference(plan), actionId: 'Orb_of_Annulment',
    target: { affixCounts: { prefix: 1, suffix: 0 } }, seed: 1, resetOnMiss: true }, ctx);
  const finished = api('simulate-run', { simulationId: simulation.simulationId, limit: 50 }, ctx);
  assert.equal(finished.status, 'complete');
  assert.ok(finished.attemptCount >= 1 && finished.attemptCount <= 50);
  assert.equal(finished.item.affixes.length, 1);
  assert.equal(finished.item.affixes[0].affixType, 'prefix');
  assert.equal(finished.attempts.at(-1).targetHit, true);
  assert.equal(finished.attempts.length, finished.attemptCount);
  assert.equal(finished.materialTotals.find(row => row.id === 'Orb_of_Annulment').quantity, finished.attemptCount);
  assert.equal(finished.baseUnitsUsed, finished.attempts.filter(row => !row.targetHit).length + 1);
});

test('simulation journal resumes deterministically after a workspace restart', () => {
  const storageDir = mkdtempSync(join(tmpdir(), 'poe2-craft-simulation-'));
  try {
    const firstApi = createCraftWorkspace({ storageDir });
    const plan = startPlan(firstApi);
    const started = firstApi('simulate-start', { ...reference(plan), actionId: 'Orb_of_Annulment',
      target: { affixCounts: { prefix: 1, suffix: 0 } }, seed: 98765, resetOnMiss: true }, ctx);
    const partial = firstApi('simulate-run', { simulationId: started.simulationId, limit: 2 }, ctx);
    assert.notEqual(partial.status, 'blocked');

    const secondApi = createCraftWorkspace({ storageDir });
    const resumed = secondApi('simulate-resume', { simulationId: started.simulationId }, ctx);
    assert.deepEqual(resumed.attempts, partial.attempts);
    assert.deepEqual(resumed.item, partial.item);
    const expected = firstApi('simulate-run', { simulationId: started.simulationId, limit: 50 }, ctx);
    const actual = secondApi('simulate-run', { simulationId: started.simulationId, limit: 50 }, ctx);
    assert.deepEqual(actual, expected);

    const next = secondApi('simulate-next', { simulationId: started.simulationId, actionId: 'Exalted_Orb',
      target: { requiredAffixes: [{ affixType: 'suffix' }] } }, ctx);
    assert.equal(next.stageIndex, 1);
    const chained = secondApi('simulate-run', { simulationId: started.simulationId, limit: 50 }, ctx);
    assert.equal(chained.status, 'complete', chained.reason);
    assert.ok(chained.item.affixes.filter(mod => mod.affixType === 'prefix').length >= 1);
    assert.ok(chained.item.affixes.filter(mod => mod.affixType === 'suffix').length >= 1);
    assert.ok(chained.attempts.some(attempt => attempt.stageIndex === 1
      && attempt.models.some(model => model.type === 'relative_weight')));

    const thirdApi = createCraftWorkspace({ storageDir });
    const resumedAgain = thirdApi('simulate-resume', { simulationId: started.simulationId }, ctx);
    assert.deepEqual(resumedAgain, chained);
  } finally {
    rmSync(storageDir, { recursive: true, force: true });
  }
});

test('simulation refuses an outcome objective from another base and rejects directional result injection', () => {
  const api = createCraftWorkspace();
  const plan = startPlan(api);
  assert.throws(() => api('simulate-start', { ...reference(plan), actionId: 'Orb_of_Annulment',
    target: { requiredAffixes: [{ outcomeIds: ['not-in-this-catalog'] }] } }, ctx), error => error.status === 422);
  assert.throws(() => api('simulate-start', { ...reference(plan), actionId: 'Orb_of_Annulment',
    target: { affixCounts: { prefix: 1 } }, selection: { removeId: 'life' } }, ctx), error => error.status === 400);
});

test('multi-outcome target groups mean any option within a group, while groups combine with AND', () => {
  const item = { affixes: [
    { instanceId: 'life', origin: { outcomeId: 'life-id' }, affixType: 'prefix' },
    { instanceId: 'fire', origin: { outcomeId: 'fire-id' }, affixType: 'suffix' },
  ] };
  assert.equal(simulationTargetMatches(item, { requiredAffixes: [{ outcomeIds: ['life-id', 'missing-id'] }] }), true);
  assert.equal(simulationTargetMatches(item, { requiredAffixes: [
    { outcomeIds: ['life-id', 'missing-id'] }, { outcomeIds: ['fire-id'] },
  ] }), true);
  assert.equal(simulationTargetMatches(item, { requiredAffixes: [
    { outcomeIds: ['life-id'] }, { outcomeIds: ['missing-id'] },
  ] }), false);
});

test('unsupported desecration sampling stays pending without spending materials or advancing attempts', () => {
  const api = createCraftWorkspace();
  const plan = api('start', { item: { baseName: 'Iron Ring', slug: 'Rings', rarity: 'rare', itemLevel: 64 } }, ctx);
  const simulation = api('simulate-start', { ...reference(plan), actionId: 'Gnawed_Collarbone', seed: 4,
    target: { affixCount: 0 } }, ctx);
  const result = api('simulate-run', { simulationId: simulation.simulationId, limit: 5 }, ctx);
  assert.equal(result.status, 'pending');
  assert.equal(result.attemptCount, 0);
  assert.equal(result.baseUnitsUsed, 1);
  assert.deepEqual(result.materialTotals, []);
});

test('two-hand staff simulation carries the fractured +4 through annuls and chaos until T2 spell crit', () => {
  const catalog = craftCatalog(ctx, { slug: 'Staves', baseName: 'Gelid Staff' });
  const choose = (text, side, nth = 0) => catalog.normal.filter(row => row.templates.en.includes(text)
    && row.affixType === side)[nth];
  const spellLevel = choose('Level of all Spell Skills', 'prefix');
  const fireDamage = choose('Gain (', 'prefix');
  const spellCritT2 = choose('Critical Hit Chance for Spells', 'suffix', 1);
  const castSpeed = choose('increased Cast Speed', 'suffix', 3);
  assert.ok(spellLevel && fireDamage && spellCritT2 && castSpeed);
  const choices = [spellLevel, fireDamage, spellCritT2, castSpeed].map(row => ({
    id: row.id, values: row.ranges.map(([min]) => min),
  }));
  const api = createCraftWorkspace();
  const initial = api('start', { item: { baseName: 'Gelid Staff', slug: 'Staves', rarity: 'rare', itemLevel: 82 }, template: choices }, ctx);
  assert.deepEqual(initial.capacity, { prefix: 3, suffix: 3 });
  const spellInstance = initial.item.affixes.find(mod => mod.modId === spellLevel.pobModId).instanceId;
  const started = api('simulate-start', { ...reference(initial), actionId: 'Fracturing_Orb', seed: 42,
    resetOnMiss: true, target: { requiredAffixes: [{ instanceIds: [spellInstance], affixType: 'prefix', fractured: true }] } }, ctx);
  const locked = api('simulate-run', { simulationId: started.simulationId, limit: 100 }, ctx);
  assert.equal(locked.status, 'complete', locked.reason);
  assert.equal(locked.item.affixes.find(mod => mod.instanceId === spellInstance).fractured, true);
  assert.ok(locked.baseUnitsUsed >= 1);
  assert.equal(locked.materialTotals.find(row => row.id === 'Fracturing_Orb').quantity, locked.attemptCount);

  api('simulate-next', { simulationId: started.simulationId, actionId: 'Orb_of_Annulment',
    target: { affixCount: 2, requiredAffixes: [{ instanceIds: [spellInstance], fractured: true }] } }, ctx);
  const compressed = api('simulate-run', { simulationId: started.simulationId, limit: 10 }, ctx);
  assert.equal(compressed.status, 'complete', compressed.reason);
  assert.equal(compressed.item.affixes.length, 2);
  assert.equal(compressed.item.affixes.find(mod => mod.instanceId === spellInstance).fractured, true);
  assert.equal(compressed.materialTotals.find(row => row.id === 'Orb_of_Annulment').quantity, 2);

  const critTargets = catalog.normal.filter(row => row.affixType === 'suffix' && row.tier <= 2
    && row.templates.en.includes('Critical Hit Chance for Spells')).map(row => row.id);
  api('simulate-next', { simulationId: started.simulationId, actionId: 'Chaos_Orb', target: {
    requiredAffixes: [
      { instanceIds: [spellInstance], affixType: 'prefix', fractured: true },
      { outcomeIds: critTargets, affixType: 'suffix', maxTier: 2 },
    ],
  } }, ctx);
  let rolled;
  for (let i = 0; i < 20; i++) {
    rolled = api('simulate-run', { simulationId: started.simulationId, limit: 500 }, ctx);
    if (rolled.status !== 'ready') break;
  }
  assert.equal(rolled.status, 'complete', rolled.reason);
  assert.ok(rolled.item.affixes.some(mod => mod.instanceId === spellInstance && mod.fractured));
  assert.ok(rolled.item.affixes.some(mod => critTargets.includes(mod.origin?.outcomeId)));
  assert.equal(rolled.materialTotals.find(row => row.id === 'Chaos_Orb').quantity, rolled.attempts.filter(row => row.stageIndex === 2).length);
});

\n