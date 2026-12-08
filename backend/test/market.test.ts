import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  FOUR_HOURS_SEC,
  TWO_WEEKS_SEC,
  validateCandleIntegrity,
  type Candle,
  type MarketWsServerMessage,
} from '@candletracker/shared';
import { BinanceAdapter, type BinanceRawKline } from '../src/market/binanceAdapter.js';
import { MarketUpstreamError } from '../src/market/errors.js';
import {
  HIGHER_TF_CACHE_TTL_MS,
  INTRADAY_CACHE_TTL_MS,
  MarketCache,
  getCandlesCacheTtlMs,
} from '../src/market/marketCache.js';
import { MarketService, type MinimalWebSocketLike } from '../src/market/marketService.js';
import { YahooAdapter } from '../src/market/yahooAdapter.js';
import { buildServer } from '../src/server.js';

function makeKline(openTimeMs: number, price: number): BinanceRawKline {
  return [
    openTimeMs,
    String(price),
    String(price + 5),
    String(price - 5),
    String(price + 2),
    '125.5',
    openTimeMs + 3_599_999,
    '1000',
    10,
    '60',
    '500',
    '0',
  ];
}

class MockUpstreamWs implements MinimalWebSocketLike {
  readyState = 0;
  closed = false;
  private listeners = new Map<string, Array<(ev: unknown) => void>>();

  constructor(readonly url: string) {}

  addEventListener(
    type: 'open' | 'close' | 'error' | 'message',
    listener: (ev: unknown) => void
  ): void {
    const arr = this.listeners.get(type) ?? [];
    arr.push(listener);
    this.listeners.set(type, arr);
  }

  emit(type: 'open' | 'close' | 'error' | 'message', ev: unknown = {}): void {
    if (type === 'open') this.readyState = 1;
    if (type === 'close') this.readyState = 3;
    for (const cb of this.listeners.get(type) ?? []) {
      cb(ev);
    }
  }

  close(): void {
    this.closed = true;
    this.readyState = 3;
    this.emit('close', {});
  }
}

