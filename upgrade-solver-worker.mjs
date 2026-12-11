import { fileURLToPath } from 'node:url';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { buildUpgradeProblem } from './upgrade-planner.mjs';
import { buildRealPositionCatalog } from './upgrade-catalog-builder.mjs';
import { proposeUpgrades } from './upgrade-solver.mjs';

const WORKER_FILE = fileURLToPath(import.meta.url);

if (!isMainThread && parentPort) {
  try {
    if (workerData?.mode === 'real_catalog_and_solve') {
      const { problemInput, catalogOptions, limits } = workerData;
      const baseProblem = buildUpgradeProblem(problemInput);
      const builtCat = buildRealPositionCatalog(baseProblem, catalogOptions ?? {});
      const catalog = builtCat.catalog;
      const frozenProblem = buildUpgradeProblem(problemInput, catalog);
      const result = proposeUpgrades(frozenProblem, catalog, {
        ...(limits ?? {}),
        tradeContext: limits?.tradeContext ?? { baseRoot: catalogOptions?.rootDir, dataDir: catalogOptions?.dataDir, installRoot: catalogOptions?.installRoot },
        catalogTruncated: Boolean(limits?.catalogTruncated ?? builtCat.truncation?.anyTruncated),
      });
      parentPort.postMessage({
        ok: true,
        bundle: {
          problem: frozenProblem,
          catalog,
          truncation: builtCat.truncation,
          poolCoverage: builtCat.poolCoverage,
          result,
        },
      });
    } else {
      const { problem, catalog, limits } = workerData;
      const result = proposeUpgrades(problem, catalog, limits ?? {});
      parentPort.postMessage({ ok: true, result });
    }
  } catch (error) {
    parentPort.postMessage({ ok: false, error: error?.message || String(error) });
  }
}

export function solveUpgradesInWorker(problem, catalog, limits = {}) {
  const signal = limits?.signal ?? null;
  const timeoutMs = Number(limits?.timeoutMs ?? problem?.searchBudget?.timeoutMs ?? 8000);
  const { signal: _omitSignal, ...serializableLimits } = limits ?? {};

  if (signal?.aborted) {
    return Promise.resolve({
      cancelled: true,
      result: {
        plans: [],
        proofs: {
          catalogTruncated: Boolean(serializableLimits.catalogTruncated || catalog?.truncated),
          exhaustedAllAllowedLayers: false,
          minChanges: 'unproven_incomplete_search',
          defaultEasy: 'unproven_incomplete_search',
          extremeMinAffixes: 'unproven_incomplete_search',
        },
        stats: { terminatedReason: 'cancelled', completedLayers: [], interruptedLayer: 0 },
      },
    });
  }

  return new Promise((resolve, reject) => {
    const worker = new Worker(WORKER_FILE, {
      workerData: {
        problem,
        catalog,
        limits: serializableLimits,
      },
    });

    let settled = false;
    const cleanup = () => {
      clearTimeout(timer);
      if (signal && onAbort) signal.removeEventListener('abort', onAbort);
    };

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      worker.terminate().catch(() => {});
      resolve({
        cancelled: false,
        timedOut: true,
        result: {
          plans: [],
          proofs: {
            catalogTruncated: Boolean(serializableLimits.catalogTruncated || catalog?.truncated),
            exhaustedAllAllowedLayers: false,
            minChanges: 'unproven_incomplete_search',
            defaultEasy: 'unproven_incomplete_search',
            extremeMinAffixes: 'unproven_incomplete_search',
          },
          stats: { terminatedReason: 'worker_timeout', completedLayers: [], interruptedLayer: 0 },
        },
      });
    }, timeoutMs + 500);

    const onAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      worker.terminate().catch(() => {});
      resolve({
        cancelled: true,
        result: {
          plans: [],
          proofs: {
            catalogTruncated: Boolean(serializableLimits.catalogTruncated || catalog?.truncated),
            exhaustedAllAllowedLayers: false,
            minChanges: 'unproven_incomplete_search',
            defaultEasy: 'unproven_incomplete_search',
            extremeMinAffixes: 'unproven_incomplete_search',
          },
          stats: { terminatedReason: 'cancelled', completedLayers: [], interruptedLayer: 0 },
        },
      });
    };

    if (signal) signal.addEventListener('abort', onAbort, { once: true });

    worker.once('message', msg => {
      if (settled) return;
      settled = true;
      cleanup();
      if (msg?.ok) resolve({ cancelled: false, timedOut: false, result: msg.result });
      else reject(new Error(msg?.error || 'Worker 求解失败。'));
    });

    worker.once('error', err => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    });
  });
}

export function solveWithRealCatalogInWorker(problemInput, catalogOptions = {}, limits = {}) {
  const signal = limits?.signal ?? null;
  const timeoutMs = Number(limits?.timeoutMs ?? 8000);
  const { signal: _omitSignal, ...serializableLimits } = limits ?? {};

  const cancelledPayload = (terminatedReason) => ({
    cancelled: terminatedReason === 'cancelled',
    timedOut: terminatedReason === 'worker_timeout',
    problem: buildUpgradeProblem(problemInput),
    catalog: null,
    truncation: null,
    poolCoverage: null,
    result: {
      plans: [],
      proofs: {
        catalogTruncated: false,
        exhaustedAllAllowedLayers: false,
        minChanges: 'unproven_incomplete_search',
        defaultEasy: 'unproven_incomplete_search',
        extremeMinAffixes: 'unproven_incomplete_search',
      },
      stats: { terminatedReason, completedLayers: [], interruptedLayer: 0 },
    },
  });

  if (signal?.aborted) {
    return Promise.resolve(cancelledPayload('cancelled'));
  }

  return new Promise((resolve, reject) => {
    const worker = new Worker(WORKER_FILE, {
      workerData: {
        mode: 'real_catalog_and_solve',
        problemInput,
        catalogOptions,
        limits: serializableLimits,
      },
    });

    let settled = false;
    let onAbort = null;
    const cleanup = () => {
      clearTimeout(timer);
      if (signal && onAbort) signal.removeEventListener('abort', onAbort);
    };

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      worker.terminate().catch(() => {});
      resolve(cancelledPayload('worker_timeout'));
    }, timeoutMs + 2500);

    onAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      worker.terminate().catch(() => {});
      resolve(cancelledPayload('cancelled'));
    };

    if (signal) signal.addEventListener('abort', onAbort, { once: true });

    worker.once('message', msg => {
      if (settled) return;
      settled = true;
      cleanup();
      if (msg?.ok && msg?.bundle) {
        resolve({
          cancelled: false,
          timedOut: false,
          ...msg.bundle,
        });
      } else {
        reject(new Error(msg?.error || 'Worker 目录构造或求解失败。'));
      }
    });

    worker.once('error', err => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    });
  });
}
