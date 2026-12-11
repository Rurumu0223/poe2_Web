import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  buildModifierLedger,
} from '../modifier-ledger.mjs';
import {
  computeModifierDelta,
  filterLedgerRow,
} from '../dist/modifier-panel.js';
import {
  computePlannerShortfall,
  fromScaledInt,
  isGlobalAdditiveRow,
  normalizeSourceMask,
  toScaledInt,
} from '../dist/modifier-projection.js';
import {
  buildUpgradeCatalog,
  buildUpgradeProblem,
  evaluateCandidateLegality,
  inferMetricDirection,
  TRIPLE_RESIST_KEYS,
  UPGRADE_CATALOG_SCHEMA_VERSION,
  UPGRADE_PROBLEM_SCHEMA_VERSION,
  UPGRADE_PROPOSAL_SCHEMA_VERSION,
  UPGRADE_RESULT_SCHEMA_VERSION,
  validateUpgradePlan,
} from '../upgrade-planner.mjs';

const fixture = JSON.parse(
  readFileSync(new URL('./fixtures/target-upgrade-section9.json', import.meta.url), 'utf8'),
);

function metricVal(planResult, metricKey) {
  return planResult.metrics.find(m => m.metricKey === metricKey);
}

function enumerateAllEightPlans(problem, catalog) {
  const wOpts = [{ positionId: 'W', candidateId: 'keep:W' }, { positionId: 'W', candidateId: 'fixture-wand-110' }];
  const rOpts = [{ positionId: 'R', candidateId: 'keep:R' }, { positionId: 'R', candidateId: 'fixture-ring-res35' }];
  const jOpts = [{ positionId: 'J', candidateId: 'keep:J' }, { positionId: 'J', candidateId: 'fixture-jewel-res15' }];
  const plans = [];
  for (const w of wOpts) {
    for (const r of rOpts) {
      for (const j of jOpts) {
        const replacements = [w, r, j].filter(x => !x.candidateId.startsWith('keep:'));
        plans.push({
          planId: [
            w.candidateId.startsWith('keep:') ? 'keepW' : 'swapW',
            r.candidateId.startsWith('keep:') ? 'keepR' : 'swapR',
            j.candidateId.startsWith('keep:') ? 'keepJ' : 'swapJ',
          ].join('+'),
          replacements,
        });
      }
    }
  }
  const proposal = {
    schemaVersion: UPGRADE_PROPOSAL_SCHEMA_VERSION,
    problemId: problem.problemId,
    revision: problem.revision,
    catalogRevision: catalog.catalogRevision,
    plans,
  };
  return validateUpgradePlan(problem, catalog, proposal);
}

