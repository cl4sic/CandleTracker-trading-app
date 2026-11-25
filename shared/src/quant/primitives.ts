import type { Candle, IndicatorSourceField } from '../types.js';

/**
 * High-resolution monotonic timestamp in milliseconds without DOM or Node type dependencies.
 */
export function nowMs(): number {
  const perf = (globalThis as { performance?: { now?: () => number } }).performance;
  if (perf && typeof perf.now === 'function') {
    return perf.now();
  }
  return Date.now();
}

/**
 * Returns `true` when `value` is `NaN` or non-finite (`±Infinity`).
 * Mirrors Pine Script's `na(x)` predicate.
 */
export function isNa(value: number): boolean {
  return !Number.isFinite(value);
}

/**
 * Replaces `NaN` or non-finite values with `replacement` (default `0`).
 * Mirrors Pine Script's `nz(x, replacement)`.
 */
export function nz(value: number, replacement = 0): number {
  return Number.isFinite(value) ? value : replacement;
}

/**
 * Allocates a `Float64Array` of length `length` filled with `Number.NaN`.
 */
export function nanArray(length: number): Float64Array {
  const out = new Float64Array(Math.max(0, length));
  out.fill(Number.NaN);
  return out;
}

/**
 * Converts an internal `Float64Array` (or numeric array) to chart-safe `(number | null)[]`,
 * mapping all non-finite values (`NaN`, `Infinity`) to `null`.
 */
export function toChartValues(series: ArrayLike<number>): Array<number | null> {
  const n = series.length;
  const out = new Array<number | null>(n);
  for (let i = 0; i < n; i += 1) {
    const v = series[i]!;
    out[i] = Number.isFinite(v) ? v : null;
  }
  return out;
}

function isCandleArray(value: unknown): value is readonly Candle[] {
  if (!Array.isArray(value)) return false;
  if (value.length === 0) return true;
  const first = value[0];
  return (
    typeof first === 'object' &&
    first !== null &&
    'open' in first &&
    'high' in first &&
    'low' in first &&
    'close' in first
  );
}

/**
 * Extracts a contiguous `Float64Array` source series from OHLCV candles.
 */
export function extractSource(
  candles: readonly Candle[],
  source: IndicatorSourceField = 'close'
): Float64Array {
  const n = candles.length;
  const out = new Float64Array(n);

  for (let i = 0; i < n; i += 1) {
    const c = candles[i]!;
    switch (source) {
      case 'open':
        out[i] = c.open;
        break;
      case 'high':
        out[i] = c.high;
        break;
      case 'low':
        out[i] = c.low;
        break;
      case 'hl2':
        out[i] = (c.high + c.low) / 2;
        break;
      case 'hlc3':
        out[i] = (c.high + c.low + c.close) / 3;
        break;
      case 'ohlc4':
        out[i] = (c.open + c.high + c.low + c.close) / 4;
        break;
      case 'close':
      default:
        out[i] = c.close;
        break;
    }
  }

  return out;
}

/**
 * Computes standard Heikin Ashi candles from chronological OHLCV candles.
 */
export function heikinAshi(candles: readonly Candle[]): Candle[] {
  const n = candles.length;
  if (n === 0) return [];

  const result = new Array<Candle>(n);
  let prevHaOpen = (candles[0]!.open + candles[0]!.close) / 2;
  let prevHaClose =
    (candles[0]!.open + candles[0]!.high + candles[0]!.low + candles[0]!.close) / 4;

  result[0] = {
    time: candles[0]!.time,
    open: prevHaOpen,
    high: Math.max(candles[0]!.high, prevHaOpen, prevHaClose),
    low: Math.min(candles[0]!.low, prevHaOpen, prevHaClose),
    close: prevHaClose,
    volume: candles[0]!.volume,
  };

  for (let i = 1; i < n; i += 1) {
    const c = candles[i]!;
    const haOpen = (prevHaOpen + prevHaClose) / 2;
    const haClose = (c.open + c.high + c.low + c.close) / 4;
    result[i] = {
      time: c.time,
      open: haOpen,
      high: Math.max(c.high, haOpen, haClose),
      low: Math.min(c.low, haOpen, haClose),
      close: haClose,
      volume: c.volume,
    };
    prevHaOpen = haOpen;
    prevHaClose = haClose;
  }

  return result;
}

/**
 * Historical bar offset `series[offset]` (`series[i - offset]`).
 */
export function shift(series: ArrayLike<number>, offset = 1): Float64Array {
  const n = series.length;
  const k = Math.floor(offset);
  if (k <= 0) {
    const copy = new Float64Array(n);
    for (let i = 0; i < n; i += 1) copy[i] = series[i]!;
    return copy;
  }
  const out = nanArray(n);
  for (let i = k; i < n; i += 1) {
    out[i] = series[i - k]!;
  }
  return out;
}

/**
 * Historical bar offset for boolean series (`false` when out-of-bounds).
 */
export function shiftBool(series: readonly boolean[], offset = 1): boolean[] {
  const n = series.length;
  const k = Math.floor(offset);
  if (k <= 0) return series.slice();
  const out = new Array<boolean>(n).fill(false);
  for (let i = k; i < n; i += 1) {
    out[i] = Boolean(series[i - k]);
  }
  return out;
}

