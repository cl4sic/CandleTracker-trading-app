import type {
  Candle,
  CandleColorOverride,
  DivergenceSegment,
  IndicatorDefinition,
  IndicatorPlugin,
  IndicatorResult,
  IndicatorSourceField,
  MarkerSignal,
  PlotSeriesPoint,
} from '../../types.js';
import {
  alma,
  barssince,
  crossover,
  crossunder,
  dema,
  ema,
  extractSource,
  hma,
  linreg,
  nanArray,
  nowMs,
  pivothigh,
  pivotlow,
  rma,
  rsi,
  shiftBool,
  sma,
  t3,
  tema,
  toChartValues,
  valuewhen,
  wma,
} from '../primitives.js';

export type MlRsiMaType =
  | 'SMA'
  | 'Hull'
  | 'Ema'
  | 'Wma'
  | 'Dema'
  | 'RMA'
  | 'LINREG'
  | 'TEMA'
  | 'ALMA'
  | 'T3';

export const ML_RSI_MA_TYPES: readonly MlRsiMaType[] = [
  'SMA',
  'Hull',
  'Ema',
  'Wma',
  'Dema',
  'RMA',
  'LINREG',
  'TEMA',
  'ALMA',
  'T3',
] as const;

export const ML_RSI_BACKQUANT_DEFINITION: IndicatorDefinition = {
  id: 'ml-rsi-backquant',
  name: 'Machine Learning RSI [BackQuant] + Div & Señales',
  shortName: 'ML RSI + Div [BackQuant]',
  description:
    'Bar-by-bar 1D K-Means RSI thresholds with Long/Short signals and non-repainting divergences.',
  pane: 'separate',
  isBuiltIn: true,
  defaultHeight: 210,
  alertConditions: [
    {
      key: 'signalLong',
      label: 'ML RSI: Cruce LONG',
      description: 'Cruce alcista del RSI suavizado sobre umbral Long ML.',
    },
    {
      key: 'signalShort',
      label: 'ML RSI: Cruce SHORT',
      description: 'Cruce bajista del RSI suavizado bajo umbral Short ML.',
    },
    {
      key: 'bullishDiv',
      label: 'ML RSI: DIVERGENCIA ALCISTA (DIV+)',
      description: 'Divergencia alcista confirmada en el pivote derecho.',
    },
    {
      key: 'bearishDiv',
      label: 'ML RSI: DIVERGENCIA BAJISTA (DIV-)',
      description: 'Divergencia bajista confirmada en el pivote derecho.',
    },
  ],
  inputs: [
    {
      key: 'src',
      label: 'Calculation Source',
      type: 'source',
      defaultValue: 'low',
      group: 'Relative Strength Index',
      options: ['close', 'open', 'high', 'low', 'hl2', 'hlc3', 'ohlc4'],
    },
    {
      key: 'rsiLength',
      label: 'RSI Length',
      type: 'number',
      defaultValue: 28,
      min: 2,
      max: 200,
      step: 1,
      group: 'Relative Strength Index',
    },
    {
      key: 'smooth',
      label: 'Smooth RSI?',
      type: 'boolean',
      defaultValue: true,
      group: 'Relative Strength Index',
    },
    {
      key: 'maType',
      label: 'Moving Average Type',
      type: 'select',
      defaultValue: 'ALMA',
      options: [...ML_RSI_MA_TYPES],
      group: 'Relative Strength Index',
    },
    {
      key: 'smoothP',
      label: 'Smoothing Period',
      type: 'number',
      defaultValue: 4,
      min: 1,
      max: 100,
      step: 1,
      group: 'Relative Strength Index',
    },
    {
      key: 'sig',
      label: 'Sigma for ALMA',
      type: 'number',
      defaultValue: 1,
      min: 1,
      max: 20,
      step: 1,
      group: 'Relative Strength Index',
      tooltip: 'Parámetro Sigma para ALMA',
    },
    {
      key: 'thresholdMode',
      label: 'Threshold Mode',
      type: 'select',
      defaultValue: 'Percentiles (p25/p75)',
      options: ['Percentiles (p25/p75)', 'K-Means'],
      group: 'Machine Learning Thresholds',
      tooltip: 'Percentiles configurables o clustering K-Means iterativo.',
    },
    {
      key: 'longPercentile',
      label: 'Long Percentile',
      type: 'number',
      defaultValue: 70,
      min: 50,
      max: 95,
      step: 1,
      group: 'Machine Learning Thresholds',
      tooltip: 'Percentil superior para el umbral Long en modo Percentiles.',
    },
    {
      key: 'shortPercentile',
      label: 'Short Percentile',
      type: 'number',
      defaultValue: 25,
      min: 5,
      max: 50,
      step: 1,
      group: 'Machine Learning Thresholds',
      tooltip: 'Percentil inferior para el umbral Short en modo Percentiles.',
    },
    {
      key: 'minThresh',
      label: 'Threshold Range Min',
      type: 'number',
      defaultValue: 10,
      min: 1,
      max: 99,
      step: 1,
      group: 'Machine Learning Thresholds',
    },
    {
      key: 'maxThresh',
      label: 'Max',
      type: 'number',
      defaultValue: 90,
      min: 1,
      max: 99,
      step: 1,
      group: 'Machine Learning Thresholds',
    },
    {
      key: 'step',
      label: 'Step',
      type: 'number',
      defaultValue: 5,
      min: 1,
      max: 50,
      step: 1,
      group: 'Machine Learning Thresholds',
    },
    {
      key: 'perfAlpha',
      label: 'Performance Memory',
      type: 'number',
      defaultValue: 10,
      min: 2,
      max: 100,
      step: 1,
      group: 'ML Optimization',
      tooltip: 'Ponderación de datos pasados.',
    },
    {
      key: 'maxIter',
      label: 'Max Clustering Steps',
      type: 'number',
      defaultValue: 1000,
      min: 1,
      max: 5000,
      step: 10,
      group: 'ML Optimization',
    },
    {
      key: 'maxData',
      label: 'Max Data Points',
      type: 'number',
      defaultValue: 3000,
      min: 10,
      max: 10000,
      step: 50,
      group: 'ML Optimization',
    },
    {
      key: 'showthres',
      label: 'Mostrar Líneas de Umbral?',
      type: 'boolean',
      defaultValue: true,
      group: 'UI Settings',
    },
    {
      key: 'paintCandles',
      label: 'Colorear Velas del Gráfico?',
      type: 'boolean',
      defaultValue: false,
      group: 'UI Settings',
    },
    {
      key: 'showShapes',
      label: 'Mostrar Triángulos de Señal (Long/Short)?',
      type: 'boolean',
      defaultValue: true,
      group: 'UI Settings',
    },
    {
      key: 'linew',
      label: 'Grosor Línea Señal',
      type: 'number',
      defaultValue: 3,
      min: 1,
      max: 4,
      step: 1,
      group: 'UI Settings',
    },
    {
      key: 'longcol',
      label: 'Color Long',
      type: 'color',
      defaultValue: '#00ff00',
      group: 'UI Settings',
    },
    {
      key: 'shortcol',
      label: 'Color Short',
      type: 'color',
      defaultValue: '#ff0000',
      group: 'UI Settings',
    },
    {
      key: 'neucol',
      label: 'Color Neutral',
      type: 'color',
      defaultValue: '#787b86',
      group: 'UI Settings',
    },
    {
      key: 'showDiv',
      label: 'Mostrar Divergencias en RSI?',
      type: 'boolean',
      defaultValue: true,
      group: 'Configuración de Divergencias',
    },
    {
      key: 'lbL',
      label: 'Pivote Izquierdo (Lookback Left)',
      type: 'number',
      defaultValue: 5,
      min: 1,
      max: 50,
      step: 1,
      group: 'Configuración de Divergencias',
    },
    {
      key: 'lbR',
      label: 'Pivote Derecho (Lookback Right)',
      type: 'number',
      defaultValue: 5,
      min: 1,
      max: 50,
      step: 1,
      group: 'Configuración de Divergencias',
    },
    {
      key: 'rangeMin',
      label: 'Mínimo de Velas entre Pivotes',
      type: 'number',
      defaultValue: 5,
      min: 1,
      max: 200,
      step: 1,
      group: 'Configuración de Divergencias',
    },
    {
      key: 'rangeMax',
      label: 'Máximo de Velas entre Pivotes',
      type: 'number',
      defaultValue: 60,
      min: 5,
      max: 500,
      step: 1,
      group: 'Configuración de Divergencias',
    },
    {
      key: 'bullDivCol',
      label: 'Color Div. Alcista (+)',
      type: 'color',
      defaultValue: '#00e676',
      group: 'Configuración de Divergencias',
    },
    {
      key: 'bearDivCol',
      label: 'Color Div. Bajista (-)',
      type: 'color',
      defaultValue: '#ff5252',
      group: 'Configuración de Divergencias',
    },
  ],
};

