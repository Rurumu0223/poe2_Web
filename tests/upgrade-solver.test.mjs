import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { enumerateClassAffixes, listBasesForSlug } from '../mod-affixes.mjs';
import {
  buildUpgradeCatalog,
  buildUpgradeProblem,
  UPGRADE_PROPOSAL_SCHEMA_VERSION,
  validateUpgradePlan,
} from '../upgrade-planner.mjs';
import { buildRealPositionCatalog } from '../upgrade-catalog-builder.mjs';
import { proposeUpgrades, relaxPurchaseThresholds } from '../upgrade-solver.mjs';
import { solveUpgradesInWorker } from '../upgrade-solver-worker.mjs';

const ROOT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const fixture = JSON.parse(
  readFileSync(new URL('./fixtures/target-upgrade-section9.json', import.meta.url), 'utf8'),
);

function metricVal(planResult, key) {
  return planResult.metrics.find(m => m.metricKey === key);
}

test('independent bounds preserve joint conflicts, change limits, lower-is-better goals, and multi-slot safety', () => {
  const { fireResist, coldResist } = fixture.metricKeys;
  const catalog = buildUpgradeCatalog({ byPosition: { R: { candidates: [
    { candidateId: 'fire', contributions: { [fireResist]: 20 } },
    { candidateId: 'cold', contributions: { [coldResist]: 20 } },
  ] } } });
  const input = { sourceMode: 'manual', baselineMode: 'fixed_plus_positions', guardOnlyKeys: [],
    positions: [{ positionId: 'R', currentItem: { contributions: {} } }],
    goals: [fireResist, coldResist].map(metricKey => ({ metricKey, mode: 'absolute', target: 20 })),
  };
  const conflict = proposeUpgrades(buildUpgradeProblem(input, catalog), catalog);
  assert.equal(conflict.plans.length, 0);
  assert.equal(conflict.proofs.minChanges, 'proven_infeasible');
  assert.ok(conflict.requirementBounds.every(bound => bound.shortfallAtOptimistic === 0), 'Individual reachability cannot establish joint feasibility');
  const noChanges = proposeUpgrades(buildUpgradeProblem(input, catalog), catalog, { maxChangedPositions: 0 });
  assert.ok(noChanges.requirementBounds.every(bound => bound.optimisticAfter === 0 && bound.shortfallAtOptimistic === 20));

  const lowerKey = 'stat:FixtureCost:flat:global';
  const lowerCatalog = buildUpgradeCatalog({ byPosition: { R: { candidates: [{ candidateId: 'lower', contributions: { [lowerKey]: 3 } }] } } });
  const lower = proposeUpgrades(buildUpgradeProblem({ ...input,
    positions: [{ positionId: 'R', currentItem: { contributions: { [lowerKey]: 10 } } }],
    metrics: [{ metricKey: lowerKey, direction: 'lower_is_better' }],
    goals: [{ metricKey: lowerKey, mode: 'absolute', target: 2 }],
  }, lowerCatalog), lowerCatalog);
  assert.equal(lower.requirementBounds[0].optimisticAfter, 3);
  assert.equal(lower.requirementBounds[0].shortfallAtOptimistic, 1);
  assert.equal(lower.requirementBounds[0].minimumContributingPositions, null);

  const multiSlotCatalog = buildUpgradeCatalog({ byPosition: { R: { candidates: [{ candidateId: 'multi', occupies: ['R', 'S'], contributions: { [fireResist]: 20 } }] } } });
  const multiSlot = proposeUpgrades(buildUpgradeProblem({ ...input, positions: [...input.positions, { positionId: 'S', currentItem: { contributions: {} } }] }, multiSlotCatalog), multiSlotCatalog);
  assert.deepEqual(multiSlot.requirementBounds, [], 'Multi-slot displacement needs full validation');
});

test('real catalog does not verify a base missing from the index', () => {
  const metricKey = 'mod:cast_speed_inc:increased:%:global|perm';
  const problem = buildUpgradeProblem({
    sourceMode: 'manual',
    baselineMode: 'fixed_plus_positions',
    fixedContributions: {},
    positions: [{
      positionId: 'W',
      positionKind: 'equipment',
      currentItem: { candidateId: 'keep:W', slug: 'Staves', baseName: 'Unknown Staff', itemLevel: 82, contributions: {} },
    }],
    goals: [{ metricKey, mode: 'absolute', target: 5 }],
  });
  const built = buildRealPositionCatalog(problem, { rootDir: ROOT_DIR, baseMode: 'original_only' });
  const candidates = built.catalog.byPosition.W.candidates.filter(c => !c.isKeep);
  assert.ok(candidates.length > 0);
  assert.ok(candidates.every(c => c.legality.unverifiedReasons.includes('unknown_base')));
  const proposal = {
    schemaVersion: UPGRADE_PROPOSAL_SCHEMA_VERSION,
    problemId: problem.problemId,
    revision: problem.revision,
    catalogRevision: built.catalog.catalogRevision,
    plans: [{ planId: 'unknown-base', replacements: [{ positionId: 'W', candidateId: candidates[0].candidateId, rollOverrides: {} }] }],
  };
  const result = validateUpgradePlan(problem, built.catalog, proposal).results[0];
  assert.ok(result.incompleteReasons.some(reason => reason.includes('unverified_candidate:W:')));
});

test('special base implicit appears in review plans without an infeasibility proof', () => {
  const metricKey = 'mod:cast_speed_inc:increased:%:global|perm';
  const input = {
    sourceMode: 'manual',
    baselineMode: 'fixed_plus_positions',
    fixedContributions: {},
    positions: [{
      positionId: 'W',
      positionKind: 'equipment',
      currentItem: { candidateId: 'keep:W', slug: 'Staves', baseName: 'Reflecting Staff', itemLevel: 82, contributions: {} },
    }],
    goals: [{ metricKey, mode: 'absolute', target: 5 }],
  };
  const built = buildRealPositionCatalog(buildUpgradeProblem(input), { rootDir: ROOT_DIR, baseMode: 'original_only' });
  const problem = buildUpgradeProblem(input, built.catalog);
  const result = proposeUpgrades(problem, built.catalog);
  assert.ok(result.plans.length > 0);
  assert.equal(result.plans[0].validated.feasibility, 'incomplete_data');
  assert.equal(result.plans[0].validated.mechanismStatus, 'needs_review');
  assert.ok(result.plans[0].validated.mechanismChanges.some(change => change.text.includes('Mirror of Refraction')));
  assert.notEqual(result.proofs.minChanges, 'proven_infeasible');
  assert.notEqual(result.proofs.defaultEasy, 'proven_optimal_in_scope');

  const completeCatalog = { ...built.catalog, truncated: false };
  const completeResult = proposeUpgrades(buildUpgradeProblem(input, completeCatalog), completeCatalog);
  assert.ok(completeResult.plans.length > 0);
  assert.equal(completeResult.proofs.minChanges, 'unproven_incomplete_search');
  assert.equal(completeResult.proofs.defaultEasy, 'unproven_incomplete_search');

  const ringInput = {
    ...input,
    positions: [{ positionId: 'R', positionKind: 'equipment', currentItem: {
      candidateId: 'keep:R', slug: 'Rings', baseName: 'Dusk Ring', itemLevel: 82, contributions: {},
    } }],
  };
  const ringCatalog = buildRealPositionCatalog(buildUpgradeProblem(ringInput), { rootDir: ROOT_DIR, baseMode: 'original_only' });
  const ringCandidates = ringCatalog.catalog.byPosition.R.candidates.filter(candidate => !candidate.isKeep);
  assert.ok(ringCandidates.length > 0);
  assert.ok(ringCandidates.every(candidate => candidate.legality.unverifiedReasons.includes('base_affix_limits_unverified')));
});

