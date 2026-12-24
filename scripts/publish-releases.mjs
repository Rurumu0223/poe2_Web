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
        '- 同步游戏 1.0.1 与 PoB2 0.28.0 词条、天赋和物品索引，补齐新增盾牌底材、项链、精髓、宝石与暗金数据。',
        '- 补全新项链和盾牌底材的简繁名称，复核普通词池、来源特殊词池及数值区间，并阻断既有中文词条退回英文的更新。',
        '- 更新苍白君主亲和卡片与 Trade2 搜索名称，双武器组和武器亲和统计按 1.0.1 公告核对。',
        '- 剧情奖励识别覆盖 19 个正式节点和 15 个多选效果，保留节点数据来源并核验属性标签与数值。',
        '- 亵渎揭示采用三条互不重复的候选。可手动选择，也可在模拟中设置金、银、铜三档优先级，每档可包含多条目标词缀。',
        '- 深渊回响可将整组三条候选重掷一次。模拟仍未命中时，会按装备规则记录光明预兆与剥离石移除亵渎词、重新施加同方向占位的回退过程和材料消耗。',
        '- 领主、黑血、至高者预兆可在武器和首饰揭示时保证对应 Boss 词池的一条候选。专属词池证据不完整的底材会阻止模拟。',
        '- 改进制作工作台的模式切换、揭示锁定提示、候选展示、步骤动画与窄屏排版，并支持减少动态效果设置。',
        '- 候选权重、阶级和值分布继续标明估算状态，不作为游戏认证的精确概率。',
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
