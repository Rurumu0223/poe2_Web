import { execFile, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, readdir, rmdir, unlink, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { verifyReleaseManifest } from './release-signatures.mjs';
import { cmpSemver } from './semver.mjs';

const run = promisify(execFile);
const stable = /^\d+\.\d+\.\d+$/;
const samePath = (a, b) => Boolean(a && b) && resolve(a).toLowerCase() === resolve(b).toLowerCase();
const product = 'PoE2 配装查看器';
const cache = '.desktop-update';

// NSIS restores its install directory from the manufacturer key. Check both
// registrations against the actual parent process, including on pre-0.2.53 hosts.
export async function inspectDesktop(baseRoot) {
  const payload = dirname(process.execPath);
  const home = dirname(payload);
  if (process.platform !== 'win32' || process.arch !== 'x64'
    || !samePath(process.execPath, join(home, 'payload', 'node.exe'))
    || !samePath(baseRoot, join(payload, 'web'))) return null;
  const fallback = { mode: 'unverified', version: process.env.POE2_DESKTOP_VERSION || null };
  try {
    const shell = join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const script = `
      $ErrorActionPreference = 'Stop'
      [Console]::OutputEncoding = [Text.Encoding]::UTF8
      $hostFile = Get-Item -LiteralPath (Get-Process -Id ${process.ppid}).Path
      $key = [Microsoft.Win32.Registry]::CurrentUser
      $app = $key.OpenSubKey('Software\\rurumu0223\\${product}')
      $uninstall = $key.OpenSubKey('Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${product}')
      [pscustomobject]@{
        path = $hostFile.FullName
        version = $hostFile.VersionInfo.ProductVersion
        home = $(if ($app) { $app.GetValue('') })
        location = $(if ($uninstall) { $uninstall.GetValue('InstallLocation') })
        registered = $(if ($uninstall) { $uninstall.GetValue('DisplayVersion') })
      } | ConvertTo-Json -Compress`;
    const { stdout } = await run(shell, ['-NoProfile', '-NonInteractive', '-Command', script],
      { windowsHide: true, timeout: 6000 });
    const info = JSON.parse(stdout);
    if (!samePath(info.path, join(home, 'poe2-web-desktop.exe')) || !stable.test(info.version)) return fallback;
    const version = process.env.POE2_DESKTOP_VERSION || info.version;
    if (!existsSync(join(home, 'uninstall.exe'))) return { mode: 'portable', version };
    if (!samePath(home, info.home) || !samePath(home, info.location?.replace(/^"|"$/g, ''))
      || version !== info.version || version !== info.registered) return { mode: 'unverified', version };
    return { mode: 'installed', version, full: existsSync(join(payload, 'offline-pob2', 'bin', 'pob2.exe')) };
  } catch { return fallback; }
}

function installerName(version, full) {
  return 'poe2-web-desktop-' + version + '-x64-' + (full ? 'full-' : '') + 'setup.exe';
}

export function desktopUpdateInfo(desktop, app) {
  if (!desktop) return null;
  const { version: localVersion, mode, full } = desktop;
  const remoteVersion = app.remoteVersion;
  const result = { target: 'desktop', mode, localVersion, remoteVersion, state: 'unknown', canAutoUpdate: false };
  if (mode !== 'installed') return { ...result, state: 'manual', message: mode === 'portable'
    ? '便携版请从发布页下载新版便携包。' : '未确认桌面安装目录，请从发布页手动升级。' };
  if (!stable.test(remoteVersion) || !app.signatureVerified) return { ...result, message: '桌面版本待核对。' };
  if (cmpSemver(localVersion, remoteVersion) >= 0) return { ...result, state: 'clear', message: '桌面程序已是最新。' };
  const meta = app.manifest?.downloads?.[installerName(remoteVersion, full)];
  if (app.localNewer || !validMetadata(meta)) return { ...result, message: '没有匹配当前版本的已签名安装包。' };
  return { ...result, state: 'outdated', canAutoUpdate: true,
    message: '将随本体升级到 v' + remoteVersion + '（' + (full ? '全量版' : '标准版') + '），安装后自动重启托盘。' };
}

function validMetadata(meta) {
  return Number.isSafeInteger(meta?.size) && meta.size > 0 && /^[a-f0-9]{64}$/.test(meta.sha256);
}

function verifyFile(bytes, meta) {
  if (bytes.length !== meta.size || createHash('sha256').update(bytes).digest('hex') !== meta.sha256) {
    throw new Error('桌面安装包大小或 SHA-256 不符，已停止安装。');
  }
}

// A successful restart leaves the installer locked briefly. Only clean our
// own named files, never the user's install directory or application data.
export async function cleanDesktopDownloads(dataDir, version) {
  const root = join(dataDir, cache);
  for (const dir of await readdir(root, { withFileTypes: true }).catch(() => [])) {
    if (!dir.isDirectory() || !/^setup-[a-z0-9]{6}$/i.test(dir.name)) continue;
    const work = join(root, dir.name);
    for (const file of await readdir(work).catch(() => [])) {
      const match = /^poe2-web-desktop-(\d+\.\d+\.\d+)-x64-(?:full-)?setup\.exe$/.exec(file);
      if (match && cmpSemver(match[1], version) <= 0) await unlink(join(work, file)).catch(() => {});
    }
    await rmdir(work).catch(() => {});
  }
}

export async function installDesktop({ baseRoot, dataDir, localApp, releasePublicKey, getRelease,
  inspect = inspectDesktop, launch = spawn }, job) {
  const desktop = await inspect(baseRoot);
  const version = localApp.version;
  if (desktop?.mode !== 'installed' || !stable.test(version) || !(cmpSemver(version, desktop.version) > 0)) {
    throw new Error('只允许为已核实的 Windows 安装版升级到正在运行的新版本体。');
  }
  job.phase = 'check';
  job.message = '正在验证桌面安装目录和发布清单…';
  const manifest = JSON.parse((await getRelease(version, 'app-manifest.json')).toString('utf8'));
  const file = installerName(version, desktop.full);
  const meta = manifest.downloads?.[file];
  if (!verifyReleaseManifest(manifest, releasePublicKey) || manifest.kind !== 'app' || manifest.version !== version
    || (localApp.commit && manifest.commit !== localApp.commit) || !validMetadata(meta)) {
    throw new Error('桌面安装包签名清单、版本或提交号不匹配，已停止安装。');
  }
  job.phase = 'download';
  job.message = '正在下载 Windows 桌面程序 v' + version + '…';
  job.totalBytes = meta.size;
  const bytes = await getRelease(version, file, ({ receivedBytes }) => {
    job.receivedBytes = receivedBytes;
    job.percent = Math.min(90, Math.round(receivedBytes * 90 / meta.size));
  });
  job.phase = 'verify';
  job.percent = 92;
  job.message = '正在核验桌面安装包…';
  verifyFile(bytes, meta);
  const root = join(dataDir, cache);
  await mkdir(root, { recursive: true });
  const work = await mkdtemp(join(root, 'setup-'));
  const installer = join(work, file);
  try {
    await writeFile(installer, bytes, { flag: 'wx' });
    const current = await inspect(baseRoot);
    if (current?.mode !== 'installed' || current.version !== desktop.version || current.full !== desktop.full) {
      throw new Error('桌面安装状态已变化，请重新检查更新。');
    }
    verifyFile(await readFile(installer), meta);
    // Tauri NSIS handles Restart Manager, reuses the verified HKCU path and
    // restarts the tray. Do not pass the old service's launch environment.
    const env = { ...process.env };
    for (const key of Object.keys(env)) if (/^(POE2_|POB_GUIDE_PORT$)/i.test(key)) delete env[key];
    const child = launch(installer, ['/P', '/UPDATE', '/NS', '/R'], { cwd: work, detached: true, stdio: 'ignore', env });
    await new Promise((resolve, reject) => {
      child.once('error', reject);
      child.once('spawn', resolve);
    });
    child.unref();
    Object.assign(job, { status: 'reloading', phase: 'install', percent: 97, result: { version },
      message: '正在原目录升级桌面程序，等待托盘自动重启…' });
    // Normally this service stops with its parent before the installer exits.
    child.once('exit', code => {
      const message = '桌面安装程序已退出（' + code + '），未检测到托盘重启。请重新检查版本。';
      Object.assign(job, { status: 'error', phase: 'error', message, error: message, finishedAt: new Date().toISOString() });
      unlink(installer).then(() => rmdir(work)).catch(() => {});
    });
  } catch (err) {
    await unlink(installer).catch(() => {});
    await rmdir(work).catch(() => {});
    throw err;
  }
}
