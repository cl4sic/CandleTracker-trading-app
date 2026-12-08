import { DEFAULT_WATCHLIST_ASSETS, SUPPORTED_TIMEFRAMES } from './constants.js';
import type { Asset, Candle, MarketProvider, Timeframe } from './types.js';

export const FOUR_HOURS_SEC = 14_400; // 4 * 60 * 60
export const ONE_WEEK_SEC = 604_800; // 7 * 24 * 60 * 60
export const TWO_WEEKS_SEC = 1_209_600; // 14 * 24 * 60 * 60
/**
 * Unix epoch (1970-01-01T00:00:00Z) was a Thursday.
 * Adding 4 days (345,600 seconds) aligns 2-week buckets strictly to UTC Mondays (1970-01-05T00:00:00Z).
 */
export const UTC_MONDAY_OFFSET_SEC = 345_600;

export interface RawCandleInput {
  time: number | string;
  open: number | string | null | undefined;
  high: number | string | null | undefined;
  low: number | string | null | undefined;
  close: number | string | null | undefined;
  volume?: number | string | null | undefined;
}

export interface CandleIntegrityResult {
  valid: boolean;
  count: number;
  errors: string[];
}

function parseFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.length === 0) return null;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/**
 * Normalizes a Unix timestamp (seconds or milliseconds) to whole UTC seconds.
 * Values with magnitude >= 1e11 are treated as milliseconds.
 */
export function normalizeTimestampToUtcSeconds(rawTime: unknown): number | null {
  const numeric = parseFiniteNumber(rawTime);
  if (numeric === null) return null;
  if (Math.abs(numeric) >= 1e11) {
    return Math.floor(numeric / 1000);
  }
  return Math.floor(numeric);
}

function normalizeSingleCandle(raw: RawCandleInput | Candle | null | undefined): Candle | null {
  if (!raw || typeof raw !== 'object') return null;

  const time = normalizeTimestampToUtcSeconds(raw.time);
  if (time === null) return null;

  const open = parseFiniteNumber(raw.open);
  const high = parseFiniteNumber(raw.high);
  const low = parseFiniteNumber(raw.low);
  const close = parseFiniteNumber(raw.close);

  if (
    open === null ||
    high === null ||
    low === null ||
    close === null ||
    open <= 0 ||
    high <= 0 ||
    low <= 0 ||
    close <= 0
  ) {
    return null;
  }

  let volume = 0;
  if (raw.volume !== undefined && raw.volume !== null && raw.volume !== '') {
    const parsedVolume = parseFiniteNumber(raw.volume);
    if (parsedVolume === null) {
      return null;
    }
    volume = parsedVolume < 0 ? 0 : parsedVolume;
  }

  const normalizedHigh = Math.max(open, close, high, low);
  const normalizedLow = Math.min(open, close, high, low);

  return {
    time,
    open,
    high: normalizedHigh,
    low: normalizedLow,
    close,
    volume,
  };
}

/**
 * Sanitizes raw OHLCV candles:
 * - Converts timestamps to whole UTC seconds
 * - Drops candles with NaN, Infinity, null/missing OHLC, or prices <= 0
 * - Clamps volume >= 0 (defaulting missing/null index volume to 0)
 * - Enforces high >= max(open, close) and low <= min(open, close)
 * - Deduplicates by `time` keeping the latest entry in input order
 * - Sorts strictly ascending by `time`
 */
export function sanitizeCandles(
  raw: readonly (RawCandleInput | Candle | null | undefined)[]
): Candle[] {
  const byTime = new Map<number, Candle>();

  for (let i = 0; i < raw.length; i += 1) {
    const normalized = normalizeSingleCandle(raw[i]);
    if (normalized !== null) {
      byTime.set(normalized.time, normalized);
    }
  }

  return Array.from(byTime.values()).sort((a, b) => a.time - b.time);
}

/**
 * Merges incoming candles or live ticks into an existing series in strict chronological order
 * without duplicates. On matching timestamps, incoming updates overwrite existing candles.
 */