function numParam(
  params: Record<string, number | boolean | string>,
  key: string,
  fallback: number
): number {
  const raw = params[key];
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : fallback;
}

function boolParam(
  params: Record<string, number | boolean | string>,
  key: string,
  fallback: boolean
): boolean {
  const raw = params[key];
  return typeof raw === 'boolean' ? raw : fallback;
}

function strParam(
  params: Record<string, number | boolean | string>,
  key: string,
  fallback: string
): string {
  const raw = params[key];
  return typeof raw === 'string' && raw.length > 0 ? raw : fallback;
}

export function applyMovingAverage(
  src: ArrayLike<number>,
  len: number,
  maType: MlRsiMaType,
  almaSigma: number
): Float64Array {
  switch (maType) {
    case 'SMA':
      return sma(src, len);
    case 'Hull':
      return hma(src, len);
    case 'Ema':
      return ema(src, len);
    case 'Wma':
      return wma(src, len);
    case 'Dema':
      return dema(src, len);
    case 'RMA':
      return rma(src, len);
    case 'LINREG':
      return linreg(src, len, 0);
    case 'TEMA':
      return tema(src, len);
    case 'ALMA':
      return alma(src, len, 0, almaSigma);
    case 'T3':
      return t3(src, len, 0.7);
  }
}

