import { execFileSync } from 'node:child_process';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { connect as tlsConnect } from 'node:tls';

let cachedProxy;
let proxyCheckedAt = 0;
const PROXY_TTL_MS = 30_000;

function parseWinProxyString(raw) {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (!trimmed.includes('=')) {
    return trimmed.includes('://') ? trimmed : `http://${trimmed}`;
  }
  const map = new Map();
  for (const part of trimmed.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) map.set(part.slice(0, idx).trim().toLowerCase(), part.slice(idx + 1).trim());
  }
  const picked = map.get('https') || map.get('http');
  if (!picked) return null;
  return picked.includes('://') ? picked : `http://${picked}`;
}

export function detectSystemProxy() {
  const envProxy = process.env.HTTPS_PROXY?.trim()
    || process.env.https_proxy?.trim()
    || process.env.HTTP_PROXY?.trim()
    || process.env.http_proxy?.trim();
  if (envProxy) return envProxy.includes('://') ? envProxy : `http://${envProxy}`;

  const now = Date.now();
  if (now - proxyCheckedAt < PROXY_TTL_MS) return cachedProxy ?? null;
  proxyCheckedAt = now;
  cachedProxy = null;

  if (process.platform === 'win32') {
    try {
      const out = execFileSync(
        'reg.exe',
        ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'],
        { encoding: 'utf8', windowsHide: true, timeout: 1500 },
      );
      if (/ProxyEnable\s+REG_DWORD\s+0x1/i.test(out)) {
        const raw = out.match(/ProxyServer\s+REG_SZ\s+([^\r\n]+)/i)?.[1];
        cachedProxy = parseWinProxyString(raw);
      }
    } catch {
      cachedProxy = null;
    }
  }
  return cachedProxy;
}

function requestViaHttpProxy(targetUrl, proxyUrl, { timeoutMs = 10000, headers = {} } = {}, redirectDepth = 0) {
  return new Promise((resolve, reject) => {
    let target;
    let proxy;
    try {
      target = new URL(targetUrl);
      proxy = new URL(proxyUrl);
    } catch (err) {
      return reject(err);
    }

    let settled = false;
    const finish = (err, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (err) reject(err);
      else resolve(value);
    };

    const timer = setTimeout(() => finish(new Error('proxy_timeout')), timeoutMs);

    const handleResponse = (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirectDepth < 3) {
        res.resume();
        const nextUrl = new URL(res.headers.location, target).href;
        requestViaHttpProxy(nextUrl, proxyUrl, { timeoutMs, headers }, redirectDepth + 1)
          .then(v => finish(null, v), e => finish(e));
        return;
      }
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => finish(null, {
        ok: res.statusCode >= 200 && res.statusCode < 300,
        status: res.statusCode ?? 0,
        body: Buffer.concat(chunks),
      }));
      res.on('error', err => finish(err));
    };

    if (target.protocol === 'http:') {
      const req = httpRequest({
        host: proxy.hostname,
        port: Number(proxy.port || 80),
        method: 'GET',
        path: target.href,
        headers: {
          Host: target.host,
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          ...headers,
        },
      }, handleResponse);
      req.on('error', err => finish(err));
      req.end();
      return;
    }

    const connectReq = httpRequest({
      host: proxy.hostname,
      port: Number(proxy.port || 80),
      method: 'CONNECT',
      path: `${target.hostname}:${target.port || 443}`,
      headers: { Host: `${target.hostname}:${target.port || 443}` },
    });

    connectReq.on('connect', (res, socket) => {
      if (res.statusCode !== 200) {
        socket.destroy();
        return finish(new Error(`proxy_connect_${res.statusCode}`));
      }
      const tlsSocket = tlsConnect({ socket, servername: target.hostname });
      tlsSocket.on('error', err => finish(err));
      const req = httpsRequest({
        hostname: target.hostname,
        port: Number(target.port || 443),
        path: target.pathname + target.search,
        method: 'GET',
        createConnection: () => tlsSocket,
        headers: {
          Host: target.host,
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          'Accept-Encoding': 'identity',
          ...headers,
        },
      }, handleResponse);
      req.on('error', err => finish(err));
      req.end();
    });

    connectReq.on('error', err => finish(err));
    connectReq.end();
  });
}

export async function smartFetch(url, { timeoutMs = 8000, retries = 1 } = {}) {
  const proxy = detectSystemProxy();
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      if (proxy && /^https?:/i.test(proxy)) {
        const res = await requestViaHttpProxy(url, proxy, { timeoutMs });
        if (res.ok || res.status === 404 || attempt === retries) return res;
      } else {
        const response = await fetch(url, {
          headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
          signal: AbortSignal.timeout(timeoutMs),
        });
        const body = Buffer.from(await response.arrayBuffer());
        const res = { ok: response.ok, status: response.status, body };
        if (res.ok || res.status === 404 || attempt === retries) return res;
      }
    } catch (err) {
      // If proxy failed on first attempt, try direct fallback once before giving up
      if (proxy && attempt === retries) {
        try {
          const response = await fetch(url, {
            headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
            signal: AbortSignal.timeout(timeoutMs),
          });
          const body = Buffer.from(await response.arrayBuffer());
          return { ok: response.ok, status: response.status, body };
        } catch {
          throw err;
        }
      }
      if (attempt === retries) throw err;
    }
    await new Promise(resolve => setTimeout(resolve, 200 * (attempt + 1)));
  }
  throw new Error('fetch_failed');
}
