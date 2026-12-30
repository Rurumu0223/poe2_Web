import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readReleasePrivateKey, signReleaseManifest } from './release-signing.mjs';
import { L10N_FILES } from '../l10n-store.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const outRoot = resolve(root, '..', 'releases');
const appManifestBase = JSON.parse(readFileSync(join(root, 'app-manifest.json'), 'utf8'));
const versionArg = process.argv[2]?.startsWith('--') ? null : process.argv[2]?.trim();
const version = (versionArg || appManifestBase.version).replace(/^v/, '');
if (version !== appManifestBase.version) throw new Error('构建版本必须与 app-manifest.json 一致。');
const privateKey = readReleasePrivateKey();
const commit = execFileSync('git', ['-C', root, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8', windowsHide: true }).trim();
const stageBase = join(outRoot, '_stage');
const onlyIndex = process.argv.indexOf('--only');
const targets = ['l10n', 'assets', 'app'];
const selected = onlyIndex < 0 ? targets : (process.argv[onlyIndex + 1] ?? '').split(',');
if (selected.some(target => !targets.includes(target))) throw new Error('--only 请选择 l10n、assets、app，可用逗号分隔。');

function writeJson(path, value) {
  writeFileSync(path, JSON.stringify(value, null, 2) + '\n', 'utf8');
}

function fileMetadata(path) {
  const bytes = readFileSync(path);
  return { size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
}

function zipDirectory(sourceDir, zipPath) {
  rmSync(zipPath, { force: true });
  mkdirSync(dirname(zipPath), { recursive: true });
  const quote = value => "'" + value.replaceAll("'", "''") + "'";
  execFileSync('powershell.exe', ['-NoProfile', '-Command',
    "$ErrorActionPreference = 'Stop'; Add-Type -AssemblyName System.IO.Compression.FileSystem; "
    + '[IO.Compression.ZipFile]::CreateFromDirectory(' + quote(sourceDir) + ', ' + quote(zipPath)
    + ', [IO.Compression.CompressionLevel]::Optimal, $true)'], { stdio: 'inherit', windowsHide: true });
}

function buildL10n() {
  const source = join(root, 'l10n');
  const output = join(outRoot, 'l10n');
  mkdirSync(output, { recursive: true });
  const manifest = JSON.parse(readFileSync(join(source, 'l10n-manifest.json'), 'utf8'));
  const companions = {};
  for (const file of L10N_FILES.filter(name => name !== 'l10n-manifest.json')) {
    copyFileSync(join(source, file), join(output, file));
    if (file === manifest.file) continue;
    companions[file] = fileMetadata(join(source, file));
    if (file === 'trade-rules.json') companions[file].version = JSON.parse(readFileSync(join(source, file))).rulesVersion;
  }
  writeJson(join(output, 'l10n-manifest.json'), signReleaseManifest({ ...manifest,
    requiresAppVersion: version,
    ...fileMetadata(join(source, manifest.file)), companions }, privateKey));
}

function buildAssets() {
  const output = join(outRoot, 'assets');
  mkdirSync(output, { recursive: true });
  const manifest = JSON.parse(readFileSync(join(root, 'assets', 'assets-manifest.json'), 'utf8'));
  const file = 'poe2_Web-assets-' + manifest.patch + '.zip';
  const staged = join(stageBase, 'assets-pkg', 'assets');
  cpSync(join(root, 'assets'), staged, { recursive: true });
  zipDirectory(staged, join(output, file));
  copyFileSync(join(root, 'assets', 'art-index.json.gz'), join(output, 'art-index.json.gz'));
  writeJson(join(output, 'assets-manifest.json'), signReleaseManifest({ ...manifest, file,
    requiresAppVersion: version,
    ...fileMetadata(join(output, file)) }, privateKey));
}

function buildApp() {
  const output = join(outRoot, 'app');
  mkdirSync(output, { recursive: true });
  const staged = join(stageBase, 'app-pkg', 'poe2_Web');
  mkdirSync(staged, { recursive: true });
  for (const file of ['.gitignore', 'README.md', 'start.cmd', 'credits.json', ...readdirSync(root).filter(name => name.endsWith('.mjs')).sort()]) {
    copyFileSync(join(root, file), join(staged, file));
  }
  for (const dir of ['dist', 'agents', 'docs', 'scripts', 'licenses']) {
    cpSync(join(root, dir), join(staged, dir), { recursive: true });
  }
  const installedManifest = { ...appManifestBase, version, commit };
  writeJson(join(staged, 'app-manifest.json'), installedManifest);
  const file = 'poe2_Web-app-' + version + '.zip';
  zipDirectory(staged, join(output, file));
  const downloads = { [file]: fileMetadata(join(output, file)) };
  const fullFile = 'poe2_Web-full-' + version + '.zip';
  if (selected.includes('l10n') && selected.includes('assets')) {
    const full = join(stageBase, 'full-pkg', 'poe2_Web');
    cpSync(staged, full, { recursive: true });
    cpSync(join(root, 'assets'), join(full, 'assets'), { recursive: true });
    cpSync(join(root, 'l10n'), join(full, 'l10n'), { recursive: true });
    zipDirectory(full, join(output, fullFile));
    downloads[fullFile] = fileMetadata(join(output, fullFile));
  } else rmSync(join(output, fullFile), { force: true });
  const desktopOut = join(root, 'desktop', 'out');
  const builds = existsSync(desktopOut) ? readdirSync(desktopOut).filter(name => name.startsWith('build-')).sort().reverse() : [];
  const desktop = builds.map(name => join(desktopOut, name)).find(path => existsSync(join(path, 'poe2-web-desktop-' + version + '-x64-portable.zip')));
  if (desktop) {
    const bundled = join(desktop, 'poe2-web-desktop-portable', 'payload', 'web', 'l10n');
    for (const name of L10N_FILES.filter(file => file !== 'l10n-manifest.json')) {
      if (!existsSync(join(bundled, name)) || fileMetadata(join(bundled, name)).sha256 !== fileMetadata(join(root, 'l10n', name)).sha256) {
        throw new Error('桌面包内置词库与本次数据不同，请重新构建桌面版本。');
      }
    }
    for (const name of readdirSync(desktop).filter(name => name.endsWith('.zip') || name.endsWith('.exe'))) {
      const publishedName = name.endsWith('.exe') && !name.endsWith('-full-setup.exe')
        ? 'poe2-web-desktop-' + version + '-x64-setup.exe'
        : name;
      copyFileSync(join(desktop, name), join(output, publishedName));
      downloads[publishedName] = fileMetadata(join(output, publishedName));
    }
  }
  writeJson(join(output, 'app-manifest.json'), signReleaseManifest({ ...installedManifest,
    file, ...downloads[file], downloads }, privateKey));
}

try {
  mkdirSync(outRoot, { recursive: true });
  // Keep an app-only hotfix on the reviewed data generation shipped to existing clients.
  const auditMode = selected.includes('l10n') ? '--prepare' : '--verify-engine';
  execFileSync(process.execPath, ['scripts/audit-data.mjs', auditMode, '--report', join(outRoot, 'data-audit.json')], { cwd: root, stdio: 'inherit', windowsHide: true });
  if (process.argv.includes('--full-tests')) {
    const tests = readdirSync(join(root, 'tests')).filter(file => file.endsWith('.test.mjs')).map(file => 'tests/' + file);
    execFileSync(process.execPath, ['--test', '--test-concurrency=1', ...tests], { cwd: root, stdio: 'inherit', windowsHide: true });
  }
  rmSync(stageBase, { recursive: true, force: true });
  if (selected.includes('l10n')) buildL10n();
  if (selected.includes('assets')) buildAssets();
  if (selected.includes('app')) buildApp();
  for (const directory of targets.filter(target => selected.includes(target))) {
    console.log(directory + '/');
    for (const name of readdirSync(join(outRoot, directory))) {
      console.log('  ' + name + '  ' + (statSync(join(outRoot, directory, name)).size / 1024).toFixed(1) + ' KB');
    }
  }
} finally {
  rmSync(stageBase, { recursive: true, force: true });
}
