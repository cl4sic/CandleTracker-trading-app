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

export type QuantWorkerRequest =
  | {
      type: 'compute-built-in';
      requestId: number;
      indicatorId: IndicatorId;
      instanceId?: string;
      candles: readonly Candle[];
      params?: Record<string, number | boolean | string>;
    }
  | {
      type: 'compute-user-script';
      requestId: number;
      script: UserScript;
      instanceId?: string;
      candles: readonly Candle[];
      params?: Record<string, number | boolean | string>;
    }
  | {
      type: 'run-backtest';
      requestId: number;
      candles: readonly Candle[];
      strategy: BotStrategyConfig;
      userScripts: readonly UserScript[];
      range?: BacktestDateRange;
    }
  | {
      type: 'run-optimization';
      requestId: number;
      candles: readonly Candle[];
      strategy: BotStrategyConfig;
      userScripts: readonly UserScript[];
      range?: BacktestDateRange;
    };

export type QuantWorkerResponse =
  | {
      type: 'result';
      requestId: number;
      result: IndicatorResult;
    }
  | {
      type: 'backtest-result';
      requestId: number;
      backtestResult: BacktestResult;
    }
  | {
      type: 'optimization-result';
      requestId: number;
      optimizationResult: BacktestOptimizationResult;
    }
  | {
      type: 'error';
      requestId: number;
      message: string;
      errors?: UserScriptError[];
    };

interface WorkerGlobalLike {
  addEventListener: (
    type: 'message',
    listener: (event: MessageEvent<QuantWorkerRequest>) => void
  ) => void;
  postMessage: (message: QuantWorkerResponse) => void;
}

export function handleQuantWorkerRequest(
  request: QuantWorkerRequest
): QuantWorkerResponse {
  try {
    if (request.type === 'compute-built-in') {
      const result = runBuiltInIndicator(
        request.indicatorId,
        request.candles,
        request.params,
        request.instanceId
      );
      return {
        type: 'result',
        requestId: request.requestId,
        result,
      };
    }

    if (request.type === 'run-backtest') {
      const backtestResult = runStrategyBacktest(
        request.candles,
        request.strategy,
        request.userScripts,
        request.range
      );
      return {
        type: 'backtest-result',
        requestId: request.requestId,
        backtestResult,
      };
    }

    if (request.type === 'run-optimization') {
      const optimizationResult = runStrategyOptimizationGrid(
        request.candles,
        request.strategy,
        request.userScripts,
        request.range
      );
      return {
        type: 'optimization-result',
        requestId: request.requestId,
        optimizationResult,
      };
    }

    const run = runUserScript(
      request.script,
      request.candles,
      request.params,
      request.instanceId
    );
    if (!run.ok) {
      return {
        type: 'error',
        requestId: request.requestId,
        message: run.errors.map((e) => e.message).join('; '),
        errors: run.errors,
      };
    }

    return {
      type: 'result',
      requestId: request.requestId,
      result: run.result,
    };
  } catch (err) {
    return {
      type: 'error',
      requestId: request.requestId,
      message: err instanceof Error ? err.message : String(err),
    };
  }
}

const isDedicatedWorker =
  typeof globalThis !== 'undefined' &&
  typeof (globalThis as { postMessage?: unknown }).postMessage === 'function' &&
  typeof (globalThis as { window?: unknown }).window === 'undefined';

if (isDedicatedWorker) {
  const scope = globalThis as unknown as WorkerGlobalLike;
  scope.addEventListener('message', (event) => {
    const response = handleQuantWorkerRequest(event.data);
    scope.postMessage(response);
  });
}