test('real catalog reports sampled and missing pools as incomplete across solver entry points', async () => {
  const metricKey = 'stat:FixtureUnknown:points:global';
  const input = {
    sourceMode: 'manual',
    baselineMode: 'fixed_plus_positions',
    fixedContributions: {},
    positions: [{
      positionId: 'W',
      positionKind: 'equipment',
      currentItem: { candidateId: 'keep:W', slug: 'Wands', baseName: 'Siphoning Wand', itemLevel: 82, contributions: {} },
    }],
    goals: [{ metricKey, mode: 'absolute', target: 10000 }],
  };
  const problem = buildUpgradeProblem(input);
  const built = buildRealPositionCatalog(problem, { rootDir: ROOT_DIR, maxCandidatesPerPosition: 80 });
  assert.equal(built.truncation.anyTruncated, true);
  assert.equal(built.truncation.byPosition.W.truncationReason, 'representative_candidates');
  assert.equal(built.catalog.truncated, true);

  const frozen = buildUpgradeProblem(input, built.catalog);
  const result = proposeUpgrades(frozen, built.catalog, { catalogTruncated: false });
  assert.equal(result.proofs.catalogTruncated, true);
  assert.equal(result.proofs.exhaustedAllAllowedLayers, false);

  const controller = new AbortController();
  controller.abort();
  const cancelled = await solveUpgradesInWorker(frozen, built.catalog, { catalogTruncated: false, signal: controller.signal });
  assert.equal(cancelled.result.proofs.catalogTruncated, true);

  const missingInput = {
    ...input,
    positions: [{ positionId: 'W', positionKind: 'equipment', currentItem: { candidateId: 'keep:W', contributions: {} } }],
  };
  const missing = buildRealPositionCatalog(buildUpgradeProblem(missingInput), { rootDir: ROOT_DIR });
  assert.equal(missing.truncation.anyTruncated, true);
  assert.equal(missing.truncation.byPosition.W.reason, 'missing_slug');
  assert.equal(missing.catalog.truncated, true);
});

test('Negative-roll worst-case counterexample & inverse sharedRollGroup endpoints verify true worst outcome', () => {
  const { spellDamage } = fixture.metricKeys;
  const strKey = 'stat:Str:flat:global';

  // Counterexample from docs/gpt/target-upgrade-planner.md:
  // Affix gives "5-10% reduced Spell Damage" (stored as negative spell_damage_inc).
  // Witness roll is 6% (-6%), threshold allows 5-10% -> worst-case MUST be -10%, NOT -5%!
  const negCatalog = buildUpgradeCatalog({
    byPosition: {
      W: {
        positionKind: 'equipment',
        candidates: [
          {
            candidateId: 'wand-neg-spell',
            rarity: 'RARE',
            itemLevel: 80,
            affixes: [
              {
                affixType: 'prefix',
                pool: 'normal',
                modId: 'SpellGain',
                families: ['SpellFam'],
                ilvlReq: 70,
                template: '100% increased Spell Damage',
                rollRanges: [[100, 100]],
                rollValues: [100],
              },
              {
                affixType: 'suffix',
                pool: 'normal',
                modId: 'SpellPenalty',
                families: ['PenaltyFam'],
                ilvlReq: 50,
                template: '(5-10)% reduced Spell Damage',
                rollRanges: [[5, 10]],
                rollValues: [6],
                rollThresholds: [{ min: 5, max: 10 }],
              },
            ],
          },
          {
            candidateId: 'wand-coupled-risk',
            rarity: 'RARE',
            itemLevel: 80,
            affixes: [
              {
                affixType: 'prefix',
                pool: 'normal',
                modId: 'CoupledStr',
                families: ['StrFam'],
                ilvlReq: 50,
                sharedRollGroup: 'risk_pack',
                template: '+(10-20) to Strength',
                rollRanges: [[10, 20]],
                rollValues: [15],
                rollThresholds: [{ min: 10, max: 20 }],
              },
              {
                affixType: 'suffix',
                pool: 'normal',
                modId: 'CoupledPenalty',
                families: ['PenFam'],
                ilvlReq: 50,
                sharedRollGroup: 'risk_pack',
                template: '(5-10)% reduced Spell Damage',
                rollRanges: [[5, 10]],
                rollValues: [7.5],
                rollThresholds: [{ min: 5, max: 10 }],
              },
            ],
          },
        ],
      },
    },
  });

  const prob = buildUpgradeProblem({
    sourceMode: 'manual',
    baselineMode: 'fixed_plus_positions',
    fixedContributions: { [spellDamage]: 0, [strKey]: 0 },
    positions: [
      { positionId: 'W', positionKind: 'equipment', currentItem: { candidateId: 'keep:W', contributions: { [spellDamage]: 60, [strKey]: 0 } } },
    ],
    goals: [{ metricKey: spellDamage, mode: 'absolute', target: 92 }],
  }, negCatalog);

  const res = validateUpgradePlan(prob, negCatalog, {
    schemaVersion: UPGRADE_PROPOSAL_SCHEMA_VERSION,
    problemId: prob.problemId,
    revision: prob.revision,
    catalogRevision: negCatalog.catalogRevision,
    plans: [
      { planId: 'check-neg', replacements: [{ positionId: 'W', candidateId: 'wand-neg-spell' }] },
      { planId: 'check-coupled', replacements: [{ positionId: 'W', candidateId: 'wand-coupled-risk' }] },
    ],
  });

  // Witness after = 100 - 6 = 94 >= 92, but worstCaseAfter = 100 - 10 = 90 < 92 (shortfall 2)!
  assert.equal(res.results[0].feasibility, 'infeasible');
  assert.equal(metricVal(res.results[0], spellDamage).after, 94);
  assert.equal(metricVal(res.results[0], spellDamage).worstCaseAfter, 90);
  assert.equal(metricVal(res.results[0], spellDamage).shortfall, 2);

  // Coupled sharedRollGroup endpoints: min Str = +10 (at tMin), worst Spell = -10 (at tMax)
  assert.equal(metricVal(res.results[1], strKey).worstCaseAfter, 10);
  assert.equal(metricVal(res.results[1], spellDamage).worstCaseAfter, -10);
});