describe('BinanceAdapter (deterministic mocks)', () => {
  it('paginates backwards with endTime up to 3000 candles and deduplicates page boundaries', async () => {
    const stepMs = 3_600_000;
    const latestMs = 1_795_500_000_000;
    const allKlines: BinanceRawKline[] = [];
    for (let i = 2999; i >= 0; i -= 1) {
      allKlines.push(makeKline(latestMs - i * stepMs, 60000 + (i % 50)));
    }
    const requestedUrls: string[] = [];

    const mockFetch: typeof fetch = async (input) => {
      const url = new URL(String(input));
      requestedUrls.push(url.toString());
      const limit = Number(url.searchParams.get('limit') ?? '1000');
      const endTimeParam = url.searchParams.get('endTime');
      const endMs = endTimeParam ? Number(endTimeParam) : Number.POSITIVE_INFINITY;

      const eligible = allKlines.filter((k) => k[0] <= endMs);
      const batch = eligible.slice(Math.max(0, eligible.length - limit));

      return new Response(JSON.stringify(batch), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    };

    const adapter = new BinanceAdapter({ fetchImpl: mockFetch });
    const res = await adapter.getCandles({
      symbol: 'BTCUSDT',
      timeframe: '1h',
      limit: 2500,
    });

    expect(requestedUrls).toHaveLength(3);
    expect(new URL(requestedUrls[0]!).searchParams.get('limit')).toBe('1000');
    expect(new URL(requestedUrls[1]!).searchParams.get('endTime')).toBeTruthy();
    expect(new URL(requestedUrls[2]!).searchParams.get('limit')).toBe('500');
    expect(res.candles).toHaveLength(2500);
    expect(validateCandleIntegrity(res.candles)).toEqual({
      valid: true,
      count: 2500,
      errors: [],
    });
  });

  it('falls back to data-api.binance.vision mirror on upstream failure and aggregates 1W -> 2W', async () => {
    const mon0 = Date.UTC(2026, 10, 9, 0, 0, 0); // Monday 2026-11-09
    const mon1 = Date.UTC(2026, 10, 16, 0, 0, 0);
    const mon2 = Date.UTC(2026, 10, 23, 0, 0, 0);
    const mon3 = Date.UTC(2026, 10, 30, 0, 0, 0);
    const seenHosts: string[] = [];

    const mockFetch: typeof fetch = async (input) => {
      const url = new URL(String(input));
      seenHosts.push(url.origin);
      if (url.origin === 'https://api.binance.com') {
        return new Response('rate limit', { status: 429 });
      }
      const klines: BinanceRawKline[] = [
        makeKline(mon0, 50000),
        makeKline(mon1, 51000),
        makeKline(mon2, 52000),
        makeKline(mon3, 53000),
      ];
      return new Response(JSON.stringify(klines), { status: 200 });
    };

    const adapter = new BinanceAdapter({ fetchImpl: mockFetch });
    const res = await adapter.getCandles({
      symbol: 'BTCUSDT',
      timeframe: '2W',
      limit: 100,
    });

    expect(seenHosts).toEqual([
      'https://api.binance.com',
      'https://data-api.binance.vision',
    ]);
    expect(res.aggregatedFrom).toBe('1W');
    expect(res.candles).toHaveLength(2);
    expect(res.candles[1]!.time - res.candles[0]!.time).toBe(TWO_WEEKS_SEC);
    expect(validateCandleIntegrity(res.candles).valid).toBe(true);
  });

  it('caches Binance spot exchangeInfo catalog and prioritizes USDT pairs in search', async () => {
    let exchangeInfoCalls = 0;
    const mockFetch: typeof fetch = async () => {
      exchangeInfoCalls += 1;
      return new Response(
        JSON.stringify({
          symbols: [
            {
              symbol: 'ETHBTC',
              status: 'TRADING',
              baseAsset: 'ETH',
              quoteAsset: 'BTC',
              isSpotTradingAllowed: true,
              filters: [{ filterType: 'PRICE_FILTER', tickSize: '0.00001000' }],
            },
            {
              symbol: 'ETHUSDT',
              status: 'TRADING',
              baseAsset: 'ETH',
              quoteAsset: 'USDT',
              isSpotTradingAllowed: true,
              filters: [{ filterType: 'PRICE_FILTER', tickSize: '0.01000000' }],
            },
            {
              symbol: 'ETHOLD',
              status: 'BREAK',
              baseAsset: 'ETH',
              quoteAsset: 'USDT',
              isSpotTradingAllowed: true,
            },
          ],
        }),
        { status: 200 }
      );
    };

    const adapter = new BinanceAdapter({ fetchImpl: mockFetch });
    const first = await adapter.searchSymbols('ETH');
    const second = await adapter.searchSymbols('ETHBTC');

    expect(exchangeInfoCalls).toBe(1);
    expect(first.map((r) => r.symbol)).toEqual(['ETHUSDT', 'ETHBTC']);
    expect(first[0]?.pricePrecision).toBe(2);
    expect(second[0]?.symbol).toBe('ETHBTC');
  });
});

describe('YahooAdapter (deterministic mocks)', () => {
  it('filters null market-closed gaps without fabricating bars and aggregates 1h -> 4h', async () => {
    const t0 = Math.floor(Date.UTC(2026, 10, 24, 0, 0, 0) / 1000);
    const seenUrls: string[] = [];

    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      seenUrls.push(url);
      if (url.startsWith('https://query1.finance.yahoo.com')) {
        return new Response('upstream error', { status: 503 });
      }
      return new Response(
        JSON.stringify({
          chart: {
            result: [
              {
                meta: { symbol: 'GC=F', dataGranularity: '1h' },
                timestamp: [t0, t0 + 3600, t0 + 7200, t0 + 14400],
                indicators: {
                  quote: [
                    {
                      open: [3500, null, 3520, 3530],
                      high: [3510, null, 3540, 3550],
                      low: [3490, null, 3515, 3525],
                      close: [3505, null, 3535, 3545],
                      volume: [100, null, 200, null],
                    },
                  ],
                },
              },
            ],
            error: null,
          },
        }),
        { status: 200 }
      );
    };

    const adapter = new YahooAdapter({ fetchImpl: mockFetch });
    const res = await adapter.getCandles({
      symbol: 'GOLD',
      timeframe: '4h',
      limit: 100,
    });

    expect(seenUrls[0]).toContain('GC%3DF');
    expect(seenUrls[0]).toContain('interval=1h');
    expect(seenUrls[1]).toContain('query2.finance.yahoo.com');
    expect(res.symbol).toBe('GOLD');
    expect(res.upstreamSymbol).toBe('GC=F');
    expect(res.aggregatedFrom).toBe('1h');
    expect(res.candles).toEqual<Candle[]>([
      { time: t0, open: 3500, high: 3540, low: 3490, close: 3535, volume: 300 },
      { time: t0 + FOUR_HOURS_SEC, open: 3530, high: 3550, low: 3525, close: 3545, volume: 0 },
    ]);
    expect(validateCandleIntegrity(res.candles).valid).toBe(true);
  });

  it('coalesces Yahoo unaligned live regularMarketTime trailing ticks into the active period bar', async () => {
    const monPrev = Math.floor(Date.UTC(2026, 10, 30, 5, 0, 0) / 1000);
    const monCurr = Math.floor(Date.UTC(2026, 11, 7, 5, 0, 0) / 1000);
    const tueLiveTick = Math.floor(Date.UTC(2026, 11, 8, 18, 40, 15) / 1000);

    const mockFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          chart: {
            result: [
              {
                meta: { symbol: 'NQ=F', dataGranularity: '1wk' },
                timestamp: [monPrev, monCurr, tueLiveTick],
                indicators: {
                  quote: [
                    {
                      open: [25900, 26525, 26647],
                      high: [26550, 26742.5, 26655],
                      low: [25800, 26411.75, 26640],
                      close: [26520, 26647, 26650],
                      volume: [1200000, 450000, 1200],
                    },
                  ],
                },
              },
            ],
            error: null,
          },
        }),
        { status: 200 }
      );

    const adapter = new YahooAdapter({ fetchImpl: mockFetch });
    const res = await adapter.getCandles({
      symbol: 'NQ=F',
      timeframe: '1W',
      limit: 50,
    });

    expect(res.candles).toHaveLength(2);
    expect(res.candles[1]).toEqual<Candle>({
      time: monCurr,
      open: 26525,
      high: 26742.5,
      low: 26411.75,
      close: 26650,
      volume: 450000,
    });
    expect(validateCandleIntegrity(res.candles).valid).toBe(true);
  });

  it('normalizes Yahoo search categories (INDEX/FUTURE) and excludes CRYPTOCURRENCY', async () => {
    const mockFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          quotes: [
            { symbol: 'BTC-USD', shortname: 'Bitcoin USD', quoteType: 'CRYPTOCURRENCY' },
            { symbol: '^IXIC', shortname: 'NASDAQ Composite', quoteType: 'INDEX', exchDisp: 'NASDAQ' },
            { symbol: 'SI=F', shortname: 'Silver Futures', quoteType: 'FUTURE', exchDisp: 'COMEX' },
            { symbol: 'NQ=F', shortname: 'Nasdaq 100 Futures', quoteType: 'FUTURE', exchDisp: 'CME' },
          ],
        }),
        { status: 200 }
      );

    const adapter = new YahooAdapter({ fetchImpl: mockFetch });
    const results = await adapter.searchSymbols('NASDAQ');

    expect(results.some((r) => r.upstreamSymbol === 'BTC-USD')).toBe(false);
    const ixic = results.find((r) => r.upstreamSymbol === '^IXIC');
    const silver = results.find((r) => r.upstreamSymbol === 'SI=F');
    const nq = results.find((r) => r.upstreamSymbol === 'NQ=F');
    expect(ixic?.category).toBe('index');
    expect(silver?.category).toBe('commodity');
    expect(nq?.category).toBe('index');
  });

  it('throws 504 UPSTREAM_TIMEOUT on fetch timeout', async () => {
    const mockFetch: typeof fetch = async (_input, init) => {
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const err = new Error('The operation was aborted');
          err.name = 'AbortError';
          reject(err);
        });
      });
    };

    const adapter = new YahooAdapter({
      fetchImpl: mockFetch,
      hosts: ['https://query1.finance.yahoo.com'],
      timeoutMs: 25,
    });

    await expect(
      adapter.getCandles({ symbol: 'SP500', timeframe: '1D' })
    ).rejects.toMatchObject({
      statusCode: 504,
      code: 'UPSTREAM_TIMEOUT',
      provider: 'yahoo',
    });
  });
});

