import { createHash, createPublicKey, verify } from 'node:crypto';
import { execFile } from 'node:child_process';
import { access, cp, lstat, mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join, relative, sep } from 'node:path';
import { promisify } from 'node:util';
import { compareL10nPatches } from './l10n-store.mjs';
import { smartFetch } from './net-fetch.mjs';
import { fetchWithGithubFallback } from './update-sources.mjs';
import { checkPobVersions, comparePobEngineVersions, readPobVersions } from './pob-versions.mjs';
import { cmpSemver } from './semver.mjs';

const run = promisify(execFile);
// Official PoE2 release keys, including the transitional key used by older releases.
const TOOL_KEYS = ['l3DsmkCT6mnqf8EjFab6lZobva70LpYNbj7NVhXVKGI=', 'fvwea+k3NZ54EzRFCoMYgvZLy3XTkKGXxo2UPmsNZIM='];
const TOOL_INVENTORY = 'sea-files.txt';
const LEGACY_WORKER = 'cpu_worker.cjs';

// The Windows SEA release replaced the worker with a file inventory in 0.2.22.
// Desktop packaging uses the same list, including when upgrading an old bin/.
export function pobToolFiles(version) {
  return ['pob2.exe', 'koffi.node', 'assets', 'LICENSE', 'ATTRIBUTION.md',
    cmpSemver(version, '0.2.22') >= 0 ? TOOL_INVENTORY : LEGACY_WORKER];
}

async function verifyToolLayout(stage, version) {
  const allowed = pobToolFiles(version);
  const files = await readdir(stage);
  const unexpected = files.find(name => !allowed.includes(name));
  if (unexpected) throw new Error(`pob4agents2 ${version} 安装包包含不支持的顶层项目：${unexpected}。`);
  const actual = new Set();
  for (const entry of await readdir(stage, { recursive: true, withFileTypes: true })) {
    const path = relative(stage, join(entry.parentPath, entry.name)).split(sep).join('/');
    if (entry.isDirectory() && (path === 'assets' || path.startsWith('assets/'))) continue;
    if (!entry.isFile() || path === 'assets') throw new Error(`pob4agents2 安装包文件类型异常：${path}。`);
    actual.add(path);
  }
  const inventory = allowed.includes(TOOL_INVENTORY);
  for (const name of ['pob2.exe', 'koffi.node', 'assets/ssot/lua/headless_runner.lua', inventory ? TOOL_INVENTORY : LEGACY_WORKER]) {
    if (!actual.has(name)) throw new Error(`pob4agents2 ${version} 安装包缺少必要文件：${name}。`);
  }
  if (inventory) {
    // Compare names only. Never use manifest lines as installation paths.
    const declared = (await readFile(join(stage, TOOL_INVENTORY), 'utf8')).trimEnd().split(/\r?\n/);
    for (const name of declared) {
      if (!actual.delete(name)) throw new Error(`pob4agents2 安装包与文件清单不符，缺失或重复：${name}。`);
    }
    if (actual.size) throw new Error(`pob4agents2 安装包存在清单外文件：${actual.values().next().value}。`);
  }
  return files;
}

async function updateEngine(cli, args) {
  // Release files held by the PoB2 background process before replacing the engine.
  await cli(['stop'], { timeout: 30000 }).catch(() => {});
  const runUpdate = async updateArgs => {
    const update = await cli(updateArgs, { online: true, timeout: 600000 });
    if (update?.networkError) throw new Error(`PoB2 引擎更新源报告网络错误：${update.networkError}`);
    return update;
  };
  try {
    return await runUpdate(args);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const denied = /\bEPERM\b|\bEACCES\b|operation not permitted|access denied/i.test(message);
    const githubRequested = args.includes('--source') && args[args.indexOf('--source') + 1] === 'github';
    if (githubRequested) {
      if (denied) throw new Error(`PoB2 GitHub 引擎包仍无法写入。请确认引擎目录可写，并检查安全软件是否拦截。原始错误：${message}`);
      throw error;
    }
    try {
      return await runUpdate([...args, '--source', 'github']);
    } catch (fallbackError) {
      const fallbackMessage = fallbackError instanceof Error ? fallbackError.message : String(fallbackError);
      const context = /_gitcode_engine/i.test(message)
        ? '失败后暂存目录会自动清理，因此看不到 _gitcode_engine 属于正常现象。'
        : '';
      throw new Error(`默认 PoB2 引擎更新源失败，已切换到 GitHub 通道重试，但仍失败。${context} 请检查网络与引擎目录写入权限。默认源错误：${message} GitHub 重试错误：${fallbackMessage}`);
    }
  }
}

