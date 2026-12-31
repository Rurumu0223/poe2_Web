import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { EventEmitter } from 'node:events';
import { createOverlayQuotes } from '../trade-overlay.mjs';
import { searchListings } from '../dist/trade-market.js';

const read = file => readFileSync(new URL('../extensions/trade-listings/' + file, import.meta.url), 'utf8');
const league = 'Conquerors of Wraeclast';
const url = 'https://www.pathofexile.com/trade2/search/poe2/' + encodeURIComponent(league) + '?q=' +
  encodeURIComponent(JSON.stringify({ query: { status: { option: 'securable' }, type: 'Roaring Staff',
    stats: [{ type: 'and', filters: [{ id: 'skill.unleash', value: { min: 18 } }] }] }, sort: { price: 'asc' } }));
const info = { tradeUrl: url, prefillVerified: true, realm: 'intl', league };
const make = (tag, className, textContent) => Object.assign(new EventTarget(), {
  tag, className, textContent, children: [], append(...nodes) { this.children.push(...nodes); },
  replaceChildren(...nodes) { this.children = nodes; },
});

test('only the latest user search can populate the price list, without merging equal prices', () => {
  const button = make('button'), list = make('div'), jobs = [];
  const start = data => searchListings(button, data, list, make, 'cn');
  const respond = (i, status) => button.dispatchEvent(new CustomEvent('poe2-listings-result', {
    detail: { id: jobs[i].id, status, rows: [3, 7, 7, 120].map(amount =>
      ({ base: 'Roaring Staff', currency: 'Divine Orb', amount, ilvl: 80 })) },
  }));
  assert.equal(start({ ...info, requiresConfirmation: true }), false);
  assert.equal(start({ ...info, prefillVerified: false }), false);
  assert.equal(start(info), false);
  assert.equal(list.children.length, 0);
  button.addEventListener('poe2-listings-open', e => { jobs.push(e.detail); e.preventDefault(); });
  assert.equal(start(info), true);
  assert.equal(start(info), true);
  assert.equal(jobs[0].url, url);
  respond(0, 'empty');
  assert.match(list.textContent, /后台读取/);
  respond(1, 'ok');
  assert.deepEqual(list.children.slice(1).map(line => line.children[0].textContent),
    ['3 神圣石', '7 神圣石', '7 神圣石', '120 神圣石']);
  start(info);
  respond(2, 'closed');
  assert.match(list.textContent, /已关闭/);
});

test('MV3 worker binds one exact prefill navigation to one initiating document and drops unrelated tabs', async () => {
  let listener, closed;
  const session = {}, sent = [], opened = [], removed = [];
  const chrome = {
    storage: { session: { set: async patch => Object.assign(session, patch), get: async () => session,
      remove: async name => delete session[name] } },
    runtime: { onMessage: { addListener(fn) { listener = fn; } } },
    alarms: { create() {}, clear() {}, onAlarm: { addListener() {} } },
    tabs: { create: async options => { assert.equal(options.active, false); return { id: 3 }; }, update: async (id, { url }) => opened.push([id, url]),
      get: async () => ({ active: false, pinned: false, status: 'complete' }),
      remove: async tab => removed.push(tab),
      sendMessage: async (...args) => args[1].type === 'close-if-untouched' ? true : sent.push(args),
      onRemoved: { addListener(fn) { closed = fn; } } },
  };
  runInNewContext(read('worker.js'), { chrome, URL });
  const send = (tab, url, msg, frameId = 0) => new Promise(resolve => listener(msg,
    { tab: { id: tab }, url, frameId, documentId: 'doc-' + tab }, resolve));
  const local = 'http://127.0.0.1:4938/';
  const open = { type: 'open', id: crypto.randomUUID(), url };
  assert.equal(await send(1, local, open, 1), false);
  assert.equal(await send(1, 'https://example.com/', open), false);
  assert.equal(await send(1, local, { ...open, url: url.replace('com/', 'com.invalid/') }), false);
  assert.equal(await send(1, local, { ...open, url: url + '&q=second' }), false);
  assert.equal(await send(1, local, open), true);
  assert.deepEqual(opened, [[3, url]]);
  assert.equal(await send(3, url + 'other', { type: 'ready' }), false);
  assert.equal((await send(3, url, { type: 'ready' })).url, url);
  const report = { type: 'report', status: 'empty', url };
  assert.equal(await send(2, url, report), false);
  assert.equal(await send(3, url, report), true);
  assert.equal(await send(3, url, report), false);
  assert.equal(sent.length, 1);
  assert.equal(sent[0][0], 1);
  assert.equal(sent[0][1].id, open.id);
  assert.equal(sent[0][2].documentId, 'doc-1');
  assert.deepEqual(session, {});
  await send(1, local, open);
  await closed(3);
  assert.equal(sent.at(-1)[1].status, 'closed');
  assert.deepEqual(removed, []);
  await send(1, local, open);
  await send(3, url, { ...report, untouched: true });
  assert.deepEqual(removed, [3]);
  await send(1, local, open);
  await send(3, url, { ...report, untouched: true, status: 'verify' });
  assert.deepEqual(removed, [3]);
});