export function mergeCandles(
  existing: readonly (RawCandleInput | Candle)[],
  incoming: readonly (RawCandleInput | Candle)[]
): Candle[] {
  if (incoming.length === 0) {
    return sanitizeCandles(existing);
  }
  return sanitizeCandles([...existing, ...incoming]);
}

/**
 * Returns true when `nextTimeSec >= prevTimeSec` belongs to the SAME candle period
 * for `timeframe` (preventing duplicate trailing bars when upstream feeds such as
 * Yahoo Finance append unaligned live `regularMarketTime` ticks on 15m/1h/1D/1W/1M).
 */
export function isSameTimeframePeriod(
  prevTimeSec: number,
  nextTimeSec: number,
  timeframe: Timeframe
): boolean {
  if (nextTimeSec < prevTimeSec) return false;
  if (nextTimeSec === prevTimeSec) return true;

  const diff = nextTimeSec - prevTimeSec;
  switch (timeframe) {
    case '15m':
      return diff < 900;
    case '1h':
      return diff < 3_600;
    case '4h':
      return diff < FOUR_HOURS_SEC;
    case '1D':
      // Genuine consecutive trading sessions are >= 23h apart (even across DST);
      // intra-session live snapshots occur within < 20h of the session bar open.
      return diff < 72_000;
    case '1W':
      return (
        Math.floor((prevTimeSec - UTC_MONDAY_OFFSET_SEC) / ONE_WEEK_SEC) ===
        Math.floor((nextTimeSec - UTC_MONDAY_OFFSET_SEC) / ONE_WEEK_SEC)
      );
    case '2W':
      return getAggregationBucketTime(prevTimeSec, '2W') === getAggregationBucketTime(nextTimeSec, '2W');
    case '1M': {
      const d1 = new Date(prevTimeSec * 1000);
      const d2 = new Date(nextTimeSec * 1000);
      return (
        d1.getUTCFullYear() === d2.getUTCFullYear() &&
        d1.getUTCMonth() === d2.getUTCMonth()
      );
    }
  }
}

/**
 * Coalesces consecutive candles that fall inside the same timeframe period into a single
 * canonical candle, preserving the opening timestamp & open price while updating high, low,
 * close, and volume. Eliminates duplicate trailing live snapshots emitted by Yahoo Finance.
 */
export function coalesceCandlesByTimeframe(
  candles: readonly Candle[],
  timeframe: Timeframe
): Candle[] {
  if (candles.length <= 1) return candles.slice();

  const out: Candle[] = [{ ...candles[0]! }];
  for (let i = 1; i < candles.length; i += 1) {
    const next = candles[i]!;
    const prev = out[out.length - 1]!;
    if (isSameTimeframePeriod(prev.time, next.time, timeframe)) {
      prev.high = Math.max(prev.high, next.high);
      prev.low = Math.min(prev.low, next.low);
      prev.close = next.close;
      prev.volume = Math.max(prev.volume, next.volume);
    } else {
      out.push({ ...next });
    }
  }
  return out;
}

/**
 * Merges a single incoming live candle tick into an existing chronological candle series
 * without ever appending a duplicate bar for the same timeframe period.
 */
export function mergeLiveCandle(
  existing: readonly Candle[],
  incoming: Candle,
  timeframe: Timeframe
): Candle[] {
  if (existing.length === 0) return [incoming];
  const last = existing[existing.length - 1]!;

  if (incoming.time === last.time) {
    return [...existing.slice(0, -1), incoming];
  }
  if (incoming.time > last.time) {
    if (isSameTimeframePeriod(last.time, incoming.time, timeframe)) {
      const mergedLast: Candle = {
        time: last.time,
        open: last.open,
        high: Math.max(last.high, incoming.high),
        low: Math.min(last.low, incoming.low),
        close: incoming.close,
        volume: Math.max(last.volume, incoming.volume),
      };
      return [...existing.slice(0, -1), mergedLast];
    }
    return [...existing, incoming];
  }
  return coalesceCandlesByTimeframe(mergeCandles(existing, [incoming]), timeframe);
}

