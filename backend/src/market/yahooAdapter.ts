import {
  DEFAULT_WATCHLIST_ASSETS,
  aggregateCandles,
  coalesceCandlesByTimeframe,
  sanitizeCandles,
  type AssetCategory,
  type Candle,
  type MarketCandlesResponse,
  type RawCandleInput,
  type SymbolSearchResult,
  type Timeframe,
} from '@candletracker/shared';
import { MarketUpstreamError, isAbortOrTimeoutError } from './errors.js';

export const YAHOO_HOSTS = [
  'https://query1.finance.yahoo.com',
  'https://query2.finance.yahoo.com',
] as const;

export const YAHOO_DEFAULT_LIMIT = 3000;
export const YAHOO_TIMEOUT_MS = 8_000;

interface YahooChartResponse {
  chart?: {
    result?: Array<{
      meta?: {
        symbol?: string;
        currency?: string;
        exchangeName?: string;
        fullExchangeName?: string;
        instrumentType?: string;
        dataGranularity?: string;
        regularMarketPrice?: number;
      };
      timestamp?: number[];
      indicators?: {
        quote?: Array<{
          open?: Array<number | null>;
          high?: Array<number | null>;
          low?: Array<number | null>;
          close?: Array<number | null>;
          volume?: Array<number | null>;
        }>;
      };
    }> | null;
    error?: {
      code?: string;
      description?: string;
    } | null;
  };
}

interface YahooSearchResponse {
  quotes?: Array<{
    symbol?: string;
    shortname?: string;
    longname?: string;
    quoteType?: string;
    exchange?: string;
    exchDisp?: string;
    currency?: string;
    score?: number;
    isYahooFinance?: boolean;
  }>;
}

export interface YahooAdapterOptions {
  fetchImpl?: typeof fetch;
  hosts?: readonly string[];
  timeoutMs?: number;
  nowSec?: () => number;
}

interface YahooQuerySpec {
  interval: '15m' | '1h' | '1d' | '1wk' | '1mo';
  range?: string;
  lookbackDays?: number;
  aggregatedFrom?: Timeframe;
}

function getYahooQuerySpec(timeframe: Timeframe, recentOnly = false): YahooQuerySpec {
  if (recentOnly) {
    switch (timeframe) {
      case '15m':
        return { interval: '15m', range: '5d' };
      case '1h':
        return { interval: '1h', range: '5d' };
      case '4h':
        return { interval: '1h', range: '5d', aggregatedFrom: '1h' };
      case '1D':
        return { interval: '1d', range: '1mo' };
      case '1W':
        return { interval: '1wk', range: '3mo' };
      case '2W':
        return { interval: '1wk', range: '3mo', aggregatedFrom: '1W' };
      case '1M':
        return { interval: '1mo', range: '6mo' };
    }
  }

  switch (timeframe) {
    case '15m':
      return { interval: '15m', range: '60d' };
    case '1h':
      return { interval: '1h', range: '730d' };
    case '4h':
      return { interval: '1h', range: '730d', aggregatedFrom: '1h' };
    case '1D':
      return { interval: '1d', lookbackDays: 365 * 15 };
    case '1W':
      // Use explicit period1/period2 rather than range=max so Yahoo keeps 1wk granularity
      return { interval: '1wk', lookbackDays: 365 * 60 };
    case '2W':
      return { interval: '1wk', lookbackDays: 365 * 60, aggregatedFrom: '1W' };
    case '1M':
      return { interval: '1mo', lookbackDays: 365 * 50 };
  }
}

function mapYahooQuoteType(
  quoteType: string | undefined,
  name: string
): AssetCategory | null {
  switch (quoteType) {
    case 'INDEX':
      return 'index';
    case 'FUTURE':
      return /(nasdaq|s&p|dow|russell|dax|ftse|nikkei|vix|index)/i.test(name)
        ? 'index'
        : 'commodity';
    case 'CURRENCY':
      return 'forex';
    case 'EQUITY':
    case 'ETF':
      return 'stock';
    case 'CRYPTOCURRENCY':
      // Crypto pairs are served natively by BinanceAdapter
      return null;
    default:
      return null;
  }
}

function quoteTypePriorityBoost(quoteType: string | undefined): number {
  switch (quoteType) {
    case 'INDEX':
      return 300;
    case 'FUTURE':
      return 260;
    case 'CURRENCY':
      return 120;
    case 'ETF':
      return 90;
    case 'EQUITY':
      return 60;
    default:
      return 0;
  }
}

