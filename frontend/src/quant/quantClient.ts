import {
  runBuiltInIndicator,
  runStrategyBacktest,
  runStrategyOptimizationGrid,
  runUserScript,
  type BacktestDateRange,
  type BacktestOptimizationResult,
  type BacktestResult,
  type BotStrategyConfig,
  type Candle,
  type IndicatorId,
  type IndicatorResult,
  type UserScript,
  type UserScriptError,
} from '@candletracker/shared';
import type { QuantWorkerRequest, QuantWorkerResponse } from './quant.worker';

export class QuantCancelledError extends Error {
  readonly cancelKey: string;

  constructor(cancelKey: string, message = `Quant request cancelled (${cancelKey})`) {
    super(message);
    this.name = 'QuantCancelledError';
    this.cancelKey = cancelKey;
  }
}

export class QuantComputeError extends Error {
  readonly errors?: UserScriptError[];

  constructor(message: string, errors?: UserScriptError[]) {
    super(message);
    this.name = 'QuantComputeError';
    this.errors = errors;
  }
}

export interface WorkerLike {
  postMessage(message: QuantWorkerRequest): void;
  terminate(): void;
  addEventListener(
    type: 'message' | 'error',
    listener: (ev: unknown) => void
  ): void;
  removeEventListener?(
    type: 'message' | 'error',
    listener: (ev: unknown) => void
  ): void;
}

export interface QuantClientOptions {
  useWorker?: boolean;
  workerFactory?: () => WorkerLike;
}

export interface QuantComputeOptions {
  instanceId?: string;
  cancelKey?: string;
}

interface PendingRequest {
  requestId: number;
  cancelKey: string;
  cancelled: boolean;
  resolve: (result: unknown) => void;
  reject: (err: Error) => void;
}

export class QuantClient {
  private readonly useWorker: boolean;
  private readonly workerFactory?: () => WorkerLike;
  private worker: WorkerLike | null = null;
  private disposed = false;
  private nextRequestId = 1;
  private readonly pendingById = new Map<number, PendingRequest>();
  private readonly latestIdByKey = new Map<string, number>();

  constructor(options: QuantClientOptions = {}) {
    this.useWorker = options.useWorker ?? true;
    this.workerFactory = options.workerFactory;
  }

  private getOrCreateWorker(): WorkerLike | null {
    if (this.disposed || !this.useWorker) return null;
    if (this.worker) return this.worker;

    let worker: WorkerLike | null = null;
    if (this.workerFactory) {
      worker = this.workerFactory();
    } else if (typeof Worker !== 'undefined') {
      worker = new Worker(new URL('./quant.worker.ts', import.meta.url), {
        type: 'module',
      }) as unknown as WorkerLike;
    }

    if (!worker) return null;

    worker.addEventListener('message', (ev: unknown) => {
      const data =
        ev && typeof ev === 'object' && 'data' in ev
          ? ((ev as { data: QuantWorkerResponse }).data)
          : (ev as QuantWorkerResponse);
      this.handleWorkerResponse(data);
    });

    worker.addEventListener('error', (ev: unknown) => {
      const msg =
        ev && typeof ev === 'object' && 'message' in ev
          ? String((ev as { message: unknown }).message)
          : 'Quant Web Worker runtime error';
      this.rejectAllPending(new QuantComputeError(msg));
      if (this.worker) {
        try {
          this.worker.terminate();
        } catch {
          // Ignore terminate error
        }
        this.worker = null;
      }
    });

    this.worker = worker;
    return worker;
  }

  private handleWorkerResponse(response: QuantWorkerResponse): void {
    if (!response || typeof response !== 'object') return;
    const pending = this.pendingById.get(response.requestId);
    if (!pending) {
      // Obsolete or cancelled requestId — discard silently.
      return;
    }

    this.pendingById.delete(response.requestId);
    if (this.latestIdByKey.get(pending.cancelKey) === response.requestId) {
      this.latestIdByKey.delete(pending.cancelKey);
    }

    if (pending.cancelled) {
      return;
    }

    if (response.type === 'result') {
      pending.resolve(response.result);
    } else if (response.type === 'backtest-result') {
      pending.resolve(response.backtestResult);
    } else if (response.type === 'optimization-result') {
      pending.resolve(response.optimizationResult);
    } else {
      pending.reject(new QuantComputeError(response.message, response.errors));
    }
  }