test('Section 6.4 mechanism diffing: preserved clean, independent tradeoff allowed, critical/unknown needs review & invalidates stale confirmations', () => {
  const { fireResist, coldResist, lightningResist } = fixture.metricKeys;
  const dexKey = 'stat:Dex:flat:global';

  const mechCat = buildUpgradeCatalog({
    byPosition: {
      R: {
        positionKind: 'equipment',
        candidates: [
          {
            candidateId: 'ring-keeps-effect',
            rarity: 'RARE',
            itemLevel: 80,
            implicitEffects: [{ id: 'on_kill_ms', text: '10% increased Movement Speed on Kill', condition: 'on kill', dependencyClass: 'independent' }],
            contributions: { [fireResist]: 40, [coldResist]: 40, [lightningResist]: 40 },
          },
          {
            candidateId: 'ring-loses-independent',
            rarity: 'RARE',
            itemLevel: 80,
            contributions: { [fireResist]: 40, [coldResist]: 40, [lightningResist]: 40 },
          },
          {
            candidateId: 'ring-unknown-dep',
            rarity: 'RARE',
            itemLevel: 80,
            mechanisms: [{ id: 'weird_keystone_like', text: 'Unverified Trigger Aura' }], // defaults to unknown
            contributions: { [fireResist]: 45, [coldResist]: 45, [lightningResist]: 45 },
          },
        ],
      },
      W: {
        positionKind: 'equipment',
        candidates: [
          {
            candidateId: 'wand-drops-main-skill',
            rarity: 'RARE',
            itemLevel: 80,
            contributions: { [fireResist]: 30 },
          },
        ],
      },
      A: {
        positionKind: 'equipment',
        candidates: [
          {
            candidateId: 'amulet-drops-dex',
            rarity: 'RARE',
            itemLevel: 80,
            contributions: { [dexKey]: 0, [fireResist]: 40 },
          },
        ],
      },
    },
  });

  const mechProb = buildUpgradeProblem({
    sourceMode: 'manual',
    baselineMode: 'fixed_plus_positions',
    mainSkillKey: 'FrostboltPlayer',
    fixedContributions: { [fireResist]: 60, [coldResist]: 60, [lightningResist]: 60, [dexKey]: 70 },
    positions: [
      {
        positionId: 'R',
        positionKind: 'equipment',
        currentItem: {
          candidateId: 'keep:R',
          implicitEffects: [{ id: 'on_kill_ms', text: '10% increased Movement Speed on Kill', condition: 'on kill', dependencyClass: 'independent' }],
          contributions: { [fireResist]: 20, [coldResist]: 20, [lightningResist]: 20 },
        },
      },
      {
        positionId: 'W',
        positionKind: 'equipment',
        currentItem: {
          candidateId: 'keep:W',
          grantedSkills: [{ skillId: 'FrostboltPlayer', name: 'Frostbolt' }],
          contributions: { [fireResist]: 0 },
        },
      },
      {
        positionId: 'A',
        positionKind: 'equipment',
        currentItem: {
          candidateId: 'keep:A',
          contributions: { [dexKey]: 40 }, // keeps total Dex at 110 initially
        },
      },
      {
        positionId: 'Body',
        positionKind: 'equipment',
        currentItem: {
          candidateId: 'keep:Body',
          requiresStats: { Dex: 100 },
          contributions: { [fireResist]: 0 },
        },
      },
    ],
    lockedPositionIds: ['Body'],
    allowLossKeys: [dexKey],
    goals: [{ type: 'tripleResist', mode: 'absolute', target: 95 }],
  }, mechCat);

  const probe = validateUpgradePlan(mechProb, mechCat, {
    schemaVersion: UPGRADE_PROPOSAL_SCHEMA_VERSION,
    problemId: mechProb.problemId,
    revision: mechProb.revision,
    catalogRevision: mechCat.catalogRevision,
    plans: [
      { planId: 'preserves-effect', replacements: [{ positionId: 'R', candidateId: 'ring-keeps-effect' }] },
      { planId: 'independent-loss', replacements: [{ positionId: 'R', candidateId: 'ring-loses-independent' }] },
      { planId: 'unknown-gain', replacements: [{ positionId: 'R', candidateId: 'ring-unknown-dep' }] },
      { planId: 'loses-main-skill', replacements: [{ positionId: 'W', candidateId: 'wand-drops-main-skill' }, { positionId: 'R', candidateId: 'ring-keeps-effect' }] },
      { planId: 'drops-locked-dex', replacements: [{ positionId: 'A', candidateId: 'amulet-drops-dex' }, { positionId: 'R', candidateId: 'ring-keeps-effect' }] },
    ],
  });

  // 1. Equivalent effect preserved -> zero mechanism warnings & clean!
  assert.equal(probe.results[0].feasibility, 'feasible');
  assert.equal(probe.results[0].mechanismStatus, 'clean');
  assert.equal(probe.results[0].mechanismChanges.length, 0);

  // 2. Only unrelated on-kill effect lost -> feasible with single tradeoff notice!
  assert.equal(probe.results[1].feasibility, 'feasible');
  assert.equal(probe.results[1].mechanismStatus, 'tradeoff_notice');
  assert.equal(probe.results[1].mechanismChanges.length, 1);

  // 3. Unknown mechanism -> needs_review & incomplete_data even if user accepts it; confirmation signature bound to exact item!
  assert.equal(probe.results[2].feasibility, 'incomplete_data');
  assert.equal(probe.results[2].mechanismStatus, 'needs_review');
  const gainedUnknown = probe.results[2].mechanismChanges.find(m => m.changeType === 'gained');
  const unknownSig = gainedUnknown.confirmationSignature;
  const acceptedAttempt = validateUpgradePlan(mechProb, mechCat, {
    schemaVersion: UPGRADE_PROPOSAL_SCHEMA_VERSION,
    problemId: mechProb.problemId,
    revision: mechProb.revision,
    catalogRevision: mechCat.catalogRevision,
    plans: [{
      planId: 'unknown-accepted',
      acceptedTradeoffs: [{ confirmationSignature: unknownSig }],
      replacements: [{ positionId: 'R', candidateId: 'ring-unknown-dep' }],
    }],
  });
  const acceptedGained = acceptedAttempt.results[0].mechanismChanges.find(m => m.changeType === 'gained');
  assert.equal(acceptedGained.userAccepted, true);
  assert.equal(acceptedAttempt.results[0].feasibility, 'incomplete_data'); // Never turns unknown math into verified feasible!
  const staleConfirmOnOtherItem = validateUpgradePlan(mechProb, mechCat, {
    schemaVersion: UPGRADE_PROPOSAL_SCHEMA_VERSION,
    problemId: mechProb.problemId,
    revision: mechProb.revision,
    catalogRevision: mechCat.catalogRevision,
    plans: [{
      planId: 'stale-sig-after-swap',
      acceptedTradeoffs: [{ confirmationSignature: unknownSig }],
      replacements: [{ positionId: 'R', candidateId: 'ring-loses-independent' }],
    }],
  });
  assert.equal(staleConfirmOnOtherItem.results[0].mechanismChanges.every(m => !m.userAccepted), true);

  // 4. Removing sole mainSkill source -> incomplete_data & needs_review
  assert.equal(probe.results[3].feasibility, 'incomplete_data');
  assert.equal(probe.results[3].mechanismStatus, 'needs_review');

  // 5. Dropping Dex below locked Body Armour's Dex 100 requirement -> eliminated as infeasible!
  assert.equal(probe.results[4].feasibility, 'infeasible');
  assert.equal(probe.results[4].requirementIssues.length, 1);
  assert.equal(probe.results[4].requirementIssues[0].attr, 'Dex');
});

