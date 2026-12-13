import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { detectSystemProxy } from '../net-fetch.mjs';
import { verifyReleaseManifest } from '../release-signatures.mjs';
import { readReleasePrivateKey } from './release-signing.mjs';
import { auditDataDirectory, readAuditFiles } from './audit-data.mjs';
import { assertDataAudit, auditOfficialTradeStats, decodeDataFile } from '../data-audit.mjs';
import { fetchOfficialTrade2Stats } from './sync-trade2-mapping.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const packages = resolve(root, '..', 'releases');
const repo = 'Rurumu0223/poe2_Web';
const onlyIndex = process.argv.indexOf('--only');
const only = onlyIndex < 0 ? null : process.argv[onlyIndex + 1];
if (onlyIndex >= 0 && !['l10n', 'assets', 'app'].includes(only)) throw new Error('--only 必须指定 l10n、assets 或 app。');
// Validate the actual uploaded data, then run the matching regressions before contacting GitHub.
await auditDataDirectory(join(packages, 'l10n'), { reportPath: join(packages, 'publish-data-audit.json') });
const officialAudit = auditOfficialTradeStats(await readAuditFiles(join(packages, 'l10n')), await fetchOfficialTrade2Stats());
writeFileSync(join(packages, 'publish-official-trade-audit.json'), JSON.stringify(officialAudit, null, 2) + '\n');
assertDataAudit(officialAudit);
const tests = readdirSync(join(root, 'tests')).filter(file => file.endsWith('.test.mjs')).map(file => 'tests/' + file);
execFileSync(process.execPath, ['--test', '--test-concurrency=1', ...tests], { cwd: root, stdio: 'inherit', windowsHide: true });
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

const app = !only || only === 'app' ? readPackage('app', 'app-manifest.json') : null;
const l10n = !only || only === 'l10n' ? readPackage('l10n', 'l10n-manifest.json') : null;
const assets = !only || only === 'assets' ? readPackage('assets', 'assets-manifest.json') : null;
if (l10n && assets) {
  const links = decodeDataFile('trade-affix-links.json.gz', readFileSync(join(l10n.folder, 'trade-affix-links.json.gz')));
  if (links.sources.tree?.sha256 !== assets.manifest.tree?.find(file => file.file.endsWith('/data.json.gz'))?.sha256) {
    throw new Error('待发布词库关联与资源包的天赋树版本不同。');
  }
}
const targets = [
  ...(l10n ? [{ ...l10n, tag: 'l10n-latest', name: '汉化词库与市集数据', latest: false }] : []),
  ...(assets ? [{ ...assets, tag: 'assets-latest', name: '静态资源包', latest: false }] : []),
  ...(app ? [{ ...app, tag: 'v' + app.manifest.version, name: 'PoE2 配装查看器 v' + app.manifest.version, latest: true }] : []),
];
const releases = request('https://api.github.com/repos/' + repo + '/releases?per_page=100');
for (const target of targets) {
  const existing = releases.find(release => release.tag_name === target.tag);
  if (existing && target.latest && !existing.draft) throw new Error(target.tag + ' 已发布，请使用新的应用版本。');
  const body = target.latest
    ? '角色面板增加 1.0 剧情奖励核对，按章节查看武器组天赋点、永久抗性和精魂，标记随原配装保存。\n\n首次安装 PoB2 时由玩家选择目录。全量安装包（full-setup.exe）内置 pob4agents2 0.2.5 与 PoB2 0.25.0，在环境配置选择目录后可离线安装。已有 PoB2 的用户可在线更新程序本体。\n\n内置工具的对应源码在 [pob4agents2 0.2.5](https://github.com/Path-of-Agents/pob4agents/archive/refs/tags/poe2-v0.2.5.zip) 和 [PoB2 0.25.0](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/tree/v0.25.0)。'
    : target.tag === 'l10n-latest'
      ? '本次检查编年史 81 个分类，版本仍为 1.0.0；5 个分类有译文更新，三个盾牌分类上游返回 404，沿用上一版已收录词池。官方 Trade2 目录从 8,870 条更新到 8,889 条，新增 19 条，没有删除或既有英文定义变化。关联验收覆盖 8,161 / 11,323 条，2,911 条检索编译与 1,454 条词缀导入回归通过，61 项来源数值差异保留人工复核。'
      : target.tag === 'assets-latest'
        ? '静态图标索引更新到 4,474 项。天赋资源保留 PoB2 0_5 并新增 1_0 坐标与配套图集，资源清单已校验所有文件的 SHA-256。发布包使用 Ed25519 签名，客户端完整校验后再激活。'
        : '客户端在线更新用数据包，已通过数据匹配验收、官方当前定义核验与检索编译回归。清单使用 Ed25519 签名，客户端校验签名、SHA-256 和业务关联。已复核映射采用数据修订号更新，保留尚待复核项及来源说明。';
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
