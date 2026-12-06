import {
  aggregateCandles,
  sanitizeCandles,
  type Candle,
  type MarketCandlesResponse,
  type RawCandleInput,
  type SymbolSearchResult,
  type Timeframe,
} from '@candletracker/shared';
import { MarketUpstreamError, isAbortOrTimeoutError } from './errors.js';
import { EXCHANGE_INFO_CACHE_TTL_MS, MarketCache } from './marketCache.js';

export const BINANCE_REST_MIRRORS = [
  'https://api.binance.com',
  'https://data-api.binance.vision',
] as const;

export const BINANCE_MAX_LIMIT_PER_REQUEST = 1000;
export const BINANCE_DEFAULT_LIMIT = 3000;
export const BINANCE_MAX_TOTAL_LIMIT = 10_000;
export const DEFAULT_UPSTREAM_TIMEOUT_MS = 8_000;

export type BinanceRawKline = [
  openTimeMs: number,
  open: string,
  high: string,
  low: string,
  close: string,
  volume: string,
  closeTimeMs: number,
  ...rest: unknown[],
];

interface BinanceExchangeSymbolFilter {
  filterType?: string;
  tickSize?: string;
}

interface BinanceExchangeSymbol {
  symbol: string;
  status: string;
  baseAsset: string;
  quoteAsset: string;
  isSpotTradingAllowed?: boolean;
  filters?: BinanceExchangeSymbolFilter[];
}

interface BinanceExchangeInfoResponse {
  symbols?: BinanceExchangeSymbol[];
}

export interface BinanceCatalogEntry {
  symbol: string;
  baseAsset: string;
  quoteAsset: string;
  tickSize?: number;
  pricePrecision?: number;
}

export interface BinanceAdapterOptions {
  fetchImpl?: typeof fetch;
  baseUrls?: readonly string[];
  timeoutMs?: number;
  cache?: MarketCache;
}

function mapTimeframeToBinanceInterval(timeframe: Timeframe): {
  interval: string;
  aggregatedFrom?: Timeframe;
} {
  switch (timeframe) {
    case '15m':
      return { interval: '15m' };
    case '1h':
      return { interval: '1h' };
    case '4h':
      return { interval: '4h' };
    case '1D':
      return { interval: '1d' };
    case '1W':
      return { interval: '1w' };
    case '2W':
      return { interval: '1w', aggregatedFrom: '1W' };
    case '1M':
      return { interval: '1M' };
  }
}

function countDecimalPlaces(tickSizeStr: string | undefined): number | undefined {
  if (!tickSizeStr) return undefined;
  const trimmed = tickSizeStr.replace(/0+$/, '');
  const dot = trimmed.indexOf('.');
  if (dot === -1) return 0;
  return trimmed.length - dot - 1;
}

function klinesToRawCandles(klines: readonly BinanceRawKline[]): RawCandleInput[] {
  return klines.map((k) => ({
    time: k[0],
    open: k[1],
    high: k[2],
    low: k[3],
    close: k[4],
    volume: k[5],
  }));
}

export class BinanceAdapter {
  private readonly fetchImpl: typeof fetch;
  private readonly baseUrls: readonly string[];
  private readonly timeoutMs: number;
  private readonly cache: MarketCache;

  constructor(options: BinanceAdapterOptions = {}) {
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.baseUrls = options.baseUrls ?? BINANCE_REST_MIRRORS;
    this.timeoutMs = Math.min(options.timeoutMs ?? DEFAULT_UPSTREAM_TIMEOUT_MS, 10_000);
    this.cache = options.cache ?? new MarketCache();
  }