test('Section 4 replayable workspace proposal & all 5 Section 9 scenarios pass exhaustive 8-combination validation', () => {
  const catalog = buildUpgradeCatalog(fixture.catalogInput);
  assert.equal(catalog.schemaVersion, UPGRADE_CATALOG_SCHEMA_VERSION);
  assert.equal(catalog.catalogRevision, fixture.catalogRevision);
  const { spellDamage, fireResist, coldResist, lightningResist, life } = fixture.metricKeys;

  // Replay exact Section 4 proposal JSON against Section 9 scenario #2
  const replayProblem = buildUpgradeProblem({
    problemId: fixture.problemId,
    revision: fixture.revision,
    sourceMode: 'manual',
    baselineMode: 'fixed_plus_positions',
    fixedContributions: fixture.fixedContributions,
    positions: fixture.positions,
    goals: [
      { metricKey: spellDamage, mode: 'absolute', target: 150 },
      { type: 'tripleResist', mode: 'absolute', target: 95 },
    ],
  }, catalog);

  assert.equal(replayProblem.schemaVersion, UPGRADE_PROBLEM_SCHEMA_VERSION);
  assert.deepEqual(replayProblem.baselineValues, {
    [spellDamage]: 100,
    [fireResist]: 80,
    [coldResist]: 80,
    [lightningResist]: 80,
    [life]: 120,
  });
  // Triple resist expands into 3 distinct goals; Life defaults to guard >= 120
  assert.equal(replayProblem.goals.filter(g => g.expandedFrom === 'tripleResist').length, 3);
  assert.equal(replayProblem.guards.find(g => g.metricKey === life)?.floorValue, 120);

  const replayResult = validateUpgradePlan(replayProblem, catalog, fixture.section4Proposal, {
    expectedTaskId: fixture.taskId,
    minimalityProof: { catalogRevision: catalog.catalogRevision, exhaustive: true, maxExcludedK: 1 },
  });
  assert.equal(replayResult.schemaVersion, UPGRADE_RESULT_SCHEMA_VERSION);
  assert.equal(replayResult.valid, true);
  for (const position of replayResult.results.flatMap(result => result.positions ?? []).filter(pos => pos.changed)) {
    const before = replayProblem.positions.find(pos => pos.positionId === position.positionId).currentItem.contributions;
    assert.deepEqual(position.removed, before);
    assert.ok(Object.keys(position.added).length > 0);
  }
  const keepRing = replayResult.results[0];
  assert.equal(keepRing.planId, 'keep-ring');
  assert.equal(keepRing.feasibility, 'feasible');
  assert.equal(keepRing.minimality.status, 'proven_minimal');
  assert.equal(keepRing.changedPositionCount, 2);
  assert.equal(metricVal(keepRing, spellDamage).after, 150);
  assert.equal(metricVal(keepRing, fireResist).after, 95);
  assert.equal(metricVal(keepRing, coldResist).after, 95);
  assert.equal(metricVal(keepRing, lightningResist).after, 95);
  assert.equal(metricVal(keepRing, life).after, 120);

  // Scenario 1: Target Spell Damage 150, Life floor 120 -> W alone (1 item) succeeds with [150, 80, 80, 80, 120]
  const prob1 = buildUpgradeProblem({
    sourceMode: 'manual',
    baselineMode: 'fixed_plus_positions',
    fixedContributions: fixture.fixedContributions,
    positions: fixture.positions,
    goals: [{ metricKey: spellDamage, mode: 'absolute', target: 150 }],
  }, catalog);
  const enum1 = enumerateAllEightPlans(prob1, catalog);
  const feasible1 = enum1.results.filter(r => r.valid && r.feasibility === 'feasible');
  const minK1 = Math.min(...feasible1.map(r => r.changedPositionCount));
  assert.equal(minK1, 1);
  const k1Plans = feasible1.filter(r => r.changedPositionCount === 1);
  assert.deepEqual(k1Plans.map(p => p.planId), ['swapW+keepR+keepJ']);
  assert.equal(metricVal(k1Plans[0], spellDamage).after, 150);
  assert.equal(metricVal(k1Plans[0], life).after, 120);

  // Scenario 2: + Triple Res 95 each, Life floor 120 -> unique minimal solution W + J (2 items)
  const prob2 = buildUpgradeProblem({
    sourceMode: 'manual',
    baselineMode: 'fixed_plus_positions',
    fixedContributions: fixture.fixedContributions,
    positions: fixture.positions,
    goals: [
      { metricKey: spellDamage, mode: 'absolute', target: 150 },
      { type: 'tripleResist', mode: 'absolute', target: 95 },
    ],
  }, catalog);
  const enum2 = enumerateAllEightPlans(prob2, catalog);
  const feasible2 = enum2.results.filter(r => r.valid && r.feasibility === 'feasible');
  assert.equal(Math.min(...feasible2.map(r => r.changedPositionCount)), 2);
  const k2Plans2 = feasible2.filter(r => r.changedPositionCount === 2);
  assert.deepEqual(k2Plans2.map(p => p.planId), ['swapW+keepR+swapJ']);
  assert.equal(metricVal(k2Plans2[0], fireResist).after, 95);
  assert.equal(metricVal(k2Plans2[0], life).after, 120);
  // W+R failed ONLY on Life guard (90 < 120)
  const wrPlan = enum2.results.find(r => r.planId === 'swapW+swapR+keepJ');
  assert.equal(wrPlan.feasibility, 'infeasible');
  assert.equal(metricVal(wrPlan, life).after, 90);
  assert.equal(metricVal(wrPlan, life).shortfall, 30);

  // Scenario 3: Allow Life loss -> both W+R (Life 90, net -30, loss disclosed) and W+J (Life 120) pass at k=2
  const prob3 = buildUpgradeProblem({
    sourceMode: 'manual',
    baselineMode: 'fixed_plus_positions',
    fixedContributions: fixture.fixedContributions,
    positions: fixture.positions,
    goals: [
      { metricKey: spellDamage, mode: 'absolute', target: 150 },
      { type: 'tripleResist', mode: 'absolute', target: 95 },
    ],
    allowLossKeys: [life],
  }, catalog);
  const enum3 = enumerateAllEightPlans(prob3, catalog);
  const feasible3 = enum3.results.filter(r => r.valid && r.feasibility === 'feasible');
  const k2Plans3 = feasible3.filter(r => r.changedPositionCount === 2);
  assert.deepEqual(k2Plans3.map(p => p.planId).sort(), ['swapW+keepR+swapJ', 'swapW+swapR+keepJ']);
  const wrAllowLoss = k2Plans3.find(p => p.planId === 'swapW+swapR+keepJ');
  assert.equal(metricVal(wrAllowLoss, life).after, 90);
  assert.equal(metricVal(wrAllowLoss, life).netChange, -30);
  assert.ok(wrAllowLoss.losses.some(l => l.type === 'allowed_metric_loss' && l.metricKey === life && l.netChange === -30));

  // Scenario 4: Life floor 120 and lock J -> zero valid/feasible plans exist across all 8 combinations
  const prob4 = buildUpgradeProblem({
    sourceMode: 'manual',
    baselineMode: 'fixed_plus_positions',
    fixedContributions: fixture.fixedContributions,
    positions: fixture.positions,
    lockedPositionIds: ['J'],
    goals: [
      { metricKey: spellDamage, mode: 'absolute', target: 150 },
      { type: 'tripleResist', mode: 'absolute', target: 95 },
    ],
  }, catalog);
  const enum4 = enumerateAllEightPlans(prob4, catalog);
  assert.equal(enum4.results.filter(r => r.valid && r.feasibility === 'feasible').length, 0);

  // Scenario 5: Goal equals current -> 0 replacements needed (proven minimal at k=0)
  const prob5 = buildUpgradeProblem({
    sourceMode: 'manual',
    baselineMode: 'fixed_plus_positions',
    fixedContributions: fixture.fixedContributions,
    positions: fixture.positions,
    goals: [
      { metricKey: spellDamage, mode: 'absolute', target: 100 },
      { type: 'tripleResist', mode: 'absolute', target: 80 },
    ],
  }, catalog);
  const res5 = validateUpgradePlan(prob5, catalog, {
    schemaVersion: UPGRADE_PROPOSAL_SCHEMA_VERSION,
    problemId: prob5.problemId,
    revision: prob5.revision,
    catalogRevision: catalog.catalogRevision,
    plans: [{ planId: 'already-met', replacements: [] }],
  });
  assert.equal(res5.results[0].feasibility, 'feasible');
  assert.equal(res5.results[0].changedPositionCount, 0);
  assert.equal(res5.results[0].minimality.status, 'proven_minimal');
});

