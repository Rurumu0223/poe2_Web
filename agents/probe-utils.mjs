import { existsSync } from 'node:fs';
import { delimiter, isAbsolute, join } from 'node:path';

/**
 * Pure filesystem PATH lookup (no shell spawn, cross-platform).
 */
export function findExecutable(names, env = process.env) {
  const pathDirs = String(env.PATH ?? '')
    .split(delimiter)
    .map(dir => dir.trim().replace(/^"|"$/g, ''))
    .filter(isAbsolute);
  const exts = process.platform === 'win32'
    ? String(env.PATHEXT ?? '.EXE;.CMD;.BAT;.COM').split(';').filter(Boolean)
    : [''];

  for (const name of names) {
    if (!name) continue;
    if (isAbsolute(name) && existsSync(name)) return name;
    for (const dir of pathDirs) {
      const direct = join(dir, name);
      if (existsSync(direct)) return direct;
      if (process.platform === 'win32') {
        for (const ext of exts) {
          const candidate = join(dir, name + ext.toLowerCase());
          if (existsSync(candidate)) return candidate;
          const upper = join(dir, name + ext.toUpperCase());
          if (existsSync(upper)) return upper;
        }
      }
    }
  }
  return null;
}

export async function probeHttpUrl(url, timeoutMs = 1200) {
  if (!url) return { reachable: false, reason: 'not_configured' };
  try {
    const res = await fetch(url, { method: 'GET', signal: AbortSignal.timeout(timeoutMs) });
    return { reachable: true, status: res.status };
  } catch (err) {
    return { reachable: false, reason: err?.name === 'TimeoutError' ? 'timeout' : 'unreachable' };
  }
}

export function buildStandardPromptText(taskCtx) {
  return [
    `请阅读工区目录中的任务说明与结构化配装快照，完成分析后输出严格符合 JSON Schema 的结果：`,
    `- 工区目录：${taskCtx.workspaceDir}`,
    `- 任务说明：${taskCtx.files.task}`,
    `- 规范快照：${taskCtx.files.snapshot}`,
    `- 输出 Schema：${taskCtx.files.schema}`,
    `- 结果回写文件：${taskCtx.files.result}`,
    `- 或通过 HTTP POST 提交至：${taskCtx.callbackUrl}`,
    taskCtx.goal ? `- 本次分析目标：${taskCtx.goal}` : null,
  ].filter(Boolean).join('\n');
}
