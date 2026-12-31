// Accept a request only on the button being clicked in the top-level viewer.
if (location.pathname === '/' || location.pathname === '/index.html') {
  document.addEventListener('poe2-listings-probe', event => {
    if (chrome.runtime?.id) event.preventDefault();
  });
  const pending = new Map();
  function open(id, url, onResult) {
    const finish = result => {
      if (!pending.delete(id)) return;
      clearTimeout(timer);
      onResult({ id, status: result.status, rows: result.rows });
    };
    const timer = setTimeout(() => finish({ status: 'timeout' }), 92000);
    pending.set(id, finish);
    chrome.runtime.sendMessage({ type: 'open', id, url }).then(ok => {
      if (!ok) finish({ status: 'failed' });
    }).catch(() => finish({ status: 'failed' }));
  }
  document.addEventListener('click', click => {
    if (!click.isTrusted || !document.querySelector('#trade-dialog #trade-market')) return;
    const button = click.target.closest('button:is(#trade-open-btn,#trade-market-toggle,.trade-market-search,.trade-wl-cart-btn)');
    if (!button || button.disabled) return;
    const onOpen = event => {
      const { id, url } = event.detail || {};
      if (!event.cancelable || event.target !== button || !chrome.runtime?.id || typeof id !== 'string') return;
      event.preventDefault();
      open(id, url, detail => {
        if (button.isConnected) button.dispatchEvent(new CustomEvent('poe2-listings-result', { detail }));
      });
    };
    button.addEventListener('poe2-listings-open', onOpen, { once: true });
    setTimeout(() => button.removeEventListener('poe2-listings-open', onOpen), 0);
  }, true);
  chrome.runtime.onMessage.addListener(message => {
    if (message.type === 'result') pending.get(message.id)?.(message);
  });
  // The desktop viewer can relay a native item hotkey. Use the
  // viewer's saved realm and league, never a separate WebView login.
  let stream;
  function connect() {
    if (!document.querySelector('#trade-dialog #trade-market') || !document.querySelector('#game-items-page')) return;
    const realm = localStorage.getItem('poe2_trade_realm') || 'intl';
    const league = localStorage.getItem('poe2_trade_league_explicit_intl') === '1'
      ? localStorage.getItem('poe2_trade_league_intl') || '' : '';
    const path = '/api/trade/overlay-stream?' + new URLSearchParams({ realm, league });
    if (stream?.url === location.origin + path) return;
    stream?.close();
    stream = new EventSource(path);
    stream.onmessage = event => {
      if (event.origin !== location.origin || !chrome.runtime?.id) return;
      const { id, url } = JSON.parse(event.data);
      open(id, url, result => fetch('/api/trade/overlay-prices', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(result),
      }).catch(() => {}));
    };
  }
  document.addEventListener('DOMContentLoaded', connect);
  document.addEventListener('change', e => {
    if (['trade-realm', 'trade-league'].includes(e.target.id)) setTimeout(connect, 0);
  });
  window.addEventListener('storage', e => { if (e.key?.startsWith('poe2_trade_')) connect(); });
  window.addEventListener('pagehide', () => { stream?.close(); stream = null; });
  window.addEventListener('pageshow', connect);
}
