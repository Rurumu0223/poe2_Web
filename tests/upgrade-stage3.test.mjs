import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';

import {
  buildUpgradeCatalog,
  buildUpgradeProblem,
  listPlannerMetrics,
} from '../upgrade-planner.mjs';
import { buildRealPositionCatalog, summarizePositionPotentials } from '../upgrade-catalog-builder.mjs';
import { enumerateClassAffixes } from '../mod-affixes.mjs';
import { buildTradeDraftFromItem, compileTradeLink, searchTradeStats } from '../trade-search.mjs';
import { proposeUpgrades, relaxPurchaseThresholds, revalidatePlanThresholds } from '../upgrade-solver.mjs';
import { buildTradeBatchForPlan, buildTradeDraftForPlanPosition } from '../upgrade-trade-bridge.mjs';
import { importTradeWishlistBatch, listTradeWishlist } from '../trade-wishlist.mjs';

const ROOT_DIR = resolve(process.cwd());
const SPELL_KEY = 'mod:spell_damage_inc:increased:%:global|perm';
const CAST_KEY = 'mod:cast_speed_inc:increased:%:global|perm';
const FIRE_KEY = 'stat:FireResist:points:global';
const COLD_KEY = 'stat:ColdResist:points:global';
const LIGHT_KEY = 'stat:LightningResist:points:global';
const RARITY_KEY = 'mod:item_rarity_inc:increased:%:global|perm';

test('review plans preserve rarity at +0 and export one combined official stat floor', () => {
  const pool = enumerateClassAffixes({ rootDir: ROOT_DIR }, { slug: 'Amulets', pools: ['normal'], itemLevel: 82 });
  const affix = modId => {
    const entry = pool.affixes.find(row => row.modId === modId);
    assert.ok(entry);
    return { ...entry, rollValues: entry.rollRanges.map(([, max]) => max) };
  };
  const catalog = buildUpgradeCatalog({ byPosition: { A: { positionKind: 'equipment', candidates: [{
    candidateId: 'review-amulet', rarity: 'RARE', slug: 'Amulets', baseName: 'Gold Amulet', itemLevel: 82,
    affixes: [affix('ItemFoundRarityIncreasePrefix_47'), affix('BaseSpirit_54')],
  }] } } });
  const problem = buildUpgradeProblem({
    sourceMode: 'manual', baselineMode: 'fixed_plus_positions',
    fixedContributions: { [RARITY_KEY]: 78 },
    positions: [{ positionId: 'A', positionKind: 'equipment', currentItem: {
      slug: 'Amulets', baseName: 'Absent Amulet', itemLevel: 82,
      contributions: { [RARITY_KEY]: 16, 'stat:Spirit:flat:global': 50 },
      grantedSkills: [{ name: 'Cast on Critical', level: 18 }],
    } }],
    goals: [], guardOnlyKeys: [RARITY_KEY, 'stat:Spirit:flat:global'],
  }, catalog);
  const replacements = [{ positionId: 'A', candidateId: 'review-amulet' }];
  const relaxed = relaxPurchaseThresholds(problem, catalog, null, replacements);
  assert.equal(relaxed.validated.mechanismStatus, 'needs_review');
  assert.equal(relaxed.validated.feasibility, 'incomplete_data');
  assert.equal(relaxed.validated.metrics.find(row => row.metricKey === RARITY_KEY).worstCaseAfter, 94);
  assert.deepEqual(relaxed.relaxedThresholdsByPos.A[0][0], { min: 16, max: 19 });
  const plan = { replacements, difficulty: relaxed, validated: relaxed.validated };
  const item = buildTradeBatchForPlan(problem, catalog, plan, { ctx: { baseRoot: ROOT_DIR } }).items[0];
  const rarity = item.draft.stats.find(row => row.statId === 'explicit.stat_3917489142');
  assert.equal(rarity.min, 16);
  assert.equal(rarity.max, null);
  assert.equal(rarity.group, 'prefix');
  assert.deepEqual(item.compiled.feasibilityIssues, []);

  const doubleCatalog = buildUpgradeCatalog({ byPosition: { A: { positionKind: 'equipment', candidates: [{
    candidateId: 'double-rarity', rarity: 'RARE', slug: 'Amulets', baseName: 'Gold Amulet', itemLevel: 82,
    affixes: [affix('ItemFoundRarityIncreasePrefix_47'), affix('ItemFoundRarityIncrease_40')],
  }] } } });
  const doublePlan = {
    replacements: [{ positionId: 'A', candidateId: 'double-rarity' }],
    difficulty: { requiredAffixIndexesByPos: { A: [0, 1] }, relaxedThresholdsByPos: { A: { 0: [{ min: 17, max: 19 }], 1: [{ min: 16, max: 18 }] } } },
  };
  const combined = buildTradeBatchForPlan(problem, doubleCatalog, doublePlan, { ctx: { baseRoot: ROOT_DIR } }).items[0];
  assert.equal(combined.draft.stats.length, 1);
  assert.equal(combined.draft.stats[0].min, 33);
  assert.equal(combined.draft.stats[0].max, null);
  assert.deepEqual(combined.compiled.queryPayload.query.stats[0].filters, [{ id: 'explicit.stat_3917489142', value: { min: 33 } }]);
  assert.deepEqual(combined.compiled.feasibilityIssues, []);
  const bounded = buildTradeBatchForPlan(problem, doubleCatalog, {
    ...doublePlan,
    difficulty: { ...doublePlan.difficulty, relaxedThresholdsByPos: { A: { 0: [{ min: 17, max: 18 }], 1: [{ min: 16, max: 18 }] } } },
  }, { ctx: { baseRoot: ROOT_DIR } }).items[0];
  assert.equal(bounded.draft.stats[0].min, 33);
  assert.equal(bounded.draft.stats[0].max, 36);
  const incompleteTree = proposeUpgrades({
    ...problem,
    context: { ...problem.context, sourceMask: { ...problem.context.sourceMask, tree: true }, treeCompleteness: { available: false } },
  }, catalog);
  assert.equal(incompleteTree.plans.length, 0);
  assert.notEqual(incompleteTree.proofs.minChanges, 'proven_infeasible');
});

