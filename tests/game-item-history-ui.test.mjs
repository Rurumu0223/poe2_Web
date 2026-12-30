import assert from 'node:assert/strict';
import test from 'node:test';
import { setupGameItemHistory } from '../dist/game-item-history.js';
import { fileURLToPath } from 'node:url';
import { parseGameItemClipboard } from '../game-item-import.mjs';

class FakeElement {
  constructor(tag, className = '', text = '') {
    this.tagName = tag;
    this.className = className;
    this.textContent = text;
    this.children = [];
    this.listeners = new Map();
    this.attributes = {};
    this.dataset = {};
    this.classList = {
      add: (...names) => {
        for (const name of names) {
          if (!this.className.split(/\s+/).includes(name)) {
            this.className = `${this.className} ${name}`.trim();
          }
        }
      },
      contains: name => this.className.split(/\s+/).includes(name),
    };
  }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this.children = [...nodes]; }
  addEventListener(name, callback) { this.listeners.set(name, callback); }
  setAttribute(name, value) { this.attributes[name] = value; }
  dispatch(name) { return this.listeners.get(name)?.({ stopPropagation() {} }); }
}

const find = (node, predicate) => {
  if (predicate(node)) return node;
  for (const child of node.children) {
    const match = find(child, predicate);
    if (match) return match;
  }
  return null;
};

const findAll = (node, predicate, out = []) => {
  if (predicate(node)) out.push(node);
  for (const child of node.children) findAll(child, predicate, out);
  return out;
};

test('quick capture shortcut records valid keys and supports cancel, disable and reset', async () => {
  const page = new FakeElement('section');
  const changes = [];
  setupGameItemHistory({
    $: id => id === 'game-items-page' ? page : null,
    make: (tag, classes, text) => new FakeElement(tag, classes, text),
    getLang: () => 'cn',
    api: async (path, opts) => {
      if (path.endsWith('/history')) return { items: [] };
      if (opts) changes.push(JSON.parse(opts.body).hotkey);
      return { nativeCapture: true, hotkey: changes.at(-1) ?? 'Ctrl+Alt+F9' };
    },
  });
  await new Promise(resolve => setTimeout(resolve, 0));
  const button = label => find(page, node => node.textContent === label);
  const edit = button('修改快捷键');
  const press = (key, code) => edit.listeners.get('keydown')({ ctrlKey: true, key, code, preventDefault() {}, stopPropagation() {} });
  edit.dispatch('click');
  await press('c', 'KeyC');
  await press('Escape', 'Escape');
  assert.deepEqual(changes, []);
  edit.dispatch('click');
  await press('d', 'KeyD');
  assert.ok(button('Ctrl+D'));
  await button('停用').dispatch('click');
  assert.ok(button('已停用'));
  await button('恢复默认').dispatch('click');
  assert.deepEqual(changes, ['Ctrl+D', 'off', 'Ctrl+Alt+F9']);
});

test('unique card shows defences, corruption and one wrapped aura with its range, keeping flavour only in the original', async () => {
  const page = new FakeElement('section');
  const record = parseGameItemClipboard(`稀有度: 傳奇
殞落之形
分層鎖甲
--------
護甲值: 596 (augmented)
閃避值: 539 (augmented)
--------
需求: 等級 54, 48 (unmet) 力量, 48 (unmet) 敏捷
--------
物品等級: 81
--------
{ 傳奇詞綴 — 攻擊,光環 }
你存在範圍內的友方獲得等同於
你主手武器傷害14(10-15)%的附加攻擊傷害
--------
「測試故事」
--------
已汙染`, { baseRoot: fileURLToPath(new URL('..', import.meta.url)) });
  let lang = 'tw';
  const controller = setupGameItemHistory({
    $: id => id === 'game-items-page' ? page : null,
    make: (tag, classes, text) => new FakeElement(tag, classes, text),
    api: async path => path.endsWith('/history') ? { items: [record] } : { nativeCapture: true },
    getLang: () => lang,
  });
  await new Promise(resolve => setTimeout(resolve, 0));
  const byClass = cls => findAll(page, el => el.classList.contains(cls)).map(el => el.textContent);
  assert.deepEqual(byClass('game-item-mod-group-title'), ['傳奇詞綴 (1)']);
  assert.deepEqual(byClass('is-corrupted'), ['已汙染']);
  assert.ok(byClass('game-item-spec').includes('護甲 596'));
  assert.ok(byClass('game-item-spec').includes('閃避 539'));
  assert.ok(byClass('game-item-spec').some(text => text.includes('48 (未達需求) 力量')));
  assert.deepEqual(byClass('game-item-mod-range'), ['(10–15)']);
  assert.match(byClass('game-item-mod-text')[0], /主手武器傷害14%/);
  assert.match(find(page, el => el.tagName === 'pre').textContent, /測試故事/);
  lang = 'cn';
  controller.rerenderLang();
  assert.deepEqual(byClass('is-corrupted'), ['已污染']);
  assert.match(byClass('game-item-mod-text')[0], /主手武器伤害14%/);
  lang = 'en';
  controller.rerenderLang();
  assert.deepEqual(byClass('is-corrupted'), ['Corrupted']);
  assert.match(byClass('game-item-mod-text')[0], /14% of your main hand Weapon/);
});

