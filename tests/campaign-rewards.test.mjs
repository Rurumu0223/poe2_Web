import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { listHistory, recordBuild, refreshHistoryBuild, updateHistoryEntry } from '../build-history.mjs';
import { assessCampaignRewards, CAMPAIGN_VERSION, campaignChapters, campaignConfigChecks, campaignConfigHints, campaignTotals, validCampaignCheck } from '../dist/campaign-rewards.js';
import { renderCampaignRewardsPanel } from '../dist/campaign-rewards-panel.js';

// PoB 1.0 tree inspect and PoE2DB Quest hashes. Deliberately independent of
// the mapping used to resolve choices in the application.
const quest = (id, name, ...stats) => ({ id, name, stats, isQuestReward: true, treeVersion: '1_0' });
const selectable = [
  [22820, 'Clan Relics', 'ancient-vows', { 59392: 'charges', 53229: 'duration' }],
  [52660, 'Venom Draught', 'venom', { 51539: 'stone', 1322: 'veil', 23584: 'clarity' }],
  [30762, 'Tattoo of Tawhoa', 'tawhoa', { 27836: 'dexterity', 24890: 'lightning' }],
  [61559, 'Tattoo of Tasalio', 'tasalio', { 29191: 'intelligence', 37405: 'cold' }],
  [7855, 'Tattoo of Ngamahu', 'ngamahu', { 28411: 'strength', 47471: 'fire' }],
  [64768, 'Goddess of Justice', 'justice', { 37114: 'life', 57480: 'mana' }],
  [61963, 'Karui Lesson', 'tribal-medicine', { 53541: 'global', 28333: 'mixed' }],
];

test('PoB 1.0 quest nodes resolve all 15 mutually exclusive choices under the correct parent', () => {
  for (const [id, name, key, variants] of selectable) {
    for (const [variant, choice] of Object.entries(variants)) {
      const tree = { allocatedNodes: [id], nodes: [quest(id, name)], variantOverrides: { [id]: +variant } };
      const result = assessCampaignRewards('1_0', null, tree);
      assert.deepEqual(result.checks, { [key]: choice });
      assert.deepEqual(result.evidence[key], { source: 'tree', nodeId: id, variantId: +variant });
    }
  }
});

test('six-act totals use allocated nodes once, tracking missing, tattoos, and Expedition independently', () => {
  const nodes = [
    quest(34570, 'Head of the Winter Wolf', '+10% to Cold Resistance'),
    quest(46213, 'Gembloom Skull', '+30 to Spirit'),
    quest(17386, "Candlemass' Essence", '+20 to maximum Life'),
    quest(49308, 'Sisters of Garukhan', '+10% to Lightning Resistance'),
    quest(14354, 'Gemrot Skull', '+30 to Spirit'),
    quest(49123, 'The Flame Core', '+10% to Fire Resistance'),
    quest(9654, 'Eye of Hinekora', '5% increased maximum Mana'),
    quest(48343, 'Mysterious Vial', '5% increased maximum Life'),
    quest(55625, 'Gemcrust Skull', '+40 to Spirit'),
    quest(7753, "Uhtred's Boon", '+10 to Spirit'),
    quest(44745, "Vorana's Boon", '+5% to all Elemental Resistances'),
    quest(57906, "Medved's Boon", '5% increased maximum Life', '5% increased maximum Mana'),
    ...selectable.map(([id, name]) => quest(id, name)),
  ];
  const tree = { nodes, allocatedNodes: nodes.map(n => n.id), points: { weaponSets: [{ max: 24, used: 24 }] },
    variantOverrides: { 7855: 47471, 22820: 59392, 30762: 24890, 52660: 1322, 61559: 37405, 61963: 53541, 64768: 57480 },
    overrides: { 22820: { stats: ['+1 Charm Slot', '30% increased Charm Charges gained'] },
      61963: { stats: ['30% increased Armour, Evasion and Energy Shield'] } } };
  const result = assessCampaignRewards('1_0', { 'questAct 1ClearfellBeira': false, 'questAct 3Azak BogIgnagduk': true }, tree);
  assert.equal(result.checks.beira, 'claimed');
  assert.equal(result.evidence.beira.configDiffers, true);
  assert.equal(Object.keys(result.checks).length, 19);
  assert.equal(result.checks.sulphite, undefined);
  assert.equal(result.checks.crowbell, undefined);
  const totals = campaignTotals(result.checks);
  assert.equal(totals.claimed, 16);
  assert.equal(totals.unknown, 13);
  assert.deepEqual(totals.confirmed, { points: 0, spirit: 100, fire: 10, cold: 10, lightning: 10 });
  assert.deepEqual(totals.optional, { points: 0, spirit: 0, fire: 5, cold: 5, lightning: 5 });
  tree.allocatedNodes = [34570];
  const updated = assessCampaignRewards('1_0', { 'questAct 3Azak BogIgnagduk': true }, tree);
  assert.equal(updated.checks.ignagduk, 'missing');
  assert.equal(updated.checks.venom, 'missing');
  assert.equal(campaignTotals(updated.checks).confirmed.spirit, 0);
  assert.equal(result.checks.venom, 'veil');
});

