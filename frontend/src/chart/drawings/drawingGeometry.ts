import type {
  Candle,
  DrawingAnchor,
  DrawingLineStyle,
  DrawingObject,
} from '@candletracker/shared';

export interface ScreenPoint {
  x: number;
  y: number;
}

export interface ChartProjection {
  timeToX: (time: number) => number | null;
  priceToY: (price: number) => number | null;
  xToTime?: (x: number) => number | null;
  yToPrice?: (y: number) => number | null;
  logicalToX?: (logical: number) => number | null;
  xToLogical?: (x: number) => number | null;
  candles?: readonly Candle[];
  width: number;
  height: number;
  isLogarithmic: boolean;
}

export type PointerInputType = 'mouse' | 'touch' | 'pen';

export interface DrawingHitResult {
  drawingId: string;
  part: 'anchor' | 'body';
  anchorIndex?: number;
  distance: number;
}

export interface ChannelScreenGeometry {
  line1: [ScreenPoint, ScreenPoint];
  line2: [ScreenPoint, ScreenPoint];
  midline: [ScreenPoint, ScreenPoint];
  polygon: [ScreenPoint, ScreenPoint, ScreenPoint, ScreenPoint];
}

export interface RulerMetrics {
  priceDelta: number;
  percentChange: number;
  bars: number;
  durationSec: number;
  durationFormatted: string;
  isPositive: boolean;
}

export interface TextBoxBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface OhlcSnapResult {
  time: number;
  price: number;
  level: 'open' | 'high' | 'low' | 'close';
  snapped: boolean;
}

export interface SwingSnapResult {
  time: number;
  price: number;
  kind: 'high' | 'low';
  candleIndex: number;
}

export interface PositionMetrics {
  isLong: boolean;
  entryPrice: number;
  tpPrice: number;
  slPrice: number;
  profitDiff: number;
  profitPct: number;
  riskDiff: number;
  riskPct: number;
  riskRewardRatio: number;
}

export function getHitTolerancePx(pointerType: PointerInputType = 'mouse'): {
  body: number;
  anchor: number;
} {
  if (pointerType === 'touch') {
    return { body: 20, anchor: 24 };
  }
  if (pointerType === 'pen') {
    return { body: 12, anchor: 14 };
  }
  return { body: 8, anchor: 10 };
}

export function inferMedianBarIntervalSec(candles: readonly Candle[]): number {
  if (candles.length < 2) return 3600;
  const sampleCount = Math.min(candles.length - 1, 32);
  const diffs: number[] = [];
  for (let i = candles.length - sampleCount; i < candles.length; i += 1) {
    const dt = candles[i]!.time - candles[i - 1]!.time;
    if (Number.isFinite(dt) && dt > 0) {
      diffs.push(dt);
    }
  }
  if (diffs.length === 0) return 3600;
  diffs.sort((a, b) => a - b);
  return diffs[Math.floor(diffs.length / 2)]!;
}

/**
 * Finds the continuous logical bar index corresponding to a UTC timestamp (seconds).
 * Supports exact matches, fractional interior timestamps, and extrapolation beyond endpoints.
 */
export function resolveTimeToLogical(
  time: number,
  candles: readonly Candle[]
): number | null {
  const n = candles.length;
  if (n === 0 || !Number.isFinite(time)) return null;
  if (n === 1) {
    const dt = 3600;
    return (time - candles[0]!.time) / dt;
  }

  const firstTime = candles[0]!.time;
  const lastTime = candles[n - 1]!.time;
  const stepSec = inferMedianBarIntervalSec(candles);

  if (time <= firstTime) {
    return (time - firstTime) / stepSec;
  }
  if (time >= lastTime) {
    return n - 1 + (time - lastTime) / stepSec;
  }

  let lo = 0;
  let hi = n - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    const midTime = candles[mid]!.time;
    if (midTime === time) return mid;
    if (midTime < time) {
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }

  // `hi` < `lo` and candles[hi].time < time < candles[lo].time
  const tLo = candles[hi]!.time;
  const tHi = candles[lo]!.time;
  const span = tHi - tLo;
  if (span <= 0) return hi;
  return hi + (time - tLo) / span;
}

