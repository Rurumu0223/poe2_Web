import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const outRoot = resolve(root, '..', 'releases');
const shortHash = execFileSync('git', ['-C', root, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim();
const versionArg = process.argv[2]?.trim() || shortHash;

const l10nManifest = JSON.parse(readFileSync(join(root, 'l10n', 'l10n-manifest.json'), 'utf8'));
const assetsManifest = JSON.parse(readFileSync(join(root, 'assets', 'assets-manifest.json'), 'utf8'));

const stageBase = join(outRoot, '_stage');
rmSync(stageBase, { recursive: true, force: true });

function zipDirectory(sourceDir, zipPath) {
  rmSync(zipPath, { force: true });
  mkdirSync(dirname(zipPath), { recursive: true });
  execFileSync('powershell.exe', [
    '-NoProfile', '-Command',
    `Compress-Archive -Path '${sourceDir.replaceAll("'", "''")}' -DestinationPath '${zipPath.replaceAll("'", "''")}' -CompressionLevel Optimal -Force`,
  ], { stdio: 'inherit' });
}

// 1. l10n package (for Release tag: l10n-latest)
const l10nOut = join(outRoot, 'l10n');
const linksPath = join(root, 'l10n', 'trade-affix-links.json.gz');
if (existsSync(linksPath)) {
  const { sources } = JSON.parse(gunzipSync(readFileSync(linksPath)));
  for (const [key, file] of [['mods', 'poe2db-mods.json.gz'], ['market', 'trade2-mapping.json.gz']]) {
    const actual = createHash('sha256').update(readFileSync(join(root, 'l10n', file))).digest('hex');
    if (actual !== sources?.[key]?.sha256) throw new Error(`市集关联与 ${file} 版本不同，请先运行 node scripts/build-trade-affix-links.mjs`);
  }
}
mkdirSync(l10nOut, { recursive: true });
copyFileSync(join(root, 'l10n', 'poe2db-mods.json.gz'), join(l10nOut, 'poe2db-mods.json.gz'));
const companionFiles = ['trade-rules.json', 'trade2-mapping.json.gz', 'trade-affix-links.json.gz', 'uniques-index.json.gz', 'bases-index.json.gz'];
const companionsMeta = {};
for (const fileName of companionFiles) {
  const srcPath = join(root, 'l10n', fileName);
  if (!existsSync(srcPath)) continue;
  copyFileSync(srcPath, join(l10nOut, fileName));
  const buf = readFileSync(srcPath);
  const meta = {
    size: buf.length,
    sha256: createHash('sha256').update(buf).digest('hex'),
  };
  if (fileName === 'trade-rules.json') {
    try {
      const parsed = JSON.parse(buf.toString('utf8'));
      if (parsed?.rulesVersion) meta.version = parsed.rulesVersion;
    } catch { /* ignore */ }
  }
  companionsMeta[fileName] = meta;
}
const l10nManifestOut = { ...l10nManifest, companions: companionsMeta };
writeFileSync(join(l10nOut, 'l10n-manifest.json'), JSON.stringify(l10nManifestOut, null, 2) + '\n', 'utf8');

// 2. assets package (for Release tag: assets-latest)
const assetsOut = join(outRoot, 'assets');
mkdirSync(assetsOut, { recursive: true });
copyFileSync(join(root, 'assets', 'assets-manifest.json'), join(assetsOut, 'assets-manifest.json'));
copyFileSync(join(root, 'assets', 'art-index.json.gz'), join(assetsOut, 'art-index.json.gz'));
const assetsStage = join(stageBase, 'assets-pkg', 'assets');
cpSync(join(root, 'assets'), assetsStage, { recursive: true });
const assetsZip = join(assetsOut, `poe2_Web-assets-${assetsManifest.patch ?? versionArg}.zip`);
zipDirectory(assetsStage, assetsZip);

// 3. app package (pure code + dist/, no assets/ or l10n/) & full all-in-one bundle
const appOut = join(outRoot, 'app');
mkdirSync(appOut, { recursive: true });
const rootMjsFiles = readdirSync(root).filter(name => name.endsWith('.mjs')).sort();
const appFiles = ['.gitignore', 'README.md', 'start.cmd', 'app-manifest.json', ...rootMjsFiles];
const appDirs = ['dist', 'agents', 'docs', 'scripts'];

const appStage = join(stageBase, 'app-pkg', 'poe2_Web');
mkdirSync(appStage, { recursive: true });
for (const file of appFiles) {
  if (existsSync(join(root, file))) copyFileSync(join(root, file), join(appStage, file));
}
for (const dir of appDirs) {
  if (existsSync(join(root, dir))) cpSync(join(root, dir), join(appStage, dir), { recursive: true });
}
const appZip = join(appOut, `poe2_Web-app-${versionArg}.zip`);
zipDirectory(appStage, appZip);
const appManifestBase = existsSync(join(root, 'app-manifest.json'))
  ? JSON.parse(readFileSync(join(root, 'app-manifest.json'), 'utf8'))
  : { kind: 'app', schema: 1, version: versionArg };
const appManifestOut = {
  ...appManifestBase,
  version: /^v?\d+\.\d+\.\d+/.test(versionArg) ? versionArg.replace(/^v/, '') : appManifestBase.version,
  commit: shortHash,
  file: `poe2_Web-app-${versionArg}.zip`,
  updatedAt: new Date().toISOString(),
};
writeFileSync(join(appOut, 'app-manifest.json'), JSON.stringify(appManifestOut, null, 2) + '\n', 'utf8');

const fullStage = join(stageBase, 'full-pkg', 'poe2_Web');
cpSync(appStage, fullStage, { recursive: true });
cpSync(join(root, 'assets'), join(fullStage, 'assets'), { recursive: true });
cpSync(join(root, 'l10n'), join(fullStage, 'l10n'), { recursive: true });
const fullZip = join(appOut, `poe2_Web-full-${versionArg}.zip`);
zipDirectory(fullStage, fullZip);

rmSync(stageBase, { recursive: true, force: true });

const kb = p => (statSync(p).size / 1024).toFixed(1) + ' KB';
console.log('=== Release packages generated ===');
console.log('1) l10n/  (Tag: l10n-latest)');
console.log('   - l10n-manifest.json   ', kb(join(l10nOut, 'l10n-manifest.json')));
console.log('   - poe2db-mods.json.gz  ', kb(join(l10nOut, 'poe2db-mods.json.gz')), `(patch ${l10nManifest.patch}, ${l10nManifest.slugCount} slugs)`);
console.log('2) assets/ (Tag: assets-latest)');
console.log('   - assets-manifest.json ', kb(join(assetsOut, 'assets-manifest.json')));
console.log('   - art-index.json.gz    ', kb(join(assetsOut, 'art-index.json.gz')), `(${assetsManifest.artCount} icons)`);
console.log('   -', `poe2_Web-assets-${assetsManifest.patch ?? versionArg}.zip`, kb(assetsZip));
console.log('3) app/   (Tag: v0.x.y)');
console.log('   -', `poe2_Web-app-${versionArg}.zip `, kb(appZip), '(pure app code)');
console.log('   -', `poe2_Web-full-${versionArg}.zip`, kb(fullZip), '(all-in-one)');