export function verifyPobToolArchive(sums, signature, archive, filename, keys = TOOL_KEYS) {
  const sig = Buffer.from(signature.toString().trim(), 'base64');
  const signed = keys.some(raw => {
    const key = createPublicKey({ key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), Buffer.from(raw, 'base64')]), format: 'der', type: 'spki' });
    return verify(null, sums, key, sig);
  });
  if (!signed) throw new Error('pob4agents2 发布签名校验失败。');
  const entry = sums.toString('utf8').split(/\r?\n/).map(line => line.trim().split(/\s+\*?/))
    .find(parts => parts[1] === filename);
  const hash = createHash('sha256').update(archive).digest('hex');
  if (!entry || entry[0].toLowerCase() !== hash) throw new Error('pob4agents2 安装包 SHA-256 校验失败。');
}

async function expandToolArchive(archive, destination) {
  const quote = value => "'" + value.replaceAll("'", "''") + "'";
  await run('powershell.exe', ['-NoProfile', '-Command',
    `$ErrorActionPreference = 'Stop'; Add-Type -AssemblyName System.IO.Compression.FileSystem; [IO.Compression.ZipFile]::ExtractToDirectory(${quote(archive)}, ${quote(destination)})`],
  { windowsHide: true, timeout: 120000 });
}

export async function installPobTool({ version, exeDir, cli, job, fetchRemote = smartFetch, expand = expandToolArchive, keys = TOOL_KEYS }) {
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('无法识别 PoE2 工具发布版本。');
  const filename = `pob4agents2-${version}-windows-x64.zip`;
  const base = `https://github.com/Path-of-Agents/pob4agents/releases/download/poe2-v${version}/`;
  const download = async (file, options = {}) => {
    const result = await fetchWithGithubFallback(fetchRemote, base + file, { timeoutMs: 180000, retries: 1, ...options });
    if (!result.ok) throw new Error(`下载 ${file} 失败（HTTP ${result.status}）。`);
    return Buffer.from(result.body);
  };
  Object.assign(job, { phase: 'download', percent: 10, message: `正在下载 pob4agents2 ${version}…` });
  const [sums, signature] = await Promise.all([download('SHA256SUMS.txt'), download('SHA256SUMS.txt.sig')]);
  const archive = await download(filename, { onProgress: ({ receivedBytes, totalBytes, percent }) => {
    Object.assign(job, { receivedBytes, totalBytes });
    if (percent != null) job.percent = 10 + Math.round(percent * 0.3);
  } });
  verifyPobToolArchive(sums, signature, archive, filename, keys);

  await mkdir(dirname(exeDir), { recursive: true });
  const temporary = await mkdtemp(join(dirname(exeDir), '.pob2-update-'));
  const stage = join(temporary, 'stage');
  const backup = join(temporary, 'backup');
  const moved = [];
  const installed = [];
  let rollbackFailed = false;
  try {
    const zip = join(temporary, filename);
    await writeFile(zip, archive);
    Object.assign(job, { phase: 'extract', percent: 42, message: '正在解压已验签的工具包…' });
    await expand(zip, stage);
    const files = await verifyToolLayout(stage, version);
    await mkdir(backup);
    Object.assign(job, { phase: 'apply', percent: 44, message: '签名及文件校验通过，正在安装工具…' });
    const hasTool = await access(join(exeDir, 'pob2.exe')).then(() => true, () => false);
    if (hasTool) await cli(['stop'], { timeout: 30000 });
    await mkdir(exeDir, { recursive: true });
    try {
      if (hasTool && files.includes(TOOL_INVENTORY)) {
        const worker = join(exeDir, LEGACY_WORKER);
        const old = await lstat(worker).catch(error => {
          if (error.code !== 'ENOENT') throw error;
        });
        if (old?.isFile()) {
          await rename(worker, join(backup, LEGACY_WORKER));
          moved.push(LEGACY_WORKER);
        }
      }
      for (const name of files) {
        try {
          await rename(join(exeDir, name), join(backup, name));
          moved.push(name);
        } catch (error) {
          if (error.code !== 'ENOENT') throw error;
        }
        await rename(join(stage, name), join(exeDir, name));
        installed.push(name);
      }
      const actual = await cli(['--version'], { text: true });
      if (!new RegExp(`\\bpob2\\s+v?${version.replaceAll('.', '\\.')}\\s+\\(poe2\\)`).test(actual)) {
        throw new Error('新工具版本复验失败。');
      }
    } catch (error) {
      try {
        for (const name of installed.reverse()) await rm(join(exeDir, name), { recursive: true, force: true });
        for (const name of moved.reverse()) await rename(join(backup, name), join(exeDir, name));
      } catch (rollbackError) {
        rollbackFailed = true;
        throw new Error(`工具恢复失败，备份已保留在 ${backup}。${rollbackError.message}`);
      }
      throw error;
    }
  } finally {
    if (!rollbackFailed) await rm(temporary, { recursive: true, force: true }).catch(() => {});
  }
}

