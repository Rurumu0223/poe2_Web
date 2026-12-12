import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { bindHistorySource, fingerprintEquippedItems, getHistorySnapshot, listHistory, recordBuild, refreshHistoryBuild } from '../build-history.mjs';

function equipmentBuild(mods = ['+20 to maximum Life']) {
  return {
    summary: { build: { level: 80, className: 'Sorceress' } },
    equipment: {
      items: [{
        id: 'item-1',
        type: 'Body Armour',
        rarity: 'Rare',
        title: 'Dusk Shell',
        baseName: 'Expert Waxed Jacket',
        itemLevel: 80,
        properties: [{ name: 'Quality', value: '+20%' }],
        mods,
        corrupted: false,
      }],
      slots: [{ name: 'Body Armour', selItemId: 'item-1' }],
    },
  };
}

test('refreshing a URL-backed build updates its saved equipment snapshot in place', async () => {
  const runtime = await mkdtemp(join(tmpdir(), 'poe2-history-refresh-'));
  try {
    const original = await recordBuild(runtime, {
      role: 'current',
      rawSource: 'https://pobb.in/example',
      snapshotContent: '<PathOfBuilding2>old</PathOfBuilding2>',
      snapshotExt: 'xml',
      buildData: { summary: { build: { level: 80, className: 'Sorceress' } } },
    });
    const updated = await refreshHistoryBuild(runtime, original.id, {
      snapshotContent: '<PathOfBuilding2>new</PathOfBuilding2>',
      snapshotExt: 'xml',
      buildData: {
        summary: { build: { level: 81, className: 'Sorceress' } },
        skills: { groups: [{ isMain: true, displayLabel: 'Comet', displayLabelZh: '彗星' }] },
      },
    });
    const history = await listHistory(runtime);
    const snapshot = await getHistorySnapshot(runtime, original.id);

    assert.equal(history.entries.length, 1);
    assert.equal(updated.entry.id, original.id);
    assert.equal(updated.entry.level, 81);
    assert.equal(updated.entry.mainSkillZh, '彗星');
    assert.ok(updated.entry.dataUpdatedAt);
    assert.equal(await readFile(snapshot.snapshotPath, 'utf8'), '<PathOfBuilding2>new</PathOfBuilding2>');
  } finally {
    await rm(runtime, { recursive: true, force: true });
  }
});

test('binding a character page preserves the snapshot and returns the active history entry', async () => {
  const runtime = await mkdtemp(join(tmpdir(), 'poe2-history-source-'));
  try {
    const original = await recordBuild(runtime, {
      role: 'current',
      rawSource: 'eNrt-example-share-code',
      snapshotContent: '<PathOfBuilding2>local snapshot</PathOfBuilding2>',
      snapshotExt: 'xml',
      buildData: equipmentBuild(),
    });

    const bound = await bindHistorySource(runtime, original.id, 'https://poe.ninja/poe2/builds/league/example', equipmentBuild());
    const stored = await getHistorySnapshot(runtime, original.id);

    assert.equal(bound.entry.id, original.id);
    assert.equal(bound.entry.sourceUrl, 'https://poe.ninja/poe2/builds/league/example');
    assert.equal(bound.history.activeCurrentId, original.id);
    assert.equal(await readFile(stored.snapshotPath, 'utf8'), '<PathOfBuilding2>local snapshot</PathOfBuilding2>');
  } finally {
    await rm(runtime, { recursive: true, force: true });
  }
});

test('equipment refresh reports changes against the saved baseline and advances that baseline', async () => {
  const runtime = await mkdtemp(join(tmpdir(), 'poe2-history-equipment-'));
  try {
    const original = await recordBuild(runtime, {
      role: 'current',
      rawSource: 'https://poe.ninja/poe2/builds/league/example',
      snapshotContent: '<PathOfBuilding2>before</PathOfBuilding2>',
      snapshotExt: 'xml',
      buildData: equipmentBuild(),
    });

    const unchanged = await refreshHistoryBuild(runtime, original.id, {
      snapshotContent: '<PathOfBuilding2>same equipment</PathOfBuilding2>',
      snapshotExt: 'xml',
      buildData: equipmentBuild(),
    });
    const changed = await refreshHistoryBuild(runtime, original.id, {
      snapshotContent: '<PathOfBuilding2>new equipment</PathOfBuilding2>',
      snapshotExt: 'xml',
      buildData: equipmentBuild(['+35 to maximum Life']),
    });
    const unchangedAfterChange = await refreshHistoryBuild(runtime, original.id, {
      snapshotContent: '<PathOfBuilding2>same new equipment</PathOfBuilding2>',
      snapshotExt: 'xml',
      buildData: equipmentBuild(['+35 to maximum Life']),
    });

    assert.equal(unchanged.equipmentChanged, false);
    assert.equal(changed.equipmentChanged, true);
    assert.equal(unchangedAfterChange.equipmentChanged, false);
  } finally {
    await rm(runtime, { recursive: true, force: true });
  }
});

test('equipment refresh uses the loaded build as a baseline for legacy history entries', async () => {
  const runtime = await mkdtemp(join(tmpdir(), 'poe2-history-legacy-equipment-'));
  try {
    const original = await recordBuild(runtime, {
      role: 'current',
      rawSource: 'https://poe.ninja/poe2/builds/league/example',
      snapshotContent: '<PathOfBuilding2>before</PathOfBuilding2>',
      snapshotExt: 'xml',
      buildData: equipmentBuild(),
    });
    const indexPath = join(runtime, 'guide-history', 'index.json');
    const index = JSON.parse(await readFile(indexPath, 'utf8'));
    delete index.entries[0].equipmentFingerprint;
    await writeFile(indexPath, JSON.stringify(index), 'utf8');

    const updated = await refreshHistoryBuild(runtime, original.id, {
      snapshotContent: '<PathOfBuilding2>updated</PathOfBuilding2>',
      snapshotExt: 'xml',
      buildData: equipmentBuild(['+35 to maximum Life']),
      previousEquipmentFingerprint: fingerprintEquippedItems(equipmentBuild()),
    });

    assert.equal(updated.equipmentChanged, true);
  } finally {
    await rm(runtime, { recursive: true, force: true });
  }
});
