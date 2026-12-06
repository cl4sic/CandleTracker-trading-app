import { describe, expect, it, vi } from 'vitest';
import type { AlertRule, Candle, MarketCandlesResponse } from '@candletracker/shared';
import { AlertEngine } from '../src/alerts/alertEngine.js';
import type { MarketService } from '../src/market/marketService.js';
import { buildServer } from '../src/server.js';
import { SqliteStore } from '../src/storage/sqliteStore.js';

function makeCandles(closes: number[]): Candle[] {
  return closes.map((close, idx) => ({
    time: 1700000000 + idx * 3600,
    open: idx === 0 ? close : closes[idx - 1]!,
    high: close + 2,
    low: close - 2,
    close,
    volume: 100,
  }));
}

describe('backend/src/alerts/AlertEngine', () => {
  it('evaluates active rules, persists AlertTriggerEvents in SqliteStore, deduplicates across cycles, and fires optional webhook', async () => {
    const store = new SqliteStore({ dbPath: ':memory:', seedDefaults: false });
    const candles = makeCandles([100, 102, 108]);
    const getCandlesMock = vi.fn(
      async (): Promise<MarketCandlesResponse> => ({
        symbol: 'BTCUSDT',
        upstreamSymbol: 'BTCUSDT',
        provider: 'binance',
        timeframe: '1h',
        candles,
        fetchedAt: Date.now(),
      })
    );
    const webhookCalls: Array<{ url: string; body: string }> = [];
    const mockFetch: typeof fetch = async (input, init) => {
      webhookCalls.push({
        url: String(input),
        body: String(init?.body ?? ''),
      });
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    };

    const mockMarketService = {
      getCandles: getCandlesMock,
    } as unknown as MarketService;

    const engine = new AlertEngine({
      store,
      marketService: mockMarketService,
      fetchImpl: mockFetch,
    });

    // No active rules -> zero market fetches
    expect(await engine.evaluateOnce(1000)).toEqual([]);
    expect(getCandlesMock).not.toHaveBeenCalled();

    const rule: AlertRule = {
      id: 'be-rule-1',
      name: 'BTC > 105',
      symbol: 'BTCUSDT',
      timeframe: '1h',
      condition: 'price_cross_above',
      targetPrice: 105,
      enabled: true,
      soundEnabled: true,
      webhookUrl: 'https://example.test/webhook',
      createdAt: 1000,
      updatedAt: 1000,
      deletedAt: null,
    };
    store.upsertAlert(rule);

    const triggered = await engine.evaluateOnce(5000);
    expect(triggered).toHaveLength(1);
    expect(triggered[0]!.alertId).toBe('be-rule-1');
    expect(triggered[0]!.candleTime).toBe(candles[2]!.time);
    expect(getCandlesMock).toHaveBeenCalledTimes(1);

    // Persisted in SqliteStore + lastTriggeredAt updated
    expect(store.listAlertEvents()).toHaveLength(1);
    expect(store.getAlertById('be-rule-1')?.lastTriggeredAt).toBe(5000);

    // Wait microtask for fire-and-forget webhook
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(webhookCalls).toHaveLength(1);
    expect(webhookCalls[0]!.url).toBe('https://example.test/webhook');

    // Second cycle on the same candle deduplicates cleanly
    expect(await engine.evaluateOnce(6000)).toEqual([]);

    // Fresh AlertEngine instance reading from the same SqliteStore also deduplicates
    const engine2 = new AlertEngine({
      store,
      marketService: mockMarketService,
    });
    expect(await engine2.evaluateOnce(7000)).toEqual([]);

    store.close();
  });

  it('attaches AlertEngine to buildServer without starting background polling unless startAlertEngine is true', async () => {
    const app = await buildServer({ dbPath: ':memory:', seedDefaults: false });
    expect(app.alertEngine.isRunning()).toBe(false);
    await app.close();
  });
});
