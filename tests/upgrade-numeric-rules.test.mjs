import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import test from 'node:test';
import { buildModifierLedger, parseModifierLine } from '../modifier-ledger.mjs';
import { isPlannerAdditiveRow, plannerRowValue, plannerSourceValue } from '../dist/modifier-projection.js';
import { buildUpgradeCatalog, buildUpgradeProblem, evaluateCandidateLegality, inferMetricDirection, listPlannerMetrics } from '../upgrade-planner.mjs';
import { buildRealPositionCatalog, summarizePositionPotentials } from '../upgrade-catalog-builder.mjs';
import { enumerateClassAffixes } from '../mod-affixes.mjs';
import { proposeUpgrades, relaxPurchaseThresholds, revalidatePlanThresholds } from '../upgrade-solver.mjs';
import { buildTradeDraftForPlanPosition } from '../upgrade-trade-bridge.mjs';

const ROOT = resolve(process.cwd());
const DAMAGE = 'mod:adds physical damage to attacks:range:flat:global|perm';
const rowKey = line => parseModifierLine(line).rowKey;
const makeBuild = entries => {
  const build = {
    summary: { coreStats: {}, build: { level: 95 } },
    equipment: {
      slots: entries.map(([name], index) => ({ name, selItemId: index + 1, shown: true, ...(/^Jewel/.test(name) ? { isJewel: true, nodeId: index + 1 } : {}) })),
      items: entries.map(([, mods, type = 'Ring'], index) => ({ id: index + 1, rarity: 'RARE', type, mods })),
    },
  };
  build.modifierLedger = buildModifierLedger(build, { side: 'current', weaponSet: 1 });
  return build;
};

test('conditional, local and coefficient modifiers retain independent numeric planning scopes', () => {
  const lines = [
    '22% increased Chill Duration on Enemies',
    '13% increased Magnitude of Damaging Ailments you inflict with Critical Hits',
    '10% increased Area of Effect of Curses',
    '24% increased Presence Area of Effect',
    'Recover 2% of maximum Mana on Kill',
    'Recover 3% of maximum Mana on Hit',
    'Grants 4 Life per Enemy Hit',
    'Recover 5 Life when you Block',
    'Gain additional Ailment Threshold equal to 12% of maximum Energy Shield',
    '20% increased Damage while you have at least 10 Rage',
    '5% increased Damage per 10 Strength',
    'Recover 10 Life every 4 seconds',
  ];
  const build = makeBuild([['Ring 1', lines], ['Helmet', ['+50 to Armour', '80% increased Armour'], 'Helmet']]);
  const problem = buildUpgradeProblem({ sourceMode: 'build', build, sourceMask: { tree: false }, goals: [] });
  for (const line of lines) {
    const row = parseModifierLine(line);
    assert.equal(row.kind, 'numeric', line);
    assert.equal(inferMetricDirection(row), 'higher_is_better', line);
    assert.equal(problem.baselineValues[row.rowKey], row.value, line);
    assert.ok(problem.guards.some(guard => guard.metricKey === row.rowKey), line);
    assert.ok(listPlannerMetrics({ curLedger: build.modifierLedger }, { query: row.rowKey, limit: 150 }).some(metric => metric.metricKey === row.rowKey));
  }
  assert.notEqual(rowKey(lines[4]), rowKey(lines[5]));
  assert.notEqual(rowKey(lines[9]), rowKey('20% increased Damage while you have at least 20 Rage'));
  assert.notEqual(rowKey(lines[10]), rowKey('5% increased Damage per 20 Strength'));
  assert.notEqual(rowKey(lines[11]), rowKey('Recover 10 Life every 8 seconds'));
  assert.equal(problem.positions[0].currentItem.unmodeledEffects.length, 0);
  const local = problem.metrics.filter(metric => metric.scope?.locality === 'local_armour');
  assert.equal(local.length, 2);
  assert.ok(local.every(metric => metric.direction === 'higher_is_better'));
  const hidden = buildUpgradeProblem({ sourceMode: 'build', build, sourceMask: { equipment: false, tree: false }, goals: [] });
  assert.equal(hidden.baselineValues[rowKey(lines[4])], undefined);
});