/**
 * Mirrors Pine Script `ta.change(source, length = 1)`.
 */
export function change(src: ArrayLike<number>, len = 1): Float64Array {
  const n = src.length;
  const k = Math.floor(len);
  const out = nanArray(n);
  if (k < 1) return out;

  for (let i = k; i < n; i += 1) {
    const curr = src[i]!;
    const prev = src[i - k]!;
    if (Number.isFinite(curr) && Number.isFinite(prev)) {
      out[i] = curr - prev;
    }
  }
  return out;
}

/**
 * Mirrors Pine Script `fixnan(x)`: replaces each non-finite value with the
 * nearest preceding finite value (remains `NaN` until first finite bar).
 */
export function fixnan(src: ArrayLike<number>): Float64Array {
  const n = src.length;
  const out = nanArray(n);
  let lastFinite = Number.NaN;

  for (let i = 0; i < n; i += 1) {
    const v = src[i]!;
    if (Number.isFinite(v)) {
      lastFinite = v;
      out[i] = v;
    } else if (Number.isFinite(lastFinite)) {
      out[i] = lastFinite;
    }
  }
  return out;
}

/**
 * Simple Moving Average (`ta.sma`).
 * Returns `NaN` whenever any value inside the `[i - len + 1, i]` window is non-finite.
 */
export function sma(src: ArrayLike<number>, len: number): Float64Array {
  const n = src.length;
  const length = Math.floor(len);
  const out = nanArray(n);
  if (!Number.isFinite(len) || length < 1 || n === 0) return out;

  if (length === 1) {
    for (let i = 0; i < n; i += 1) {
      const v = src[i]!;
      out[i] = Number.isFinite(v) ? v : Number.NaN;
    }
    return out;
  }

  let lastNaN = -1;
  let runningSum = 0;

  for (let i = 0; i < n; i += 1) {
    const v = src[i]!;
    if (!Number.isFinite(v)) {
      lastNaN = i;
      runningSum = 0;
      continue;
    }

    if (i - lastNaN < length) {
      runningSum += v;
      continue;
    }

    if (i - lastNaN === length) {
      // First full valid window after startup or a NaN gap: sum directly for exact precision.
      let exact = 0;
      for (let j = i - length + 1; j <= i; j += 1) {
        exact += src[j]!;
      }
      runningSum = exact;
      out[i] = runningSum / length;
      continue;
    }

    // Periodic exact resync every `length` bars avoids cumulative float64 drift.
    if (length <= 32 || (i % length === 0)) {
      let exact = 0;
      for (let j = i - length + 1; j <= i; j += 1) {
        exact += src[j]!;
      }
      runningSum = exact;
    } else {
      runningSum += v - src[i - length]!;
    }
    out[i] = runningSum / length;
  }

  return out;
}

/**
 * Exponential Moving Average (`ta.ema`).
 * Seeds the first valid value from the SMA of the first `len` consecutive finite values.
 */
export function ema(src: ArrayLike<number>, len: number): Float64Array {
  const n = src.length;
  const length = Math.floor(len);
  const out = nanArray(n);
  if (!Number.isFinite(len) || length < 1 || n === 0) return out;

  const alpha = 2 / (length + 1);
  const oneMinusAlpha = 1 - alpha;

  let prev = Number.NaN;
  let validRun = 0;
  let initSum = 0;

  for (let i = 0; i < n; i += 1) {
    const v = src[i]!;
    if (!Number.isFinite(v)) {
      prev = Number.NaN;
      validRun = 0;
      initSum = 0;
      continue;
    }

    if (Number.isFinite(prev)) {
      prev = alpha * v + oneMinusAlpha * prev;
      out[i] = prev;
    } else {
      validRun += 1;
      initSum += v;
      if (validRun === length) {
        prev = initSum / length;
        out[i] = prev;
      }
    }
  }

  return out;
}

/**
 * Wilder's Running Moving Average (`ta.rma`).
 * `alpha = 1 / len`, seeded with the SMA of the first `len` consecutive finite values.
 */
export function rma(src: ArrayLike<number>, len: number): Float64Array {
  const n = src.length;
  const length = Math.floor(len);
  const out = nanArray(n);
  if (!Number.isFinite(len) || length < 1 || n === 0) return out;

  let prev = Number.NaN;
  let validRun = 0;
  let initSum = 0;

  for (let i = 0; i < n; i += 1) {
    const v = src[i]!;
    if (!Number.isFinite(v)) {
      prev = Number.NaN;
      validRun = 0;
      initSum = 0;
      continue;
    }

    if (Number.isFinite(prev)) {
      prev = (prev * (length - 1) + v) / length;
      out[i] = prev;
    } else {
      validRun += 1;
      initSum += v;
      if (validRun === length) {
        prev = initSum / length;
        out[i] = prev;
      }
    }
  }

  return out;
}

/**
 * Linearly Weighted Moving Average (`ta.wma`).
 * Weights `1, 2, ..., len` with divisor `len * (len + 1) / 2`.
 */