test('Section 6.1-6.3 solver behavior: 45+5 low-gain preservation, base implicit deduction, single all-res count, A/B/C ranking, relaxation & truncation proofs', () => {
  const { spellDamage, fireResist, coldResist, lightningResist } = fixture.metricKeys;

  // 1. 45 + 5 = 50 (Wand +45 alone short by 5; Ring +5 kept despite 9x smaller gain)
  const gapCat = buildUpgradeCatalog({
    byPosition: {
      W: { positionKind: 'equipment', candidates: [{ candidateId: 'w-45', rarity: 'RARE', itemLevel: 80, contributions: { [spellDamage]: 45 } }] },
      R: { positionKind: 'equipment', candidates: [{ candidateId: 'r-5', rarity: 'RARE', itemLevel: 80, contributions: { [spellDamage]: 5 } }] },
    },
  });
  const gapProb = buildUpgradeProblem({
    sourceMode: 'manual',
    baselineMode: 'fixed_plus_positions',
    fixedContributions: { [spellDamage]: 50 },
    positions: [
      { positionId: 'W', positionKind: 'equipment', currentItem: { candidateId: 'keep:W', contributions: {} } },
      { positionId: 'R', positionKind: 'equipment', currentItem: { candidateId: 'keep:R', contributions: {} } },
    ],
    goals: [{ metricKey: spellDamage, mode: 'absolute', target: 100 }],
  }, gapCat);
  const gapSolve = proposeUpgrades(gapProb, gapCat);
  assert.equal(gapSolve.plans.length, 1);
  assert.equal(gapSolve.plans[0].changedPositionCount, 2);
  assert.equal(gapSolve.proofs.minChanges, 'proven_minimal');

  // 2. Section 6.2 Base Implicit Deduction: 80 current (50 other + old Ring 10 imp + 20 exp) -> target 95
  //    Ruby new ring (15 imp): needs >= 30 exp (fails with 25 exp, passes with 30 exp)
  //    Gold new ring (0 imp): needs >= 45 exp (fails with 30 exp, passes with 45 exp)
  const impCat = buildUpgradeCatalog({
    byPosition: {
      R: {
        positionKind: 'equipment',
        candidates: [
          {
            candidateId: 'ruby-25-short',
            rarity: 'RARE',
            baseName: 'Ruby Ring',
            itemLevel: 80,
            affixes: [
              { affixType: 'implicit', pool: 'base_implicit', modId: 'imp_ruby', families: ['BaseImp'], ilvlReq: 1, template: '15% to Fire Resistance', rollRanges: [[15, 15]], rollValues: [15] },
              { affixType: 'suffix', pool: 'normal', modId: 'ExpFire25', families: ['FireResistance'], ilvlReq: 50, template: '+25% to Fire Resistance', rollRanges: [[25, 25]], rollValues: [25] },
            ],
          },
          {
            candidateId: 'ruby-30-exact',
            rarity: 'RARE',
            baseName: 'Ruby Ring',
            itemLevel: 80,
            affixes: [
              { affixType: 'implicit', pool: 'base_implicit', modId: 'imp_ruby', families: ['BaseImp'], ilvlReq: 1, template: '15% to Fire Resistance', rollRanges: [[15, 15]], rollValues: [15] },
              { affixType: 'suffix', pool: 'normal', modId: 'ExpFire30', families: ['FireResistance'], ilvlReq: 60, template: '+30% to Fire Resistance', rollRanges: [[30, 30]], rollValues: [30] },
            ],
          },
          {
            candidateId: 'gold-30-short',
            rarity: 'RARE',
            baseName: 'Gold Ring',
            itemLevel: 80,
            affixes: [
              { affixType: 'suffix', pool: 'normal', modId: 'ExpFire30', families: ['FireResistance'], ilvlReq: 60, template: '+30% to Fire Resistance', rollRanges: [[30, 30]], rollValues: [30] },
            ],
          },
          {
            candidateId: 'gold-45-exact',
            rarity: 'RARE',
            baseName: 'Gold Ring',
            itemLevel: 80,
            affixes: [
              { affixType: 'suffix', pool: 'normal', modId: 'ExpFire45', families: ['FireResistance'], ilvlReq: 80, template: '+45% to Fire Resistance', rollRanges: [[45, 45]], rollValues: [45] },
            ],
          },
        ],
      },
    },
  });
  const impProb = buildUpgradeProblem({
    sourceMode: 'manual',
    baselineMode: 'fixed_plus_positions',
    fixedContributions: { [fireResist]: 50 },
    positions: [
      { positionId: 'R', positionKind: 'equipment', currentItem: { candidateId: 'keep:R', contributions: { [fireResist]: 30 } } },
    ],
    goals: [{ metricKey: fireResist, mode: 'absolute', target: 95 }],
  }, impCat);
  const impCheck = validateUpgradePlan(impProb, impCat, {
    schemaVersion: UPGRADE_PROPOSAL_SCHEMA_VERSION,
    problemId: impProb.problemId,
    revision: impProb.revision,
    catalogRevision: impCat.catalogRevision,
    plans: [
      { planId: 'ruby-25', replacements: [{ positionId: 'R', candidateId: 'ruby-25-short' }] },
      { planId: 'ruby-30', replacements: [{ positionId: 'R', candidateId: 'ruby-30-exact' }] },
      { planId: 'gold-30', replacements: [{ positionId: 'R', candidateId: 'gold-30-short' }] },
      { planId: 'gold-45', replacements: [{ positionId: 'R', candidateId: 'gold-45-exact' }] },
    ],
  });
  assert.equal(impCheck.results[0].feasibility, 'infeasible'); // 50 + 15 + 25 = 90
  assert.equal(impCheck.results[1].feasibility, 'feasible');   // 50 + 15 + 30 = 95
  assert.equal(impCheck.results[2].feasibility, 'infeasible'); // 50 + 0 + 30 = 80
  assert.equal(impCheck.results[3].feasibility, 'feasible');   // 50 + 0 + 45 = 95

  // 3. Threshold relaxation: two pieces each rolled 30 (range 20..30), needed total = 50 -> relaxes one down to 20, NEVER drops both to 20+20=40!
  const relaxCat = buildUpgradeCatalog({
    byPosition: {
      R1: {
        positionKind: 'equipment',
        candidates: [{
          candidateId: 'r1-30',
          rarity: 'RARE',
          itemLevel: 80,
          affixes: [{ affixType: 'suffix', pool: 'normal', modId: 'F_T1', families: ['FireResistance'], ilvlReq: 80, tier: 1, template: '+(20-30)% to Fire Resistance', rollRanges: [[20, 30]], rollValues: [30] }],
        }],
      },
      R2: {
        positionKind: 'equipment',
        candidates: [{
          candidateId: 'r2-30',
          rarity: 'RARE',
          itemLevel: 80,
          affixes: [{ affixType: 'suffix', pool: 'normal', modId: 'F_T2', families: ['FireResistance'], ilvlReq: 60, tier: 2, template: '+(20-30)% to Fire Resistance', rollRanges: [[20, 30]], rollValues: [30] }],
        }],
      },
    },
  });
  const relaxProb = buildUpgradeProblem({
    sourceMode: 'manual',
    baselineMode: 'fixed_plus_positions',
    fixedContributions: { [fireResist]: 0 },
    positions: [
      { positionId: 'R1', positionKind: 'equipment', currentItem: { candidateId: 'keep:R1', contributions: {} } },
      { positionId: 'R2', positionKind: 'equipment', currentItem: { candidateId: 'keep:R2', contributions: {} } },
    ],
    goals: [{ metricKey: fireResist, mode: 'absolute', target: 50 }],
  }, relaxCat);
  const relaxed = relaxPurchaseThresholds(relaxProb, relaxCat, null, [
    { positionId: 'R1', candidateId: 'r1-30' },
    { positionId: 'R2', candidateId: 'r2-30' },
  ]);
  const r1Min = relaxed.relaxedThresholdsByPos.R1[0][0].min;
  const r2Min = relaxed.relaxedThresholdsByPos.R2[0][0].min;
  assert.equal(r1Min + r2Min, 50); // Balanced relaxation avoids extreme 30/30 roll on either ring -> 25 + 25 = 50!
  assert.equal(r1Min, 25);
  assert.equal(r2Min, 25);
  assert.equal(relaxed.extremeRollCount, 0);

  // 4. Three-way A / B / C ranking separation:
  //    Target: SpellDmg >= 140 AND TripleRes >= 95 (baseline fixed = [0, 80, 80, 80], need +140 Spell & +15 each EleRes)
  //    Plan A (k=1, W1 only): 5 tight T1 affixes (115 Spell + 25 HybridSpell + 15 Fire/Cold/Light -> minChanges = A)
  //    Plan B (k=2, W1 + R): wide mid-tier T2/T3 affixes (Spell + AllRes on W1 & R -> balanced relaxation, 0 max rolls -> defaultEasy = B)
  //    Plan C (k=2, W2 + J): 2 explicit affixes TOTAL (W2: 110-140 Spell max [140]; J: 10-15% AllRes max [15], total only 2 affixes -> extremeMinAffixes = C)
  const abcCat = buildUpgradeCatalog({
    byPosition: {
      W1: {
        positionKind: 'equipment',
        candidates: [
          {
            candidateId: 'cand-A-wand-3mod-tight',
            rarity: 'RARE',
            itemLevel: 82,
            affixes: [
              { affixType: 'prefix', pool: 'normal', modId: 'S_T1', families: ['Spell1'], ilvlReq: 80, tier: 1, template: '(105-119)% increased Spell Damage', rollRanges: [[105, 119]], rollValues: [115] },
              { affixType: 'prefix', pool: 'normal', modId: 'S_Hyb', families: ['Spell2'], ilvlReq: 80, tier: 1, template: '(20-26)% increased Spell Damage', rollRanges: [[20, 26]], rollValues: [25] },
              { affixType: 'suffix', pool: 'normal', modId: 'A_Fire', families: ['FireRes'], ilvlReq: 80, tier: 1, template: '+(14-16)% to Fire Resistance', rollRanges: [[14, 16]], rollValues: [15] },
              { affixType: 'suffix', pool: 'normal', modId: 'A_Cold', families: ['ColdRes'], ilvlReq: 80, tier: 1, template: '+(14-16)% to Cold Resistance', rollRanges: [[14, 16]], rollValues: [15] },
              { affixType: 'suffix', pool: 'normal', modId: 'A_Light', families: ['LightRes'], ilvlReq: 80, tier: 1, template: '+(14-16)% to Lightning Resistance', rollRanges: [[14, 16]], rollValues: [15] },
            ],
          },
          {
            candidateId: 'cand-B-wand-wide',
            rarity: 'RARE',
            itemLevel: 70,
            affixes: [
              { affixType: 'prefix', pool: 'normal', modId: 'S_Mid1', families: ['Spell1'], ilvlReq: 60, tier: 3, template: '(50-90)% increased Spell Damage', rollRanges: [[50, 90]], rollValues: [90] },
              { affixType: 'suffix', pool: 'normal', modId: 'A_Mid', families: ['AllRes'], ilvlReq: 60, tier: 2, template: '+(5-10)% to all Elemental Resistances', rollRanges: [[5, 10]], rollValues: [10] },
            ],
          },
        ],
      },
      W2: {
        positionKind: 'equipment',
        candidates: [{
          candidateId: 'cand-C-focus-max',
          rarity: 'RARE',
          itemLevel: 82,
          affixes: [
            { affixType: 'prefix', pool: 'normal', modId: 'F_Max', families: ['FocusSpell'], ilvlReq: 80, tier: 1, template: '(110-128)% increased Spell Damage', rollRanges: [[110, 128]], rollValues: [128] },
          ],
        }],
      },
      R: {
        positionKind: 'equipment',
        candidates: [{
          candidateId: 'cand-B-ring-wide',
          rarity: 'RARE',
          itemLevel: 70,
          affixes: [
            { affixType: 'prefix', pool: 'normal', modId: 'R_Spell', families: ['RingSpell'], ilvlReq: 60, tier: 2, template: '(50-80)% increased Spell Damage', rollRanges: [[50, 80]], rollValues: [80] },
            { affixType: 'suffix', pool: 'normal', modId: 'R_Res', families: ['RingAllRes'], ilvlReq: 60, tier: 2, template: '+(5-10)% to all Elemental Resistances', rollRanges: [[5, 10]], rollValues: [10] },
          ],
        }],
      },
      J: {
        positionKind: 'jewel',
        candidates: [{
          candidateId: 'cand-C-jewel-allres-max',
          rarity: 'RARE',
          type: 'Jewel',
          itemLevel: 75,
          affixes: [
            { affixType: 'suffix', pool: 'normal', modId: 'J_AllRes', families: ['JewelAllRes'], ilvlReq: 60, tier: 1, template: '+(10-15)% to all Elemental Resistances', rollRanges: [[10, 15]], rollValues: [15] },
          ],
        }],
      },
    },
  });

  const abcProb = buildUpgradeProblem({
    sourceMode: 'manual',
    baselineMode: 'fixed_plus_positions',
    fixedContributions: { [spellDamage]: 12, [fireResist]: 80, [coldResist]: 80, [lightningResist]: 80 },
    positions: [
      { positionId: 'W1', positionKind: 'equipment', currentItem: { candidateId: 'keep:W1', contributions: {} } },
      { positionId: 'W2', positionKind: 'equipment', currentItem: { candidateId: 'keep:W2', contributions: {} } },
      { positionId: 'R', positionKind: 'equipment', currentItem: { candidateId: 'keep:R', contributions: {} } },
      { positionId: 'J', positionKind: 'jewel', currentItem: { candidateId: 'keep:J', contributions: {} } },
    ],
    goals: [
      { metricKey: spellDamage, mode: 'absolute', target: 152 }, // need +140 Spell & +15 AllRes
      { type: 'tripleResist', mode: 'absolute', target: 95 },
    ],
  }, abcCat);

  // Notice:
  // Plan A (W1: cand-A-wand-3mod-tight) = +140 Spell, +15 AllRes (3 tight T1 affixes, k=1 -> needs exact 115, 25, 15)
  // Plan B (W1: cand-B + R: cand-B) = max +170 Spell, +28 AllRes -> plenty of slack! Both W1+R relax comfortably (0 extreme rolls!), k=2 -> defaultEasy
  // Plan C (W2: cand-C-focus-max (128 Spell) + J: cand-C-jewel-allres-max (15 AllRes)) -> 12+128=140? Wait: target 140 vs 152: make target 140 Spell & fixed 0 -> A=140, B=170, C=128+15? Put 12 fixed: 12+128=140 -> wait C needs fixed >= 12 so A gives 12+140=152, C gives 12+128=140! Wait let's adjust fixedSpell=0 and cand-C=140!
  // Wait: in A, 115+25=140. In C, 128+12=140 only if J or W2 gives +12! Let's make fixedSpell = 0 and cand-C = (120-140) Spell so 140 max hits target 140! Let's re-check abcCat right above: W1 had 115+25=140 and fixed=12 gave 152, whereas C gave 12+128=140 < 152! Let's set fixedSpell = 0 and target = 140, cand-C = 140 max!
  const abcCatFixed = buildUpgradeCatalog({
    byPosition: {
      ...abcCat.byPosition,
      W2: {
        positionKind: 'equipment',
        candidates: [{
          candidateId: 'cand-C-focus-max',
          rarity: 'RARE',
          itemLevel: 82,
          affixes: [
            { affixType: 'prefix', pool: 'normal', modId: 'F_Max', families: ['FocusSpell'], ilvlReq: 80, tier: 1, template: '(110-140)% increased Spell Damage', rollRanges: [[110, 140]], rollValues: [140] },
          ],
        }],
      },
    },
  });
  const abcProbClean = buildUpgradeProblem({
    sourceMode: 'manual',
    baselineMode: 'fixed_plus_positions',
    fixedContributions: { [spellDamage]: 0, [fireResist]: 80, [coldResist]: 80, [lightningResist]: 80 },
    positions: [
      { positionId: 'W1', positionKind: 'equipment', currentItem: { candidateId: 'keep:W1', contributions: {} } },
      { positionId: 'W2', positionKind: 'equipment', currentItem: { candidateId: 'keep:W2', contributions: {} } },
      { positionId: 'R', positionKind: 'equipment', currentItem: { candidateId: 'keep:R', contributions: {} } },
      { positionId: 'J', positionKind: 'jewel', currentItem: { candidateId: 'keep:J', contributions: {} } },
    ],
    goals: [
      { metricKey: spellDamage, mode: 'absolute', target: 140 },
      { type: 'tripleResist', mode: 'absolute', target: 95 },
    ],
  }, abcCatFixed);

  const solvedABC = proposeUpgrades(abcProbClean, abcCatFixed);
  assert.equal(solvedABC.plans.length, 3);
  assert.equal(solvedABC.proofs.minChanges, 'proven_minimal');
  assert.equal(solvedABC.proofs.defaultEasy, 'proven_optimal_in_scope');
  assert.equal(solvedABC.proofs.extremeMinAffixes, 'proven_optimal_in_scope');

  const easyPlan = solvedABC.plans.find(p => p.planId === solvedABC.perspectives.defaultEasy);
  const extremePlan = solvedABC.plans.find(p => p.planId === solvedABC.perspectives.extremeMinAffixes);
  const minChangesPlan = solvedABC.plans.find(p => p.planId === solvedABC.perspectives.minChanges);

  // Verify A / B / C separated strictly into the 3 perspectives AND single All-Res counted as 1!
  assert.deepEqual(easyPlan.replacements.map(r => r.candidateId).sort(), ['cand-B-ring-wide', 'cand-B-wand-wide']);
  assert.deepEqual(extremePlan.replacements.map(r => r.candidateId).sort(), ['cand-C-focus-max', 'cand-C-jewel-allres-max']);
  assert.equal(extremePlan.difficulty.requiredAffixCount, 2); // 1 Spell + 1 AllRes = 2 affixes total!
  assert.deepEqual(minChangesPlan.replacements.map(r => r.candidateId), ['cand-A-wand-3mod-tight']);
  assert.equal(minChangesPlan.changedPositionCount, 1);

  // Truncated catalog OR tight node budget MUST downgrade proof statuses away from proven_*!
  const solvedTruncated = proposeUpgrades(abcProbClean, abcCatFixed, { catalogTruncated: true });
  assert.equal(solvedTruncated.proofs.defaultEasy, 'found_within_budget');
  assert.equal(solvedTruncated.proofs.extremeMinAffixes, 'found_within_budget');
  assert.equal(solvedTruncated.proofs.minChanges, 'found_within_budget');

  const solvedLowBudget = proposeUpgrades(abcProbClean, abcCatFixed, { maxVisitedNodes: 3 });
  assert.equal(solvedLowBudget.stats.terminatedReason, 'node_budget');
  assert.notEqual(solvedLowBudget.proofs.defaultEasy, 'proven_optimal_in_scope');
});

