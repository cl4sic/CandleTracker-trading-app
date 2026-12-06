import { describe, expect, it } from 'vitest';
import type { Candle, DrawingAnchor, DrawingObject } from '@candletracker/shared';
import {
  anchorToScreenPoint,
  buildDefaultPositionAnchors,
  computeChannelParallelAnchors,
  computeChannelScreenGeometry,
  computePositionMetrics,
  computeRulerMetrics,
  extrapolateScreenRay,
  getHitTolerancePx,
  hitTestDrawings,
  hitTestSingleDrawing,
  interpolatePriceAtTime,
  resolveTimeToX,
  resolveXToTime,
  screenPointToAnchor,
  snapToLocalSwingExtreme,
  snapToNearestOhlc,
  translateAnchorsByScreenDelta,
  translateAnchorsInMarketSpace,
  type ChartProjection,
} from '../src/chart/drawings/drawingGeometry';

function makeCandles(count = 20): Candle[] {
  const start = 1_700_000_000;
  return Array.from({ length: count }, (_, i) => {
    const base = 100 * Math.pow(1.05, i);
    return {
      time: start + i * 3600,
      open: base,
      high: base * 1.04,
      low: base * 0.96,
      close: base * 1.02,
      volume: 1000 + i * 10,
    };
  });
}

function makeMockProjection(
  candles: readonly Candle[],
  options: {
    isLogarithmic: boolean;
    visibleStartIdx?: number;
    visibleEndIdx?: number;
    minPrice?: number;
    maxPrice?: number;
    width?: number;
    height?: number;
  }
): ChartProjection {
  const width = options.width ?? 1000;
  const height = options.height ?? 500;
  const startIdx = options.visibleStartIdx ?? 0;
  const endIdx = options.visibleEndIdx ?? candles.length - 1;
  const tStart = candles[startIdx]!.time;
  const tEnd = candles[endIdx]!.time;
  const minP = options.minPrice ?? 50;
  const maxP = options.maxPrice ?? 1000;

  const logicalToX = (logical: number) => {
    const span = endIdx - startIdx || 1;
    return ((logical - startIdx) / span) * width;
  };

  const xToLogical = (x: number) => {
    const span = endIdx - startIdx || 1;
    return startIdx + (x / width) * span;
  };

  const priceToY = (price: number) => {
    if (options.isLogarithmic) {
      if (price <= 0) return null;
      const logMin = Math.log10(minP);
      const logMax = Math.log10(maxP);
      return height * (1 - (Math.log10(price) - logMin) / (logMax - logMin));
    }
    return height * (1 - (price - minP) / (maxP - minP));
  };

  const yToPrice = (y: number) => {
    const frac = 1 - y / height;
    if (options.isLogarithmic) {
      const logMin = Math.log10(minP);
      const logMax = Math.log10(maxP);
      return Math.pow(10, logMin + frac * (logMax - logMin));
    }
    return minP + frac * (maxP - minP);
  };

  return {
    timeToX: (time: number) => {
      // Simulate Lightweight Charts returning null outside visible range or between bars
      if (time < tStart || time > tEnd) return null;
      const idx = candles.findIndex((c) => c.time === time);
      if (idx < 0) return null;
      return logicalToX(idx);
    },
    priceToY,
    xToTime: (x: number) => {
      const l = Math.round(xToLogical(x));
      if (l < 0 || l >= candles.length) return null;
      return candles[l]!.time;
    },
    yToPrice,
    logicalToX,
    xToLogical,
    candles,
    width,
    height,
    isLogarithmic: options.isLogarithmic,
  };
}