export function wma(src: ArrayLike<number>, len: number): Float64Array {
  const n = src.length;
  const length = Math.floor(len);
  const out = nanArray(n);
  if (!Number.isFinite(len) || length < 1 || n === 0) return out;

  const denom = (length * (length + 1)) / 2;
  let lastNaN = -1;

  for (let i = 0; i < n; i += 1) {
    const v = src[i]!;
    if (!Number.isFinite(v)) {
      lastNaN = i;
      continue;
    }
    if (i - lastNaN < length) {
      continue;
    }

    let weightedSum = 0;
    for (let k = 0; k < length; k += 1) {
      weightedSum += (length - k) * src[i - k]!;
    }
    out[i] = weightedSum / denom;
  }

  return out;
}

/**
 * Hull Moving Average (`ta.hma`).
 */
export function hma(src: ArrayLike<number>, len: number): Float64Array {
  const n = src.length;
  const length = Math.floor(len);
  if (!Number.isFinite(len) || length < 1 || n === 0) return nanArray(n);

  const halfLen = Math.max(1, Math.floor(length / 2));
  const sqrtLen = Math.max(1, Math.round(Math.sqrt(length)));

  const wHalf = wma(src, halfLen);
  const wFull = wma(src, length);
  const diff = nanArray(n);

  for (let i = 0; i < n; i += 1) {
    const a = wHalf[i]!;
    const b = wFull[i]!;
    if (Number.isFinite(a) && Number.isFinite(b)) {
      diff[i] = 2 * a - b;
    }
  }

  return wma(diff, sqrtLen);
}

/**
 * Double Exponential Moving Average (`DEMA`).
 */
export function dema(src: ArrayLike<number>, len: number): Float64Array {
  const n = src.length;
  const e1 = ema(src, len);
  const e2 = ema(e1, len);
  const out = nanArray(n);

  for (let i = 0; i < n; i += 1) {
    const v1 = e1[i]!;
    const v2 = e2[i]!;
    if (Number.isFinite(v1) && Number.isFinite(v2)) {
      out[i] = 2 * v1 - v2;
    }
  }
  return out;
}

/**
 * Triple Exponential Moving Average (`TEMA`).
 */
export function tema(src: ArrayLike<number>, len: number): Float64Array {
  const n = src.length;
  const e1 = ema(src, len);
  const e2 = ema(e1, len);
  const e3 = ema(e2, len);
  const out = nanArray(n);

  for (let i = 0; i < n; i += 1) {
    const v1 = e1[i]!;
    const v2 = e2[i]!;
    const v3 = e3[i]!;
    if (Number.isFinite(v1) && Number.isFinite(v2) && Number.isFinite(v3)) {
      out[i] = 3 * (v1 - v2) + v3;
    }
  }
  return out;
}

/**
 * Tillson T3 Moving Average (`f_t3` in BackQuant Pine Script).
 * Uses 6-EMA cascade with default volume factor `0.7`.
 */
export function t3(src: ArrayLike<number>, len: number, vFactor = 0.7): Float64Array {
  const n = src.length;
  if (!Number.isFinite(vFactor)) return nanArray(n);

  const e1 = ema(src, len);
  const e2 = ema(e1, len);
  const e3 = ema(e2, len);
  const e4 = ema(e3, len);
  const e5 = ema(e4, len);
  const e6 = ema(e5, len);

  const b = vFactor;
  const b2 = b * b;
  const b3 = b2 * b;
  const c1 = -b3;
  const c2 = 3 * b2 + 3 * b3;
  const c3 = -6 * b2 - 3 * b - 3 * b3;
  const c4 = 1 + 3 * b + b3 + 3 * b2;

  const out = nanArray(n);
  for (let i = 0; i < n; i += 1) {
    const v3 = e3[i]!;
    const v4 = e4[i]!;
    const v5 = e5[i]!;
    const v6 = e6[i]!;
    if (
      Number.isFinite(v3) &&
      Number.isFinite(v4) &&
      Number.isFinite(v5) &&
      Number.isFinite(v6)
    ) {
      out[i] = c1 * v6 + c2 * v5 + c3 * v4 + c4 * v3;
    }
  }
  return out;
}

/**
 * Arnaud Legoux Moving Average (`ta.alma`).
 * Precomputes Gaussian kernel weights once per call.
 */
export function alma(
  src: ArrayLike<number>,
  len: number,
  offset = 0,
  sigma = 6
): Float64Array {
  const n = src.length;
  const length = Math.floor(len);
  const out = nanArray(n);
  if (!Number.isFinite(len) || length < 1 || !Number.isFinite(offset) || !Number.isFinite(sigma) || n === 0) {
    return out;
  }

  if (length === 1) {
    for (let i = 0; i < n; i += 1) {
      const v = src[i]!;
      out[i] = Number.isFinite(v) ? v : Number.NaN;
    }
    return out;
  }

  const m = offset * (length - 1);
  const safeSigma = sigma > 0 ? sigma : 1e-6;
  const s = length / safeSigma;
  const twoS2 = 2 * s * s;

  const weights = new Float64Array(length);
  let norm = 0;
  for (let j = 0; j < length; j += 1) {
    const d = j - m;
    const w = Math.exp(-(d * d) / twoS2);
    weights[j] = w;
    norm += w;
  }
  if (norm > 0) {
    for (let j = 0; j < length; j += 1) {
      weights[j] = weights[j]! / norm;
    }
  }

  let lastNaN = -1;
  for (let i = 0; i < n; i += 1) {
    const v = src[i]!;
    if (!Number.isFinite(v)) {
      lastNaN = i;
      continue;
    }
    if (i - lastNaN < length) {
      continue;
    }

    const start = i - length + 1;
    let sum = 0;
    for (let j = 0; j < length; j += 1) {
      sum += src[start + j]! * weights[j]!;
    }
    out[i] = sum;
  }

  return out;
}

