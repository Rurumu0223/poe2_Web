import { existsSync } from 'node:fs';
import { buildStandardPromptText, findExecutable, probeHttpUrl } from '../probe-utils.mjs';

export const antigravityAdapter = {
  id: 'antigravity',
  displayName: 'Antigravity',
  priority: 30,
  transports: ['local-api', 'cli', 'workspace-handoff'],
  envKeys: ['POE2_AGY_API_URL', 'POE2_AGY_BIN'],

  async probe(env = process.env) {
    const apiUrl = env.POE2_AGY_API_URL?.trim() || null;
    const configuredBin = env.POE2_AGY_BIN?.trim() || null;
    const binPath = (configuredBin && existsSync(configuredBin))
      ? configuredBin
      : findExecutable(['agy', 'antigravity'], env);
    const apiProbe = apiUrl ? await probeHttpUrl(apiUrl) : { reachable: false, reason: 'not_configured' };

    let recommendedTransport = 'workspace-handoff';
    if (apiProbe.reachable) recommendedTransport = 'local-api';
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

    if (chosen === 'local-api') {
      return {
        adapterId: this.id,
        transport: 'local-api',
        endpoint: probeInfo?.detected?.apiUrl || process.env.POE2_AGY_API_URL || null,
        request: {
          method: 'POST',
          path: '/conversations',
          body: {
            workspace: taskCtx.workspaceDir,
            initialPrompt: prompt,
            metadata: {
              source: 'poe2_Web',
              taskId: taskCtx.taskId,
              callbackUrl: taskCtx.callbackUrl,
              resultFile: taskCtx.files.result,
            },
            ...(model ? { model } : {}),
          },
        },
        callbackUrl: taskCtx.callbackUrl,
        resultFile: taskCtx.files.result,
      };
    }

    if (chosen === 'cli') {
      const bin = probeInfo?.detected?.cliPath || process.env.POE2_AGY_BIN || 'agy';
      const args = [
        'chat',
        '--workspace', taskCtx.workspaceDir,
        ...(model ? ['--model', model] : []),
        prompt,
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
      hint: '在 Antigravity 中打开该工区并发送 prompt；或配置 POE2_AGY_API_URL / POE2_AGY_BIN 启用自动创建对话。',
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
      message: `Antigravity 实机通道 (${launchPlan.transport}) 接口已预留，待接入本机对话接口配置后开启真实执行。`,
    };
  },

  buildResumeHint(sessionRef) {
    if (!sessionRef?.sessionId) return null;
    return {
      adapterId: this.id,
      sessionId: sessionRef.sessionId,
      deepLink: `conversation://${encodeURIComponent(sessionRef.sessionId)}`,
    };
  },
};
