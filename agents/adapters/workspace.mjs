import { buildStandardPromptText } from '../probe-utils.mjs';

export const workspaceAdapter = {
  id: 'workspace',
  displayName: '通用工区 / MCP 模式',
  priority: 99,
  transports: ['workspace-handoff'],
  envKeys: [],

  async probe() {
    return {
      id: this.id,
      displayName: this.displayName,
      priority: this.priority,
      available: true,
      directDispatchReady: true,
      recommendedTransport: 'workspace-handoff',
      transports: this.transports,
      detected: {},
      envKeys: this.envKeys,
    };
  },

  buildLaunchPlan(taskCtx) {
    return {
      adapterId: this.id,
      transport: 'workspace-handoff',
      workspaceDir: taskCtx.workspaceDir,
      prompt: buildStandardPromptText(taskCtx),
      callbackUrl: taskCtx.callbackUrl,
      resultFile: taskCtx.files.result,
      hint: '任何支持本地目录或 MCP 的智能体均可直接读取该工区目录并回写 result.json。',
    };
  },

  async dispatch(taskCtx, { dryRun = true } = {}) {
    const launchPlan = this.buildLaunchPlan(taskCtx);
    return {
      adapterId: this.id,
      status: dryRun ? 'planned' : 'ready_for_agent',
      transport: 'workspace-handoff',
      session: null,
      launchPlan,
    };
  },

  buildResumeHint() {
    return null;
  },
};