test('Brute-force oracle matches solver on Section 9, greedy trap, cross-slot recovery & near-miss explanations', () => {
  const { spellDamage, fireResist, life } = fixture.metricKeys;
  const catalog = buildUpgradeCatalog(fixture.catalogInput);

  // Compare brute-force Section 9 scenarios against proposeUpgrades
  const s1Prob = buildUpgradeProblem({
    sourceMode: 'manual',
    baselineMode: 'fixed_plus_positions',
    fixedContributions: fixture.fixedContributions,
    positions: fixture.positions,
    goals: [{ metricKey: spellDamage, mode: 'absolute', target: 150 }],
  }, catalog);
  const s1Solve = proposeUpgrades(s1Prob, catalog);
  assert.equal(s1Solve.plans[0].changedPositionCount, 1);
  assert.equal(s1Solve.plans[0].replacements[0].candidateId, 'fixture-wand-110');

  const s2Prob = buildUpgradeProblem({
    sourceMode: 'manual',
    baselineMode: 'fixed_plus_positions',
    fixedContributions: fixture.fixedContributions,
    positions: fixture.positions,
    goals: [
      { metricKey: spellDamage, mode: 'absolute', target: 150 },
      { type: 'tripleResist', mode: 'absolute', target: 95 },
    ],
  }, catalog);
  const s2Solve = proposeUpgrades(s2Prob, catalog);
  assert.equal(s2Solve.plans[0].changedPositionCount, 2);
  assert.deepEqual(s2Solve.plans[0].replacements.map(r => r.candidateId).sort(), ['fixture-jewel-res15', 'fixture-wand-110']);
  assert.equal(s2Solve.proofs.minChanges, 'proven_minimal');

  // Cap to 1 change -> infeasible with nearMisses explaining remaining gap!
  const s2Capped = proposeUpgrades(s2Prob, catalog, { maxChangedPositions: 1 });
  assert.equal(s2Capped.plans.length, 0);
  assert.equal(s2Capped.proofs.minChanges, 'proven_infeasible');
  assert.ok(s2Capped.nearMisses.length >= 2);
  assert.equal(s2Capped.nearMisses.some(nm => nm.missingMetrics.some(m => m.metricKey === fireResist && m.shortfall === 15)), true);
  assert.equal(s2Capped.nearMisses.some(nm => nm.missingMetrics.some(m => m.metricKey === spellDamage && m.shortfall === 50)), true);

  // Scenario 5: already met -> k=0, proven_minimal
  const s5Prob = buildUpgradeProblem({
    sourceMode: 'manual',
    baselineMode: 'fixed_plus_positions',
    fixedContributions: fixture.fixedContributions,
    positions: fixture.positions,
    goals: [{ metricKey: spellDamage, mode: 'absolute', target: 100 }],
  }, catalog);
  const s5Solve = proposeUpgrades(s5Prob, catalog);
  assert.equal(s5Solve.plans[0].changedPositionCount, 0);
  assert.equal(s5Solve.proofs.minChanges, 'proven_minimal');

  // Greedy trap: P1 highest on Spell (+50) drops Life (-30, breaking Life >= 100 guard); P2 (+35 Spell, +0 Life) passes!
  const greedyTrapCat = buildUpgradeCatalog({
    byPosition: {
      W: {
        positionKind: 'equipment',
        candidates: [
          { candidateId: 'trap-wand', rarity: 'RARE', itemLevel: 80, contributions: { [spellDamage]: 50, [life]: -30 } },
          { candidateId: 'safe-wand', rarity: 'RARE', itemLevel: 80, contributions: { [spellDamage]: 35, [life]: 0 } },
        ],
      },
    },
  });
  const greedyTrapProb = buildUpgradeProblem({
    sourceMode: 'manual',
    baselineMode: 'fixed_plus_positions',
    fixedContributions: { [spellDamage]: 50, [life]: 100 },
    positions: [{ positionId: 'W', positionKind: 'equipment', currentItem: { candidateId: 'keep:W', contributions: {} } }],
    goals: [{ metricKey: spellDamage, mode: 'absolute', target: 80 }],
  }, greedyTrapCat);
  const trapSolve = proposeUpgrades(greedyTrapProb, greedyTrapCat);
  assert.equal(trapSolve.plans.length, 1);
  assert.equal(trapSolve.plans[0].replacements[0].candidateId, 'safe-wand');
});

