import { existsSync } from 'node:fs';
import { buildStandardPromptText, findExecutable, probeHttpUrl } from '../probe-utils.mjs';

export const dshAdapter = {
  id: 'dsh',
  displayName: 'DeepSeek Harness (DSH)',
  priority: 20,
  transports: ['http-api', 'cli', 'workspace-handoff'],
  envKeys: ['POE2_DSH_API_URL', 'POE2_DSH_API_TOKEN', 'POE2_DSH_BIN'],

  async probe(env = process.env) {
    const apiUrl = env.POE2_DSH_API_URL?.trim() || null;
    const configuredBin = env.POE2_DSH_BIN?.trim() || null;
    const binPath = (configuredBin && existsSync(configuredBin))
      ? configuredBin
      : findExecutable(['dsh', 'deepseek-harness'], env);
    const apiProbe = apiUrl ? await probeHttpUrl(apiUrl) : { reachable: false, reason: 'not_configured' };

    let recommendedTransport = 'workspace-handoff';
    if (apiProbe.reachable) recommendedTransport = 'http-api';
    else if (binPath) recommendedTransport = 'cli';

    return {
      id: this.id,
      displayName: this.displayName,
      priority: this.priority,
      available: true,
      directDispatchReady: Boolean(apiProbe.reachable || binPath),
      recommendedTransport,
      transports: this.transports,
      detected: {
        apiUrl,
        apiReachable: apiProbe.reachable,
        cliPath: binPath,
      },
      envKeys: this.envKeys,
    };
  },

  buildLaunchPlan(taskCtx, { transport, model } = {}, probeInfo = null) {
    const chosen = transport || probeInfo?.recommendedTransport || 'workspace-handoff';
    const prompt = buildStandardPromptText(taskCtx);

    if (chosen === 'http-api') {
      return {
        adapterId: this.id,
        transport: 'http-api',
        endpoint: probeInfo?.detected?.apiUrl || process.env.POE2_DSH_API_URL || null,
        request: {
          method: 'POST',
          path: '/sessions',
          body: {
            workspaceDir: taskCtx.workspaceDir,
            taskId: taskCtx.taskId,
            prompt,
            outputSchemaPath: taskCtx.files.schema,
            resultFile: taskCtx.files.result,
            callbackUrl: taskCtx.callbackUrl,
            ...(model ? { model } : {}),
          },
        },
        callbackUrl: taskCtx.callbackUrl,
        resultFile: taskCtx.files.result,
      };
    }

    if (chosen === 'cli') {
      const bin = probeInfo?.detected?.cliPath || process.env.POE2_DSH_BIN || 'dsh';
      const args = [
        'run',
        '--workspace', taskCtx.workspaceDir,
        '--task-file', taskCtx.files.task,
        '--schema', taskCtx.files.schema,
        '--output', taskCtx.files.result,
        ...(model ? ['--model', model] : []),
      ];
      return {
        adapterId: this.id,
        transport: 'cli',
        command: bin,
        args,
        cwd: taskCtx.workspaceDir,
        callbackUrl: taskCtx.callbackUrl,
        resultFile: taskCtx.files.result,
      };
    }

    return {
      adapterId: this.id,
      transport: 'workspace-handoff',
      workspaceDir: taskCtx.workspaceDir,
      prompt,
      callbackUrl: taskCtx.callbackUrl,
      resultFile: taskCtx.files.result,
      hint: '在 DeepSeek Harness (DSH) 中挂载该工区目录执行任务；或配置 POE2_DSH_API_URL / POE2_DSH_BIN 对接直连通道。',
    };
  },

  async dispatch(taskCtx, { dryRun = true, transport, model } = {}) {
    const probeInfo = await this.probe();
    const launchPlan = this.buildLaunchPlan(taskCtx, { transport, model }, probeInfo);
    if (dryRun || launchPlan.transport === 'workspace-handoff') {
      return {
        adapterId: this.id,
        status: dryRun ? 'planned' : 'awaiting_handoff',
        transport: launchPlan.transport,
        session: null,
        launchPlan,
      };
    }
    return {
      adapterId: this.id,
      status: 'not_implemented_live_transport',
      transport: launchPlan.transport,
      session: null,
      launchPlan,
      message: `DeepSeek Harness 实机通道 (${launchPlan.transport}) 接口已预留，待 DSH 本地接口参数敲定后开启真实执行。`,
    };
  },

  buildResumeHint(sessionRef) {
    if (!sessionRef?.sessionId) return null;
    return {
      adapterId: this.id,
      sessionId: sessionRef.sessionId,
      command: `dsh resume ${sessionRef.sessionId}`,
    };
  },
};