test('Three entry modes (build ledger, current_total manual, fixed_plus_positions manual) yield identical problem & solution', () => {
  const catalog = buildUpgradeCatalog(fixture.catalogInput);
  const { spellDamage, fireResist, coldResist, lightningResist, life } = fixture.metricKeys;

  // Entry 1: Build ledger with Weapon Set I vs II isolation
  const buildData = {
    slot: 'guide',
    summary: { gamePatch: '0.5.5', build: { level: 92, treeVersion: '0_5' }, weaponSetState: { activeWeaponSet: 1 } },
    equipment: {
      slots: [
        { name: 'Weapon 1', selItemId: 1, shown: true },
        { name: 'Weapon 1 Swap', selItemId: 9, shown: false },
        { name: 'Ring 2', selItemId: 2, shown: true },
        { name: 'Jewel 9001', nodeId: 9001, socketIndex: 1, selItemId: 3, active: true, shown: true },
      ],
      items: [
        {
          id: 1, rarity: 'RARE', type: 'Wand', baseName: 'Siphoning Wand',
          affixData: { slug: 'Wands', groups: { implicits: [], prefixes: [{ affixType: 'prefix', tier: 2, text: '60% increased Spell Damage', lines: ['60% increased Spell Damage'] }], suffixes: [], others: [] } },
        },
        {
          id: 9, rarity: 'RARE', type: 'Wand', baseName: 'Siphoning Wand',
          affixData: { slug: 'Wands', groups: { implicits: [], prefixes: [{ affixType: 'prefix', tier: 3, text: '20% increased Spell Damage', lines: ['20% increased Spell Damage'] }], suffixes: [], others: [] } },
        },
        {
          id: 2, rarity: 'RARE', type: 'Ring', baseName: 'Prismatic Ring',
          affixData: {
            slug: 'Rings',
            groups: {
              implicits: [],
              prefixes: [{ affixType: 'prefix', tier: 3, text: '+30 to maximum Life', lines: ['+30 to maximum Life'] }],
              suffixes: [
                { affixType: 'suffix', tier: 3, text: '+20% to all Elemental Resistances', lines: ['+20% to all Elemental Resistances'] },
              ],
              others: [],
            },
          },
        },
        {
          id: 3, rarity: 'RARE', type: 'Jewel', baseName: 'Sapphire',
          affixData: { slug: 'Sapphire', isJewel: true, groups: { implicits: [], prefixes: [{ affixType: 'prefix', tier: 1, text: '10% increased Spell Damage', lines: ['10% increased Spell Damage'] }], suffixes: [], others: [] } },
        },
      ],
    },
    skills: { groups: [] },
    tree: {
      versionStamp: { treeVersion: '0_5' },
      allocatedNodes: [101, 102, 103, 9001],
      nodes: [
        { id: 101, name: 'Tree Spell', stats: ['30% increased Spell Damage'] },
        { id: 102, name: 'Tree EleRes', stats: ['+60% to all Elemental Resistances'] },
        { id: 103, name: 'Tree Life', stats: ['+90 to maximum Life'] },
        { id: 9001, name: 'Jewel Socket', stats: [] },
      ],
    },
    statSources: { weaponSet: 1, stats: {} },
  };
  buildData.modifierLedgers = {
    1: buildModifierLedger(buildData, { weaponSet: 1 }),
    2: buildModifierLedger(buildData, { weaponSet: 2 }),
  };
  buildData.modifierLedger = buildData.modifierLedgers[1];

  const refBuild = structuredClone(buildData);
  refBuild.tree.nodes[0].stats = ['80% increased Spell Damage']; // ref total spell dmg = 150
  refBuild.modifierLedgers = {
    1: buildModifierLedger(refBuild, { side: 'reference', weaponSet: 1 }),
    2: buildModifierLedger(refBuild, { side: 'reference', weaponSet: 2 }),
  };

  // Remap build slot IDs onto fixture W/R/J catalog keys by testing build problem directly using fixture positionIds with weaponSet=1 ledger context
  const remapCatalog = buildUpgradeCatalog({
    ...fixture.catalogInput,
    byPosition: {
      'Weapon 1': { ...fixture.catalogInput.byPosition.W, candidates: fixture.catalogInput.byPosition.W.candidates.map(c => ({ ...c, occupies: ['Weapon 1'] })) },
      'Ring 2': { ...fixture.catalogInput.byPosition.R, candidates: fixture.catalogInput.byPosition.R.candidates.map(c => ({ ...c, occupies: ['Ring 2'] })) },
      'Jewel 9001': { ...fixture.catalogInput.byPosition.J, candidates: fixture.catalogInput.byPosition.J.candidates.map(c => ({ ...c, occupies: ['Jewel 9001'] })) },
    },
  });

  const probFromBuild = buildUpgradeProblem({
    sourceMode: 'build',
    weaponSet: 1,
    build: buildData,
    referenceBuild: refBuild,
    goals: [
      { metricKey: spellDamage, mode: 'match_reference' },
      { type: 'tripleResist', mode: 'delta', delta: 15 },
    ],
  }, remapCatalog);

  // Entry 2: Manual current_total mode (subtracts pool old items -> derives exact fixedContributions [30, 60, 60, 60, 90])
  const probFromCurrentTotal = buildUpgradeProblem({
    sourceMode: 'manual',
    baselineMode: 'current_total',
    currentTotal: {
      [spellDamage]: 100,
      [fireResist]: 80,
      [coldResist]: 80,
      [lightningResist]: 80,
      [life]: 120,
    },
    positions: fixture.positions,
    goals: [
      { metricKey: spellDamage, mode: 'absolute', target: 150 },
      { type: 'tripleResist', mode: 'delta', delta: 15 },
    ],
  }, catalog);

  // Entry 3: Manual fixed_plus_positions
  const probFromFixed = buildUpgradeProblem({
    sourceMode: 'manual',
    baselineMode: 'fixed_plus_positions',
    fixedContributions: fixture.fixedContributions,
    positions: fixture.positions,
    goals: [
      { metricKey: spellDamage, mode: 'absolute', target: 150 },
      { type: 'tripleResist', mode: 'absolute', target: 95 },
    ],
  }, catalog);

  assert.deepEqual(probFromBuild.fixedContributions, fixture.fixedContributions);
  assert.deepEqual(probFromCurrentTotal.fixedContributions, fixture.fixedContributions);
  assert.deepEqual(probFromFixed.fixedContributions, fixture.fixedContributions);
  assert.deepEqual(probFromBuild.baselineValues, probFromFixed.baselineValues);

  const resBuild = validateUpgradePlan(probFromBuild, remapCatalog, {
    schemaVersion: UPGRADE_PROPOSAL_SCHEMA_VERSION,
    problemId: probFromBuild.problemId,
    revision: probFromBuild.revision,
    catalogRevision: remapCatalog.catalogRevision,
    plans: [{
      planId: 'build-wj',
      replacements: [
        { positionId: 'Weapon 1', candidateId: 'fixture-wand-110' },
        { positionId: 'Jewel 9001', candidateId: 'fixture-jewel-res15' },
      ],
    }],
  });
  assert.equal(resBuild.results[0].feasibility, 'feasible');
  assert.equal(metricVal(resBuild.results[0], fireResist).after, 95);
  assert.equal(metricVal(resBuild.results[0], life).after, 120);

  // Weapon Set II build ledger mismatch is explicitly rejected; Weapon Set II with swapped wand yields different baseline (60 spell dmg total)
  assert.throws(() => buildUpgradeProblem({
    sourceMode: 'build',
    weaponSet: 2,
    buildLedger: buildData.modifierLedgers[1],
  }), /武器组不匹配/);

  const probSet2 = buildUpgradeProblem({
    sourceMode: 'build',
    weaponSet: 2,
    build: buildData,
    goals: [{ metricKey: spellDamage, mode: 'absolute', target: 150 }],
  });
  assert.equal(probSet2.baselineValues[spellDamage], 60); // 30 tree + 20 Weapon 1 Swap + 10 Jewel

  // Source mask exclusion locks excluded category
  const probNoJewel = buildUpgradeProblem({
    sourceMode: 'build',
    weaponSet: 1,
    sourceMask: { equipment: true, tree: true, jewel: false },
    build: buildData,
    goals: [{ metricKey: spellDamage, mode: 'absolute', target: 150 }],
  }, remapCatalog);
  const jewelPos = probNoJewel.positions.find(p => p.positionId === 'Jewel 9001');
  assert.equal(jewelPos.locked, true);
  assert.equal(jewelPos.lockReason, 'source_excluded');
  assert.equal(probNoJewel.baselineValues[spellDamage], 90); // 30 tree + 60 wand (jewel excluded!)
});