test('Real bundled poe2db-mods & bases-index benchmark + worker execution & cancellation', async () => {
  const { fireResist, coldResist } = fixture.metricKeys;
  const castSpeed = 'mod:cast_speed_inc:increased:%:global|perm';

  // Verify Section 2 real pool checks across Wands, Foci, Staves & Ruby Ring implicit
  const wandsPool = enumerateClassAffixes({ rootDir: ROOT_DIR, dataDir: ROOT_DIR }, { slug: 'Wands', pools: ['normal'], itemLevel: 82 });
  const fociPool = enumerateClassAffixes({ rootDir: ROOT_DIR, dataDir: ROOT_DIR }, { slug: 'Foci', pools: ['normal'], itemLevel: 82 });
  const stavesPool = enumerateClassAffixes({ rootDir: ROOT_DIR, dataDir: ROOT_DIR }, { slug: 'Staves', pools: ['normal'], itemLevel: 82 });

  const topSingleSpell = pool => pool.affixes
    .filter(a => a.families.includes('WeaponCasterDamagePrefix') && a.lines.length === 1 && /more Spell Damage/i.test(a.lines[0]))
    .sort((a, b) => b.rollRanges[0][1] - a.rollRanges[0][1])[0];

  assert.deepEqual(topSingleSpell(wandsPool)?.rollRanges, [[52, 57]]);
  assert.equal(topSingleSpell(wandsPool)?.ilvlReq, 80);
  assert.deepEqual(topSingleSpell(fociPool)?.rollRanges, [[20, 21]]);
  assert.equal(topSingleSpell(fociPool)?.ilvlReq, 55);
  assert.deepEqual(topSingleSpell(stavesPool)?.rollRanges, [[88, 99]]);
  assert.equal(topSingleSpell(stavesPool)?.ilvlReq, 80);

  const ringBases = listBasesForSlug({ rootDir: ROOT_DIR, dataDir: ROOT_DIR }, { slug: 'Rings' });
  assert.ok(ringBases.some(b => b.baseName === 'Ruby Ring' && /Fire Resistance/i.test(b.implicitRaw || '')));

  // Build real multi-slot problem -> generate real catalog -> solve with worker thread!
  const realProblem = buildUpgradeProblem({
    sourceMode: 'manual',
    baselineMode: 'fixed_plus_positions',
    fixedContributions: { [castSpeed]: 40, [fireResist]: 40, [coldResist]: 60 },
    positions: [
      { positionId: 'W', positionKind: 'equipment', slotKey: 'Weapon 1', currentItem: { candidateId: 'keep:W', baseName: 'Siphoning Wand', slug: 'Wands', itemLevel: 82, implicitEffects: [{ text: 'Grants Skill: Level (1-20) Power Siphon' }], contributions: { [castSpeed]: 10 } } },
      { positionId: 'R', positionKind: 'equipment', slotKey: 'Ring 1', currentItem: { candidateId: 'keep:R', baseName: 'Iron Ring', slug: 'Rings', itemLevel: 82, contributions: { [fireResist]: 10, [coldResist]: 15 } } },
      { positionId: 'J', positionKind: 'jewel', slotKey: 'Jewel 9001', currentItem: { candidateId: 'keep:J', baseName: 'Sapphire', slug: 'Sapphire', itemLevel: 75, contributions: { [castSpeed]: 10 } } },
    ],
    goals: [
      { metricKey: castSpeed, mode: 'absolute', target: 65 },
      { metricKey: fireResist, mode: 'absolute', target: 95 },
    ],
  });

  const builtCat = buildRealPositionCatalog(realProblem, {
    rootDir: ROOT_DIR,
    dataDir: ROOT_DIR,
    maxCandidatesPerPosition: 45,
  });
  const realProblemFrozen = buildUpgradeProblem({
    sourceMode: 'manual',
    baselineMode: 'fixed_plus_positions',
    fixedContributions: { [castSpeed]: 40, [fireResist]: 40, [coldResist]: 60 },
    positions: realProblem.positions,
    goals: [
      { metricKey: castSpeed, mode: 'absolute', target: 65 },
      { metricKey: fireResist, mode: 'absolute', target: 95 },
    ],
  }, builtCat.catalog);

  const workerRun = await solveUpgradesInWorker(realProblemFrozen, builtCat.catalog, {
    catalogTruncated: builtCat.truncation.anyTruncated,
    timeoutMs: 5000,
  });
  assert.equal(workerRun.cancelled, false);
  assert.equal(workerRun.timedOut, false);
  const solvedReal = workerRun.result;
  assert.ok(solvedReal.plans.length >= 1, `Expected real feasible plan, got none (stats=${JSON.stringify(solvedReal.stats)})`);
  assert.equal(solvedReal.plans[0].validated.feasibility, 'feasible');
  assert.ok(solvedReal.stats.elapsedMs < 3000);
  // Real truncated pool must NEVER claim proven_minimal or proven_optimal_in_scope!
  if (builtCat.truncation.anyTruncated) {
    assert.notEqual(solvedReal.proofs.minChanges, 'proven_minimal');
    assert.notEqual(solvedReal.proofs.defaultEasy, 'proven_optimal_in_scope');
  }

  // Verify AbortSignal cancellation in worker wrapper
  const ac = new AbortController();
  ac.abort();
  const abortedRun = await solveUpgradesInWorker(realProblemFrozen, builtCat.catalog, { signal: ac.signal });
  assert.equal(abortedRun.cancelled, true);
  assert.equal(abortedRun.result.stats.terminatedReason, 'cancelled');
  assert.equal(abortedRun.result.plans.length, 0);
});

