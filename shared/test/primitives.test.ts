import { describe, expect, it } from 'vitest';
import type { Candle } from '../src/types.js';
import {
  adx,
  alma,
  ao,
  barssince,
  change,
  crossover,
  crossunder,
  dema,
  dirmov,
  dmi,
  ema,
  extractSource,
  fixnan,
  heikinAshi,
  highest,
  hma,
  isNa,
  linreg,
  lowest,
  mfi,
  nz,
  pivothigh,
  pivotlow,
  rma,
  rsi,
  sma,
  stdev,
  stoch,
  t3,
  tema,
  toChartValues,
  tr,
  valuewhen,
  vwma,
  wma,
} from '../src/quant/primitives.js';

function makeCandlesFromCloses(closes: number[]): Candle[] {
  return closes.map((close, idx) => ({
    time: 1700000000 + idx * 3600,
    open: idx === 0 ? close : closes[idx - 1]!,
    high: close + 2,
    low: close - 2,
    close,
    volume: 100 + idx,
  }));
}

describe('shared/quant/primitives Pine Script v5/v6 mathematical parity', () => {
  it('handles isNa, nz, toChartValues, extractSource, and heikinAshi accurately', () => {
    expect(isNa(Number.NaN)).toBe(true);
    expect(isNa(Number.POSITIVE_INFINITY)).toBe(true);
    expect(isNa(0)).toBe(false);

    expect(nz(Number.NaN, 42)).toBe(42);
    expect(nz(Number.NEGATIVE_INFINITY)).toBe(0);
    expect(nz(12.5, 42)).toBe(12.5);

    expect(toChartValues([1, Number.NaN, 3, Number.POSITIVE_INFINITY])).toEqual([
      1,
      null,
      3,
      null,
    ]);

    const candles: Candle[] = [
      { time: 100, open: 10, high: 16, low: 8, close: 14, volume: 10 },
      { time: 200, open: 14, high: 20, low: 12, close: 18, volume: 20 },
    ];
    expect(Array.from(extractSource(candles, 'hl2'))).toEqual([12, 16]);
    expect(Array.from(extractSource(candles, 'hlc3'))).toEqual([
      (16 + 8 + 14) / 3,
      (20 + 12 + 18) / 3,
    ]);
    expect(Array.from(extractSource(candles, 'ohlc4'))).toEqual([12, 16]);

    const ha = heikinAshi(candles);
    expect(ha).toHaveLength(2);
    // Bar 0: haOpen = (10+14)/2 = 12, haClose = (10+16+8+14)/4 = 12
    expect(ha[0]).toEqual({
      time: 100,
      open: 12,
      high: 16,
      low: 8,
      close: 12,
      volume: 10,
    });
    // Bar 1: haOpen = (12+12)/2 = 12, haClose = (14+20+12+18)/4 = 16
    expect(ha[1]).toEqual({
      time: 200,
      open: 12,
      high: 20,
      low: 12,
      close: 16,
      volume: 20,
    });
  });

  it('computes sma, ema, wma, and rma (SMA-seeded, NaN-safe) accurately', () => {
    const src = [10, 11, 12, 13, 14, 15];

    const s = sma(src, 3);
    expect(Number.isNaN(s[0])).toBe(true);
    expect(Number.isNaN(s[1])).toBe(true);
    expect(s[2]).toBeCloseTo(11, 10);
    expect(s[3]).toBeCloseTo(12, 10);
    expect(s[4]).toBeCloseTo(13, 10);
    expect(s[5]).toBeCloseTo(14, 10);

    // Mid-series NaN clears SMA window until `len` consecutive finite values return
    const withGap = [10, 20, Number.NaN, 30, 40, 50];
    const sGap = sma(withGap, 2);
    expect(toChartValues(sGap)).toEqual([null, 15, null, null, 35, 45]);

    // EMA(3): alpha = 0.5, seeded with SMA of first 3 finite values after leading NaN
    const leadingNan = [Number.NaN, 2, 4, 6, 8, 10];
    const e = ema(leadingNan, 3);
    expect(toChartValues(e.slice(0, 3))).toEqual([null, null, null]);
    expect(e[3]).toBeCloseTo(4, 10); // (2+4+6)/3
    expect(e[4]).toBeCloseTo(0.5 * 8 + 0.5 * 4, 10); // 6
    expect(e[5]).toBeCloseTo(0.5 * 10 + 0.5 * 6, 10); // 8

    // WMA(3): weights 1, 2, 3 / 6
    const w = wma([10, 20, 30, 40], 3);
    expect(Number.isNaN(w[0])).toBe(true);
    expect(Number.isNaN(w[1])).toBe(true);
    expect(w[2]).toBeCloseTo((1 * 10 + 2 * 20 + 3 * 30) / 6, 10);
    expect(w[3]).toBeCloseTo((1 * 20 + 2 * 30 + 3 * 40) / 6, 10);

    // RMA(3): alpha = 1/3, seeded with SMA (unlike EMA alpha=0.5)
    const r = rma(leadingNan, 3);
    expect(r[3]).toBeCloseTo(4, 10); // (2+4+6)/3
    expect(r[4]).toBeCloseTo((4 * 2 + 8) / 3, 10); // 16/3 = 5.3333...
    expect(r[5]).toBeCloseTo(((16 / 3) * 2 + 10) / 3, 10); // (32/3 + 10)/3 = 62/9
    expect(r[4]).not.toBeCloseTo(e[4]!, 5);
  });

  it('computes hma, dema, tema, t3, alma, and linreg accurately against manual formulas', () => {
    const src = [10, 12, 15, 14, 16, 18, 20, 22, 24, 26, 28, 30, 31, 33, 32, 35];

    // HMA(4): halfLen=2, sqrtLen=2
    const w2 = wma(src, 2);
    const w4 = wma(src, 4);
    const diff = src.map((_, i) => 2 * w2[i]! - w4[i]!);
    const expectedHma = wma(diff, 2);
    const actualHma = hma(src, 4);
    for (let i = 0; i < src.length; i += 1) {
      if (Number.isNaN(expectedHma[i])) {
        expect(Number.isNaN(actualHma[i])).toBe(true);
      } else {
        expect(actualHma[i]).toBeCloseTo(expectedHma[i]!, 10);
      }
    }

    // DEMA(3) and TEMA(3)
    const e1 = ema(src, 3);
    const e2 = ema(e1, 3);
    const e3 = ema(e2, 3);
    const d = dema(src, 3);
    const tm = tema(src, 3);
    expect(d[src.length - 1]).toBeCloseTo(
      2 * e1[src.length - 1]! - e2[src.length - 1]!,
      10
    );
    expect(tm[src.length - 1]).toBeCloseTo(
      3 * (e1[src.length - 1]! - e2[src.length - 1]!) + e3[src.length - 1]!,
      10
    );

    // T3(3, 0.7): 6 cascaded EMA(3)s => warmup is 6 * (3 - 1) = 12 bars (first finite at index 12)
    const constant = [50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50];
    const t3Const = t3(constant, 3, 0.7);
    expect(Number.isNaN(t3Const[11])).toBe(true);
    expect(t3Const[t3Const.length - 1]).toBeCloseTo(50, 10);

    const e4 = ema(e3, 3);
    const e5 = ema(e4, 3);
    const e6 = ema(e5, 3);
    const b = 0.7;
    const expectedT3Last =
      -b * b * b * e6[src.length - 1]! +
      (3 * b * b + 3 * b * b * b) * e5[src.length - 1]! +
      (-6 * b * b - 3 * b - 3 * b * b * b) * e4[src.length - 1]! +
      (1 + 3 * b + b * b * b + 3 * b * b) * e3[src.length - 1]!;
    const actualT3 = t3(src, 3, 0.7);
    expect(Number.isNaN(actualT3[11])).toBe(true);
    expect(Number.isFinite(actualT3[12])).toBe(true);
    expect(actualT3[src.length - 1]).toBeCloseTo(expectedT3Last, 10);

    // ALMA(4, offset = 0, sigma = 1) manual Gaussian kernel check
    const almaOut = alma([10, 20, 30, 40], 4, 0, 1);
    const s = 4 / 1;
    const weights = [0, 1, 2, 3].map((j) => Math.exp(-(j * j) / (2 * s * s)));
    const wSum = weights.reduce((a, c) => a + c, 0);
    const expectedAlma =
      (10 * weights[0]! + 20 * weights[1]! + 30 * weights[2]! + 40 * weights[3]!) / wSum;
    expect(almaOut[3]).toBeCloseTo(expectedAlma, 10);

    // LINREG(4, offset = 0 and 1) on exact linear series and noisy series
    const linOut0 = linreg([10, 20, 30, 40, 50], 4, 0);
    const linOut1 = linreg([10, 20, 30, 40, 50], 4, 1);
    expect(linOut0[3]).toBeCloseTo(40, 10);
    expect(linOut0[4]).toBeCloseTo(50, 10);
    expect(linOut1[4]).toBeCloseTo(40, 10);

    // Noisy regression check: [1, 3, 2, 4] -> x=[0,1,2,3], meanX=1.5, meanY=2.5
    // cov = (-1.5)(-1.5) + (-0.5)(0.5) + (0.5)(-0.5) + (1.5)(1.5) = 2.25 - 0.25 - 0.25 + 2.25 = 4
    // varX = 5 -> slope = 0.8 -> at x=3: 2.5 + 0.8 * 1.5 = 3.7
    expect(linreg([1, 3, 2, 4], 4, 0)[3]).toBeCloseTo(3.7, 10);
  });

  it('computes tr, rsi, dirmov, adx, ao, highest, lowest, fixnan, and change accurately', () => {
    const high = [10, 12, 15, 14, 16, 17, 18];
    const low = [8, 9, 11, 10, 12, 13, 14];
    const close = [9, 11, 14, 11, 15, 16, 17];

    // Pine default ta.tr (handleNa = false) has NaN at bar 0
    const trDefault = tr(high, low, close);
    expect(Number.isNaN(trDefault[0])).toBe(true);
    expect(trDefault[1]).toBe(3); // max(12-9, |12-9|, |9-9|) = 3
    expect(trDefault[2]).toBe(4); // max(15-11, |15-11|, |11-11|) = 4
    expect(trDefault[3]).toBe(4); // max(14-10, |14-14|, |10-14|) = 4

    const trHandled = tr(high, low, close, true);
    expect(trHandled[0]).toBe(2); // 10 - 8

    // RSI edge cases: all gains -> 100, all losses -> 0, flat -> 50
    const upSeries = [10, 11, 12, 13, 14, 15];
    expect(rsi(upSeries, 3)[3]).toBeCloseTo(100, 10);
    const downSeries = [15, 14, 13, 12, 11, 10];
    expect(rsi(downSeries, 3)[3]).toBeCloseTo(0, 10);
    const flatSeries = [20, 20, 20, 20, 20];
    expect(rsi(flatSeries, 3)[3]).toBeCloseTo(50, 10);

    // Manual RSI(3): closes [44, 46, 45, 48, 47]
    // changes: [NaN, +2, -1, +3, -1]
    // gains:   [NaN,  2,  0,  3,  0] -> rma(3) at idx 3 = (2+0+3)/3 = 5/3; idx 4 = ((5/3)*2 + 0)/3 = 10/9
    // losses:  [NaN,  0,  1,  0,  1] -> rma(3) at idx 3 = (0+1+0)/3 = 1/3; idx 4 = ((1/3)*2 + 1)/3 = 5/9
    // rsi[3] = 100 - 100/(1 + (5/3)/(1/3)) = 100 - 100/6 = 83.333333...
    // rsi[4] = 100 - 100/(1 + (10/9)/(5/9)) = 100 - 100/3 = 66.666666...
    const rsiOut = rsi([44, 46, 45, 48, 47], 3);
    expect(Number.isNaN(rsiOut[2])).toBe(true);
    expect(rsiOut[3]).toBeCloseTo(100 - 100 / 6, 10);
    expect(rsiOut[4]).toBeCloseTo(100 - 100 / 3, 10);

    // fixnan
    expect(toChartValues(fixnan([Number.NaN, 10, Number.NaN, 20, Number.NaN]))).toEqual([
      null,
      10,
      10,
      20,
      20,
    ]);

    // dirmov & adx exact warmup: diLen=2, adxLen=2
    // bar 0: tr=NaN, plusDM=NaN, minusDM=NaN
    // bars 1..2: tr/dm finite -> plus/minus/dx finite at bar 2
    // bars 2..3: dx finite -> adx finite at bar 2 + 2 - 1 = 3!
    const dm = dirmov(high, low, close, 2);
    expect(Number.isNaN(dm.plus[1])).toBe(true);
    expect(Number.isFinite(dm.plus[2])).toBe(true);
    const adxSeries = adx(high, low, close, 2, 2);
    expect(Number.isNaN(adxSeries[2])).toBe(true);
    expect(Number.isFinite(adxSeries[3])).toBe(true);
    const dmiRes = dmi(high, low, close, 2, 2);
    expect(dmiRes.adx[3]).toBeCloseTo(adxSeries[3]!, 10);

    // AO: warmup 33 bars, finite from bar 33 onward
    const rampCandles = makeCandlesFromCloses(
      Array.from({ length: 40 }, (_, i) => 100 + i * 2)
    );
    const aoVals = ao(rampCandles);
    expect(Number.isNaN(aoVals[32])).toBe(true);
    // For constant slope +2/bar: sma(hl2, 5) at i=33 is hl2[31] (diff from sma(34) which is avg(0..33)=hl2[16.5]):
    // (31 - 16.5) * 2 = 29
    expect(aoVals[33]).toBeCloseTo(29, 10);

    // highest & lowest with NaN inside window
    expect(toChartValues(highest([Number.NaN, 3, 9, 4, 2, 7], 3))).toEqual([
      null,
      null,
      null,
      9,
      9,
      7,
    ]);
    expect(toChartValues(lowest([Number.NaN, 3, 9, 4, 2, 7], 3))).toEqual([
      null,
      null,
      null,
      3,
      2,
      2,
    ]);
    expect(toChartValues(change([10, 13, 11], 1))).toEqual([null, 3, -2]);
  });

  it('computes pivothigh, pivotlow (tie-breaking & NaN safety), crossover, crossunder, valuewhen, and barssince', () => {
    // Pivot high at index 2 (value 10), confirmed at index 4 (lbL=2, lbR=2)
    const phSeries = [4, 7, 10, 8, 6, 10, 10, 5, 3];
    const ph = pivothigh(phSeries, 2, 2);
    expect(Number.isNaN(ph[3])).toBe(true);
    expect(ph[4]).toBe(10);

    // Flat plateau [5, 10, 10, 6] with lbL=1, lbR=1:
    // index 1 has right neighbor 10 (not strictly < 10) -> not pivot
    // index 2 has left neighbor 10 (<= 10) and right neighbor 6 (< 10) -> confirmed at index 3
    const plateauHigh = [5, 10, 10, 6];
    expect(toChartValues(pivothigh(plateauHigh, 1, 1))).toEqual([null, null, null, 10]);

    // Flat plateau [10, 3, 3, 7] with lbL=1, lbR=1 -> confirmed at index 3
    const plateauLow = [10, 3, 3, 7];
    expect(toChartValues(pivotlow(plateauLow, 1, 1))).toEqual([null, null, null, 3]);

    // Completely flat series produces zero pivots
    expect(toChartValues(pivotlow([5, 5, 5, 5, 5], 1, 1))).toEqual([
      null,
      null,
      null,
      null,
      null,
    ]);

    // Any NaN inside [p - lbL, i] suppresses pivot
    expect(
      toChartValues(pivotlow([Number.NaN, 10, 2, 10, 12], 2, 2))
    ).toEqual([null, null, null, null, null]);

    // crossover & crossunder
    const a = [1, 2, 3, 2, 1];
    const b = [2, 2, 2, 2, 2];
    expect(crossover(a, b)).toEqual([false, false, true, false, false]);
    expect(crossunder(a, b)).toEqual([false, false, false, false, true]);
    expect(crossover(a, 2)).toEqual([false, false, true, false, false]);

    // valuewhen & barssince
    const cond = [false, true, false, false, true, false];
    const vals = [100, 200, 300, 400, 500, 600];
    expect(toChartValues(valuewhen(cond, vals, 0))).toEqual([
      null,
      200,
      200,
      200,
      500,
      500,
    ]);
    expect(toChartValues(valuewhen(cond, vals, 1))).toEqual([
      null,
      null,
      null,
      null,
      200,
      200,
    ]);
    expect(toChartValues(barssince(cond))).toEqual([null, 0, 1, 2, 0, 1]);
  });

  it('computes vwma, stdev, mfi, and stoch accurately without NaNs after warmup', () => {
    const closes = [10, 12, 11, 14, 13, 16, 15, 18, 17, 20];
    const candles = makeCandlesFromCloses(closes);
    const highs = candles.map((c) => c.high);
    const lows = candles.map((c) => c.low);
    const vols = candles.map((c) => c.volume);

    const sd = stdev([2, 4, 4, 4, 5, 5, 7, 9], 8);
    expect(sd[7]).toBeCloseTo(2.0, 10);

    const vw = vwma(closes, vols, 3);
    const expectedLastVw =
      (18 * vols[7]! + 17 * vols[8]! + 20 * vols[9]!) /
      (vols[7]! + vols[8]! + vols[9]!);
    expect(vw[9]).toBeCloseTo(expectedLastVw, 10);

    const m = mfi(highs, lows, closes, vols, 4);
    expect(Number.isNaN(m[3])).toBe(true);
    expect(m[9]).toBeGreaterThanOrEqual(0);
    expect(m[9]).toBeLessThanOrEqual(100);

    const st = stoch(closes, highs, lows, 4);
    expect(Number.isNaN(st[2])).toBe(true);
    expect(st[9]).toBeGreaterThanOrEqual(0);
    expect(st[9]).toBeLessThanOrEqual(100);
  });
});
