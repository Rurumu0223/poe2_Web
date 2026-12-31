import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createCreditsStore, normalizeCredits, qqAvatarUrl } from '../credits.mjs';
import { avatarFallbackChar, renderCreditsCard, resolveAvatarSrc } from '../dist/credits-panel.js';

const root = fileURLToPath(new URL('..', import.meta.url));

function makeFakeElement(tag) {
  const el = {
    tagName: String(tag).toUpperCase(),
    className: '',
    textContent: '',
    title: '',
    href: '',
    target: '',
    rel: '',
    src: '',
    alt: '',
    loading: '',
    referrerPolicy: '',
    open: false,
    hidden: false,
    dataset: {},
    attrs: new Map(),
    children: [],
    listeners: new Map(),
    style: {
      values: new Map(),
      setProperty(k, v) { this.values.set(k, v); },
    },
    get childNodes() { return this.children; },
    setAttribute(k, v) { this.attrs.set(k, String(v)); },
    getAttribute(k) { return this.attrs.get(k); },
    append(...nodes) { this.children.push(...nodes); },
    replaceChildren(...nodes) { this.children = [...nodes]; },
    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, []);
      this.listeners.get(type).push(fn);
    },
    dispatchEvent(type) {
      for (const fn of this.listeners.get(type) ?? []) fn({ target: this });
    },
  };
  return el;
}

function findAll(node, pred, out = []) {
  if (!node) return out;
  if (pred(node)) out.push(node);
  for (const child of node.children ?? []) findAll(child, pred, out);
  return out;
}

test('qqAvatarUrl validates QQ numbers and normalizes size', () => {
  assert.equal(qqAvatarUrl('123456789'), 'https://q1.qlogo.cn/g?b=qq&nk=123456789&s=140');
  assert.equal(qqAvatarUrl(98765432, 640), 'https://q1.qlogo.cn/g?b=qq&nk=98765432&s=640');
  assert.equal(qqAvatarUrl('1234'), '');
  assert.equal(qqAvatarUrl('abc12345'), '');
  assert.equal(qqAvatarUrl(''), '');
});

test('normalizeCredits resolves QQ avatars, overrides explicit avatars, strips unsafe URLs and drops empty members', () => {
  const result = normalizeCredits({
    title: ' 致谢名单 ',
    description: ' Test desc ',
    links: [
      { label: 'Good', url: 'https://example.com/ok' },
      { label: 'Bad', url: 'javascript:alert(1)' },
      { label: '', url: 'https://example.com/no-label' },
    ],
    groups: [
      {
        id: 'major',
        title: '重大贡献者',
        layout: 'cards',
        columns: 3,
        members: [
          { name: 'Alice', role: 'Sponsor', qq: '12345678', url: 'https://example.com/a' },
          { name: 'Bob', qq: '87654321', avatar: 'https://cdn.example.com/bob.png', url: 'javascript:void(0)' },
          { name: '   ', qq: '111111' },
        ],
      },
      {
        id: 'testers',
        title: 'Bug 排雷员',
        layout: 'scroll',
        members: [{ name: 'Tester 1', qq: '22222222' }],
      },
    ],
  });

  assert.equal(result.title, '致谢名单');
  assert.equal(result.description, 'Test desc');
  assert.deepEqual(result.links, [{ label: 'Good', url: 'https://example.com/ok' }]);
  assert.equal(result.groups.length, 2);
  assert.equal(result.groups[0].members.length, 2);
  assert.equal(result.groups[0].members[0].avatarUrl, 'https://q1.qlogo.cn/g?b=qq&nk=12345678&s=140');
  assert.equal(result.groups[0].members[0].url, 'https://example.com/a');
  assert.equal(result.groups[0].members[1].avatarUrl, 'https://cdn.example.com/bob.png');
  assert.equal(result.groups[0].members[1].url, '');
  assert.equal(result.groups[1].collapsible, true);
  assert.equal(result.groups[1].defaultOpen, false);
});