/**
 * Linear interpolation percentile on an already-sorted array (`0 <= p <= 100`),
 * matching Pine Script's `array.percentile_linear_interpolation`.
 */
export function percentileLinearSorted(
  sorted: ArrayLike<number>,
  size: number,
  p: number
): number {
  if (size <= 0) return Number.NaN;
  if (size === 1) return sorted[0]!;
  const pos = (p / 100) * (size - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  const frac = pos - lo;
  const vLo = sorted[lo]!;
  return vLo + frac * (sorted[hi]! - vLo);
}

/**
 * Lower bound: first index in `[lo, hi)` where `sorted[idx] >= target`.
 */
function lowerBound(
  sorted: Float64Array,
  size: number,
  target: number
): number {
  let lo = 0;
  let hi = size;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (sorted[mid]! < target) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  return lo;
}

/**
 * Upper bound: first index in `[start, size)` where `sorted[idx] > target`.
 */
function upperBound(
  sorted: Float64Array,
  start: number,
  size: number,
  target: number
): number {
  let lo = start;
  let hi = size;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (sorted[mid]! <= target) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  return lo;
}

/**
 * Exact 1-D brute-force reference K-Means over 3 clusters `[0, 1, 2]`,
 * initialized with linear percentiles `[25, 50, 75]`.
 * Exposed for mathematical parity verification in unit tests.
 */
export function runKMeans1DReference(
  values: ArrayLike<number>,
  maxIter: number,
  tolerance = 1e-9
): [number, number, number] {
  const n = values.length;
  if (n <= 3) {
    return [Number.NaN, Number.NaN, Number.NaN];
  }

  const sorted = new Float64Array(n);
  for (let i = 0; i < n; i += 1) sorted[i] = values[i]!;
  sorted.sort();

  let c0 = percentileLinearSorted(sorted, n, 25);
  let c1 = percentileLinearSorted(sorted, n, 50);
  let c2 = percentileLinearSorted(sorted, n, 75);

  for (let iter = 0; iter <= maxIter; iter += 1) {
    let sum0 = 0;
    let cnt0 = 0;
    let sum1 = 0;
    let cnt1 = 0;
    let sum2 = 0;
    let cnt2 = 0;

    for (let i = 0; i < n; i += 1) {
      const v = values[i]!;
      const d0 = Math.abs(v - c0);
      const d1 = Math.abs(v - c1);
      const d2 = Math.abs(v - c2);

      // Smallest cluster index wins ties, matching array.indexof(distances, array.min(distances)).
      if (d0 <= d1 && d0 <= d2) {
        sum0 += v;
        cnt0 += 1;
      } else if (d1 <= d2) {
        sum1 += v;
        cnt1 += 1;
      } else {
        sum2 += v;
        cnt2 += 1;
      }
    }

    const n0 = cnt0 > 0 ? sum0 / cnt0 : c0;
    const n1 = cnt1 > 0 ? sum1 / cnt1 : c1;
    const n2 = cnt2 > 0 ? sum2 / cnt2 : c2;

    if (
      (n0 === c0 && n1 === c1 && n2 === c2) ||
      (Math.abs(n0 - c0) <= tolerance &&
        Math.abs(n1 - c1) <= tolerance &&
        Math.abs(n2 - c2) <= tolerance)
    ) {
      return [n0, n1, n2];
    }

    c0 = n0;
    c1 = n1;
    c2 = n2;
  }

  return [c0, c1, c2];
}

/**
 * Optimized O(log M) per-iteration 1D K-Means over sorted array + prefix sums.
 * Mathematically equivalent to `runKMeans1DReference` including boundary tie-breaking.
 */
function runKMeans1DSorted(
  sorted: Float64Array,
  prefix: Float64Array,
  size: number,
  maxIter: number,
  tolerance = 1e-9
): [number, number, number] {
  let c0 = percentileLinearSorted(sorted, size, 25);
  let c1 = percentileLinearSorted(sorted, size, 50);
  let c2 = percentileLinearSorted(sorted, size, 75);

  for (let iter = 0; iter <= maxIter; iter += 1) {
    let n0: number;
    let n1: number;
    let n2: number;

    if (c0 < c1 && c1 < c2) {
      const m01 = (c0 + c1) * 0.5;
      const m12 = (c1 + c2) * 0.5;

      let idx1 = upperBound(sorted, 0, size, m01);
      // Refine boundary using exact Math.abs distance tie-breaking.
      while (idx1 > 0) {
        const x = sorted[idx1 - 1]!;
        if (Math.abs(x - c0) <= Math.abs(x - c1)) break;
        idx1 -= 1;
      }
      while (idx1 < size) {
        const x = sorted[idx1]!;
        if (Math.abs(x - c0) > Math.abs(x - c1)) break;
        idx1 += 1;
      }

      let idx2 = upperBound(sorted, idx1, size, m12);
      while (idx2 > idx1) {
        const x = sorted[idx2 - 1]!;
        if (Math.abs(x - c1) <= Math.abs(x - c2)) break;
        idx2 -= 1;
      }
      while (idx2 < size) {
        const x = sorted[idx2]!;
        if (Math.abs(x - c1) > Math.abs(x - c2)) break;
        idx2 += 1;
      }

      n0 = idx1 > 0 ? prefix[idx1]! / idx1 : c0;
      n1 = idx2 > idx1 ? (prefix[idx2]! - prefix[idx1]!) / (idx2 - idx1) : c1;
      n2 = size > idx2 ? (prefix[size]! - prefix[idx2]!) / (size - idx2) : c2;
    } else {
      // Degenerate tie case (e.g. >=25% identical values): exact fallback scan.
      let sum0 = 0;
      let cnt0 = 0;
      let sum1 = 0;
      let cnt1 = 0;
      let sum2 = 0;
      let cnt2 = 0;

      for (let i = 0; i < size; i += 1) {
        const v = sorted[i]!;
        const d0 = Math.abs(v - c0);
        const d1 = Math.abs(v - c1);
        const d2 = Math.abs(v - c2);

        if (d0 <= d1 && d0 <= d2) {
          sum0 += v;
          cnt0 += 1;
        } else if (d1 <= d2) {
          sum1 += v;
          cnt1 += 1;
        } else {
          sum2 += v;
          cnt2 += 1;
        }
      }

      n0 = cnt0 > 0 ? sum0 / cnt0 : c0;
      n1 = cnt1 > 0 ? sum1 / cnt1 : c1;
      n2 = cnt2 > 0 ? sum2 / cnt2 : c2;
    }

    if (
      (n0 === c0 && n1 === c1 && n2 === c2) ||
      (Math.abs(n0 - c0) <= tolerance &&
        Math.abs(n1 - c1) <= tolerance &&
        Math.abs(n2 - c2) <= tolerance)
    ) {
      return [n0, n1, n2];
    }

    c0 = n0;
    c1 = n1;
    c2 = n2;
  }

  return [c0, c1, c2];
}

export function computeMlRsiBackquant(
  candles: readonly Candle[],
  params: Record<string, number | boolean | string> = {}
): IndicatorResult {
  const startedAt = nowMs();

  const srcField = strParam(params, 'src', 'low') as IndicatorSourceField;
  const rsiLength = Math.max(2, Math.floor(numParam(params, 'rsiLength', 28)));
  const thresholdMode = strParam(params, 'thresholdMode', 'Percentiles (p25/p75)');
  const longPercentile = Math.min(99, Math.max(50, numParam(params, 'longPercentile', 70)));
  const shortPercentile = Math.min(50, Math.max(1, numParam(params, 'shortPercentile', 25)));
  const smooth = boolParam(params, 'smooth', true);
  const rawMaType = strParam(params, 'maType', 'ALMA');
  const maType: MlRsiMaType = (ML_RSI_MA_TYPES as readonly string[]).includes(rawMaType)
    ? (rawMaType as MlRsiMaType)
    : 'ALMA';
  const smoothP = Math.max(1, Math.floor(numParam(params, 'smoothP', 4)));
  const sig = Math.max(1, Math.floor(numParam(params, 'sig', 1)));

  const minThresh = numParam(params, 'minThresh', 10);
  const maxThresh = numParam(params, 'maxThresh', 90);
  const step = Math.max(1, numParam(params, 'step', 5));
  const perfAlpha = Math.max(2, numParam(params, 'perfAlpha', 10));
  const maxIter = Math.max(1, Math.floor(numParam(params, 'maxIter', 1000)));
  const maxData = Math.max(10, Math.floor(numParam(params, 'maxData', 3000)));

  // Preserve Pine `factors` array metadata cleanly.
  const factorCount =
    maxThresh >= minThresh ? Math.floor((maxThresh - minThresh) / step) + 1 : 0;
  void factorCount;
  void perfAlpha;

  const showthres = boolParam(params, 'showthres', true);
  const paintCandles = boolParam(params, 'paintCandles', false);
  const showShapes = boolParam(params, 'showShapes', true);
  const linew = Math.min(4, Math.max(1, Math.floor(numParam(params, 'linew', 3))));
  const longcol = strParam(params, 'longcol', '#00ff00');
  const shortcol = strParam(params, 'shortcol', '#ff0000');
  const neucol = strParam(params, 'neucol', '#787b86');

  const showDiv = boolParam(params, 'showDiv', true);
  const lbL = Math.max(1, Math.floor(numParam(params, 'lbL', 5)));
  const lbR = Math.max(1, Math.floor(numParam(params, 'lbR', 5)));
  const rangeMin = Math.max(1, Math.floor(numParam(params, 'rangeMin', 5)));
  const rangeMax = Math.max(5, Math.floor(numParam(params, 'rangeMax', 60)));
  const bullDivCol = strParam(params, 'bullDivCol', '#00e676');
  const bearDivCol = strParam(params, 'bearDivCol', '#ff5252');

  const n = candles.length;
  const source = extractSource(candles, srcField);
  let rsiSeries = rsi(source, rsiLength);
  if (smooth) {
    rsiSeries = applyMovingAverage(rsiSeries, smoothP, maType, sig);
  }

  const longS = nanArray(n);
  const shortS = nanArray(n);

  // Sliding window of up to `maxData` valid RSI values ending at bar `i` (strictly no lookahead).
  const ring = new Float64Array(maxData);
  const sorted = new Float64Array(maxData);
  const prefix = new Float64Array(maxData + 1);
  let ringHead = 0;
  let winSize = 0;

  for (let i = 0; i < n; i += 1) {
    const val = rsiSeries[i]!;
    if (!Number.isFinite(val)) {
      continue;
    }

    let updateStart = 0;
    if (winSize < maxData) {
      ring[winSize] = val;
      const insIdx = lowerBound(sorted, winSize, val);
      sorted.copyWithin(insIdx + 1, insIdx, winSize);
      sorted[insIdx] = val;
      winSize += 1;
      updateStart = insIdx;
    } else {
      const evicted = ring[ringHead]!;
      ring[ringHead] = val;
      ringHead = (ringHead + 1) % maxData;

      if (evicted !== val) {
        const remIdx = lowerBound(sorted, winSize, evicted);
        sorted.copyWithin(remIdx, remIdx + 1, winSize);
        const insIdx = lowerBound(sorted, winSize - 1, val);
        sorted.copyWithin(insIdx + 1, insIdx, winSize - 1);
        sorted[insIdx] = val;
        updateStart = remIdx < insIdx ? remIdx : insIdx;
      } else {
        updateStart = winSize;
      }
    }

    for (let k = updateStart; k < winSize; k += 1) {
      prefix[k + 1] = prefix[k]! + sorted[k]!;
    }

    if (winSize > 3) {
      if (thresholdMode === 'K-Means') {
        const [c0, , c2] = runKMeans1DSorted(sorted, prefix, winSize, maxIter, 1e-9);
        shortS[i] = c0;
        longS[i] = c2;
      } else {
        shortS[i] = percentileLinearSorted(sorted, winSize, shortPercentile);
        longS[i] = percentileLinearSorted(sorted, winSize, longPercentile);
      }
    }
  }

  // Crossover / Crossunder entry signals
  const signalLong = crossover(rsiSeries, longS);
  const signalShort = crossunder(rsiSeries, shortS);

  // Non-repainting divergences (pivot confirmed at bar `i`, anchored at `i - lbR`)
  const rsiPl = pivotlow(rsiSeries, lbL, lbR);
  const rsiPh = pivothigh(rsiSeries, lbL, lbR);

  const plCond = new Array<boolean>(n);
  const phCond = new Array<boolean>(n);
  const lowSeries = extractSource(candles, 'low');
  const highSeries = extractSource(candles, 'high');
  const rsiAtR = new Float64Array(n).fill(Number.NaN);
  const lowAtR = new Float64Array(n).fill(Number.NaN);
  const highAtR = new Float64Array(n).fill(Number.NaN);
  const barAtR = new Float64Array(n).fill(Number.NaN);

  for (let i = 0; i < n; i += 1) {
    plCond[i] = Number.isFinite(rsiPl[i]!);
    phCond[i] = Number.isFinite(rsiPh[i]!);
    const p = i - lbR;
    if (p >= 0) {
      rsiAtR[i] = rsiSeries[p]!;
      lowAtR[i] = lowSeries[p]!;
      highAtR[i] = highSeries[p]!;
      barAtR[i] = p;
    }
  }

  const prevRsiPl = valuewhen(plCond, rsiAtR, 1);
  const prevLowPl = valuewhen(plCond, lowAtR, 1);
  const prevBarPl = valuewhen(plCond, barAtR, 1);
  const plBars = barssince(shiftBool(plCond, 1));

  const prevRsiPh = valuewhen(phCond, rsiAtR, 1);
  const prevHighPh = valuewhen(phCond, highAtR, 1);
  const prevBarPh = valuewhen(phCond, barAtR, 1);
  const phBars = barssince(shiftBool(phCond, 1));

  const bullishDiv = new Array<boolean>(n).fill(false);
  const bearishDiv = new Array<boolean>(n).fill(false);
  const divergences: DivergenceSegment[] = [];

  for (let i = 0; i < n; i += 1) {
    const p = i - lbR;
    if (p < 0) continue;

    if (plCond[i]) {
      const barsSincePrev = plBars[i]!;
      const pLow = lowAtR[i]!;
      const pRsi = rsiAtR[i]!;
      const oldLow = prevLowPl[i]!;
      const oldRsi = prevRsiPl[i]!;
      const oldBar = prevBarPl[i]!;
      if (
        Number.isFinite(barsSincePrev) &&
        barsSincePrev >= rangeMin &&
        barsSincePrev <= rangeMax &&
        Number.isFinite(pLow) &&
        Number.isFinite(oldLow) &&
        Number.isFinite(pRsi) &&
        Number.isFinite(oldRsi) &&
        Number.isFinite(oldBar) &&
        pLow < oldLow &&
        pRsi > oldRsi
      ) {
        bullishDiv[i] = true;
        if (showDiv) {
          const startIdx = Math.round(oldBar);
          if (startIdx >= 0 && startIdx < n) {
            divergences.push({
              id: `ml-rsi-div-bull-${candles[startIdx]!.time}-${candles[p]!.time}`,
              kind: 'bullish',
              label: 'DIV+',
              startTime: candles[startIdx]!.time,
              startValue: oldRsi,
              endTime: candles[p]!.time,
              endValue: pRsi,
              color: bullDivCol,
              lineWidth: 2,
              confirmedAtTime: candles[i]!.time,
            });
          }
        }
      }
    }

    if (phCond[i]) {
      const barsSincePrev = phBars[i]!;
      const pHigh = highAtR[i]!;
      const pRsi = rsiAtR[i]!;
      const oldHigh = prevHighPh[i]!;
      const oldRsi = prevRsiPh[i]!;
      const oldBar = prevBarPh[i]!;
      if (
        Number.isFinite(barsSincePrev) &&
        barsSincePrev >= rangeMin &&
        barsSincePrev <= rangeMax &&
        Number.isFinite(pHigh) &&
        Number.isFinite(oldHigh) &&
        Number.isFinite(pRsi) &&
        Number.isFinite(oldRsi) &&
        Number.isFinite(oldBar) &&
        pHigh > oldHigh &&
        pRsi < oldRsi
      ) {
        bearishDiv[i] = true;
        if (showDiv) {
          const startIdx = Math.round(oldBar);
          if (startIdx >= 0 && startIdx < n) {
            divergences.push({
              id: `ml-rsi-div-bear-${candles[startIdx]!.time}-${candles[p]!.time}`,
              kind: 'bearish',
              label: 'DIV-',
              startTime: candles[startIdx]!.time,
              startValue: oldRsi,
              endTime: candles[p]!.time,
              endValue: pRsi,
              color: bearDivCol,
              lineWidth: 2,
              confirmedAtTime: candles[i]!.time,
            });
          }
        }
      }
    }
  }

  // Build chart-safe plot points & bar colors
  const rsiChart = toChartValues(rsiSeries);
  const longChart = toChartValues(longS);
  const shortChart = toChartValues(shortS);

  const rsiPoints = new Array<PlotSeriesPoint>(n);
  const longPoints = new Array<PlotSeriesPoint>(n);
  const shortPoints = new Array<PlotSeriesPoint>(n);
  const candleColors: CandleColorOverride[] = [];
  const markers: MarkerSignal[] = [];

  for (let i = 0; i < n; i += 1) {
    const time = candles[i]!.time;
    const r = rsiChart[i]!;
    const l = longChart[i]!;
    const s = shortChart[i]!;

    let barColor = neucol;
    if (r !== null) {
      if (l !== null && r > l) {
        barColor = longcol;
      } else if (s !== null && r < s) {
        barColor = shortcol;
      }
    }

    rsiPoints[i] = r !== null ? { time, value: r, color: barColor } : { time, value: null };
    longPoints[i] = { time, value: showthres ? l : null };
    shortPoints[i] = { time, value: showthres ? s : null };

    if (paintCandles && r !== null) {
      candleColors.push({
        time,
        color: barColor,
        wickColor: barColor,
        borderColor: barColor,
      });
    }

    if (showShapes) {
      if (signalLong[i]) {
        markers.push({
          id: `ml-rsi-long-${time}`,
          time,
          position: 'belowBar',
          shape: 'triangleUp',
          color: '#00E676',
          text: 'LONG',
          size: 1,
          seriesId: 'rsi',
          signalType: 'signalLong',
        });
      }
      if (signalShort[i]) {
        markers.push({
          id: `ml-rsi-short-${time}`,
          time,
          position: 'aboveBar',
          shape: 'triangleDown',
          color: '#FF5252',
          text: 'SHORT',
          size: 1,
          seriesId: 'rsi',
          signalType: 'signalShort',
        });
      }
    }
  }

  let latestRsi: number | null = null;
  let latestLong: number | null = null;
  let latestShort: number | null = null;
  for (let i = n - 1; i >= 0; i -= 1) {
    if (latestRsi === null && rsiChart[i] !== null) latestRsi = rsiChart[i]!;
    if (latestLong === null && longChart[i] !== null) latestLong = longChart[i]!;
    if (latestShort === null && shortChart[i] !== null) latestShort = shortChart[i]!;
    if (latestRsi !== null && latestLong !== null && latestShort !== null) break;
  }

  const computeTimeMs = Math.round((nowMs() - startedAt) * 1000) / 1000;

  return {
    indicatorId: 'ml-rsi-backquant',
    pane: 'separate',
    plots: [
      {
        id: 'rsi',
        title: 'RSI',
        style: 'line',
        color: neucol,
        lineWidth: linew,
        display: 'pane',
        legendLabel: 'ML RSI',
        data: rsiPoints,
      },
      {
        id: 'long_threshold',
        title: 'Long ML Threshold',
        style: 'line',
        color: longcol,
        lineWidth: 1,
        display: showthres ? 'pane' : 'none',
        legendLabel: 'Long ML',
        data: longPoints,
      },
      {
        id: 'short_threshold',
        title: 'Short ML Threshold',
        style: 'line',
        color: shortcol,
        lineWidth: 1,
        display: showthres ? 'pane' : 'none',
        legendLabel: 'Short ML',
        data: shortPoints,
      },
    ],
    markers,
    divergences,
    ...(paintCandles ? { candleColors } : {}),
    legendValues: {
      rsi: latestRsi,
      longThreshold: latestLong,
      shortThreshold: latestShort,
    },
    signals: {
      signalLong,
      signalShort,
      bullishDiv,
      bearishDiv,
    },
    computeTimeMs,
  };
}

export const mlRsiBackquantPlugin: IndicatorPlugin = {
  definition: ML_RSI_BACKQUANT_DEFINITION,
  compute: computeMlRsiBackquant,
};
