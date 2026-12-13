import { createHash, randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { CAMPAIGN_VERSION, validCampaignCheck } from './dist/campaign-rewards.js';

function historyDir(runtime) {
  return join(runtime, 'guide-history');
}

function indexPath(runtime) {
  return join(historyDir(runtime), 'index.json');
}

function emptyIndex() {
  return { schema: 1, activeCurrentId: null, activeReferenceId: null, entries: [] };
}

async function readIndex(runtime) {
  const file = indexPath(runtime);
  if (!existsSync(file)) return emptyIndex();
  try {
    const data = JSON.parse(await readFile(file, 'utf8'));
    return {
      schema: 1,
      activeCurrentId: typeof data?.activeCurrentId === 'string' ? data.activeCurrentId : null,
      activeReferenceId: typeof data?.activeReferenceId === 'string' ? data.activeReferenceId : null,
      entries: Array.isArray(data?.entries) ? data.entries : [],
    };
  } catch {
    return emptyIndex();
  }
}

async function writeIndex(runtime, data) {
  await mkdir(historyDir(runtime), { recursive: true });
  const destination = indexPath(runtime);
  const temporary = `${destination}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
  await writeFile(temporary, JSON.stringify(data, null, 2) + '\n', 'utf8');
  await rename(temporary, destination);
}

function sortEntries(entries) {
  return [...entries].sort((a, b) => String(b.lastUsedAt ?? b.savedAt ?? '').localeCompare(String(a.lastUsedAt ?? a.savedAt ?? '')));
}

function sanitizeHistoryResponse(data) {
  return {
    activeCurrentId: data.activeCurrentId,
    activeReferenceId: data.activeReferenceId,
    entries: sortEntries(data.entries).map(({ snapshotFile, contentHash, ...pub }) => pub),
  };
}

function defaultLabel(buildData) {
  const info = buildData?.summary?.build ?? {};
  const mainGroup = buildData?.skills?.groups?.find(group => group.isMain);
  const title = info.ascendClassNameZh && info.ascendClassName !== 'None'
    ? info.ascendClassNameZh
    : (info.ascendClassName && info.ascendClassName !== 'None'
      ? info.ascendClassName
      : (info.classNameZh || info.className || '配装'));
  const level = info.level ? `${info.level} 级` : '';
  const skill = mainGroup?.displayLabelZh || mainGroup?.displayLabel || '';
  return [title, level, skill].filter(Boolean).join(' · ');
}

export function fingerprintEquippedItems(buildData) {
  const itemsById = new Map((buildData?.equipment?.items ?? []).map(item => [String(item.id), item]));
  const equipped = (buildData?.equipment?.slots ?? []).flatMap(slot => {
    if (!slot.selItemId) return [];
    const item = itemsById.get(String(slot.selItemId));
    if (!item) return [];
    return [{
      slot: slot.name,
      type: item.type ?? null,
      rarity: item.rarity ?? null,
      name: item.name ?? null,
      title: item.title ?? null,
      baseName: item.baseName ?? null,
      itemLevel: item.itemLevel ?? null,
      properties: item.properties ?? [],
      mods: item.mods ?? [],
      corrupted: Boolean(item.corrupted),
    }];
  });
  return createHash('sha256').update(JSON.stringify(equipped)).digest('hex');
}

function detectSourceMeta(rawSource, fileName) {
  const trimmed = String(rawSource ?? '').replace(/^\uFEFF/, '').trim();
  if (/^https?:/i.test(trimmed)) {
    try {
      const url = new URL(trimmed);
      return {
        sourceType: 'url',
        sourceUrl: url.href,
        sourceLabel: url.hostname + url.pathname.slice(0, 36) + (url.pathname.length > 36 ? '…' : ''),
      };
    } catch {
      return { sourceType: 'url', sourceUrl: trimmed, sourceLabel: trimmed.slice(0, 48) };
    }
  }
  if (fileName) {
    return { sourceType: 'file', sourceUrl: null, sourceLabel: String(fileName).slice(0, 80) };
  }
  return {
    sourceType: trimmed.startsWith('<') ? 'xml' : 'code',
    sourceUrl: null,
    sourceLabel: trimmed.startsWith('<') ? 'PoB2 XML' : 'PoB2 分享码',
  };
}

export async function listHistory(runtime) {
  return sanitizeHistoryResponse(await readIndex(runtime));
}

export async function recordBuild(runtime, { role, customLabel, fileName, rawSource, snapshotContent, snapshotExt, buildData }) {
  const data = await readIndex(runtime);
  const now = new Date().toISOString();
  const info = buildData?.summary?.build ?? {};
  const mainGroup = buildData?.skills?.groups?.find(group => group.isMain);
  const sourceMeta = detectSourceMeta(rawSource, fileName);
  const contentBasis = snapshotContent || String(rawSource ?? '').trim();
  const contentHash = createHash('sha256').update(contentBasis).digest('hex');
  const trimmedLabel = typeof customLabel === 'string' ? customLabel.trim().slice(0, 60) : '';
  const category = role === 'reference' ? 'reference' : 'current';

  let entry = data.entries.find(item => item.contentHash === contentHash);
  if (entry) {
    entry.lastUsedAt = now;
    if (trimmedLabel) entry.label = trimmedLabel;
    if (sourceMeta.sourceUrl && !entry.sourceUrl) {
      entry.sourceUrl = sourceMeta.sourceUrl;
      entry.sourceLabel = sourceMeta.sourceLabel;
      entry.sourceType = sourceMeta.sourceType;
    }
    entry.level = info.level ?? entry.level;
    entry.className = info.className ?? entry.className;
    entry.classNameZh = info.classNameZh ?? entry.classNameZh;
    entry.ascendClassName = info.ascendClassName ?? entry.ascendClassName;
    entry.ascendClassNameZh = info.ascendClassNameZh ?? entry.ascendClassNameZh;
    entry.mainSkill = mainGroup?.displayLabel ?? entry.mainSkill;
    entry.mainSkillZh = mainGroup?.displayLabelZh ?? entry.mainSkillZh;
    entry.gamePatch = buildData?.summary?.gamePatch ?? entry.gamePatch;
    entry.equipmentFingerprint = fingerprintEquippedItems(buildData);
    if (snapshotContent && !entry.snapshotFile) {
      const ext = snapshotExt === 'xml' ? 'xml' : 'txt';
      const snapName = `${entry.id}.${ext}`;
      await mkdir(historyDir(runtime), { recursive: true });
      await writeFile(join(historyDir(runtime), snapName), snapshotContent, 'utf8');
      entry.snapshotFile = snapName;
    }
  } else {
    const id = `h_${Date.now().toString(36)}_${randomBytes(2).toString('hex')}`;
    let snapshotFile = null;
    if (snapshotContent) {
      const ext = snapshotExt === 'xml' ? 'xml' : 'txt';
      snapshotFile = `${id}.${ext}`;
      await mkdir(historyDir(runtime), { recursive: true });
      await writeFile(join(historyDir(runtime), snapshotFile), snapshotContent, 'utf8');
    }
    entry = {
      id,
      label: trimmedLabel || defaultLabel(buildData),
      category,
      className: info.className ?? null,
      classNameZh: info.classNameZh ?? null,
      ascendClassName: info.ascendClassName ?? null,
      ascendClassNameZh: info.ascendClassNameZh ?? null,
      level: info.level ?? null,
      mainSkill: mainGroup?.displayLabel ?? null,
      mainSkillZh: mainGroup?.displayLabelZh ?? null,
      gamePatch: buildData?.summary?.gamePatch ?? null,
      equipmentFingerprint: fingerprintEquippedItems(buildData),
      ...sourceMeta,
      snapshotFile,
      contentHash,
      savedAt: now,
      lastUsedAt: now,
    };
    data.entries.push(entry);
  }

  if (role === 'reference') data.activeReferenceId = entry.id;
  else data.activeCurrentId = entry.id;

  await writeIndex(runtime, data);
  return { id: entry.id, history: sanitizeHistoryResponse(data) };
}

export async function getHistorySnapshot(runtime, id) {
  const data = await readIndex(runtime);
  const entry = data.entries.find(item => item.id === id);
  if (!entry) return null;
  const snapshotPath = entry.snapshotFile ? join(historyDir(runtime), entry.snapshotFile) : null;
  return {
    entry,
    snapshotPath: snapshotPath && existsSync(snapshotPath) ? snapshotPath : null,
  };
}

export async function markHistoryActive(runtime, id, role) {
  const data = await readIndex(runtime);
  const entry = data.entries.find(item => item.id === id);
  if (!entry) return null;
  entry.lastUsedAt = new Date().toISOString();
  if (role === 'reference') data.activeReferenceId = entry.id;
  else data.activeCurrentId = entry.id;
  await writeIndex(runtime, data);
  return sanitizeHistoryResponse(data);
}

export async function bindHistorySource(runtime, id, sourceUrl, buildData) {
  const data = await readIndex(runtime);
  const entry = data.entries.find(item => item.id === id);
  if (!entry) return null;
  const url = new URL(sourceUrl);
  entry.sourceType = 'url';
  entry.sourceUrl = url.href;
  entry.sourceLabel = url.hostname + url.pathname.slice(0, 36) + (url.pathname.length > 36 ? '…' : '');
  entry.sourceBoundAt = new Date().toISOString();
  if (buildData) entry.equipmentFingerprint = fingerprintEquippedItems(buildData);
  await writeIndex(runtime, data);
  return { entry, history: sanitizeHistoryResponse(data) };
}

export async function refreshHistoryBuild(runtime, id, { snapshotContent, snapshotExt = 'xml', buildData, previousEquipmentFingerprint } = {}) {
  const data = await readIndex(runtime);
  const entry = data.entries.find(item => item.id === id);
  if (!entry) return null;

  const info = buildData?.summary?.build ?? {};
  const mainGroup = buildData?.skills?.groups?.find(group => group.isMain);
  const nextEquipmentFingerprint = fingerprintEquippedItems(buildData);
  const currentEquipmentFingerprint = entry.equipmentFingerprint ?? previousEquipmentFingerprint ?? null;
  const equipmentChanged = currentEquipmentFingerprint == null
    ? null
    : currentEquipmentFingerprint !== nextEquipmentFingerprint;
  const now = new Date().toISOString();
  if (typeof snapshotContent === 'string' && snapshotContent.trim()) {
    const ext = snapshotExt === 'xml' ? 'xml' : 'txt';
    const previousSnapshotFile = entry.snapshotFile;
    const snapshotFile = previousSnapshotFile?.toLowerCase().endsWith(`.${ext}`)
      ? previousSnapshotFile
      : `${entry.id}.${ext}`;
    const destination = join(historyDir(runtime), snapshotFile);
    const temporary = `${destination}.${process.pid}.${Date.now()}.tmp`;
    await mkdir(historyDir(runtime), { recursive: true });
    await writeFile(temporary, snapshotContent, 'utf8');
    await rename(temporary, destination);
    entry.snapshotFile = snapshotFile;
    if (previousSnapshotFile && previousSnapshotFile !== snapshotFile) {
      await unlink(join(historyDir(runtime), previousSnapshotFile)).catch(() => {});
    }
    const contentHash = createHash('sha256').update(snapshotContent).digest('hex');
    if (!data.entries.some(other => other.id !== entry.id && other.contentHash === contentHash)) {
      entry.contentHash = contentHash;
    }
  }

  entry.level = info.level ?? entry.level;
  entry.className = info.className ?? entry.className;
  entry.classNameZh = info.classNameZh ?? entry.classNameZh;
  entry.ascendClassName = info.ascendClassName ?? entry.ascendClassName;
  entry.ascendClassNameZh = info.ascendClassNameZh ?? entry.ascendClassNameZh;
  entry.mainSkill = mainGroup?.displayLabel ?? entry.mainSkill;
  entry.mainSkillZh = mainGroup?.displayLabelZh ?? entry.mainSkillZh;
  entry.gamePatch = buildData?.summary?.gamePatch ?? entry.gamePatch;
  entry.equipmentFingerprint = nextEquipmentFingerprint;
  entry.dataUpdatedAt = now;
  await writeIndex(runtime, data);
  return { entry, history: sanitizeHistoryResponse(data), equipmentChanged };
}

export async function updateHistoryEntry(runtime, id, { label, category, campaignReward } = {}) {
  const data = await readIndex(runtime);
  const entry = data.entries.find(item => item.id === id);
  if (!entry) return null;
  if (typeof label === 'string') {
    const clean = label.trim().slice(0, 60);
    if (clean) entry.label = clean;
  }
  if (category === 'current' || category === 'reference') {
    entry.category = category;
  }
  if (campaignReward && validCampaignCheck(campaignReward.id, campaignReward.state)) {
    const checks = { ...entry.campaignChecks?.[CAMPAIGN_VERSION] };
    if (campaignReward.state) checks[campaignReward.id] = campaignReward.state;
    else delete checks[campaignReward.id];
    entry.campaignChecks = { ...entry.campaignChecks, [CAMPAIGN_VERSION]: checks };
  }
  await writeIndex(runtime, data);
  return sanitizeHistoryResponse(data);
}

export async function deleteHistoryEntry(runtime, id) {
  const data = await readIndex(runtime);
  const idx = data.entries.findIndex(item => item.id === id);
  if (idx < 0) return null;
  const [removed] = data.entries.splice(idx, 1);
  if (data.activeCurrentId === id) data.activeCurrentId = null;
  if (data.activeReferenceId === id) data.activeReferenceId = null;
  await writeIndex(runtime, data);
  if (removed.snapshotFile) {
    await unlink(join(historyDir(runtime), removed.snapshotFile)).catch(() => {});
  }
  return sanitizeHistoryResponse(data);
}
