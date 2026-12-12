import { createHash, createPublicKey, verify } from 'node:crypto';
import { execFile } from 'node:child_process';
import { access, mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { compareL10nPatches } from './l10n-store.mjs';
import { smartFetch } from './net-fetch.mjs';
import { checkPobVersions, readPobVersions } from './pob-versions.mjs';

const run = promisify(execFile);
// Official PoE2 release keys, including the transitional key used by older releases.
const TOOL_KEYS = ['l3DsmkCT6mnqf8EjFab6lZobva70LpYNbj7NVhXVKGI=', 'fvwea+k3NZ54EzRFCoMYgvZLy3XTkKGXxo2UPmsNZIM='];
const TOOL_FILES = ['pob2.exe', 'cpu_worker.cjs', 'koffi.node', 'assets', 'LICENSE', 'ATTRIBUTION.md'];

async function updateEngine(cli, args) {
  // Release files held by the PoB2 background process before replacing the engine.
  await cli(['stop'], { timeout: 30000 }).catch(() => {});
  try {
    return await cli(args, { online: true, timeout: 600000 });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const denied = /\bEPERM\b|\bEACCES\b|operation not permitted|access denied/i.test(message);
    if (denied && /_gitcode_engine/i.test(message)) {
      try {
        return await cli([...args, '--source', 'github'], { online: true, timeout: 600000 });
      } catch (fallbackError) {
        const fallbackMessage = fallbackError instanceof Error ? fallbackError.message : String(fallbackError);
        throw new Error(`GitCode 引擎包在临时解压时无法写入。失败后暂存目录会自动清理，因此看不到 _gitcode_engine 属于正常现象。已改用 GitHub 通道重试，但仍失败。请检查引擎目录写入权限或安全软件拦截。GitCode 错误：${message} GitHub 重试错误：${fallbackMessage}`);
      }
    }
    if (denied) {
      throw new Error(`PoB2 引擎更新被 Windows 拒绝写入。请确认引擎目录可写，并检查安全软件是否拦截。原始错误：${message}`);
    }
    throw error;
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
    const result = await fetchRemote(base + file, { timeoutMs: 180000, retries: 1, ...options });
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
    const files = await readdir(stage);
    if (files.some(name => !TOOL_FILES.includes(name))) throw new Error('PoE2 工具安装包目录结构不受支持。');
    for (const name of ['pob2.exe', 'cpu_worker.cjs', 'koffi.node', 'assets/ssot/lua/headless_runner.lua']) await access(join(stage, name));
    await mkdir(backup);
    Object.assign(job, { phase: 'apply', percent: 44, message: '签名及文件校验通过，正在安装工具…' });
    const hasTool = await access(join(exeDir, 'pob2.exe')).then(() => true, () => false);
    if (hasTool) await cli(['stop'], { timeout: 30000 });
    await mkdir(exeDir, { recursive: true });
    try {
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

export function createPobUpdater({ exclusive, context, cli, invalidate, activateTool = async () => {}, check = checkPobVersions, installTool = installPobTool }) {
  let job = null;
  return {
    getJob: () => job,
    start() {
      if (job?.status === 'running') return job;
      const current = { target: 'pob', status: 'running', phase: 'queued', percent: 0,
        message: '等待当前配装操作完成…', startedAt: new Date().toISOString(), finishedAt: null, result: null, error: null };
      job = current;
      exclusive(async () => {
        let changed = false;
        let checkpoint = null;
        let failure = null;
        try {
          const ctx = await context();
          Object.assign(current, { phase: 'check', percent: 3, message: '正在检测 PoE2 工具与引擎更新…' });
          const before = await check(ctx.engineDir, cli, { remote: true });
          current.result = { before };
          current.installing = !before.tool.localVersion;
          if (!before.tool.remoteVersion || !before.engine.remoteVersion) throw new Error('未获取到工具或引擎远端版本，请稍后重试。');
          if (before.tool.localVersion) checkpoint = await checkpointBuilds(ctx.runtime, cli);
          if (!before.tool.localVersion || before.tool.state === 'outdated') {
            await installTool({ version: before.tool.remoteVersion, exeDir: ctx.exeDir, cli, job: current });
            changed = true;
            await activateTool(ctx);
          }
          if (!before.engine.localVersion || before.engine.state === 'outdated') {
            Object.assign(current, { phase: 'engine', percent: 55, receivedBytes: 0, totalBytes: null,
              message: `正在拉取 PoB2 引擎 ${before.engine.remoteVersion}，下载和校验可能需要几分钟…` });
            // Older tools incorrectly report up_to_date with mismatched versions.
            const update = await updateEngine(cli, [before.engine.localVersion ? 'update' : 'bootstrap', '--force']);
            changed = true;
            if (update.networkError) throw new Error('引擎更新下载失败，请检查网络后重试。');
            const installed = await readPobVersions(ctx.engineDir, cli);
            if (!before.engine.localVersion && compareL10nPatches(installed.engine, before.engine.remoteVersion) < 0) {
              current.message = '基础引擎已安装，正在同步最新 PoB2 引擎…';
              await updateEngine(cli, ['update', '--force']);
            }
          }
          Object.assign(current, { phase: 'verify', percent: 92, message: '正在复验已安装版本与配装状态…' });
          const after = await readPobVersions(ctx.engineDir, cli);
          current.result.after = after;
          const toolComparison = compareL10nPatches(after.tool, before.tool.remoteVersion);
          const engineComparison = compareL10nPatches(after.engine, before.engine.remoteVersion);
          if (toolComparison == null || toolComparison < 0 || engineComparison == null || engineComparison < 0) {
            throw new Error('更新后版本仍低于目标版本，请重试。');
          }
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
              message: `已就绪 · pob4agents2 ${after.tool} · PoB2 引擎 ${after.engine}` });
          }
        }
      }).catch(error => {
        Object.assign(current, { status: 'error', error: error.message, message: error.message, finishedAt: new Date().toISOString() });
      });
      return current;
    },
  };
}