/**
 * Ordinary Least Squares Linear Regression (`ta.linreg(src, len, offset)`).
 */
export function linreg(src: ArrayLike<number>, len: number, offset = 0): Float64Array {
  const n = src.length;
  const length = Math.floor(len);
  const out = nanArray(n);
  if (!Number.isFinite(len) || length < 1 || !Number.isFinite(offset) || n === 0) {
    return out;
  }

  if (length === 1) {
    for (let i = 0; i < n; i += 1) {
      const v = src[i]!;
      out[i] = Number.isFinite(v) ? v : Number.NaN;
    }
    return out;
  }

  const meanX = (length - 1) / 2;
  const varX = (length * (length * length - 1)) / 12;
  const targetDx = length - 1 - offset - meanX;
  let lastNaN = -1;

  for (let i = 0; i < n; i += 1) {
    const v = src[i]!;
    if (!Number.isFinite(v)) {
      lastNaN = i;
      continue;
    }
    if (i - lastNaN < length) {
      continue;
    }

    const start = i - length + 1;
    let sumY = 0;
    for (let j = 0; j < length; j += 1) {
      sumY += src[start + j]!;
    }
    const meanY = sumY / length;

    let covXY = 0;
    for (let j = 0; j < length; j += 1) {
      covXY += (j - meanX) * (src[start + j]! - meanY);
    }

    const slope = covXY / varX;
    out[i] = meanY + slope * targetDx;
  }

  return out;
}

/**
 * True Range (`ta.tr`).
 * Matches Pine Script default `ta.tr` (`handleNa = false`), returning `NaN` at bar `0`
 * because `close[-1]` is `na`, or `high[0] - low[0]` when `handleNa = true`.
 */
export function tr(
  candles: readonly Candle[],
  handleNa?: boolean
): Float64Array;
export function tr(
  high: ArrayLike<number>,
  low: ArrayLike<number>,
  close: ArrayLike<number>,
  handleNa?: boolean
): Float64Array;
export function tr(
  candlesOrHigh: readonly Candle[] | ArrayLike<number>,
  lowOrHandleNa?: ArrayLike<number> | boolean,
  closeArg?: ArrayLike<number>,
  handleNaArg = false
): Float64Array {
  let high: ArrayLike<number>;
  let low: ArrayLike<number>;
  let close: ArrayLike<number>;
  let handleNa: boolean;

  if (isCandleArray(candlesOrHigh)) {
    const n = candlesOrHigh.length;
    const h = new Float64Array(n);
    const l = new Float64Array(n);
    const c = new Float64Array(n);
    for (let i = 0; i < n; i += 1) {
      const bar = candlesOrHigh[i]!;
      h[i] = bar.high;
      l[i] = bar.low;
      c[i] = bar.close;
    }
    high = h;
    low = l;
    close = c;
    handleNa = typeof lowOrHandleNa === 'boolean' ? lowOrHandleNa : false;
  } else {
    high = candlesOrHigh;
    low = lowOrHandleNa as ArrayLike<number>;
    close = closeArg as ArrayLike<number>;
    handleNa = handleNaArg;
  }

  const n = Math.min(high.length, low.length, close.length);
  const out = nanArray(n);
  if (n === 0) return out;

  if (handleNa && Number.isFinite(high[0]!) && Number.isFinite(low[0]!)) {
    out[0] = high[0]! - low[0]!;
  }

  for (let i = 1; i < n; i += 1) {
    const h = high[i]!;
    const l = low[i]!;
    const prevC = close[i - 1]!;
    if (!Number.isFinite(h) || !Number.isFinite(l)) continue;

    if (Number.isFinite(prevC)) {
      out[i] = Math.max(h - l, Math.abs(h - prevC), Math.abs(l - prevC));
    } else if (handleNa) {
      out[i] = h - l;
    }
  }

  return out;
}

/**
 * Relative Strength Index (`ta.rsi`) using Wilder's `rma`.
 */
export function rsi(src: ArrayLike<number>, len = 14): Float64Array {
  const n = src.length;
  const length = Math.floor(len);
  const out = nanArray(n);
  if (!Number.isFinite(len) || length < 1 || n === 0) return out;

  const gains = nanArray(n);
  const losses = nanArray(n);
  for (let i = 1; i < n; i += 1) {
    const curr = src[i]!;
    const prev = src[i - 1]!;
    if (Number.isFinite(curr) && Number.isFinite(prev)) {
      const diff = curr - prev;
      gains[i] = diff > 0 ? diff : 0;
      losses[i] = diff < 0 ? -diff : 0;
    }
  }

  const up = rma(gains, length);
  const down = rma(losses, length);

  for (let i = 0; i < n; i += 1) {
    const u = up[i]!;
    const d = down[i]!;
    if (!Number.isFinite(u) || !Number.isFinite(d)) continue;
    if (u === 0 && d === 0) {
      out[i] = 50;
    } else if (d === 0) {
      out[i] = 100;
    } else if (u === 0) {
      out[i] = 0;
    } else {
      out[i] = 100 - 100 / (1 + u / d);
    }
  }

  return out;
}

