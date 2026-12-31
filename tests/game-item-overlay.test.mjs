import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { parseGameItemClipboard } from '../game-item-import.mjs';
import { bindOverlayHost, setupGameItemOverlay } from '../dist/game-item-overlay.js';

const rootDir = fileURLToPath(new URL('..', import.meta.url));

class FakeElement {
  constructor(tag, className = '', text = '') {
    this.tagName = tag;
    this.className = className;
    this.textContent = text;
    this.children = [];
    this.listeners = new Map();
    this.attributes = {};
    this.dataset = {};
    this.hidden = false;
    this.style = { setProperty(k, v) { this[k] = v; } };
    this.classList = {
      add: (...names) => {
        const set = new Set(this.className.split(/\s+/).filter(Boolean));
        for (const name of names) set.add(name);
        this.className = [...set].join(' ');
      },
      remove: (...names) => {
        const set = new Set(this.className.split(/\s+/).filter(Boolean));
        for (const name of names) set.delete(name);
        this.className = [...set].join(' ');
      },
      contains: name => this.className.split(/\s+/).includes(name),
    };
  }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this.children = [...nodes]; }
  addEventListener(name, callback) { this.listeners.set(name, callback); }
  setAttribute(name, value) { this.attributes[name] = value; }
  contains(node) {
    if (node === this) return true;
    return this.children.some(child => child?.contains?.(node));
  }
  remove() {}
  dispatch(name, event = {}) {
    return this.listeners.get(name)?.({ target: this, preventDefault() {}, stopPropagation() {}, ...event });
  }
}

const find = (node, predicate) => {
  if (!node) return null;
  if (predicate(node)) return node;
  for (const child of node.children ?? []) {
    const match = find(child, predicate);
    if (match) return match;
  }
  return null;
};

const findAll = (node, predicate, out = []) => {
  if (!node) return out;
  if (predicate(node)) out.push(node);
  for (const child of node.children ?? []) findAll(child, predicate, out);
  return out;
};

const staffRecord = {
  id: 'rec-staff',
  capturedAt: '2026-12-30T16:00:00.000Z',
  ...parseGameItemClipboard(`稀有度: 稀有
遺忘 靈曲
麻木長杖
--------
品質: +20% (augmented)
--------
插槽: S S
--------
物品等級: 81
--------
+4 全部法術技能等級
增加 101% 法術暴擊率`, { baseRoot: rootDir }),
};

const ringRecord = {
  id: 'rec-ring',
  capturedAt: '2026-12-30T16:01:00.000Z',
  ...parseGameItemClipboard(`Rarity: Rare
Doom Loop
Iron Ring
--------
Item Level: 82
--------
+94 to maximum Life
+34% to Fire Resistance`, { baseRoot: rootDir }),
};

test('hotkey overlay only opens Trade on demand without an extension and never requests prices', async () => {
  const root = new FakeElement('main', 'item-overlay-root');
  const requests = [], opened = [];
  const overlay = setupGameItemOverlay({ root, initialLang: 'cn', make: (...args) => new FakeElement(...args),
    closeDelayMs: 0, onClose() {}, onOpenInWeb: (_, url) => opened.push(url),
    api: async (path, options) => {
      requests.push(path);
      assert.equal(options.headers['X-Item-Overlay'], '1');
      return { ...staffRecord, overlayListings: false };
    } });
  await overlay.loadRecord('rec-staff');
  assert.deepEqual(requests, ['/api/game-items/history/rec-staff']);
  assert.deepEqual(opened, []);
  assert.equal(find(root, n => n.classList.contains('trade-live')), null);
  find(root, n => n.classList.contains('item-overlay-market')).dispatch('click');
  assert.deepEqual(opened, ['/?page=game-items&action=trade&recordId=rec-staff']);
});

test('comparison link targets the captured record without a trade extension', async () => {
  const root = new FakeElement('main', 'item-overlay-root');
  const opened = [];
  const overlay = setupGameItemOverlay({ root, initialLang: 'cn', make: (...args) => new FakeElement(...args),
    closeDelayMs: 0, onClose() {}, onOpenInWeb: (_, url) => opened.push(url),
    api: async () => ({ ...staffRecord, overlayListings: false }) });
  await overlay.loadRecord('rec-staff');
  find(root, n => n.classList.contains('item-overlay-compare')).dispatch('click');
  assert.deepEqual(opened, ['/?page=game-items&action=compare&recordId=rec-staff']);
});