test('history item cards open the existing trade and crafting flows with the parsed snapshot', async () => {
  const page = new FakeElement('section');
  const badge = new FakeElement('span');
  const item = { title: 'Doom Loop', baseName: 'Iron Ring', rarity: 'RARE', itemLevel: 82, affixData: { groups: { prefixes: [], suffixes: [], implicits: [], others: [] } } };
  let traded;
  let crafted;
  const api = async path => path === '/api/game-items/history' ? { items: [{ id: 'record-1', capturedAt: new Date().toISOString(), item, warnings: [], rawText: 'copied text' }] } : { nativeCapture: false };
  const controller = setupGameItemHistory({
    $: id => id === 'game-items-page' ? page : id === 'nav-game-item-count' ? badge : null,
    make: (tag, className, content) => new FakeElement(tag, className, content ?? ''),
    api,
    getLang: () => 'cn',
    onTrade: value => { traded = value; },
    onCraft: value => { crafted = value; },
    onNotice() {},
  });
  controller.setVisible(true);
  await new Promise(resolve => setTimeout(resolve, 0));
  controller.setVisible(false);
  assert.equal(badge.textContent, '1');

  const tradeButton = find(page, node => node.tagName === 'button' && node.textContent === '市集搜索');
  const craftButton = find(page, node => node.tagName === 'button' && node.textContent === '通货制作');
  assert.ok(tradeButton);
  assert.ok(craftButton);
  tradeButton.dispatch('click');
  craftButton.dispatch('click');
  assert.equal(traded, item);
  assert.equal(crafted, item);
});