export function resolveLogicalToTime(
  logical: number,
  candles: readonly Candle[]
): number | null {
  const n = candles.length;
  if (n === 0 || !Number.isFinite(logical)) return null;
  const stepSec = inferMedianBarIntervalSec(candles);

  if (logical <= 0) {
    return Math.round(candles[0]!.time + logical * stepSec);
  }
  if (logical >= n - 1) {
    return Math.round(candles[n - 1]!.time + (logical - (n - 1)) * stepSec);
  }

  const idxLo = Math.floor(logical);
  const idxHi = Math.min(n - 1, idxLo + 1);
  const frac = logical - idxLo;
  return Math.round(
    candles[idxLo]!.time + frac * (candles[idxHi]!.time - candles[idxLo]!.time)
  );
}

/**
 * Resolves a market timestamp (seconds) to a screen X coordinate, falling back to
 * continuous logical interpolation/extrapolation when the anchor falls off-range
 * or between discrete bars.
 */
export function resolveTimeToX(
  time: number,
  projection: ChartProjection
): number | null {
  const direct = projection.timeToX(time);
  if (direct !== null && Number.isFinite(direct)) {
    return direct;
  }

  const candles = projection.candles;
  if (!candles || candles.length === 0) return null;

  const logical = resolveTimeToLogical(time, candles);
  if (logical === null) return null;

  if (projection.logicalToX) {
    // LWC v5 `logicalToCoordinate` requires integer logical indices (returns 0 on fractions).
    // Always query integer endpoints and linearly interpolate fractional bar positions across timeframes.
    const baseIdx = Math.floor(logical);
    const frac = logical - baseIdx;
    const xBase = projection.logicalToX(baseIdx);
    if (Math.abs(frac) < 1e-9) {
      if (xBase !== null && Number.isFinite(xBase)) {
        return xBase;
      }
    } else {
      const xNext = projection.logicalToX(baseIdx + 1);
      if (
        xBase !== null &&
        xNext !== null &&
        Number.isFinite(xBase) &&
        Number.isFinite(xNext)
      ) {
        return xBase + frac * (xNext - xBase);
      }
    }
  }

  if (candles.length >= 2) {
    const x0 =
      projection.timeToX(candles[0]!.time) ?? projection.logicalToX?.(0) ?? null;
    const xLast =
      projection.timeToX(candles[candles.length - 1]!.time) ??
      projection.logicalToX?.(candles.length - 1) ??
      null;
    if (
      x0 !== null &&
      xLast !== null &&
      Number.isFinite(x0) &&
      Number.isFinite(xLast) &&
      candles.length > 1
    ) {
      const pxPerBar = (xLast - x0) / (candles.length - 1);
      return x0 + logical * pxPerBar;
    }
  }

  return null;
}

export function resolveXToTime(
  x: number,
  projection: ChartProjection
): number | null {
  const direct = projection.xToTime?.(x) ?? null;
  if (direct !== null && Number.isFinite(direct)) {
    return direct;
  }

  const candles = projection.candles;
  if (!candles || candles.length === 0) return null;

  const logical = projection.xToLogical?.(x) ?? null;
  if (logical !== null && Number.isFinite(logical)) {
    return resolveLogicalToTime(logical, candles);
  }

  if (candles.length >= 2) {
    const x0 =
      projection.timeToX(candles[0]!.time) ?? projection.logicalToX?.(0) ?? null;
    const xLast =
      projection.timeToX(candles[candles.length - 1]!.time) ??
      projection.logicalToX?.(candles.length - 1) ??
      null;
    if (
      x0 !== null &&
      xLast !== null &&
      Number.isFinite(x0) &&
      Number.isFinite(xLast) &&
      Math.abs(xLast - x0) > 1e-6
    ) {
      const estLogical = ((x - x0) / (xLast - x0)) * (candles.length - 1);
      return resolveLogicalToTime(estLogical, candles);
    }
  }

  return null;
}

export function anchorToScreenPoint(
  anchor: DrawingAnchor,
  projection: ChartProjection
): ScreenPoint | null {
  const x = resolveTimeToX(anchor.time, projection);
  const y = projection.priceToY(anchor.price);
  if (x === null || y === null || !Number.isFinite(x) || !Number.isFinite(y)) {
    return null;
  }
  return { x, y };
}

export function screenPointToAnchor(
  point: ScreenPoint,
  projection: ChartProjection
): DrawingAnchor | null {
  const time = resolveXToTime(point.x, projection);
  const price = projection.yToPrice?.(point.y) ?? null;
  if (
    time === null ||
    price === null ||
    !Number.isFinite(time) ||
    !Number.isFinite(price)
  ) {
    return null;
  }
  if (projection.isLogarithmic && price <= 0) {
    return null;
  }
  return { time, price };
}

