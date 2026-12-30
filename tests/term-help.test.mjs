import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { attachTermHelpToGroups, resolveAffixTermHelp } from '../term-help.mjs';
import { enrichItemAffixes } from '../mod-affixes.mjs';
import { renderGameItemCard } from '../dist/game-item-card.js';
import { renderTermHelpContent } from '../dist/term-popover.js';

const rootDir = fileURLToPath(new URL('..', import.meta.url));

function makeFakeElement(tag, className = '', text) {
  return {
    tagName: String(tag).toUpperCase(),
    className,
    textContent: text != null ? String(text) : '',
    title: '',
    href: '',
    target: '',
    rel: '',
    src: '',
    alt: '',
    hidden: false,
    dataset: {},
    attrs: new Map(),
    children: [],
    classList: {
      set: new Set(),
      add(...names) { for (const n of names) this.set.add(n); },
      contains(n) { return this.set.has(n); },
    },
    get childNodes() { return this.children; },
    setAttribute(k, v) { this.attrs.set(k, String(v)); },
    getAttribute(k) { return this.attrs.get(k); },
    append(...nodes) { this.children.push(...nodes); },
    replaceChildren(...nodes) { this.children = [...nodes]; },
    addEventListener() {},
  };
}

function findAll(node, pred, out = []) {
  if (!node) return out;
  if (pred(node)) out.push(node);
  for (const child of node.children ?? []) findAll(child, pred, out);
  return out;
}

test('resolveAffixTermHelp resolves Pale Sovereign affinity with 7 rewards and trilingual URLs', () => {
  const help = resolveAffixTermHelp({
    linesByLang: {
      en: ['Grants Greater Defiance Affinity'],
      tw: ['賦予高階不屈親和'],
      cn: ['赋予高阶不屈亲和'],
    },
  });
  assert.ok(help);
  assert.equal(help.kind, 'affinity');
  assert.equal(help.rewards.length, 7);
  assert.ok(help.rewards[0].tw && help.rewards[0].cn && help.rewards[0].en);
  assert.match(help.badge.tw, /高階親和/);
  assert.match(help.dbUrls.tw, /poe2db\.tw\/tw\/Pale_Sovereigns_Demand/);
  assert.match(help.dbUrls.cn, /poe2db\.tw\/cn\/Pale_Sovereigns_Demand/);
  assert.match(help.dbUrls.en, /poe2db\.tw\/us\/Pale_Sovereigns_Demand/);
});

test('resolveAffixTermHelp resolves Mageblood legacy, passive options and granted skills', () => {
  const legacy = resolveAffixTermHelp({ linesByLang: { en: ['Legacy of Amethyst'] } });
  assert.ok(legacy);
  assert.equal(legacy.kind, 'legacy');
  assert.ok(legacy.description.tw && legacy.description.cn && legacy.description.en);
  assert.match(legacy.note.cn, /4 条魔遗/);
  assert.match(legacy.dbUrls.cn, /poe2db\.tw\/cn\/Mageblood/);

  const ring = resolveAffixTermHelp({ linesByLang: { en: ['Only affects Passives in Very Small Ring'] } });
  assert.ok(ring);
  assert.equal(ring.kind, 'unique_option');
  assert.match(ring.dbUrls.tw, /Controlled_Metamorphosis/);

  const fromNothing = resolveAffixTermHelp({
    linesByLang: { en: ['Passives in Radius of Ritual Cadence can be Allocated', 'without being connected to your tree'] },
  });
  assert.ok(fromNothing);
  assert.equal(fromNothing.kind, 'unique_option');
  assert.match(fromNothing.dbUrls.cn, /From_Nothing/);

  const skill = resolveAffixTermHelp({ linesByLang: { en: ['Grants Skill: Level 17 Fireball'] } });
  assert.ok(skill);
  assert.equal(skill.kind, 'skill');
  assert.deepEqual(skill.title, { en: 'Fireball', tw: '火球', cn: '火球' });
  assert.equal(resolveAffixTermHelp({ text: 'Ruby' }), null);
  assert.ok(skill.description.en);
  assert.match(skill.dbUrls.tw, /poe2db\.tw\/tw\/Fireball/);

  const groups = {
    implicits: [{ linesByLang: { en: ['Grants Skill: Level 17 Fireball'] }, dbUrls: { tw: 'https://poe2db.tw/tw/old' } }],
  };
  attachTermHelpToGroups(groups);
  assert.equal(groups.implicits[0].termHelp.kind, 'skill');
  assert.match(groups.implicits[0].dbUrls.tw, /Fireball/);
});

