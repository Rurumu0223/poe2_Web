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
import { passiveTreeIndexes, PASSIVE_TREE_VERSIONS } from '../trade-affix-links.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const packages = resolve(root, '..', 'releases');
const repo = 'Rurumu0223/poe2_Web';
const onlyIndex = process.argv.indexOf('--only');
const packageNames = ['l10n', 'assets', 'app'];
const selected = onlyIndex < 0 ? packageNames : (process.argv[onlyIndex + 1] ?? '').split(',');
if (selected.some(kind => !packageNames.includes(kind))) throw new Error('--only 请选择 l10n、assets、app，可用逗号分隔。');
// Validate the actual l10n package only when this release includes it. App-only updates
// intentionally omit the full ZIP so an unrelated, older data package cannot block them.
if (selected.includes('l10n')) {
  await auditDataDirectory(join(packages, 'l10n'), { reportPath: join(packages, 'publish-data-audit.json') });
  const officialAudit = auditOfficialTradeStats(await readAuditFiles(join(packages, 'l10n')), await fetchOfficialTrade2Stats());
  writeFileSync(join(packages, 'publish-official-trade-audit.json'), JSON.stringify(officialAudit, null, 2) + '\n');
  assertDataAudit(officialAudit);
}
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

const app = selected.includes('app') ? readPackage('app', 'app-manifest.json') : null;
const l10n = selected.includes('l10n') ? readPackage('l10n', 'l10n-manifest.json') : null;
const assets = selected.includes('assets') ? readPackage('assets', 'assets-manifest.json') : null;
if (l10n && assets) {
  const links = decodeDataFile('trade-affix-links.json.gz', readFileSync(join(l10n.folder, 'trade-affix-links.json.gz')));
  const indexes = passiveTreeIndexes(links);
  for (const version of PASSIVE_TREE_VERSIONS) {
    const tree = assets.manifest.tree?.find(file => file.file === 'tree/' + version + '/data.json.gz');
    if (!tree?.sha256 || indexes[version]?.treeSha256 !== tree.sha256) {
      throw new Error('待发布词库关联与资源包的天赋树版本不同 ' + version);
    }
  }
}
const targets = [
  ...(app ? [{ ...app, tag: 'v' + app.manifest.version, name: 'PoE2 配装查看器 v' + app.manifest.version, latest: true }] : []),
  ...(l10n ? [{ ...l10n, tag: 'l10n-latest', name: '汉化词库与市集数据', latest: false }] : []),
  ...(assets ? [{ ...assets, tag: 'assets-latest', name: '静态资源包', latest: false }] : []),
];
const releases = request('https://api.github.com/repos/' + repo + '/releases?per_page=100');
for (const target of targets) {
  const existing = releases.find(release => release.tag_name === target.tag);
  if (existing && target.latest && !existing.draft) throw new Error(target.tag + ' 已发布，请使用新的应用版本。');
  const body = target.latest
    ? [
        '## Windows 在线更新修复',
        '- 修复本体下载完成后因 `.app-update` 目录被占用而出现的 `EBUSY` 错误。重启服务和启动 PoB 子进程时使用固定工作目录。',
        '- 更新时先校验完整包。遇到占用会重试，根目录仍被占用时可直接替换其内容。若文件无法替换，将尝试恢复原版本和备份。',
        '- 下载结束后进度栏显示安装阶段，遇到文件占用时会提示如何重试。',
        '',
        '## 从旧版升级',
        '本次升级仍由旧版更新器执行。如果遇到目录占用，请从托盘退出查看器，关闭占用该目录的程序，再重新打开并重试。也可直接安装本页的标准安装包或解压便携包到新目录。请保留本机数据目录。',
        '',
        '本版沿用游戏 1.0.1 汉化与市集词库第 16 版及现有静态资源。旧版桌面启动器如需自动读取游戏装备，请使用新版 Windows 安装包或便携包。',
      ].join('\n')
    : target.tag === 'l10n-latest'
      ? `游戏补丁 ${target.manifest.patch}，数据修订 ${target.manifest.dataRevision}。汉化与市集索引已通过官方词条定义核验及导入、检索回归。需要 v${target.manifest.requiresAppVersion} 或更新的程序。`
      : target.tag === 'assets-latest'
        ? `游戏补丁 ${target.manifest.patch}，含 ${target.manifest.artCount.toLocaleString('en-US')} 项静态图标索引及既有的天赋树图集。发布清单使用 Ed25519 签名，客户端校验文件后再激活。需要 v${target.manifest.requiresAppVersion} 或更新的程序。`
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