async function checkpointBuilds(runtime, cli) {
  const directory = join(runtime, '.web-pob-update-builds');
  const manifest = join(directory, 'builds.json');
  try {
    const slots = JSON.parse(await readFile(manifest, 'utf8'));
    if (!Array.isArray(slots) || slots.some(slot => !/^[a-z0-9._-]{1,48}$/i.test(slot))) throw new Error('配装恢复记录无效。');
    return { directory, slots };
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const status = await cli(['status', '--no-start']);
  const slots = Object.entries(status.slots || {}).filter(([, slot]) => slot.hasLoadedBuild).map(([id]) => id);
  await mkdir(directory, { recursive: true });
  for (const slot of slots) {
    if (!/^[a-z0-9._-]{1,48}$/i.test(slot)) throw new Error('配装槽标识无效。');
    const code = await cli(['export', '--format', 'code', '--target', slot], { text: true });
    if (!/^[A-Za-z0-9_\-+=/]+$/.test(code)) throw new Error('保存更新前配装失败。');
    await writeFile(join(directory, slot + '.txt'), code, 'utf8');
  }
  await writeFile(manifest + '.tmp', JSON.stringify(slots), 'utf8');
  await rename(manifest + '.tmp', manifest);
  return { directory, slots };
}

async function restoreBuilds(checkpoint, cli) {
  const status = await cli(['status'], { timeout: 60000 });
  for (const slot of checkpoint.slots) {
    if (!status.slots?.[slot]?.hasLoadedBuild) {
      await cli(['load', '--file', join(checkpoint.directory, slot + '.txt'), '--target', slot], { timeout: 120000 });
    }
  }
  const verified = await cli(['status', '--no-start']);
  if (checkpoint.slots.some(slot => !verified.slots?.[slot]?.hasLoadedBuild)) throw new Error('配装槽恢复校验失败。');
  await rm(checkpoint.directory, { recursive: true, force: true });
}

export async function installBundledPob({ bundledDir, installRoot, runtime, engineDir, exeDir, cli, job }) {
  const entries = [['bin', exeDir], ['engine', engineDir]];
  await mkdir(runtime, { recursive: true });
  const staging = await mkdtemp(join(installRoot, '.pob2-install-'));
  const installed = [];
  try {
    Object.assign(job, { installing: true, phase: 'apply', percent: 20, message: '正在复制安装包内置的 PoB2 工具和引擎…' });
    for (const [name, destination] of entries) {
      if (await access(destination).then(() => true, () => false)) {
        throw new Error(`所选位置已有 ${name} 目录。请选择另一处位置，或应用已有的 pob4agents2 安装。`);
      }
      await cp(join(bundledDir, name), join(staging, name), { recursive: true, errorOnExist: true, force: false });
    }
    for (const [name, destination] of entries) {
      await rename(join(staging, name), destination);
      installed.push(destination);
    }
    Object.assign(job, { phase: 'verify', percent: 90, message: '正在启动并复验内置的 PoB2 引擎…' });
    const versions = await readPobVersions(engineDir, cli);
    const status = await cli(['status'], { timeout: 60000 });
    if (!versions.tool || !versions.engine || !status.engineAvailable || !status.alive) {
      throw new Error('内置的 pob4agents2 或 PoB2 引擎未通过启动校验。');
    }
    return versions;
  } catch (error) {
    if (installed.includes(exeDir)) await cli(['stop'], { timeout: 30000 }).catch(() => {});
    for (const destination of installed.reverse()) await rm(destination, { recursive: true, force: true });
    throw error;
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

export function createPobUpdater({ exclusive, context, cli, invalidate, activateTool = async () => {}, check = checkPobVersions, installTool = installPobTool }) {
  let job = null;
  return {
    getJob: () => job,
    start(installDir) {
      if (job?.status === 'running') return job;
      const current = { target: 'pob', status: 'running', phase: 'queued', percent: 0,
        message: '等待当前配装操作完成…', startedAt: new Date().toISOString(), finishedAt: null, result: null, error: null };
      job = current;
      exclusive(async () => {
        let changed = false;
        let checkpoint = null;
        let failure = null;
        try {
          const ctx = await context(installDir);
          if (ctx.bundledDir) {
            current.result = { after: await installBundledPob({ ...ctx, cli, job: current }) };
            changed = true;
            await activateTool(ctx);
            return;
          }
          Object.assign(current, { phase: 'check', percent: 3, message: '正在检测 PoE2 工具与引擎更新…' });
          const before = await check(ctx.engineDir, cli, { remote: true });
          current.result = { before };
          current.installing = !before.tool.localVersion;
          const toolKnown = /^\d+\.\d+\.\d+$/.test(before.tool.remoteVersion);
          const engineKnown = /^\d+\.\d+\.\d+[a-z]?$/i.test(before.engine.remoteVersion);
          if (before.engine.ref && (!engineKnown || before.engine.ref.replace(/^v/, '') !== before.engine.remoteVersion)) {
            throw new Error('PoB2 官方引擎版本引用与检测目标不一致，请重新检测。');
          }
          const toolComparisonBefore = compareL10nPatches(before.tool.localVersion, before.tool.remoteVersion);
          const engineComparisonBefore = comparePobEngineVersions(before.engine.localVersion, before.engine.remoteVersion);
          const updateTool = toolKnown && (toolComparisonBefore == null || toolComparisonBefore < 0);
          const updateEngineNow = engineKnown && (engineComparisonBefore == null || engineComparisonBefore < 0);
          // A working installation can update one component while the other
          // channel is unavailable. Never bootstrap with an unverified target.
          if (!engineKnown && (!before.engine.localVersion || !updateTool)) {
            throw new Error('暂未确认 PoB2 引擎正式版本，已保留本机环境。请稍后重新检测。');
          }
          if (!toolKnown && (!before.tool.localVersion || !updateEngineNow)) {
            throw new Error('暂未确认 pob4agents2 工具版本，已保留本机环境。请稍后重新检测。');
          }
          if (before.tool.localVersion) checkpoint = await checkpointBuilds(ctx.runtime, cli);
          if (updateTool) {
            await installTool({ version: before.tool.remoteVersion, exeDir: ctx.exeDir, cli, job: current });
            changed = true;
            await activateTool(ctx);
          }
          if (updateEngineNow) {
            Object.assign(current, { phase: 'engine', percent: 55, receivedBytes: 0, totalBytes: null,
              message: `正在拉取 PoB2 引擎 ${before.engine.remoteVersion}，下载和校验可能需要几分钟…` });
            // Older tools incorrectly report up_to_date with mismatched versions.
            const engineArgs = [before.engine.localVersion ? 'update' : 'bootstrap', '--force'];
            if (before.engine.ref) {
              engineArgs.push('--source', 'github', '--engine-ref', before.engine.ref);
            }
            await updateEngine(cli, engineArgs);
            changed = true;
            let installed = await readPobVersions(ctx.engineDir, cli);
            const installedComparison = comparePobEngineVersions(installed.engine, before.engine.remoteVersion);
            if (installedComparison == null || installedComparison < 0) {
              if (before.engine.ref) {
                throw new Error(`指定官方版本 ${before.engine.ref} 更新后，实际引擎为 ${installed.engine || '未检测到'}，仍未达到 ${before.engine.remoteVersion}。请保留更新错误与安全软件拦截记录以便排查。`);
              }
              Object.assign(current, { percent: 78,
                message: `默认更新源安装的引擎版本 ${installed.engine || '未检测到'} 低于目标 ${before.engine.remoteVersion}，正在切换 GitHub 通道重试…` });
              try {
                await updateEngine(cli, ['update', '--force', '--source', 'github']);
              } catch (error) {
                throw new Error(`默认更新源安装的 PoB2 引擎版本为 ${installed.engine || '未检测到'}，低于目标 ${before.engine.remoteVersion}。GitHub 通道重试失败：${error.message}`);
              }
              changed = true;
              installed = await readPobVersions(ctx.engineDir, cli);
            }
          }
          Object.assign(current, { phase: 'verify', percent: 92, message: '正在复验已安装版本与配装状态…' });
          const after = await readPobVersions(ctx.engineDir, cli);
          current.result.after = after;
          const toolComparison = compareL10nPatches(after.tool, toolKnown ? before.tool.remoteVersion : before.tool.localVersion);
          const engineComparison = comparePobEngineVersions(after.engine, engineKnown ? before.engine.remoteVersion : before.engine.localVersion);
          if (!engineKnown || !toolKnown) current.result.skipped = !engineKnown ? 'PoB2 引擎' : 'pob4agents2 工具';
          if (toolComparison == null || toolComparison < 0) throw new Error(`更新后 pob4agents2 版本仍低于目标版本（本机 ${after.tool || '未检测到'}，目标 ${before.tool.remoteVersion}）。`);
          if (engineComparison == null || engineComparison < 0) throw new Error(`更新后 PoB2 引擎版本仍低于目标版本（本机 ${after.engine || '未检测到'}，目标 ${before.engine.remoteVersion}）。GitHub 通道也未能达到目标版本，请检查引擎目录写入权限与网络后重试。`);
          await cli(['status'], { timeout: 60000 });
        } catch (error) {
          failure = error;
        } finally {
          if (checkpoint) {
            try {
              Object.assign(current, { phase: 'restore', percent: 96, message: '正在恢复更新前的配装…' });
              await restoreBuilds(checkpoint, cli);
            } catch (error) {
              failure = new Error(`${failure ? failure.message + ' ' : ''}配装恢复失败，快照已保留在 ${checkpoint.directory}，可再次点击更新重试恢复。${error.message}`);
            }
          }
          // Invalidate even after a partial update so a retry sees the actual installation.
          invalidate();
          current.changed = changed;
          current.finishedAt = new Date().toISOString();
          if (failure) Object.assign(current, { status: 'error', error: failure.message, message: failure.message });
          else {
            const after = current.result.after;
            Object.assign(current, { status: 'done', phase: 'done', percent: 100,
              message: `已就绪 · pob4agents2 ${after.tool} · PoB2 引擎 ${after.engine}`
                + (current.result.skipped ? ` · ${current.result.skipped}远端版本待确认，本次保留原版` : '') });
          }
        }
      }).catch(error => {
        Object.assign(current, { status: 'error', error: error.message, message: error.message, finishedAt: new Date().toISOString() });
      });
      return current;
    },
  };
}