/**
 * Computes the deterministic UTC bucket start timestamp (in seconds) for aggregated timeframes.
 * - `4h`: UTC 4-hour blocks (`Math.floor(time / 14400) * 14400`)
 * - `2W`: UTC Monday-aligned 2-week blocks (`Math.floor((time - 345600) / 1209600) * 1209600 + 345600`)
 */
export function getAggregationBucketTime(
  timeSec: number,
  targetTimeframe: '4h' | '2W'
): number {
  if (targetTimeframe === '4h') {
    return Math.floor(timeSec / FOUR_HOURS_SEC) * FOUR_HOURS_SEC;
  }
  return (
    Math.floor((timeSec - UTC_MONDAY_OFFSET_SEC) / TWO_WEEKS_SEC) * TWO_WEEKS_SEC +
    UTC_MONDAY_OFFSET_SEC
  );
}

/**
 * Deterministically aggregates sanitized candles from `sourceTimeframe` to `targetTimeframe`.
 * Supported conversions: `1h -> 4h`, `1W -> 2W`, and identity (`targetTimeframe === sourceTimeframe`).
 */
export function aggregateCandles(
  candles: readonly (RawCandleInput | Candle)[],
  targetTimeframe: Timeframe,
  sourceTimeframe: Timeframe
): Candle[] {
  const clean = sanitizeCandles(candles);

  if (targetTimeframe === sourceTimeframe) {
    return clean;
  }

  let bucketTarget: '4h' | '2W';
  if (sourceTimeframe === '1h' && targetTimeframe === '4h') {
    bucketTarget = '4h';
  } else if (sourceTimeframe === '1W' && targetTimeframe === '2W') {
    bucketTarget = '2W';
  } else {
    throw new Error(
      `Unsupported candle aggregation: ${sourceTimeframe} -> ${targetTimeframe}`
    );
  }

  if (clean.length === 0) {
    return [];
  }

  const aggregated: Candle[] = [];
  let currentBucketTime: number | null = null;
  let currentCandle: Candle | null = null;

  for (let i = 0; i < clean.length; i += 1) {
    const candle = clean[i]!;
    const bucketTime = getAggregationBucketTime(candle.time, bucketTarget);

    if (currentCandle === null || currentBucketTime !== bucketTime) {
      if (currentCandle !== null) {
        aggregated.push(currentCandle);
      }
      currentBucketTime = bucketTime;
      currentCandle = {
        time: bucketTime,
        open: candle.open,
        high: candle.high,
        low: candle.low,
        close: candle.close,
        volume: candle.volume,
      };
    } else {
      currentCandle.high = Math.max(currentCandle.high, candle.high);
      currentCandle.low = Math.min(currentCandle.low, candle.low);
      currentCandle.close = candle.close;
      currentCandle.volume += candle.volume;
    }
  }

  if (currentCandle !== null) {
    aggregated.push(currentCandle);
  }

  return aggregated;
}

/**
 * Validates OHLCV integrity across a candle array:
 * - Integer UTC timestamps in strictly ascending order (`candles[i].time > candles[i - 1].time`)
 * - Zero duplicate timestamps
 * - Finite positive OHLC prices, finite non-negative volume
 * - `high >= max(open, close)` and `low <= min(open, close)`
 */
