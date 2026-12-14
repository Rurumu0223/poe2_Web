import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { listHistory, recordBuild, refreshHistoryBuild, updateHistoryEntry } from '../build-history.mjs';
import { assessCampaignRewards, CAMPAIGN_VERSION, campaignChapters, campaignConfigChecks, campaignConfigHints, campaignTotals, validCampaignCheck } from '../dist/campaign-rewards.js';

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