test('createCreditsStore handles bundled fallback, remote caching, TTL reuse, stale fallback and forced refresh', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'poe2-credits-'));
  let clock = 1000;
  let calls = 0;
  let mode = 'fail';
  const sampleRemote = {
    schema: 1,
    title: '致谢名单',
    description: 'Remote copy',
    links: [{ label: 'Repo', url: 'https://github.com/Rurumu0223/poe2_Web' }],
    groups: [
      { id: 'major', title: '重大贡献者', layout: 'cards', columns: 3, members: [{ name: 'Alpha', qq: '12345678' }] },
    ],
  };

  try {
    const store = createCreditsStore({
      baseRoot: root,
      dataDir,
      remoteUrl: 'https://example.com/credits.json',
      ttlMs: 60_000,
      now: () => clock,
      fetchRemote: async () => {
        calls += 1;
        if (mode === 'fail') throw new Error('offline');
        return { ok: true, status: 200, body: Buffer.from(JSON.stringify(sampleRemote), 'utf8') };
      },
    });

    // 1. Remote fails with no cache -> bundled credits.json
    const bundled = await store.getCredits();
    assert.equal(bundled.source, 'local-bundled');
    assert.equal(bundled.stale, true);
    assert.equal(bundled.title, '致谢名单');
    assert.equal(bundled.groups.length, 1);
    assert.equal(bundled.groups[0].title, '支持者名单');
    assert.equal(bundled.groups[0].members.length, 1);
    assert.equal(bundled.groups[0].members[0].name, '无常');
    assert.equal(bundled.groups[0].members[0].qq, '2562887084');
    assert.equal(bundled.groups[0].members[0].avatarUrl, 'https://q1.qlogo.cn/g?b=qq&nk=2562887084&s=140');
    assert.equal(calls, 1);

    // 2. Remote succeeds -> writes disk cache and serves fresh github payload
    mode = 'ok';
    const live = await store.getCredits({ refresh: true });
    assert.equal(live.source, 'github');
    assert.equal(live.stale, false);
    assert.equal(live.groups[0].members[0].name, 'Alpha');
    assert.equal(calls, 2);
    const cachedRaw = JSON.parse(await readFile(join(dataDir, '.credits-cache.json'), 'utf8'));
    assert.equal(cachedRaw.credits.description, 'Remote copy');

    // 3. Within TTL -> reuses cache without hitting remote
    clock += 10_000;
    const reused = await store.getCredits();
    assert.equal(reused.source, 'github');
    assert.equal(calls, 2);

    // 4. After TTL expires and remote fails -> returns stale disk cache fallback
    clock += 60_000;
    mode = 'fail';
    const fallback = await store.getCredits();
    assert.equal(fallback.source, 'cache-fallback');
    assert.equal(fallback.stale, true);
    assert.equal(fallback.groups[0].members[0].name, 'Alpha');
    assert.equal(calls, 3);

    // 5. Forced refresh recovers
    mode = 'ok';
    const recovered = await store.getCredits({ refresh: true });
    assert.equal(recovered.source, 'github');
    assert.equal(recovered.stale, false);
    assert.equal(calls, 4);
  } finally {
    await rm(dataDir, { recursive: true, force: true });
  }
});

test('renderCreditsCard renders grid cards, collapsible scroll list, avatar fallback and empty hint', () => {
  const origDoc = globalThis.document;
  globalThis.document = {
    createElement: tag => makeFakeElement(tag),
    createElementNS: (_ns, tag) => makeFakeElement(tag),
  };
  try {
    assert.equal(avatarFallbackChar('怜爱'), '怜');
    assert.equal(avatarFallbackChar('sunnis'), 'S');
    assert.equal(avatarFallbackChar(''), '?');

    const body = makeFakeElement('div');
    const badge = makeFakeElement('span');

    // Empty members shows hint
    renderCreditsCard(body, {
      source: 'local-bundled',
      description: 'Thanks!',
      links: [{ label: 'PoB2', url: 'https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2' }],
      groups: [{ id: 'major', title: '重大贡献者', layout: 'cards', columns: 3, members: [] }],
    }, { badgeEl: badge });
    assert.equal(badge.textContent, '内置名单');
    assert.equal(findAll(body, n => n.className === 'credits-empty-hint').length, 1);

    // Populated groups render cards grid + collapsible scroll list + image error fallback; empty groups are hidden
    renderCreditsCard(body, {
      source: 'github',
      description: 'Thanks!',
      links: [],
      groups: [
        {
          id: 'empty-group',
          title: '空分类',
          layout: 'cards',
          columns: 3,
          members: [],
        },
        {
          id: 'major',
          title: '重大贡献者',
          layout: 'cards',
          columns: 3,
          members: [{ name: 'Alice', role: '赞助', avatarUrl: 'https://q1.qlogo.cn/g?b=qq&nk=123456&s=140' }],
        },
        {
          id: 'testers',
          title: 'Bug 排雷员',
          layout: 'scroll',
          collapsible: true,
          defaultOpen: false,
          members: [
            { name: 'Tester A', role: '', avatarUrl: '' },
            { name: 'Tester B', role: '', avatarUrl: '' },
          ],
        },
      ],
    }, { badgeEl: badge });
    assert.equal(badge.textContent, 'Git 已同步');
    const headings = findAll(body, n => n.className === 'credits-group-title');
    assert.deepEqual(headings.map(h => h.textContent), ['重大贡献者']);
    const grids = findAll(body, n => n.className === 'credits-grid');
    assert.equal(grids.length, 1);
    assert.equal(grids[0].style.values.get('--credits-cols'), '3');

    const details = findAll(body, n => n.tagName === 'DETAILS');
    assert.equal(details.length, 1);
    assert.equal(details[0].open, false);
    const scrollLists = findAll(details[0], n => n.className === 'credits-scroll-list');
    assert.equal(scrollLists.length, 1);
    assert.equal(scrollLists[0].children.length, 2);

    // Verify SVG class set via attribute (safe in real browsers)
    const svgs = findAll(body, n => n.tagName === 'SVG');
    assert.equal(svgs[0].getAttribute('class'), 'credits-chevron');

    // Verify avatar uses same-origin proxy endpoint and onerror swaps to monogram fallback
    const imgs = findAll(body, n => n.tagName === 'IMG');
    const fallbacks = findAll(body, n => n.className === 'credits-avatar-fallback');
    assert.equal(imgs.length, 1);
    assert.equal(imgs[0].src, '/api/credits/avatar?url=https%3A%2F%2Fq1.qlogo.cn%2Fg%3Fb%3Dqq%26nk%3D123456%26s%3D140');
    assert.equal(resolveAvatarSrc({ qq: '2562887084', avatarUrl: 'https://q1.qlogo.cn/g?b=qq&nk=2562887084&s=140' }), '/api/credits/avatar?qq=2562887084');
    assert.equal(resolveAvatarSrc({ avatarUrl: 'https://cdn.example.com/a.png' }), '/api/credits/avatar?url=https%3A%2F%2Fcdn.example.com%2Fa.png');
    assert.equal(fallbacks[0].hidden, true);
    imgs[0].dispatchEvent('error');
    assert.equal(imgs[0].hidden, true);
    assert.equal(fallbacks[0].hidden, false);
    assert.equal(fallbacks[0].textContent, 'A');
  } finally {
    globalThis.document = origDoc;
  }
});