test('Legality checks: ilvl, exclusive families, jewel 2/2 limit, roll bounds, sharedRollGroup, worst-case threshold & unverified synthetic mods', () => {
  // 1. ilvl too low
  const lowIlvl = evaluateCandidateLegality({
    itemLevel: 70,
    rarity: 'RARE',
    affixes: [{ affixType: 'prefix', pool: 'normal', modId: 'SpellDamage9', families: ['WeaponCasterDamagePrefix'], ilvlReq: 80, template: '(105-119)% increased Spell Damage', rollRanges: [[105, 119]], rollValues: [110] }],
  });
  assert.equal(lowIlvl.status, 'illegal');
  assert.ok(lowIlvl.issues.some(i => i.code === 'ilvl_too_low'));

  // 2. Mutually exclusive families on same item
  const excl = evaluateCandidateLegality({
    itemLevel: 82,
    rarity: 'RARE',
    affixes: [
      { affixType: 'prefix', pool: 'normal', modId: 'SpellA', families: ['WeaponCasterDamagePrefix'], ilvlReq: 80, template: '(105-119)% increased Spell Damage', rollRanges: [[105, 119]], rollValues: [110] },
      { affixType: 'prefix', pool: 'normal', modId: 'SpellB', families: ['WeaponCasterDamagePrefix'], ilvlReq: 60, template: '(60-79)% increased Spell Damage', rollRanges: [[60, 79]], rollValues: [70] },
    ],
  });
  assert.equal(excl.status, 'illegal');
  assert.ok(excl.issues.some(i => i.code === 'mutually_exclusive_family'));

  // 3. Rare Jewel > 2 prefixes or > 2 suffixes rejected
  const overJewel = evaluateCandidateLegality({
    itemLevel: 75,
    rarity: 'RARE',
    affixes: [
      { affixType: 'prefix', pool: 'normal', modId: 'P1', families: ['F1'], ilvlReq: 1, lines: ['10% increased Spell Damage'] },
      { affixType: 'prefix', pool: 'normal', modId: 'P2', families: ['F2'], ilvlReq: 1, lines: ['10% increased Fire Damage'] },
      { affixType: 'prefix', pool: 'normal', modId: 'P3', families: ['F3'], ilvlReq: 1, lines: ['10% increased Cold Damage'] },
    ],
  }, { positionKind: 'jewel' });
  assert.equal(overJewel.status, 'illegal');
  assert.ok(overJewel.issues.some(i => i.code === 'prefix_limit_exceeded'));

  // 4. Roll out of bounds & sharedRollGroup mismatch
  const badRoll = evaluateCandidateLegality({
    itemLevel: 82,
    rarity: 'RARE',
    affixes: [{ affixType: 'prefix', pool: 'normal', modId: 'M1', families: ['F1'], ilvlReq: 80, template: '+(10-20) to maximum Life', rollRanges: [[10, 20]], rollValues: [25] }],
  });
  assert.equal(badRoll.status, 'illegal');
  assert.ok(badRoll.issues.some(i => i.code === 'roll_out_of_bounds'));

  const badShared = evaluateCandidateLegality({
    itemLevel: 80,
    rarity: 'RARE',
    affixes: [{
      affixType: 'prefix',
      pool: 'normal',
      modId: 'Shared1',
      families: ['FS'],
      ilvlReq: 50,
      sharedRollGroup: 'sg1',
      templates: ['+(10-20) to Strength', '+(10-20) to Intelligence'],
      rollRanges: [[10, 20], [10, 20]],
      rollValues: [20, 10], // incompatible shared roll percentages (100% vs 0%)
    }],
  });
  assert.equal(badShared.status, 'illegal');
  assert.ok(badShared.issues.some(i => i.code === 'shared_roll_mismatch'));

  // 5. Witness passes max roll (requiresMaxRoll: true) vs purchase threshold too loose -> fails feasibility in validator!
  const catWithThresholds = buildUpgradeCatalog({
    byPosition: {
      W: {
        positionKind: 'equipment',
        candidates: [{
          candidateId: 'wand-threshold',
          rarity: 'RARE',
          baseName: 'Siphoning Wand',
          slug: 'Wands',
          itemLevel: 82,
          affixes: [{
            affixType: 'prefix',
            pool: 'normal',
            modId: 'Spell9',
            affixLinkKey: 'Wands|explicit|Spell9',
            families: ['WeaponCasterDamagePrefix'],
            ilvlReq: 80,
            template: '(105-119)% increased Spell Damage',
            rollRanges: [[105, 119]],
            rollValues: [119], // witness hits max roll 119!
            rollThresholds: [{ min: 105, max: 119 }], // buyer min 105 only gives 30+105+10=145 < 150 goal!
            tradeStatIds: ['explicit.stat_2974417149'],
          }],
        }],
      },
    },
  });
  // Witness is max roll (119), while relaxed purchase threshold (105..119) does NOT require max roll per Section 6.3
  assert.equal(catWithThresholds.byPosition.W.candidates[1].legality.requiresWitnessMaxRoll, true);
  assert.equal(catWithThresholds.byPosition.W.candidates[1].legality.requiresMaxRoll, false);
  const probThresh = buildUpgradeProblem({
    sourceMode: 'manual',
    baselineMode: 'fixed_plus_positions',
    fixedContributions: { [fixture.metricKeys.spellDamage]: 40 },
    positions: [fixture.positions[0]],
    goals: [{ metricKey: fixture.metricKeys.spellDamage, mode: 'absolute', target: 155 }],
  }, catWithThresholds);
  const resThresh = validateUpgradePlan(probThresh, catWithThresholds, {
    schemaVersion: UPGRADE_PROPOSAL_SCHEMA_VERSION,
    problemId: probThresh.problemId,
    revision: probThresh.revision,
    catalogRevision: catWithThresholds.catalogRevision,
    plans: [{ planId: 'too-loose-threshold', replacements: [{ positionId: 'W', candidateId: 'wand-threshold' }] }],
  });
  // Witness after = 40+119 = 159, but worstCaseAfter = 40+105 = 145 -> shortfall 10, infeasible!
  assert.equal(resThresh.results[0].feasibility, 'infeasible');
  assert.equal(metricVal(resThresh.results[0], fixture.metricKeys.spellDamage).after, 159);
  assert.equal(metricVal(resThresh.results[0], fixture.metricKeys.spellDamage).worstCaseAfter, 145);
  assert.equal(metricVal(resThresh.results[0], fixture.metricKeys.spellDamage).shortfall, 10);

  // 6. Synthetic modId / unknown pool -> unverified, NEVER returns feasible!
  const unverifiedCat = buildUpgradeCatalog({
    byPosition: {
      W: {
        positionKind: 'equipment',
        candidates: [{
          candidateId: 'wand-synth',
          rarity: 'RARE',
          itemLevel: 82,
          affixes: [{
            affixType: 'prefix',
            pool: 'unknown',
            syntheticModId: true,
            modId: 'Synth99',
            ilvlReq: 80,
            template: '120% increased Spell Damage',
            rollRanges: [[120, 120]],
            rollValues: [120],
          }],
        }],
      },
    },
  });
  assert.equal(unverifiedCat.byPosition.W.candidates[1].legality.status, 'unverified');
  const probUnv = buildUpgradeProblem({
    sourceMode: 'manual',
    baselineMode: 'fixed_plus_positions',
    fixedContributions: { [fixture.metricKeys.spellDamage]: 30 },
    positions: [fixture.positions[0]],
    goals: [{ metricKey: fixture.metricKeys.spellDamage, mode: 'absolute', target: 140 }],
  }, unverifiedCat);
  const resUnv = validateUpgradePlan(probUnv, unverifiedCat, {
    schemaVersion: UPGRADE_PROPOSAL_SCHEMA_VERSION,
    problemId: probUnv.problemId,
    revision: probUnv.revision,
    catalogRevision: unverifiedCat.catalogRevision,
    plans: [{ planId: 'unverified-plan', replacements: [{ positionId: 'W', candidateId: 'wand-synth' }] }],
  });
  assert.equal(resUnv.results[0].feasibility, 'incomplete_data');
});

