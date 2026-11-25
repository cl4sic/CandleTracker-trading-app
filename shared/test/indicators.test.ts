import { describe, expect, it } from 'vitest';
import type { Candle } from '../src/types.js';
import {
  BUILT_IN_INDICATOR_DEFINITIONS,
  computeAoNormAdx,
  runBuiltInIndicator,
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
  it('runs base standard indicators cleanly with zero uncontrolled NaNs', () => {
    expect(BUILT_IN_INDICATOR_DEFINITIONS.map((d) => d.id)).toEqual([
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