export interface DirmovResult {
  plus: Float64Array;
  minus: Float64Array;
  truerange: Float64Array;
}

/**
 * Directional Movement (`dirmov` from `ao_norm_adx.pine`).
 * Uses `rma(tr, len)` and `fixnan` on `100 * rma(DM, len) / truerange`.
 */
export function dirmov(
  high: ArrayLike<number>,
  low: ArrayLike<number>,
  close: ArrayLike<number>,
  len = 14
): DirmovResult {
  const n = Math.min(high.length, low.length, close.length);
  const length = Math.floor(len);
  if (!Number.isFinite(len) || length < 1 || n === 0) {
    return {
      plus: nanArray(n),
      minus: nanArray(n),
      truerange: nanArray(n),
    };
  }

  const up = change(high, 1);
  const down = nanArray(n);
  for (let i = 1; i < n; i += 1) {
    const currL = low[i]!;
    const prevL = low[i - 1]!;
    if (Number.isFinite(currL) && Number.isFinite(prevL)) {
      down[i] = -(currL - prevL);
    }
  }

  const plusDM = nanArray(n);
  const minusDM = nanArray(n);
  for (let i = 0; i < n; i += 1) {
    const u = up[i]!;
    const d = down[i]!;
    if (Number.isFinite(u) && Number.isFinite(d)) {
      plusDM[i] = u > d && u > 0 ? u : 0;
      minusDM[i] = d > u && d > 0 ? d : 0;
    }
  }

  const trueRange = tr(high, low, close, false);
  const truerange = rma(trueRange, length);
  const plusRma = rma(plusDM, length);
  const minusRma = rma(minusDM, length);

  const rawPlus = nanArray(n);
  const rawMinus = nanArray(n);
  for (let i = 0; i < n; i += 1) {
    const trVal = truerange[i]!;
    const pVal = plusRma[i]!;
    const mVal = minusRma[i]!;
    if (Number.isFinite(trVal) && trVal !== 0) {
      if (Number.isFinite(pVal)) rawPlus[i] = (100 * pVal) / trVal;
      if (Number.isFinite(mVal)) rawMinus[i] = (100 * mVal) / trVal;
    }
  }

  return {
    plus: fixnan(rawPlus),
    minus: fixnan(rawMinus),
    truerange,
  };
}

export interface DmiResult {
  adx: Float64Array;
  plus: Float64Array;
  minus: Float64Array;
}

/**
 * Computes ADX, +DI and -DI matching `ao_norm_adx.pine`.
 */
export function dmi(
  candles: readonly Candle[],
  diLen?: number,
  adxLen?: number
): DmiResult;
export function dmi(
  high: ArrayLike<number>,
  low: ArrayLike<number>,
  close: ArrayLike<number>,
  diLen?: number,
  adxLen?: number
): DmiResult;
export function dmi(
  candlesOrHigh: readonly Candle[] | ArrayLike<number>,
  lowOrDiLen?: ArrayLike<number> | number,
  closeOrAdxLen?: ArrayLike<number> | number,
  diLenArg = 14,
  adxLenArg = 14
): DmiResult {
  let high: ArrayLike<number>;
  let low: ArrayLike<number>;
  let close: ArrayLike<number>;
  let diLen: number;
  let adxLen: number;

  if (isCandleArray(candlesOrHigh)) {
    const n = candlesOrHigh.length;
    const h = new Float64Array(n);
    const l = new Float64Array(n);
    const c = new Float64Array(n);
    for (let i = 0; i < n; i += 1) {
      const bar = candlesOrHigh[i]!;
      h[i] = bar.high;
      l[i] = bar.low;
      c[i] = bar.close;
    }
    high = h;
    low = l;
    close = c;
    diLen = typeof lowOrDiLen === 'number' ? lowOrDiLen : 14;
    adxLen = typeof closeOrAdxLen === 'number' ? closeOrAdxLen : 14;
  } else {
    high = candlesOrHigh;
    low = lowOrDiLen as ArrayLike<number>;
    close = closeOrAdxLen as ArrayLike<number>;
    diLen = diLenArg;
    adxLen = adxLenArg;
  }

  const n = Math.min(high.length, low.length, close.length);
  const { plus, minus } = dirmov(high, low, close, diLen);
  const dx = nanArray(n);

  for (let i = 0; i < n; i += 1) {
    const p = plus[i]!;
    const m = minus[i]!;
    if (Number.isFinite(p) && Number.isFinite(m)) {
      const sum = p + m;
      dx[i] = Math.abs(p - m) / (sum === 0 ? 1 : sum);
    }
  }

  const dxRma = rma(dx, adxLen);
  const adxSeries = nanArray(n);
  for (let i = 0; i < n; i += 1) {
    const v = dxRma[i]!;
    if (Number.isFinite(v)) {
      adxSeries[i] = 100 * v;
    }
  }

  return { adx: adxSeries, plus, minus };
}

/**
 * Average Directional Index (`adx` from `ao_norm_adx.pine`).
 */