test('Structural & constraint edge cases: 2H offhand displacement, duplicate instanceId, affixLocks, decimals, lower_is_better & incomplete tree', () => {
  const { spellDamage, fireResist, coldResist, lightningResist, life } = fixture.metricKeys;

  // 1. Two-handed weapon occupies [W1, W2] -> displaces W2, counts 2 changed positions, subtracts W2 contributions, rejected if W2 locked
  const twoHandCatalog = buildUpgradeCatalog({
    byPosition: {
      W1: {
        positionKind: 'equipment',
        candidates: [{
          candidateId: 'staff-2h',
          occupies: ['W1', 'W2'],
          rarity: 'RARE',
          baseName: 'Voltaic Staff',
          slug: 'Staves',
          itemLevel: 82,
          affixes: [{
            affixType: 'prefix',
            pool: 'normal',
            modId: 'StaffSpell1',
            affixLinkKey: 'Staves|explicit|StaffSpell1',
            families: ['WeaponCasterDamagePrefix'],
            ilvlReq: 80,
            template: '(209-238)% increased Spell Damage',
            rollRanges: [[209, 238]],
            rollValues: [220],
            tradeStatIds: ['explicit.stat_2974417149'],
          }],
        }],
      },
      W2: {
        positionKind: 'equipment',
        candidates: [{
          candidateId: 'focus-shared-ent',
          instanceId: 'physical-ring-99', // shares instanceId with R1 below to test duplicate entity check
          rarity: 'RARE',
          baseName: 'Focus',
          slug: 'Foci',
          itemLevel: 80,
          contributions: { [spellDamage]: 80 },
        }],
      },
      R1: {
        positionKind: 'equipment',
        candidates: [{
          candidateId: 'ring-shared-ent',
          instanceId: 'physical-ring-99',
          rarity: 'RARE',
          baseName: 'Ring',
          slug: 'Rings',
          itemLevel: 80,
          contributions: { [fireResist]: 40 },
        }],
      },
    },
  });

  const basePositions2H = [
    { positionId: 'W1', positionKind: 'equipment', currentItem: { candidateId: 'keep:W1', contributions: { [spellDamage]: 60 } } },
    { positionId: 'W2', positionKind: 'equipment', currentItem: { candidateId: 'keep:W2', contributions: { [spellDamage]: 70, [life]: 50 } } },
    { positionId: 'R1', positionKind: 'equipment', currentItem: { candidateId: 'keep:R1', contributions: {} } },
  ];

  const prob2HUnlocked = buildUpgradeProblem({
    sourceMode: 'manual',
    baselineMode: 'fixed_plus_positions',
    fixedContributions: {},
    positions: basePositions2H,
    goals: [{ metricKey: spellDamage, mode: 'absolute', target: 200 }],
    allowLossKeys: [life],
  }, twoHandCatalog);
  const res2H = validateUpgradePlan(prob2HUnlocked, twoHandCatalog, {
    schemaVersion: UPGRADE_PROPOSAL_SCHEMA_VERSION,
    problemId: prob2HUnlocked.problemId,
    revision: prob2HUnlocked.revision,
    catalogRevision: twoHandCatalog.catalogRevision,
    plans: [
      { planId: 'equip-staff', replacements: [{ positionId: 'W1', candidateId: 'staff-2h' }] },
      {
        planId: 'dup-physical-item',
        replacements: [
          { positionId: 'W2', candidateId: 'focus-shared-ent' },
          { positionId: 'R1', candidateId: 'ring-shared-ent' },
        ],
      },
    ],
  });
  // Partial batch verification: equip-staff valid & feasible even though dup-physical-item is rejected in same proposal!
  assert.equal(res2H.results[0].valid, true);
  assert.equal(res2H.results[0].feasibility, 'feasible');
  assert.equal(res2H.results[0].changedPositionCount, 2); // Both W1 and displaced W2 count!
  assert.equal(metricVal(res2H.results[0], spellDamage).after, 220);
  assert.equal(metricVal(res2H.results[0], life).after, 0);
  assert.equal(res2H.results[1].valid, false);
  assert.ok(res2H.results[1].errors.some(e => e.includes('physical-ring-99')));

  // When W2 is locked, 2H staff displacing W2 is rejected
  const prob2HLocked = buildUpgradeProblem({
    sourceMode: 'manual',
    baselineMode: 'fixed_plus_positions',
    fixedContributions: {},
    positions: basePositions2H,
    lockedPositionIds: ['W2'],
    goals: [{ metricKey: spellDamage, mode: 'absolute', target: 200 }],
  }, twoHandCatalog);
  const res2HLocked = validateUpgradePlan(prob2HLocked, twoHandCatalog, {
    schemaVersion: UPGRADE_PROPOSAL_SCHEMA_VERSION,
    problemId: prob2HLocked.problemId,
    revision: prob2HLocked.revision,
    catalogRevision: twoHandCatalog.catalogRevision,
    plans: [{ planId: 'staff-hits-lock', replacements: [{ positionId: 'W1', candidateId: 'staff-2h' }] }],
  });
  assert.equal(res2HLocked.results[0].valid, false);
  assert.ok(res2HLocked.results[0].errors.some(e => e.includes('W2')));

  // 2. Per-item affixLocks (family_or_metric allows higher tier, exact_id locks specific modId) + tradeReadiness preservation
  const lockCat = buildUpgradeCatalog({
    byPosition: {
      W: {
        positionKind: 'equipment',
        candidates: [{
          candidateId: 'wand-t1-diff-id',
          rarity: 'RARE',
          itemLevel: 82,
          affixes: [{
            affixType: 'prefix',
            pool: 'normal',
            modId: 'SpellDamage10',
            affixLinkKey: 'Wands|explicit|SpellDamage10',
            families: ['WeaponCasterDamagePrefix'],
            ilvlReq: 82,
            template: '130% increased Spell Damage',
            rollRanges: [[130, 130]],
            rollValues: [130],
            // No tradeStatIds on purpose -> tradeReadiness should be 'unmapped' while legality stays 'verified'!
          }],
        }],
      },
    },
  });
  const probFamLock = buildUpgradeProblem({
    sourceMode: 'manual',
    baselineMode: 'fixed_plus_positions',
    fixedContributions: {},
    positions: [fixture.positions[0]],
    goals: [{ metricKey: spellDamage, mode: 'absolute', target: 120 }],
    affixLocks: [{ positionId: 'W', matchMode: 'family_or_metric', families: ['WeaponCasterDamagePrefix'], metricKey: spellDamage, minValue: 100 }],
  }, lockCat);
  const resFamLock = validateUpgradePlan(probFamLock, lockCat, {
    schemaVersion: UPGRADE_PROPOSAL_SCHEMA_VERSION,
    problemId: probFamLock.problemId,
    revision: probFamLock.revision,
    catalogRevision: lockCat.catalogRevision,
    plans: [{ planId: 'fam-upgrade', replacements: [{ positionId: 'W', candidateId: 'wand-t1-diff-id' }] }],
  });
  assert.equal(resFamLock.results[0].feasibility, 'feasible');
  assert.equal(resFamLock.results[0].tradeReadiness.overall, 'unmapped');

  const probIdLock = buildUpgradeProblem({
    sourceMode: 'manual', baselineMode: 'fixed_plus_positions', fixedContributions: {},
    positions: [fixture.positions[0]],
    goals: [{ metricKey: spellDamage, mode: 'absolute', target: 120 }],
    affixLocks: [{ positionId: 'W', modId: 'SpellDamage10' }],
  }, lockCat);
  const resIdLock = validateUpgradePlan(probIdLock, lockCat, {
    schemaVersion: UPGRADE_PROPOSAL_SCHEMA_VERSION,
    problemId: probIdLock.problemId, revision: probIdLock.revision, catalogRevision: lockCat.catalogRevision,
    plans: [{ planId: 'id-match', replacements: [{ positionId: 'W', candidateId: 'wand-t1-diff-id' }] }],
  });
  assert.equal(resIdLock.results[0].affixLocks[0].passed, true);

  const probExactLock = buildUpgradeProblem({
    sourceMode: 'manual',
    baselineMode: 'fixed_plus_positions',
    fixedContributions: {},
    positions: [fixture.positions[0]],
    goals: [{ metricKey: spellDamage, mode: 'absolute', target: 120 }],
    affixLocks: [{ positionId: 'W', matchMode: 'exact_id', modId: 'SpellDamage9', metricKey: spellDamage, minValue: 100 }],
  }, lockCat);
  const resExactLock = validateUpgradePlan(probExactLock, lockCat, {
    schemaVersion: UPGRADE_PROPOSAL_SCHEMA_VERSION,
    problemId: probExactLock.problemId,
    revision: probExactLock.revision,
    catalogRevision: lockCat.catalogRevision,
    plans: [{ planId: 'exact-miss', replacements: [{ positionId: 'W', candidateId: 'wand-t1-diff-id' }] }],
  });
  assert.equal(resExactLock.results[0].feasibility, 'infeasible');
  assert.equal(resExactLock.results[0].affixLocks[0].passed, false);

  // 3. Exact scaled decimal math (0.1 + 0.2 === 0.3) & lower_is_better direction & incomplete tree gate
  assert.equal(fromScaledInt(toScaledInt(0.1) + toScaledInt(0.2)), 0.3);
  assert.equal(inferMetricDirection({ metricKey: 'mod:mana_cost_inc:increased:%:global|perm', kind: 'numeric' }), 'lower_is_better');
  assert.equal(computePlannerShortfall(15, 10, 'lower_is_better'), 5);
  assert.equal(computePlannerShortfall(10, 15, 'lower_is_better'), 0);

  // Mapping-only fingerprint update preserves problem.revision and catalogRevision; forged dynamic template is rejected
  const catMapA = buildUpgradeCatalog({ ...fixture.catalogInput, catalogRevision: undefined, dataFingerprints: { mappingFingerprint: 'map-v1' } });
  const catMapB = buildUpgradeCatalog({ ...fixture.catalogInput, catalogRevision: undefined, dataFingerprints: { mappingFingerprint: 'map-v2' } });
  assert.equal(catMapA.catalogRevision, catMapB.catalogRevision);

  const probDynamic = buildUpgradeProblem({
    sourceMode: 'manual',
    baselineMode: 'fixed_plus_positions',
    fixedContributions: {},
    positions: [fixture.positions[0]],
    goals: [{ metricKey: spellDamage, mode: 'absolute', target: 100 }],
  }, catMapA);
  const forgedDynamic = validateUpgradePlan(probDynamic, catMapA, {
    schemaVersion: UPGRADE_PROPOSAL_SCHEMA_VERSION,
    problemId: probDynamic.problemId,
    revision: probDynamic.revision,
    catalogRevision: catMapA.catalogRevision,
    plans: [{
      planId: 'forged-template',
      replacements: [{ positionId: 'W', template: { slug: 'Wands', itemLevel: 82, affixes: [{ templateId: 'NotInCatalog' }] } }],
    }],
  });
  assert.equal(forgedDynamic.results[0].valid, false);

  // Stale problem revision rejected
  const staleRes = validateUpgradePlan(probDynamic, catMapA, {
    schemaVersion: UPGRADE_PROPOSAL_SCHEMA_VERSION,
    problemId: probDynamic.problemId,
    revision: 'stale-rev-000',
    catalogRevision: catMapA.catalogRevision,
    plans: [],
  });
  assert.equal(staleRes.valid, false);
  assert.ok(staleRes.errors.some(e => e.includes('revision')));

  // Incomplete passive tree blocks build feasible while Tree ON, allows when Tree OFF
  const incBuild = {
    slot: 'guide',
    summary: { gamePatch: '0.5.5', build: { level: 90, treeVersion: '0_5' }, weaponSetState: { activeWeaponSet: 1 } },
    equipment: {
      slots: [{ name: 'Weapon 1', selItemId: 1, shown: true }],
      items: [{ id: 1, rarity: 'RARE', type: 'Wand', baseName: 'Siphoning Wand', affixData: { slug: 'Wands', groups: { implicits: [], prefixes: [{ affixType: 'prefix', text: '60% increased Spell Damage', lines: ['60% increased Spell Damage'] }], suffixes: [], others: [] } } }],
    },
    skills: { groups: [] },
    tree: { versionStamp: { treeVersion: '0_5' }, allocatedNodes: [101], nodes: [] },
  };
  incBuild.modifierLedgers = { 1: buildModifierLedger(incBuild, { weaponSet: 1 }) };
  const incCat = buildUpgradeCatalog({
    byPosition: {
      'Weapon 1': {
        positionKind: 'equipment',
        candidates: [{ candidateId: 'w-110', rarity: 'RARE', itemLevel: 80, affixes: [{ affixType: 'prefix', pool: 'normal', modId: 'S9', families: ['WeaponCasterDamagePrefix'], ilvlReq: 80, template: '(105-119)% increased Spell Damage', rollRanges: [[105, 119]], rollValues: [110], tradeStatIds: ['explicit.stat_1'] }] }],
      },
    },
  });
  const probTreeOn = buildUpgradeProblem({
    sourceMode: 'build',
    weaponSet: 1,
    sourceMask: { equipment: true, tree: true, jewel: true },
    build: incBuild,
    goals: [{ metricKey: spellDamage, mode: 'absolute', target: 110 }],
  }, incCat);
  const resTreeOn = validateUpgradePlan(probTreeOn, incCat, {
    schemaVersion: UPGRADE_PROPOSAL_SCHEMA_VERSION,
    problemId: probTreeOn.problemId,
    revision: probTreeOn.revision,
    catalogRevision: incCat.catalogRevision,
    plans: [{ planId: 'try-tree-on', replacements: [{ positionId: 'Weapon 1', candidateId: 'w-110' }] }],
  });
  assert.equal(resTreeOn.results[0].feasibility, 'incomplete_data');

  const probTreeOff = buildUpgradeProblem({
    sourceMode: 'build',
    weaponSet: 1,
    sourceMask: { equipment: true, tree: false, jewel: true },
    build: incBuild,
    goals: [{ metricKey: spellDamage, mode: 'absolute', target: 110 }],
  }, incCat);
  const resTreeOff = validateUpgradePlan(probTreeOff, incCat, {
    schemaVersion: UPGRADE_PROPOSAL_SCHEMA_VERSION,
    problemId: probTreeOff.problemId,
    revision: probTreeOff.revision,
    catalogRevision: incCat.catalogRevision,
    plans: [{ planId: 'try-tree-off', replacements: [{ positionId: 'Weapon 1', candidateId: 'w-110' }] }],
  });
  assert.equal(resTreeOff.results[0].feasibility, 'feasible');
  assert.deepEqual(TRIPLE_RESIST_KEYS.length, 3);
  assert.deepEqual(normalizeSourceMask(null), { equipment: true, tree: true, jewel: true });
});
test('equipped affix locks preserve every component at the worst permitted roll', () => {
  const positionId = 'Belt';
  const candidate = (candidateId, coldMin) => ({
    candidateId, slotKey: positionId, type: 'Belt', rarity: 'RARE', itemLevel: 80,
    affixes: [{
      pool: 'normal', affixType: 'suffix', families: ['dual-resist'], modId: 'HigherTier',
      templates: ['+(30-60)% to Fire Resistance', '+(20-50)% to Cold Resistance'],
      rollValues: [60, 50], rollRanges: [[30, 60], [20, 50]],
      rollThresholds: [{ min: 40 }, { min: coldMin }],
    }],
  });
  const catalog = buildUpgradeCatalog({ byPosition: {
    [positionId]: { positionKind: 'equipment', candidates: [candidate('lower-cold', 24), candidate('preserved', 25)] },
  } });
  const input = {
    sourceMode: 'manual', defaultGuardExisting: false,
    positions: [{ positionId, currentItem: {
      instanceId: 'item:1', slotKey: positionId, type: 'Belt',
      affixes: [{ modId: 'OldTier', families: ['dual-resist'], lines: ['+35% to Fire Resistance', '+25% to Cold Resistance'], rollValues: [35, 25] }],
    } }],
    affixLocks: [{ positionId, instanceId: 'item:1', affixIndex: 0, preserveCurrent: true, minValue: 1 }],
  };
  const problem = buildUpgradeProblem(input, catalog);
  assert.deepEqual(problem.affixLocks[0].components.map(component => component.minValue), [35, 25]);
  const validated = validateUpgradePlan(problem, catalog, {
    schemaVersion: UPGRADE_PROPOSAL_SCHEMA_VERSION,
    problemId: problem.problemId, revision: problem.revision, catalogRevision: catalog.catalogRevision,
    plans: ['lower-cold', 'preserved'].map(candidateId => ({
      planId: candidateId, replacements: [{ positionId, candidateId }],
    })),
  });
  assert.deepEqual(validated.results.map(result => result.affixLocks[0].passed), [false, true]);
  assert.throws(() => buildUpgradeProblem({ ...input, affixLocks: [{ ...input.affixLocks[0], instanceId: 'old-item' }] }, catalog), /重新选择词缀锁/);
});

