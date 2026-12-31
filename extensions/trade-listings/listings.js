// Read only rendered item/price fields for the single search opened by the viewer.
function visible(node) {
  return node.getClientRects().length > 0 && getComputedStyle(node).visibility === 'visible';
}

function readPrice(text, icon) {
  const line = text.normalize('NFKC').replace(/\s+/g, ' ').trim()
    .replace(/^(?:buyout(?: price)?|asking price|price|exact price|negotiable price|直購價|直购价|一口价|一口價|價格|价格)\s*:?\s*/i, '')
    .replace(/^~(?:b\/o|price)\s+/i, '');
  const parts = line.match(/^(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?\s*[×x]?\s*([^\d,./]*)$/i);
  if (!parts) return null;
  const amount = Number(parts[1].replaceAll(',', '') + (parts[2] || ''));
  const currency = (parts[3].trim() || icon || '').trim();
  if (!Number.isFinite(amount) || amount <= 0 || !/^[\p{L}][\p{L} '\u2019-]{0,59}$/u.test(currency)) return null;
  return { amount, currency };
}

function listing(card) {
  const fields = selector => [...card.querySelectorAll(selector)].filter(visible)
    .map(node => node.innerText.trim().slice(0, 120)).filter(Boolean);
  const names = fields('.item-popup__header-line, .itemName');
  if (!names.length) return null;
  const prices = [...card.querySelectorAll('.listing-price, .price')]
    .filter(visible);
  if (prices.length !== 1) return null;
  const el = prices[0];
  const icon = el.querySelector('img[alt], img[title], .currency[title]');
  const field = el.querySelector('[data-field="price"]');
  const unit = icon?.alt || icon?.title;
  const price = (field && visible(field) && readPrice(field.innerText, unit)) || readPrice(el.innerText, unit);
  if (!price) return null;
  const level = fields('[data-field="ilvl"]')[0]?.match(/\b(\d{1,3})\b/);
  return { ...price, base: names.pop(), name: names[0] || '', ilvl: level ? Number(level[1]) : null };
}

let viewed = !document.hidden;
document.addEventListener('visibilitychange', () => { if (!document.hidden) viewed = true; });
function observe(job) {
  const start = new URL(job.url);
  let shortUrl, previous, stable, scan;
  const observer = new MutationObserver(() => {
    if (!scan) scan = setTimeout(check, 150);
  });
  const timeout = setTimeout(() => finish('timeout'), Math.max(0, job.expires - Date.now()));
  const verify = setTimeout(() => check(), 13000);
  const changed = event => { if (event.isTrusted) finish('changed'); };
  let done = false;
  function finish(status, rows) {
    if (done) return;
    done = true;
    observer.disconnect();
    clearTimeout(timeout);
    clearTimeout(verify);
    clearTimeout(scan);
    clearTimeout(stable);
    document.removeEventListener('submit', changed, true);
    document.removeEventListener('input', changed, true);
    const finalUrl = location.href;
    chrome.runtime.onMessage.addListener((message, sender, reply) => {
      if (message.type === 'close-if-untouched') reply(!viewed && document.hidden && finalUrl === location.href);
    });
    chrome.runtime.sendMessage({ type: 'report', url: job.url, status, rows, untouched: !viewed }).catch(() => {});
  }
  function check(confirm = false) {
    clearTimeout(scan);
    scan = null;
    // Trade replaces the prefill URL with its own same-league search permalink.
    if (location.href !== job.url && !shortUrl && !location.search &&
        location.pathname.startsWith(start.pathname + '/') &&
        /^[\w-]+$/.test(location.pathname.slice(start.pathname.length + 1))) shortUrl = location.href;
    if (location.href !== (shortUrl || job.url)) return finish('changed');
    if (document.querySelector('form[action*="/login"]') || /^(Just a moment|Attention Required|Log in - Path of Exile)/i.test(document.title)) {
      if (Date.now() > job.expires - 78000) return finish('verify');
    }
    const cards = [...document.querySelectorAll('.resultset .row, .resultset [data-id].result')].filter(visible).slice(0, 10);
    const rows = cards.map(listing).filter(Boolean);
    const empty = !cards.length && [...document.querySelectorAll('.resultset, .results, .search-results, #trade .alert')]
      .some(node => visible(node) && /no (?:items|results|listings) (?:were )?found|查無結果|没有找到结果/i.test(node.innerText));
    const signature = JSON.stringify([cards.length, rows, empty]);
    if (signature !== previous) {
      previous = signature;
      clearTimeout(stable);
      if (cards.length || empty) stable = setTimeout(() => check(true), rows.length === cards.length ? 1100 : 5000);
    } else if (confirm) {
      if (empty) return finish('empty');
      if (!rows.length) return finish('unreadable');
      finish(rows.length === cards.length ? 'ok' : 'partial', rows);
    }
  }
  observer.observe(document, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'style', 'alt'] });
  document.addEventListener('input', changed, true);
  document.addEventListener('submit', changed, true);
  check();
}

chrome.runtime.sendMessage({ type: 'ready' }).then(job => {
  if (job) observe(job);
}).catch(() => {});
