import {
  aggregateCandles,
  getAggregationBucketTime,
  sanitizeCandles,
  type Candle,
  type MarketCandlesResponse,
  type Timeframe,
} from '@candletracker/shared';

export const BINANCE_WS_ENDPOINTS = [
  'wss://stream.binance.com:9443/ws',
  'wss://data-stream.binance.vision/ws',
] as const;

function getDefaultBinanceWsEndpoints(): readonly string[] {
  const override = (import.meta as { env?: Record<string, string | undefined> }).env
    ?.VITE_BINANCE_WS_ENDPOINTS;
  if (override && override.trim().length > 0) {
    const parsed = override
      .split(',')
      .map((entry) => entry.trim())
      .filter(Boolean);
    if (parsed.length > 0) return parsed;
  }
  return BINANCE_WS_ENDPOINTS;
}

export type BinanceWsStatus =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'closed';

export interface WsLike {
  readyState: number;
  close(code?: number, reason?: string): void;
  addEventListener(
    type: 'open' | 'close' | 'error' | 'message',
    listener: (event: unknown) => void
  ): void;
}

export interface BinanceWsClientOptions {
  symbol: string;
  timeframe: Timeframe;
  apiBaseUrl?: string;
  wsEndpoints?: readonly string[];
  wsFactory?: (url: string) => WsLike;
  fetchImpl?: typeof fetch;
  backfillLimit?: number;
  baseReconnectDelayMs?: number;
  maxReconnectDelayMs?: number;
  maxDirectFailuresBeforeFallback?: number;
  randomFn?: () => number;
  seedWeeklyCandles?: readonly Candle[];
  onCandle: (candle: Candle, meta: { isClosed: boolean; isBackfill: boolean }) => void;
  onStatusChange?: (status: BinanceWsStatus) => void;
  onError?: (error: Error) => void;
  onFallbackRequested?: () => void;
}

interface BinanceKlineEvent {
  e?: string;
  k?: {
    t: number;
    T: number;
    s: string;
    i: string;
    o: string;
    h: string;
    l: string;
    c: string;
    v: string;
    x: boolean;
  };
}

export function mapTimeframeToBinanceStreamInterval(timeframe: Timeframe): string {
  switch (timeframe) {
    case '15m':
      return '15m';
    case '1h':
      return '1h';
    case '4h':
      return '4h';
    case '1D':
      return '1d';
    case '1W':
    case '2W':
      return '1w';
    case '1M':
      return '1M';
  }
}

export function computeReconnectDelayMs(
  attempt: number,
  baseDelayMs = 1000,
  maxDelayMs = 30_000,
  randomFn: () => number = Math.random
): number {
  const exponential = Math.min(baseDelayMs * 2 ** Math.max(0, attempt - 1), maxDelayMs);
  // +/- 20% jitter
  const jitterFactor = 0.8 + randomFn() * 0.4;
  return Math.max(100, Math.round(exponential * jitterFactor));
}

export class BinanceWsClient {
  private readonly symbol: string;
  private readonly timeframe: Timeframe;
  private readonly apiBaseUrl: string;
  private readonly wsEndpoints: readonly string[];
  private readonly wsFactory: (url: string) => WsLike;
  private readonly fetchImpl: typeof fetch;
  private readonly backfillLimit: number;
  private readonly baseReconnectDelayMs: number;
  private readonly maxReconnectDelayMs: number;
  private readonly maxDirectFailuresBeforeFallback: number;
  private readonly randomFn: () => number;
  private readonly onCandle: BinanceWsClientOptions['onCandle'];
  private readonly onStatusChange?: BinanceWsClientOptions['onStatusChange'];
  private readonly onError?: BinanceWsClientOptions['onError'];
  private readonly onFallbackRequested?: BinanceWsClientOptions['onFallbackRequested'];

  private ws: WsLike | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private abortController: AbortController | null = null;
  private closed = false;
  private hasConnectedOnce = false;
  private consecutiveFailures = 0;
  private mirrorIndex = 0;
  private status: BinanceWsStatus = 'idle';
  private fallbackTriggered = false;
  private readonly weeklyCandles = new Map<number, Candle>();

