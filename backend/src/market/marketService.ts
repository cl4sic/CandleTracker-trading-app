import {
  DEFAULT_WATCHLIST_ASSETS,
  aggregateCandles,
  isSupportedTimeframe,
  resolveAssetDescriptor,
  sanitizeCandles,
  type Candle,
  type MarketCandlesResponse,
  type MarketProvider,
  type MarketWsServerMessage,
  type SymbolSearchResult,
  type Timeframe,
} from '@candletracker/shared';
import { BinanceAdapter } from './binanceAdapter.js';
import { MarketUpstreamError } from './errors.js';
import {
  MarketCache,
  SEARCH_CACHE_TTL_MS,
  getCandlesCacheTtlMs,
} from './marketCache.js';
import { YahooAdapter } from './yahooAdapter.js';

export const BINANCE_WS_MIRRORS = [
  'wss://stream.binance.com:9443/ws',
  'wss://data-stream.binance.vision/ws',
] as const;

export interface MinimalWebSocketLike {
  readyState: number;
  close(code?: number, reason?: string): void;
  addEventListener(type: 'open' | 'close' | 'error' | 'message', listener: (ev: unknown) => void): void;
}

export interface MarketServiceOptions {
  cache?: MarketCache;
  binanceAdapter?: BinanceAdapter;
  yahooAdapter?: YahooAdapter;
  fetchImpl?: typeof fetch;
  wsFactory?: (url: string) => MinimalWebSocketLike;
  yahooIntradayPollMs?: number;
  yahooHigherTfPollMs?: number;
}

export interface GetCandlesParams {
  symbol: string;
  timeframe: Timeframe;
  limit?: number;
  provider?: MarketProvider;
  upstreamSymbol?: string;
}

export interface SearchSymbolsMetaResult {
  results: SymbolSearchResult[];
  degradedProviders: MarketProvider[];
}

export type LiveMarketListener = (
  message: Extract<MarketWsServerMessage, { type: 'candle' | 'error' }>
) => void;

interface ActiveChannelSubscription {
  channel: string;
  symbol: string;
  upstreamSymbol: string;
  provider: MarketProvider;
  timeframe: Timeframe;
  listeners: Set<LiveMarketListener>;
  pollTimer?: ReturnType<typeof setInterval>;
  reconnectTimer?: ReturnType<typeof setTimeout>;
  upstreamWs?: MinimalWebSocketLike;
  lastEmittedCandle?: Candle;
  weeklyHistory?: Map<number, Candle>;
  reconnectAttempts: number;
  closed: boolean;
}

interface BinanceKlinePayload {
  e?: string;
  k?: {
    t: number;
    o: string;
    h: string;
    l: string;
    c: string;
    v: string;
    x: boolean;
  };
}

