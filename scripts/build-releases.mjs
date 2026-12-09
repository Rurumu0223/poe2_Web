import { execFileSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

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
mkdirSync(l10nOut, { recursive: true });
copyFileSync(join(root, 'l10n', 'l10n-manifest.json'), join(l10nOut, 'l10n-manifest.json'));
copyFileSync(join(root, 'l10n', 'poe2db-mods.json.gz'), join(l10nOut, 'poe2db-mods.json.gz'));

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
const appFiles = [
  '.gitignore', 'README.md', 'start.cmd',
  'server.mjs', 'build-history.mjs', 'mod-affixes.mjs', 'l10n.mjs', 'art.mjs',
  'tree.mjs', 'stat-sources.mjs', 'skill-sources.mjs', 'engine-rpc.mjs',
];
const appDirs = ['dist', 'docs', 'scripts'];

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