test('overlay forwards one compiled link, discards stale prices and drops fields outside the price list', async () => {
  const service = createOverlayQuotes();
  let job;
  const stream = Object.assign(new EventEmitter(), {
    writeHead() {}, write(text) { if (text.startsWith('data: ')) job = JSON.parse(text.slice(6)); }, end() {},
  });
  const response = new EventEmitter();
  const lookup = () => service.lookup('record', async (id, selected) => {
    assert.equal(id, 'record');
    assert.equal(selected, league);
    return { ...info, ready: true };
  }, response);
  assert.equal((await lookup()).status, 'offline');
  assert.equal(service.available, false);
  service.connect(stream, 'intl', league);
  assert.equal(service.available, true);
  assert.equal((await service.lookup('id', () => ({ ...info, ready: true, requiresConfirmation: true }), response)).status, 'blocked');
  const first = lookup();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(job.url, url);
  const old = job.id;
  assert.equal((await lookup()).status, 'busy');
  response.emit('close');
  assert.equal((await first).status, 'closed');
  const second = lookup();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(service.complete({ id: old, status: 'empty' }), false);
  assert.equal(service.complete({ id: job.id, status: 'ok', rows: [{ amount: 3, currency: 'divine',
    base: 'Roaring Staff', unrelated: 'discard' }] }), true);
  assert.deepEqual((await second).rows, [{ amount: 3, currency: 'divine', base: 'Roaring Staff', name: '', ilvl: null }]);
  service.close();
  assert.equal(service.available, false);
});

test('visible listing parser reads only the price and item labels, including icon units', () => {
  const chrome = { runtime: { sendMessage: async () => false } };
  const { listing, readPrice } = runInNewContext(read('listings.js') + '\n;({listing, readPrice})',
    { chrome, document: { addEventListener() {} }, getComputedStyle: () => ({ visibility: 'visible' }) });
  assert.equal(readPrice('Buyout Price: 1,200 × Exalted Orb').amount, 1200);
  assert.equal(readPrice('~price 1.5 divine').amount, 1.5);
  assert.equal(readPrice('3×', 'Divine Orb').currency, 'Divine Orb');
  for (const bad of ['+94 to Life', '1/3 div', '3 divine 100 gold', '0 divine', '30']) assert.equal(readPrice(bad), null);
  const element = innerText => ({ innerText, getClientRects: () => [1] });
  const card = {
    querySelectorAll(selector) {
      if (selector.includes('header-line')) return [element('Frost Weaver'), element('Roaring Staff')];
      if (selector.includes('ilvl')) return [element('Item Level: 81')];
      if (selector.includes('.price')) return [{ ...element('Buyout Price: 3×'), querySelector: s => s.includes('img') ? { alt: 'Divine Orb' } : null }];
      throw new Error('Unexpected field');
    },
  };
  assert.deepEqual({ ...listing(card) }, { name: 'Frost Weaver', base: 'Roaring Staff', ilvl: 81, amount: 3, currency: 'Divine Orb' });
});