/**
 * Interpolates or extrapolates price along the straight line passing through `a` and `b`.
 * In logarithmic mode, interpolation is performed in log10(price) space so points remain
 * collinear on a logarithmic price axis (never linearly on raw price).
 */
export function interpolatePriceAtTime(
  a: DrawingAnchor,
  b: DrawingAnchor,
  time: number,
  isLogarithmic: boolean
): number {
  const dt = b.time - a.time;
  if (Math.abs(dt) <= 1e-9) {
    return a.price;
  }
  const t = (time - a.time) / dt;

  if (isLogarithmic && a.price > 0 && b.price > 0) {
    const logA = Math.log10(a.price);
    const logB = Math.log10(b.price);
    return Math.pow(10, logA + t * (logB - logA));
  }

  return a.price + t * (b.price - a.price);
}

/**
 * Extrapolates a line passing through `a` and `b` in screen coordinate space `(x, y)`.
 */
export function extrapolateScreenRay(
  a: ScreenPoint,
  b: ScreenPoint,
  targetX: number
): ScreenPoint {
  const dx = b.x - a.x;
  if (Math.abs(dx) <= 1e-6) {
    return { x: a.x, y: b.y };
  }
  const slope = (b.y - a.y) / dx;
  return {
    x: targetX,
    y: a.y + slope * (targetX - a.x),
  };
}

/**
 * Computes parallel channel geometry directly in screen coordinate space, guaranteeing
 * exact parallelism in both Normal and Logarithmic price scales.
 */
export function computeChannelScreenGeometry(
  a: ScreenPoint,
  b: ScreenPoint,
  c: ScreenPoint
): ChannelScreenGeometry {
  const dx = b.x - a.x;
  let a2: ScreenPoint;
  let b2: ScreenPoint;

  if (Math.abs(dx) > 1e-6) {
    const t = (c.x - a.x) / dx;
    const baseYAtC = a.y + t * (b.y - a.y);
    const dy = c.y - baseYAtC;
    a2 = { x: a.x, y: a.y + dy };
    b2 = { x: b.x, y: b.y + dy };
  } else {
    const offsetX = c.x - a.x;
    a2 = { x: a.x + offsetX, y: a.y };
    b2 = { x: b.x + offsetX, y: b.y };
  }

  const mid1: ScreenPoint = { x: (a.x + a2.x) * 0.5, y: (a.y + a2.y) * 0.5 };
  const mid2: ScreenPoint = { x: (b.x + b2.x) * 0.5, y: (b.y + b2.y) * 0.5 };

  return {
    line1: [a, b],
    line2: [a2, b2],
    midline: [mid1, mid2],
    polygon: [a, b, b2, a2],
  };
}

/**
 * Market-space counterpart of parallel channel endpoints:
 * - Normal scale: constant arithmetic price offset.
 * - Logarithmic scale: constant multiplicative price ratio.
 */
export function computeChannelParallelAnchors(
  a: DrawingAnchor,
  b: DrawingAnchor,
  c: DrawingAnchor,
  isLogarithmic: boolean
): [DrawingAnchor, DrawingAnchor] {
  const baseAtC = interpolatePriceAtTime(a, b, c.time, isLogarithmic);

  if (isLogarithmic && baseAtC > 0 && c.price > 0 && a.price > 0 && b.price > 0) {
    const ratio = c.price / baseAtC;
    return [
      { time: a.time, price: a.price * ratio },
      { time: b.time, price: b.price * ratio },
    ];
  }

  const delta = c.price - baseAtC;
  return [
    { time: a.time, price: a.price + delta },
    { time: b.time, price: b.price + delta },
  ];
}

/**
 * Translates all anchors by a screen pixel delta `(dx, dy)`, preserving visual geometry
 * across both Normal and Logarithmic scales.
 */
export function translateAnchorsByScreenDelta(
  anchors: readonly DrawingAnchor[],
  dx: number,
  dy: number,
  projection: ChartProjection
): DrawingAnchor[] | null {
  const nextAnchors: DrawingAnchor[] = [];

  for (const anchor of anchors) {
    const pt = anchorToScreenPoint(anchor, projection);
    if (!pt) return null;
    const moved = screenPointToAnchor(
      { x: pt.x + dx, y: pt.y + dy },
      projection
    );
    if (!moved) return null;
    nextAnchors.push(moved);
  }

  return nextAnchors;
}

