import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  TWO_WEEKS_SEC,
  type Candle,
  type MarketWsServerMessage,
} from '@candletracker/shared';
import {
  BinanceWsClient,
  computeReconnectDelayMs,
  type WsLike,
} from '../src/market/binanceWsClient';
import {
  MarketDataClient,
  MarketRequestError,
  createDebouncedSymbolSearch,
} from '../src/market/marketDataClient';

class FakeWebSocket implements WsLike {
  readyState = 0;
  sent: string[] = [];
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

  send(data: string): void {
    this.sent.push(data);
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
    this.emit('close');
  }
}

describe('BinanceWsClient (reconnect, mirror fallback, backfill & 2W live aggregation)', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('reconnects with exponential backoff + jitter, rotates mirrors, and runs REST backfill', async () => {
    vi.useFakeTimers();

    expect(computeReconnectDelayMs(1, 1000, 30_000, () => 0.5)).toBe(1000);
    expect(computeReconnectDelayMs(3, 1000, 30_000, () => 0.5)).toBe(4000);
    expect(computeReconnectDelayMs(10, 1000, 30_000, () => 0.5)).toBe(30_000);

    const sockets: FakeWebSocket[] = [];
    const backfillUrls: string[] = [];
    const received: Array<{ candle: Candle; isClosed: boolean; isBackfill: boolean }> = [];

    const mockFetch: typeof fetch = async (input) => {
      backfillUrls.push(String(input));
      return new Response(
        JSON.stringify({
          symbol: 'BTCUSDT',
          upstreamSymbol: 'BTCUSDT',
          provider: 'binance',
          timeframe: '4h',
          candles: [
            { time: 1700000000, open: 35000, high: 35500, low: 34800, close: 35200, volume: 10 },
            { time: 1700014400, open: 35200, high: 35600, low: 35100, close: 35400, volume: 12 },
          ],
          fetchedAt: Date.now(),
        }),
        { status: 200 }
      );
    };

    const client = new BinanceWsClient({
      symbol: 'BTCUSDT',
      timeframe: '4h',
      wsFactory: (url) => {
        const ws = new FakeWebSocket(url);
        sockets.push(ws);
        return ws;
      },
      fetchImpl: mockFetch,
      baseReconnectDelayMs: 1000,
      randomFn: () => 0.5,
      onCandle: (candle, meta) => {
        received.push({ candle, ...meta });
      },
    });

    client.start();
    expect(sockets).toHaveLength(1);
    expect(sockets[0]!.url).toBe('wss://stream.binance.com:9443/ws/btcusdt@kline_4h');

    // Connect & receive live tick
    sockets[0]!.emit('open');
    sockets[0]!.emit('message', {
      data: JSON.stringify({
        e: 'kline',
        k: {
          t: 1700000000_000,
          o: '35000',
          h: '35250',
          l: '34950',
          c: '35100',
          v: '8',
          x: false,
        },
      }),
    });
    expect(received).toHaveLength(1);
    expect(received[0]!.isBackfill).toBe(false);

    // Drop connection -> schedules reconnect after 1000ms
    sockets[0]!.emit('close');
    expect(client.getStatus()).toBe('reconnecting');
    await vi.advanceTimersByTimeAsync(1000);
    expect(sockets).toHaveLength(2);

    // Second attempt fails before opening -> rotates to fallback mirror & backs off 2000ms
    sockets[1]!.emit('error');
    await vi.advanceTimersByTimeAsync(2000);
    expect(sockets).toHaveLength(3);
    expect(sockets[2]!.url).toBe('wss://data-stream.binance.vision/ws/btcusdt@kline_4h');

    // Reconnect succeeds -> triggers REST backfill
    sockets[2]!.emit('open');
    await vi.advanceTimersByTimeAsync(10);

    expect(backfillUrls).toHaveLength(1);
    expect(backfillUrls[0]).toContain('/api/markets/candles');
    expect(received.filter((r) => r.isBackfill)).toHaveLength(2);

    client.close();
    expect(client.getStatus()).toBe('closed');
  });

  it('subscribes to 1w stream for 2W timeframe and aggregates live ticks consistently', () => {
    const monNov09 = Math.floor(Date.UTC(2026, 10, 9, 0, 0, 0) / 1000);
    const monNov16 = Math.floor(Date.UTC(2026, 10, 16, 0, 0, 0) / 1000);
    const sockets: FakeWebSocket[] = [];
    const emitted: Candle[] = [];

    const client = new BinanceWsClient({
      symbol: 'BTCUSDT',
      timeframe: '2W',
      seedWeeklyCandles: [
        { time: monNov09, open: 50000, high: 52000, low: 49500, close: 51500, volume: 100 },
      ],
      wsFactory: (url) => {
        const ws = new FakeWebSocket(url);
        sockets.push(ws);
        return ws;
      },
      onCandle: (candle) => emitted.push(candle),
    });

    client.start();
    expect(sockets[0]!.url).toContain('@kline_1w');

    sockets[0]!.emit('open');
    // Week 2 live tick in same 2W bucket (monNov09)
    sockets[0]!.emit('message', {
      data: JSON.stringify({
        e: 'kline',
        k: {
          t: monNov16 * 1000,
          o: '51500',
          h: '54000',
          l: '51000',
          c: '53200',
          v: '60',
          x: false,
        },
      }),
    });

    expect(emitted).toHaveLength(1);
    expect(emitted[0]).toEqual({
      time: monNov09,
      open: 50000,
      high: 54000,
      low: 49500,
      close: 53200,
      volume: 160,
    });

    // Next 2W block opens on Nov 23
    const monNov23 = monNov09 + TWO_WEEKS_SEC;
    sockets[0]!.emit('message', {
      data: JSON.stringify({
        e: 'kline',
        k: {
          t: monNov23 * 1000,
          o: '53200',
          h: '53900',
          l: '52800',
          c: '53600',
          v: '25',
          x: false,
        },
      }),
    });

    expect(emitted).toHaveLength(2);
    expect(emitted[1]!.time).toBe(monNov23);
    client.close();
  });
});