test('hotkey immediately starts one lookup below the item, ignores re-renders and cancels on swap', async () => {
  const root = new FakeElement('main', 'item-overlay-root');
  let reply, signal, calls = 0;
  const overlay = setupGameItemOverlay({ root, initialLang: 'cn', make: (tag, cls, text) => new FakeElement(tag, cls, text),
    api: async (path, options) => {
      if (path.endsWith('rec-ring')) return ringRecord;
      if (path.endsWith('rec-staff')) return { ...staffRecord, overlayListings: true };
      assert.equal(path, '/api/trade/overlay-quote');
      assert.deepEqual(JSON.parse(options.body), { recordId: 'rec-staff' });
      signal = options.signal;
      calls++;
      return new Promise(resolve => { reply = resolve; });
    } });
  await overlay.loadRecord('rec-staff');
  assert.equal(calls, 1);
  const shell = root.children[0];
  assert.ok(shell.children[1].classList.contains('item-overlay-body'));
  assert.ok(shell.children[2].classList.contains('item-overlay-quote'));
  assert.match(find(root, n => n.classList.contains('trade-live')).textContent, /后台读取/);
  overlay.setLang('tw');
  overlay.setLang('cn');
  assert.equal(calls, 1);
  const result = { status: 'ok', rows: [{ amount: 3, currency: 'divine', base: 'Roaring Staff' }] };
  reply(result);
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(find(root, n => n.textContent === '3 神圣石'));
  const next = find(root, n => n.textContent === '重新查价').dispatch('click');
  assert.equal(calls, 2);
  await overlay.loadRecord('rec-ring');
  assert.equal(signal.aborted, true);
  reply(result);
  await next;
  assert.equal(find(root, n => n.textContent === '3 神圣石'), null);
});

test('overlay loads exact record, swaps consecutively, ignores stale responses and clears on failure', async () => {
  const root = new FakeElement('main', 'item-overlay-root');
  const popover = new FakeElement('div', 'item-overlay-en-popover');
  const resolvers = new Map();
  let fetchCount = 0;
  let closed = 0;
  const copied = [];
  const opened = [];

  const overlay = setupGameItemOverlay({
    root,
    popover,
    make: (tag, cls, text) => new FakeElement(tag, cls, text),
    initialLang: 'tw',
    closeDelayMs: 5,
    copyText: async text => { copied.push(text); return true; },
    onOpenInWeb: (record, url) => { opened.push({ id: record.id, url }); },
    onClose: () => { closed += 1; },
    api: path => {
      fetchCount += 1;
      const id = decodeURIComponent(path.split('/').at(-1));
      if (id === 'missing') return Promise.reject(Object.assign(new Error('未找到对应的装备记录。'), { status: 404 }));
      if (id === 'slow-old') return new Promise(resolve => resolvers.set(id, resolve));
      if (id === 'rec-staff') return Promise.resolve(staffRecord);
      if (id === 'rec-ring') return Promise.resolve(ringRecord);
      return Promise.reject(new Error(`unexpected ${path}`));
    },
  });

  // Load first item
  await overlay.loadRecord('rec-staff', { side: 'right' });
  assert.equal(root.dataset.side, 'right');
  assert.equal(overlay.getState().recordId, 'rec-staff');
  assert.equal(find(root, n => n.classList.contains('item-overlay-bar')).attributes['data-tauri-drag-region'], 'deep');
  assert.equal(find(root, n => n.classList.contains('item-overlay-bar-right')).attributes['data-tauri-drag-region'], 'false');
  assert.match(find(root, n => n.classList.contains('game-item-title')).textContent, /遺忘 靈曲/);
  assert.ok(find(root, n => n.classList.contains('item-overlay-shell')).classList.contains('is-entering'));

  // Switch language without refetching
  const beforeLangFetch = fetchCount;
  overlay.setLang('cn');
  assert.equal(fetchCount, beforeLangFetch);
  assert.equal(find(root, n => n.classList.contains('item-overlay-badge')).children[1].textContent, '实时识别');
  overlay.setLang('en');
  assert.equal(fetchCount, beforeLangFetch);
  assert.equal(find(root, n => n.classList.contains('item-overlay-badge')).children[1].textContent, 'Captured');

  // Toggle raw text and copy raw
  const rawBtn = find(root, n => n.tagName === 'button' && n.textContent === 'Show raw');
  rawBtn.dispatch('click');
  assert.ok(find(root, n => n.classList.contains('item-overlay-raw-drawer')));
  const copyBtn = find(root, n => n.tagName === 'button' && n.textContent === 'Copy raw');
  await copyBtn.dispatch('click');
  assert.equal(copied.length, 1);
  assert.match(copied[0], /遺忘 靈曲/);

  // Consecutive replacement updates side and triggers swap state
  await overlay.loadRecord('rec-ring', { side: 'left' });
  assert.equal(root.dataset.side, 'left');
  assert.equal(overlay.getState().recordId, 'rec-ring');
  assert.equal(find(root, n => n.classList.contains('game-item-title')).textContent, 'Doom Loop');
  assert.ok(find(root, n => n.classList.contains('item-overlay-shell')).classList.contains('is-swapping'));

  // Open in Web Game Items page hands off exact recordId and closes overlay
  const openWebBtn = find(root, n => n.classList.contains('item-overlay-open-web'));
  assert.ok(openWebBtn);
  openWebBtn.dispatch('click');
  assert.equal(opened.length, 1);
  assert.equal(opened[0].id, 'rec-ring');
  assert.match(opened[0].url, /\/\?page=game-items&recordId=rec-ring$/);
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(closed, 1);

  // Stale out-of-order response must NOT overwrite newer record
  const slowPromise = overlay.loadRecord('slow-old', { side: 'right' });
  assert.equal(overlay.getState().recordId, null);
  assert.equal(find(root, n => n.classList.contains('item-overlay-open-web')), null);
  assert.equal(find(root, n => n.classList.contains('game-item-card')), null);
  await overlay.loadRecord('rec-staff', { side: 'right' });
  resolvers.get('slow-old')(ringRecord);
  await slowPromise;
  assert.equal(overlay.getState().recordId, 'rec-staff');

  const mismatch = overlay.loadRecord('slow-old');
  resolvers.get('slow-old')(ringRecord);
  assert.equal(await mismatch, null);
  assert.equal(overlay.getState().recordId, null);
  await overlay.loadRecord('rec-staff');

  // Failed fetch must clear previous item immediately (never show stale card)
  await overlay.loadRecord('missing', { side: 'left' });
  assert.equal(overlay.getState().recordId, null);
  assert.equal(find(root, n => n.classList.contains('game-item-card')), null);
  assert.match(find(root, n => n.classList.contains('item-overlay-state')).children[0].textContent, /未找到/);

  // Close button adds closing class and invokes onClose
  const closeBtn = find(root, n => n.classList.contains('item-overlay-close'));
  closeBtn.dispatch('click');
  assert.ok(find(root, n => n.classList.contains('item-overlay-shell')).classList.contains('is-closing'));
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(closed, 2);

  // Explicit clear empties root
  overlay.clear();
  assert.deepEqual(root.children, []);
  assert.equal(findAll(root, () => true).length - 1, 0);
});

