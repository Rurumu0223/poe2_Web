// A normal background tab. Never activate a browser window over the game.
const origin = 'https://www.pathofexile.com';
const store = chrome.storage.session;
const key = tab => 'trade-' + tab;

function searchUrl(raw) {
  if (typeof raw !== 'string' || raw.length > 64000) return null;
  const url = new URL(raw);
  if (url.origin !== origin || url.username || url.password || url.hash ||
      !/^\/trade2\/search\/poe2\/[^/]+$/.test(url.pathname) ||
      [...url.searchParams.keys()].join() !== 'q') return null;
  const payload = JSON.parse(url.searchParams.get('q'));
  return payload?.query?.status?.option && Array.isArray(payload.query.stats) ? url : null;
}

async function finish(tab, job, status, rows) {
  await store.remove(key(tab));
  await chrome.alarms.clear(key(tab));
  await chrome.tabs.sendMessage(job.source, { type: 'result', id: job.id, status, rows },
    { documentId: job.documentId }).catch(() => {});
}

async function receive(message, sender) {
  if (sender.frameId !== 0 || !sender.tab || !sender.documentId) return false;
  const from = new URL(sender.url);
  const tab = sender.tab.id;
  if (message.type === 'open') {
    if (from.protocol !== 'http:' || from.hostname !== '127.0.0.1' || !['/', '/index.html'].includes(from.pathname)
      || !/^[0-9a-f-]{36}$/.test(message.id)) return false;
    const url = searchUrl(message.url);
    if (!url) return false;
    const target = await chrome.tabs.create({ url: 'about:blank', active: false, windowId: sender.tab.windowId });
    try {
      await store.set({ [key(target.id)]: { source: tab, documentId: sender.documentId,
        id: message.id, url: url.href, expires: Date.now() + 90000 } });
      chrome.alarms.create(key(target.id), { when: Date.now() + 90000 });
      await chrome.tabs.update(target.id, { url: url.href });
    } catch {
      await store.remove(key(target.id));
      throw new Error('open');
    }
    return true;
  }
  if (from.origin !== origin) return false;
  const job = (await store.get(key(tab)))[key(tab)];
  if (!job) return false;
  if (job.expires < Date.now()) {
    await store.remove(key(tab));
    return false;
  }
  if (message.type === 'ready') {
    if (from.href !== job.url) return false;
    return { url: job.url, expires: job.expires };
  }
  if (message.type !== 'report' || message.url !== job.url) return false;
  await finish(tab, job, message.status, message.rows);
  // Only tidy up a completed background search the player has never viewed.
  if (message.untouched && ['ok', 'empty', 'partial'].includes(message.status)) {
    const current = await chrome.tabs.get(tab).catch(() => null);
    if (current && !current.active && !current.pinned && current.status === 'complete') {
      const safe = await chrome.tabs.sendMessage(tab, { type: 'close-if-untouched' }, { documentId: sender.documentId }).catch(() => false);
      if (safe) await chrome.tabs.remove(tab).catch(() => {});
    }
  }
  return true;
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  receive(message, sender).then(reply, () => reply(false));
  return true;
});
chrome.tabs.onRemoved.addListener(async tab => {
  const job = (await store.get(key(tab)))[key(tab)];
  if (job) await finish(tab, job, 'closed');
});
chrome.alarms.onAlarm.addListener(async ({ name }) => {
  const job = (await store.get(name))[name];
  if (job?.expires <= Date.now()) await finish(Number(name.slice(6)), job, 'timeout');
});