test('unparsed item/candidate effects stay displayable without forcing needs_review', () => {
  const positionId = 'Boots';
  const fireKey = TRIPLE_RESIST_KEYS[0];
  const catalog = buildUpgradeCatalog({
    byPosition: {
      [positionId]: {
        positionKind: 'equipment',
        candidates: [{
          candidateId: 'boots-with-unparsed',
          slotKey: positionId,
          type: 'Boots',
          rarity: 'RARE',
          itemLevel: 80,
          affixes: [
            {
              pool: 'normal',
              affixType: 'suffix',
              families: ['FireResistance'],
              modId: 'FireRes8',
              templates: ['+(30-40)% to Fire Resistance'],
              rollValues: [40],
              rollRanges: [[30, 40]],
            },
            {
              pool: 'normal',
              affixType: 'suffix',
              families: ['CustomUnparsed'],
              modId: 'UnparsedFlavor',
              templates: ['Corrupted'],
              rollValues: [],
              rollRanges: [],
            },
          ],
        }],
      },
    },
  });
  const problem = buildUpgradeProblem({
    sourceMode: 'manual',
    baselineMode: 'fixed_plus_positions',
    fixedContributions: { [fireKey]: 25 },
    positions: [{
      positionId,
      slotKey: positionId,
      positionKind: 'equipment',
      currentItem: {
        instanceId: 'boots:1',
        slotKey: positionId,
        type: 'Boots',
        contributions: { [fireKey]: 15 },
        unmodeledEffects: [{
          rowKey: null,
          kind: 'unparsed',
          affixType: 'rune',
          tagKeys: ['rune'],
          lineByLang: { tw: '未解析符文', cn: '未解析符文', en: 'Unparsed Rune Line' },
          text: 'Unparsed Rune Line',
          unparsed: true,
        }],
      },
    }],
    goals: [{ metricKey: fireKey, mode: 'absolute', target: 60 }],
  }, catalog);
  const inspectedCur = problem.positions.find(p => p.positionId === positionId).currentItem;
  assert.ok(inspectedCur.unmodeledEffects.some(e => e.unparsed === true && e.affixType === 'rune'), 'Expected unparsed effect metadata to be preserved');
  assert.equal((problem.confirmRequired ?? []).some(e => e.unparsed === true), false);

  const res = validateUpgradePlan(problem, catalog, {
    schemaVersion: UPGRADE_PROPOSAL_SCHEMA_VERSION,
    problemId: problem.problemId,
    revision: problem.revision,
    catalogRevision: catalog.catalogRevision,
    plans: [{ planId: 'p1', replacements: [{ positionId, candidateId: 'boots-with-unparsed' }] }],
  });
  assert.equal(res.results[0].feasibility, 'feasible');
  assert.equal(res.results[0].mechanismStatus, 'clean');
});

