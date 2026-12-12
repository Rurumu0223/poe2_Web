import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { getHistorySnapshot, listHistory, recordBuild, refreshHistoryBuild } from '../build-history.mjs';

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
