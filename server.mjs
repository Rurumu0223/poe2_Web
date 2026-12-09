import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { access, mkdtemp, readFile, rmdir, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { getIcon } from './art.mjs';
import { getSkillSources } from './skill-sources.mjs';
import { getStatSources } from './stat-sources.mjs';
import { getTree, treeAtlases } from './tree.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const pobRoot = join(root, '..', 'pob4agents2');
const exe = join(pobRoot, 'bin', 'pob2.exe');
const runtime = join(pobRoot, 'runtime');
const port = Number(process.env.POB_GUIDE_PORT || 4387);
const origin = 'http://127.0.0.1:' + port;
const run = promisify(execFile);
const viewSlot = 'guide';
const referenceSlot = 'guide-reference';
const supportedHosts = new Set(['poe.ninja', 'pobb.in', 'poe2db.tw', 'maxroll.gg', 'solvedexile.com', 'www.wegame.com.cn', 'wegame.com.cn']);
const staticFiles = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/styles.css', ['styles.css', 'text/css; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/skill-compare.js', ['skill-compare.js', 'text/javascript; charset=utf-8']],
  ['/passive-data.js', ['passive-data.js', 'text/javascript; charset=utf-8']],
  ['/passive-tree.js', ['passive-tree.js', 'text/javascript; charset=utf-8']],
  ['/jewel-compare.js', ['jewel-compare.js', 'text/javascript; charset=utf-8']],
  ...treeAtlases.map(path => [path, [path.slice(1), 'image/webp']]),
]);
let queued = Promise.resolve();

function serial(operation) {
  const task = queued.then(operation);
  queued = task.catch(() => {});
  return task;
}

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function cli(args, { online = false, text = false } = {}) {
  const env = { ...process.env, POB2_RUNTIME_DIR: runtime };
  if (online) delete env.POB2_OFFLINE;
  else env.POB2_OFFLINE = '1';
  const options = { env, cwd: root, windowsHide: true, timeout: 45000, maxBuffer: 4_000_000 };
  const command = text ? args : [...args, '--json'];
  let output;
  try {
    output = (await run(exe, command, options)).stdout;
  } catch (error) {
    if (error.code === 'ENOENT') throw new HttpError(503, '未找到工区里的 pob4agents2/bin/pob2.exe。');
    if (!text && error.stdout) output = error.stdout;
    else throw new HttpError(422, error.killed ? 'PoB2 操作超时，请重试。' : 'PoB2 命令执行失败。');
  }
  if (text) return output.trim();
  let value;
  try {
    value = JSON.parse(output.replace(/^\uFEFF/, '').trim());
  } catch {
    throw new HttpError(502, 'PoB2 返回了无法识别的数据。');
  }
  if (value.ok === false) {
    const message = [value.message ?? value.error, value.remediation].filter(part => typeof part === 'string').join(' ');
    throw new HttpError(422, message || 'PoB2 无法完成这次操作。');
  }
  return value;
}

async function status() {
  try {
    await access(exe);
  } catch {
    return { service: 'pob2-guide', installed: false, engine: false, slots: [] };
  }
  const [version, treeExists] = await Promise.all([
    cli(['--version'], { text: true }),
    access(join(runtime, 'engine', 'PoE2', 'TreeData')).then(() => true, () => false),
  ]);
  const info = treeExists ? await cli(['status', '--no-start']).catch(() => null) : null;
  const slots = Object.entries(info?.slots ?? {}).filter(([, slot]) => slot.hasLoadedBuild)
    .map(([id, slot]) => ({ id, level: slot.buildInfo?.level, name: slot.buildInfo?.ascendClassNameZh ?? slot.buildInfo?.className }));
  return {
    service: 'pob2-guide', installed: true, engine: treeExists && info?.engineAvailable !== false, version,
    slots: slots.filter(slot => slot.id !== referenceSlot),
    reference: slots.find(slot => slot.id === referenceSlot),
  };
}

function getSocketText(item) {
  const lines = (item.raw ?? '').split(/\r?\n/).map(line => line.trim());
  const firstMod = lines.findIndex(line => /^(?:Implicits|ExplicitMods):/i.test(line));
  const properties = lines.filter(line => /^(?:Quality:|Item Level:|LevelReq:|Armou?r:|Evasion:|Energy Shield:|Spirit:|Sockets:|Requirements?:|Physical Damage:|Critical Strike Chance:|Attacks per Second:|Block Chance:)/i.test(line));
  const mods = lines.slice(firstMod < 0 ? 0 : firstMod + 1)
    .filter((line, index) => (firstMod >= 0 || index >= 2) && line && !line.startsWith('<') &&
      !/^(?:Unique ID:|Rarity:|Item Level:|Quality:|LevelReq:|Sockets:|Implicits:|Locked:)/i.test(line) &&
      !properties.includes(line) && line !== item.baseName && line !== item.title);
  return { properties, mods };
}

async function build(slot) {
  const target = ['--target', slot];
  const [summary, armour, skills, tree, daemon] = await Promise.all([
    cli(['summary', ...target, '--fields', 'build,coreStats,gamePatch,pob2Version,warnings']),
    cli(['items', ...target, '--include-raw', '--full']),
    cli(['skills', ...target, '--full']),
    cli(['tree', 'inspect', ...target]).catch(() => null),
    cli(['status', '--no-start']).catch(() => null),
  ]);
  const graph = tree && await getTree(join(runtime, 'engine'), tree.versionStamp?.treeVersion ?? summary.build.treeVersion, tree)
    .catch(() => ({}));
  const items = armour.items.map(item => {
    const { raw, ...metadata } = item;
    return { ...metadata, ...getSocketText(item) };
  });
  const slots = armour.slots.filter(item => !item.parent);
  const [statSources, enrichedSkills] = await Promise.all([
    getStatSources(runtime, slot, armour, summary.coreStats ?? {}).catch(() => null),
    getSkillSources(runtime, slot, skills, cli).catch(() => skills),
  ]);
  return {
    slot, summary, equipment: { slots, items }, skills: enrichedSkills, tree: tree ? { ...tree, ...graph } : null,
    slotGate: daemon?.slots?.[slot]?.redTextGate, statSources,
  };
}