test('enrichItemAffixes attaches termHelp onto Pale Sovereign and Mageblood items', () => {
  const jewel = enrichItemAffixes({ rootDir }, {
    rarity: 'UNIQUE',
    type: 'Jewel',
    name: "Pale Sovereign's Demand",
    title: "Pale Sovereign's Demand",
    baseName: 'Diamond',
    properties: ['Item Level: 82', 'Limited to: 1'],
    mods: [
      'Grants Lesser Elusion Affinity',
      'Grants Moderate Thirst Affinity',
      'Grants Greater Defiance Affinity',
    ],
  });
  const others = jewel.affixData.groups.others;
  assert.equal(others.length, 3);
  for (const mod of others) {
    assert.equal(mod.termHelp?.kind, 'affinity');
    assert.ok(mod.termHelp.rewards.length >= 3);
  }
  assert.equal(others[2].termHelp.rewards.length, 7);

  const belt = enrichItemAffixes({ rootDir }, {
    rarity: 'UNIQUE',
    type: 'Belt',
    name: 'Mageblood',
    title: 'Mageblood',
    baseName: 'Heavy Belt',
    properties: ['Item Level: 82'],
    mods: ['Legacy of Amethyst'],
  });
  assert.equal(belt.affixData.groups.others[0].termHelp?.kind, 'legacy');
});

test('renderGameItemCard attaches _termHelp and renderTermHelpContent renders 7 rewards and DB link', () => {
  const enriched = enrichItemAffixes({ rootDir }, {
    rarity: 'UNIQUE',
    type: 'Jewel',
    name: "Pale Sovereign's Demand",
    title: "Pale Sovereign's Demand",
    baseName: 'Diamond',
    properties: ['Item Level: 82', 'Limited to: 1'],
    mods: ['Grants Greater Defiance Affinity'],
  });
  const record = {
    id: 'rec-pale',
    item: {
      rarity: 'UNIQUE',
      type: 'Jewel',
      title: "Pale Sovereign's Demand",
      baseName: 'Diamond',
      names: enriched.names,
      bases: enriched.bases,
      properties: enriched.properties,
      affixData: enriched.affixData,
    },
  };
  const card = renderGameItemCard(record, { make: makeFakeElement, lang: 'tw' });
  const termNodes = findAll(card, n => n.dataset?.hasTermHelp === '1');
  assert.equal(termNodes.length, 1);
  assert.equal(termNodes[0]._termHelp.kind, 'affinity');
  assert.ok(termNodes[0].dataset.dbUrl);
  assert.ok(termNodes[0].classList.contains('has-term-help'));

  const body = renderTermHelpContent(termNodes[0]._termHelp, { make: makeFakeElement, lang: 'tw' });
  const counts = findAll(body, n => n.className === 'term-pop-count');
  assert.equal(counts.length, 7);
  assert.equal(counts[0].textContent, '1 件');
  assert.equal(counts[6].textContent, '7 件');
  const dbLinks = findAll(body, n => n.className === 'term-pop-db-link');
  assert.equal(dbLinks.length, 1);
  assert.match(dbLinks[0].href, /poe2db\.tw\/tw\/Pale_Sovereigns_Demand/);
});