test('damage range uses the lower endpoint for baseline, goals, locks and worst-case revalidation', () => {
  const build = makeBuild([['Ring 1', ['Adds 60 to 70 Physical Damage to Attacks']], ['Ring 2', ['Adds 40 to 50 Physical Damage to Attacks']]]);
  const problem = buildUpgradeProblem({ sourceMode: 'build', build, sourceMask: { tree: false }, goals: [{ metricKey: DAMAGE, mode: 'delta', delta: 10 }] });
  assert.equal(problem.baselineValues[DAMAGE], 100);
  assert.equal(problem.goals[0].targetValue, 110);
  assert.equal(problem.metrics.find(metric => metric.metricKey === DAMAGE).valueBasis, 'range_minimum');
  assert.equal(problem.positions[0].currentItem.contributions[DAMAGE], 60);
  const damageRow = build.modifierLedger.rows.find(row => row.rowKey === DAMAGE);
  assert.equal(plannerRowValue(damageRow), 100);
  assert.equal(plannerSourceValue(damageRow, damageRow.groups.equipment.sources[0]), 60);

  const affix = { modId: 'test-damage', pool: 'normal', affixType: 'prefix', tier: 1,
    lines: ['Adds (90-120) to (120-300) Physical Damage to Attacks'], rollRanges: [[90, 120], [120, 300]], rollValues: [120, 300] };
  const catalog = buildUpgradeCatalog({ byPosition: { R: { candidates: [{ candidateId: 'damage', rarity: 'RARE', affixes: [affix] }] } } });
  const manual = buildUpgradeProblem({ sourceMode: 'manual', baselineMode: 'fixed_plus_positions', guardOnlyKeys: [],
    positions: [{ positionId: 'R', currentItem: { contributions: { [DAMAGE]: 100 } } }],
    goals: [{ metricKey: DAMAGE, mode: 'absolute', target: 110 }] }, catalog);
  const relaxed = relaxPurchaseThresholds(manual, catalog, null, [{ positionId: 'R', candidateId: 'damage' }]);
  assert.equal(relaxed.validated.valid, true);
  assert.equal(relaxed.validated.metrics.find(metric => metric.metricKey === DAMAGE).worstCaseAfter, 110);
  assert.equal(relaxed.relaxedThresholdsByPos.R[0][0].min, 110);
  assert.equal(relaxed.relaxedThresholdsByPos.R[0][1].min, 120);
  const invalid = revalidatePlanThresholds(manual, catalog, [{ positionId: 'R', candidateId: 'damage' }],
    { R: { 0: [{ min: 90 }, { min: 300 }] } }, { R: [0] });
  assert.equal(invalid.validated.feasibility, 'infeasible', '90–300 must fail a lower-endpoint goal of 110');
  const overflow = evaluateCandidateLegality({ affixes: [{ ...affix, rollThresholds: [{ min: 121 }, { min: 120 }] }] });
  assert.equal(overflow.legal, false);

  const ref = makeBuild([['Ring 1', ['Adds 110 to 900 Physical Damage to Attacks']]]);
  const referenceGoal = buildUpgradeProblem({ sourceMode: 'build', build, referenceBuild: ref, sourceMask: { tree: false },
    goals: [{ metricKey: DAMAGE, mode: 'match_reference' }] });
  assert.equal(referenceGoal.goals[0].targetValue, 110);
});