  private rejectAllPending(error: Error): void {
    for (const pending of this.pendingById.values()) {
      pending.cancelled = true;
      pending.reject(error);
    }
    this.pendingById.clear();
    this.latestIdByKey.clear();
  }

  public cancel(cancelKey: string, reason?: string): void {
    const activeId = this.latestIdByKey.get(cancelKey);
    if (activeId === undefined) return;
    this.latestIdByKey.delete(cancelKey);
    const pending = this.pendingById.get(activeId);
    if (!pending) return;
    this.pendingById.delete(activeId);
    pending.cancelled = true;
    pending.reject(new QuantCancelledError(cancelKey, reason));
  }

  public cancelAll(reason = 'Quant computations cancelled'): void {
    for (const pending of this.pendingById.values()) {
      pending.cancelled = true;
      pending.reject(new QuantCancelledError(pending.cancelKey, reason));
    }
    this.pendingById.clear();
    this.latestIdByKey.clear();
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.cancelAll('QuantClient disposed');
    if (this.worker) {
      try {
        this.worker.terminate();
      } catch {
        // Ignore
      }
      this.worker = null;
    }
  }

  public computeBuiltIn(
    indicatorId: IndicatorId,
    candles: readonly Candle[],
    params: Record<string, number | boolean | string> = {},
    options: QuantComputeOptions = {}
  ): Promise<IndicatorResult> {
    if (this.disposed) {
      return Promise.reject(new QuantCancelledError('disposed', 'QuantClient disposed'));
    }

    const cancelKey = options.cancelKey ?? options.instanceId ?? indicatorId;
    this.cancel(cancelKey, `Superseded by newer request for ${cancelKey}`);

    const requestId = this.nextRequestId;
    this.nextRequestId += 1;

    return new Promise<IndicatorResult>((resolve, reject) => {
      const pending: PendingRequest = {
        requestId,
        cancelKey,
        cancelled: false,
        resolve: resolve as (result: unknown) => void,
        reject,
      };
      this.pendingById.set(requestId, pending);
      this.latestIdByKey.set(cancelKey, requestId);

      const worker = this.getOrCreateWorker();
      if (worker) {
        worker.postMessage({
          type: 'compute-built-in',
          requestId,
          indicatorId,
          ...(options.instanceId ? { instanceId: options.instanceId } : {}),
          candles,
          params,
        });
        return;
      }

      // Microtask fallback for environments without Web Worker (e.g., Node/Vitest)
      // while preserving latest-wins cancellation before CPU execution starts.
      queueMicrotask(() => {
        if (pending.cancelled || this.disposed) return;
        this.pendingById.delete(requestId);
        if (this.latestIdByKey.get(cancelKey) === requestId) {
          this.latestIdByKey.delete(cancelKey);
        }
        try {
          const result = runBuiltInIndicator(
            indicatorId,
            candles,
            params,
            options.instanceId
          );
          if (!pending.cancelled) {
            pending.resolve(result);
          }
        } catch (err) {
          if (!pending.cancelled) {
            pending.reject(
              err instanceof Error ? err : new QuantComputeError(String(err))
            );
          }
        }
      });
    });
  }

  public computeUserScript(
    script: UserScript,
    candles: readonly Candle[],
    params: Record<string, number | boolean | string> = {},
    options: QuantComputeOptions = {}
  ): Promise<IndicatorResult> {
    if (this.disposed) {
      return Promise.reject(new QuantCancelledError('disposed', 'QuantClient disposed'));
    }

    const cancelKey = options.cancelKey ?? options.instanceId ?? `script:${script.id}`;
    this.cancel(cancelKey, `Superseded by newer request for ${cancelKey}`);

    const requestId = this.nextRequestId;
    this.nextRequestId += 1;

    return new Promise<IndicatorResult>((resolve, reject) => {
      const pending: PendingRequest = {
        requestId,
        cancelKey,
        cancelled: false,
        resolve: resolve as (result: unknown) => void,
        reject,
      };
      this.pendingById.set(requestId, pending);
      this.latestIdByKey.set(cancelKey, requestId);

      const worker = this.getOrCreateWorker();
      if (worker) {
        worker.postMessage({
          type: 'compute-user-script',
          requestId,
          script,
          ...(options.instanceId ? { instanceId: options.instanceId } : {}),
          candles,
          params,
        });
        return;
      }

      queueMicrotask(() => {
        if (pending.cancelled || this.disposed) return;
        this.pendingById.delete(requestId);
        if (this.latestIdByKey.get(cancelKey) === requestId) {
          this.latestIdByKey.delete(cancelKey);
        }
        const run = runUserScript(script, candles, params, options.instanceId);
        if (pending.cancelled) return;
        if (run.ok) {
          pending.resolve(run.result);
        } else {
          pending.reject(
            new QuantComputeError(
              run.errors.map((e) => e.message).join('; '),
              run.errors
            )
          );
        }
      });
    });
  }