test('createCreditsStore.getAvatar proxies QQ avatars with disk cache, stale fallback and SSRF allowlist', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'poe2-credits-avatar-'));
  const jpegBytes = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
  let clock = 1000;
  let avatarCalls = 0;
  let failAvatar = false;
  const customUrl = 'https://cdn.example.com/custom-avatar.jpg';

  try {
    const store = createCreditsStore({
      baseRoot: root,
      dataDir,
      remoteUrl: 'https://example.com/credits.json',
      avatarTtlMs: 60_000,
      now: () => clock,
      fetchRemote: async target => {
        if (target === 'https://example.com/credits.json') {
          return {
            ok: true,
            status: 200,
            body: Buffer.from(JSON.stringify({
              schema: 1,
              title: '致谢名单',
              groups: [{
                id: 'supporters',
                title: '支持者名单',
                members: [
                  { name: 'Custom', avatar: customUrl },
                ],
              }],
            })),
          };
        }
        avatarCalls += 1;
        if (failAvatar) throw new Error('offline');
        return { ok: true, status: 200, headers: { 'content-type': 'image/jpeg' }, body: jpegBytes };
      },
    });

    // Reject unallowlisted arbitrary URL
    assert.equal(await store.getAvatar({ url: 'https://evil.example/x.png' }), null);
    assert.equal(avatarCalls, 0);

    // Fetch & cache QQ avatar
    const first = await store.getAvatar({ qq: '2562887084' });
    assert.ok(first);
    assert.equal(first.contentType, 'image/jpeg');
    assert.deepEqual(first.bytes, jpegBytes);
    assert.equal(avatarCalls, 1);

    // Reuse cache within TTL
    clock += 5_000;
    const cached = await store.getAvatar({ qq: '2562887084' });
    assert.deepEqual(cached.bytes, jpegBytes);
    assert.equal(avatarCalls, 1);

    // Stale disk cache fallback when offline
    clock += 70_000;
    failAvatar = true;
    const stale = await store.getAvatar({ qq: '2562887084' });
    assert.deepEqual(stale.bytes, jpegBytes);
    assert.equal(avatarCalls, 2);

    // Allowlisted custom avatar from credits.json succeeds
    failAvatar = false;
    await store.getCredits({ refresh: true });
    const custom = await store.getAvatar({ url: customUrl });
    assert.ok(custom);
    assert.equal(custom.contentType, 'image/jpeg');
    assert.equal(avatarCalls, 3);
  } finally {
    await rm(dataDir, { recursive: true, force: true });
  }
});