describe('MarketCache, MarketService & Fastify Routes (/api/markets/*, /ws/markets)', () => {
  const appsToClose: Array<{ close: () => Promise<void> }> = [];

  afterEach(async () => {
    while (appsToClose.length > 0) {
      await appsToClose.pop()!.close();
    }
    vi.restoreAllMocks();
  });

  it('enforces differentiated TTLs and coalesces concurrent in-flight candle requests', async () => {
    expect(getCandlesCacheTtlMs('15m')).toBe(INTRADAY_CACHE_TTL_MS);
    expect(getCandlesCacheTtlMs('4h')).toBe(INTRADAY_CACHE_TTL_MS);
    expect(getCandlesCacheTtlMs('1D')).toBe(HIGHER_TF_CACHE_TTL_MS);
    expect(getCandlesCacheTtlMs('2W')).toBe(HIGHER_TF_CACHE_TTL_MS);

    let nowMs = 1_000_000;
    const cache = new MarketCache({ now: () => nowMs });
    let yahooCalls = 0;

    const mockYahooFetch: typeof fetch = async () => {
      yahooCalls += 1;
      await new Promise((r) => setTimeout(r, 20));
      return new Response(
        JSON.stringify({
          chart: {
            result: [
              {
                meta: { symbol: 'CL=F' },
                timestamp: [1795536000],
                indicators: {
                  quote: [
                    {
                      open: [80],
                      high: [82],
                      low: [79],
                      close: [81],
                      volume: [1000],
                    },
                  ],
                },
              },
            ],
            error: null,
          },
        }),
        { status: 200 }
      );
    };

    const service = new MarketService({
      cache,
      yahooAdapter: new YahooAdapter({ fetchImpl: mockYahooFetch }),
    });

    // 8 concurrent requests must coalesce to 1 upstream call
    const concurrent = await Promise.all(
      Array.from({ length: 8 }, () =>
        service.getCandles({ symbol: 'USOIL', timeframe: '15m', limit: 100 })
      )
    );
    expect(yahooCalls).toBe(1);
    expect(concurrent.every((r) => r.candles.length === 1)).toBe(true);

    // Within 15s TTL -> cached hit
    nowMs += 10_000;
    const hit = await service.getCandles({ symbol: 'USOIL', timeframe: '15m', limit: 100 });
    expect(hit.cached).toBe(true);
    expect(yahooCalls).toBe(1);

    // After 15s TTL expires -> fresh fetch
    nowMs += 6_000;
    const miss = await service.getCandles({ symbol: 'USOIL', timeframe: '15m', limit: 100 });
    expect(miss.cached).toBe(false);
    expect(yahooCalls).toBe(2);

    service.close();
  });

  it('serves /api/markets/candles, degrades gracefully in /api/markets/search, and relays /ws/markets', async () => {
    const createdSockets: MockUpstreamWs[] = [];
    const mockBinanceFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes('/exchangeInfo')) {
        return new Response(
          JSON.stringify({
            symbols: [
              {
                symbol: 'ETHUSDT',
                status: 'TRADING',
                baseAsset: 'ETH',
                quoteAsset: 'USDT',
                isSpotTradingAllowed: true,
              },
            ],
          }),
          { status: 200 }
        );
      }
      return new Response(
        JSON.stringify([makeKline(Date.UTC(2026, 10, 23, 0, 0, 0), 60000)]),
        { status: 200 }
      );
    };

    const mockYahooFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes('/v1/finance/search')) {
        return new Response('Yahoo search down', { status: 502 });
      }
      return new Response(
        JSON.stringify({
          chart: {
            result: [
              {
                meta: { symbol: 'GC=F' },
                timestamp: [1795543200],
                indicators: {
                  quote: [
                    { open: [3560], high: [3570], low: [3550], close: [3565], volume: [500] },
                  ],
                },
              },
            ],
            error: null,
          },
        }),
        { status: 200 }
      );
    };

    const marketService = new MarketService({
      binanceAdapter: new BinanceAdapter({ fetchImpl: mockBinanceFetch }),
      yahooAdapter: new YahooAdapter({ fetchImpl: mockYahooFetch }),
      wsFactory: (url) => {
        const ws = new MockUpstreamWs(url);
        createdSockets.push(ws);
        return ws;
      },
      yahooIntradayPollMs: 60_000,
    });

    const app = await buildServer({
      dbPath: ':memory:',
      marketService,
    });
    appsToClose.push(app);

    // Validation check
    const badRes = await app.inject({
      method: 'GET',
      url: '/api/markets/candles?symbol=BTCUSDT&timeframe=2h',
    });
    expect(badRes.statusCode).toBe(400);

    // Valid candle check
    const goldRes = await app.inject({
      method: 'GET',
      url: '/api/markets/candles?symbol=GOLD&timeframe=1h&limit=50',
    });
    expect(goldRes.statusCode).toBe(200);
    const goldBody = goldRes.json();
    expect(goldBody.upstreamSymbol).toBe('GC=F');
    expect(goldBody.candles).toHaveLength(1);

    // Partial degradation in search (Yahoo fails, Binance succeeds)
    const searchRes = await app.inject({
      method: 'GET',
      url: '/api/markets/search?q=ETH',
    });
    expect(searchRes.statusCode).toBe(200);
    expect(searchRes.headers['x-candletracker-degraded-providers']).toBe('yahoo');
    const searchBody = searchRes.json();
    expect(searchBody.some((r: { symbol: string }) => r.symbol === 'ETHUSDT')).toBe(true);

    // Both providers fail on unknown symbol -> 503
    const brokenService = new MarketService({
      binanceAdapter: new BinanceAdapter({
        fetchImpl: async () => new Response('down', { status: 503 }),
        baseUrls: ['https://api.binance.com'],
      }),
      yahooAdapter: new YahooAdapter({
        fetchImpl: async () => new Response('down', { status: 503 }),
        hosts: ['https://query1.finance.yahoo.com'],
      }),
    });
    await expect(brokenService.searchSymbols('UNKNOWNSYM')).rejects.toBeInstanceOf(
      MarketUpstreamError
    );
    brokenService.close();

    // WebSocket /ws/markets test via injectWS
    const clientWs = await app.injectWS('/ws/markets');
    const received: MarketWsServerMessage[] = [];
    clientWs.on('message', (data: Buffer) => {
      received.push(JSON.parse(data.toString('utf8')) as MarketWsServerMessage);
    });

    clientWs.send(JSON.stringify({ type: 'ping' }));
    clientWs.send(
      JSON.stringify({ type: 'subscribe', symbol: 'GOLD', timeframe: '1h' })
    );
    clientWs.send(
      JSON.stringify({ type: 'subscribe', symbol: 'BTCUSDT', timeframe: '2W' })
    );

    await vi.waitFor(() => {
      expect(received.some((m) => m.type === 'pong')).toBe(true);
      expect(
        received.filter((m) => m.type === 'subscribed')
      ).toHaveLength(2);
      expect(
        received.some((m) => m.type === 'candle' && m.symbol === 'GOLD')
      ).toBe(true);
      expect(createdSockets.length).toBe(1);
    });

    // Simulate live Binance 1w kline frame feeding 2W aggregation on /ws/markets
    const upstreamWs = createdSockets[0]!;
    upstreamWs.emit('open');
    upstreamWs.emit('message', {
      data: JSON.stringify({
        e: 'kline',
        k: {
          t: Date.UTC(2026, 10, 30, 0, 0, 0),
          o: '60002',
          h: '61500',
          l: '59900',
          c: '61200',
          v: '250',
          x: false,
        },
      }),
    });

    await vi.waitFor(() => {
      const btcMsg = received.find(
        (m): m is Extract<MarketWsServerMessage, { type: 'candle' }> =>
          m.type === 'candle' && m.symbol === 'BTCUSDT'
      );
      expect(btcMsg).toBeDefined();
      expect(btcMsg!.timeframe).toBe('2W');
      // Week 2026-11-23 + Week 2026-11-30 merge into bucket 2026-11-23
      expect(btcMsg!.candle.time).toBe(Date.UTC(2026, 10, 23, 0, 0, 0) / 1000);
      expect(btcMsg!.candle.open).toBe(60000);
      expect(btcMsg!.candle.close).toBe(61200);
    });

    clientWs.close();
  });
});
