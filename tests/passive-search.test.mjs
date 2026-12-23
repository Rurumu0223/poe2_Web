import assert from 'node:assert/strict';
import test from 'node:test';
import { searchPassiveNodes } from '../dist/passive-search.js';

const nodes = [
  { id: 10, names: { en: 'Cold Damage', cn: '冰冷伤害', tw: '冰冷傷害' } },
  { id: 20, names: { en: 'Cold Resistance', cn: '冰冷抗性', tw: '冰冷抗性' } },
  { id: 30, names: { en: 'Spell Damage', cn: '法术伤害', tw: '法術傷害' } },
];

test('passive search matches English, simplified, and traditional names', () => {
  assert.equal(searchPassiveNodes(nodes, 'cold dam').items[0].id, 10);
  assert.equal(searchPassiveNodes(nodes, '冰冷伤害').items[0].id, 10);
  assert.equal(searchPassiveNodes(nodes, '冰冷傷害').items[0].id, 10);
  assert.equal(searchPassiveNodes(nodes, 'binglengshanghai').items[0].id, 10);
});

test('passive search accepts full pinyin, initials, partial input, and result limits', () => {
  assert.equal(searchPassiveNodes(nodes, 'blsh').items[0].id, 10);
  assert.equal(searchPassiveNodes(nodes, 'fssh').items[0].id, 30);
  assert.equal(searchPassiveNodes(nodes, 'bingleng').items.some(node => node.id === 20), true);
  const limited = searchPassiveNodes(nodes, '冰冷', 1);
  assert.equal(limited.items.length, 1);
  assert.equal(limited.count, 2);
  assert.deepEqual(searchPassiveNodes(nodes, '   '), { items: [], count: 0 });
});
