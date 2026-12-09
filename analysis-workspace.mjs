import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import {
  ANALYSIS_RESULT_JSON_SCHEMA,
  AGENT_PROTOCOL_VERSION,
  RESULT_SCHEMA_VERSION,
  createAdapterTaskContext,
  validateAnalysisResult,
} from './agents/protocol.mjs';

export const WORKSPACE_MANIFEST_VERSION = 'poe2-analysis-workspace/1.0';

function workspacesRoot(dataDir) {
  return join(dataDir, 'analysis-workspaces');
}

function isValidTaskId(taskId) {
  return typeof taskId === 'string' && /^ana_[a-z0-9_]{6,48}$/i.test(taskId);
}

function buildTaskMarkdown({ taskId, bundle, callbackUrl, rawFiles }) {
  const cur = bundle.current;
  const ref = bundle.reference;
  const lines = [
    `# PoE2 配装分析任务 (${taskId})`,
    '',
    `- **模式**：${bundle.mode === 'compare' ? '双配装对比分析（当前 vs 参照）' : '单配装诊断分析'}`,
    `- **生成时间**：${bundle.generatedAt}`,
    bundle.goal ? `- **分析目标**：${bundle.goal}` : '- **分析目标**：综合诊断当前配装的关键短板、词缀档位与可提升空间',
    `- **当前配装**：${cur?.meta?.label ?? '未命名'}（${cur?.character?.level ?? '?'} 级 ${cur?.character?.ascendClassNames?.cn || cur?.character?.classNames?.cn || ''} · 主技能 ${cur?.character?.mainSkillNames?.cn || cur?.character?.mainSkill || '未知'}）`,
  ];
  if (ref) {
    lines.push(`- **参照配装**：${ref?.meta?.label ?? '未命名'}（${ref?.character?.level ?? '?'} 级 ${ref?.character?.ascendClassNames?.cn || ref?.character?.classNames?.cn || ''} · 主技能 ${ref?.character?.mainSkillNames?.cn || ref?.character?.mainSkill || '未知'}）`);
  }
  lines.push(
    '',
    '## 工区文件说明',
    '- `snapshot.json`：已标准化、含词缀前后缀/T 级/区间、分类属性来源、技能石与已分配天赋节点的规范数据（`poe2-analysis-bundle/1.0`）。',
    '- `result.schema.json`：回写结果必须满足的 JSON Schema（`poe2-analysis-result/1.0`）。',
    '- `result.json`：分析完成后请将结构化结果写入此文件，或直接 HTTP POST 回写。',
  );
  if (rawFiles.length) {
    lines.push(`- \`raw/\`：原始 PoB2 配装快照副本（${rawFiles.map(f => f.fileName).join('、')}），可供你在独立 PoB2 试算槽中直接加载验证。`);
  }
  lines.push(
    '',
    '## 结果回写要求',
    `1. 所有结论条目须尽量附带 \`snapshot.json\` 中的规范实体锚点（如 \`slotKey\`、\`itemId\`、\`modId\`、\`statKey\`、\`skillGroupIndex\`、\`gemId\`、\`nodeId\`）。`,
    `2. 结果 JSON 须满足 \`result.schema.json\`（\`schemaVersion: "${RESULT_SCHEMA_VERSION}"\`，\`taskId: "${taskId}"\`）。`,
    `3. 可写入 \`result.json\`，或通过 \`POST ${callbackUrl}\`（Content-Type: \`application/json\`）提交回写。`,
    '',
  );
  return lines.join('\n');
}