/**
 * Pure market-space translation of anchors respecting Normal (additive) vs Logarithmic (multiplicative) scaling.
 */
export function translateAnchorsInMarketSpace(
  anchors: readonly DrawingAnchor[],
  deltaTime: number,
  referenceOldPrice: number,
  referenceNewPrice: number,
  isLogarithmic: boolean
): DrawingAnchor[] {
  if (
    isLogarithmic &&
    referenceOldPrice > 0 &&
    referenceNewPrice > 0
  ) {
    const ratio = referenceNewPrice / referenceOldPrice;
    return anchors.map((anchor) => ({
      time: anchor.time + deltaTime,
      price: anchor.price * ratio,
    }));
  }

  const priceDelta = referenceNewPrice - referenceOldPrice;
  return anchors.map((anchor) => ({
    time: anchor.time + deltaTime,
    price: anchor.price + priceDelta,
  }));
}

export function findNearestCandleIndex(
  candles: readonly Candle[],
  time: number
): number {
  const n = candles.length;
  if (n === 0) return -1;
  if (time <= candles[0]!.time) return 0;
  if (time >= candles[n - 1]!.time) return n - 1;

  let lo = 0;
  let hi = n - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    const t = candles[mid]!.time;
    if (t === time) return mid;
    if (t < time) lo = mid + 1;
    else hi = mid - 1;
  }

  const dHi = Math.abs(time - candles[hi]!.time);
  const dLo = Math.abs(candles[lo]!.time - time);
  return dHi <= dLo ? hi : lo;
}

/**
 * Snaps a `(time, price)` coordinate to the nearest OHLC value of the nearest candle.
 */
export function snapToNearestOhlc(
  time: number,
  rawPrice: number,
  candles: readonly Candle[],
  priceToY?: (price: number) => number | null,
  pointerY?: number,
  maxSnapPx = Number.POSITIVE_INFINITY
): OhlcSnapResult {
  const idx = findNearestCandleIndex(candles, time);
  if (idx < 0) {
    return { time, price: rawPrice, level: 'close', snapped: false };
  }

  const candle = candles[idx]!;
  const candidates: Array<{ level: 'open' | 'high' | 'low' | 'close'; price: number }> = [
    { level: 'open', price: candle.open },
    { level: 'high', price: candle.high },
    { level: 'low', price: candle.low },
    { level: 'close', price: candle.close },
  ];

  let best = candidates[3]!;
  let bestDist = Number.POSITIVE_INFINITY;

  const useScreenMetric =
    typeof priceToY === 'function' &&
    typeof pointerY === 'number' &&
    Number.isFinite(pointerY);

  for (const cand of candidates) {
    let dist: number;
    if (useScreenMetric) {
      const cy = priceToY!(cand.price);
      if (cy === null || !Number.isFinite(cy)) continue;
      dist = Math.abs(cy - pointerY!);
    } else {
      dist = Math.abs(cand.price - rawPrice);
    }

    if (dist < bestDist) {
      bestDist = dist;
      best = cand;
    }
  }

  if (useScreenMetric && Number.isFinite(maxSnapPx) && bestDist > maxSnapPx) {
    return { time, price: rawPrice, level: 'close', snapped: false };
  }

  return {
    time: candle.time,
    price: best.price,
    level: best.level,
    snapped: true,
  };
}

/**
 * Smart wick-snapper for the Auto-Trendline tool: searches a local window around the pointer
 * for prominent swing highs (local peaks) and swing lows (local troughs), snapping cleanly
 * onto the exact wick extreme nearest to the cursor.
 */
