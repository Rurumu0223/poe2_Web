import { execFile } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, delimiter, dirname, isAbsolute, join, resolve } from 'node:path';
import { promisify } from 'node:util';

const file = path => {
  try { return statSync(path).isFile(); } catch { return false; }
};
const unquote = value => String(value ?? '').trim().replace(/^"|"$/g, '');
const key = path => process.platform === 'win32' ? resolve(path).toLowerCase() : resolve(path);
const distinct = paths => [...new Map(paths.filter(Boolean).map(p => [key(p), resolve(p)])).values()];

function pathsFor(exe, env, defaultRuntime) {
  const exeDir = dirname(exe);
  const installRoot = basename(exeDir).toLowerCase() === 'bin' ? dirname(exeDir) : exeDir;
  const local = join(installRoot, 'runtime');
  const override = unquote(env.POB2_RUNTIME_DIR);
  const runtimeHint = override ? resolve(override) : existsSync(local) ? local : undefined;
  const engine = join(runtimeHint || defaultRuntime, 'engine');
  const paired = file(join(engine, 'PoE2', 'manifest.xml')) && file(join(engine, 'Data', 'bridge', 'bridge.lua'));
  return { exe, exeDir, installRoot, runtimeHint, paired };
}

function toolFiles(dir) {
  return [join(dir, 'bin', 'pob2.exe'), join(dir, 'pob2.exe')];
}

// Automatic activation stays within the launcher/installer, user and PATH locations.
// An explicit selection is authoritative even if its drive is currently unavailable.
function automaticPaths({ baseRoot, defaultRuntime, env = process.env, home = homedir() }) {
  const installDir = unquote(env.POB2_INSTALL_DIR);
  const path = (env.PATH ?? '').split(delimiter).map(unquote).filter(isAbsolute);
  return [
    ...(isAbsolute(installDir) ? toolFiles(installDir) : []),
    ...[1, 2, 3].map(n => resolve(baseRoot, ...Array(n).fill('..'), 'pob4agents2', 'bin', 'pob2.exe')),
    ...toolFiles(defaultRuntime),
    ...path.map(dir => join(dir, 'pob2.exe')),
    ...toolFiles(join(home, '.pob4agents2')),
    ...toolFiles(join(home, 'pob4agents2')),
    ...toolFiles(join(isAbsolute(env.SCOOP || '') ? env.SCOOP : join(home, 'scoop'), 'apps', 'pob2', 'current')),
    ...(env.LOCALAPPDATA ? toolFiles(join(env.LOCALAPPDATA, 'Programs', 'pob4agents2')) : []),
    ...(env.ProgramFiles ? toolFiles(join(env.ProgramFiles, 'pob4agents2')) : []),
  ];
}

export function locatePob(options) {
  const { configuredRoot, defaultRuntime, env = process.env } = options;
  const candidates = configuredRoot ? toolFiles(resolve(configuredRoot)) : automaticPaths(options);
  let first;
  for (const exe of distinct(candidates)) {
    if (!file(exe)) continue;
    const found = pathsFor(exe, env, defaultRuntime);
    if (configuredRoot || found.paired) return found;
    first ??= found;
  }
  return first || pathsFor(candidates[0], env, defaultRuntime);
}