test('weapon-local and ally damage ranges survive real catalog generation and slot-isolated potentials', () => {
  const slots = ['Weapon 1', 'Weapon 2'];
  const keys = slots.map(slot => parseModifierLine('Adds 10 to 20 Physical Damage', {}, { slot: { name: slot }, item: { type: 'One Hand Sword' } }).rowKey);
  const problem = buildUpgradeProblem({ sourceMode: 'manual', baselineMode: 'fixed_plus_positions', guardOnlyKeys: [],
    positions: slots.map((slotKey, index) => ({ positionId: slotKey, slotKey, currentItem: { type: 'One Hand Sword', slug: 'One_Hand_Swords', itemLevel: 82, contributions: { [keys[index]]: 10 } } })),
    goals: keys.map(metricKey => ({ metricKey, mode: 'absolute', target: 11 })) });
  const { catalog } = buildRealPositionCatalog(problem, { rootDir: ROOT, maxCandidatesPerPosition: 30, baseMode: 'original_only' });
  for (const [index, slot] of slots.entries()) {
    const candidates = catalog.byPosition[slot].candidates.filter(candidate => !candidate.isKeep);
    assert.ok(candidates.some(candidate => candidate.contributions[keys[index]] >= 11), slot);
    assert.ok(candidates.every(candidate => !candidate.contributions[keys[1 - index]]), slot);
  }
  const potentials = summarizePositionPotentials(problem, { rootDir: ROOT });
  assert.ok(potentials[0].maxNetGainByMetric[keys[0]] > 0);
  assert.ok(potentials[1].maxNetGainByMetric[keys[1]] > 0);
  const ally = parseModifierLine('Allies in your Presence deal 19 to 32 added Attack Physical Damage');
  assert.equal(ally.kind, 'range');
  assert.equal(plannerRowValue(ally), 19);
  assert.equal(ally.scope.conditional, true);
  assert.notEqual(ally.rowKey, DAMAGE);
});

test('conditional goals solve using real Sapphire affixes and damage searches disclose endpoint verification', () => {
  const mana = rowKey('Recover 2% of maximum Mana on Kill');
  const problem = buildUpgradeProblem({ sourceMode: 'manual', baselineMode: 'fixed_plus_positions', guardOnlyKeys: [],
    positions: [{ positionId: 'J', positionKind: 'jewel', currentItem: { type: 'Jewel', slug: 'Sapphire', itemLevel: 82, contributions: { [mana]: 1 } } }],
    goals: [{ metricKey: mana, mode: 'absolute', target: 2 }] });
  const real = buildRealPositionCatalog(problem, { rootDir: ROOT, baseMode: 'original_only' });
  const result = proposeUpgrades(problem, real.catalog);
  assert.ok(result.plans.length);
  assert.ok(result.plans.every(plan => plan.validated.metrics.find(metric => metric.metricKey === mana).worstCaseAfter >= 2));
  const manaTrade = buildTradeDraftForPlanPosition(problem, real.catalog, result.plans[0], 'J', { ctx: { baseRoot: ROOT } });
  assert.ok(manaTrade.draft.stats.some(row => row.statId && row.matchStatus === 'matched'));
  assert.equal(manaTrade.compiled.ready, true);

  const pool = enumerateClassAffixes({ rootDir: ROOT }, { slug: 'Rings', pools: ['normal'], itemLevel: 82 });
  const physical = pool.affixes.find(affix => affix.modId === 'PhysicalDamage_54');
  assert.ok(physical);
  const catalog = buildUpgradeCatalog({ byPosition: { R: { candidates: [{ candidateId: 'ring', slug: 'Rings', baseName: 'Iron Ring', rarity: 'RARE', itemLevel: 82,
    affixes: [{ ...physical, rollValues: [10, 17] }] }] } } });
  const ringProblem = buildUpgradeProblem({ sourceMode: 'manual', baselineMode: 'fixed_plus_positions', guardOnlyKeys: [],
    positions: [{ positionId: 'R', currentItem: { slug: 'Rings', baseName: 'Iron Ring', contributions: { [DAMAGE]: 6 } } }],
    goals: [{ metricKey: DAMAGE, mode: 'absolute', target: 8 }] }, catalog);
  const replacements = [{ positionId: 'R', candidateId: 'ring' }];
  const difficulty = relaxPurchaseThresholds(ringProblem, catalog, null, replacements);
  const trade = buildTradeDraftForPlanPosition(ringProblem, catalog, { replacements, difficulty, validated: difficulty.validated }, 'R', { ctx: { baseRoot: ROOT } });
  assert.equal(trade.readiness, 'broad_review');
  assert.equal(trade.compiled.ready, true);
  assert.equal(trade.draft.stats[0].min, 10, '(8 + 12) / 2 is the broad search floor');
  assert.equal(trade.draft.stats[0].max, null);
  assert.ok(trade.manualReviewItems.some(item => item.code === 'damage_range_components' && item.componentBounds[0].min === 8));
  assert.deepEqual(trade.compiled.feasibilityIssues, []);
  const raisedUpper = buildTradeDraftForPlanPosition(ringProblem, catalog, { replacements, difficulty, validated: difficulty.validated }, 'R', {
    ctx: { baseRoot: ROOT }, thresholdOverrides: { 0: [{ min: 8 }, { min: 17 }] },
  });
  assert.equal(raisedUpper.draft.stats[0].min, 12.5);
  assert.equal(raisedUpper.readiness, 'broad_review');
});

