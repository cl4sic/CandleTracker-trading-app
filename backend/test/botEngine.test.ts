import { describe, expect, it } from 'vitest';
import {
  createDefaultBotStrategy,
  type Candle,
  type MarketCandlesResponse,
  type UserScript,
} from '@candletracker/shared';
import { SqliteStore } from '../src/storage/sqliteStore.js';
import { BotEngine } from '../src/bots/botEngine.js';
import { signBinanceQuery } from '../src/bots/binanceExecutor.js';
import { buildServer } from '../src/server.js';
import type { MarketService } from '../src/market/marketService.js';

function makeMockSignalScript(longAtIdx: number, shortAtIdx: number): UserScript {
  return {
    id: 'test-bot-signal',
    name: 'Test Bot Signal',
    pane: 'separate',
    inputs: [],
    code: `export function compute(ctx) {
  const signalLong = new Array(ctx.length).fill(false);
  const signalShort = new Array(ctx.length).fill(false);
  if (${longAtIdx} >= 0 && ${longAtIdx} < ctx.length) signalLong[${longAtIdx}] = true;
  if (${shortAtIdx} >= 0 && ${shortAtIdx} < ctx.length) signalShort[${shortAtIdx}] = true;
  return { pane: 'separate', plots: [], signals: { signalLong, signalShort } };
}`,
    enabled: true,
    createdAt: 1,
    updatedAt: 1,
    deletedAt: null,
  };
}