export function snapToLocalSwingExtreme(
  rawTime: number,
  rawPrice: number,
  candles: readonly Candle[],
  projection: ChartProjection,
  pointerScreen: ScreenPoint,
  options?: { windowBars?: number; preferredKind?: 'high' | 'low' }
): SwingSnapResult | null {
  const n = candles.length;
  if (n === 0) return null;

  const centerIdx = findNearestCandleIndex(candles, rawTime);
  if (centerIdx < 0) return null;

  const windowBars = Math.max(2, options?.windowBars ?? 10);
  const start = Math.max(0, centerIdx - windowBars);
  const end = Math.min(n - 1, centerIdx + windowBars);

  const isLocalHigh = (idx: number): boolean => {
    const h = candles[idx]!.high;
    const lo = Math.max(0, idx - 2);
    const hi = Math.min(n - 1, idx + 2);
    for (let j = lo; j <= hi; j += 1) {
      if (j !== idx && candles[j]!.high > h) return false;
    }
    return true;
  };

  const isLocalLow = (idx: number): boolean => {
    const l = candles[idx]!.low;
    const lo = Math.max(0, idx - 2);
    const hi = Math.min(n - 1, idx + 2);
    for (let j = lo; j <= hi; j += 1) {
      if (j !== idx && candles[j]!.low < l) return false;
    }
    return true;
  };

  const highPivots: number[] = [];
  const lowPivots: number[] = [];
  let maxHighIdx = start;
  let minLowIdx = start;

  for (let i = start; i <= end; i += 1) {
    const c = candles[i]!;
    if (c.high > candles[maxHighIdx]!.high) maxHighIdx = i;
    if (c.low < candles[minLowIdx]!.low) minLowIdx = i;
    if (isLocalHigh(i)) highPivots.push(i);
    if (isLocalLow(i)) lowPivots.push(i);
  }

  if (highPivots.length === 0) highPivots.push(maxHighIdx);
  if (lowPivots.length === 0) lowPivots.push(minLowIdx);

  const scoreCandidate = (idx: number, kind: 'high' | 'low'): number => {
    const c = candles[idx]!;
    const price = kind === 'high' ? c.high : c.low;
    const x = resolveTimeToX(c.time, projection);
    const y = projection.priceToY(price);
    if (x === null || y === null || !Number.isFinite(x) || !Number.isFinite(y)) {
      const barDist = Math.abs(idx - centerIdx);
      const priceDist = Math.abs(price - rawPrice) / Math.max(Math.abs(rawPrice), 1e-6);
      return barDist * 5 + priceDist * 1000;
    }
    // Emphasize vertical closeness + slight preference for stronger extremes
    const dx = (x - pointerScreen.x) * 0.75;
    const dy = y - pointerScreen.y;
    let dist = Math.hypot(dx, dy);
    if (options?.preferredKind && kind === options.preferredKind) {
      dist *= 0.72;
    }
    return dist;
  };

  let bestIdx = maxHighIdx;
  let bestKind: 'high' | 'low' = 'high';
  let bestScore = Number.POSITIVE_INFINITY;

  for (const idx of highPivots) {
    const s = scoreCandidate(idx, 'high');
    if (s < bestScore) {
      bestScore = s;
      bestIdx = idx;
      bestKind = 'high';
    }
  }
  for (const idx of lowPivots) {
    const s = scoreCandidate(idx, 'low');
    if (s < bestScore) {
      bestScore = s;
      bestIdx = idx;
      bestKind = 'low';
    }
  }

  const chosen = candles[bestIdx]!;
  return {
    time: chosen.time,
    price: bestKind === 'high' ? chosen.high : chosen.low,
    kind: bestKind,
    candleIndex: bestIdx,
  };
}

/**
 * Computes default `[entry, tp, sl]` anchors for a Long or Short Risk/Reward Position tool
 * using recent candle volatility (or ±3% / ±1.5% fallback) with a 2:1 R:R ratio.
 */
export function buildDefaultPositionAnchors(
  tool: 'long_position' | 'short_position',
  entry: DrawingAnchor,
  candles: readonly Candle[],
  isLogarithmic: boolean
): [DrawingAnchor, DrawingAnchor, DrawingAnchor] {
  const stepSec = inferMedianBarIntervalSec(candles);
  const rightTime = Math.round(entry.time + stepSec * 24);

  let riskStep = Math.max(Math.abs(entry.price) * 0.015, 0.0001);
  if (candles.length >= 5) {
    const tail = candles.slice(-30);
    let avgRange = 0;
    for (const c of tail) {
      avgRange += Math.max(0, c.high - c.low);
    }
    avgRange /= tail.length;
    if (avgRange > 0) {
      riskStep = Math.max(avgRange * 1.6, Math.abs(entry.price) * 0.004);
    }
  }

  const rewardStep = riskStep * 2;
  const isLong = tool === 'long_position';

  let tpPrice: number;
  let slPrice: number;

  if (isLogarithmic && entry.price > 0) {
    const riskRatio = Math.min(0.4, Math.max(0.005, riskStep / entry.price));
    const rewardRatio = Math.min(0.8, riskRatio * 2);
    tpPrice = isLong ? entry.price * (1 + rewardRatio) : entry.price * (1 - rewardRatio);
    slPrice = isLong ? entry.price * (1 - riskRatio) : entry.price * (1 + riskRatio);
  } else {
    tpPrice = isLong ? entry.price + rewardStep : Math.max(0.0001, entry.price - rewardStep);
    slPrice = isLong ? Math.max(0.0001, entry.price - riskStep) : entry.price + riskStep;
  }

  return [
    { time: entry.time, price: entry.price },
    { time: rightTime, price: tpPrice },
    { time: rightTime, price: slPrice },
  ];
}

