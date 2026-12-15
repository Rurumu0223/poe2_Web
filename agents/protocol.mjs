export const AGENT_PROTOCOL_VERSION = 'poe2-agent-protocol/1.0';
export const RESULT_SCHEMA_VERSION = 'poe2-analysis-result/1.0';

/**
 * Standard, UI-agnostic JSON Schema for agent analysis outputs.
 * Intentionally avoids prescribing any specific frontend widget/card layout;
 * carries stable entity anchors so any future UI or MCP consumer can bind to items,
 * stats, skills, jewels, or passive tree nodes cleanly.
 */
export const ANALYSIS_RESULT_JSON_SCHEMA = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'PoE2 Build Analysis Result',
  type: 'object',
  additionalProperties: false,
  required: ['schemaVersion', 'taskId', 'summary', 'items'],
  properties: {
    schemaVersion: { type: 'string', const: RESULT_SCHEMA_VERSION },
    taskId: { type: 'string', minLength: 3, maxLength: 64 },
    generatedAt: { type: 'string' },
    agent: {
      type: 'object',
      additionalProperties: true,
      properties: {
        adapterId: { type: 'string' },
        sessionId: { type: ['string', 'null'] },
        model: { type: ['string', 'null'] },
      },
    },
    summary: { type: 'string', minLength: 1 },
    items: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['id', 'category', 'priority', 'title', 'explanation'],
        properties: {
          id: { type: 'string', minLength: 1, maxLength: 64 },
          category: { type: 'string', enum: ['defence', 'offence', 'equipment', 'jewel', 'skill', 'passive_tree', 'crafting', 'mechanics', 'other'] },
          priority: { type: 'string', enum: ['high', 'medium', 'low'] },
          title: { type: 'string', minLength: 1 },
          explanation: { type: 'string', minLength: 1 },
          anchors: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['kind'],
              properties: {
                kind: { type: 'string', enum: ['slot', 'item', 'affix', 'stat', 'skill_group', 'gem', 'passive_node', 'jewel_socket', 'build'] },
                side: { type: 'string', enum: ['current', 'reference', 'both'] },
                slotKey: { type: 'string' },
                itemId: { type: ['integer', 'string'] },
                poe2dbId: { type: 'string' },
                modId: { type: 'string' },
                affixLinkKey: { type: 'string' },
                tradeStatId: { type: 'string' },
                tradeOptionId: { type: ['integer', 'string'] },
                statKey: { type: 'string' },
                skillGroupIndex: { type: 'integer' },
                gemId: { type: 'string' },
                nodeId: { type: 'integer' },
                snapshotId: { type: 'string' },
              },
            },
          },
          metrics: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['label'],
              properties: {
                label: { type: 'string' },
                current: { type: ['number', 'string', 'null'] },
                reference: { type: ['number', 'string', 'null'] },
                delta: { type: ['number', 'string', 'null'] },
                unit: { type: ['string', 'null'] },
              },
            },
          },
          evidence: {
            type: 'array',
            items: { type: 'string' },
          },
          nextActions: {
            type: 'array',
            items: { type: 'string' },
          },
          tradeSpecs: {
            type: 'array',
            description: 'Optional Trade2 filter specs (poe2-trade-filter/1.0) ready for /api/trade/batch or /api/trade/wishlist/batch.',
            items: {
              type: 'object',
              additionalProperties: true,
              required: ['schemaVersion', 'stats'],
              properties: {
                schemaVersion: { type: 'string', const: 'poe2-trade-filter/1.0' },
                label: { type: 'string' },
                realm: { type: 'string', enum: ['intl', 'tw', 'cn'] },
                category: { type: ['string', 'null'] },
                rarity: { type: ['string', 'null'], enum: ['', 'normal', 'magic', 'rare', 'unique', 'nonunique', null] },
                isUnique: { type: 'boolean' },
                uniqueName: { type: ['string', 'null'] },
                isGem: { type: 'boolean' },
                gemName: { type: ['string', 'null'] },
                statGroupType: { type: 'string', enum: ['and', 'if', 'count', 'weight', 'weight2', 'not'] },
                sort: { type: 'string', enum: ['price_asc', 'price_desc', 'weight_desc'] },
                stats: {
                  type: 'array',
                  items: {
                    type: 'object',
                    additionalProperties: true,
                    properties: {
                      statId: { type: 'string', minLength: 1 },
                      enabled: { type: 'boolean' },
                      min: { type: ['number', 'null'] },
                      max: { type: ['number', 'null'] },
                      weight: { type: ['number', 'null'] },
                      groupRole: { type: 'string', enum: ['main', 'and', 'if', 'not'] },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
    rawMarkdown: { type: ['string', 'null'] },
  },
};

const VALID_CATEGORIES = new Set(['defence', 'offence', 'equipment', 'jewel', 'skill', 'passive_tree', 'crafting', 'mechanics', 'other']);
const VALID_PRIORITIES = new Set(['high', 'medium', 'low']);
const VALID_ANCHOR_KINDS = new Set(['slot', 'item', 'affix', 'stat', 'skill_group', 'gem', 'passive_node', 'jewel_socket', 'build']);
const VALID_ITEM_KEYS = new Set(['id', 'category', 'priority', 'title', 'explanation', 'anchors', 'metrics', 'evidence', 'nextActions', 'tradeSpecs']);
const VALID_ANCHOR_KEYS = new Set(['kind', 'side', 'slotKey', 'itemId', 'poe2dbId', 'modId', 'affixLinkKey', 'tradeStatId', 'tradeOptionId', 'statKey', 'skillGroupIndex', 'gemId', 'nodeId', 'snapshotId']);
const VALID_TRADE_REALMS = new Set(['intl', 'tw', 'cn']);
const VALID_TRADE_GROUP_TYPES = new Set(['and', 'if', 'count', 'weight', 'weight2', 'not']);
const VALID_TRADE_SORTS = new Set(['price_asc', 'price_desc', 'weight_desc']);
const VALID_TRADE_ROW_ROLES = new Set(['main', 'and', 'if', 'not']);

function validateTradeSpec(spec, prefix, errors) {
  if (!spec || typeof spec !== 'object' || Array.isArray(spec)) {
    errors.push(`${prefix} 必须是对象。`);
    return;
  }
  if (spec.schemaVersion !== 'poe2-trade-filter/1.0') {
    errors.push(`${prefix}.schemaVersion 必须为 "poe2-trade-filter/1.0"。`);
  }
  if (spec.realm !== undefined && !VALID_TRADE_REALMS.has(spec.realm)) {
    errors.push(`${prefix}.realm 无效。`);
  }
  if (spec.statGroupType !== undefined && !VALID_TRADE_GROUP_TYPES.has(spec.statGroupType)) {
    errors.push(`${prefix}.statGroupType 无效。`);
  }
  if (spec.sort !== undefined && !VALID_TRADE_SORTS.has(spec.sort)) {
    errors.push(`${prefix}.sort 无效。`);
  }
  if (spec.rarity != null && !['', 'normal', 'magic', 'rare', 'unique', 'nonunique'].includes(spec.rarity)) {
    errors.push(`${prefix}.rarity 无效。`);
  }
  if (spec.isUnique === true && (typeof spec.uniqueName !== 'string' || !spec.uniqueName.trim())) {
    errors.push(`${prefix}.uniqueName 在 isUnique 为 true 时不能为空。`);
  }
  if (spec.isGem === true && (typeof spec.gemName !== 'string' || !spec.gemName.trim()) && !(typeof spec.category === 'string' && spec.category.startsWith('gem'))) {
    errors.push(`${prefix}.gemName 在未指定宝石类别且 isGem 为 true 时不能为空。`);
  }
  if (!Array.isArray(spec.stats)) {
    errors.push(`${prefix}.stats 必须是数组。`);
    return;
  }
  let enabledStatCount = 0;
  spec.stats.forEach((row, rIdx) => {
    const rp = `${prefix}.stats[${rIdx}]`;
    if (!row || typeof row !== 'object' || Array.isArray(row)) {
      errors.push(`${rp} 必须是对象。`);
      return;
    }
    const enabled = row.enabled !== false;
    if (enabled) {
      enabledStatCount++;
      if (typeof row.statId !== 'string' || !row.statId.trim()) {
        errors.push(`${rp}.statId 不能为空。`);
      }
    }
    if (row.groupRole !== undefined && !VALID_TRADE_ROW_ROLES.has(row.groupRole)) {
      errors.push(`${rp}.groupRole 无效。`);
    }
    for (const bound of ['min', 'max', 'weight']) {
      if (row[bound] !== undefined && row[bound] !== null && (typeof row[bound] !== 'number' || !Number.isFinite(row[bound]))) {
        errors.push(`${rp}.${bound} 必须是有效数字或 null。`);
      }
    }
    if (typeof row.min === 'number' && typeof row.max === 'number' && row.min > row.max) {
      errors.push(`${rp}.min 不能大于 max。`);
    }
  });
  const hasTarget = Boolean(
    (typeof spec.category === 'string' && spec.category.trim())
    || (typeof spec.rarity === 'string' && spec.rarity.trim())
    || (spec.isUnique === true && typeof spec.uniqueName === 'string' && spec.uniqueName.trim())
    || (spec.isGem === true && typeof spec.gemName === 'string' && spec.gemName.trim())
    || (spec.limitBaseType === true && typeof spec.baseName === 'string' && spec.baseName.trim())
    || enabledStatCount > 0,
  );
  if (!hasTarget) {
    errors.push(`${prefix} 缺少有效检索目标（category / uniqueName / gemName / baseName / stats 至少需填一项）。`);
  }
}

export function validateAnalysisResult(payload, expectedTaskId = null) {
  const errors = [];
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { valid: false, errors: ['结果必须是一个 JSON 对象。'] };
  }
  if (payload.schemaVersion !== RESULT_SCHEMA_VERSION) {
    errors.push(`schemaVersion 必须为 "${RESULT_SCHEMA_VERSION}"。`);
  }
  if (typeof payload.taskId !== 'string' || !payload.taskId.trim()) {
    errors.push('缺少有效的 taskId。');
  } else if (expectedTaskId && payload.taskId !== expectedTaskId) {
    errors.push(`taskId 不匹配：期望 "${expectedTaskId}"，实际 "${payload.taskId}"。`);
  }
  if (typeof payload.summary !== 'string' || !payload.summary.trim()) {
    errors.push('缺少非空的 summary 摘要。');
  }
  if (!Array.isArray(payload.items)) {
    errors.push('items 必须是数组。');
  } else {
    payload.items.forEach((item, idx) => {
      if (!item || typeof item !== 'object') {
        errors.push(`items[${idx}] 必须是对象。`);
        return;
      }
      if (typeof item.id !== 'string' || !item.id.trim()) errors.push(`items[${idx}].id 无效。`);
      if (!VALID_CATEGORIES.has(item.category)) errors.push(`items[${idx}].category 无效。`);
      if (!VALID_PRIORITIES.has(item.priority)) errors.push(`items[${idx}].priority 无效。`);
      if (typeof item.title !== 'string' || !item.title.trim()) errors.push(`items[${idx}].title 不能为空。`);
      if (typeof item.explanation !== 'string' || !item.explanation.trim()) errors.push(`items[${idx}].explanation 不能为空。`);
      for (const key of Object.keys(item)) {
        if (!VALID_ITEM_KEYS.has(key)) errors.push(`items[${idx}].${key} 不在允许字段白名单中。`);
      }
      if (item.anchors !== undefined) {
        if (!Array.isArray(item.anchors)) {
          errors.push(`items[${idx}].anchors 必须是数组。`);
        } else {
          item.anchors.forEach((anchor, aIdx) => {
            if (!anchor || typeof anchor !== 'object' || !VALID_ANCHOR_KINDS.has(anchor.kind)) {
              errors.push(`items[${idx}].anchors[${aIdx}].kind 无效。`);
              return;
            }
            for (const aKey of Object.keys(anchor)) {
              if (!VALID_ANCHOR_KEYS.has(aKey)) {
                errors.push(`items[${idx}].anchors[${aIdx}].${aKey} 不在锚点白名单中。`);
              }
            }
          });
        }
      }
      if (item.tradeSpecs !== undefined) {
        if (!Array.isArray(item.tradeSpecs)) {
          errors.push(`items[${idx}].tradeSpecs 必须是数组。`);
        } else {
          item.tradeSpecs.forEach((spec, sIdx) => {
            validateTradeSpec(spec, `items[${idx}].tradeSpecs[${sIdx}]`, errors);
          });
        }
      }
    });
  }
  return { valid: errors.length === 0, errors };
}

/**
 * Pure helper to build a standardized task context passed into any AgentAdapter.
 * Contains zero PoE2-specific structures—only generic paths, URLs, and task metadata.
 */
export function createAdapterTaskContext({
  taskId,
  workspaceDir,
  taskFile,
  snapshotFile,
  schemaFile,
  resultFile,
  callbackUrl,
  goal,
  mode,
}) {
  return {
    protocolVersion: AGENT_PROTOCOL_VERSION,
    taskId,
    workspaceDir,
    files: {
      task: taskFile,
      snapshot: snapshotFile,
      schema: schemaFile,
      result: resultFile,
    },
    callbackUrl,
    goal: goal ?? null,
    mode: mode ?? 'single',
  };
}
