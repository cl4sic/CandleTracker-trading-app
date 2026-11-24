import { describe, expect, it } from 'vitest';
import { createDefaultUserScriptTemplate, type Candle } from '@aries/shared';
import {
  QuantCancelledError,
  QuantClient,
  QuantComputeError,
  type WorkerLike,
} from '../src/quant/quantClient';
import {
  handleQuantWorkerRequest,
  type QuantWorkerRequest,
} from '../src/quant/quant.worker';

function makeCandles(count: number): Candle[] {
  return Array.from({ length: count }, (_, i) => {
    const close = 100 + Math.sin(i / 5) * 10 + i * 0.2;
    return {
      time: 1700000000 + i * 3600,
      open: close - 0.5,
      high: close + 2,
      low: close - 2,
      close,
      volume: 100,
    };
  });
}

class DelayedMockWorker implements WorkerLike {
  terminated = false;
  private listeners = new Map<string, Array<(ev: unknown) => void>>();
  public queue: Array<{ req: QuantWorkerRequest; delayMs: number }> = [];

  addEventListener(
    type: 'message' | 'error',
    listener: (ev: unknown) => void
  ): void {
    const arr = this.listeners.get(type) ?? [];
    arr.push(listener);
    this.listeners.set(type, arr);
  }

  postMessage(message: QuantWorkerRequest): void {
    // First request resolves slower than second request to test out-of-order stale discard.
    const delayMs = message.requestId === 1 ? 30 : 5;
    this.queue.push({ req: message, delayMs });
    setTimeout(() => {
      if (this.terminated) return;
      const response = handleQuantWorkerRequest(message);
      for (const cb of this.listeners.get('message') ?? []) {
        cb({ data: response });
      }
    }, delayMs);
  }

  terminate(): void {
    this.terminated = true;
  }
}

describe('frontend/src/quant/QuantClient & Worker protocol', () => {
  it('computes built-in indicators & UserScripts via microtask fallback and cancels superseded requests', async () => {
    const client = new QuantClient({ useWorker: false });
    const candles = makeCandles(80);

    const p1 = client.computeBuiltIn('ao-norm-adx', candles, {}, { cancelKey: 'pane-1' });
    const p2 = client.computeBuiltIn('ml-rsi-backquant', candles, {}, { cancelKey: 'pane-1' });

    await expect(p1).rejects.toBeInstanceOf(QuantCancelledError);
    const res2 = await p2;
    expect(res2.indicatorId).toBe('ml-rsi-backquant');

    const script = createDefaultUserScriptTemplate();
    const scriptRes = await client.computeUserScript(script, candles);
    expect(scriptRes.indicatorId).toBe(script.id);
    expect(scriptRes.plots).toHaveLength(2);

    await expect(
      client.computeUserScript({ ...script, code: 'invalid syntax @@@' }, candles)
    ).rejects.toBeInstanceOf(QuantComputeError);

    client.dispose();
  });

  it('discards out-of-order obsolete Worker responses using latest-wins requestId tracking', async () => {
    const mockWorker = new DelayedMockWorker();
    const client = new QuantClient({
      useWorker: true,
      workerFactory: () => mockWorker,
    });
    const candlesA = makeCandles(60);
    const candlesB = makeCandles(70);

    const slowOld = client.computeBuiltIn(
      'ao-norm-adx',
      candlesA,
      {},
      { cancelKey: 'chart-active' }
    );
    const fastNew = client.computeBuiltIn(
      'ml-rsi-backquant',
      candlesB,
      {},
      { cancelKey: 'chart-active' }
    );

    await expect(slowOld).rejects.toBeInstanceOf(QuantCancelledError);
    const latest = await fastNew;
    expect(latest.indicatorId).toBe('ml-rsi-backquant');
    expect(latest.plots[0]!.data).toHaveLength(70);

    // Wait long enough for slowOld's mock worker timer to finish and confirm it causes zero unhandled issues
    await new Promise((resolve) => setTimeout(resolve, 45));
    client.dispose();
    expect(mockWorker.terminated).toBe(true);
  });
});