test('compact card renders rich affix badges, tiers, ranges, localized specs and EN hover-copy metadata', async () => {
  const page = new FakeElement('section');
  const badge = new FakeElement('span');
  const dbLinks = [];
  const item = {
    title: '遺忘 靈曲',
    names: { en: 'Oblivion Gnarl', tw: '遺忘 靈曲', cn: '遗忘 灵曲' },
    baseName: 'Paralysing Staff',
    bases: { en: 'Paralysing Staff', tw: '麻木長杖', cn: '麻痹长杖' },
    rarity: 'RARE',
    itemLevel: 81,
    quality: 20,
    sockets: 'Sockets: S S',
    fractured: true,
    properties: [
      'Quality: +20% (augmented)',
      'Requirements: 等級 64, 62 (augmented) 智慧',
      'Sockets: S S',
      'Item Level: 81',
      'Granted Skill: 等級 17 超能新星',
    ],
    affixData: {
      fractured: true,
      dbUrls: { tw: 'https://poe2db.tw/tw/Staves#ModifiersCalc', cn: 'https://poe2db.tw/cn/Staves#ModifiersCalc', en: 'https://poe2db.tw/us/Staves#ModifiersCalc' },
      groups: {
        implicits: [
          {
            text: '50% increased Spell Damage',
            lines: ['50% increased Spell Damage'],
            linesByLang: { tw: ['增加50%法術傷害'], cn: ['法术伤害提高 50%'], en: ['50% increased Spell Damage'] },
            tagKeys: ['rune'],
            tags: ['符文'],
            tagsByLang: { tw: ['符文'], cn: ['符文'], en: ['Rune'] },
            origin: { kind: 'rune', evidence: 'socket', names: { en: 'Greater Iron Rune', tw: '高階鍛鐵符文', cn: '高级钢铁符文' } },
          },
          {
            text: 'Grants Skill: Level 17 Enervating Nova',
            lines: ['Grants Skill: Level 17 Enervating Nova'],
            linesByLang: { tw: ['賦予技能: 等級 17 超能新星'], cn: ['赋予技能: 等级 17 超能新星'], en: ['Grants Skill: Level 17 Enervating Nova'] },
            tagKeys: ['implicit'],
            tags: ['基底'],
            tagsByLang: { tw: ['基底'], cn: ['基底'], en: ['Implicit'] },
          },
        ],
        prefixes: [
          {
            text: '+4 to Level of all Spell Skills',
            lines: ['+4 to Level of all Spell Skills'],
            linesByLang: { tw: ['+4全部法術技能等級'], cn: ['所有法术技能等级 +4'], en: ['+4 to Level of all Spell Skills'] },
            tier: 1, tierCount: 4, ilvlReq: 78, rangeText: '4', families: ['IncreaseSocketedGemLevel'],
            sourceFlags: ['fractured'], tagKeys: ['fractured'], tags: ['破裂'], tagsByLang: { tw: ['破裂'], cn: ['破裂'], en: ['Fractured'] },
          },
          {
            text: 'Gain 60% of Damage as Extra Cold Damage',
            lines: ['Gain 60% of Damage as Extra Cold Damage'],
            linesByLang: { tw: ['獲得等同於傷害60%的額外冰冷傷害'], cn: ['获得等同于60%伤害的额外冰霜伤害'], en: ['Gain 60% of Damage as Extra Cold Damage'] },
            tier: 1, tierCount: 6, ilvlReq: 80, rangeText: '55–60', rollPct: 100, families: ['ColdDamage'],
            sourceFlags: ['desecrated'], tagKeys: ['desecrated'], tags: ['褻瀆'], tagsByLang: { tw: ['褻瀆'], cn: ['亵渎'], en: ['Desecrated'] },
          },
        ],
        suffixes: [
          {
            text: 'Gain 15% of Elemental Damage as Extra Cold Damage / 40% increased Cast Speed',
            lines: ['Gain 15% of Elemental Damage as Extra Cold Damage', '40% increased Cast Speed'],
            linesByLang: { tw: ['獲得等同於15%元素傷害的額外冰冷傷害', '增加40%施法速度'], en: ['Gain 15% of Elemental Damage as Extra Cold Damage', '40% increased Cast Speed'] },
            ilvlReq: 65, rangeText: '11–16 / 39–47', families: ['IncreasedCastSpeed'],
            tagKeys: ['alloy'], tags: ['合金'], tagsByLang: { tw: ['合金'], cn: ['合金'], en: ['Alloy'] },
            origin: { kind: 'alloy', evidence: 'inferred', names: { en: 'Transcendent Alloy', tw: '超凡合金', cn: '超凡合金' } },
          },
        ],
        others: [],
      },
    },
  };
  let removedId = null;
  const api = async (path, opts) => {
    if (opts?.method === 'DELETE' && path.includes('/history/')) {
      removedId = decodeURIComponent(path.split('/').at(-1));
      return { removed: true, count: 0 };
    }
    return path === '/api/game-items/history'
      ? { items: [{ id: 'rec-staff', parserVersion: 4, capturedAt: '2026-12-26T01:34:03.000Z', item, warnings: [], rawText: 'raw' }] }
      : { nativeCapture: true };
  };
  const controller = setupGameItemHistory({
    $: id => id === 'game-items-page' ? page : id === 'nav-game-item-count' ? badge : null,
    make: (tag, className, content) => new FakeElement(tag, className, content ?? ''),
    makeDbLink: (url, label) => { dbLinks.push({ url, label }); return new FakeElement('a', 'db-link', ''); },
    api,
    getLang: () => 'tw',
    onNotice() {},
  });
  controller.setVisible(true);
  await new Promise(resolve => setTimeout(resolve, 0));
  controller.setVisible(false);

  const card = find(page, n => n.classList.contains('game-item-card'));
  assert.equal(card?.dataset.rarity, 'rare');
  const specTexts = findAll(card, n => n.classList.contains('game-item-spec')).map(n => n.textContent);
  assert.ok(specTexts.includes('物等 81'));
  assert.ok(specTexts.includes('前 2 · 後 1'));
  assert.ok(specTexts.includes('Q20%'));
  assert.ok(specTexts.includes('插槽 S S'));
  assert.ok(specTexts.some(s => s.startsWith('需求 等級 64, 62 智慧')));
  assert.ok(!specTexts.some(s => /Quality:|Granted Skill:|Item Level:|Requirements:/i.test(s)));

  const impHeading = find(card, n => n.classList.contains('game-item-mod-group-title'));
  assert.equal(impHeading?.textContent, '基底與符文 (2)');
  const tagTexts = findAll(card, n => n.classList.contains('affix-tag')).map(n => n.textContent);
  assert.ok(tagTexts.includes('高階鍛鐵符文'));
  assert.ok(tagTexts.includes('基底'));
  assert.ok(tagTexts.includes('破裂'));
  assert.ok(tagTexts.includes('褻瀆'));
  assert.ok(tagTexts.includes('可能來自超凡合金'));

  const modRows = findAll(card, n => n.classList.contains('game-item-mod'));
  assert.ok(modRows.some(m => m.classList.contains('is-fractured')));
  assert.ok(modRows.some(m => m.classList.contains('is-desecrated')));
  assert.ok(find(card, n => n.classList.contains('is-max-roll') && n.textContent.includes('滿')));
  assert.ok(find(card, n => n.classList.contains('affix-level-pill') && n.textContent === 'L78'));
  assert.ok(find(card, n => n.dataset.enOriginal === 'Gain 60% of Damage as Extra Cold Damage'));
  assert.ok(dbLinks.length >= 1);

  const removeBtn = find(card, n => n.classList.contains('game-item-remove'));
  assert.ok(removeBtn);
  removeBtn.dispatch('click');
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(removedId, 'rec-staff');
});