export async function createAnalysisWorkspace(dataDir, {
  origin,
  bundle,
  rawSources = [],
  adapterId = 'workspace',
} = {}) {
  const taskId = `ana_${Date.now().toString(36)}_${randomBytes(3).toString('hex')}`;
  const workspaceDir = join(workspacesRoot(dataDir), taskId);
  await mkdir(workspaceDir, { recursive: true });

  const snapshotFile = join(workspaceDir, 'snapshot.json');
  const schemaFile = join(workspaceDir, 'result.schema.json');
  const taskFile = join(workspaceDir, 'TASK.md');
  const resultFile = join(workspaceDir, 'result.json');
  const manifestFile = join(workspaceDir, 'manifest.json');

  const copiedRaw = [];
  if (rawSources.length) {
    const rawDir = join(workspaceDir, 'raw');
    await mkdir(rawDir, { recursive: true });
    for (const item of rawSources) {
      if (!item?.sourcePath || !existsSync(item.sourcePath)) continue;
      const ext = extname(item.sourcePath) || '.xml';
      const fileName = `${item.role || 'build'}${ext}`;
      const destPath = join(rawDir, fileName);
      await copyFile(item.sourcePath, destPath);
      copiedRaw.push({ role: item.role || 'build', fileName, path: destPath });
    }
  }

  const callbackUrl = `${origin}/api/analysis/workspaces/${taskId}/result`;
  const now = new Date().toISOString();

  await Promise.all([
    writeFile(snapshotFile, JSON.stringify(bundle, null, 2) + '\n', 'utf8'),
    writeFile(schemaFile, JSON.stringify(ANALYSIS_RESULT_JSON_SCHEMA, null, 2) + '\n', 'utf8'),
    writeFile(taskFile, buildTaskMarkdown({ taskId, bundle, callbackUrl, rawFiles: copiedRaw }), 'utf8'),
  ]);

  const manifest = {
    manifestVersion: WORKSPACE_MANIFEST_VERSION,
    protocolVersion: AGENT_PROTOCOL_VERSION,
    resultSchemaVersion: RESULT_SCHEMA_VERSION,
    taskId,
    status: 'prepared',
    mode: bundle.mode,
    goal: bundle.goal,
    createdAt: now,
    updatedAt: now,
    workspaceDir,
    callbackUrl,
    sources: {
      current: bundle.current ? {
        snapshotId: bundle.current.meta.snapshotId,
        historyId: bundle.current.meta.historyId,
        label: bundle.current.meta.label,
        level: bundle.current.character.level,
        mainSkill: bundle.current.character.mainSkill,
      } : null,
      reference: bundle.reference ? {
        snapshotId: bundle.reference.meta.snapshotId,
        historyId: bundle.reference.meta.historyId,
        label: bundle.reference.meta.label,
        level: bundle.reference.character.level,
        mainSkill: bundle.reference.character.mainSkill,
      } : null,
    },
    files: {
      manifest: manifestFile,
      snapshot: snapshotFile,
      schema: schemaFile,
      task: taskFile,
      result: resultFile,
      raw: copiedRaw,
    },
    adapter: {
      id: adapterId,
      transport: null,
      dispatchStatus: null,
      session: null,
    },
    hasResult: false,
  };

  await writeFile(manifestFile, JSON.stringify(manifest, null, 2) + '\n', 'utf8');

  const taskCtx = createAdapterTaskContext({
    taskId,
    workspaceDir,
    taskFile,
    snapshotFile,
    schemaFile,
    resultFile,
    callbackUrl,
    goal: bundle.goal,
    mode: bundle.mode,
  });

  return { manifest, taskCtx };
}

export async function updateWorkspaceManifest(dataDir, taskId, updater) {
  if (!isValidTaskId(taskId)) return null;
  const manifestFile = join(workspacesRoot(dataDir), taskId, 'manifest.json');
  if (!existsSync(manifestFile)) return null;
  const current = JSON.parse(await readFile(manifestFile, 'utf8'));
  const next = { ...current, ...(typeof updater === 'function' ? updater(current) : updater), updatedAt: new Date().toISOString() };
  await writeFile(manifestFile, JSON.stringify(next, null, 2) + '\n', 'utf8');
  return next;
}

export async function listAnalysisWorkspaces(dataDir) {
  const rootDir = workspacesRoot(dataDir);
  if (!existsSync(rootDir)) return [];
  const entries = await readdir(rootDir, { withFileTypes: true });
  const manifests = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || !isValidTaskId(entry.name)) continue;
    const manifestPath = join(rootDir, entry.name, 'manifest.json');
    if (!existsSync(manifestPath)) continue;
    try {
      const m = JSON.parse(await readFile(manifestPath, 'utf8'));
      manifests.push(m);
    } catch { /* skip corrupt */ }
  }
  manifests.sort((a, b) => String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? '')));
  return manifests;
}

export async function getAnalysisWorkspace(dataDir, taskId, { includeSnapshot = false } = {}) {
  if (!isValidTaskId(taskId)) return null;
  const dir = join(workspacesRoot(dataDir), taskId);
  const manifestFile = join(dir, 'manifest.json');
  if (!existsSync(manifestFile)) return null;
  const manifest = JSON.parse(await readFile(manifestFile, 'utf8'));
  const resultFile = join(dir, 'result.json');
  const result = existsSync(resultFile) ? JSON.parse(await readFile(resultFile, 'utf8')) : null;
  const snapshotFile = join(dir, 'snapshot.json');
  const snapshot = includeSnapshot && existsSync(snapshotFile)
    ? JSON.parse(await readFile(snapshotFile, 'utf8'))
    : undefined;
  return { manifest, result, ...(includeSnapshot ? { snapshot } : {}) };
}

export async function saveWorkspaceResult(dataDir, taskId, payload) {
  if (!isValidTaskId(taskId)) return { ok: false, status: 400, errors: ['无效的分析工区 ID。'] };
  const dir = join(workspacesRoot(dataDir), taskId);
  const manifestFile = join(dir, 'manifest.json');
  if (!existsSync(manifestFile)) return { ok: false, status: 404, errors: ['找不到该分析工区。'] };

  const normalized = {
    ...payload,
    schemaVersion: payload?.schemaVersion ?? RESULT_SCHEMA_VERSION,
    taskId: payload?.taskId ?? taskId,
    generatedAt: payload?.generatedAt ?? new Date().toISOString(),
  };
  const check = validateAnalysisResult(normalized, taskId);
  if (!check.valid) return { ok: false, status: 422, errors: check.errors };

  const resultFile = join(dir, 'result.json');
  await writeFile(resultFile, JSON.stringify(normalized, null, 2) + '\n', 'utf8');
  const manifest = await updateWorkspaceManifest(dataDir, taskId, {
    status: 'completed',
    hasResult: true,
  });
  return { ok: true, status: 200, manifest, result: normalized };
}