  public runBacktest(
    candles: readonly Candle[],
    strategy: BotStrategyConfig,
    userScripts: readonly UserScript[],
    range?: BacktestDateRange,
    cancelKey = 'backtest:active'
  ): Promise<BacktestResult> {
    if (this.disposed) {
      return Promise.reject(new QuantCancelledError('disposed', 'QuantClient disposed'));
    }

    this.cancel(cancelKey, `Superseded by newer backtest (${cancelKey})`);
    const requestId = this.nextRequestId;
    this.nextRequestId += 1;

    return new Promise<BacktestResult>((resolve, reject) => {
      const pending: PendingRequest = {
        requestId,
        cancelKey,
        cancelled: false,
        resolve: resolve as (result: unknown) => void,
        reject,
      };
      this.pendingById.set(requestId, pending);
      this.latestIdByKey.set(cancelKey, requestId);

      const worker = this.getOrCreateWorker();
      if (worker) {
        worker.postMessage({
          type: 'run-backtest',
          requestId,
          candles,
          strategy,
          userScripts,
          ...(range ? { range } : {}),
        });
        return;
      }

      queueMicrotask(() => {
        if (pending.cancelled || this.disposed) return;
        this.pendingById.delete(requestId);
        if (this.latestIdByKey.get(cancelKey) === requestId) {
          this.latestIdByKey.delete(cancelKey);
        }
        try {
          const result = runStrategyBacktest(candles, strategy, userScripts, range);
          if (!pending.cancelled) {
            resolve(result);
          }
        } catch (err) {
          if (!pending.cancelled) {
            reject(err instanceof Error ? err : new QuantComputeError(String(err)));
          }
        }
      });
    });
  }

  public runOptimization(
    candles: readonly Candle[],
    strategy: BotStrategyConfig,
    userScripts: readonly UserScript[],
    range?: BacktestDateRange,
    cancelKey = 'optimize:active'
  ): Promise<BacktestOptimizationResult> {
    if (this.disposed) {
      return Promise.reject(new QuantCancelledError('disposed', 'QuantClient disposed'));
    }

    this.cancel(cancelKey, `Superseded by newer optimization (${cancelKey})`);
    const requestId = this.nextRequestId;
    this.nextRequestId += 1;

    return new Promise<BacktestOptimizationResult>((resolve, reject) => {
      const pending: PendingRequest = {
        requestId,
        cancelKey,
        cancelled: false,
        resolve: resolve as (result: unknown) => void,
        reject,
      };
      this.pendingById.set(requestId, pending);
      this.latestIdByKey.set(cancelKey, requestId);

      const worker = this.getOrCreateWorker();
      if (worker) {
        worker.postMessage({
          type: 'run-optimization',
          requestId,
          candles,
          strategy,
          userScripts,
          ...(range ? { range } : {}),
        });
        return;
      }

      queueMicrotask(() => {
        if (pending.cancelled || this.disposed) return;
        this.pendingById.delete(requestId);
        if (this.latestIdByKey.get(cancelKey) === requestId) {
          this.latestIdByKey.delete(cancelKey);
        }
        try {
          const result = runStrategyOptimizationGrid(candles, strategy, userScripts, range);
          if (!pending.cancelled) {
            resolve(result);
          }
        } catch (err) {
          if (!pending.cancelled) {
            reject(err instanceof Error ? err : new QuantComputeError(String(err)));
          }
        }
      });
    });
  }
}

export const defaultQuantClient = new QuantClient();
