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

  it('honors SMA confluence filters, Partial TP, and Break-Even SL in live BotEngine evaluations', async () => {
    const store = new SqliteStore({ dbPath: ':memory:', seedDefaults: false });
    try {
      // Bar 12 fires signalLong (index 12)
      store.upsertUserScript(makeMockSignalScript(12, -1));

      // 14 candles in steady uptrend (close > SMA 5 at bar 12)
      const baseCandles: Candle[] = Array.from({ length: 14 }, (_, i) => ({
        time: 1_700_000_000 + i * 3600,
        open: 100 + i * 0.5,
        high: 100.5 + i * 0.5,
        low: 99.8 + i * 0.5,
        close: 100.4 + i * 0.5,
        volume: 500,
      }));
      // Ensure live bar 13 opens cleanly at 107
      baseCandles[13] = {
        time: 1_700_000_000 + 13 * 3600,
        open: 107,
        high: 107.2,
        low: 106.8,
        close: 107,
        volume: 500,
      };

      let activeCandles = [...baseCandles];
      const mockMarketService = {
        getCandles: async (): Promise<MarketCandlesResponse> => ({
          symbol: 'BTCUSDT',
          upstreamSymbol: 'BTCUSDT',
          provider: 'binance',
          timeframe: '1h',
          candles: activeCandles,
          fetchedAt: Date.now(),
        }),
      } as unknown as MarketService;

      store.upsertBot(
        createDefaultBotStrategy({
          id: 'bot-pro-live',
          name: 'Pro Runner Live',
          symbol: 'BTCUSDT',
          timeframe: '1h',
          indicatorId: 'test-bot-signal',
          longSignalKey: 'signalLong',
          shortSignalKey: 'signalShort',
          takeProfitPct: 0, // uncapped runner
          stopLossPct: 2,
          partialTpPct: 1,
          partialClosePct: 50,
          commissionPct: 0,
          slippagePct: 0,
          filters: { smaEnabled: true, smaPeriod: 5 },
          enabled: true,
          paperEnabled: true,
          alertAction: { enabled: false, soundEnabled: false },
        })
      );

      const engine = new BotEngine({ store, marketService: mockMarketService });

      // Step 1: closedIdx=12 fires Long above SMA 5 -> opens @ 107 with tpPrice=0 (Runner)
      const openLogs = await engine.evaluateOnce(1_700_050_000_000);
      expect(openLogs).toHaveLength(1);
      expect(openLogs[0]!.action).toBe('OPEN_LONG');
      let bot = store.getBot('bot-pro-live')!;
      expect(bot.openPosition?.tpPrice).toBe(0);
      expect(bot.openPosition?.entryPrice).toBeCloseTo(107, 4);
      const initialQty = bot.openPosition!.quantity;

      // Step 2: bar 13 closes with high 108.5 (>= +1% partial TP @ 108.07) -> PARTIAL_TP + auto-BE!
      activeCandles = [
        ...baseCandles.slice(0, 13),
        {
          time: 1_700_000_000 + 13 * 3600,
          open: 107,
          high: 108.5,
          low: 106.9,
          close: 108.1,
          volume: 600,
        },
        {
          time: 1_700_000_000 + 14 * 3600,
          open: 108.1,
          high: 108.2,
          low: 108.0,
          close: 108.1,
          volume: 400,
        },
      ];
      const partialLogs = await engine.evaluateOnce(1_700_053_600_000);
      expect(partialLogs).toHaveLength(1);
      expect(partialLogs[0]!.action).toBe('PARTIAL_TP');
      bot = store.getBot('bot-pro-live')!;
      expect(bot.openPosition?.partialTaken).toBe(true);
      expect(bot.openPosition?.breakEvenActive).toBe(true);
      expect(bot.openPosition?.quantity).toBeCloseTo(initialQty * 0.5, 6);
      expect(bot.openPosition?.slPrice).toBeCloseTo(107, 4);

      // Step 3: bar 14 pulls back below BE (low 106.5 <= 107) -> closes runner with CLOSE_BE!
      activeCandles = [
        ...activeCandles.slice(0, 14),
        {
          time: 1_700_000_000 + 14 * 3600,
          open: 108.1,
          high: 108.2,
          low: 106.5,
          close: 106.8,
          volume: 600,
        },
        {
          time: 1_700_000_000 + 15 * 3600,
          open: 106.8,
          high: 107.0,
          low: 106.6,
          close: 106.9,
          volume: 400,
        },
      ];
      const beLogs = await engine.evaluateOnce(1_700_057_200_000);
      expect(beLogs).toHaveLength(1);
      expect(beLogs[0]!.action).toBe('CLOSE_BE');
      expect(store.getBot('bot-pro-live')?.openPosition).toBeNull();
    } finally {
      store.close();
    }
  });

  it('closes open live position via CLOSE_SIGNAL when custom exit signal fires in profit', async () => {
    const store = new SqliteStore({ dbPath: ':memory:', seedDefaults: false });
    try {
      store.upsertUserScript({
        id: 'test-div-exit',
        name: 'Test Div Exit',
        pane: 'separate',
        inputs: [],
        code: `export function compute(ctx) {
  const signalLong = new Array(ctx.length).fill(false);
  const signalShort = new Array(ctx.length).fill(false);
  const bearishDiv = new Array(ctx.length).fill(false);
  if (ctx.length > 2) bearishDiv[ctx.length - 1] = true;
  return { pane: 'separate', plots: [], signals: { signalLong, signalShort, bearishDiv } };
}`,
        enabled: true,
        createdAt: 1,
        updatedAt: 1,
        deletedAt: null,
      });

      const candles: Candle[] = [
        { time: 1_700_000_000, open: 100, high: 101, low: 99, close: 100, volume: 100 },
        { time: 1_700_003_600, open: 100, high: 104, low: 100, close: 103, volume: 100 },
        { time: 1_700_007_200, open: 103, high: 106, low: 103, close: 105, volume: 100 }, // closed bar -> bearishDiv!
        { time: 1_700_010_800, open: 105, high: 106, low: 104, close: 105, volume: 100 }, // live bar open = 105 > entry 100
      ];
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

      store.upsertBot(
        createDefaultBotStrategy({
          id: 'bot-div-exit-live',
          name: 'Div Exit Live',
          symbol: 'BTCUSDT',
          timeframe: '1h',
          indicatorId: 'test-div-exit',
          longSignalKey: 'signalLong',
          shortSignalKey: 'signalShort',
          longExitSignalKey: 'bearishDiv',
          exitSignalOnlyInProfit: true,
          takeProfitPct: 0,
          stopLossPct: 5,
          enabled: true,
          paperEnabled: true,
          alertAction: { enabled: false, soundEnabled: false },
          openPosition: {
            side: 'long',
            entryTime: 1_700_000_000,
            entryPrice: 100,
            quantity: 1,
            tpPrice: 0,
            slPrice: 95,
          },
        })
      );

      const engine = new BotEngine({ store, marketService: mockMarketService });
      const logs = await engine.evaluateOnce(1_700_011_000_000);
      expect(logs).toHaveLength(1);
      expect(logs[0]!.action).toBe('CLOSE_SIGNAL');
      expect(logs[0]!.pnl).toBeCloseTo(5, 4);
      expect(store.getBot('bot-div-exit-live')?.openPosition).toBeNull();
    } finally {
      store.close();
    }
  });

  it('opens and tracks parallel open positions in live BotEngine pyramiding mode until each hits TP or SL', async () => {
    const store = new SqliteStore({ dbPath: ':memory:', seedDefaults: false });
    try {
      // Bar 3 fires Long, Bar 4 fires Short while Long is still open
      store.upsertUserScript(makeMockSignalScript(3, 4));
      let candles: Candle[] = [
        { time: 1_700_000_000, open: 100, high: 101, low: 99, close: 100, volume: 100 },
        { time: 1_700_003_600, open: 100, high: 101, low: 99, close: 100, volume: 100 },
        { time: 1_700_007_200, open: 100, high: 101, low: 99, close: 100, volume: 100 },
        { time: 1_700_010_800, open: 100, high: 101, low: 99, close: 100, volume: 100 },
        { time: 1_700_014_400, open: 100, high: 101, low: 99, close: 100, volume: 100 },
      ];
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

      store.upsertBot(
        createDefaultBotStrategy({
          id: 'bot-parallel-live',
          name: 'Parallel Live 10/10',
          symbol: 'BTCUSDT',
          timeframe: '1h',
          indicatorId: 'test-bot-signal',
          longSignalKey: 'signalLong',
          shortSignalKey: 'signalShort',
          positionMode: 'pyramiding',
          maxConcurrentPositions: 10,
          takeProfitPct: 10,
          stopLossPct: 10,
          tpSlMode: 'price',
          positionSizePct: 10,
          leverage: 1,
          enabled: true,
          paperEnabled: true,
          alertAction: { enabled: false, soundEnabled: false },
        })
      );

      const engine = new BotEngine({ store, marketService: mockMarketService });

      // Closed bar 3 -> opens Long #1 at bar 4 open (100)
      const logs1 = await engine.evaluateOnce(1_700_015_000_000);
      expect(logs1).toHaveLength(1);
      expect(logs1[0]!.action).toBe('OPEN_LONG');
      expect(store.getBot('bot-parallel-live')?.openPositions).toHaveLength(1);

      // Bar 4 closes (fires Short) while Long #1 hasn't hit TP/SL -> opens Short #2 IN PARALLEL
      candles = [
        ...candles,
        { time: 1_700_018_000, open: 102, high: 103, low: 101, close: 102, volume: 100 },
      ];
      const logs2 = await engine.evaluateOnce(1_700_018_600_000);
      expect(logs2).toHaveLength(1);
      expect(logs2[0]!.action).toBe('OPEN_SHORT');
      const botAfter2 = store.getBot('bot-parallel-live')!;
      expect(botAfter2.openPositions).toHaveLength(2);
      expect(botAfter2.openPositions?.map((p) => p.side)).toEqual(['long', 'short']);

      // Bar 5 rallies to 113 -> Long #1 hits TP (110) and Short #2 hits SL (112.2), closing both!
      candles = [
        ...candles.slice(0, 5),
        { time: 1_700_018_000, open: 102, high: 113, low: 101, close: 112.5, volume: 200 },
        { time: 1_700_021_600, open: 112.5, high: 113, low: 112, close: 112.5, volume: 100 },
      ];
      const logs3 = await engine.evaluateOnce(1_700_022_000_000);
      expect(logs3.map((l) => l.action).sort()).toEqual(['CLOSE_SL', 'CLOSE_TP']);
      expect(store.getBot('bot-parallel-live')?.openPositions).toHaveLength(0);
      expect(store.getBot('bot-parallel-live')?.openPosition).toBeNull();
    } finally {
      store.close();
    }
  });
});