  private async fetchJsonWithMirrors<T>(pathAndQuery: string): Promise<T> {
    let lastError: MarketUpstreamError | null = null;

    for (const baseUrl of this.baseUrls) {
      const url = `${baseUrl}${pathAndQuery}`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);

      try {
        const res = await this.fetchImpl(url, {
          method: 'GET',
          headers: { Accept: 'application/json' },
          signal: controller.signal,
        });

        if (res.ok) {
          return (await res.json()) as T;
        }

        let upstreamBody = '';
        try {
          upstreamBody = await res.text();
        } catch {
          upstreamBody = '';
        }

        if (res.status === 400 || res.status === 404) {
          const isInvalidSymbol =
            upstreamBody.includes('-1121') || upstreamBody.toLowerCase().includes('invalid symbol');
          throw new MarketUpstreamError(
            isInvalidSymbol
              ? `Binance symbol not found (${res.status})`
              : `Invalid Binance request (${res.status})`,
            {
              statusCode: isInvalidSymbol ? 404 : 400,
              code: isInvalidSymbol ? 'SYMBOL_NOT_FOUND' : 'INVALID_REQUEST',
              provider: 'binance',
            }
          );
        }

        if (res.status === 429 || res.status === 418) {
          lastError = new MarketUpstreamError(
            `Binance rate limit reached (${res.status})`,
            {
              statusCode: 429,
              code: 'UPSTREAM_RATE_LIMIT',
              provider: 'binance',
            }
          );
          continue;
        }

        lastError = new MarketUpstreamError(
          `Binance upstream returned HTTP ${res.status}`,
          {
            statusCode: res.status >= 500 ? 502 : 503,
            code: 'UPSTREAM_UNAVAILABLE',
            provider: 'binance',
          }
        );
      } catch (err) {
        if (err instanceof MarketUpstreamError) {
          if (err.statusCode === 400 || err.statusCode === 404) {
            throw err;
          }
          lastError = err;
        } else if (isAbortOrTimeoutError(err)) {
          lastError = new MarketUpstreamError(
            `Binance request timed out after ${this.timeoutMs}ms`,
            {
              statusCode: 504,
              code: 'UPSTREAM_TIMEOUT',
              provider: 'binance',
              cause: err,
            }
          );
        } else {
          lastError = new MarketUpstreamError(
            err instanceof Error ? `Binance network error: ${err.message}` : 'Binance network error',
            {
              statusCode: 502,
              code: 'UPSTREAM_UNAVAILABLE',
              provider: 'binance',
              cause: err,
            }
          );
        }
      } finally {
        clearTimeout(timer);
      }
    }

