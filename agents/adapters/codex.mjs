import { existsSync } from 'node:fs';
import { buildStandardPromptText, findExecutable, probeHttpUrl } from '../probe-utils.mjs';

export const codexAdapter = {
  id: 'codex',
  displayName: 'Codex',
  priority: 10,
  transports: ['app-server', 'cli', 'workspace-handoff'],
  envKeys: ['POE2_CODEX_APP_SERVER_URL', 'POE2_CODEX_BIN'],

  async probe(env = process.env) {
    const appServerUrl = env.POE2_CODEX_APP_SERVER_URL?.trim() || null;
    const configuredBin = env.POE2_CODEX_BIN?.trim() || null;
    const binPath = (configuredBin && existsSync(configuredBin))
      ? configuredBin
      : findExecutable(['codex'], env);
    const appServerProbe = appServerUrl ? await probeHttpUrl(appServerUrl) : { reachable: false, reason: 'not_configured' };

    let recommendedTransport = 'workspace-handoff';
    if (appServerProbe.reachable) recommendedTransport = 'app-server';
    else if (binPath) recommendedTransport = 'cli';

    return {
      id: this.id,
      displayName: this.displayName,
      priority: this.priority,
      available: true,
      directDispatchReady: Boolean(appServerProbe.reachable || binPath),
      recommendedTransport,
      transports: this.transports,
      detected: {
        appServerUrl,
        appServerReachable: appServerProbe.reachable,
        cliPath: binPath,
      },
      envKeys: this.envKeys,
    };
  },

  buildLaunchPlan(taskCtx, { transport, model } = {}, probeInfo = null) {
    const chosen = transport || probeInfo?.recommendedTransport || 'workspace-handoff';
    const prompt = buildStandardPromptText(taskCtx);

    if (chosen === 'app-server') {
      return {
        adapterId: this.id,
        transport: 'app-server',
        endpoint: probeInfo?.detected?.appServerUrl || process.env.POE2_CODEX_APP_SERVER_URL || null,
        rpcSteps: [
          {
            method: 'thread/start',
            params: { cwd: taskCtx.workspaceDir, ...(model ? { model } : {}) },
          },
          {
            method: 'turn/start',
            params: {
              threadId: '<returned_thread_id>',
              input: prompt,
              outputSchemaPath: taskCtx.files.schema,
            },
          },
        ],
        callbackUrl: taskCtx.callbackUrl,
        resultFile: taskCtx.files.result,
      };
    }

    if (chosen === 'cli') {
      const bin = probeInfo?.detected?.cliPath || process.env.POE2_CODEX_BIN || 'codex';
      const args = [
        'exec',
        '--cd', taskCtx.workspaceDir,
        '--output-schema', taskCtx.files.schema,
        '--output-last-message', taskCtx.files.result,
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
      hint: '在 Codex 中打开该工区目录并发送 prompt；或配置 POE2_CODEX_APP_SERVER_URL / POE2_CODEX_BIN 启用自动拉起。',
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
      message: `Codex 实机通道 (${launchPlan.transport}) 接口已预留，待上游联调确认后开启真实执行。`,
    };
  },

  buildResumeHint(sessionRef) {
    if (!sessionRef?.sessionId) return null;
    return {
      adapterId: this.id,
      sessionId: sessionRef.sessionId,
      deepLink: `codex://threads/${encodeURIComponent(sessionRef.sessionId)}`,
    };
  },
};