describe('MarketDataClient (unified historical REST, search cancellation & live streams)', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('loads sanitized historical candles and cancels superseded searches via AbortController', async () => {
    const abortedSignals: boolean[] = [];

    const mockFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.includes('/api/markets/candles')) {
        return new Response(
          JSON.stringify({
            symbol: 'GOLD',
            upstreamSymbol: 'GC=F',
            provider: 'yahoo',
            timeframe: '1D',
            candles: [
              { time: 1700086400, open: 2010, high: 2020, low: 2005, close: 2015, volume: 10 },
              { time: 1700000000, open: 2000, high: 2015, low: 1995, close: 2010, volume: 12 },
            ],
            fetchedAt: Date.now(),
          }),
          { status: 200 }
        );
      }

      const parsedUrl = new URL(url, 'http://localhost');
      if (parsedUrl.searchParams.get('q') === 'GOL') {
        return new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            abortedSignals.push(true);
            const err = new Error('Aborted');
            err.name = 'AbortError';
            reject(err);
          });
        });
      }

      return new Response(
        JSON.stringify([
          {
            symbol: 'GOLD',
            displayName: 'Gold Futures',
            provider: 'yahoo',
            upstreamSymbol: 'GC=F',
            category: 'commodity',
          },
        ]),
        { status: 200 }
      );
    };

    const client = new MarketDataClient({
      apiBaseUrl: 'http://localhost:3001',
      fetchImpl: mockFetch,
    });

    const hist = await client.loadHistoricalCandles('GOLD', '1D', 500);
    expect(hist.candles.map((c) => c.time)).toEqual([1700000000, 1700086400]);

    // Trigger first search then immediately supersede it
    const p1 = client.searchSymbols('GOL');
    const p2 = client.searchSymbols('GOLD');
    await expect(p1).rejects.toMatchObject({ name: 'AbortError' });
    const res2 = await p2;
    expect(abortedSignals).toEqual([true]);
    expect(res2[0]?.symbol).toBe('GOLD');

    // Error propagation check
    const errorClient = new MarketDataClient({
      fetchImpl: async () =>
        new Response(
          JSON.stringify({ error: 'Symbol not found', code: 'SYMBOL_NOT_FOUND' }),
          { status: 404 }
        ),
    });
    await expect(
      errorClient.loadHistoricalCandles('BADSYM', '1D')
    ).rejects.toBeInstanceOf(MarketRequestError);
  });

  it('debounces symbol searches cleanly', async () => {
    vi.useFakeTimers();
    const queries: string[] = [];
    const client = new MarketDataClient({
      fetchImpl: async (input) => {
        const u = new URL(String(input), 'http://localhost');
        queries.push(u.searchParams.get('q') ?? '');
        return new Response(JSON.stringify([]), { status: 200 });
      },
    });

    const debounced = createDebouncedSymbolSearch(client, 250);
    const p1 = debounced.search('E');
    const p2 = debounced.search('ET');
    const p3 = debounced.search('ETH');

    await expect(p1).rejects.toMatchObject({ name: 'AbortError' });
    await expect(p2).rejects.toMatchObject({ name: 'AbortError' });

    await vi.advanceTimersByTimeAsync(250);
    await p3;
    expect(queries).toEqual(['ETH']);
  });

  it('falls back from direct Binance WS to backend /ws/markets and handles Yahoo WS + polling fallback', async () => {
    vi.useFakeTimers();
    const sockets: FakeWebSocket[] = [];
    const received: Array<{ candle: Candle; source: string }> = [];

    const mockFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          symbol: 'SP500',
          upstreamSymbol: '^GSPC',
          provider: 'yahoo',
          timeframe: '15m',
          candles: [
            { time: 1795545000, open: 7200, high: 7210, low: 7185, close: 7195, volume: 1000 },
          ],
          fetchedAt: Date.now(),
        }),
        { status: 200 }
      );

    const client = new MarketDataClient({
      apiBaseUrl: 'http://127.0.0.1:3001',
      wsBaseUrl: 'ws://127.0.0.1:3001',
      fetchImpl: mockFetch,
      wsFactory: (url) => {
        const ws = new FakeWebSocket(url);
        sockets.push(ws);
        return ws;
      },
      maxDirectBinanceWsFailures: 2,
      yahooPollFallbackMs: 5000,
    });

    // 1) Binance falls back to /ws/markets after 2 failed direct WS attempts
    const unsubBtc = client.subscribeLiveCandles('BTCUSDT', '1h', (candle, meta) => {
      received.push({ candle, source: meta.source });
    });
    expect(sockets[0]!.url).toContain('stream.binance.com');
    sockets[0]!.emit('error');
    await vi.advanceTimersByTimeAsync(1500);
    expect(sockets[1]!.url).toContain('data-stream.binance.vision');
    sockets[1]!.emit('error');

    // Should now open backend /ws/markets
    const backendBtcWs = sockets.find((s) => s.url === 'ws://127.0.0.1:3001/ws/markets');
    expect(backendBtcWs).toBeDefined();
    backendBtcWs!.emit('open');
    expect(JSON.parse(backendBtcWs!.sent[0]!)).toMatchObject({
      type: 'subscribe',
      symbol: 'BTCUSDT',
      provider: 'binance',
      timeframe: '1h',
    });
    const wsMsg: MarketWsServerMessage = {
      type: 'candle',
      channel: 'binance:BTCUSDT:1h',
      symbol: 'BTCUSDT',
      upstreamSymbol: 'BTCUSDT',
      provider: 'binance',
      timeframe: '1h',
      candle: { time: 1795543200, open: 59800, high: 59900, low: 59750, close: 59875, volume: 50 },
    };
    backendBtcWs!.emit('message', { data: JSON.stringify(wsMsg) });
    expect(received[0]).toMatchObject({ source: 'backend-ws', candle: { close: 59875 } });
    unsubBtc();

    // 2) Traditional asset (SP500) connects via /ws/markets and falls back to polling if WS drops
    const spReceived: Array<{ candle: Candle; source: string }> = [];
    const unsubSp = client.subscribeLiveCandles('SP500', '15m', (candle, meta) => {
      spReceived.push({ candle, source: meta.source });
    });
    const spWs = sockets[sockets.length - 1]!;
    expect(spWs.url).toBe('ws://127.0.0.1:3001/ws/markets');
    spWs.emit('error'); // drop backend WS -> triggers polling fallback

    await vi.advanceTimersByTimeAsync(10);
    expect(spReceived).toHaveLength(1);
    expect(spReceived[0]!.source).toBe('polling');
    expect(spReceived[0]!.candle.close).toBe(7195);

    unsubSp();
  });
});