test('planner rejects beyond-pool purchases before ranking and keeps edited bounds explicit', () => {
  const ctx = { baseRoot: ROOT_DIR };
  const catalog = buildUpgradeCatalog({ byPosition: { R: { positionKind: 'equipment', candidates: [50, 40].map(value => ({
    candidateId: `fire-${value}`, rarity: 'RARE', slug: 'Rings', baseName: 'Iron Ring', itemLevel: 82,
    affixes: [{ affixType: 'suffix', pool: 'normal', modId: `fire-${value}`, template: `+${value}% to Fire Resistance`, rollRanges: [[value, value]], rollValues: [value] }],
  })) } } });
  const problem = buildUpgradeProblem({
    sourceMode: 'manual', baselineMode: 'fixed_plus_positions', fixedContributions: {},
    positions: [{ positionId: 'R', positionKind: 'equipment', currentItem: { slug: 'Rings', baseName: 'Iron Ring', contributions: {} } }],
    goals: [{ metricKey: FIRE_KEY, mode: 'absolute', target: 40 }],
  }, catalog);
  const solved = proposeUpgrades(problem, catalog, { tradeContext: ctx });
  assert.ok(solved.stats.purchaseRejectedCount > 0);
  assert.ok(solved.plans.length);
  assert.ok(solved.plans.every(plan => plan.replacements.every(rep => rep.candidateId === 'fire-40')));
  const crowdedCatalog = buildUpgradeCatalog({ byPosition: { R: { positionKind: 'equipment', candidates: [
    ...Array.from({ length: 49 }, (_, index) => ({ ...catalog.byPosition.R.candidates.find(candidate => candidate.candidateId === 'fire-50'), candidateId: `over-${index}` })),
    catalog.byPosition.R.candidates.find(candidate => candidate.candidateId === 'fire-40'),
  ] } } });
  const crowded = proposeUpgrades(problem, crowdedCatalog, { tradeContext: ctx });
  assert.ok(crowded.plans.some(plan => plan.replacements.some(rep => rep.candidateId === 'fire-40')));
  const rejectedCatalog = buildUpgradeCatalog({ byPosition: { R: { positionKind: 'equipment', candidates: catalog.byPosition.R.candidates.filter(candidate => candidate.candidateId === 'fire-50') } } });
  const rejected = proposeUpgrades(problem, rejectedCatalog, { tradeContext: ctx });
  assert.equal(rejected.plans.length, 0);
  assert.notEqual(rejected.proofs.minChanges, 'proven_infeasible');
  const over = buildTradeBatchForPlan(problem, catalog, {
    replacements: [{ positionId: 'R', candidateId: 'fire-50' }],
    difficulty: { requiredAffixIndexesByPos: { R: [0] } },
  }, { ctx }).items[0];
  assert.equal(over.readiness, 'blocked');
  assert.equal(over.compiled.ready, false);
  assert.equal(over.compiled.tradeUrl, null);
  assert.ok(over.compiled.feasibilityIssues.some(issue => issue.code === 'exceeds_slot_max'));
  const edited = revalidatePlanThresholds(problem, catalog, [{ positionId: 'R', candidateId: 'fire-40' }], { R: { 0: [{ min: 999, max: 999 }] } }, { R: [0] });
  assert.equal(edited.difficulty.relaxedThresholdsByPos.R[0][0].min, 999);
  assert.equal(edited.validated.valid, false);
  const invalid = buildTradeBatchForPlan(problem, catalog, {
    replacements: [{ positionId: 'R', candidateId: 'fire-40' }],
    difficulty: edited.difficulty,
    validated: edited.validated,
  }, { ctx }).items[0];
  assert.equal(invalid.compiled.ready, false);
  assert.equal(invalid.compiled.tradeUrl, null);

  const rarityStat = searchTradeStats(ctx, { query: 'rarity of items found', category: 'accessory.amulet' }).items.find(row => row.id === 'explicit.stat_3917489142');
  assert.equal(rarityStat.tierLadder.maxRoll, 19);
  assert.equal(rarityStat.tierLadder.combinedMaxRoll, 37);
  const draft = buildTradeDraftFromItem({ rarity: 'RARE', type: 'Amulet', baseName: 'Gold Amulet', raw: 'Item Level: 82\nImplicits: 0\n19% increased Rarity of Items found' }, { ctx });
  assert.deepEqual(compileTradeLink(draft, ctx).feasibilityIssues, []);
});

