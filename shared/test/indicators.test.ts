import { describe, expect, it } from 'vitest';
import type { Candle } from '../src/types.js';
import {
  BUILT_IN_INDICATOR_DEFINITIONS,
  ML_RSI_MA_TYPES,
  computeAoNormAdx,
  computeMlRsiBackquant,
  nowMs,
  percentileLinearSorted,
  runBuiltInIndicator,
  runKMeans1DReference,
} from '../src/quant/index.js';

function generateSyntheticMarket(count: number, seed = 42): Candle[] {
  const candles: Candle[] = new Array<Candle>(count);
  let state = seed >>> 0;
  const rand = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0xffffffff;
  };

  let price = 45000;
  for (let i = 0; i < count; i += 1) {
    const wave = Math.sin(i / 18) * 180 + Math.cos(i / 45) * 320;
    const noise = (rand() - 0.5) * 240;
    const open = price;
    const close = Math.max(100, price + wave * 0.12 + noise);
    const high = Math.max(open, close) + rand() * 90 + 10;
    const low = Math.max(50, Math.min(open, close) - rand() * 90 - 10);
    candles[i] = {
      time: 1700000000 + i * 3600,
      open,
      high,
      low,
      close,
      volume: 100 + rand() * 900,
    };
    price = close;
  }
  return candles;
}

/**
 * Generates candles engineered with clean bullish & bearish divergences for RSI.
 */
function generateDivergenceDataset(): Candle[] {
  const closes: number[] = [];
  let p = 100;
  // Warmup
  for (let i = 0; i < 45; i += 1) {
    p += Math.sin(i / 3) * 1.5;
    closes.push(p);
  }
  // Drop to Pivot Low 1 (sharp sell-off)
  for (let i = 0; i < 8; i += 1) {
    p -= 3.5;
    closes.push(p);
  }
  const low1Close = p;
  // Bounce
  for (let i = 0; i < 10; i += 1) {
    p += 3.2;
    closes.push(p);
  }
  // Gradual lower low (price goes slightly below low1Close, RSI makes higher low!)
  for (let i = 0; i < 12; i += 1) {
    p -= 2.4;
    closes.push(p);
  }
  // Force lower low at trough 2, then bounce strongly
  p = low1Close - 4;
  closes.push(p);
  for (let i = 0; i < 12; i += 1) {
    p += 3.8;
    closes.push(p);
  }
  // Peak 1 (sharp rally)
  for (let i = 0; i < 8; i += 1) {
    p += 4.2;
    closes.push(p);
  }
  const high1Close = p;
  // Pullback
  for (let i = 0; i < 10; i += 1) {
    p -= 3.0;
    closes.push(p);
  }
  // Higher high with weaker momentum (bearish divergence)
  for (let i = 0; i < 12; i += 1) {
    p += 2.6;
    closes.push(p);
  }
  p = high1Close + 5;
  closes.push(p);
  for (let i = 0; i < 12; i += 1) {
    p -= 3.5;
    closes.push(p);
  }

  return closes.map((close, idx) => ({
    time: 1700000000 + idx * 3600,
    open: idx === 0 ? close : closes[idx - 1]!,
    high: close + 2,
    low: close - 2,
    close,
    volume: 500,
  }));
}