describe('drawingGeometry (Normal vs Logarithmic projection, channel, ruler, hit-test & OHLC magnet)', () => {
  it('interpolates trendlines linearly in Normal scale and geometrically in Logarithmic scale', () => {
    const a: DrawingAnchor = { time: 1_700_000_000, price: 100 };
    const b: DrawingAnchor = { time: 1_700_036_000, price: 1000 };
    const midTime = 1_700_018_000;

    // Linear midpoint = (100 + 1000) / 2 = 550
    const linearMid = interpolatePriceAtTime(a, b, midTime, false);
    expect(linearMid).toBeCloseTo(550, 8);

    // Log midpoint = sqrt(100 * 1000) = 10^2.5 ≈ 316.227766
    const logMid = interpolatePriceAtTime(a, b, midTime, true);
    expect(logMid).toBeCloseTo(Math.sqrt(100 * 1000), 8);

    // Verify collinearity in screen coordinates under logarithmic projection
    const candles = makeCandles(11);
    const logProj = makeMockProjection(candles, {
      isLogarithmic: true,
      minPrice: 50,
      maxPrice: 2000,
    });
    const pA = anchorToScreenPoint({ time: candles[0]!.time, price: 100 }, logProj)!;
    const pB = anchorToScreenPoint({ time: candles[10]!.time, price: 1000 }, logProj)!;
    const midLogPrice = interpolatePriceAtTime(
      { time: candles[0]!.time, price: 100 },
      { time: candles[10]!.time, price: 1000 },
      candles[5]!.time,
      true
    );
    const pMid = anchorToScreenPoint(
      { time: candles[5]!.time, price: midLogPrice },
      logProj
    )!;
    const rayAtMidX = extrapolateScreenRay(pA, pB, pMid.x);
    expect(pMid.y).toBeCloseTo(rayAtMidX.y, 6);
  });

  it('computes parallel channels accurately in both Normal and Logarithmic scales', () => {
    const candles = makeCandles(12);
    const a: DrawingAnchor = { time: candles[2]!.time, price: 100 };
    const b: DrawingAnchor = { time: candles[8]!.time, price: 400 };
    const c: DrawingAnchor = { time: candles[5]!.time, price: 300 };

    // Market-space normal: baseAtC = 250, delta = +50 -> [150, 450]
    const [nA2, nB2] = computeChannelParallelAnchors(a, b, c, false);
    expect(nA2.price).toBeCloseTo(150, 8);
    expect(nB2.price).toBeCloseTo(450, 8);

    // Market-space log: baseAtC = sqrt(100 * 400) = 200, ratio = 300/200 = 1.5 -> [150, 600]
    const [lA2, lB2] = computeChannelParallelAnchors(a, b, c, true);
    expect(lA2.price).toBeCloseTo(150, 8);
    expect(lB2.price).toBeCloseTo(600, 8);

    // Screen-space parallel channel matches log market-space ratios
    const logProj = makeMockProjection(candles, {
      isLogarithmic: true,
      minPrice: 50,
      maxPrice: 1000,
    });
    const sA = anchorToScreenPoint(a, logProj)!;
    const sB = anchorToScreenPoint(b, logProj)!;
    const sC = anchorToScreenPoint(c, logProj)!;
    const geom = computeChannelScreenGeometry(sA, sB, sC);

    const slope1 = (geom.line1[1].y - geom.line1[0].y) / (geom.line1[1].x - geom.line1[0].x);
    const slope2 = (geom.line2[1].y - geom.line2[0].y) / (geom.line2[1].x - geom.line2[0].x);
    expect(slope2).toBeCloseTo(slope1, 8);

    const backA2 = screenPointToAnchor(geom.line2[0], logProj)!;
    const backB2 = screenPointToAnchor(geom.line2[1], logProj)!;
    expect(backA2.price).toBeCloseTo(150, 5);
    expect(backB2.price).toBeCloseTo(600, 5);
  });

  it('translates anchors preserving price ratios in Logarithmic mode and arithmetic delta in Normal mode', () => {
    const candles = makeCandles(15);
    const anchors: DrawingAnchor[] = [
      { time: candles[2]!.time, price: 100 },
      { time: candles[6]!.time, price: 400 },
    ];

    const logMovedMarket = translateAnchorsInMarketSpace(anchors, 3600, 100, 200, true);
    expect(logMovedMarket[0]!.price).toBeCloseTo(200, 8);
    expect(logMovedMarket[1]!.price).toBeCloseTo(800, 8);

    const normalMovedMarket = translateAnchorsInMarketSpace(anchors, 3600, 100, 200, false);
    expect(normalMovedMarket[0]!.price).toBeCloseTo(200, 8);
    expect(normalMovedMarket[1]!.price).toBeCloseTo(500, 8);

    const logProj = makeMockProjection(candles, {
      isLogarithmic: true,
      minPrice: 50,
      maxPrice: 1000,
    });
    const movedScreen = translateAnchorsByScreenDelta(anchors, 100, -50, logProj)!;
    expect(movedScreen).toHaveLength(2);
    // Log ratio between anchor[1] and anchor[0] stays invariant (4x)
    expect(movedScreen[1]!.price / movedScreen[0]!.price).toBeCloseTo(4, 5);
  });

  it('interpolates off-range and intermediate timestamps via logical indices', () => {
    const candles = makeCandles(20);
    // Visible range is [5..15], so candle 1 and candle 18 return null from timeToX
    const proj = makeMockProjection(candles, {
      isLogarithmic: false,
      visibleStartIdx: 5,
      visibleEndIdx: 15,
      width: 1000,
      height: 500,
    });

    // Bar 1 is 4 bars left of startIdx=5 -> x = -400
    expect(proj.timeToX(candles[1]!.time)).toBeNull();
    const xOffLeft = resolveTimeToX(candles[1]!.time, proj);
    expect(xOffLeft).toBeCloseTo(-400, 6);

    // Bar 18 is 3 bars right of endIdx=15 -> x = 1300
    const xOffRight = resolveTimeToX(candles[18]!.time, proj);
    expect(xOffRight).toBeCloseTo(1300, 6);

    // Midpoint timestamp between bar 7 and bar 8 -> x = 250
    const midTime = (candles[7]!.time + candles[8]!.time) / 2;
    const xMid = resolveTimeToX(midTime, proj);
    expect(xMid).toBeCloseTo(250, 6);

    // Future whitespace coordinate x = 1600 resolves past last candle
    const futureTime = resolveXToTime(1600, proj);
    expect(futureTime).toBeGreaterThan(candles[candles.length - 1]!.time);
  });

  it('computes accurate ruler metrics (price delta, %, bars, duration)', () => {
    const candles = makeCandles(25);
    const metrics = computeRulerMetrics(
      { time: candles[2]!.time, price: 200 },
      { time: candles[12]!.time, price: 250 },
      candles
    );

    expect(metrics.priceDelta).toBeCloseTo(50, 8);
    expect(metrics.percentChange).toBeCloseTo(25, 8);
    expect(metrics.bars).toBe(10);
    expect(metrics.durationSec).toBe(10 * 3600);
    expect(metrics.durationFormatted).toBe('10h');
    expect(metrics.isPositive).toBe(true);
  });

  it('performs mouse vs touch hit-testing across tools and prioritizes anchors', () => {
    const mouseTol = getHitTolerancePx('mouse');
    const touchTol = getHitTolerancePx('touch');
    expect(mouseTol.body).toBeLessThan(12);
    expect(touchTol.body).toBeGreaterThanOrEqual(18);
    expect(touchTol.anchor).toBeGreaterThanOrEqual(18);

    const trendline: DrawingObject = {
      id: 'd-trend',
      symbol: 'BTCUSDT',
      tool: 'trendline',
      anchors: [
        { time: 1, price: 100 },
        { time: 2, price: 200 },
      ],
      style: { color: '#2962FF', lineWidth: 2, lineStyle: 'solid' },
      locked: false,
      createdAt: 1,
      updatedAt: 1,
      deletedAt: null,
    };

    const screenPts = [
      { x: 100, y: 200 },
      { x: 300, y: 200 },
    ];

    // 14px away from line: misses mouse (~8px), hits touch (>= 18px)
    expect(hitTestSingleDrawing(trendline, screenPts, 200, 214, 'mouse')).toBeNull();
    const touchHit = hitTestSingleDrawing(trendline, screenPts, 200, 214, 'touch');
    expect(touchHit).not.toBeNull();
    expect(touchHit?.part).toBe('body');

    // Near anchor 1 (305, 204): hits anchor handle
    const anchorHit = hitTestSingleDrawing(trendline, screenPts, 305, 204, 'mouse');
    expect(anchorHit).toMatchObject({
      drawingId: 'd-trend',
      part: 'anchor',
      anchorIndex: 1,
    });

    // Brush polyline & text bounding box hit-test via hitTestDrawings
    const candles = makeCandles(10);
    const proj = makeMockProjection(candles, {
      isLogarithmic: false,
      minPrice: 50,
      maxPrice: 300,
    });
    const textDrawing: DrawingObject = {
      id: 'd-text',
      symbol: 'BTCUSDT',
      tool: 'text',
      anchors: [{ time: candles[5]!.time, price: 175 }],
      text: 'Soporte clave',
      style: { color: '#E6EDF3', lineWidth: 2, lineStyle: 'solid', fontSize: 13 },
      locked: false,
      createdAt: 2,
      updatedAt: 2,
      deletedAt: null,
    };
    const textAnchorScreen = anchorToScreenPoint(textDrawing.anchors[0]!, proj)!;
    const hitRes = hitTestDrawings(
      [textDrawing],
      proj,
      textAnchorScreen.x + 20,
      textAnchorScreen.y,
      'mouse'
    );
    expect(hitRes?.drawingId).toBe('d-text');
  });

  it('snaps cursor coordinates to the nearest OHLC level when Magnet is enabled', () => {
    const candles: Candle[] = [
      { time: 1000, open: 100, high: 112, low: 95, close: 108, volume: 10 },
      { time: 2000, open: 108, high: 120, low: 105, close: 118, volume: 12 },
    ];

    const snapHigh = snapToNearestOhlc(1900, 119.4, candles);
    expect(snapHigh.snapped).toBe(true);
    expect(snapHigh.time).toBe(2000);
    expect(snapHigh.price).toBe(120);
    expect(snapHigh.level).toBe('high');

    const snapLow = snapToNearestOhlc(1050, 96, candles);
    expect(snapLow.time).toBe(1000);
    expect(snapLow.price).toBe(95);
    expect(snapLow.level).toBe('low');
  });

  it('interpolates fractional cross-timeframe timestamps using integer logical indices for LWC v5', () => {
    const start = 1_700_000_000;
    const dailyCandles: Candle[] = Array.from({ length: 10 }, (_, i) => ({
      time: start + i * 86_400,
      open: 100,
      high: 110,
      low: 90,
      close: 105,
      volume: 1000,
    }));

    // Simulate LWC v5 logicalToCoordinate returning 0 for fractional indices (Number.isInteger guard)
    const lwcProj: ChartProjection = {
      timeToX: () => null,
      priceToY: (p) => 500 - p,
      logicalToX: (logical) => (Number.isInteger(logical) ? logical * 100 : 0),
      candles: dailyCandles,
      width: 1000,
      height: 500,
      isLogarithmic: false,
    };

    const midDayTime = start + 4 * 86_400 + 43_200;
    expect(resolveTimeToX(midDayTime, lwcProj)).toBeCloseTo(450, 6);
  });

  it('snaps Auto-Trendline pointers onto local swing high and swing low wicks', () => {
    const start = 1_700_000_000;
    const candles: Candle[] = Array.from({ length: 21 }, (_, i) => {
      // Clear peak at bar 5 (high=150) and clear trough at bar 14 (low=65)
      const mid = i === 5 ? 138 : i === 14 ? 75 : 100;
      return {
        time: start + i * 3600,
        open: mid,
        high: i === 5 ? 150 : mid + 4,
        low: i === 14 ? 65 : mid - 4,
        close: mid,
        volume: 100,
      };
    });

    const proj = makeMockProjection(candles, {
      isLogarithmic: false,
      minPrice: 50,
      maxPrice: 170,
    });

    const nearPeakX = resolveTimeToX(candles[6]!.time, proj)!;
    const nearPeakY = proj.priceToY(144)!;
    const highSnap = snapToLocalSwingExtreme(
      candles[6]!.time,
      144,
      candles,
      proj,
      { x: nearPeakX, y: nearPeakY },
      { windowBars: 6 }
    );
    expect(highSnap).not.toBeNull();
    expect(highSnap?.kind).toBe('high');
    expect(highSnap?.candleIndex).toBe(5);
    expect(highSnap?.price).toBe(150);

    const nearTroughX = resolveTimeToX(candles[13]!.time, proj)!;
    const nearTroughY = proj.priceToY(70)!;
    const lowSnap = snapToLocalSwingExtreme(
      candles[13]!.time,
      70,
      candles,
      proj,
      { x: nearTroughX, y: nearTroughY },
      { windowBars: 6 }
    );
    expect(lowSnap).not.toBeNull();
    expect(lowSnap?.kind).toBe('low');
    expect(lowSnap?.candleIndex).toBe(14);
    expect(lowSnap?.price).toBe(65);
  });

  it('supports vertical line hit-testing and Long/Short Risk-Reward geometry & metrics', () => {
    const candles = makeCandles(25);
    const vline: DrawingObject = {
      id: 'd-vline',
      symbol: 'BTCUSDT',
      tool: 'vline',
      anchors: [{ time: candles[5]!.time, price: 120 }],
      style: { color: '#2962FF', lineWidth: 2, lineStyle: 'solid' },
      locked: false,
      createdAt: 1,
      updatedAt: 1,
      deletedAt: null,
    };

    const vHit = hitTestSingleDrawing(vline, [{ x: 320, y: 200 }], 324, 520, 'mouse', 1000, undefined, 600);
    expect(vHit?.part).toBe('body');
    expect(hitTestSingleDrawing(vline, [{ x: 320, y: 200 }], 350, 520, 'mouse', 1000, undefined, 600)).toBeNull();

    const longAnchors = buildDefaultPositionAnchors(
      'long_position',
      { time: candles[5]!.time, price: 100 },
      candles,
      false
    );
    expect(longAnchors[1].price).toBeGreaterThan(100);
    expect(longAnchors[2].price).toBeLessThan(100);
    const longMetrics = computePositionMetrics('long_position', longAnchors[0], longAnchors[1], longAnchors[2]);
    expect(longMetrics.riskRewardRatio).toBeCloseTo(2, 4);
    expect(longMetrics.profitPct).toBeGreaterThan(0);
    expect(longMetrics.riskPct).toBeGreaterThan(0);

    const shortAnchors = buildDefaultPositionAnchors(
      'short_position',
      { time: candles[5]!.time, price: 100 },
      candles,
      true
    );
    expect(shortAnchors[1].price).toBeLessThan(100);
    expect(shortAnchors[2].price).toBeGreaterThan(100);
    const shortMetrics = computePositionMetrics('short_position', shortAnchors[0], shortAnchors[1], shortAnchors[2]);
    expect(shortMetrics.riskRewardRatio).toBeCloseTo(2, 4);

    const longObj: DrawingObject = {
      id: 'd-long',
      symbol: 'BTCUSDT',
      tool: 'long_position',
      anchors: longAnchors,
      style: { color: '#26A69A', lineWidth: 2, lineStyle: 'solid' },
      locked: false,
      createdAt: 1,
      updatedAt: 1,
      deletedAt: null,
    };
    const posHit = hitTestSingleDrawing(
      longObj,
      [
        { x: 200, y: 250 },
        { x: 360, y: 150 },
        { x: 360, y: 300 },
      ],
      280,
      210,
      'mouse'
    );
    expect(posHit?.part).toBe('body');
  });
});