test('purchase validation excludes optional affixes and retains the required base', () => {
  const catalog = buildUpgradeCatalog({ byPosition: {
    R: { positionKind: 'equipment', candidates: [{
      candidateId: 'ruby', rarity: 'RARE', slug: 'Rings', baseName: 'Ruby Ring', itemLevel: 82,
      affixes: [
        { affixType: 'implicit', pool: 'base_implicit', modId: 'ruby-implicit', template: '+(20-30)% to Fire Resistance', rollRanges: [[20, 30]], rollValues: [30] },
        { affixType: 'prefix', pool: 'normal', modId: 'optional-mana', families: ['Mana'], template: '+(10-20) to maximum Mana', rollRanges: [[10, 20]], rollValues: [20] },
        { affixType: 'suffix', pool: 'normal', modId: 'fire-suffix', families: ['FireResistance'], template: '+(41-45)% to Fire Resistance', rollRanges: [[41, 45]], rollValues: [45] },
      ],
    }] },
  } });
  const problem = buildUpgradeProblem({
    sourceMode: 'manual', baselineMode: 'fixed_plus_positions', fixedContributions: { [FIRE_KEY]: 0 },
    positions: [{ positionId: 'R', positionKind: 'equipment', currentItem: { slug: 'Rings', baseName: 'Iron Ring', itemLevel: 82, contributions: { [FIRE_KEY]: 0 } } }],
    goals: [{ metricKey: FIRE_KEY, mode: 'absolute', target: 20 }],
  }, catalog);
  const plan = proposeUpgrades(problem, catalog).plans[0];
  assert.deepEqual(plan.difficulty.requiredAffixIndexesByPos.R, []);
  assert.deepEqual(Object.keys(plan.difficulty.relaxedThresholdsByPos.R), ['0']);
  assert.equal(plan.validated.metrics.find(row => row.metricKey === FIRE_KEY).worstCaseAfter, 20);
  const revalidated = revalidatePlanThresholds(problem, catalog, plan.replacements, plan.difficulty.relaxedThresholdsByPos, plan.difficulty.requiredAffixIndexesByPos);
  assert.equal(revalidated.validated.metrics.find(row => row.metricKey === FIRE_KEY).worstCaseAfter, 20);
  const batch = buildTradeBatchForPlan(problem, catalog, plan, { ctx: { baseRoot: ROOT_DIR }, lang: 'cn' });
  assert.equal(batch.items[0].draft.limitBaseType, true);
  assert.ok(batch.items[0].draft.stats.every(row => row.group === 'implicit'));
  const overrides = { R: { 0: [{ min: 25, max: 30 }] } };
  const raised = revalidatePlanThresholds(problem, catalog, plan.replacements, overrides, plan.difficulty.requiredAffixIndexesByPos);
  assert.equal(raised.validated.metrics.find(row => row.metricKey === FIRE_KEY).worstCaseAfter, 25);
  const raisedPlan = { ...plan, difficulty: raised.difficulty, validated: raised.validated };
  const raisedBatch = buildTradeBatchForPlan(problem, raised.tempCatalog, raisedPlan, { ctx: { baseRoot: ROOT_DIR }, lang: 'cn' });
  const implicit = raisedBatch.items[0].draft.stats.find(row => row.group === 'implicit');
  assert.equal(implicit.min, 25);
  assert.ok(raisedBatch.items[0].compiled.queryPayload.query.stats.some(group => group.filters.some(filter => filter.id === implicit.statId && filter.value?.min === 25)));
  const fresh = buildTradeDraftForPlanPosition(problem, catalog, plan, 'R', { ctx: { baseRoot: ROOT_DIR }, thresholdOverrides: overrides.R });
  assert.equal(fresh.draft.stats.find(row => row.group === 'implicit').min, 25);

  const harder = buildUpgradeProblem({
    sourceMode: 'manual', baselineMode: 'fixed_plus_positions', fixedContributions: { [FIRE_KEY]: 0 },
    positions: [{ positionId: 'R', positionKind: 'equipment', currentItem: { slug: 'Rings', baseName: 'Iron Ring', itemLevel: 82, contributions: { [FIRE_KEY]: 0 } } }],
    goals: [{ metricKey: FIRE_KEY, mode: 'absolute', target: 50 }],
  }, catalog);
  const harderPlan = proposeUpgrades(harder, catalog).plans[0];
  assert.deepEqual(harderPlan.difficulty.requiredAffixIndexesByPos.R, [2]);
  const harderRevalidated = revalidatePlanThresholds(harder, catalog, harderPlan.replacements, harderPlan.difficulty.relaxedThresholdsByPos, harderPlan.difficulty.requiredAffixIndexesByPos);
  const harderBatch = buildTradeBatchForPlan(harder, catalog, { ...harderPlan, difficulty: harderRevalidated.difficulty, validated: harderRevalidated.validated }, { ctx: { baseRoot: ROOT_DIR }, lang: 'cn' });
  const explicit = harderBatch.items[0].draft.stats.find(row => row.origAffixIdx === 2);
  assert.equal(explicit?.group, 'suffix');
  assert.equal(explicit.min, 41);
});

function getFreePort() {
  return new Promise((res, rej) => {
    const srv = createServer();
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      srv.close(err => (err ? rej(err) : res(addr.port)));
    });
    srv.on('error', rej);
  });
}

