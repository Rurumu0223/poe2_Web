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
                modId: { type: 'string' },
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
        },
      },
    },
    rawMarkdown: { type: ['string', 'null'] },
  },
};

const VALID_CATEGORIES = new Set(['defence', 'offence', 'equipment', 'jewel', 'skill', 'passive_tree', 'crafting', 'mechanics', 'other']);
const VALID_PRIORITIES = new Set(['high', 'medium', 'low']);
const VALID_ANCHOR_KINDS = new Set(['slot', 'item', 'affix', 'stat', 'skill_group', 'gem', 'passive_node', 'jewel_socket', 'build']);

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
      if (item.anchors !== undefined) {
        if (!Array.isArray(item.anchors)) {
          errors.push(`items[${idx}].anchors 必须是数组。`);
        } else {
          item.anchors.forEach((anchor, aIdx) => {
            if (!anchor || typeof anchor !== 'object' || !VALID_ANCHOR_KINDS.has(anchor.kind)) {
              errors.push(`items[${idx}].anchors[${aIdx}].kind 无效。`);
            }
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