test('three-jewel planning explains independent limits and allocates mana recovery across legal four-affix jewels', () => {
  const mana = rowKey('Recover 2% of maximum Mana on Kill');
  const crit = rowKey('20% increased Critical Damage Bonus');
  const es = rowKey('20% increased maximum Energy Shield');
  const ailment = rowKey('13% increased Magnitude of Damaging Ailments you inflict with Critical Hits');
  const presence = rowKey('24% increased Presence Area of Effect');
  const input = {
    sourceMode: 'manual', baselineMode: 'fixed_plus_positions', guardOnlyKeys: [],
    fixedContributions: { [crit]: 49, [es]: 40 },
    positions: [
      { positionId: 'J1', positionKind: 'jewel', currentItem: { type: 'Jewel', slug: 'Sapphire', baseName: 'Sapphire', itemLevel: 81,
        contributions: { [crit]: 20, [mana]: 2, [presence]: 24 } } },
      { positionId: 'J2', positionKind: 'jewel', currentItem: { type: 'Jewel', slug: 'Sapphire', baseName: 'Sapphire', itemLevel: 81,
        contributions: { [crit]: 19, [es]: 20 } } },
      { positionId: 'J3', positionKind: 'jewel', currentItem: { type: 'Jewel', slug: 'Sapphire', baseName: 'Sapphire', itemLevel: 80,
        contributions: { [crit]: 18, [es]: 20, [ailment]: 13 } } },
    ],
    goals: [{ metricKey: crit, mode: 'absolute', target: 166 }, { metricKey: mana, mode: 'absolute', target: 4 }],
    guards: [{ metricKey: es, floorValue: 80 }, { metricKey: ailment, floorValue: 13 }, { metricKey: presence, floorValue: 24 }],
  };
  const { catalog } = buildRealPositionCatalog(buildUpgradeProblem(input), { rootDir: ROOT, baseMode: 'original_only' });
  const blocked = proposeUpgrades(buildUpgradeProblem(input, catalog), catalog);
  assert.equal(blocked.plans.length, 0);
  const critBound = blocked.requirementBounds.find(bound => bound.metricKey === crit);
  assert.equal(critBound.before, 106);
  assert.equal(critBound.optimisticAfter, 106, 'Equipped legacy rolls exceed the current 18-point jewel cap');
  assert.equal(critBound.shortfallAtOptimistic, 60);
  assert.equal(critBound.minimumChangedPositions, null);
  const manaBound = blocked.requirementBounds.find(bound => bound.metricKey === mana);
  assert.equal(manaBound.maximumSingleContribution, 2);
  assert.equal(manaBound.requiredSelectedContribution, 4);
  assert.equal(manaBound.minimumContributingPositions, 2);
  assert.equal(manaBound.minimumChangedPositions, 1, 'The existing +2 jewel can remain equipped');

  const reachableInput = { ...input, goals: [{ metricKey: crit, mode: 'absolute', target: 104 }, input.goals[1]] };
  const reachable = proposeUpgrades(buildUpgradeProblem(reachableInput, catalog), catalog, { tradeContext: { baseRoot: ROOT }, stopAfterMinK: true });
  assert.ok(reachable.plans.length, 'Legal four-affix jewels can satisfy all five requirements together');
  for (const plan of reachable.plans) {
    for (const [key, target] of [[crit, 104], [mana, 4], [es, 80], [ailment, 13], [presence, 24]]) {
      assert.ok(plan.validated.metrics.find(metric => metric.metricKey === key).worstCaseAfter >= target);
    }
    const finalItems = input.positions.map(position => {
      const replacement = plan.replacements.find(item => item.positionId === position.positionId);
      return replacement ? catalog.byPosition[position.positionId].candidates.find(item => item.candidateId === replacement.candidateId) : position.currentItem;
    });
    assert.ok(finalItems.filter(item => (item.contributions[mana] ?? 0) > 0).length >= 2);
    assert.ok(finalItems.every(item => (item.contributions[mana] ?? 0) <= 2));
  }
});