function toBinanceWsInterval(timeframe: Timeframe): string {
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

function candlesEqual(a: Candle | undefined, b: Candle): boolean {
  if (!a) return false;
  return (
    a.time === b.time &&
    a.open === b.open &&
    a.high === b.high &&
    a.low === b.low &&
    a.close === b.close &&
    a.volume === b.volume
  );
}

const DEFAULT_SEARCH_ALIASES: Record<string, string[]> = {
  BTCUSDT: ['BTC', 'BITCOIN', 'CRYPTO'],
  GOLD: ['XAU', 'XAUUSD', 'ORO', 'GC=F', 'COMEX'],
  USOIL: ['OIL', 'WTI', 'CRUDE', 'PETROLEO', 'CL=F'],
  SP500: ['SPX', 'S&P', 'S&P 500', '^GSPC', 'US500'],
};

function matchDefaultAssets(query: string): SymbolSearchResult[] {
  const upper = query.trim().toUpperCase();
  if (!upper) {
    return DEFAULT_WATCHLIST_ASSETS.map((asset, index) => ({
      ...asset,
      isDefault: true,
      score: 1000 - index,
    }));
  }

  const matched: SymbolSearchResult[] = [];
  for (const asset of DEFAULT_WATCHLIST_ASSETS) {
    const symUpper = asset.symbol.toUpperCase();
    const upstreamUpper = asset.upstreamSymbol.toUpperCase();
    const nameUpper = asset.displayName.toUpperCase();
    const aliases = DEFAULT_SEARCH_ALIASES[symUpper] ?? [];

    let score = 0;
    if (symUpper === upper || upstreamUpper === upper) {
      score = 950;
    } else if (
      symUpper.startsWith(upper) ||
      upstreamUpper.startsWith(upper) ||
      aliases.some((a) => a === upper)
    ) {
      score = 880;
    } else if (
      symUpper.includes(upper) ||
      nameUpper.includes(upper) ||
      aliases.some((a) => a.includes(upper) || upper.includes(a))
    ) {
      score = 780;
    }

    if (score > 0) {
      matched.push({
        ...asset,
        isDefault: true,
        score,
      });
    }
  }
  return matched;
}

export class MarketService {
  readonly cache: MarketCache;
  readonly binanceAdapter: BinanceAdapter;
  readonly yahooAdapter: YahooAdapter;
  private readonly wsFactory: (url: string) => MinimalWebSocketLike;
  private readonly yahooIntradayPollMs: number;
  private readonly yahooHigherTfPollMs: number;
  private readonly activeChannels = new Map<string, ActiveChannelSubscription>();

  constructor(options: MarketServiceOptions = {}) {
    this.cache = options.cache ?? new MarketCache();
    this.binanceAdapter =
      options.binanceAdapter ??
      new BinanceAdapter({
        fetchImpl: options.fetchImpl,
        cache: this.cache,
      });
    this.yahooAdapter =
      options.yahooAdapter ??
      new YahooAdapter({
        fetchImpl: options.fetchImpl,
      });
    this.wsFactory =
      options.wsFactory ??
      ((url: string) => new globalThis.WebSocket(url) as unknown as MinimalWebSocketLike);
    this.yahooIntradayPollMs = options.yahooIntradayPollMs ?? 10_000;
    this.yahooHigherTfPollMs = options.yahooHigherTfPollMs ?? 30_000;
  }

  async getCandles(params: GetCandlesParams): Promise<MarketCandlesResponse> {
    const rawSymbol = params.symbol?.trim();
    if (!rawSymbol) {
      throw new MarketUpstreamError('Missing required query parameter: symbol', {
        statusCode: 400,
        code: 'INVALID_REQUEST',
      });
    }

    if (!isSupportedTimeframe(params.timeframe)) {
      throw new MarketUpstreamError(
        `Unsupported timeframe: ${String(params.timeframe)}`,
        {
          statusCode: 400,
          code: 'INVALID_REQUEST',
        }
      );
    }

    const limit = Math.max(1, Math.min(params.limit ?? 3000, 10_000));
    const asset = resolveAssetDescriptor(
      rawSymbol,
      params.provider,
      params.upstreamSymbol
    );

    const cacheKey = `candles:${asset.provider}:${asset.upstreamSymbol.toUpperCase()}:${params.timeframe}:${limit}`;
    const ttlMs = getCandlesCacheTtlMs(params.timeframe);

    const { value, cached } = await this.cache.getOrFetch(cacheKey, ttlMs, () => {
      if (asset.provider === 'binance') {
        return this.binanceAdapter.getCandles({
          symbol: asset.symbol,
          upstreamSymbol: asset.upstreamSymbol,
          timeframe: params.timeframe,
          limit,
        });
      }
      return this.yahooAdapter.getCandles({
        symbol: asset.symbol,
        upstreamSymbol: asset.upstreamSymbol,
        timeframe: params.timeframe,
        limit,
      });
    });

    return {
      ...value,
      cached,
    };
  }

  async searchSymbolsWithMeta(
    query: string,
    limit = 20
  ): Promise<SearchSymbolsMetaResult> {
    const trimmed = query.trim();
    const clampedLimit = Math.max(1, Math.min(limit, 50));

    if (!trimmed) {
      return {
        results: matchDefaultAssets('').slice(0, clampedLimit),
        degradedProviders: [],
      };
    }

    const cacheKey = `search:${trimmed.toUpperCase()}:${clampedLimit}`;
    const cached = this.cache.get<SearchSymbolsMetaResult>(cacheKey);
    if (cached) {
      return cached;
    }

    const defaultMatches = matchDefaultAssets(trimmed);

    const [binanceSettled, yahooSettled] = await Promise.allSettled([
      this.binanceAdapter.searchSymbols(trimmed, clampedLimit),
      this.yahooAdapter.searchSymbols(trimmed, clampedLimit),
    ]);

    const degradedProviders: MarketProvider[] = [];
    const combined: SymbolSearchResult[] = [...defaultMatches];

    if (binanceSettled.status === 'fulfilled') {
      combined.push(...binanceSettled.value);
    } else {
      degradedProviders.push('binance');
    }

    if (yahooSettled.status === 'fulfilled') {
      combined.push(...yahooSettled.value);
    } else {
      degradedProviders.push('yahoo');
    }

    if (degradedProviders.length === 2 && defaultMatches.length === 0) {
      const reason =
        yahooSettled.status === 'rejected'
          ? yahooSettled.reason
          : binanceSettled.status === 'rejected'
            ? binanceSettled.reason
            : undefined;
      if (reason instanceof MarketUpstreamError) {
        throw reason;
      }
      throw new MarketUpstreamError('All market search upstreams are unavailable', {
        statusCode: 503,
        code: 'UPSTREAM_UNAVAILABLE',
        cause: reason,
      });
    }

    const deduped = new Map<string, SymbolSearchResult>();
    for (const item of combined) {
      const key = `${item.provider}:${item.upstreamSymbol.toUpperCase()}`;
      const existing = deduped.get(key);
      if (!existing || (item.score ?? 0) > (existing.score ?? 0)) {
        deduped.set(key, item);
      }
    }

    const results = Array.from(deduped.values())
      .sort((a, b) => (b.score ?? 0) - (a.score ?? 0) || a.symbol.localeCompare(b.symbol))
      .slice(0, clampedLimit);

    const output: SearchSymbolsMetaResult = { results, degradedProviders };
    if (degradedProviders.length === 0) {
      this.cache.set(cacheKey, output, SEARCH_CACHE_TTL_MS);
    }
    return output;
  }

  async searchSymbols(query: string, limit = 20): Promise<SymbolSearchResult[]> {
    const { results } = await this.searchSymbolsWithMeta(query, limit);
    return results;
  }

  getChannelId(
    provider: MarketProvider,
    upstreamSymbol: string,
    timeframe: Timeframe
  ): string {
    return `${provider}:${upstreamSymbol.trim().toUpperCase()}:${timeframe}`;
  }

  subscribeLive(
    params: {
      symbol: string;
      timeframe: Timeframe;
      provider?: MarketProvider;
      upstreamSymbol?: string;
    },
    listener: LiveMarketListener
  ): {
    channel: string;
    symbol: string;
    upstreamSymbol: string;
    provider: MarketProvider;
    timeframe: Timeframe;
    unsubscribe: () => void;
  } {
    const asset = resolveAssetDescriptor(
      params.symbol,
      params.provider,
      params.upstreamSymbol
    );
    const channel = this.getChannelId(
      asset.provider,
      asset.upstreamSymbol,
      params.timeframe
    );

    let sub = this.activeChannels.get(channel);
    if (!sub) {
      sub = {
        channel,
        symbol: asset.symbol,
        upstreamSymbol: asset.upstreamSymbol,
        provider: asset.provider,
        timeframe: params.timeframe,
        listeners: new Set(),
        reconnectAttempts: 0,
        closed: false,
      };
      this.activeChannels.set(channel, sub);
      sub.listeners.add(listener);
      this.startChannelFeed(sub);
    } else {
      sub.listeners.add(listener);
      if (sub.lastEmittedCandle) {
        listener({
          type: 'candle',
          channel: sub.channel,
          symbol: sub.symbol,
          upstreamSymbol: sub.upstreamSymbol,
          provider: sub.provider,
          timeframe: sub.timeframe,
          candle: sub.lastEmittedCandle,
        });
      }
    }

    return {
      channel,
      symbol: asset.symbol,
      upstreamSymbol: asset.upstreamSymbol,
      provider: asset.provider,
      timeframe: params.timeframe,
      unsubscribe: () => {
        this.unsubscribeListener(channel, listener);
      },
    };
  }

  private unsubscribeListener(channel: string, listener: LiveMarketListener): void {
    const sub = this.activeChannels.get(channel);
    if (!sub) return;
    sub.listeners.delete(listener);
    if (sub.listeners.size === 0) {
      this.stopChannelFeed(sub);
      this.activeChannels.delete(channel);
    }
  }

  private broadcastCandle(
    sub: ActiveChannelSubscription,
    candle: Candle,
    isClosed?: boolean
  ): void {
    if (sub.closed) return;
    sub.lastEmittedCandle = candle;
    const msg: Extract<MarketWsServerMessage, { type: 'candle' }> = {
      type: 'candle',
      channel: sub.channel,
      symbol: sub.symbol,
      upstreamSymbol: sub.upstreamSymbol,
      provider: sub.provider,
      timeframe: sub.timeframe,
      candle,
      ...(isClosed !== undefined ? { isClosed } : {}),
    };
    for (const listener of sub.listeners) {
      listener(msg);
    }
  }

  private broadcastError(
    sub: ActiveChannelSubscription,
    message: string,
    code?: string
  ): void {
    if (sub.closed) return;
    const msg: Extract<MarketWsServerMessage, { type: 'error' }> = {
      type: 'error',
      message,
      ...(code ? { code } : {}),
    };
    for (const listener of sub.listeners) {
      listener(msg);
    }
  }

  private startChannelFeed(sub: ActiveChannelSubscription): void {
    if (sub.provider === 'yahoo') {
      const pollOnce = async () => {
        if (sub.closed) return;
        try {
          const response = await this.yahooAdapter.getCandles({
            symbol: sub.symbol,
            upstreamSymbol: sub.upstreamSymbol,
            timeframe: sub.timeframe,
            limit: 5,
            recentOnly: true,
          });
          const latest = response.candles[response.candles.length - 1];
          if (latest && !candlesEqual(sub.lastEmittedCandle, latest)) {
            this.broadcastCandle(sub, latest);
          }
        } catch (err) {
          this.broadcastError(
            sub,
            err instanceof Error ? err.message : 'Yahoo polling error',
            err instanceof MarketUpstreamError ? err.code : 'UPSTREAM_UNAVAILABLE'
          );
        }
      };

      void pollOnce();
      const pollMs =
        sub.timeframe === '15m' || sub.timeframe === '1h' || sub.timeframe === '4h'
          ? this.yahooIntradayPollMs
          : this.yahooHigherTfPollMs;
      sub.pollTimer = setInterval(() => {
        void pollOnce();
      }, pollMs);
      return;
    }

    // Binance relay stream
    if (sub.timeframe === '2W') {
      void this.seedWeeklyHistory(sub);
    }
    this.connectBinanceWs(sub, 0);
  }

  private async seedWeeklyHistory(sub: ActiveChannelSubscription): Promise<void> {
    try {
      const res = await this.binanceAdapter.getCandles({
        symbol: sub.symbol,
        upstreamSymbol: sub.upstreamSymbol,
        timeframe: '1W',
        limit: 4,
      });
      if (sub.closed) return;
      const map = sub.weeklyHistory ?? new Map<number, Candle>();
      for (const candle of res.candles) {
        map.set(candle.time, candle);
      }
      sub.weeklyHistory = map;
    } catch {
      // Live ticks will still construct current week if seed fails
    }
  }

  private connectBinanceWs(sub: ActiveChannelSubscription, mirrorIndex: number): void {
    if (sub.closed) return;
    const mirrorBase = BINANCE_WS_MIRRORS[mirrorIndex % BINANCE_WS_MIRRORS.length]!;
    const interval = toBinanceWsInterval(sub.timeframe);
    const url = `${mirrorBase}/${sub.upstreamSymbol.toLowerCase()}@kline_${interval}`;

    let opened = false;
    const ws = this.wsFactory(url);
    sub.upstreamWs = ws;

    ws.addEventListener('open', () => {
      opened = true;
      sub.reconnectAttempts = 0;
    });

    ws.addEventListener('message', (ev: unknown) => {
      if (sub.closed) return;
      try {
        const rawData =
          ev && typeof ev === 'object' && 'data' in ev ? String((ev as { data: unknown }).data) : String(ev);
        const parsed = JSON.parse(rawData) as BinanceKlinePayload;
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

        if (sub.timeframe === '2W') {
          const map = sub.weeklyHistory ?? new Map<number, Candle>();
          map.set(tick.time, tick);
          if (map.size > 6) {
            const oldestKey = Array.from(map.keys()).sort((a, b) => a - b)[0];
            if (oldestKey !== undefined) map.delete(oldestKey);
          }
          sub.weeklyHistory = map;
          const twoWeekBars = aggregateCandles(Array.from(map.values()), '2W', '1W');
          const latest2W = twoWeekBars[twoWeekBars.length - 1];
          if (latest2W) {
            this.broadcastCandle(sub, latest2W, Boolean(k.x));
          }
        } else {
          this.broadcastCandle(sub, tick, Boolean(k.x));
        }
      } catch {
        // Ignore malformed frame
      }
    });

    const scheduleReconnect = () => {
      if (sub.closed || sub.upstreamWs !== ws) return;
      sub.upstreamWs = undefined;
      sub.reconnectAttempts += 1;
      const nextMirror = opened ? 0 : (mirrorIndex + 1) % BINANCE_WS_MIRRORS.length;
      const baseDelay = Math.min(1000 * 2 ** Math.min(sub.reconnectAttempts - 1, 5), 30_000);
      const jitter = baseDelay * (0.8 + Math.random() * 0.4);
      sub.reconnectTimer = setTimeout(() => {
        this.connectBinanceWs(sub, nextMirror);
      }, Math.round(jitter));
    };

    ws.addEventListener('error', () => {
      // Wait for close or close proactively
      try {
        ws.close();
      } catch {
        // Ignore
      }
    });

    ws.addEventListener('close', () => {
      scheduleReconnect();
    });
  }

  private stopChannelFeed(sub: ActiveChannelSubscription): void {
    sub.closed = true;
    if (sub.pollTimer) {
      clearInterval(sub.pollTimer);
      sub.pollTimer = undefined;
    }
    if (sub.reconnectTimer) {
      clearTimeout(sub.reconnectTimer);
      sub.reconnectTimer = undefined;
    }
    if (sub.upstreamWs) {
      try {
        sub.upstreamWs.close();
      } catch {
        // Ignore
      }
      sub.upstreamWs = undefined;
    }
  }

  close(): void {
    for (const sub of this.activeChannels.values()) {
      this.stopChannelFeed(sub);
    }
    this.activeChannels.clear();
    this.cache.clear();
  }
}