describe('Backend BotEngine, BinanceExecutor & /api/bots routes', () => {
  it('stores bots and local-only Binance credentials without leaking secrets into workspace snapshots', () => {
    const store = new SqliteStore({ dbPath: ':memory:', seedDefaults: false });
    try {
      const bot = store.upsertBot(
        createDefaultBotStrategy({
          id: 'bot-1',
          name: 'Hourly Reversal',
          takeProfitPct: 10,
          stopLossPct: 10,
        })
      );
      expect(store.listBots()).toHaveLength(1);
      expect(bot.takeProfitPct).toBe(10);

      const status = store.saveBinanceCredentials({
        apiKey: 'TESTKEY1234567890ABCD',
        apiSecret: 'SUPER_SECRET_VALUE',
        testnet: true,
      });
      expect(status.configured).toBe(true);
      expect(status.testnet).toBe(true);
      expect(status.apiKeyMasked).toBe('TEST••••ABCD');

      // Snapshot export must NEVER contain credentials
      const snapshotJson = JSON.stringify(store.getSnapshot(true));
      expect(snapshotJson).not.toContain('SUPER_SECRET_VALUE');
      expect(snapshotJson).not.toContain('TESTKEY1234567890ABCD');

      expect(signBinanceQuery('symbol=BTCUSDT&timestamp=1000', 'secret')).toMatch(
        /^[a-f0-9]{64}$/
      );

      expect(store.softDeleteBot('bot-1')).toBe(true);
      expect(store.listBots(false)).toHaveLength(0);
    } finally {
      store.close();
    }
  });

  it('evaluates closed candles, dispatches paper + alert + custom webhook + Binance order, and avoids duplicate triggers', async () => {
    const store = new SqliteStore({ dbPath: ':memory:', seedDefaults: false });
    try {
      store.upsertUserScript(makeMockSignalScript(2, -1));
      store.saveBinanceCredentials({
        apiKey: 'DEMO_KEY_12345678',
        apiSecret: 'DEMO_SECRET_12345678',
        testnet: true,
      });

      const candles: Candle[] = [
        { time: 1_700_000_000, open: 100, high: 101, low: 99, close: 100, volume: 500 },
        { time: 1_700_003_600, open: 100, high: 102, low: 99, close: 101, volume: 500 },
        { time: 1_700_007_200, open: 101, high: 103, low: 100, close: 102, volume: 600 }, // closed bar (idx 2) -> signalLong!
        { time: 1_700_010_800, open: 102, high: 104, low: 101, close: 103, volume: 400 }, // live forming bar
      ];

      store.upsertBot(
        createDefaultBotStrategy({
          id: 'bot-live-1',
          name: 'Signal Runner',
          symbol: 'BTCUSDT',
          timeframe: '1h',
          indicatorId: 'test-bot-signal',
          longSignalKey: 'signalLong',
          shortSignalKey: 'signalShort',
          takeProfitPct: 10,
          stopLossPct: 10,
          enabled: true,
          paperEnabled: true,
          alertAction: { enabled: true, soundEnabled: false },
          webhookAction: {
            enabled: true,
            url: 'https://example.invalid/webhook',
            payloadTemplate: '{"action":"{{action}}","symbol":"{{symbol}}","tp":"{{tpPrice}}"}',
          },
          binanceAction: {
            enabled: true,
            testnet: true,
            marketType: 'spot',
            quantityMode: 'quote_usdt',
            orderAmount: 50,
          },
        })
      );

      const mockMarketService = {
        getCandles: async (): Promise<MarketCandlesResponse> => ({
          symbol: 'BTCUSDT',
          upstreamSymbol: 'BTCUSDT',
          provider: 'binance',
          timeframe: '1h',
          candles,
          fetchedAt: Date.now(),
        }),
      } as unknown as MarketService;

      const fetchCalls: Array<{ url: string; body?: string; headers?: Record<string, string> }> = [];
      const mockFetch: typeof fetch = async (input, init) => {
        const url = String(input);
        fetchCalls.push({
          url,
          body: typeof init?.body === 'string' ? init.body : undefined,
          headers: (init?.headers as Record<string, string> | undefined) ?? undefined,
        });
        if (url.includes('testnet.binance.vision/api/v3/order')) {
          return new Response(JSON.stringify({ orderId: 987654, status: 'FILLED' }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      };

      const engine = new BotEngine({
        store,
        marketService: mockMarketService,
        fetchImpl: mockFetch,
      });

      const logs = await engine.evaluateOnce(1_700_010_900_000);
      expect(logs).toHaveLength(4);
      expect(logs.map((l) => l.channel).sort()).toEqual(['alert', 'binance', 'paper', 'webhook']);
      expect(logs.every((l) => l.status === 'ok')).toBe(true);

      const webhookCall = fetchCalls.find((c) => c.url === 'https://example.invalid/webhook');
      expect(webhookCall).toBeDefined();
      const webhookJson = JSON.parse(webhookCall!.body!) as { action: string; symbol: string; tp: string };
      expect(webhookJson.action).toBe('OPEN_LONG');
      expect(webhookJson.symbol).toBe('BTCUSDT');
      expect(Number(webhookJson.tp)).toBeCloseTo(112.2, 1);

      const binanceCall = fetchCalls.find((c) => c.url.includes('testnet.binance.vision/api/v3/order'));
      expect(binanceCall).toBeDefined();
      expect(binanceCall!.url).toContain('signature=');

      // Re-evaluating the exact same closed bar must be deduplicated
      const secondLogs = await engine.evaluateOnce(1_700_010_950_000);
      expect(secondLogs).toHaveLength(0);

      // Stored open position reflects entry @ 102 with ±10% TP/SL
      const updatedBot = store.getBot('bot-live-1');
      expect(updatedBot?.openPosition?.side).toBe('long');
      expect(updatedBot?.openPosition?.entryPrice).toBeCloseTo(102, 4);
      expect(updatedBot?.openPosition?.tpPrice).toBeCloseTo(112.2, 4);
      expect(updatedBot?.openPosition?.slPrice).toBeCloseTo(91.8, 4);
    } finally {
      store.close();
    }
  });

  it('serves /api/bots CRUD, webhook test, and masked Binance credential endpoints', async () => {
    const app = await buildServer({
      dbPath: ':memory:',
      seedDefaults: false,
      startAlertEngine: false,
      startBotEngine: false,
    });
    try {
      const createRes = await app.inject({
        method: 'POST',
        url: '/api/bots',
        payload: {
          name: 'API Bot Test',
          symbol: 'BTCUSDT',
          timeframe: '1h',
          takeProfitPct: 10,
          stopLossPct: 10,
        },
      });
      expect(createRes.statusCode).toBe(201);
      const created = createRes.json() as { id: string; name: string };

      const listRes = await app.inject({ method: 'GET', url: '/api/bots' });
      expect(listRes.statusCode).toBe(200);
      expect((listRes.json() as unknown[]).length).toBe(1);

      const credRes = await app.inject({
        method: 'PUT',
        url: '/api/bots/credentials/binance',
        payload: { apiKey: 'ABCD1234EFGH5678', apiSecret: 'MY_SECRET_KEY', testnet: true },
      });
      expect(credRes.statusCode).toBe(200);
      expect(credRes.json()).toMatchObject({
        configured: true,
        testnet: true,
        apiKeyMasked: 'ABCD••••5678',
      });

      const badWebhookRes = await app.inject({
        method: 'POST',
        url: `/api/bots/${created.id}/test-webhook`,
        payload: { webhookAction: { enabled: true, url: '', payloadTemplate: '{}' } },
      });
      expect(badWebhookRes.statusCode).toBe(200);
      expect((badWebhookRes.json() as { status: string }).status).toBe('error');

      const delRes = await app.inject({ method: 'DELETE', url: `/api/bots/${created.id}` });
      expect(delRes.statusCode).toBe(200);
    } finally {
      await app.close();
    }
  });
});
