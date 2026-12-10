import { fileURLToPath } from 'node:url';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { proposeUpgrades } from './upgrade-solver.mjs';

const WORKER_FILE = fileURLToPath(import.meta.url);

if (!isMainThread && parentPort) {
  try {
    const { problem, catalog, limits } = workerData;
    const result = proposeUpgrades(problem, catalog, limits ?? {});
    parentPort.postMessage({ ok: true, result });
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
          catalogTruncated: Boolean(serializableLimits.catalogTruncated),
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
            catalogTruncated: Boolean(serializableLimits.catalogTruncated),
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
            catalogTruncated: Boolean(serializableLimits.catalogTruncated),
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