test('item prefix/suffix capacity lines stay excluded from global goals and upgrade plans cleanly', () => {
  const positionId = 'Amulet';
  const metaBuild = {
    summary: { gamePatch: '0.5.5', build: { level: 90 } },
    equipment: {
      slots: [{ name: positionId, label: positionId, selItemId: 201, shown: true }],
      items: [{
        id: 201,
        rarity: 'UNIQUE',
        type: 'Amulet',
        baseName: 'Gold Amulet',
        affixData: {
          slug: 'Amulets',
          groups: {
            implicits: [],
            prefixes: [],
            suffixes: [{
              affixType: 'suffix',
              modId: 'FireRes1',
              lines: ['+25% to Fire Resistance'],
              linesByLang: { en: ['+25% to Fire Resistance'], tw: ['+25% 火焰抗性'], cn: ['+25% 火焰抗性'] },
            }],
            others: [{
              affixType: 'other',
              lines: ['+1 Prefix Modifier allowed', '-1 Suffix Modifier allowed'],
              linesByLang: {
                en: ['+1 Prefix Modifier allowed', '-1 Suffix Modifier allowed'],
                tw: ['允許前綴 +1', '允許後綴-1'],
                cn: ['允许的前缀 +1', '允许的后缀 -1'],
              },
            }],
          },
        },
      }],
    },
  };
  const ledger = buildModifierLedger(metaBuild, { weaponSet: 1 });
  const metaRows = ledger.rows.filter(r => r.scope?.itemMeta === true);
  assert.ok(metaRows.length >= 2);
  for (const r of metaRows) {
    assert.equal(isGlobalAdditiveRow(r), false);
  }
  const cat = buildUpgradeCatalog({
    byPosition: {
      [positionId]: {
        positionKind: 'equipment',
        candidates: [{
          candidateId: 'amulet-clean',
          slotKey: positionId,
          type: 'Amulet',
          rarity: 'RARE',
          itemLevel: 80,
          affixes: [{
            pool: 'normal',
            affixType: 'suffix',
            families: ['FireResistance'],
            modId: 'FR_New',
            templates: ['+(30-45)% to Fire Resistance'],
            rollValues: [45],
            rollRanges: [[30, 45]],
          }],
        }],
      },
    },
  });
  const problem = buildUpgradeProblem({
    sourceMode: 'build',
    weaponSet: 1,
    sourceMask: { equipment: true, tree: false, jewel: true },
    build: metaBuild,
    buildLedger: ledger,
    goals: [{ metricKey: TRIPLE_RESIST_KEYS[0], mode: 'absolute', target: 40 }],
  }, cat);
  for (const r of metaRows) {
    assert.equal(Object.hasOwn(problem.baselineValues, r.rowKey), false, `Expected ${r.rowKey} excluded from baselineValues`);
  }

  // Zero-baseline build metrics should stay 'allow_loss' instead of emitting 0-floor default_preserve guards
  const zeroKey = TRIPLE_RESIST_KEYS[1];
  const zeroLedgerBuild = structuredClone(metaBuild);
  zeroLedgerBuild.equipment.items[0].affixData.groups.suffixes.push({
    affixType: 'suffix',
    modId: 'ZeroCold',
    lines: ['+0% to Cold Resistance'],
    linesByLang: { en: ['+0% to Cold Resistance'], tw: ['+0% 冰冷抗性'], cn: ['+0% 冰冷抗性'] },
  });
  const probWithZero = buildUpgradeProblem({
    sourceMode: 'build',
    weaponSet: 1,
    sourceMask: { equipment: true, tree: false, jewel: true },
    build: zeroLedgerBuild,
    buildLedger: buildModifierLedger(zeroLedgerBuild, { weaponSet: 1 }),
    guardOnlyKeys: null,
    goals: [{ metricKey: TRIPLE_RESIST_KEYS[0], mode: 'absolute', target: 40 }],
  }, cat);
  assert.equal(probWithZero.guards.some(g => g.metricKey === zeroKey), false);
  assert.equal(probWithZero.metrics.find(m => m.metricKey === zeroKey)?.policy, 'allow_loss');
  const res = validateUpgradePlan(problem, cat, {
    schemaVersion: UPGRADE_PROPOSAL_SCHEMA_VERSION,
    problemId: problem.problemId,
    revision: problem.revision,
    catalogRevision: cat.catalogRevision,
    plans: [{ planId: 'p1', replacements: [{ positionId, candidateId: 'amulet-clean' }] }],
  });
  assert.equal(res.results[0].feasibility, 'feasible');
  assert.notEqual(res.results[0].mechanismStatus, 'needs_review');
});