    throw (
      lastError ??
      new MarketUpstreamError('Binance upstream unavailable', {
        statusCode: 503,
        code: 'UPSTREAM_UNAVAILABLE',
        provider: 'binance',
      })
    );
  }

  async getCandles(params: {
    symbol: string;
    upstreamSymbol?: string;
    timeframe: Timeframe;
    limit?: number;
  }): Promise<MarketCandlesResponse> {
    const upstreamSymbol = (params.upstreamSymbol ?? params.symbol).trim().toUpperCase();
    const canonicalSymbol = params.symbol.trim().toUpperCase();
    const limit = Math.max(1, Math.min(params.limit ?? BINANCE_DEFAULT_LIMIT, BINANCE_MAX_TOTAL_LIMIT));
    const { interval, aggregatedFrom } = mapTimeframeToBinanceInterval(params.timeframe);

    // For 2W, fetch twice as many 1W candles (plus buffer) so deterministic 2-week blocks fill `limit`.
    const rawNeeded = aggregatedFrom
      ? Math.min(limit * 2 + 2, BINANCE_MAX_TOTAL_LIMIT)
      : limit;

    const collected: BinanceRawKline[] = [];
    let endTimeMs: number | undefined;
    let reachedHistoryStart = false;

    while (collected.length < rawNeeded) {
      const remaining = rawNeeded - collected.length;
      const batchLimit = Math.min(BINANCE_MAX_LIMIT_PER_REQUEST, remaining);
      const searchParams = new URLSearchParams({
        symbol: upstreamSymbol,
        interval,
        limit: String(batchLimit),
      });
      if (endTimeMs !== undefined) {
        searchParams.set('endTime', String(endTimeMs));
      }

      const batch = await this.fetchJsonWithMirrors<BinanceRawKline[]>(
        `/api/v3/klines?${searchParams.toString()}`
      );

      if (!Array.isArray(batch) || batch.length === 0) {
        reachedHistoryStart = true;
        break;
      }

      collected.push(...batch);

      const oldestOpenTimeMs = batch[0]?.[0];
      if (
        batch.length < batchLimit ||
        typeof oldestOpenTimeMs !== 'number' ||
        !Number.isFinite(oldestOpenTimeMs) ||
        (endTimeMs !== undefined && oldestOpenTimeMs >= endTimeMs)
      ) {
        reachedHistoryStart = batch.length < batchLimit;
        break;
      }

      endTimeMs = oldestOpenTimeMs - 1;
    }

    const sanitized = sanitizeCandles(klinesToRawCandles(collected));
    let candles: Candle[] = aggregatedFrom
      ? aggregateCandles(sanitized, '2W', '1W')
      : sanitized;

    const hasMore = candles.length > limit || !reachedHistoryStart;
    if (candles.length > limit) {
      candles = candles.slice(candles.length - limit);
    }

    return {
      symbol: canonicalSymbol,
      upstreamSymbol,
      provider: 'binance',
      timeframe: params.timeframe,
      candles,
      ...(aggregatedFrom ? { aggregatedFrom } : {}),
      fetchedAt: Date.now(),
      hasMore,
    };
  }

  async getSpotCatalog(): Promise<BinanceCatalogEntry[]> {
    const { value } = await this.cache.getOrFetch<BinanceCatalogEntry[]>(
      'binance:spot-catalog',
      EXCHANGE_INFO_CACHE_TTL_MS,
      async () => {
        const data = await this.fetchJsonWithMirrors<BinanceExchangeInfoResponse>(
          '/api/v3/exchangeInfo?permissions=SPOT'
        );
        const symbols = Array.isArray(data.symbols) ? data.symbols : [];
        const catalog: BinanceCatalogEntry[] = [];

        for (const item of symbols) {
          if (item.status !== 'TRADING') continue;
          if (item.isSpotTradingAllowed === false) continue;

          const priceFilter = item.filters?.find((f) => f.filterType === 'PRICE_FILTER');
          const tickSize = priceFilter?.tickSize ? Number(priceFilter.tickSize) : undefined;
          const pricePrecision = countDecimalPlaces(priceFilter?.tickSize);

          catalog.push({
            symbol: item.symbol,
            baseAsset: item.baseAsset,
            quoteAsset: item.quoteAsset,
            ...(tickSize && Number.isFinite(tickSize) ? { tickSize } : {}),
            ...(pricePrecision !== undefined ? { pricePrecision } : {}),
          });
        }

        return catalog;
      }
    );

    return value;
  }

  async searchSymbols(query: string, limit = 15): Promise<SymbolSearchResult[]> {
    const trimmed = query.trim().toUpperCase();
    if (!trimmed) return [];

    const catalog = await this.getSpotCatalog();
    const scored: Array<{ result: SymbolSearchResult; score: number }> = [];

    for (const entry of catalog) {
      let score = 0;
      if (entry.symbol === trimmed) {
        score = 500;
      } else if (entry.baseAsset === trimmed) {
        score = entry.quoteAsset === 'USDT' ? 450 : entry.quoteAsset === 'USDC' ? 400 : 320;
      } else if (entry.symbol.startsWith(trimmed)) {
        score = entry.quoteAsset === 'USDT' ? 350 : 260;
      } else if (entry.baseAsset.startsWith(trimmed)) {
        score = entry.quoteAsset === 'USDT' ? 300 : 220;
      } else if (entry.symbol.includes(trimmed)) {
        score = entry.quoteAsset === 'USDT' ? 200 : 120;
      } else {
        continue;
      }

      if (entry.quoteAsset === 'USDT') score += 25;
      else if (entry.quoteAsset === 'USDC' || entry.quoteAsset === 'BTC') score += 10;

      scored.push({
        score,
        result: {
          symbol: entry.symbol,
          displayName: `${entry.baseAsset} / ${entry.quoteAsset}`,
          provider: 'binance',
          upstreamSymbol: entry.symbol,
          category: 'crypto',
          exchange: 'Binance',
          currency: entry.quoteAsset,
          baseAsset: entry.baseAsset,
          quoteAsset: entry.quoteAsset,
          ...(entry.pricePrecision !== undefined
            ? { pricePrecision: entry.pricePrecision }
            : {}),
          ...(entry.tickSize !== undefined ? { tickSize: entry.tickSize } : {}),
          score,
        },
      });
    }

    scored.sort((a, b) => b.score - a.score || a.result.symbol.localeCompare(b.result.symbol));
    return scored.slice(0, limit).map((item) => item.result);
  }
}