test('Real-build position extraction populates affixes, grantedSkills, tree-impact lock & sourceMask exclusions', () => {
  const fakeBuild = {
    summary: { build: { level: 95, className: 'Witch' } },
    skills: {
      groups: [
        { index: 1, slot: 'Weapon 1', fromItem: true, displayLabel: 'Sigil of Power' },
      ],
    },
    equipment: {
      slots: [
        { name: 'Weapon 1', selItemId: 10 },
        { name: 'Ring 1', selItemId: 20 },
        { name: 'Ring 3', selItemId: null },
        { name: 'Arm 1', selItemId: null },
        { name: 'Leg 1', selItemId: null },
        { name: 'Jewel 9001', isJewel: true, nodeId: 9001, selItemId: 30, shown: true },
        { name: 'Flask 1', isFlask: true, selItemId: 40 },
      ],
      items: [
        {
          id: 10,
          rarity: 'RARE',
          title: 'Rift Wand',
          baseName: 'Siphoning Wand',
          type: 'Wand',
          affixData: {
            slug: 'Wands',
            itemLevel: 82,
            groups: {
              implicits: [],
              prefixes: [
                { affixType: 'prefix', modId: 'SpellDmg1', tier: 2, tierCount: 9, rangeText: '75-94', lines: ['85% increased Spell Damage'] },
              ],
              suffixes: [],
              others: [],
            },
          },
        },
        {
          id: 20,
          rarity: 'RARE',
          title: 'Chaos Loop',
          baseName: 'Ruby Ring',
          type: 'Ring',
          affixData: {
            itemLevel: 80,
            groups: {
              implicits: [{ affixType: 'implicit', lines: ['+25% to Fire Resistance'] }],
              prefixes: [],
              suffixes: [{ affixType: 'suffix', tier: 1, lines: ['+42% to Fire Resistance'] }],
              others: [],
            },
          },
        },
        {
          id: 30,
          rarity: 'UNIQUE',
          title: 'Time-Lost Sapphire',
          baseName: 'Time-Lost Sapphire',
          type: 'Jewel',
          mods: ['Medium Radius', 'Passives in Radius also grant +3% to Cold Resistance'],
        },
      ],
    },
    modifierLedgers: {
      1: {
        schemaVersion: 'poe2-modifier-ledger/1.0',
        revision: 'build-rev-1',
        context: { side: 'current', weaponSet: 1, treeAvailable: true, missingTreeNodeCount: 0 },
        rows: [
          {
            rowKey: SPELL_KEY,
            kind: 'numeric',
            operation: 'increased',
            unit: '%',
            scope: { locality: 'global', conditional: false },
            groups: {
              equipment: { count: 1, value: 85, sources: [{ side: 'current', slotKey: 'Weapon 1', rawValue: 85, effectiveValue: 85 }] },
              tree: { count: 1, value: 50, sources: [{ side: 'current', nodeId: 101, rawValue: 50, effectiveValue: 50 }] },
              jewel: { count: 0, value: 0, sources: [] },
            },
          },
          {
            rowKey: FIRE_KEY,
            statKey: 'FireResist',
            kind: 'numeric',
            operation: 'points',
            unit: '%',
            scope: { locality: 'global', conditional: false },
            groups: {
              equipment: { count: 1, value: 67, sources: [{ side: 'current', slotKey: 'Ring 1', rawValue: 67, effectiveValue: 67 }] },
              tree: { count: 0, value: 0, sources: [] },
              jewel: { count: 0, value: 0, sources: [] },
            },
          },
        ],
      },
    },
  };

  const prob = buildUpgradeProblem({
    sourceMode: 'build',
    weaponSet: 1,
    build: fakeBuild,
    goals: [{ metricKey: SPELL_KEY, mode: 'absolute', target: 150 }],
  });

  // Flask excluded, 3 positions extracted
  assert.equal(prob.positions.length, 3);
  const wPos = prob.positions.find(p => p.positionId === 'Weapon 1');
  const rPos = prob.positions.find(p => p.positionId === 'Ring 1');
  const jPos = prob.positions.find(p => p.positionId === 'Jewel 9001');

  assert.equal(wPos.currentItem.slug, 'Wands');
  assert.equal(wPos.currentItem.affixes.length, 1);
  assert.equal(wPos.currentItem.affixes[0].modId, 'SpellDmg1');
  assert.deepEqual(wPos.currentItem.grantedSkills, ['Sigil of Power']);
  assert.equal(wPos.currentItem.contributions[SPELL_KEY], 85);

  assert.equal(rPos.currentItem.slug, 'Rings');
  assert.equal(rPos.currentItem.contributions[FIRE_KEY], 67);

  // Radius jewel auto-locked for independent tree recalc
  assert.equal(jPos.currentItem.hasTreeImpact, true);
  assert.equal(jPos.locked, true);
  assert.equal(jPos.lockReason, 'requires_tree_recalc');

  // Disabling equipment in sourceMask locks gear positions and omits equipment from baseline
  const noGearProb = buildUpgradeProblem({
    sourceMode: 'build',
    weaponSet: 1,
    sourceMask: { equipment: false, tree: true, jewel: true },
    build: fakeBuild,
    goals: [{ metricKey: SPELL_KEY, mode: 'absolute', target: 80 }],
  });
  assert.equal(noGearProb.baselineValues[SPELL_KEY], 50);
  assert.equal(noGearProb.baselineScaled[SPELL_KEY], 500000);
  assert.equal(noGearProb.positions.find(p => p.positionId === 'Weapon 1').locked, true);
  assert.equal(noGearProb.positions.find(p => p.positionId === 'Weapon 1').lockReason, 'source_excluded');

  // Range damage is a numeric planning metric using the lower endpoint.
  fakeBuild.modifierLedgers[1].rows.push({
    rowKey: 'mod:adds physical damage to attacks:range:flat:global|perm',
    kind: 'range',
    operation: 'range',
    scope: { locality: 'global', conditional: false },
    groups: {
      equipment: { count: 1, valueMin: 6, valueMax: 12, sources: [{ side: 'current', slotKey: 'Ring 1', valueMin: 6, valueMax: 12, lineByLang: { en: 'Adds 6 to 12 Physical Damage to Attacks' } }] },
      tree: { count: 0, sources: [] },
      jewel: { count: 0, sources: [] },
    },
  });
  const ringWithRangeProb = buildUpgradeProblem({
    sourceMode: 'build',
    weaponSet: 1,
    build: fakeBuild,
    swappablePositionIds: ['Ring 1'],
    goals: [{ metricKey: FIRE_KEY, mode: 'absolute', target: 70 }],
    allowLossKeys: [SPELL_KEY, 'mod:adds physical damage to attacks:range:flat:global|perm'],
  });
  const rangeItem = ringWithRangeProb.positions.find(p => p.positionId === 'Ring 1').currentItem;
  assert.equal(rangeItem.contributions['mod:adds physical damage to attacks:range:flat:global|perm'], 6);
  assert.ok(!rangeItem.mechanisms.some(effect => effect.rowKey?.includes(':range:')));
  const ringCatalog = buildUpgradeCatalog({
    byPosition: {
      'Ring 1': {
        positionKind: 'equipment',
        candidates: [{
          candidateId: 'ring-75-fire',
          rarity: 'RARE',
          baseName: 'Ruby Ring',
          slug: 'Rings',
          itemLevel: 82,
          affixes: [
            { affixType: 'implicit', pool: 'base_implicit', modId: 'implicit:Ruby Ring:0', template: '+(20-30)% to Fire Resistance', lines: ['+(20-30)% to Fire Resistance'], rollRanges: [[20, 30]], rollValues: [30] },
            { affixType: 'suffix', pool: 'normal', modId: 'F45', tier: 1, template: '+(30-45)% to Fire Resistance', lines: ['+(30-45)% to Fire Resistance'], rollRanges: [[30, 45]], rollValues: [45] },
          ],
        }],
      },
    },
  });
  const ringSolved = proposeUpgrades(ringWithRangeProb, ringCatalog);
  assert.equal(ringSolved.plans.length, 1);
  assert.equal(ringSolved.plans[0].validated.mechanismStatus, 'tradeoff_notice');
  assert.equal(ringSolved.plans[0].validated.mechanismChanges.length, 0);
});

