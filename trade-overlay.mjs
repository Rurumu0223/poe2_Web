import { randomUUID } from 'node:crypto';

// The native WebView and the default browser have separate page contexts.
// One outstanding overlay action, delivered to just one local viewer.
export function createOverlayQuotes() {
  const viewers = new Set();
  let active;
  function finish(status, rows = []) {
    if (!active) return;
    const { resolve, league, timer } = active;
    active = null;
    clearTimeout(timer);
    resolve({ status, league, rows });
  }
  return {
    get available() {
      return [...viewers].at(-1)?.realm === 'intl';
    },
    connect(stream, realm, league) {
      const viewer = { stream, realm, league };
      viewers.add(viewer);
      stream.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
      stream.write(': ready\n\n');
      stream.on('close', () => {
        viewers.delete(viewer);
        if (active?.viewer === viewer) finish('offline');
      });
    },
    async lookup(recordId, compile, response) {
      const viewer = [...viewers].at(-1);
      if (!viewer) return { status: 'offline' };
      if (viewer.realm !== 'intl') return { status: 'unsupported-realm' };
      if (active) return { status: 'busy' };
      const link = await compile(recordId, viewer.league);
      if (!link?.ready || link.requiresConfirmation || !link.prefillVerified || !link.tradeUrl ||
          link.realm !== 'intl' || !link.tradeUrl.includes('?q=')) return { status: 'blocked' };
      if (!viewers.has(viewer) || response.destroyed) return { status: 'offline' };
      if (active) return { status: 'busy' };
      return new Promise(resolve => {
        const id = randomUUID();
        active = { id, viewer, league: link.league, resolve, timer: setTimeout(() => finish('timeout'), 95000) };
        response.on('close', () => { if (active?.id === id) finish('closed'); });
        viewer.stream.write('data: ' + JSON.stringify({ id, url: link.tradeUrl }) + '\n\n');
      });
    },
    complete(message) {
      if (!active || active.id !== message?.id) return false;
      const { status, rows } = message;
      const text = s => typeof s === 'string' ? s.trim().slice(0, 120) : '';
      if (['ok', 'partial'].includes(status) && Array.isArray(rows)) {
        const safe = rows.slice(0, 10).filter(r => Number.isFinite(r?.amount) && r.amount > 0 && text(r.base) && text(r.currency))
          .map(r => ({ amount: r.amount, currency: text(r.currency), base: text(r.base), name: text(r.name),
            ilvl: Number.isInteger(r.ilvl) ? r.ilvl : null }));
        finish(safe.length ? status : 'unreadable', safe);
      } else {
        finish(['empty', 'verify', 'timeout', 'changed', 'closed', 'unreadable'].includes(status) ? status : 'failed');
      }
      return true;
    },
    close() {
      finish('offline');
      for (const viewer of viewers) viewer.stream.end();
      viewers.clear();
    },
  };
}