test('non-craftable Time-Lost jewel card keeps trade enabled and disables craft with tooltip', async () => {
  const page = new FakeElement('section');
  const badge = new FakeElement('span');
  let crafted = null;
  let traded = null;
  const item = {
    title: 'Storm Eye',
    baseName: 'Time-Lost Sapphire',
    rarity: 'RARE',
    itemLevel: 82,
    craftable: false,
    affixData: { groups: { prefixes: [], suffixes: [], implicits: [], others: [] } },
  };
  const api = async path => path === '/api/game-items/history'
    ? { items: [{ id: 'rec-tl', parserVersion: 7, capturedAt: new Date().toISOString(), item, warnings: [], rawText: 'raw' }] }
    : { nativeCapture: true };
  const controller = setupGameItemHistory({
    $: id => id === 'game-items-page' ? page : id === 'nav-game-item-count' ? badge : null,
    make: (tag, className, content) => new FakeElement(tag, className, content ?? ''),
    api,
    getLang: () => 'cn',
    onTrade: value => { traded = value; },
    onCraft: value => { crafted = value; },
    onNotice() {},
  });
  controller.setVisible(true);
  await new Promise(resolve => setTimeout(resolve, 0));
  controller.setVisible(false);

  const tradeButton = find(page, n => n.tagName === 'button' && n.textContent === '市集搜索');
  const craftButton = find(page, n => n.tagName === 'button' && n.textContent === '通货制作');
  assert.equal(tradeButton?.disabled, false);
  assert.equal(craftButton?.disabled, true);
  assert.match(craftButton?.title ?? '', /暂不支持通货制作/);
  tradeButton.dispatch('click');
  craftButton.dispatch('click');
  assert.equal(traded, item);
  assert.equal(crafted, null);
});

