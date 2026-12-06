import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  SUPPORTED_TIMEFRAMES,
  validateCandleIntegrity,
  type MarketCandlesResponse,
  type SymbolSearchResult,
} from '@candletracker/shared';
import { buildServer, type CandleTrackerServerInstance } from '../src/server.js';

describe('Live Market Data Integration (Binance + Yahoo Finance)', () => {
  let app: CandleTrackerServerInstance;

  beforeAll(async () => {
    app = await buildServer({ dbPath: ':memory:' });
  });

  afterAll(async () => {
    await app.close();
  });

  it('loads valid OHLCV candles for BTCUSDT across timeframes including 3000-bar pagination and 2W aggregation', async () => {
    const btc3000Res = await app.inject({
      method: 'GET',
      url: '/api/markets/candles?symbol=BTCUSDT&timeframe=1h&limit=3000',
    });
    expect(btc3000Res.statusCode).toBe(200);
    const btc3000Body = btc3000Res.json() as MarketCandlesResponse;
    expect(btc3000Body.candles).toHaveLength(3000);
    expect(validateCandleIntegrity(btc3000Body.candles)).toEqual({
      valid: true,
      count: 3000,
      errors: [],
    });

    for (const tf of ['15m', '4h', '1D', '2W'] as const) {
      const res = await app.inject({
        method: 'GET',
        url: `/api/markets/candles?symbol=BTCUSDT&timeframe=${tf}&limit=100`,
      });
      expect(res.statusCode).toBe(200);
      const body = res.json() as MarketCandlesResponse;
      expect(body.provider).toBe('binance');
      expect(body.candles.length).toBeGreaterThan(10);
      expect(validateCandleIntegrity(body.candles)).toEqual({
        valid: true,
        count: body.candles.length,
        errors: [],
      });
      if (tf === '2W') {
        expect(body.aggregatedFrom).toBe('1W');
      }
    }
  }, 30_000);

  it('loads valid OHLCV candles for GOLD, USOIL, and SP500 across native and aggregated timeframes', async () => {
    const cases = [
      { symbol: 'GOLD', upstream: 'GC=F', timeframe: '4h', expectedAgg: '1h' },
      { symbol: 'USOIL', upstream: 'CL=F', timeframe: '1D', expectedAgg: undefined },
      { symbol: 'SP500', upstream: '^GSPC', timeframe: '2W', expectedAgg: '1W' },
      { symbol: 'SP500', upstream: '^GSPC', timeframe: '1M', expectedAgg: undefined },
      { symbol: 'GOLD', upstream: 'GC=F', timeframe: '15m', expectedAgg: undefined },
    ] as const;

    for (const c of cases) {
      const res = await app.inject({
        method: 'GET',
        url: `/api/markets/candles?symbol=${c.symbol}&timeframe=${c.timeframe}&limit=500`,
      });
      expect(res.statusCode).toBe(200);
      const body = res.json() as MarketCandlesResponse;
      expect(body.provider).toBe('yahoo');
      expect(body.upstreamSymbol).toBe(c.upstream);
      expect(body.aggregatedFrom).toBe(c.expectedAgg);
      expect(body.candles.length).toBeGreaterThan(10);
      expect(validateCandleIntegrity(body.candles)).toEqual({
        valid: true,
        count: body.candles.length,
        errors: [],
      });
    }
  }, 30_000);

  it('supports all 7 canonical CandleTracker timeframes on BTCUSDT and GOLD', async () => {
    for (const symbol of ['BTCUSDT', 'GOLD']) {
      for (const tf of SUPPORTED_TIMEFRAMES) {
        const res = await app.inject({
          method: 'GET',
          url: `/api/markets/candles?symbol=${symbol}&timeframe=${tf}&limit=50`,
        });
        expect(res.statusCode).toBe(200);
        const body = res.json() as MarketCandlesResponse;
        expect(body.candles.length).toBeGreaterThan(0);
        expect(validateCandleIntegrity(body.candles).valid).toBe(true);
      }
    }
  }, 40_000);

  it('returns coherent unified search results for ETH, NASDAQ, and SILVER', async () => {
    const ethRes = await app.inject({
      method: 'GET',
      url: '/api/markets/search?q=ETH',
    });
    expect(ethRes.statusCode).toBe(200);
    const ethItems = ethRes.json() as SymbolSearchResult[];
    expect(ethItems.some((r) => r.symbol === 'ETHUSDT' && r.provider === 'binance')).toBe(
      true
    );

    const nasdaqRes = await app.inject({
      method: 'GET',
      url: '/api/markets/search?q=NASDAQ',
    });
    expect(nasdaqRes.statusCode).toBe(200);
    const nasdaqItems = nasdaqRes.json() as SymbolSearchResult[];
    expect(
      nasdaqItems.some(
        (r) =>
          r.provider === 'yahoo' &&
          r.category === 'index' &&
          (r.upstreamSymbol === '^IXIC' || r.upstreamSymbol === 'NQ=F')
      )
    ).toBe(true);

    const silverRes = await app.inject({
      method: 'GET',
      url: '/api/markets/search?q=SILVER',
    });
    expect(silverRes.statusCode).toBe(200);
    const silverItems = silverRes.json() as SymbolSearchResult[];
    expect(
      silverItems.some(
        (r) =>
          r.provider === 'yahoo' &&
          r.category === 'commodity' &&
          r.upstreamSymbol === 'SI=F'
      )
    ).toBe(true);
  }, 30_000);
});