test('Unrelated fixed-slot Mana/Armour guards never drown out goal metrics and complete rapidly', () => {
  const manyFixed = {
    'stat:Mana:flat:global': 800,
    'stat:Armour:flat:global': 12000,
    'stat:EnergyShield:flat:global': 9000,
    'stat:Str:flat:global': 100,
    'stat:Dex:flat:global': 100,
    'stat:Int:flat:global': 200,
    [CAST_KEY]: 40,
    [FIRE_KEY]: 60,
  };
  const prob = buildUpgradeProblem({
    sourceMode: 'manual',
    baselineMode: 'fixed_plus_positions',
    fixedContributions: manyFixed,
    positions: [
      { positionId: 'W', slotKey: 'Weapon 1', positionKind: 'equipment', currentItem: { candidateId: 'keep:W', slug: 'Wands', baseName: 'Siphoning Wand', itemLevel: 82, implicitEffects: [{ text: 'Grants Skill: Level (1-20) Power Siphon' }], contributions: { [CAST_KEY]: 20 } } },
      { positionId: 'R', slotKey: 'Ring 1', positionKind: 'equipment', currentItem: { candidateId: 'keep:R', slug: 'Rings', baseName: 'Gold Ring', itemLevel: 82, contributions: { [FIRE_KEY]: 10 } } },
    ],
    goals: [
      { metricKey: CAST_KEY, mode: 'absolute', target: 65 },
      { metricKey: FIRE_KEY, mode: 'absolute', target: 105 },
    ],
    defaultGuardExisting: true,
  });
  const t0 = Date.now();
  const built = buildRealPositionCatalog(prob, { rootDir: ROOT_DIR, dataDir: ROOT_DIR, maxCandidatesPerPosition: 45 });
  const frozen = buildUpgradeProblem({
    sourceMode: 'manual',
    baselineMode: 'fixed_plus_positions',
    fixedContributions: manyFixed,
    positions: prob.positions,
    goals: [
      { metricKey: CAST_KEY, mode: 'absolute', target: 65 },
      { metricKey: FIRE_KEY, mode: 'absolute', target: 105 },
    ],
    defaultGuardExisting: true,
  }, built.catalog);
  const solved = proposeUpgrades(frozen, built.catalog, { catalogTruncated: true, maxPlans: 3 });
  assert.ok((Date.now() - t0) < 2500, `Expected < 2500ms, took ${Date.now() - t0}ms`);
  assert.ok(solved.plans.length >= 1);
  assert.equal(solved.plans[0].validated.feasibility, 'feasible');
});

test('listPlannerMetrics and summarizePositionPotentials resolve trilingual queries & slot improvement potentials', () => {
  const triHits = listPlannerMetrics({}, { query: '三抗' });
  assert.ok(triHits.some(m => m.type === 'tripleResist'));

  const spellHits = listPlannerMetrics({}, { query: '法伤' });
  assert.ok(spellHits.some(m => m.metricKey === SPELL_KEY));

  const prob = buildUpgradeProblem({
    sourceMode: 'manual',
    baselineMode: 'fixed_plus_positions',
    fixedContributions: { [CAST_KEY]: 20, [FIRE_KEY]: 40 },
    positions: [
      { positionId: 'W', slotKey: 'Weapon 1', positionKind: 'equipment', currentItem: { candidateId: 'keep:W', slug: 'Staves', baseName: 'Attuned Staff', itemLevel: 82, implicitEffects: [{ text: 'Grants Skill: Level (1-20) Power Siphon' }], contributions: { [CAST_KEY]: 10 } } },
      { positionId: 'R', slotKey: 'Ring 1', positionKind: 'equipment', currentItem: { candidateId: 'keep:R', slug: 'Rings', baseName: 'Iron Ring', itemLevel: 82, contributions: { [FIRE_KEY]: 10 } } },
    ],
    goals: [{ metricKey: CAST_KEY, mode: 'absolute', target: 45 }],
  });

  const pots = summarizePositionPotentials(prob, { rootDir: ROOT_DIR, dataDir: ROOT_DIR });
  const wPot = pots.find(p => p.positionId === 'W');
  const rPot = pots.find(p => p.positionId === 'R');
  assert.ok(wPot.maxNetGainByMetric[CAST_KEY] > rPot.maxNetGainByMetric[CAST_KEY], 'Staff should offer more cast speed potential than Ring');
});