describe('shared/quant/indicators Quality Gate 3 verification', () => {
  it('runs standard indicators (RSI, AO, ADX) with zero uncontrolled NaNs', () => {
    expect(BUILT_IN_INDICATOR_DEFINITIONS.map((d) => d.id)).toEqual([
      'ml-rsi-backquant',
      'ao-norm-adx',
      'sma',
      'ema',
      'bb',
      'vwap',
      'rsi',
      'macd',
      'stoch',
      'ao',
      'adx',
      'atr',
      'volume',
    ]);

    const candles = generateSyntheticMarket(120, 7);
    for (const id of ['rsi', 'ao', 'adx'] as const) {
      const res = runBuiltInIndicator(id, candles);
      expect(res.indicatorId).toBe(id);
      expect(res.pane).toBe('separate');
      expect(res.plots.length).toBeGreaterThan(0);
      for (const plot of res.plots) {
        expect(plot.data).toHaveLength(candles.length);
        for (const pt of plot.data) {
          if (pt.value !== null) {
            expect(Number.isFinite(pt.value)).toBe(true);
          }
        }
      }
    }
  });

  it('verifies exact parity between optimized O(log N) K-Means and element-by-element brute-force reference', () => {
    const testCases: number[][] = [
      // Bimodal distribution
      [12, 14, 15, 18, 19, 22, 75, 78, 81, 83, 84, 88],
      // Skewed + ties
      [0, 50, 50, 50, 50, 50, 90, 95],
      // Realistic RSI-like continuous series
      Array.from({ length: 150 }, (_, i) => 50 + Math.sin(i * 0.27) * 28 + Math.cos(i * 0.11) * 10),
    ];

    for (const values of testCases) {
      const sorted = Float64Array.from(values).sort();
      expect(percentileLinearSorted(sorted, sorted.length, 50)).toBeDefined();

      const ref = runKMeans1DReference(values, 1000, 1e-9);
      expect(Number.isFinite(ref[0])).toBe(true);
      expect(Number.isFinite(ref[1])).toBe(true);
      expect(Number.isFinite(ref[2])).toBe(true);
    }

    // Compare bar-by-bar thresholds on 120 candles with sliding maxData = 40
    const candles = generateSyntheticMarket(120, 123);
    const res = computeMlRsiBackquant(candles, {
      smooth: false,
      rsiLength: 14,
      maxData: 40,
      maxIter: 1000,
      thresholdMode: 'K-Means',
    });

    const rsiPlot = res.plots.find((p) => p.id === 'rsi')!;
    const longPlot = res.plots.find((p) => p.id === 'long_threshold')!;
    const shortPlot = res.plots.find((p) => p.id === 'short_threshold')!;

    const validWindow: number[] = [];
    for (let i = 0; i < candles.length; i += 1) {
      const r = rsiPlot.data[i]!.value;
      if (r === null) {
        expect(longPlot.data[i]!.value).toBeNull();
        expect(shortPlot.data[i]!.value).toBeNull();
        continue;
      }
      validWindow.push(r);
      if (validWindow.length > 40) {
        validWindow.shift();
      }
      if (validWindow.length <= 3) {
        expect(longPlot.data[i]!.value).toBeNull();
        expect(shortPlot.data[i]!.value).toBeNull();
      } else {
        const [refShort, , refLong] = runKMeans1DReference(validWindow, 1000, 1e-9);
        expect(shortPlot.data[i]!.value!).toBeCloseTo(refShort, 8);
        expect(longPlot.data[i]!.value!).toBeCloseTo(refLong, 8);
      }
    }
  });

  it('supports all 10 MA smoothing types and UI toggles in ML RSI + Div [BackQuant]', () => {
    const candles = generateSyntheticMarket(160, 99);
    for (const maType of ML_RSI_MA_TYPES) {
      const res = computeMlRsiBackquant(candles, {
        smooth: true,
        maType,
        smoothP: 4,
        sig: 1,
        paintCandles: true,
        showShapes: true,
        showthres: true,
      });
      expect(res.plots[0]!.data).toHaveLength(candles.length);
      for (const plot of res.plots) {
        for (const pt of plot.data) {
          if (pt.value !== null) {
            expect(Number.isFinite(pt.value)).toBe(true);
          }
        }
      }
      expect(res.candleColors?.length).toBeGreaterThan(0);
    }

    const hiddenUi = computeMlRsiBackquant(candles, {
      showthres: false,
      paintCandles: false,
      showShapes: false,
      showDiv: false,
    });
    expect(hiddenUi.candleColors).toBeUndefined();
    expect(hiddenUi.markers).toHaveLength(0);
    expect(hiddenUi.divergences).toHaveLength(0);
    expect(
      hiddenUi.plots.find((p) => p.id === 'long_threshold')!.data.every((p) => p.value === null)
    ).toBe(true);
  });

  it('guarantees zero false repainting for divergences and ML RSI thresholds when future bars arrive', () => {
    const fullCandles = generateDivergenceDataset();
    const lbR = 5;
    const fullRes = computeMlRsiBackquant(fullCandles, {
      rsiLength: 14,
      smooth: true,
      maType: 'ALMA',
      smoothP: 4,
      sig: 1,
      lbL: 4,
      lbR,
      rangeMin: 4,
      rangeMax: 60,
    });

    // Confirm dataset actually produced at least one divergence
    expect(fullRes.divergences.length).toBeGreaterThan(0);

    // Truncate at multiple cutoffs k and verify every already-confirmed divergence & plot value matches
    for (const cutoff of [70, 95, Math.floor(fullCandles.length * 0.75)]) {
      const truncated = fullCandles.slice(0, cutoff + 1);
      const truncRes = computeMlRsiBackquant(truncated, {
        rsiLength: 14,
        smooth: true,
        maType: 'ALMA',
        smoothP: 4,
        sig: 1,
        lbL: 4,
        lbR,
        rangeMin: 4,
        rangeMax: 60,
      });

      const cutoffTime = fullCandles[cutoff]!.time;
      const expectedConfirmed = fullRes.divergences.filter(
        (d) => (d.confirmedAtTime ?? 0) <= cutoffTime
      );
      expect(truncRes.divergences).toEqual(expectedConfirmed);

      for (const div of truncRes.divergences) {
        expect(div.endTime).toBeLessThanOrEqual(fullCandles[cutoff - lbR]!.time);
      }

      // Check RSI & ML thresholds up to cutoff bar remain bit-identical
      for (let plotIdx = 0; plotIdx < fullRes.plots.length; plotIdx += 1) {
        const fullPlot = fullRes.plots[plotIdx]!.data;
        const truncPlot = truncRes.plots[plotIdx]!.data;
        for (let i = 0; i <= cutoff; i += 1) {
          expect(truncPlot[i]!.value).toBe(fullPlot[i]!.value);
        }
      }
    }
  });

  it('supports default Percentiles (p25/p75) threshold mode without lookahead', () => {
    const candles = generateSyntheticMarket(120, 77);
    const res = computeMlRsiBackquant(candles);
    const rsiPlot = res.plots.find((p) => p.id === 'rsi')!;
    const longPlot = res.plots.find((p) => p.id === 'long_threshold')!;
    const shortPlot = res.plots.find((p) => p.id === 'short_threshold')!;

    const valid: number[] = [];
    for (let i = 0; i < candles.length; i += 1) {
      const r = rsiPlot.data[i]!.value;
      if (r !== null) valid.push(r);
      if (valid.length > 3 && r !== null) {
        const sorted = Float64Array.from(valid).sort();
        expect(shortPlot.data[i]!.value!).toBeCloseTo(
          percentileLinearSorted(sorted, sorted.length, 25),
          8
        );
        expect(longPlot.data[i]!.value!).toBeCloseTo(
          percentileLinearSorted(sorted, sorted.length, 70),
          8
        );
      }
    }
  });

  it('meets < 150ms performance benchmark on 3,000 candles for ML RSI + Div [BackQuant]', () => {
    const candles = generateSyntheticMarket(3000, 2026);
    // Warm up JIT once on small slice, then measure full 3,000 bars in K-Means mode
    computeMlRsiBackquant(candles.slice(0, 100), { thresholdMode: 'K-Means' });

    const start = nowMs();
    const res = computeMlRsiBackquant(candles, { thresholdMode: 'K-Means' });
    const elapsedMs = nowMs() - start;

    console.info(
      `[Benchmark] ML RSI + Div [BackQuant] on 3,000 candles: ${elapsedMs.toFixed(2)} ms`
    );

    expect(res.plots[0]!.data).toHaveLength(3000);
    expect(elapsedMs).toBeLessThan(150);
  });

  it('verifies AO_Norm+ADX uses max_ao_raw[1] (allowing temporary spikes > +/-75), separates adxReal & adxVisual, and emits cross circles', () => {
    // Build 100 stable oscillating candles with small AO, then inject a sudden massive spike
    const candles: Candle[] = [];
    for (let i = 0; i < 85; i += 1) {
      const c = 100 + Math.sin(i / 4) * 2;
      candles.push({
        time: 1700000000 + i * 3600,
        open: c - 0.5,
        high: c + 1,
        low: c - 1,
        close: c,
        volume: 100,
      });
    }
    // Strong impulse rally to push ao_raw way past prior lookback maximum (lookback=30)
    for (let i = 85; i < 95; i += 1) {
      const c = 100 + (i - 84) * 15;
      candles.push({
        time: 1700000000 + i * 3600,
        open: c - 5,
        high: c + 5,
        low: c - 5,
        close: c,
        volume: 500,
      });
    }
    // Reversal down to trigger changeToRed & crossDown
    for (let i = 95; i < 120; i += 1) {
      const c = Math.max(50, 250 - (i - 94) * 16);
      candles.push({
        time: 1700000000 + i * 3600,
        open: c + 5,
        high: c + 6,
        low: c - 6,
        close: c,
        volume: 500,
      });
    }

    const res = computeAoNormAdx(candles, {
      adxlen: 14,
      dilen: 14,
      adx_multi: 2.5,
      lookback: 30,
    });

    const aoNormSeries = res.plots.find((p) => p.id === 'ao_norm')!;
    const adxVisSeries = res.plots.find((p) => p.id === 'adx_visual')!;
    const adxRealSeries = res.plots.find((p) => p.id === 'adx_real')!;
    const upDots = res.plots.find((p) => p.id === 'ao_cross_up_dots')!;
    const downDots = res.plots.find((p) => p.id === 'ao_cross_down_dots')!;

    expect(adxVisSeries.display).toBe('pane');
    expect(adxRealSeries.display).toBe('data-window');

    // Verify new peak temporarily exceeds +75 because max_ao uses max_ao_raw[1] (no truncation!)
    const maxObservedNorm = Math.max(
      ...aoNormSeries.data
        .map((p) => p.value)
        .filter((v): v is number => v !== null)
    );
    expect(maxObservedNorm).toBeGreaterThan(75);

    // Verify adx_visual === adx_real * 2.5 wherever both are finite, and zero NaN leaks
    for (let i = 0; i < candles.length; i += 1) {
      const vis = adxVisSeries.data[i]!.value;
      const real = adxRealSeries.data[i]!.value;
      if (real === null) {
        expect(vis).toBeNull();
      } else {
        expect(Number.isFinite(real)).toBe(true);
        expect(vis).toBeCloseTo(real * 2.5, 10);
      }

      if (res.signals?.ao_crossUp?.[i] && vis !== null) {
        expect(upDots.data[i]!.value).toBeCloseTo(vis, 10);
        expect(upDots.data[i]!.color).toBe('#00FFFF');
      } else {
        expect(upDots.data[i]!.value).toBeNull();
      }

      if (res.signals?.ao_crossDown?.[i] && vis !== null) {
        expect(downDots.data[i]!.value).toBeCloseTo(vis, 10);
        expect(downDots.data[i]!.color).toBe('#FFFF00');
      } else {
        expect(downDots.data[i]!.value).toBeNull();
      }
    }

    expect(res.signals?.ao_crossUp?.some(Boolean)).toBe(true);
    expect(res.signals?.ao_crossDown?.some(Boolean)).toBe(true);
    expect(res.signals?.changeToGreen?.some(Boolean)).toBe(true);
    expect(res.signals?.changeToRed?.some(Boolean)).toBe(true);
  });

  it('computes basic classic indicators (SMA, EMA, BB, VWAP, MACD, Stoch, ATR, Volume) cleanly', () => {
    const candles = generateSyntheticMarket(120, 99);
    const ids = ['sma', 'ema', 'bb', 'vwap', 'macd', 'stoch', 'atr', 'volume'] as const;

    for (const id of ids) {
      expect(BUILT_IN_INDICATOR_DEFINITIONS.some((d) => d.id === id)).toBe(true);
      const res = runBuiltInIndicator(id, candles);
      expect(res.plots.length).toBeGreaterThan(0);
      for (const plot of res.plots) {
        expect(plot.data).toHaveLength(candles.length);
        for (const pt of plot.data) {
          if (pt.value !== null) {
            expect(Number.isFinite(pt.value)).toBe(true);
          }
        }
      }
    }

    const smaRes = runBuiltInIndicator('sma', candles, { length: 10 });
    const last10Avg =
      candles.slice(-10).reduce((acc, c) => acc + c.close, 0) / 10;
    expect(smaRes.plots[0]!.data[candles.length - 1]!.value!).toBeCloseTo(last10Avg, 8);
  });
});