export function computePositionMetrics(
  tool: 'long_position' | 'short_position',
  entry: DrawingAnchor,
  tp: DrawingAnchor,
  sl: DrawingAnchor
): PositionMetrics {
  const isLong = tool === 'long_position';
  const entryPrice = entry.price;
  const tpPrice = tp.price;
  const slPrice = sl.price;

  const profitDiff = isLong ? tpPrice - entryPrice : entryPrice - tpPrice;
  const riskDiff = isLong ? entryPrice - slPrice : slPrice - entryPrice;

  const denom = Math.abs(entryPrice) > 1e-12 ? Math.abs(entryPrice) : 1;
  const profitPct = (profitDiff / denom) * 100;
  const riskPct = (riskDiff / denom) * 100;
  const riskRewardRatio = riskDiff > 1e-12 ? profitDiff / riskDiff : 0;

  return {
    isLong,
    entryPrice,
    tpPrice,
    slPrice,
    profitDiff,
    profitPct,
    riskDiff,
    riskPct,
    riskRewardRatio,
  };
}

export function formatDurationCompact(durationSec: number): string {
  const abs = Math.max(0, Math.round(Math.abs(durationSec)));
  if (abs < 60) return `${abs}s`;
  const mins = Math.floor(abs / 60);
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (hours < 24) {
    return remMins > 0 ? `${hours}h ${remMins}m` : `${hours}h`;
  }
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;
  if (days < 30) {
    return remHours > 0 ? `${days}d ${remHours}h` : `${days}d`;
  }
  const months = Math.floor(days / 30);
  const remDays = days % 30;
  return remDays > 0 ? `${months}M ${remDays}d` : `${months}M`;
}

export function computeRulerMetrics(
  start: DrawingAnchor,
  end: DrawingAnchor,
  candles: readonly Candle[] = []
): RulerMetrics {
  const priceDelta = end.price - start.price;
  const percentChange =
    start.price !== 0 ? (priceDelta / Math.abs(start.price)) * 100 : 0;
  const durationSec = end.time - start.time;

  let bars = 0;
  if (candles.length >= 2) {
    const l1 = resolveTimeToLogical(start.time, candles);
    const l2 = resolveTimeToLogical(end.time, candles);
    if (l1 !== null && l2 !== null) {
      bars = Math.round(Math.abs(l2 - l1));
    }
  } else if (candles.length === 1) {
    bars = 0;
  } else {
    bars = Math.round(Math.abs(durationSec) / 3600);
  }

  return {
    priceDelta,
    percentChange,
    bars,
    durationSec,
    durationFormatted: formatDurationCompact(durationSec),
    isPositive: priceDelta >= 0,
  };
}

export function distanceToSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-9) {
    return Math.hypot(px - x1, py - y1);
  }
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  const projX = x1 + t * dx;
  const projY = y1 + t * dy;
  return Math.hypot(px - projX, py - projY);
}

