import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { enrichItemAffixes } from '../../mod-affixes.mjs';
import { buildWeaponSetModifierLedgers } from '../../modifier-ledger.mjs';
import { normalizeSourceMask, projectLedgerRow } from '../../dist/modifier-projection.js';
import { buildUpgradeProblem } from '../../upgrade-planner.mjs';
import { normalizeBuildSnapshot, buildAnalysisBundle, hydrateSnapshotTradeIds } from '../../analysis-snapshot.mjs';
import { getSnapshotHydrationContext, buildTradeDraftFromItem, compileTradeLink } from '../../trade-search.mjs';

// Read the bundled dictionaries without using local character data or online leagues.
const baseRoot = fileURLToPath(new URL('../../', import.meta.url));
const dataDir = join(baseRoot, 'tests', 'isolated-data');
const ctx = { baseRoot, dataDir };
const slotKey = 'Ring 1';
const rowKey = 'stat:FireResist:points:global';

function ringBuild(side, id, resistance) {
  const metadata = { id, type: 'Ring', rarity: 'RARE', baseName: 'Iron Ring' };
  const raw = {
    ...metadata,
    raw: 'Item Level: 82\nImplicits: 0\n+' + resistance + '% to Fire Resistance',
  };
  const item = { ...metadata, ...enrichItemAffixes({ rootDir: baseRoot, dataDir }, raw) };
  const build = {
    slot: side === 'current' ? 'guide' : 'guide-reference',
    summary: { build: { level: 95, className: 'Witch' }, coreStats: {} },
    equipment: { slots: [{ name: slotKey, label: slotKey, selItemId: id, shown: true }], items: [item] },
    skills: { groups: [] },
    tree: { allocatedNodes: [], nodes: [] },
  };
  build.modifierLedgers = buildWeaponSetModifierLedgers(build, { side });
  build.modifierLedger = build.modifierLedgers[1];
  return build;
}

const build = ringBuild('current', 101, 40);
const reference = ringBuild('reference', 201, 25);
const row = build.modifierLedger.rows.find(r => r.rowKey === rowKey);
const source = row.groups.equipment.sources[0];
const mask = normalizeSourceMask({ tree: false });
assert.equal(projectLedgerRow(row, mask).filteredValue, 40);
assert.equal(projectLedgerRow(row, { ...mask, equipment: false }).filteredValue, null);
assert.equal(row.value, 40);
assert.equal(source.itemId, 101);
assert.equal(source.rawValue, 40);

// Isolate the two guard policies from any goals the UI might prefill.
const problemInput = {
  sourceMode: 'build', build, weaponSet: 1, sourceMask: mask, swappablePositionIds: [slotKey], goals: [],
};
const toolbar = buildUpgradeProblem({ ...problemInput, guardOnlyKeys: [] });
const problem = buildUpgradeProblem({ ...problemInput, guardOnlyKeys: null });
assert.equal(toolbar.guards.some(guard => guard.metricKey === rowKey), false);
assert.equal(problem.guards.find(guard => guard.metricKey === rowKey)?.floorValue, 40);
assert.equal(toolbar.baselineValues[rowKey], problem.baselineValues[rowKey]);
assert.equal(problem.fixedContributions[rowKey], 0);
const position = problem.positions.find(p => p.positionId === slotKey);
assert.equal(position.currentItem.instanceId, 'item:101');
assert.equal(position.currentItem.contributions[rowKey], 40);
assert.equal(problem.baselineValues[rowKey], row.value);

const current = normalizeBuildSnapshot(build);
const bundle = buildAnalysisBundle({ current, reference: normalizeBuildSnapshot(reference, { role: 'reference' }) });
const affix = current.equipment.items[0].affixes.suffixes[0];
const refAffix = bundle.reference.equipment.items[0].affixes.suffixes[0];
const diff = bundle.diff.equipment.find(e => e.slotKey === slotKey);
const refRow = bundle.reference.modifierLedger.rows.find(r => r.rowKey === rowKey);
assert.equal(row.value - refRow.value, 15);
assert.equal(bundle.diff.coreStats.FireResist, undefined);
const snapshotSource = current.modifierLedger.rows.find(r => r.rowKey === rowKey).groups.equipment.sources[0];
assert.equal(diff.status, 'changed');
assert.ok(affix.modId && affix.affixLinkKey);
assert.equal(affix.affixLinkKey, source.affixLinkKey);
assert.notEqual(affix.affixLinkKey, refAffix.affixLinkKey);
assert.equal(affix.tradeStatIds, null);
assert.equal(current.meta.ledgerRevision, problem.context.ledgerRevision);

hydrateSnapshotTradeIds(bundle, getSnapshotHydrationContext(ctx));
assert.equal(affix.tradeStatIds?.length, 1);
const [statId] = affix.tradeStatIds;
assert.deepEqual(affix.tradeParts, [{ id: statId, start: 0, count: 1 }]);
assert.deepEqual(snapshotSource.tradeStatIds, [statId]);
assert.deepEqual(diff.current.tieredAffixes[0].tradeStatIds, [statId]);
assert.deepEqual(refAffix.tradeStatIds, [statId]);
assert.deepEqual(refAffix.values, [25]);

// A market draft is built from the runtime item independently of the exported bundle.
const draft = buildTradeDraftFromItem(build.equipment.items[0], { ctx, slotKey, realm: 'intl', league: 'Standard' });
const stat = draft.stats.find(s => s.statId === statId);
assert.equal(stat.affixLinkKey, affix.affixLinkKey);
assert.deepEqual(stat.actualValues, [40]);
assert.equal(stat.min, 40);
assert.equal(stat.max, null);
const compiled = compileTradeLink(draft, ctx);
assert.equal(compiled.ready, true);
const filter = compiled.queryPayload.query.stats.flatMap(g => g.filters).find(f => f.id === statId);
assert.equal(filter.value.min, 40);
assert.equal(filter.value.max, undefined);

console.table([affix, refAffix].map(a => ({
  modId: a.modId, affixLinkKey: a.affixLinkKey, value: a.values[0], rowKey, statId: a.tradeStatIds[0],
})));
console.log({
  sourceKey: source.sourceKey, positionId: position.positionId, baseline: problem.baselineValues[rowKey],
  delta: row.value - refRow.value, toolbarGuards: toolbar.guards.length, rowGoalGuards: problem.guards.length, filter,
});

// Same slot and coreStats, different roll. The ledger revision detects this change.
const changed = normalizeBuildSnapshot(ringBuild('current', 101, 39));
assert.notEqual(changed.meta.ledgerRevision, current.meta.ledgerRevision);
console.log({ sameSnapshotId: changed.meta.snapshotId === current.meta.snapshotId, ledgerRevisionChanged: true });

// Re-hydration with no matching links must clear stale IDs without losing the roll.
hydrateSnapshotTradeIds(bundle, {});
assert.equal(affix.tradeStatIds, null);
assert.equal(snapshotSource.tradeStatIds, null);
assert.equal(diff.current.tieredAffixes[0].tradeStatIds, null);
assert.deepEqual(affix.values, [40]);
console.log('OK');