async function readRequest(request) {
  if (Number(request.headers['content-length']) > 2_000_000) {
    request.resume();
    throw new HttpError(413, '配装文件超过 2 MB。');
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 2_000_000) {
      request.resume();
      throw new HttpError(413, '配装文件超过 2 MB。');
    }
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new HttpError(400, '输入格式无效。');
  }
}

async function load(source, slot) {
  if (typeof source !== 'string' || !source.trim()) throw new HttpError(400, '请粘贴分享码、角色链接或选择配装文件。');
  const input = source.replace(/^\uFEFF/, '').trim();
  if (/^https?:/i.test(input)) {
    let url;
    try {
      url = new URL(input);
    } catch {
      throw new HttpError(400, '这条配装链接格式有误。');
    }
    if (url.protocol !== 'https:' || url.username || url.password || url.port || !supportedHosts.has(url.hostname)) {
      throw new HttpError(400, '请输入支持的 HTTPS 配装链接，例如 poe.ninja 角色页、pobb.in 或 WeGame。');
    }
    await cli(['load', url.href, '--target', slot], { online: true });
  } else {
    if (!/^eN[A-Za-z0-9_\-+=/\s]+$/.test(input) && !/^\s*(?:<\?xml[^>]*>\s*)?<PathOfBuilding2(?:[>\s])/i.test(input)) {
      throw new HttpError(400, '请输入 PoB2 分享码或 PoB2 XML 内容。');
    }
    const folder = await mkdtemp(join(tmpdir(), 'pob2-guide-'));
    const file = join(folder, input.startsWith('<') ? 'build.xml' : 'build.txt');
    try {
      await writeFile(file, input, 'utf8');
      await cli(['load', '--file', file, '--target', slot]);
    } finally {
      await unlink(file).catch(() => {});
      await rmdir(folder).catch(() => {});
    }
  }
  return build(slot);
}

function send(response, status, type, body) {
  response.writeHead(status, {
    'Content-Type': type, 'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'self'; img-src 'self'; style-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
    'Cache-Control': type.startsWith('image/') ? 'private, max-age=86400' : 'no-store',
  });
  response.end(body);
}

const sendJson = (response, status, value) => send(response, status, 'application/json; charset=utf-8', JSON.stringify(value));
const shouldOpen = process.argv.includes('--open');
const openPage = () => execFile('rundll32.exe', ['url.dll,FileProtocolHandler', origin], { windowsHide: true });

const server = createServer(async (request, response) => {
  try {
    if (request.headers.host !== new URL(origin).host ||
      (request.headers.origin && request.headers.origin !== origin) ||
      request.headers['sec-fetch-site'] === 'cross-site') {
      throw new HttpError(403, '请从本机配装查看器访问。');
    }
    const url = new URL(request.url, origin);
    if (request.method === 'GET' && staticFiles.has(url.pathname)) {
      const [file, type] = staticFiles.get(url.pathname);
      return send(response, 200, type, await readFile(join(root, 'dist', file)));
    }
    if (request.method === 'GET' && url.pathname === '/api/status') {
      return sendJson(response, 200, await status());
    }
    if (request.method === 'GET' && url.pathname === '/api/build') {
      const slot = url.searchParams.get('slot') ?? '';
      if (!/^[a-z0-9._-]{1,48}$/i.test(slot)) throw new HttpError(400, '配装槽无效。');
      return sendJson(response, 200, await serial(() => build(slot)));
    }
    if (request.method === 'GET' && url.pathname === '/api/icon') {
      const bytes = await getIcon(join(root, '.art-cache'), url.searchParams.get('name') ?? '');
      return send(response, bytes ? 200 : 404, bytes ? 'image/webp' : 'text/plain; charset=utf-8', bytes ?? '');
    }
    if (request.method === 'POST' && url.pathname === '/api/import') {
      if (request.headers.origin !== origin || !request.headers['content-type']?.startsWith('application/json')) {
        throw new HttpError(403, '导入请求必须来自本机页面。');
      }
      const input = await readRequest(request);
      const role = input?.role ?? 'current';
      if (role !== 'current' && role !== 'reference') throw new HttpError(400, '配装用途无效。');
      return sendJson(response, 200, await serial(() => load(input?.source, role === 'reference' ? referenceSlot : viewSlot)));
    }
    throw new HttpError(404, '找不到该页面。');
  } catch (error) {
    if (!response.headersSent) sendJson(response, error.status ?? 500, { error: error.status ? error.message : '本地服务处理失败。' });
    if (!error.status) console.error(error.message);
  }
});
server.on('error', async error => {
  if (error.code === 'EADDRINUSE' && shouldOpen) {
    const existing = await fetch(origin + '/api/status', { signal: AbortSignal.timeout(3000) })
      .then(response => response.json()).catch(() => null);
    if (existing?.service === 'pob2-guide') {
      console.log('Local: ' + origin);
      openPage();
      return;
    }
  }
  console.error(error.code === 'EADDRINUSE' ? '端口已使用，请检查 ' + origin : error.message);
  process.exitCode = 1;
}).listen(port, '127.0.0.1', () => {
  console.log('Local: ' + origin);
  if (shouldOpen) openPage();
});