test('implicit damage templates retain endpoint review and average search thresholds', () => {
  const problem = buildUpgradeProblem({ sourceMode: 'manual', baselineMode: 'fixed_plus_positions', guardOnlyKeys: [],
    positions: [{ positionId: 'R', currentItem: { slug: 'Rings', baseName: 'Iron Ring', itemLevel: 82, contributions: { [DAMAGE]: 6 } } }],
    goals: [{ metricKey: DAMAGE, mode: 'absolute', target: 8 }] });
  const { catalog } = buildRealPositionCatalog(problem, { rootDir: ROOT, baseMode: 'helpful_and_original' });
  const candidate = catalog.byPosition.R.candidates.find(item => item.baseName === 'Kinetic Ring'
    && item.affixes.some(affix => affix.pool === 'base_implicit' && affix.rollValues?.[0] >= 8));
  assert.ok(candidate, 'Real Kinetic Ring implicit can meet the lower-endpoint goal');
  const replacements = [{ positionId: 'R', candidateId: candidate.candidateId }];
  const difficulty = relaxPurchaseThresholds(problem, catalog, null, replacements);
  assert.equal(difficulty.validated.valid, true);
  const trade = buildTradeDraftForPlanPosition(problem, catalog, { replacements, difficulty, validated: difficulty.validated }, 'R', { ctx: { baseRoot: ROOT } });
  const implicit = trade.draft.stats.find(row => row.statId === 'implicit.stat_3032590688');
  assert.match(implicit.textByLang.en, /# to #/);
  assert.equal(implicit.min, 9.5, '(8 + 11) / 2 is the broad search floor');
  assert.equal(implicit.max, null);
  assert.equal(trade.readiness, 'broad_review');
  assert.ok(trade.manualReviewItems.some(item => item.code === 'damage_range_components' && item.componentBounds[0].min === 8));
});

test('all bundled affix classes expose known directions for every supported numeric and damage-range row', t => {
  const db = JSON.parse(gunzipSync(readFileSync(resolve(ROOT, 'l10n/poe2db-mods.json.gz'))));
  let checked = 0;
  for (const [slug, pools] of Object.entries(db.classes)) {
    const walk = value => {
      if (!value || typeof value !== 'object') return;
      if (typeof value.en === 'string') {
        const lines = value.en.replace(/\(([+-]?\d+(?:\.\d+)?)-([+-]?\d+(?:\.\d+)?)\)/g, '$2').split(/\r?\n/);
        for (const line of lines) {
          const parsed = parseModifierLine(line, {}, { slot: { name: 'Weapon 1' }, item: { type: slug } });
          for (const row of (Array.isArray(parsed) ? parsed : [parsed]).filter(isPlannerAdditiveRow)) {
            checked++;
            assert.notEqual(inferMetricDirection(row), 'unknown', `${slug} ${line}`);
            assert.ok(Number.isFinite(plannerRowValue(row)), `${slug} ${line}`);
          }
        }
      }
      for (const [key, child] of Object.entries(value)) if (key !== 'en' && child && typeof child === 'object') walk(child);
    };
    walk(pools);
  }
  assert.ok(checked > 18000);
  t.diagnostic(`Checked ${checked} numeric/range rows across ${Object.keys(db.classes).length} bundled classes`);
});