export function validateCandleIntegrity(
  candles: readonly Candle[]
): CandleIntegrityResult {
  const errors: string[] = [];

  if (!Array.isArray(candles)) {
    return { valid: false, count: 0, errors: ['Candles must be an array'] };
  }

  for (let i = 0; i < candles.length; i += 1) {
    const c = candles[i];
    if (!c || typeof c !== 'object') {
      errors.push(`Candle at index ${i} is not an object`);
      continue;
    }

    if (!Number.isFinite(c.time) || !Number.isInteger(c.time)) {
      errors.push(`Candle at index ${i} has non-integer time: ${String(c.time)}`);
    }

    if (i > 0) {
      const prev = candles[i - 1];
      if (prev && Number.isFinite(prev.time) && Number.isFinite(c.time)) {
        if (c.time === prev.time) {
          errors.push(`Duplicate timestamp at index ${i}: ${c.time}`);
        } else if (c.time < prev.time) {
          errors.push(
            `Out-of-order timestamp at index ${i}: ${c.time} < ${prev.time}`
          );
        }
      }
    }

    const prices = [c.open, c.high, c.low, c.close];
    if (prices.some((p) => typeof p !== 'number' || !Number.isFinite(p) || p <= 0)) {
      errors.push(`Invalid OHLC values at index ${i} (time=${c.time})`);
    } else {
      const maxOc = Math.max(c.open, c.close);
      const minOc = Math.min(c.open, c.close);
      if (c.high < maxOc) {
        errors.push(
          `OHLC invariant violated at index ${i} (time=${c.time}): high ${c.high} < max(open, close) ${maxOc}`
        );
      }
      if (c.low > minOc) {
        errors.push(
          `OHLC invariant violated at index ${i} (time=${c.time}): low ${c.low} > min(open, close) ${minOc}`
        );
      }
      if (c.high < c.low) {
        errors.push(
          `OHLC invariant violated at index ${i} (time=${c.time}): high ${c.high} < low ${c.low}`
        );
      }
    }

    if (typeof c.volume !== 'number' || !Number.isFinite(c.volume) || c.volume < 0) {
      errors.push(`Invalid volume at index ${i} (time=${c.time}): ${String(c.volume)}`);
    }

    if (errors.length >= 25) {
      errors.push('Maximum error limit reached; remaining candles omitted');
      break;
    }
  }

  return {
    valid: errors.length === 0,
    count: candles.length,
    errors,
  };
}

export function isSupportedTimeframe(value: string): value is Timeframe {
  return (SUPPORTED_TIMEFRAMES as readonly string[]).includes(value);
}

const KNOWN_CRYPTO_QUOTES = ['USDT', 'USDC', 'FDUSD', 'BUSD', 'BTC', 'ETH', 'BNB', 'EUR', 'TRY'];

export function inferMarketProvider(symbol: string): MarketProvider {
  const upper = symbol.trim().toUpperCase();
  const defaultAsset = DEFAULT_WATCHLIST_ASSETS.find(
    (item) => item.symbol.toUpperCase() === upper || item.upstreamSymbol.toUpperCase() === upper
  );
  if (defaultAsset) {
    return defaultAsset.provider;
  }

  if (
    upper.startsWith('^') ||
    upper.includes('=') ||
    upper.includes('.') ||
    upper.includes('-')
  ) {
    return 'yahoo';
  }

  if (
    KNOWN_CRYPTO_QUOTES.some(
      (quote) => upper.length > quote.length && upper.endsWith(quote)
    )
  ) {
    return 'binance';
  }

  return 'yahoo';
}

export function resolveAssetDescriptor(
  symbol: string,
  provider?: MarketProvider,
  upstreamSymbol?: string
): Asset {
  const trimmedSymbol = symbol.trim();
  const upper = trimmedSymbol.toUpperCase();

  const defaultAsset = DEFAULT_WATCHLIST_ASSETS.find(
    (item) =>
      item.symbol.toUpperCase() === upper ||
      item.upstreamSymbol.toUpperCase() === upper
  );

  if (
    defaultAsset &&
    (!provider || provider === defaultAsset.provider) &&
    (!upstreamSymbol || upstreamSymbol.trim().toUpperCase() === defaultAsset.upstreamSymbol.toUpperCase())
  ) {
    return { ...defaultAsset };
  }

  const resolvedProvider = provider ?? inferMarketProvider(trimmedSymbol);
  const resolvedUpstream = (upstreamSymbol?.trim() || trimmedSymbol).toUpperCase();
  const normalizedSymbol =
    resolvedProvider === 'binance' ? upper : trimmedSymbol.toUpperCase();

  return {
    symbol: normalizedSymbol,
    displayName: normalizedSymbol,
    provider: resolvedProvider,
    upstreamSymbol: resolvedProvider === 'yahoo' ? (upstreamSymbol?.trim() || trimmedSymbol) : resolvedUpstream,
    category: resolvedProvider === 'binance' ? 'crypto' : 'stock',
  };
}