// Read Windows installation hints without opening shortcuts or starting PoB.
// Only inspect known names, never enumerate the contents of entire drives.
const windowsQuery = String.raw`
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
$dirs = @(
  $roots = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*','HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*','HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*'
  Get-ItemProperty -Path $roots | Where-Object { $_.DisplayName -match 'Path of Building|pob4agents2|pob2' } | ForEach-Object {
    $_.InstallLocation
    foreach ($value in @($_.DisplayIcon,$_.UninstallString)) {
      if ($value -match '^"?([A-Za-z]:\\[^"]+?\.exe)(?:"|,|$)') { [IO.Path]::GetDirectoryName($Matches[1]) }
    }
  }
  Get-Process -Name 'Path of Building-PoE2','pob2' | ForEach-Object { if ($_.Path) { [IO.Path]::GetDirectoryName($_.Path) } }
  $shell = New-Object -ComObject WScript.Shell
  foreach ($folder in 'DesktopDirectory','CommonDesktopDirectory','Programs','CommonPrograms') {
    $base = [Environment]::GetFolderPath($folder)
    if (!$base) { continue }
    Get-ChildItem -LiteralPath $base -Filter '*.lnk' -File -Recurse:($folder -like '*Programs') |
      Where-Object { $_.BaseName -match 'Path of Building|pob4agents2|^pob2$' } |
      ForEach-Object { [IO.Path]::GetDirectoryName($shell.CreateShortcut($_.FullName).TargetPath) }
  }
)
@{ dirs = @($dirs | Where-Object { $_ } | Select-Object -Unique); drives = @([IO.DriveInfo]::GetDrives() | Where-Object { $_.DriveType -eq 'Fixed' } | ForEach-Object { $_.Name }) } | ConvertTo-Json -Compress
`;

export async function windowsPobHints() {
  if (process.platform !== 'win32' || !process.env.SystemRoot) return {};
  try {
    const ps = join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const { stdout } = await promisify(execFile)(ps, ['-NoProfile', '-NonInteractive', '-Command', windowsQuery],
      { windowsHide: true, timeout: 3500, maxBuffer: 128 * 1024 });
    return JSON.parse(stdout.replace(/^\uFEFF/, ''));
  } catch { return {}; }
}

function desktopPob(dir) {
  if (!file(join(dir, 'Path of Building-PoE2.exe'))) return null;
  try {
    const xml = readFileSync(join(dir, 'manifest.xml'), 'utf8');
    if (!/PathOfBuildingCommunity\/PathOfBuilding-PoE2\//i.test(xml)) return null;
    const version = xml.match(/<Version\b[^>]*\bnumber=["'](\d+\.\d+\.\d+[a-z]?)["']/i)?.[1];
    return version ? { dir, version } : null;
  } catch { return null; }
}

export function inspectPobHints(options) {
  const { baseRoot, defaultRuntime, env = process.env, hints = {} } = options;
  const roots = [env.LOCALAPPDATA, env.ProgramFiles, env['ProgramFiles(x86)'], env.APPDATA,
    env.LOCALAPPDATA && join(env.LOCALAPPDATA, 'Programs'), dirname(baseRoot), resolve(baseRoot, '../..')];
  const named = ['Path of Building-PoE2', 'Path of Building PoE2', 'Path of Building 2', 'PathOfBuilding-PoE2', 'pob4agents2'];
  const locations = (hints.dirs ?? []).map(unquote).filter(p => isAbsolute(p) && !/^[\\/]{2}/.test(p));
  for (const drive of hints.drives ?? []) {
    roots.push(drive, join(drive, 'Games'), join(drive, 'POE2'), join(drive, 'Tools'));
  }
  for (const root of roots.filter(Boolean)) {
    for (const name of named) locations.push(join(root, name));
  }
  const standalone = [];
  const tools = [];
  const candidates = automaticPaths(options);
  for (const dir of distinct(locations)) {
    const desktop = desktopPob(dir);
    if (desktop) standalone.push(desktop);
    candidates.push(...toolFiles(dir));
  }
  for (const exe of distinct(candidates)) {
    if (!file(exe) || !file(join(dirname(exe), 'assets', 'ssot', 'lua', 'headless_runner.lua'))) continue;
    const { installRoot, paired } = pathsFor(exe, env, defaultRuntime);
    if (!tools.some(t => key(t.dir) === key(installRoot))) tools.push({ dir: installRoot, paired });
  }
  return { standalone, tools: tools.sort((a, b) => Number(b.paired) - Number(a.paired)) };
}