export function isPointInPolygon(
  px: number,
  py: number,
  polygon: readonly ScreenPoint[]
): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i]!.x;
    const yi = polygon[i]!.y;
    const xj = polygon[j]!.x;
    const yj = polygon[j]!.y;

    const intersect =
      yi > py !== yj > py &&
      px < ((xj - xi) * (py - yi)) / (yj - yi || 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function estimateTextBoxBounds(
  anchorScreen: ScreenPoint,
  text: string,
  fontSize = 13,
  measuredWidth?: number
): TextBoxBounds {
  const lines = (text || 'Text').split('\n');
  const longest = lines.reduce((max, line) => Math.max(max, line.length), 1);
  const contentWidth =
    measuredWidth !== undefined
      ? measuredWidth
      : Math.max(36, longest * fontSize * 0.62);
  const lineHeight = Math.round(fontSize * 1.35);
  const padX = 10;
  const padY = 6;
  const width = contentWidth + padX * 2;
  const height = lines.length * lineHeight + padY * 2;

  return {
    x: anchorScreen.x,
    y: anchorScreen.y - height * 0.5,
    width,
    height,
  };
}

export function hitTestSingleDrawing(
  drawing: DrawingObject,
  screenAnchors: readonly ScreenPoint[],
  x: number,
  y: number,
  pointerType: PointerInputType = 'mouse',
  paneWidth = 1000,
  textBounds?: TextBoxBounds,
  paneHeight = 600
): DrawingHitResult | null {
  if (drawing.visible === false || drawing.deletedAt !== null) {
    return null;
  }
  if (screenAnchors.length === 0) return null;

  const { body: bodyTol, anchor: anchorTol } = getHitTolerancePx(pointerType);

  // Check draggable anchors (not applicable to freehand brush vertices except endpoints)
  if (drawing.tool !== 'brush') {
    let bestAnchorIdx = -1;
    let bestAnchorDist = Number.POSITIVE_INFINITY;
    for (let i = 0; i < screenAnchors.length; i += 1) {
      const pt = screenAnchors[i]!;
      const d = Math.hypot(x - pt.x, y - pt.y);
      if (d <= anchorTol && d < bestAnchorDist) {
        bestAnchorDist = d;
        bestAnchorIdx = i;
      }
    }
    if (bestAnchorIdx >= 0) {
      return {
        drawingId: drawing.id,
        part: 'anchor',
        anchorIndex: bestAnchorIdx,
        distance: bestAnchorDist,
      };
    }
  }

  let bodyDist = Number.POSITIVE_INFINITY;

  switch (drawing.tool) {
    case 'hline': {
      const py = screenAnchors[0]!.y;
      if (x >= 0 && x <= paneWidth) {
        bodyDist = Math.abs(y - py);
      }
      break;
    }

    case 'vline': {
      const px = screenAnchors[0]!.x;
      if (y >= 0 && y <= paneHeight) {
        bodyDist = Math.abs(x - px);
      }
      break;
    }

    case 'trendline':
    case 'autotrend': {
      if (screenAnchors.length >= 2) {
        const [a, b] = screenAnchors;
        bodyDist = distanceToSegment(x, y, a!.x, a!.y, b!.x, b!.y);
      }
      break;
    }

    case 'long_position':
    case 'short_position': {
      if (screenAnchors.length >= 3) {
        const entryPt = screenAnchors[0]!;
        const tpPt = screenAnchors[1]!;
        const slPt = screenAnchors[2]!;
        const rightX = Math.max(tpPt.x, slPt.x);
        const minX = Math.min(entryPt.x, rightX);
        const maxX = Math.max(entryPt.x, rightX);
        const minY = Math.min(entryPt.y, tpPt.y, slPt.y);
        const maxY = Math.max(entryPt.y, tpPt.y, slPt.y);
        if (
          x >= minX - bodyTol &&
          x <= maxX + bodyTol &&
          y >= minY - bodyTol &&
          y <= maxY + bodyTol
        ) {
          const dxEdge = x < minX ? minX - x : x > maxX ? x - maxX : 0;
          const dyEdge = y < minY ? minY - y : y > maxY ? y - maxY : 0;
          bodyDist = Math.hypot(dxEdge, dyEdge);
        }
      }
      break;
    }

    case 'channel': {
      if (screenAnchors.length >= 3) {
        const geom = computeChannelScreenGeometry(
          screenAnchors[0]!,
          screenAnchors[1]!,
          screenAnchors[2]!
        );
        const d1 = distanceToSegment(
          x,
          y,
          geom.line1[0].x,
          geom.line1[0].y,
          geom.line1[1].x,
          geom.line1[1].y
        );
        const d2 = distanceToSegment(
          x,
          y,
          geom.line2[0].x,
          geom.line2[0].y,
          geom.line2[1].x,
          geom.line2[1].y
        );
        const dMid = distanceToSegment(
          x,
          y,
          geom.midline[0].x,
          geom.midline[0].y,
          geom.midline[1].x,
          geom.midline[1].y
        );
        bodyDist = Math.min(d1, d2, dMid);
        if (bodyDist > bodyTol && isPointInPolygon(x, y, geom.polygon)) {
          bodyDist = bodyTol * 0.75;
        }
      } else if (screenAnchors.length === 2) {
        bodyDist = distanceToSegment(
          x,
          y,
          screenAnchors[0]!.x,
          screenAnchors[0]!.y,
          screenAnchors[1]!.x,
          screenAnchors[1]!.y
        );
      }
      break;
    }

    case 'ruler': {
      if (screenAnchors.length >= 2) {
        const a = screenAnchors[0]!;
        const b = screenAnchors[1]!;
        const minX = Math.min(a.x, b.x);
        const maxX = Math.max(a.x, b.x);
        const minY = Math.min(a.y, b.y);
        const maxY = Math.max(a.y, b.y);
        if (
          x >= minX - bodyTol &&
          x <= maxX + bodyTol &&
          y >= minY - bodyTol &&
          y <= maxY + bodyTol
        ) {
          const dxEdge = x < minX ? minX - x : x > maxX ? x - maxX : 0;
          const dyEdge = y < minY ? minY - y : y > maxY ? y - maxY : 0;
          bodyDist = Math.hypot(dxEdge, dyEdge);
        }
      }
      break;
    }

    case 'brush': {
      if (screenAnchors.length === 1) {
        bodyDist = Math.hypot(x - screenAnchors[0]!.x, y - screenAnchors[0]!.y);
      } else {
        for (let i = 1; i < screenAnchors.length; i += 1) {
          const p1 = screenAnchors[i - 1]!;
          const p2 = screenAnchors[i]!;
          const d = distanceToSegment(x, y, p1.x, p1.y, p2.x, p2.y);
          if (d < bodyDist) bodyDist = d;
        }
      }
      break;
    }

    case 'text': {
      const box =
        textBounds ??
        estimateTextBoxBounds(
          screenAnchors[0]!,
          drawing.text ?? 'Text',
          drawing.style.fontSize ?? 13
        );
      if (
        x >= box.x - bodyTol &&
        x <= box.x + box.width + bodyTol &&
        y >= box.y - bodyTol &&
        y <= box.y + box.height + bodyTol
      ) {
        const dx = x < box.x ? box.x - x : x > box.x + box.width ? x - (box.x + box.width) : 0;
        const dy = y < box.y ? box.y - y : y > box.y + box.height ? y - (box.y + box.height) : 0;
        bodyDist = Math.hypot(dx, dy);
      }
      break;
    }
  }

  if (bodyDist <= bodyTol) {
    return {
      drawingId: drawing.id,
      part: 'body',
      distance: bodyDist,
    };
  }

  return null;
}

export function resolveDrawingScreenAnchors(
  drawing: DrawingObject,
  projection: ChartProjection
): ScreenPoint[] | null {
  const out: ScreenPoint[] = [];
  for (const anchor of drawing.anchors) {
    const pt = anchorToScreenPoint(anchor, projection);
    if (!pt) return null;
    out.push(pt);
  }
  return out;
}

export function hitTestDrawings(
  drawings: readonly DrawingObject[],
  projection: ChartProjection,
  x: number,
  y: number,
  pointerType: PointerInputType = 'mouse',
  selectedDrawingId: string | null = null
): DrawingHitResult | null {
  let best: DrawingHitResult | null = null;

  for (let i = drawings.length - 1; i >= 0; i -= 1) {
    const drawing = drawings[i]!;
    const screenAnchors = resolveDrawingScreenAnchors(drawing, projection);
    if (!screenAnchors) continue;

    const hit = hitTestSingleDrawing(
      drawing,
      screenAnchors,
      x,
      y,
      pointerType,
      projection.width,
      undefined,
      projection.height
    );
    if (!hit) continue;

    // Prioritize anchor handles of the currently selected drawing.
    if (
      selectedDrawingId &&
      drawing.id === selectedDrawingId &&
      hit.part === 'anchor'
    ) {
      return hit;
    }

    if (!best || hit.distance < best.distance) {
      best = hit;
    }
  }

  return best;
}

export function getLineDashPattern(
  style: DrawingLineStyle,
  pixelRatio = 1
): number[] {
  switch (style) {
    case 'dashed':
      return [7 * pixelRatio, 5 * pixelRatio];
    case 'dotted':
      return [2 * pixelRatio, 4 * pixelRatio];
    case 'solid':
    default:
      return [];
  }
}

export function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.trim().replace('#', '');
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    const r = Number.parseInt(clean.slice(0, 2), 16);
    const g = Number.parseInt(clean.slice(2, 4), 16);
    const b = Number.parseInt(clean.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    const r = Number.parseInt(clean[0]! + clean[0]!, 16);
    const g = Number.parseInt(clean[1]! + clean[1]!, 16);
    const b = Number.parseInt(clean[2]! + clean[2]!, 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  return `rgba(41, 98, 255, ${alpha})`;
}