test('native overlay only shows the latest mounted card, never a dismissed or late result', async () => {
  const root = new FakeElement('main');
  const messages = [];
  const host = { __TAURI_INTERNALS__: { invoke: (command, args) => {
    assert.equal(command, 'overlay_visibility');
    messages.push([args.seq, args.visible]);
  } } };
  let resolveSlow;
  const controller = setupGameItemOverlay({
    root, make: (...args) => new FakeElement(...args), initialLang: 'cn',
    api: path => path.endsWith('slow') ? new Promise(resolve => { resolveSlow = resolve; }) : Promise.resolve(ringRecord),
    closeDelayMs: 0, onClose: () => close(),
  });
  const close = bindOverlayHost(host, controller);
  const slow = host.__poe2OverlayLoad('slow', 'left', 1);
  await host.__poe2OverlayLoad('rec-ring', 'right', 2);
  resolveSlow({ ...staffRecord, id: 'slow' });
  await slow;
  await host.__poe2OverlayLoad('rec-staff', 'left', 1);
  assert.equal(controller.getState().recordId, 'rec-ring');
  assert.equal(findAll(root, el => el.classList.contains('game-item-card')).length, 1);
  find(root, el => el.classList.contains('item-overlay-close')).dispatch('click');
  assert.deepEqual(messages, [[2, true], [2, false]]);
  const pending = host.__poe2OverlayLoad('slow', 'left', 3);
  host.__poe2OverlayClear();
  resolveSlow({ ...staffRecord, id: 'slow' });
  await pending;
  assert.deepEqual(root.children, []);
  assert.equal(messages.length, 2);
  await host.__poe2OverlayLoad(null, 'right', 4);
  assert.match(controller.getState().errorMessage, /剪贴板/);
  assert.deepEqual(messages.at(-1), [4, true]);
});
