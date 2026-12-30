import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { GAME_ITEM_PARSER_VERSION } from './game-item-import.mjs';

const emptyHistory = () => ({ schema: 'poe2-game-item-history/1.0', items: [] });

export function createGameItemHistory({ filePath, limit = 100, reparse = null, mappingVersion = null }) {
  if (typeof filePath !== 'string' || !filePath) throw new TypeError('游戏装备历史路径无效。');
  const maxItems = Math.max(1, Math.min(500, Number(limit) || 100));
  let queue = Promise.resolve();

  async function read() {
    try {
      const parsed = JSON.parse(await readFile(filePath, 'utf8'));
      if (parsed?.schema !== 'poe2-game-item-history/1.0' || !Array.isArray(parsed.items)) return emptyHistory();
      return { schema: parsed.schema, items: parsed.items.filter(row => row && typeof row.id === 'string').slice(0, maxItems) };
    } catch (error) {
      if (error?.code === 'ENOENT') return emptyHistory();
      throw error;
    }
  }

  function serialize(operation) {
    const result = queue.then(operation, operation);
    queue = result.catch(() => {});
    return result;
  }

  async function write(data) {
    await mkdir(dirname(filePath), { recursive: true });
    const temporary = `${filePath}.${process.pid}.${randomUUID()}.tmp`;
    await writeFile(temporary, JSON.stringify(data, null, 2), 'utf8');
    await rename(temporary, filePath);
  }

  async function refreshRecord(record, version) {
    if (typeof reparse !== 'function' || typeof record.rawText !== 'string' || !record.rawText) return false;
    if (Number(record.parserVersion) > GAME_ITEM_PARSER_VERSION) return false;
    if (Number(record.parserVersion) === GAME_ITEM_PARSER_VERSION
      && (!version || version === record.item?.importInfo?.mappingVersion)) return false;
    try {
      const parsed = await reparse(record.rawText, record.source);
      record.item = { ...parsed.item, id: record.item?.id ?? parsed.item.id };
      record.warnings = Array.isArray(parsed.warnings) ? parsed.warnings : [];
      record.parserVersion = Number(parsed.parserVersion) || GAME_ITEM_PARSER_VERSION;
      return true;
    } catch {
      // Keep the last saved parse if a historical clipboard cannot be parsed by this version.
      const warning = '重新解析失败，暂时保留上次识别结果。';
      record.warnings ??= [];
      if (!record.warnings.includes(warning)) { record.warnings.push(warning); return true; }
      return false;
    }
  }

  return {
    list() {
      return serialize(async () => {
        const current = await read();
        if (typeof reparse !== 'function') return current.items;
        let changed = false;
        const version = mappingVersion?.();
        for (const record of current.items) {
          if (await refreshRecord(record, version)) changed = true;
        }
        if (changed) await write(current);
        return current.items;
      });
    },
    get(id) {
      return serialize(async () => {
        const current = await read();
        const record = current.items.find(row => row.id === id) ?? null;
        if (!record) return null;
        if (await refreshRecord(record, mappingVersion?.())) await write(current);
        return record;
      });
    },
    add(record) {
      return serialize(async () => {
        const current = await read();
        const item = {
          id: typeof record?.id === 'string' && record.id ? record.id : `game-item-${randomUUID()}`,
          capturedAt: record?.capturedAt || new Date().toISOString(),
          source: record?.source === 'manual' ? 'manual' : 'game-clipboard',
          parserVersion: Number(record?.parserVersion) || 1,
          rawText: String(record?.rawText ?? ''),
          item: record?.item ?? null,
          warnings: Array.isArray(record?.warnings) ? record.warnings.filter(x => typeof x === 'string').slice(0, 20) : [],
        };
        current.items.unshift(item);
        current.items = current.items.slice(0, maxItems);
        await write(current);
        return item;
      });
    },
    remove(id) {
      return serialize(async () => {
        const current = await read();
        const before = current.items.length;
        current.items = current.items.filter(row => row.id !== id);
        if (current.items.length !== before) await write(current);
        return { removed: before !== current.items.length, count: current.items.length };
      });
    },
    clear() {
      return serialize(async () => {
        await write(emptyHistory());
        return { removed: true, count: 0 };
      });
    },
  };
}