export function adx(
  candles: readonly Candle[],
  diLen?: number,
  adxLen?: number
): Float64Array;
export function adx(
  high: ArrayLike<number>,
  low: ArrayLike<number>,
  close: ArrayLike<number>,
  diLen?: number,
  adxLen?: number
): Float64Array;
export function adx(
  candlesOrHigh: readonly Candle[] | ArrayLike<number>,
  lowOrDiLen?: ArrayLike<number> | number,
  closeOrAdxLen?: ArrayLike<number> | number,
  diLenArg = 14,
  adxLenArg = 14
): Float64Array {
  if (isCandleArray(candlesOrHigh)) {
    return dmi(
      candlesOrHigh,
      typeof lowOrDiLen === 'number' ? lowOrDiLen : 14,
      typeof closeOrAdxLen === 'number' ? closeOrAdxLen : 14
    ).adx;
  }
  return dmi(
    candlesOrHigh,
    lowOrDiLen as ArrayLike<number>,
    closeOrAdxLen as ArrayLike<number>,
    diLenArg,
    adxLenArg
  ).adx;
}

/**
 * Awesome Oscillator (`sma(hl2, 5) - sma(hl2, 34)`).
 */
export function ao(candles: readonly Candle[]): Float64Array;
export function ao(high: ArrayLike<number>, low: ArrayLike<number>): Float64Array;
export function ao(
  candlesOrHigh: readonly Candle[] | ArrayLike<number>,
  lowArg?: ArrayLike<number>
): Float64Array {
  let hl2: Float64Array;
  if (isCandleArray(candlesOrHigh)) {
    const n = candlesOrHigh.length;
    hl2 = new Float64Array(n);
    for (let i = 0; i < n; i += 1) {
      const c = candlesOrHigh[i]!;
      hl2[i] = (c.high + c.low) / 2;
    }
  } else {
    const high = candlesOrHigh;
    const low = lowArg as ArrayLike<number>;
    const n = Math.min(high.length, low.length);
    hl2 = new Float64Array(n);
    for (let i = 0; i < n; i += 1) {
      hl2[i] = (high[i]! + low[i]!) / 2;
    }
  }

  const fast = sma(hl2, 5);
  const slow = sma(hl2, 34);
  const out = nanArray(hl2.length);
  for (let i = 0; i < hl2.length; i += 1) {
    const f = fast[i]!;
    const s = slow[i]!;
    if (Number.isFinite(f) && Number.isFinite(s)) {
      out[i] = f - s;
    }
  }
  return out;
}

/**
 * Sliding-window maximum (`ta.highest(src, len)`).
 * Returns `NaN` if `i < len - 1` or any value inside `[i - len + 1, i]` is non-finite.
 */
export function highest(src: ArrayLike<number>, len: number): Float64Array {
  const n = src.length;
  const length = Math.floor(len);
  const out = nanArray(n);
  if (!Number.isFinite(len) || length < 1 || n === 0) return out;

  const deque = new Int32Array(n);
  let head = 0;
  let tail = 0;
  let lastNaN = -1;

  for (let i = 0; i < n; i += 1) {
    const v = src[i]!;
    if (!Number.isFinite(v)) {
      lastNaN = i;
      head = 0;
      tail = 0;
      continue;
    }

    const windowStart = i - length + 1;
    while (head < tail && deque[head]! < windowStart) {
      head += 1;
    }
    while (head < tail && src[deque[tail - 1]!]! <= v) {
      tail -= 1;
    }
    deque[tail] = i;
    tail += 1;

    if (i - lastNaN >= length) {
      out[i] = src[deque[head]!]!;
    }
  }

  return out;
}

/**
 * Sliding-window minimum (`ta.lowest(src, len)`).
 * Returns `NaN` if `i < len - 1` or any value inside `[i - len + 1, i]` is non-finite.
 */
export function lowest(src: ArrayLike<number>, len: number): Float64Array {
  const n = src.length;
  const length = Math.floor(len);
  const out = nanArray(n);
  if (!Number.isFinite(len) || length < 1 || n === 0) return out;

  const deque = new Int32Array(n);
  let head = 0;
  let tail = 0;
  let lastNaN = -1;

  for (let i = 0; i < n; i += 1) {
    const v = src[i]!;
    if (!Number.isFinite(v)) {
      lastNaN = i;
      head = 0;
      tail = 0;
      continue;
    }

    const windowStart = i - length + 1;
    while (head < tail && deque[head]! < windowStart) {
      head += 1;
    }
    while (head < tail && src[deque[tail - 1]!]! >= v) {
      tail -= 1;
    }
    deque[tail] = i;
    tail += 1;

    if (i - lastNaN >= length) {
      out[i] = src[deque[head]!]!;
    }
  }

  return out;
}

/**
 * Rolling population standard deviation (`ta.stdev(src, len)`).
 */