test('shortcut recording modal shows live keycaps, explains rejection reasons and supports trilingual copy', async () => {
  const page = new FakeElement('section');
  const changes = [];
  let lang = 'cn';
  const controller = setupGameItemHistory({
    $: id => id === 'game-items-page' ? page : null,
    make: (tag, classes, text) => new FakeElement(tag, classes, text),
    getLang: () => lang,
    api: async (path, opts) => {
      if (path.endsWith('/history')) return { items: [] };
      if (opts) changes.push(JSON.parse(opts.body).hotkey);
      return { nativeCapture: true, hotkey: changes.at(-1) ?? 'Alt+V' };
    },
  });
  await new Promise(resolve => setTimeout(resolve, 0));

  const getOverlay = () => find(page, n => n.classList.contains('game-item-hotkey-overlay'));
  const getCaps = () => findAll(getOverlay(), n => n.classList.contains('game-item-hotkey-cap')).map(n => n.textContent);
  const getReason = () => find(getOverlay(), n => n.classList.contains('game-item-hotkey-reason'));
  const getStage = () => find(getOverlay(), n => n.classList.contains('game-item-hotkey-stage'));
  const getEdit = () => find(page, n => n.tagName === 'button' && ['修改快捷键', '修改快捷鍵', 'Change shortcut'].includes(n.textContent));
  const fire = (extra) => getEdit().listeners.get('keydown')({ preventDefault() {}, stopPropagation() {}, ...extra });

  // Open modal and inspect waiting state
  getEdit().dispatch('click');
  assert.ok(getOverlay());
  assert.deepEqual(getCaps(), []);
  assert.equal(getReason().hidden, true);

  // Modifier held alone shows live keycap without saving
  await fire({ altKey: true, key: 'Alt', code: 'AltLeft' });
  assert.deepEqual(getCaps(), ['Alt']);
  assert.ok(getStage().classList.contains('is-holding'));
  assert.equal(getReason().hidden, true);

  // Alt+C shows [Alt] + [C] and explains Ctrl+Alt+C collision
  await fire({ altKey: true, key: 'c', code: 'KeyC' });
  assert.deepEqual(getCaps(), ['Alt', 'C']);
  assert.ok(getStage().classList.contains('is-invalid'));
  assert.equal(getReason().hidden, false);
  assert.match(getReason().textContent, /Ctrl\+Alt\+C/);
  assert.deepEqual(changes, []);

  // Shift, Win, F12, bare Q, and unsupported key each show specific reason
  await fire({ shiftKey: true, key: 'F9', code: 'F9' });
  assert.deepEqual(getCaps(), ['Shift', 'F9']);
  assert.match(getReason().textContent, /Shift/);

  await fire({ metaKey: true, key: 'd', code: 'KeyD' });
  assert.deepEqual(getCaps(), ['Win', 'D']);
  assert.match(getReason().textContent, /Win/);

  await fire({ key: 'F12', code: 'F12' });
  assert.deepEqual(getCaps(), ['F12']);
  assert.match(getReason().textContent, /F12/);

  await fire({ key: 'q', code: 'KeyQ' });
  assert.deepEqual(getCaps(), ['Q']);
  assert.match(getReason().textContent, /Alt\+Q/);

  await fire({ key: ' ', code: 'Space' });
  assert.deepEqual(getCaps(), ['Space']);
  assert.match(getReason().textContent, /Space/);
  assert.deepEqual(changes, []);

  // Escape closes overlay cleanly
  await fire({ key: 'Escape', code: 'Escape' });
  assert.equal(getOverlay(), null);

  // Verify tw & en rejection messages
  lang = 'tw';
  controller.rerenderLang();
  getEdit().dispatch('click');
  await fire({ altKey: true, key: 'c', code: 'KeyC' });
  assert.match(getReason().textContent, /Ctrl\+Alt\+C/);
  assert.match(getReason().textContent, /衝突/);
  await fire({ key: 'Escape', code: 'Escape' });

  lang = 'en';
  controller.rerenderLang();
  getEdit().dispatch('click');
  await fire({ altKey: true, key: 'c', code: 'KeyC' });
  assert.match(getReason().textContent, /Ctrl\+Alt\+C/);
  assert.match(getReason().textContent, /physical C/i);

  // Valid key saves and closes overlay
  await fire({ key: 'F6', code: 'F6' });
  assert.equal(getOverlay(), null);
  assert.deepEqual(changes, ['F6']);
  assert.ok(find(page, n => n.tagName === 'kbd' && n.textContent === 'F6'));
});

test('focusRecord highlights the matching item card and scrolls it into view', async () => {
  const page = new FakeElement('section');
  let scrolled = 0;
  const make = (tag, classes, text) => {
    const el = new FakeElement(tag, classes, text);
    el.scrollIntoView = () => {
      assert.equal(find(page, node => node === el), el, 'scroll only after the card is mounted');
      scrolled += 1;
    };
    return el;
  };
  const itemA = { title: 'Alpha Ring', baseName: 'Iron Ring', rarity: 'RARE', itemLevel: 80, affixData: { groups: { prefixes: [], suffixes: [], implicits: [], others: [] } } };
  const itemB = { title: 'Beta Ring', baseName: 'Ruby Ring', rarity: 'RARE', itemLevel: 82, affixData: { groups: { prefixes: [], suffixes: [], implicits: [], others: [] } } };
  const controller = setupGameItemHistory({
    $: id => id === 'game-items-page' ? page : null,
    make,
    getLang: () => 'cn',
    api: async path => path.endsWith('/history')
      ? {
          items: [
            { id: 'rec-a', capturedAt: new Date().toISOString(), item: itemA, warnings: [], rawText: 'a' },
            { id: 'rec-b', capturedAt: new Date().toISOString(), item: itemB, warnings: [], rawText: 'b' },
          ],
        }
      : { nativeCapture: true },
  });
  await new Promise(resolve => setTimeout(resolve, 0));

  const found = await controller.focusRecord('rec-b');
  assert.equal(found, true);
  assert.equal(scrolled, 1);
  const cards = findAll(page, n => n.classList.contains('game-item-card'));
  assert.equal(cards.find(c => c.dataset.recordId === 'rec-a').classList.contains('is-focused-from-overlay'), false);
  assert.equal(cards.find(c => c.dataset.recordId === 'rec-b').classList.contains('is-focused-from-overlay'), true);
});