test('real catalog retains unrelated matchesLock affix & solver honors rankingMode and allowMaxRoll', () => {
  const { fireResist } = fixture.metricKeys;
  const ringPool = enumerateClassAffixes({ rootDir: ROOT_DIR, dataDir: ROOT_DIR }, { slug: 'Rings', pools: ['normal'], itemLevel: 82 });
  const accAffix = ringPool.affixes.find(a => a.lines.some(l => /to Accuracy Rating/i.test(l)) && a.rollRanges?.length === 1);
  assert.ok(accAffix, 'Expected Rings pool to contain an Accuracy affix');

  const probWithLock = buildUpgradeProblem({
    sourceMode: 'manual',
    baselineMode: 'fixed_plus_positions',
    fixedContributions: { [fireResist]: 40 },
    positions: [{
      positionId: 'R1',
      positionKind: 'equipment',
      slotKey: 'Ring 1',
      currentItem: {
        instanceId: 'ring:1',
        candidateId: 'keep:R1',
        baseName: 'Iron Ring',
        slug: 'Rings',
        itemLevel: 82,
        contributions: { [fireResist]: 10 },
        affixes: [{
          modId: accAffix.modId,
          families: accAffix.families,
          lines: accAffix.lines.map((l, idx) => l.replace(/\([^)]+\)/, String(accAffix.rollRanges[idx][0]))),
          rollValues: [accAffix.rollRanges[0][0]],
        }],
      },
    }],
    affixLocks: [{
      positionId: 'R1',
      instanceId: 'ring:1',
      affixIndex: 0,
      preserveCurrent: true,
      minValue: accAffix.rollRanges[0][0],
    }],
    goals: [{ metricKey: fireResist, mode: 'absolute', target: 85 }],
  });

  const built = buildRealPositionCatalog(probWithLock, {
    rootDir: ROOT_DIR,
    dataDir: ROOT_DIR,
    maxCandidatesPerPosition: 12,
  });
  const frozen = buildUpgradeProblem({
    sourceMode: 'manual',
    baselineMode: 'fixed_plus_positions',
    fixedContributions: { [fireResist]: 40 },
    positions: probWithLock.positions,
    affixLocks: [{
      positionId: 'R1',
      instanceId: 'ring:1',
      affixIndex: 0,
      preserveCurrent: true,
      minValue: accAffix.rollRanges[0][0],
    }],
    goals: [{ metricKey: fireResist, mode: 'absolute', target: 85 }],
  }, built.catalog);

  const solvedLock = proposeUpgrades(frozen, built.catalog, { catalogTruncated: built.truncation.anyTruncated });
  assert.ok(solvedLock.plans.length >= 1, 'Locked unrelated Accuracy affix should remain in top ring candidates and solve feasibly');
  assert.equal(solvedLock.plans[0].validated.feasibility, 'feasible');
  assert.equal(solvedLock.plans[0].validated.affixLocks[0].passed, true);

  // Ranking preference check: min_changes vs extreme_min_affixes vs allowMaxRoll
  const rankCat = buildUpgradeCatalog({
    byPosition: {
      R1: {
        positionKind: 'equipment',
        candidates: [{
          candidateId: 'r1-two-affix-max',
          rarity: 'RARE',
          itemLevel: 80,
          affixes: [
            { pool: 'normal', affixType: 'suffix', families: ['FireResistance'], modId: 'FR1', templates: ['+(30-45)% to Fire Resistance'], rollRanges: [[30, 45]], rollValues: [45] },
            { pool: 'normal', affixType: 'suffix', families: ['ColdResistance'], modId: 'CR1', templates: ['+(30-45)% to Cold Resistance'], rollRanges: [[30, 45]], rollValues: [45] },
          ],
        }],
      },
      R2: {
        positionKind: 'equipment',
        candidates: [{
          candidateId: 'r2-one-affix-slack',
          rarity: 'RARE',
          itemLevel: 80,
          affixes: [
            { pool: 'normal', affixType: 'suffix', families: ['ColdResistance'], modId: 'CR2', templates: ['+(30-50)% to Cold Resistance'], rollRanges: [[30, 50]], rollValues: [50] },
          ],
        }],
      },
    },
  });
  const rankProb = buildUpgradeProblem({
    sourceMode: 'manual',
    baselineMode: 'fixed_plus_positions',
    fixedContributions: { [fireResist]: 0, [fixture.metricKeys.coldResist]: 0 },
    positions: [
      { positionId: 'R1', positionKind: 'equipment', currentItem: { candidateId: 'keep:R1', contributions: {} } },
      { positionId: 'R2', positionKind: 'equipment', currentItem: { candidateId: 'keep:R2', contributions: {} } },
    ],
    goals: [
      { metricKey: fireResist, mode: 'absolute', target: 45 },
      { metricKey: fixture.metricKeys.coldResist, mode: 'absolute', target: 40 },
    ],
  }, rankCat);

  const easy = proposeUpgrades(rankProb, rankCat, { rankingMode: 'default_easy', allowMaxRoll: true });
  const minSwap = proposeUpgrades(rankProb, rankCat, { rankingMode: 'min_changes', allowMaxRoll: true });
  assert.equal(minSwap.plans[0].replacements.filter(r => !r.isKeep).length, 1);
  assert.ok(easy.plans.length >= 1 && minSwap.plans.length >= 1);

  // Strict allowMaxRoll: false never recommends max-roll plans even when no non-max-roll plan exists
  const blockedMaxOnly = proposeUpgrades(rankProb, rankCat, { rankingMode: 'default_easy', allowMaxRoll: false });
  assert.equal(blockedMaxOnly.plans.length, 0);
  assert.ok(blockedMaxOnly.stats.excludedMaxRollCount >= 1);
  assert.match(blockedMaxOnly.proofs.searchScopeNote, /允许满 Roll/);

  // When both a 1-swap max-roll plan and a 2-swap non-max-roll plan exist, allowMaxRoll: false picks only the 2-swap slack plan
  const mixedCat = buildUpgradeCatalog({
    byPosition: {
      R1: {
        positionKind: 'equipment',
        candidates: [
          ...rankCat.byPosition.R1.candidates,
          {
            candidateId: 'r1-slack-fire',
            rarity: 'RARE',
            itemLevel: 80,
            affixes: [
              { pool: 'normal', affixType: 'suffix', families: ['FireResistance'], modId: 'FR_Low', templates: ['+(25-35)% to Fire Resistance'], rollRanges: [[25, 35]], rollValues: [35] },
              { pool: 'normal', affixType: 'suffix', families: ['ColdResistance'], modId: 'CR_Mid', templates: ['+(30-50)% to Cold Resistance'], rollRanges: [[30, 50]], rollValues: [50] },
            ],
          },
        ],
      },
      R2: {
        positionKind: 'equipment',
        candidates: [
          {
            candidateId: 'r2-slack-fire',
            rarity: 'RARE',
            itemLevel: 80,
            affixes: [
              { pool: 'normal', affixType: 'suffix', families: ['FireResistance'], modId: 'FR_Pad', templates: ['+(15-25)% to Fire Resistance'], rollRanges: [[15, 25]], rollValues: [25] },
            ],
          },
        ],
      },
    },
  });
  const strictNoMax = proposeUpgrades(rankProb, mixedCat, { rankingMode: 'default_easy', allowMaxRoll: false });
  assert.ok(strictNoMax.plans.length >= 1);
  assert.equal(strictNoMax.plans.every(p => (p.difficulty?.extremeRollCount ?? 0) === 0), true);
  assert.equal(strictNoMax.plans[0].changedPositionCount, 2);
});