export function stdev(src: ArrayLike<number>, len: number): Float64Array {
  const n = src.length;
  const length = Math.floor(len);
  const out = nanArray(n);
  if (!Number.isFinite(len) || length < 1 || n === 0) return out;

  const mean = sma(src, length);
  for (let i = length - 1; i < n; i += 1) {
    const m = mean[i]!;
    if (!Number.isFinite(m)) continue;
    let sumSq = 0;
    let valid = true;
    for (let j = i - length + 1; j <= i; j += 1) {
      const v = src[j]!;
      if (!Number.isFinite(v)) {
        valid = false;
        break;
      }
      const d = v - m;
      sumSq += d * d;
    }
    if (valid) {
      out[i] = Math.sqrt(sumSq / length);
    }
  }

  return out;
}

/**
 * Pivot High (`ta.pivothigh(src, lbL, lbR)`).
 * Confirmed at bar `i`, evaluating candidate pivot at `p = i - lbR`.
 * Requires all bars in `[p - lbL, i]` to be finite.
 * Tie-breaking matches Pine Script: left neighbors may be `<= src[p]`,
 * right neighbors must be strictly `< src[p]`.
 */
export function pivothigh(src: ArrayLike<number>, lbL: number, lbR: number): Float64Array {
  const n = src.length;
  const left = Math.floor(lbL);
  const right = Math.floor(lbR);
  const out = nanArray(n);
  if (left < 0 || right < 0 || n === 0) return out;

  for (let i = left + right; i < n; i += 1) {
    const p = i - right;
    const pivotVal = src[p]!;
    if (!Number.isFinite(pivotVal)) continue;

    let valid = true;
    for (let k = p - left; k < p; k += 1) {
      const v = src[k]!;
      if (!Number.isFinite(v) || v > pivotVal) {
        valid = false;
        break;
      }
    }
    if (!valid) continue;

    for (let k = p + 1; k <= i; k += 1) {
      const v = src[k]!;
      if (!Number.isFinite(v) || v >= pivotVal) {
        valid = false;
        break;
      }
    }

    if (valid) {
      out[i] = pivotVal;
    }
  }

  return out;
}

/**
 * Pivot Low (`ta.pivotlow(src, lbL, lbR)`).
 * Confirmed at bar `i`, evaluating candidate pivot at `p = i - lbR`.
 * Requires all bars in `[p - lbL, i]` to be finite.
 * Tie-breaking matches Pine Script: left neighbors may be `>= src[p]`,
 * right neighbors must be strictly `> src[p]`.
 */
export function pivotlow(src: ArrayLike<number>, lbL: number, lbR: number): Float64Array {
  const n = src.length;
  const left = Math.floor(lbL);
  const right = Math.floor(lbR);
  const out = nanArray(n);
  if (left < 0 || right < 0 || n === 0) return out;

  for (let i = left + right; i < n; i += 1) {
    const p = i - right;
    const pivotVal = src[p]!;
    if (!Number.isFinite(pivotVal)) continue;

    let valid = true;
    for (let k = p - left; k < p; k += 1) {
      const v = src[k]!;
      if (!Number.isFinite(v) || v < pivotVal) {
        valid = false;
        break;
      }
    }
    if (!valid) continue;

    for (let k = p + 1; k <= i; k += 1) {
      const v = src[k]!;
      if (!Number.isFinite(v) || v <= pivotVal) {
        valid = false;
        break;
      }
    }

    if (valid) {
      out[i] = pivotVal;
    }
  }

  return out;
}

/**
 * Mirrors Pine Script `ta.crossover(a, b)`: `a[i] > b[i] && a[i - 1] <= b[i - 1]`.
 */
export function crossover(
  a: ArrayLike<number>,
  b: ArrayLike<number> | number
): boolean[] {
  const isScalar = typeof b === 'number';
  const n = isScalar ? a.length : Math.min(a.length, b.length);
  const out = new Array<boolean>(n).fill(false);
  if (n < 2) return out;
  if (isScalar && !Number.isFinite(b)) return out;

  for (let i = 1; i < n; i += 1) {
    const aCurr = a[i]!;
    const aPrev = a[i - 1]!;
    const bCurr = isScalar ? b : b[i]!;
    const bPrev = isScalar ? b : b[i - 1]!;
    if (
      Number.isFinite(aCurr) &&
      Number.isFinite(aPrev) &&
      Number.isFinite(bCurr) &&
      Number.isFinite(bPrev)
    ) {
      out[i] = aCurr > bCurr && aPrev <= bPrev;
    }
  }

  return out;
}

/**
 * Mirrors Pine Script `ta.crossunder(a, b)`: `a[i] < b[i] && a[i - 1] >= b[i - 1]`.
 */
export function crossunder(
  a: ArrayLike<number>,
  b: ArrayLike<number> | number
): boolean[] {
  const isScalar = typeof b === 'number';
  const n = isScalar ? a.length : Math.min(a.length, b.length);
  const out = new Array<boolean>(n).fill(false);
  if (n < 2) return out;
  if (isScalar && !Number.isFinite(b)) return out;

  for (let i = 1; i < n; i += 1) {
    const aCurr = a[i]!;
    const aPrev = a[i - 1]!;
    const bCurr = isScalar ? b : b[i]!;
    const bPrev = isScalar ? b : b[i - 1]!;
    if (
      Number.isFinite(aCurr) &&
      Number.isFinite(aPrev) &&
      Number.isFinite(bCurr) &&
      Number.isFinite(bPrev)
    ) {
      out[i] = aCurr < bCurr && aPrev >= bPrev;
    }
  }

  return out;
}