test('tree and config choices never leak through unknown variants, incompatible nodes or incomplete allocation data', () => {
  const config = { 'questAct 3Venom CryptsVenom Draught': '25% increased Stun Threshold' };
  const tree = { nodes: [quest(52660, 'Venom Draught'), quest(34570, 'Head of the Winter Wolf', '+10% to Cold Resistance')],
    allocatedNodes: [52660], overrides: { 52660: { stats: ['30% increased Elemental Ailment Threshold'] } } };
  const assess = overrides => assessCampaignRewards('1_0', config, { ...tree, ...overrides });
  assert.equal(assess({}).checks.venom, 'veil');
  assert.equal(assess({ variantOverrides: { 52660: 51539 } }).unavailable.venom, 'conflicting-variant');
  assert.equal(assess({ variantOverrides: { 52660: 47471 } }).unavailable.venom, 'unknown-variant');
  assert.equal(assess({ overrides: {} }).checks.venom, undefined);
  assert.equal(assess({ allocatedCount: 2 }).unavailable.beira, 'partial-tree');
  assert.equal(assess({ nodes: [quest(52660, 'Unexpected')] }).unavailable.venom, 'changed-node');
  assert.equal(assess({ nodes: [quest(34570, 'Head of the Winter Wolf', '+20% to Cold Resistance')], allocatedNodes: [34570] }).checks.beira, undefined);
  for (const changed of [{ nodes: [] }, { allocatedNodes: [] }, { allocatedNodes: undefined },
    { versionStamp: { treeVersion: '0_5' } }, { nodes: [{ ...tree.nodes[0], isQuestReward: false }] }]) {
    assert.deepEqual(assess(changed).checks, { venom: 'stone' });
    assert.equal(assess(changed).evidence.venom.source, 'config');
  }
  assert.deepEqual(assessCampaignRewards('0_5', config, tree).checks, {});
});

test('reward panel shows all options, highlights only the current variant, and clears stale marks on refresh', () => {
  const make = (tag, className, textContent) => ({
    tag, className, textContent, dataset: {}, children: [], setAttribute() {},
    append(...items) { this.children.push(...items); },
    replaceChildren(...items) { this.children = items; },
    querySelectorAll(name) { return this.children.filter(child => child.tag === name); },
  });
  const fields = {};
  const root = { querySelector: name => fields[name] ??= make('div') };
  const render = (variantId, pending = false) => {
    const assessment = assessCampaignRewards('1_0', {}, {
      nodes: [quest(52660, 'Venom Draught')], allocatedNodes: [52660], variantOverrides: { 52660: variantId },
    });
    root.querySelector('.campaign-pending').checked = pending;
    renderCampaignRewardsPanel(root, make, { assessment });
    const rows = fields['.campaign-chapters'].children.flatMap(group => group.children);
    const choices = rows.flatMap(row => row.children.find(el => el.tag === 'ul')?.children ?? []);
    return { count: choices.length, active: choices.filter(c => c.className.includes('is-selected')).map(c => c.dataset.choice) };
  };
  assert.deepEqual(render(1322), { count: 15, active: ['veil'] });
  assert.deepEqual(render(51539), { count: 15, active: ['stone'] });
  assert.deepEqual(render(51539, true), { count: 12, active: [] });
  assert.deepEqual(render(99999), { count: 15, active: [] });
  root.querySelector('.campaign-choices-only').checked = true;
  assert.deepEqual(render(23584), { count: 15, active: ['clarity'] });
  assert.deepEqual(fields['.campaign-chapters'].children.map(group => group.dataset.act), ['2', '3', '4']);
  assert.deepEqual(render(23584, true), { count: 12, active: [] });
  assert.deepEqual(fields['.campaign-chapters'].children.map(group => group.dataset.act), ['2', '4']);
});

test('campaign assessment explains unavailable records and preserves explicit disabled config', () => {
  const result = assessCampaignRewards('1_0', {
    'questAct 1ClearfellBeira': false,
    'questAct 3Azak BogIgnagduk': true,
    'questAct 3Venom CryptsVenom Draught': 'upstream changed option',
  });
  assert.deepEqual(result.checks, { beira: 'missing', ignagduk: 'claimed' });
  assert.equal(result.unavailable.beira, undefined);
  assert.equal(result.unavailable.crowbell, 'not-modeled');
  assert.equal(result.unavailable['king-in-the-mists'], 'not-exported');
  assert.equal(result.unavailable.venom, 'unknown-value');
  assert.equal(assessCampaignRewards('0_5', {}).unavailable.beira, 'unsupported-tree');
  assert.equal(assessCampaignRewards('1_0', null).unavailable.beira, 'config-unavailable');
  assert.equal(campaignTotals(result.checks).checked.points, 0);
});

