import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createCraftWorkspace } from '../craft-planner.mjs';
import { craftCatalog } from '../craft-catalog.mjs';
import { simulationTargetMatches } from '../craft-simulation.mjs';
import { chooseRevealOption, drawRevealOptions } from '../craft-reveal.mjs';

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

test('undirected bone simulation spends one bone and records the estimated placeholder position', () => {
  const api = createCraftWorkspace();
  const plan = api('start', { item: { baseName: 'Iron Ring', slug: 'Rings', rarity: 'rare', itemLevel: 64 } }, ctx);
  const simulation = api('simulate-start', { ...reference(plan), actionId: 'Gnawed_Collarbone', seed: 4,
    target: { affixCount: 0 } }, ctx);
  const result = api('simulate-run', { simulationId: simulation.simulationId, limit: 1 }, ctx);
  assert.equal(result.status, 'ready');
  assert.equal(result.attemptCount, 1);
  assert.equal(result.baseUnitsUsed, 1);
  assert.equal(result.attempts[0].models[0].status, 'estimated');
  assert.equal(result.materialTotals.find(row => row.id === 'Gnawed_Collarbone')?.quantity, 1);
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

test('anyOutcome single roll and simulate-commit record one step with full materials and replay across restart', () => {
  const storageDir = mkdtempSync(join(tmpdir(), 'poe2-craft-sim-commit-'));
  try {
    const firstApi = createCraftWorkspace({ storageDir });
    const catalog = craftCatalog(ctx, { slug: 'Staves', baseName: 'Paralysing Staff' });
    const pickMod = (text, side, nth = 0) => catalog.normal.filter(row => row.templates.en.includes(text) && row.affixType === side)[nth];
    const template = [
      pickMod('Level of all Spell Skills', 'prefix'),
      pickMod('maximum Mana', 'prefix'),
      pickMod('to Intelligence', 'suffix'),
      pickMod('Attribute Requirements', 'suffix'),
    ].map(row => ({ id: row.id, values: row.ranges.map(([min]) => min) }));
    const plan = firstApi('start', { item: { baseName: 'Paralysing Staff', slug: 'Staves', rarity: 'rare', itemLevel: 82 }, template }, ctx);
    const spellInstance = plan.item.affixes.find(mod => mod.modId === pickMod('Level of all Spell Skills', 'prefix').pobModId).instanceId;

    // 1. Targeted fracturing simulation -> commit as single step
    const sim = firstApi('simulate-start', { ...reference(plan), actionId: 'Fracturing_Orb', seed: 7, resetOnMiss: true,
      target: { requiredAffixes: [{ instanceIds: [spellInstance], affixType: 'prefix', fractured: true }] } }, ctx);
    // Reject committing before any attempt
    assert.throws(() => firstApi('simulate-commit', { ...reference(plan), simulationId: sim.simulationId }, ctx), e => e.status === 422);

    const done = firstApi('simulate-run', { simulationId: sim.simulationId, limit: 100 }, ctx);
    assert.equal(done.status, 'complete');
    assert.ok(done.attemptCount >= 1);

    const afterCommit1 = firstApi('simulate-commit', { ...reference(plan), simulationId: sim.simulationId }, ctx);
    assert.equal(afterCommit1.stepCount, 1, 'targeted simulation must collapse into a single plan step');
    assert.equal(afterCommit1.item.affixes.find(m => m.instanceId === spellInstance).fractured, true);
    assert.equal(afterCommit1.step.simulation.attemptCount, done.attemptCount);
    assert.equal(afterCommit1.step.simulation.mode, 'targeted');
    assert.equal(afterCommit1.materialTotals.find(m => m.id === 'Fracturing_Orb').quantity, done.attemptCount);

    // Reject stale snapshot commit
    assert.throws(() => firstApi('simulate-commit', { ...reference(plan), simulationId: sim.simulationId }, ctx), e => e.status === 409);

    // 2. Free single roll (anyOutcome: true) without selecting target -> 1 roll completes immediately -> commit as step 2
    const freeSim = firstApi('simulate-start', { ...reference(afterCommit1), actionId: 'Exalted_Orb', seed: 11, resetOnMiss: false,
      target: { anyOutcome: true } }, ctx);
    const freeDone = firstApi('simulate-run', { simulationId: freeSim.simulationId, limit: 1 }, ctx);
    assert.equal(freeDone.status, 'complete');
    assert.equal(freeDone.attemptCount, 1);
    assert.equal(freeDone.item.affixes.length, afterCommit1.item.affixes.length + 1);

    const afterCommit2 = firstApi('simulate-commit', { ...reference(afterCommit1), simulationId: freeSim.simulationId }, ctx);
    assert.equal(afterCommit2.stepCount, 2);
    assert.equal(afterCommit2.step.simulation.mode, 'single_roll');
    assert.equal(afterCommit2.materialTotals.find(m => m.id === 'Exalted_Orb').quantity, 1);

    // 3. Undo / redo & full restart replay verification
    const undone = firstApi('undo', { ...reference(afterCommit2) }, ctx);
    assert.equal(undone.stepCount, 1);
    const redone = firstApi('redo', { ...reference(undone) }, ctx);
    assert.equal(redone.stepCount, 2);

    const secondApi = createCraftWorkspace({ storageDir });
    const resumed = secondApi('resume', { planId: plan.planId }, ctx);
    assert.equal(resumed.stepCount, 2);
    assert.equal(resumed.snapshotId, afterCommit2.snapshotId);
    const hist = secondApi('history', { ...reference(resumed), offset: 0, limit: 10 }, ctx);
    assert.equal(hist.frames.length, 3);
    assert.equal(hist.frames[1].step.simulation.attemptCount, done.attemptCount);
    assert.equal(hist.frames[2].step.simulation.mode, 'single_roll');
  } finally {
    rmSync(storageDir, { recursive: true, force: true });
  }
});

test('directed desecration and three-choice reveal can simulate and commit as single steps', () => {
  const storageDir = mkdtempSync(join(tmpdir(), 'poe2-craft-sim-desecrate-'));
  try {
    const api = createCraftWorkspace({ storageDir });
    const plan = api('start', { item: { baseName: 'Paralysing Staff', slug: 'Staves', rarity: 'rare', itemLevel: 82 } }, ctx);

    // Directed desecration with Sinistral Necromancy leaves exactly 1 legal placeholder
    const desSim = api('simulate-start', {
      ...reference(plan),
      actionId: 'Preserved_Jawbone',
      selection: { omen: 'Omen_of_Sinistral_Necromancy' },
      target: { anyOutcome: true },
      seed: 3,
      resetOnMiss: false,
    }, ctx);
    const desDone = api('simulate-run', { simulationId: desSim.simulationId, limit: 1 }, ctx);
    assert.equal(desDone.status, 'complete', desDone.reason);
    assert.equal(desDone.attemptCount, 1);
    assert.equal(desDone.attempts[0].models[0].type, 'directed');
    assert.equal(desDone.attempts[0].models[0].probability, 1);
    assert.equal(desDone.item.affixes.length, 1);
    assert.equal(desDone.item.affixes[0].unrevealed, true);
    assert.equal(desDone.item.affixes[0].affixType, 'prefix');

    const afterDes = api('simulate-commit', { ...reference(plan), simulationId: desSim.simulationId }, ctx);
    assert.equal(afterDes.stepCount, 1);
    assert.equal(afterDes.item.affixes[0].unrevealed, true);

    // Reveal produces three distinct options from the combined reviewed pool on a reviewed ring base.
    const ringPlan = api('start', { item }, ctx);
    const ringSelection = { omen: 'Omen_of_Sinistral_Necromancy', adds: [{ id: 'unrevealed-prefix' }] };
    const ringPreview = api('preview', { ...reference(ringPlan), actionId: 'Preserved_Collarbone',
      selection: ringSelection }, ctx);
    const ringDesecrated = api('apply', { ...reference(ringPlan), actionId: 'Preserved_Collarbone',
      selection: ringSelection, previewId: ringPreview.previewId }, ctx);
    const revSim = api('simulate-start', {
      ...reference(ringDesecrated),
      actionId: 'Reveal_Desecrated',
      target: { anyOutcome: true },
      seed: 9,
      resetOnMiss: false,
    }, ctx);
    const revDone = api('simulate-run', { simulationId: revSim.simulationId, limit: 1 }, ctx);
    assert.equal(revDone.status, 'complete', revDone.reason);
    assert.equal(revDone.attemptCount, 1);
    assert.equal(revDone.attempts[0].models[0].type, 'reveal_three_choice');
    assert.equal(revDone.attempts[0].models[0].options.length, 3);
    assert.equal(new Set(revDone.attempts[0].models[0].options.map(row => row.id)).size, 3);
    assert.equal(revDone.item.affixes.length, item.affixes.length + 1);
    assert.equal(revDone.item.affixes.at(-1).unrevealed, false);

    const afterRev = api('simulate-commit', { ...reference(ringDesecrated), simulationId: revSim.simulationId }, ctx);
    assert.equal(afterRev.stepCount, 2);
    assert.equal(afterRev.item.affixes.at(-1).unrevealed, false);
    assert.equal(afterRev.item.affixes.at(-1).desecrated, true);

    // Explicit unrevealed-prefix outcomeId target must also pass validation and hit in 1 try
    const plan2 = api('start', { item: { baseName: 'Paralysing Staff', slug: 'Staves', rarity: 'rare', itemLevel: 82 } }, ctx);
    const explicitDes = api('simulate-start', {
      ...reference(plan2),
      actionId: 'Preserved_Jawbone',
      selection: { omen: 'Omen_of_Sinistral_Necromancy' },
      target: { requiredAffixes: [{ outcomeIds: ['unrevealed-prefix'], affixType: 'prefix' }] },
      seed: 5,
      resetOnMiss: false,
    }, ctx);
    const explicitDone = api('simulate-run', { simulationId: explicitDes.simulationId, limit: 1 }, ctx);
    assert.equal(explicitDone.status, 'complete', explicitDone.reason);
    assert.equal(explicitDone.attemptCount, 1);
    assert.equal(explicitDone.item.affixes[0].affixType, 'prefix');
    assert.equal(explicitDone.item.affixes[0].unrevealed, true);
  } finally {
    rmSync(storageDir, { recursive: true, force: true });
  }
});

test('undirected desecration samples a legal prefix or suffix placeholder and records estimated position odds', () => {
  const api = createCraftWorkspace();
  const plan = startPlan(api);
  const started = api('simulate-start', { ...reference(plan), actionId: 'Preserved_Collarbone',
    target: { anyOutcome: true }, seed: 3, resetOnMiss: false }, ctx);
  const result = api('simulate-run', { simulationId: started.simulationId, limit: 1 }, ctx);
  assert.equal(result.status, 'complete', result.reason);
  const model = result.attempts[0].models[0];
  assert.equal(model.type, 'uniform_choice');
  assert.equal(model.status, 'estimated');
  assert.deepEqual(model.candidateIds, ['unrevealed-prefix', 'unrevealed-suffix']);
  assert.equal(model.denominator, 2);
  assert.ok(['prefix', 'suffix'].includes(result.item.affixes.at(-1).affixType));
  assert.equal(result.item.affixes.at(-1).desecrateOmen, null);
});

test('reveal priorities prefer the highest tier group and then the best normalized value roll', () => {
  const options = [
    { row: { id: 'a', affixType: 'prefix', tier: 1, ranges: [[0, 60]], weight: 10 }, values: [54] },
    { row: { id: 'b', affixType: 'prefix', tier: 1, ranges: [[0, 60]], weight: 10 }, values: [59] },
    { row: { id: 'c', affixType: 'suffix', tier: 1, ranges: [[0, 100]], weight: 10 }, values: [100] },
  ];
  const target = { revealPriorities: [
    { rank: 1, criteria: [{ outcomeIds: ['a'], affixType: 'prefix' }, { outcomeIds: ['b'], affixType: 'prefix' }] },
    { rank: 2, criteria: [{ outcomeIds: ['c'], affixType: 'suffix' }] },
  ] };
  const chosen = chooseRevealOption(options, target, { next: () => 0.99 });
  assert.equal(chosen.option.row.id, 'b');
  assert.equal(chosen.rank, 1);
  assert.equal(chosen.targetHit, true);
});

test('Abyssal Echoes rerolls the full set once, then a miss uses Light + Annulment and reapplies the same-side placeholder', () => {
  const api = createCraftWorkspace();
  const plan = startPlan(api);
  const cat = craftCatalog(ctx, item);
  const targetRow = [...cat.normal, ...cat.exclusive].find(row => row.weight === 1 && row.affixType === 'suffix');
  assert.ok(targetRow);
  const seed = 1;
  const startedDesecrate = api('preview', { ...reference(plan), actionId: 'Preserved_Collarbone',
    selection: { omen: 'Omen_of_Sinistral_Necromancy', adds: [{ id: 'unrevealed-prefix' }] } }, ctx);
  const desSelection = { omen: 'Omen_of_Sinistral_Necromancy', adds: [{ id: 'unrevealed-prefix' }] };
  const desecrated = api('apply', { ...reference(plan), actionId: 'Preserved_Collarbone',
    selection: desSelection, previewId: startedDesecrate.previewId }, ctx);
  const started = api('simulate-start', { ...reference(desecrated), actionId: 'Reveal_Desecrated',
    selection: { omen: 'Omen_of_Abyssal_Echoes' },
    target: { revealPriorities: [{ rank: 1, criteria: [{ outcomeIds: [targetRow.id], affixType: targetRow.affixType }] }] }, seed }, ctx);
  const result = api('simulate-run', { simulationId: started.simulationId, limit: 1 }, ctx);
  const attempt = result.attempts[0];
  assert.equal(attempt.targetHit, false);
  assert.deepEqual(attempt.models.filter(row => row.type === 'reveal_three_choice').map(row => row.offerIndex), [1, 2]);
  assert.equal(attempt.models.find(row => row.type === 'reveal_recovery').side, 'prefix');
  assert.equal(result.item.affixes.some(row => row.unrevealed), true);
  assert.equal(result.baseUnitsUsed, 1);
  assert.deepEqual(attempt.materials.map(row => row.id).sort(), [
    'Omen_of_Abyssal_Echoes', 'Omen_of_Light', 'Omen_of_Sinistral_Necromancy',
    'Orb_of_Annulment', 'Preserved_Collarbone',
  ].sort());
});

test('reveal draw samples three unique candidates without target-filtering the draw pool', () => {
  const rows = Array.from({ length: 5 }, (_, index) => ({ id: String(index), weight: index + 1 }));
  let state = 0x12345678;
  const random = { next() { state ^= state << 13; state ^= state >>> 17; state ^= state << 5; return (state >>> 0) / 0x100000000; } };
  const offers = drawRevealOptions(rows, random);
  assert.equal(offers.length, 3);
  assert.equal(new Set(offers.map(row => row.row.id)).size, 3);
});

test('manual reveal offer is snapshot-bound, echo rerolls once, and only offered options can be committed', () => {
  const api = createCraftWorkspace();
  const plan = startPlan(api);
  const selection = { omen: 'Omen_of_Sinistral_Necromancy', adds: [{ id: 'unrevealed-prefix' }] };
  const preview = api('preview', { ...reference(plan), actionId: 'Preserved_Collarbone', selection }, ctx);
  const desecrated = api('apply', { ...reference(plan), actionId: 'Preserved_Collarbone', selection,
    previewId: preview.previewId }, ctx);
  const offer = api('reveal-offer', { ...reference(desecrated), actionId: 'Reveal_Desecrated',
    selection: { omen: 'Omen_of_Abyssal_Echoes' }, seed: 42 }, ctx);
  assert.equal(offer.options.length, 3);
  assert.equal(offer.echoAvailable, true);
  assert.equal(new Set(offer.options.map(row => row.id)).size, 3);
  const rerolled = api('reveal-reroll', { ...reference(desecrated), offerId: offer.offerId }, ctx);
  assert.equal(rerolled.rerolled, true);
  assert.equal(rerolled.echoUsed, true);
  assert.equal(rerolled.echoAvailable, false);
  assert.equal(rerolled.options.length, 3);
  assert.throws(() => api('reveal-reroll', { ...reference(desecrated), offerId: offer.offerId }, ctx),
    error => error.status === 422);
  assert.throws(() => api('reveal-select', { ...reference(desecrated), offerId: offer.offerId,
    outcomeId: 'not-offered' }, ctx), error => error.status === 422);
  const selected = api('reveal-select', { ...reference(desecrated), offerId: offer.offerId,
    outcomeId: rerolled.options[0].id }, ctx);
  assert.equal(selected.stepCount, 2);
  assert.equal(selected.item.affixes.at(-1).unrevealed, false);
  const history = api('history', { ...reference(selected), offset: 1, limit: 5 }, ctx);
  assert.ok(history.materialTotals.some(row => row.id === 'Omen_of_Abyssal_Echoes' && row.quantity === 1));
});

test('manual reveal options expire when the underlying item snapshot changes', () => {
  const api = createCraftWorkspace();
  const plan = startPlan(api);
  const selection = { omen: 'Omen_of_Sinistral_Necromancy', adds: [{ id: 'unrevealed-prefix' }] };
  const preview = api('preview', { ...reference(plan), actionId: 'Preserved_Collarbone', selection }, ctx);
  const desecrated = api('apply', { ...reference(plan), actionId: 'Preserved_Collarbone', selection,
    previewId: preview.previewId }, ctx);
  const offer = api('reveal-offer', { ...reference(desecrated), actionId: 'Reveal_Desecrated', seed: 21 }, ctx);
  const cat = craftCatalog(ctx, item);
  const addSelection = { adds: [{ id: cat.normal[0].id, values: cat.normal[0].ranges.map(([min]) => min) }] };
  const changed = { ...reference(desecrated), actionId: 'Exalted_Orb', selection: addSelection };
  const addPreview = api('preview', changed, ctx);
  api('apply', { ...changed, previewId: addPreview.previewId }, ctx);
  assert.throws(() => api('reveal-select', { ...reference(desecrated), offerId: offer.offerId,
    outcomeId: offer.options[0].id }, ctx), error => error.status === 409);
});

test('Boss reveal omen reserves exactly one matching desecrated pool option', () => {
  const api = createCraftWorkspace();
  const plan = startPlan(api);
  const selection = { omen: 'Omen_of_Sinistral_Necromancy', adds: [{ id: 'unrevealed-prefix' }] };
  const preview = api('preview', { ...reference(plan), actionId: 'Preserved_Collarbone', selection }, ctx);
  const desecrated = api('apply', { ...reference(plan), actionId: 'Preserved_Collarbone', selection,
    previewId: preview.previewId }, ctx);
  const started = api('simulate-start', { ...reference(desecrated), actionId: 'Reveal_Desecrated',
    selection: { omen: 'Omen_of_the_Liege' }, target: { anyOutcome: true }, seed: 77 }, ctx);
  const result = api('simulate-run', { simulationId: started.simulationId, limit: 1 }, ctx);
  assert.equal(result.status, 'complete', result.reason);
  const options = result.attempts[0].models[0].options;
  assert.equal(options.length, 3);
  assert.equal(options.filter(row => row.isGuaranteedPool).length, 1);
  assert.equal(options.find(row => row.isGuaranteedPool).guaranteedPool, 'amanamu');
  const guaranteedId = options.find(row => row.isGuaranteedPool).id;
  assert.equal(craftCatalog(ctx, item).exclusive.find(row => row.id === guaranteedId)?.evidence, 'amanamu');
});