  constructor(options: BinanceWsClientOptions) {
    this.symbol = options.symbol.trim().toUpperCase();
    this.timeframe = options.timeframe;
    this.apiBaseUrl = options.apiBaseUrl ?? '';
    this.wsEndpoints = options.wsEndpoints ?? getDefaultBinanceWsEndpoints();
    this.wsFactory =
      options.wsFactory ??
      ((url: string) => new globalThis.WebSocket(url) as unknown as WsLike);
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.backfillLimit = options.backfillLimit ?? 50;
    this.baseReconnectDelayMs = options.baseReconnectDelayMs ?? 1000;
    this.maxReconnectDelayMs = options.maxReconnectDelayMs ?? 30_000;
    this.maxDirectFailuresBeforeFallback =
      options.maxDirectFailuresBeforeFallback ?? 4;
    this.randomFn = options.randomFn ?? Math.random;
    this.onCandle = options.onCandle;
    this.onStatusChange = options.onStatusChange;
    this.onError = options.onError;
    this.onFallbackRequested = options.onFallbackRequested;

    if (options.seedWeeklyCandles) {
      for (const c of sanitizeCandles(options.seedWeeklyCandles)) {
        this.weeklyCandles.set(c.time, c);
      }
    }
  }

  getStatus(): BinanceWsStatus {
    return this.status;
  }

  start(): void {
    if (this.closed) return;
    if (this.timeframe === '2W' && this.weeklyCandles.size === 0) {
      void this.backfillRecentCandles('1W');
    }
    this.connect();
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.setStatus('closed');

    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }

    const activeWs = this.ws;
    this.ws = null;
    if (activeWs) {
      if (activeWs.readyState === 0) {
        // Closing a CONNECTING socket synchronously triggers a noisy browser warning.
        // Defer the clean close frame until handshake completion if it opens.
        activeWs.addEventListener('open', () => {
          try {
            activeWs.close(1000, 'Client closed');
          } catch {
            // Ignore close errors
          }
        });
      } else if (activeWs.readyState === 1) {
        try {
          activeWs.close(1000, 'Client closed');
        } catch {
          // Ignore close errors
        }
      }
    }
  }

  private setStatus(next: BinanceWsStatus): void {
    if (this.status === next) return;
    this.status = next;
    this.onStatusChange?.(next);
  }

  private buildStreamUrl(endpointBase: string): string {
    const interval = mapTimeframeToBinanceStreamInterval(this.timeframe);
    return `${endpointBase}/${this.symbol.toLowerCase()}@kline_${interval}`;
  }

  private connect(): void {
    if (this.closed) return;

    this.setStatus(this.hasConnectedOnce ? 'reconnecting' : 'connecting');
    const endpointBase = this.wsEndpoints[this.mirrorIndex % this.wsEndpoints.length]!;
    const url = this.buildStreamUrl(endpointBase);

    let openedDuringAttempt = false;
    let settled = false;

    const ws = this.wsFactory(url);
    this.ws = ws;

    ws.addEventListener('open', () => {
      if (this.closed || this.ws !== ws) return;
      openedDuringAttempt = true;
      const isReconnect = this.hasConnectedOnce;
      this.hasConnectedOnce = true;
      this.consecutiveFailures = 0;
      this.setStatus('connected');

      if (isReconnect) {
        void this.backfillRecentCandles(this.timeframe);
      }
    });

    ws.addEventListener('message', (event: unknown) => {
      if (this.closed || this.ws !== ws) return;
      this.handleRawMessage(event);
    });

    const handleDisconnect = (err?: Error) => {
      if (settled || this.closed || this.ws !== ws) return;
      settled = true;
      this.ws = null;

      if (err) {
        this.onError?.(err);
      }

      this.consecutiveFailures += 1;
      if (
        !openedDuringAttempt &&
        !this.fallbackTriggered &&
        this.consecutiveFailures >= this.maxDirectFailuresBeforeFallback &&
        this.onFallbackRequested
      ) {
        this.fallbackTriggered = true;
        this.onFallbackRequested();
      }

      // Rotate mirror on connection failure
      if (!openedDuringAttempt) {
        this.mirrorIndex = (this.mirrorIndex + 1) % this.wsEndpoints.length;
      } else {
        this.mirrorIndex = 0;
      }

      this.scheduleReconnect();
    };

    ws.addEventListener('error', () => {
      handleDisconnect(new Error(`Binance WebSocket error on ${url}`));
      try {
        ws.close();
      } catch {
        // Ignore
      }
    });

    ws.addEventListener('close', () => {
      handleDisconnect();
    });
  }

  private scheduleReconnect(): void {
    if (this.closed) return;
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
    }
    this.setStatus('reconnecting');

    const delayMs = computeReconnectDelayMs(
      this.consecutiveFailures,
      this.baseReconnectDelayMs,
      this.maxReconnectDelayMs,
      this.randomFn
    );

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delayMs);
  }

  private handleRawMessage(event: unknown): void {
    try {
      const payloadStr =
        event && typeof event === 'object' && 'data' in event
          ? String((event as { data: unknown }).data)
          : String(event);
      const parsed = JSON.parse(payloadStr) as BinanceKlineEvent;
      const k = parsed.k;
      if (!k) return;

      const [tick] = sanitizeCandles([
        {
          time: k.t,
          open: k.o,
          high: k.h,
          low: k.l,
          close: k.c,
          volume: k.v,
        },
      ]);
      if (!tick) return;

      if (this.timeframe === '2W') {
        const aggregated = this.applyWeeklyTickTo2W(tick);
        if (aggregated) {
          this.onCandle(aggregated, { isClosed: Boolean(k.x), isBackfill: false });
        }
        return;
      }

      this.onCandle(tick, { isClosed: Boolean(k.x), isBackfill: false });
    } catch {
      // Ignore non-JSON or malformed frames
    }
  }

  private applyWeeklyTickTo2W(weeklyTick: Candle): Candle | null {
    this.weeklyCandles.set(weeklyTick.time, weeklyTick);

    if (this.weeklyCandles.size > 12) {
      const keys = Array.from(this.weeklyCandles.keys()).sort((a, b) => a - b);
      for (let i = 0; i < keys.length - 12; i += 1) {
        this.weeklyCandles.delete(keys[i]!);
      }
    }

    const bucketTime = getAggregationBucketTime(weeklyTick.time, '2W');
    const twoWeekBars = aggregateCandles(
      Array.from(this.weeklyCandles.values()),
      '2W',
      '1W'
    );
    return twoWeekBars.find((bar) => bar.time === bucketTime) ?? null;
  }

  async backfillRecentCandles(targetTimeframe: Timeframe): Promise<void> {
    if (this.closed) return;

    if (this.abortController) {
      this.abortController.abort();
    }
    const controller = new AbortController();
    this.abortController = controller;

    try {
      const fetchTf = targetTimeframe === '2W' ? '1W' : targetTimeframe;
      const limit = targetTimeframe === '2W' ? Math.max(this.backfillLimit, 8) : this.backfillLimit;
      const params = new URLSearchParams({
        symbol: this.symbol,
        timeframe: fetchTf,
        limit: String(limit),
        provider: 'binance',
        upstreamSymbol: this.symbol,
      });

      const res = await this.fetchImpl(
        `${this.apiBaseUrl}/api/markets/candles?${params.toString()}`,
        {
          method: 'GET',
          headers: { Accept: 'application/json' },
          signal: controller.signal,
        }
      );

      if (!res.ok || this.closed || controller.signal.aborted) {
        return;
      }

      const data = (await res.json()) as MarketCandlesResponse;
      const clean = sanitizeCandles(data.candles ?? []);
      if (this.closed || controller.signal.aborted) {
        return;
      }

      if (this.timeframe === '2W') {
        for (const bar of clean) {
          this.weeklyCandles.set(bar.time, bar);
        }
        const twoWeekBars = aggregateCandles(
          Array.from(this.weeklyCandles.values()),
          '2W',
          '1W'
        );
        if (targetTimeframe === '2W') {
          for (const bar of twoWeekBars) {
            this.onCandle(bar, { isClosed: true, isBackfill: true });
          }
        }
      } else {
        for (let i = 0; i < clean.length; i += 1) {
          this.onCandle(clean[i]!, {
            isClosed: i < clean.length - 1,
            isBackfill: true,
          });
        }
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return;
      }
      this.onError?.(
        err instanceof Error ? err : new Error('Backfill REST request failed')
      );
    } finally {
      if (this.abortController === controller) {
        this.abortController = null;
      }
    }
  }
}