test('upgrade-trade-bridge emits per-item relaxed thresholds, blocks exact on unmapped/review items, and supports wishlist batch dedup', async () => {
  // Two identical [20-30] FireRes rings targeting 50 -> balanced relaxation sets each min = 25 (NOT 50 duplicated!)
  const catalog = buildUpgradeCatalog({
    byPosition: {
      R1: {
        positionKind: 'equipment',
        candidates: [{
          candidateId: 'r1-fire',
          rarity: 'RARE',
          baseName: 'Gold Ring',
          slug: 'Rings',
          itemLevel: 80,
          affixes: [{
            affixType: 'suffix',
            pool: 'normal',
            modId: 'FireRes20_30',
            tier: 1,
            tierCount: 8,
            template: '+(20-30)% to Fire Resistance',
            lines: ['+(20-30)% to Fire Resistance'],
            rollRanges: [[20, 30]],
            rollValues: [30],
          }],
        }],
      },
      R2: {
        positionKind: 'equipment',
        candidates: [{
          candidateId: 'r2-fire',
          rarity: 'RARE',
          baseName: 'Iron Ring',
          slug: 'Rings',
          itemLevel: 80,
          affixes: [{
            affixType: 'suffix',
            pool: 'normal',
            modId: 'FireRes20_30_b',
            tier: 2,
            template: '+(20-30)% to Fire Resistance',
            lines: ['+(20-30)% to Fire Resistance'],
            rollRanges: [[20, 30]],
            rollValues: [30],
          }],
        }],
      },
    },
  });

  const prob = buildUpgradeProblem({
    sourceMode: 'manual',
    baselineMode: 'fixed_plus_positions',
    fixedContributions: { [FIRE_KEY]: 0 },
    positions: [
      { positionId: 'R1', slotKey: 'Ring 1', positionKind: 'equipment', currentItem: { candidateId: 'keep:R1', slug: 'Rings', baseName: 'Gold Ring', contributions: {} } },
      { positionId: 'R2', slotKey: 'Ring 2', positionKind: 'equipment', currentItem: { candidateId: 'keep:R2', slug: 'Rings', baseName: 'Iron Ring', contributions: {} } },
    ],
    goals: [{ metricKey: FIRE_KEY, mode: 'absolute', target: 50 }],
  }, catalog);

  const solved = proposeUpgrades(prob, catalog);
  assert.equal(solved.plans.length, 1);
  const plan = solved.plans[0];

  const batch = buildTradeBatchForPlan(prob, catalog, plan, {
    ctx: { baseRoot: ROOT_DIR, dataDir: ROOT_DIR },
    lang: 'cn',
  });
  assert.equal(batch.items.length, 2);

  const itemR1 = batch.items.find(i => i.positionId === 'R1');
  const itemR2 = batch.items.find(i => i.positionId === 'R2');

  // Relaxed threshold per ring is 25, never 50! Both exact Trade2!
  assert.equal(itemR1.draft.stats[0].min, 25);
  assert.equal(itemR2.draft.stats[0].min, 25);
  assert.equal(itemR1.readiness, 'exact');
  assert.equal(itemR2.readiness, 'exact');
  assert.match(itemR1.compiled.tradeUrl, /^https:\/\/www\.pathofexile\.com\/trade2\/search\/poe2\//);

  // Explicit plan with needs_review mechanism -> blocks 'exact' and attaches manualReviewItems
  const mechPlan = {
    planId: 'p-mech-review',
    replacements: [{ positionId: 'R2', candidateId: 'r2-fire' }],
    difficulty: plan.difficulty,
    validated: {
      ...plan.validated,
      mechanismStatus: 'needs_review',
      mechanismChanges: [{ positionId: 'R2', text: 'Keystone CustomEffectActive', reason: 'unknown_dependency', needsReview: true }],
    },
  };
  const mechRes = buildTradeDraftForPlanPosition(prob, catalog, mechPlan, 'R2', {
    ctx: { baseRoot: ROOT_DIR, dataDir: ROOT_DIR },
    lang: 'cn',
  });
  assert.equal(mechRes.readiness, 'broad_review');
  assert.ok(mechRes.manualReviewItems.some(m => m.code === 'mechanism_needs_review'));

  // Test unmapped stat explicitly
  const unmappedCatalog = buildUpgradeCatalog({
    byPosition: {
      R1: {
        positionKind: 'equipment',
        candidates: [{
          candidateId: 'r1-fake-stat',
          rarity: 'RARE',
          baseName: 'Gold Ring',
          slug: 'Rings',
          itemLevel: 80,
          affixes: [{
            affixType: 'prefix',
            pool: 'normal',
            modId: 'FakeUnmappedMod',
            template: '+(20-30)% to Imaginary Nonexistent Trade Stat',
            lines: ['+(20-30)% to Imaginary Nonexistent Trade Stat'],
            rollRanges: [[20, 30]],
            rollValues: [30],
            contributions: { [FIRE_KEY]: 30 },
          }],
        }],
      },
    },
  });
  const unmappedPlan = {
    planId: 'p-unmapped',
    replacements: [{ positionId: 'R1', candidateId: 'r1-fake-stat' }],
    difficulty: { requiredAffixIndexesByPos: { R1: [0] }, relaxedThresholdsByPos: { R1: { 0: [{ min: 25, max: 30 }] } } },
    validated: {
      mechanismStatus: 'clean',
      mechanismChanges: [],
      losses: [],
      positions: [{ positionId: 'R1', changed: true, toCandidateId: 'r1-fake-stat' }],
    },
  };
  const unmappedRes = buildTradeDraftForPlanPosition(prob, unmappedCatalog, unmappedPlan, 'R1', {
    ctx: { baseRoot: ROOT_DIR, dataDir: ROOT_DIR },
    lang: 'cn',
  });
  assert.equal(unmappedRes.readiness, 'unmapped');
  assert.ok(unmappedRes.manualReviewItems.some(m => m.code === 'unmapped_affix'));

  // Test Wishlist batch deduplication in an isolated temp dataDir
  const tempDir = mkdtempSync(join(tmpdir(), 'poe2-stage3-wl-'));
  try {
    const wlCtx = { baseRoot: ROOT_DIR, dataDir: tempDir };
    const firstImport = await importTradeWishlistBatch(wlCtx, {
      mode: 'append',
      sourceTag: 'upgrade-planner',
      allowDropUnresolved: true,
      items: batch.items.map(it => ({
        id: it.candidateId,
        label: it.label,
        dedupeKey: it.dedupeKey,
        planTag: it.planTag,
        note: it.acceptedLossesNote,
        spec: it.draft,
      })),
    });
    assert.equal(firstImport.addedCount, 2);
    assert.equal(firstImport.dedupedCount, 0);
    assert.equal(firstImport.wishlist.count, 2);

    // Repeating same plan updates in place instead of creating duplicates
    const secondImport = await importTradeWishlistBatch(wlCtx, {
      mode: 'append',
      sourceTag: 'upgrade-planner',
      allowDropUnresolved: true,
      items: batch.items.map(it => ({
        id: it.candidateId,
        label: it.label,
        dedupeKey: it.dedupeKey,
        planTag: it.planTag,
        note: 'updated note',
        spec: it.draft,
      })),
    });
    assert.equal(secondImport.addedCount, 0);
    assert.equal(secondImport.dedupedCount, 2);
    assert.equal(secondImport.wishlist.count, 2);
    assert.equal((await listTradeWishlist(wlCtx)).items[0].note, 'updated note');
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test('Live server HTTP endpoints (/api/upgrade/* & wishlist dedup) work end-to-end with manual threshold revalidation', async t => {
  const port = await getFreePort();
  const tempData = mkdtempSync(join(tmpdir(), 'poe2-stage3-srv-'));
  const origin = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, ['server.mjs'], {
    cwd: ROOT_DIR,
    env: {
      ...process.env,
      POB_GUIDE_PORT: String(port),
      POE2_WEB_DATA_DIR: tempData,
      POE2_SKIP_APP_OVERLAY: '1',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  t.after(async () => {
    try { child.kill(); } catch { /* ignore */ }
    await delay(150);
    rmSync(tempData, { recursive: true, force: true });
  });

  // Wait for READY line on stdout
  await new Promise((res, rej) => {
    const timer = setTimeout(() => rej(new Error('Server startup timed out')), 8000);
    let buf = '';
    child.stdout.on('data', chunk => {
      buf += chunk.toString('utf8');
      if (buf.includes('READY ')) {
        clearTimeout(timer);
        res();
      }
    });
    child.on('exit', code => {
      clearTimeout(timer);
      rej(new Error(`Server exited prematurely with code ${code}`));
    });
  });

  const updateIndicatorResponse = await fetch(`${origin}/update-indicator.js`);
  assert.equal(updateIndicatorResponse.status, 200);
  assert.match(updateIndicatorResponse.headers.get('content-type') || '', /javascript/);
  assert.match(await updateIndicatorResponse.text(), /hasAvailableUpdates/);

  const postJson = async (path, body) => {
    const r = await fetch(origin + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: origin },
      body: JSON.stringify(body),
    });
    const json = await r.json();
    return { status: r.status, json };
  };

  const node = { id: 44765, treeVersion: '1_0', name: 'Momentum' };
  const passive = await postJson('/api/trade/draft-passive', { node, mode: 'anoint', league: 'Standard' });
  assert.equal(passive.status, 200);
  assert.equal(passive.json.stats[0].statId, 'enchant.stat_2954116742|44765');

  const craft = (operation, args) => postJson('/api/crafting/' + operation, args);
  const base = { baseName: 'Iron Ring', rarity: 'magic', itemLevel: 82 };
  const draft = await craft('template', { item:base, filter:{ family:'IncreasedLife', limit:1 } });
  assert.equal(draft.status, 200);
  assert.equal(draft.json.planId, undefined);
  const mod = draft.json.options[0];
  const seeded = await craft('start', { item:base, template:[{ id:mod.id, values:mod.ranges.map(r => r[0]) }] });
  assert.equal(seeded.json.item.affixes.length, 1);
  assert.deepEqual(seeded.json.materialTotals, []);
  assert.equal(seeded.json.stepCount, 0);
  const initial = await craft('start', { item: { baseName: 'Iron Ring', rarity: 'magic', itemLevel: 82 } });
  assert.equal(initial.status, 200);
  assert.equal((await craft('resume', { planId: initial.json.planId })).json.snapshotId, initial.json.snapshotId);
  const external = await fetch(origin + '/api/crafting/start', { method: 'POST',
    headers: { Origin: 'https://example.invalid', 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(external.status, 403);
  const req = { ...initial.json, actionId: 'Essence_of_the_Body' };
  assert.equal((await craft('actions', req)).json.directed.total, 30);
  const auxiliaries = await craft('auxiliaries', { ...req, actionId: 'Orb_of_Annulment' });
  assert.equal(auxiliaries.status, 200);
  assert.ok(auxiliaries.json.auxiliaries.length > 0);
  assert.ok(auxiliaries.json.auxiliaries.every(row => row.role === 'auxiliary' && row.status === 'blocked'));
  assert.equal((await craft('start', { item: initial.json.item, relationData: {} })).status, 400);
  assert.equal((await craft('actions', { ...req, registry: {} })).status, 400);
  assert.equal((await craft('preview', { ...req, actionId: 'Omen_of_Light' })).status, 400);
  const targets = await craft('targets', { ...req, operation: 'add', filter: { family:'IncreasedLife' } });
  assert.equal(targets.status, 200);
  const lifeTarget = targets.json.options.find(t => t.ranges[0][0] === 80 && t.ranges[0][1] === 99);
  const byIntent = await craft('actions', { ...req, intent:{operation:'add',targetId:lifeTarget.id}, availableOnly:true });
  assert.ok(byIntent.json.actions.some(a => a.id === req.actionId && a.status === 'available'));
  assert.equal((await craft('actions', { ...req, intent:{operation:'remove', targetId:'missing'} })).status, 400);
  const options = await craft('outcomes', req);
  const id = options.json.options[0].id;
  const goals = await craft('goal', { ...req, goal: { family: 'IncreasedLife', min: 90 } });
  assert.equal(goals.json.actions.find(a => a.id === req.actionId).options[0].id, id);
  req.selection = { adds: [{ id, values: [94] }] };
  req.previewId = (await craft('preview', req)).json.previewId;
  const applied = await craft('apply', req);
  assert.equal(applied.status, 200);
  assert.deepEqual(applied.json.item.affixes[0].values, [94]);
  assert.equal((await craft('apply', req)).status, 409);
  const history = await craft('history', applied.json);
  assert.equal(history.json.frames[1].step.materialUse.id, req.actionId);
  const compare = await craft('compare', { ...applied.json, fromSnapshotId: initial.json.snapshotId,
    toSnapshotId: applied.json.snapshotId });
  assert.deepEqual(compare.json.changes.added[0].values, [94]);
  const undo = await craft('undo', applied.json);
  assert.equal(undo.json.snapshotId, initial.json.snapshotId);
  assert.equal((await craft('redo', undo.json)).json.snapshotId, applied.json.snapshotId);
  assert.equal((await fetch(origin + '/api/crafting/start', { method: 'POST', body: '{}' })).status, 403);

  // 1. Metrics search
  const metricsRes = await fetch(`${origin}/api/upgrade/metrics?q=${encodeURIComponent('法伤')}`);
  assert.equal(metricsRes.status, 200);
  const metricsJson = await metricsRes.json();
  assert.ok(metricsJson.items.some(m => m.metricKey === SPELL_KEY));

  // 2. Manual problem inspect
  const problemInput = {
    sourceMode: 'manual',
    baselineMode: 'fixed_plus_positions',
    fixedContributions: { [CAST_KEY]: 40, [FIRE_KEY]: 60, [COLD_KEY]: 60, [LIGHT_KEY]: 60 },
    positions: [
      { positionId: 'W', slotKey: 'Weapon 1', positionKind: 'equipment', currentItem: { candidateId: 'keep:W', slug: 'Wands', baseName: 'Siphoning Wand', itemLevel: 82, implicitEffects: [{ text: 'Grants Skill: Level (1-20) Power Siphon' }], contributions: { [CAST_KEY]: 10 } } },
      { positionId: 'R', slotKey: 'Ring 1', positionKind: 'equipment', currentItem: { candidateId: 'keep:R', slug: 'Rings', baseName: 'Iron Ring', itemLevel: 82, contributions: { [FIRE_KEY]: 15, [COLD_KEY]: 15, [LIGHT_KEY]: 15 } } },
    ],
    goals: [
      { metricKey: CAST_KEY, mode: 'absolute', target: 65 },
      { type: 'tripleResist', mode: 'absolute', target: 85 },
    ],
  };

  const inspectOut = await postJson('/api/upgrade/inspect', { problemInput });
  assert.equal(inspectOut.status, 200);
  assert.equal(inspectOut.json.problem.baselineValues[CAST_KEY], 50);
  assert.equal(inspectOut.json.positionPotentials.length, 2);

  const invalidGoalOut = await postJson('/api/upgrade/solve', {
    problemInput: { ...problemInput, goals: [{ metricKey: 'stat:Str:flat:global', mode: 'delta', delta: 20 }] },
  });
  assert.equal(invalidGoalOut.status, 400);
  assert.match(invalidGoalOut.json.error, /stat:Str:flat:global.*基线值为未知/);

  // 3. Solve in worker via /api/upgrade/solve
  const solveOut = await postJson('/api/upgrade/solve', {
    requestId: 'api_test_solve_1',
    problemInput,
    catalogOptions: { maxCandidatesPerPosition: 35 },
    catalogTruncated: false,
    searchLimits: { maxPlans: 3, timeoutMs: 5000 },
    realm: 'intl',
    lang: 'cn',
  });
  assert.equal(solveOut.status, 200);
  assert.ok(solveOut.json.cacheKey);
  assert.ok(solveOut.json.solution.plans.length >= 1);
  assert.equal(solveOut.json.solution.proofs.catalogTruncated, true);

  const firstPlan = solveOut.json.solution.plans[0];
  assert.equal(firstPlan.validated.feasibility, 'feasible');

  // 4. Revalidate with lowered threshold on a constrained custom-catalog plan -> turns infeasible immediately!
  const revalSolveOut = await postJson('/api/upgrade/solve', {
    requestId: 'api_test_solve_reval',
    problemInput: {
      sourceMode: 'manual',
      baselineMode: 'fixed_plus_positions',
      fixedContributions: { [CAST_KEY]: 40 },
      positions: [
        { positionId: 'W', slotKey: 'Weapon 1', positionKind: 'equipment', currentItem: { candidateId: 'keep:W', slug: 'Wands', baseName: 'Siphoning Wand', itemLevel: 82, contributions: {} } },
      ],
      goals: [{ metricKey: CAST_KEY, mode: 'absolute', target: 65 }],
    },
    customCatalog: {
      byPosition: {
        W: {
          positionKind: 'equipment',
          candidates: [{
            candidateId: 'w-cast-20-30',
            rarity: 'RARE',
            baseName: 'Siphoning Wand',
            slug: 'Wands',
            itemLevel: 70,
            affixes: [{
              affixType: 'suffix', // Wands roll explicit cast speed only as a suffix.
              pool: 'normal',
              modId: 'Cast_T3',
              tier: 3,
              template: '(20-30)% increased Cast Speed',
              lines: ['(20-30)% increased Cast Speed'],
              rollRanges: [[20, 30]],
              rollValues: [30],
            }],
          }],
        },
      },
    },
    realm: 'intl',
    lang: 'cn',
  });
  assert.equal(revalSolveOut.status, 200);
  assert.ok(revalSolveOut.json.solution.plans.length, 'expected a legal wand cast speed plan');
  const revalPlan = revalSolveOut.json.solution.plans[0];
  assert.equal(revalPlan.validated.feasibility, 'feasible');
  assert.equal(revalPlan.difficulty.relaxedThresholdsByPos.W[0][0].min, 25);

  const revalOut = await postJson('/api/upgrade/revalidate', {
    cacheKey: revalSolveOut.json.cacheKey,
    planId: revalPlan.planId,
    replacements: revalPlan.replacements,
    thresholdOverridesByPos: { W: { 0: [{ min: 21, max: 30 }] } },
    lang: 'cn',
  });
  assert.equal(revalOut.status, 200);
  assert.equal(revalOut.json.validated.feasibility, 'infeasible');
  assert.equal(revalOut.json.tradeBatch.items[0].compiled.ready, false);
  assert.equal(revalOut.json.tradeBatch.items[0].compiled.tradeUrl, null);

  // 5. Trade-draft endpoint + wishlist batch deduplication
  const draftOut = await postJson('/api/upgrade/trade-draft', {
    cacheKey: revalSolveOut.json.cacheKey,
    planId: revalPlan.planId,
    positionId: 'W',
    lang: 'cn',
  });
  assert.equal(draftOut.status, 200);
  assert.equal(draftOut.json.draft.stats[0].min, 25);

  // 6. Cancel API responds cleanly
  const cancelOut = await postJson('/api/upgrade/cancel', { requestId: 'nonexistent_job' });
  assert.equal(cancelOut.status, 200);
  assert.equal(cancelOut.json.ok, true);

  const pending = postJson('/api/upgrade/solve', { requestId: 'cancel_real_catalog', problemInput });
  let cancelled = false;
  for (let attempt = 0; attempt < 20 && !cancelled; attempt++) {
    const response = await postJson('/api/upgrade/cancel', { requestId: 'cancel_real_catalog' });
    cancelled = response.json.cancelled;
    if (!cancelled) await delay(10);
  }
  assert.equal(cancelled, true);
  const cancelledSolve = await pending;
  assert.equal(cancelledSolve.status, 200);
  assert.equal(cancelledSolve.json.cancelled, true);
  assert.equal(cancelledSolve.json.catalogMeta.catalogRevision, null);
});
