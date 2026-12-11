import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { detectSystemProxy } from '../net-fetch.mjs';
import { verifyReleaseManifest } from '../release-signatures.mjs';
import { readReleasePrivateKey } from './release-signing.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const packages = resolve(root, '..', 'releases');
const repo = 'Rurumu0223/poe2_Web';
readReleasePrivateKey();
const credential = execFileSync('git', ['credential', 'fill'], {
  input: 'protocol=https\nhost=github.com\npath=' + repo + '.git\n\n',
  encoding: 'utf8', windowsHide: true, timeout: 15000,
  env: { ...process.env, GCM_INTERACTIVE: 'never', GIT_TERMINAL_PROMPT: '0' },
  stdio: ['pipe', 'pipe', 'pipe'],
});
const token = credential.split(/\r?\n/).find(line => line.startsWith('password='))?.slice(9);
if (!token) throw new Error('本机 Git 凭据中没有可用的 GitHub 发布授权。');

function request(url, { method = 'GET', body, file } = {}) {
  const config = ['url = ' + JSON.stringify(url),
    'header = ' + JSON.stringify('Authorization: Bearer ' + token),
    'header = "Accept: application/vnd.github+json"',
    'request = ' + JSON.stringify(method)];
  const proxy = detectSystemProxy();
  if (proxy) config.push('proxy = ' + JSON.stringify(proxy));
  if (file) {
    config.push('header = "Content-Type: application/octet-stream"', 'data-binary = ' + JSON.stringify('@' + file));
  } else if (body !== undefined) {
    config.push('header = "Content-Type: application/json"', 'data = ' + JSON.stringify(JSON.stringify(body)));
  }
  const output = execFileSync('curl.exe', ['--config', '-', '--silent', '--show-error', '--fail-with-body', '--max-time', '180'], {
    input: config.join('\n'), encoding: 'utf8', windowsHide: true, maxBuffer: 4000000, stdio: ['pipe', 'pipe', 'pipe'],
  });
  return output ? JSON.parse(output) : null;
}

function readPackage(directory, name) {
  const folder = join(packages, directory);
  const manifest = JSON.parse(readFileSync(join(folder, name)));
  if (!verifyReleaseManifest(manifest)) throw new Error(name + ' 签名校验失败。');
  const files = directory === 'app' ? manifest.downloads
    : directory === 'l10n' ? { [manifest.file]: manifest, ...manifest.companions }
    : { [manifest.file]: manifest, 'art-index.json.gz': manifest.artIndex };
  for (const [file, metadata] of Object.entries(files)) {
    const bytes = readFileSync(join(folder, file));
    if (bytes.length !== metadata.size || createHash('sha256').update(bytes).digest('hex') !== metadata.sha256) {
      throw new Error(file + ' 与签名清单不一致，请重新构建。');
    }
  }
  return { folder, manifest, files: [...Object.keys(files), name] };
}

const app = readPackage('app', 'app-manifest.json');
const targets = [
  { ...readPackage('l10n', 'l10n-manifest.json'), tag: 'l10n-latest', name: '汉化词库与市集数据', latest: false },
  { ...readPackage('assets', 'assets-manifest.json'), tag: 'assets-latest', name: '静态资源包', latest: false },
  { ...app, tag: 'v' + app.manifest.version, name: 'PoE2 配装查看器 v' + app.manifest.version, latest: true },
];
const releases = request('https://api.github.com/repos/' + repo + '/releases?per_page=100');
for (const target of targets) {
  const existing = releases.find(release => release.tag_name === target.tag);
  if (existing && target.latest && !existing.draft) throw new Error(target.tag + ' 已发布，请使用新的应用版本。');
  const body = target.latest
    ? '新增程序、汉化与资源包的签名更新，以及 pob4agents2 / PoB2 独立版本检测。包含规划提升计算与交互修复。\n\nWindows 用户可下载 portable.zip 解压运行，或使用 setup.exe 安装。源码整包需要本机 Node.js。\n\n当前资源快照包含 0.5 天赋树，1.0 天赋布局适配仍在进行。'
    : '客户端在线更新用数据包。清单已使用 Ed25519 签名，客户端会校验签名与 SHA-256。';
  let release = existing || request('https://api.github.com/repos/' + repo + '/releases', { method: 'POST', body: {
    tag_name: target.tag, target_commitish: 'main', name: target.name, body, draft: true, make_latest: 'false',
  } });
  for (const name of target.files) {
    const prior = release.assets?.find(asset => asset.name === name);
    if (prior) request('https://api.github.com/repos/' + repo + '/releases/assets/' + prior.id, { method: 'DELETE' });
    request(release.upload_url.replace(/\{.*$/, '') + '?name=' + encodeURIComponent(name), { method: 'POST', file: join(target.folder, name) });
    console.log('已上传 ' + name);
  }
  release = request('https://api.github.com/repos/' + repo + '/releases/' + release.id, { method: 'PATCH', body: {
    name: target.name, body, draft: false, make_latest: target.latest ? 'true' : 'false',
  } });
  console.log('已发布 ' + release.html_url);
}