test('the six-act campaign keeps weapon set points, spirit and optional resistances separate', () => {
  const ids = campaignChapters.flatMap(chapter => chapter.rewards.map(reward => reward.id));
  assert.equal(new Set(ids).size, ids.length);
  const progress = campaignTotals({
    crowbell: 'claimed', 'unas-lute': 'missing', sulphite: 'claimed', beira: 'claimed',
    tawhoa: 'lightning', tasalio: 'intelligence', ngamahu: 'claimed', 'gemcrust-skull': 'claimed',
  });
  assert.deepEqual(progress.maximum, { points: 24, spirit: 100, fire: 10, cold: 10, lightning: 20 });
  assert.deepEqual(progress.confirmed, { points: 2, spirit: 40, fire: 0, cold: 10, lightning: 10 });
  assert.equal(progress.optional.lightning, 5);
  assert.equal(progress.optional.fire, 0);
  assert.equal(progress.claimed, 7);
  assert.equal(progress.missing, 1);
  assert.equal(progress.unknown, ids.length - 8);
  assert.equal(progress.checked.points, 2);
  assert.equal(progress.confirmedResistances, 2);
  assert.equal(progress.fixedResistances, 4);
  assert.equal(validCampaignCheck('tawhoa', 'fire'), false);
  assert.equal(validCampaignCheck('__proto__', 'claimed'), false);
});

test('PoB config can give a hint while synthetic tree budgets and absent flags do not confirm rewards', () => {
  const inputs = {
    'questAct 1ClearfellBeira': true,
    'questAct 1FreythornKing In The Mists': false,
    'questInterlude 3Kriar VillageLythara': true,
  };
  assert.deepEqual(campaignConfigHints('1_0', inputs), { beira: 'on', 'king-in-the-mists': 'off' });
  assert.deepEqual(campaignConfigHints('0_5', inputs), {});
  assert.deepEqual(campaignConfigHints('1_0', {}), {});
  const unchecked = campaignTotals();
  assert.equal(unchecked.claimed, 0);
  assert.equal(unchecked.checked.points, 0);
});

test('campaign checks automatically follow explicit imported booleans and every supported reward option', () => {
  for (const reward of campaignChapters.flatMap(chapter => chapter.rewards)) {
    if (!reward.config) continue;
    if (reward.choices) {
      for (const choice of reward.choices) {
        const value = choice.configValue.split('\n').map(line => '\t' + line + ' ').join('\r\n');
        assert.deepEqual(campaignConfigChecks('1_0', { [reward.config]: value }), { [reward.id]: choice.id });
      }
      assert.deepEqual(campaignConfigChecks('1_0', { [reward.config]: 'None' }), { [reward.id]: 'missing' });
      assert.deepEqual(campaignConfigChecks('1_0', { [reward.config]: 'a changed upstream reward' }), {});
    } else {
      assert.deepEqual(campaignConfigChecks('1_0', { [reward.config]: true }), { [reward.id]: 'claimed' });
      assert.deepEqual(campaignConfigChecks('1_0', { [reward.config]: false }), { [reward.id]: 'missing' });
    }
  }
});

test('refreshing a campaign assessment replaces earlier checks and leaves unavailable data unknown', () => {
  const key = 'questAct 1ClearfellBeira';
  assert.deepEqual(campaignConfigChecks('1_0', { [key]: true }), { beira: 'claimed' });
  assert.deepEqual(campaignConfigChecks('1_0', { [key]: false }), { beira: 'missing' });
  assert.deepEqual(campaignConfigChecks('1_0', {}), {});
  assert.deepEqual(campaignConfigChecks('0_5', { [key]: true }), {});
  assert.deepEqual(campaignConfigChecks('1_0', null), {});
  const assessment = campaignConfigChecks('1_0', { [key]: 'false', totalWeaponSetPoints: 24 });
  assert.deepEqual(assessment, {});
  assert.equal(campaignTotals(assessment).checked.points, 0);
});

test('reward checks belong to one saved character, survive equipment refresh and can be cleared', async t => {
  const runtime = await mkdtemp(join(tmpdir(), 'poe2-campaign-test-'));
  t.after(() => rm(runtime, { recursive: true, force: true }));
  const first = await recordBuild(runtime, { rawSource: 'eNfirst', role: 'current' });
  const second = await recordBuild(runtime, { rawSource: 'eNsecond', role: 'current' });
  await updateHistoryEntry(runtime, first.id, { campaignReward: { id: 'beira', state: 'claimed' } });
  await updateHistoryEntry(runtime, first.id, { campaignReward: { id: 'tawhoa', state: 'lightning' } });
  await refreshHistoryBuild(runtime, first.id, { snapshotContent: '<PathOfBuilding2/>', buildData: {} });
  const history = await listHistory(runtime);
  assert.deepEqual(history.entries.find(entry => entry.id === first.id).campaignChecks[CAMPAIGN_VERSION],
    { beira: 'claimed', tawhoa: 'lightning' });
  assert.equal(history.entries.find(entry => entry.id === second.id).campaignChecks, undefined);
  const cleared = await updateHistoryEntry(runtime, first.id, { campaignReward: { id: 'beira', state: '' } });
  assert.deepEqual(cleared.entries.find(entry => entry.id === first.id).campaignChecks[CAMPAIGN_VERSION], { tawhoa: 'lightning' });
});