/**
 * Mirrors Pine Script `ta.valuewhen(condition, source, occurrence)`.
 * `occurrence = 0` returns `source` at the most recent bar `<= i` where `condition` was `true`.
 */
export function valuewhen(
  condition: readonly boolean[],
  source: ArrayLike<number>,
  occurrence = 0
): Float64Array {
  const n = Math.min(condition.length, source.length);
  const occ = Math.floor(occurrence);
  const out = nanArray(n);
  if (occ < 0 || n === 0) return out;

  const ring = new Float64Array(occ + 1);
  let count = 0;

  for (let i = 0; i < n; i += 1) {
    if (condition[i]) {
      ring[count % (occ + 1)] = source[i]!;
      count += 1;
    }
    if (count > occ) {
      const targetSlot = (count - 1 - occ) % (occ + 1);
      out[i] = ring[targetSlot]!;
    }
  }

  return out;
}

/**
 * Mirrors Pine Script `ta.barssince(condition)`.
 * Returns `0` on the bar where `condition` is `true`, incrementing by `1` on subsequent bars,
 * and `NaN` before the first `true` bar.
 */
export function barssince(condition: readonly boolean[]): Float64Array {
  const n = condition.length;
  const out = nanArray(n);
  let lastTrue = -1;

  for (let i = 0; i < n; i += 1) {
    if (condition[i]) {
      lastTrue = i;
      out[i] = 0;
    } else if (lastTrue >= 0) {
      out[i] = i - lastTrue;
    }
  }

  return out;
}

/**
 * Volume-Weighted Moving Average (`ta.vwma(src, len)`).
 */
export function vwma(
  src: ArrayLike<number>,
  volume: ArrayLike<number>,
  len: number
): Float64Array {
  const n = Math.min(src.length, volume.length);
  const length = Math.floor(len);
  const out = nanArray(n);
  if (!Number.isFinite(len) || length < 1 || n === 0) return out;

  const weighted = nanArray(n);
  for (let i = 0; i < n; i += 1) {
    const s = src[i]!;
    const v = volume[i]!;
    if (Number.isFinite(s) && Number.isFinite(v)) {
      weighted[i] = s * v;
    }
  }
  const num = sma(weighted, length);
  const den = sma(volume, length);
  for (let i = 0; i < n; i += 1) {
    const a = num[i]!;
    const b = den[i]!;
    if (Number.isFinite(a) && Number.isFinite(b) && b !== 0) {
      out[i] = a / b;
    }
  }
  return out;
}

/**
 * Money Flow Index (`ta.mfi(hlc3, len)`), returning values in `[0, 100]`.
 */
export function mfi(
  high: ArrayLike<number>,
  low: ArrayLike<number>,
  close: ArrayLike<number>,
  volume: ArrayLike<number>,
  len: number
): Float64Array {
  const n = Math.min(high.length, low.length, close.length, volume.length);
  const length = Math.floor(len);
  const out = nanArray(n);
  if (!Number.isFinite(len) || length < 1 || n === 0) return out;

  const tp = nanArray(n);
  for (let i = 0; i < n; i += 1) {
    const h = high[i]!;
    const l = low[i]!;
    const c = close[i]!;
    if (Number.isFinite(h) && Number.isFinite(l) && Number.isFinite(c)) {
      tp[i] = (h + l + c) / 3;
    }
  }

  const posFlow = new Float64Array(n);
  const negFlow = new Float64Array(n);
  for (let i = 1; i < n; i += 1) {
    const curr = tp[i]!;
    const prev = tp[i - 1]!;
    const vol = volume[i]!;
    if (!Number.isFinite(curr) || !Number.isFinite(prev) || !Number.isFinite(vol)) {
      continue;
    }
    const raw = curr * vol;
    if (curr > prev) {
      posFlow[i] = raw;
    } else if (curr < prev) {
      negFlow[i] = raw;
    }
  }

  for (let i = length; i < n; i += 1) {
    let posSum = 0;
    let negSum = 0;
    for (let j = i - length + 1; j <= i; j += 1) {
      posSum += posFlow[j]!;
      negSum += negFlow[j]!;
    }
    if (negSum === 0) {
      out[i] = posSum > 0 ? 100 : 50;
    } else {
      out[i] = 100 - 100 / (1 + posSum / negSum);
    }
  }

  return out;
}

/**
 * Raw Stochastic Oscillator (`ta.stoch(src, high, low, len)`), returning values in `[0, 100]`.
 */
export function stoch(
  src: ArrayLike<number>,
  high: ArrayLike<number>,
  low: ArrayLike<number>,
  len: number
): Float64Array {
  const n = Math.min(src.length, high.length, low.length);
  const length = Math.floor(len);
  const out = nanArray(n);
  if (!Number.isFinite(len) || length < 1 || n === 0) return out;

  const hh = highest(high, length);
  const ll = lowest(low, length);
  for (let i = 0; i < n; i += 1) {
    const s = src[i]!;
    const h = hh[i]!;
    const l = ll[i]!;
    if (Number.isFinite(s) && Number.isFinite(h) && Number.isFinite(l)) {
      const range = h - l;
      out[i] = range > 0 ? ((s - l) / range) * 100 : 50;
    }
  }
  return out;
}