export class YahooAdapter {
  private readonly fetchImpl: typeof fetch;
  private readonly hosts: readonly string[];
  private readonly timeoutMs: number;
  private readonly nowSec: () => number;

  constructor(options: YahooAdapterOptions = {}) {
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.hosts = options.hosts ?? YAHOO_HOSTS;
    this.timeoutMs = Math.min(options.timeoutMs ?? YAHOO_TIMEOUT_MS, 10_000);
    this.nowSec = options.nowSec ?? (() => Math.floor(Date.now() / 1000));
  }

  private async fetchJsonWithHosts<T>(pathAndQuery: string): Promise<T> {
    let lastError: MarketUpstreamError | null = null;

    for (const host of this.hosts) {
      const url = `${host}${pathAndQuery}`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);

      try {
        const res = await this.fetchImpl(url, {
          method: 'GET',
          headers: {
            Accept: 'application/json',
            'User-Agent': 'Mozilla/5.0 (compatible; CandleTrackerTerminal/1.0)',
          },
          signal: controller.signal,
        });

        if (res.ok) {
          return (await res.json()) as T;
        }

        if (res.status === 404) {
          throw new MarketUpstreamError('Yahoo Finance symbol not found', {
            statusCode: 404,
            code: 'SYMBOL_NOT_FOUND',
            provider: 'yahoo',
          });
        }

        if (res.status === 429) {
          lastError = new MarketUpstreamError('Yahoo Finance rate limit reached (429)', {
            statusCode: 429,
            code: 'UPSTREAM_RATE_LIMIT',
            provider: 'yahoo',
          });
          continue;
        }

        lastError = new MarketUpstreamError(
          `Yahoo Finance upstream returned HTTP ${res.status}`,
          {
            statusCode: res.status >= 500 ? 502 : 503,
            code: 'UPSTREAM_UNAVAILABLE',
            provider: 'yahoo',
          }
        );
      } catch (err) {
        if (err instanceof MarketUpstreamError) {
          if (err.statusCode === 404) throw err;
          lastError = err;
        } else if (isAbortOrTimeoutError(err)) {
          lastError = new MarketUpstreamError(
            `Yahoo Finance request timed out after ${this.timeoutMs}ms`,
            {
              statusCode: 504,
              code: 'UPSTREAM_TIMEOUT',
              provider: 'yahoo',
              cause: err,
            }
          );
        } else {
          lastError = new MarketUpstreamError(
            err instanceof Error
              ? `Yahoo Finance network error: ${err.message}`
              : 'Yahoo Finance network error',
            {
              statusCode: 502,
              code: 'UPSTREAM_UNAVAILABLE',
              provider: 'yahoo',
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
      new MarketUpstreamError('Yahoo Finance upstream unavailable', {
        statusCode: 503,
        code: 'UPSTREAM_UNAVAILABLE',
        provider: 'yahoo',
      })
    );
  }

  async getCandles(params: {
    symbol: string;
    upstreamSymbol?: string;
    timeframe: Timeframe;
    limit?: number;
    recentOnly?: boolean;
  }): Promise<MarketCandlesResponse> {
    const canonicalSymbol = params.symbol.trim().toUpperCase();
    const defaultAsset = DEFAULT_WATCHLIST_ASSETS.find(
      (a) =>
        a.provider === 'yahoo' &&
        (a.symbol.toUpperCase() === canonicalSymbol ||
          a.upstreamSymbol.toUpperCase() === canonicalSymbol)
    );
    const upstreamSymbol =
      params.upstreamSymbol?.trim() || defaultAsset?.upstreamSymbol || params.symbol.trim();
    const limit = Math.max(1, Math.min(params.limit ?? YAHOO_DEFAULT_LIMIT, 3000));
    const spec = getYahooQuerySpec(params.timeframe, params.recentOnly);

    const query = new URLSearchParams({
      interval: spec.interval,
      includePrePost: 'false',
    });

    if (spec.range) {
      query.set('range', spec.range);
    } else if (spec.lookbackDays) {
      const period2 = this.nowSec();
      const period1 = period2 - spec.lookbackDays * 86_400;
      query.set('period1', String(period1));
      query.set('period2', String(period2));
    }

    const payload = await this.fetchJsonWithHosts<YahooChartResponse>(
      `/v8/finance/chart/${encodeURIComponent(upstreamSymbol)}?${query.toString()}`
    );

    const chartError = payload.chart?.error;
    if (chartError) {
      const isNotFound = chartError.code === 'Not Found';
      throw new MarketUpstreamError(
        chartError.description || `Yahoo Finance error for ${upstreamSymbol}`,
        {
          statusCode: isNotFound ? 404 : 502,
          code: isNotFound ? 'SYMBOL_NOT_FOUND' : 'UPSTREAM_UNAVAILABLE',
          provider: 'yahoo',
        }
      );
    }

    const result = payload.chart?.result?.[0];
    if (!result) {
      throw new MarketUpstreamError(`No chart data found for ${upstreamSymbol}`, {
        statusCode: 404,
        code: 'SYMBOL_NOT_FOUND',
        provider: 'yahoo',
      });
    }

    const timestamps = Array.isArray(result.timestamp) ? result.timestamp : [];
    const quote = result.indicators?.quote?.[0];
    const opens = quote?.open ?? [];
    const highs = quote?.high ?? [];
    const lows = quote?.low ?? [];
    const closes = quote?.close ?? [];
    const volumes = quote?.volume ?? [];

    // Extract only real bars reported by Yahoo; never fabricate bars for closed market sessions.
    const rawCandles: RawCandleInput[] = [];
    for (let i = 0; i < timestamps.length; i += 1) {
      const time = timestamps[i];
      if (time === undefined || time === null) continue;
      rawCandles.push({
        time,
        open: opens[i],
        high: highs[i],
        low: lows[i],
        close: closes[i],
        volume: volumes[i] ?? 0,
      });
    }

    const sanitized = coalesceCandlesByTimeframe(
      sanitizeCandles(rawCandles),
      spec.aggregatedFrom ?? params.timeframe
    );
    let candles: Candle[];
    if (spec.aggregatedFrom === '1h') {
      candles = aggregateCandles(sanitized, '4h', '1h');
    } else if (spec.aggregatedFrom === '1W') {
      candles = aggregateCandles(sanitized, '2W', '1W');
    } else {
      candles = sanitized;
    }

    const hasMore = candles.length > limit;
    if (candles.length > limit) {
      candles = candles.slice(candles.length - limit);
    }

    return {
      symbol: defaultAsset?.symbol ?? canonicalSymbol,
      upstreamSymbol,
      provider: 'yahoo',
      timeframe: params.timeframe,
      candles,
      ...(spec.aggregatedFrom ? { aggregatedFrom: spec.aggregatedFrom } : {}),
      fetchedAt: Date.now(),
      hasMore,
    };
  }

  async searchSymbols(query: string, limit = 15): Promise<SymbolSearchResult[]> {
    const trimmed = query.trim();
    if (!trimmed) return [];

    const searchParams = new URLSearchParams({
      q: trimmed,
      quotesCount: String(Math.max(limit * 2, 20)),
      newsCount: '0',
      enableFuzzyQuery: 'false',
    });

    const payload = await this.fetchJsonWithHosts<YahooSearchResponse>(
      `/v1/finance/search?${searchParams.toString()}`
    );

    const quotes = Array.isArray(payload.quotes) ? payload.quotes : [];
    const results: Array<{ result: SymbolSearchResult; rank: number }> = [];

    for (const q of quotes) {
      const rawSymbol = q.symbol?.trim();
      if (!rawSymbol) continue;

      const displayName = (q.shortname || q.longname || rawSymbol).trim();
      const category = mapYahooQuoteType(q.quoteType, displayName);
      if (!category) continue;

      const defaultAsset = DEFAULT_WATCHLIST_ASSETS.find(
        (a) =>
          a.provider === 'yahoo' &&
          a.upstreamSymbol.toUpperCase() === rawSymbol.toUpperCase()
      );

      const boost = quoteTypePriorityBoost(q.quoteType);
      const exactBonus =
        rawSymbol.toUpperCase() === trimmed.toUpperCase() ||
        defaultAsset?.symbol.toUpperCase() === trimmed.toUpperCase()
          ? 250
          : 0;
      const rank = boost + exactBonus + (typeof q.score === 'number' ? Math.min(q.score / 1000, 100) : 0);

      results.push({
        rank,
        result: {
          symbol: defaultAsset?.symbol ?? rawSymbol,
          displayName: defaultAsset?.displayName ?? displayName,
          provider: 'yahoo',
          upstreamSymbol: rawSymbol,
          category: defaultAsset?.category ?? category,
          exchange: q.exchDisp || q.exchange || defaultAsset?.exchange,
          currency: q.currency || defaultAsset?.currency || 'USD',
          ...(defaultAsset ? { isDefault: true } : {}),
          score: rank,
        },
      });
    }

    results.sort((a, b) => b.rank - a.rank);
    return results.slice(0, limit).map((r) => r.result);
  }
}
