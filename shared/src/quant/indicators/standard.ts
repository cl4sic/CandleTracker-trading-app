import type {
  Candle,
  IndicatorDefinition,
  IndicatorPlugin,
  IndicatorResult,
  IndicatorSourceField,
  PlotSeriesPoint,
} from '../../types.js';
import {
  dmi,
  ema,
  extractSource,
  highest,
  lowest,
  nanArray,
  rma,
  rsi,
  sma,
  stdev,
  toChartValues,
  tr,
} from '../primitives.js';

function makePoints(
  candles: readonly Candle[],
  values: ArrayLike<number>,
  colorFn?: (index: number, value: number) => string
): PlotSeriesPoint[] {
  const chartVals = toChartValues(values);
  const n = candles.length;
  const out = new Array<PlotSeriesPoint>(n);
  for (let i = 0; i < n; i += 1) {
    const val = chartVals[i]!;
    const point: PlotSeriesPoint = {
      time: candles[i]!.time,
      value: val,
    };
    if (val !== null && colorFn) {
      point.color = colorFn(i, val);
    }
    out[i] = point;
  }
  return out;
}

function makeConstantLine(
  candles: readonly Candle[],
  value: number
): PlotSeriesPoint[] {
  const n = candles.length;
  const out = new Array<PlotSeriesPoint>(n);
  for (let i = 0; i < n; i += 1) {
    out[i] = {
      time: candles[i]!.time,
      value,
    };
  }
  return out;
}

function latestFinite(series: ArrayLike<number>): number | null {
  for (let i = series.length - 1; i >= 0; i -= 1) {
    const v = series[i]!;
    if (Number.isFinite(v)) return v;
  }
  return null;
}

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

export const RSI_DEFINITION: IndicatorDefinition = {
  id: 'rsi',
  name: 'Relative Strength Index',
  shortName: 'RSI',
  description: 'Standard Wilder RSI oscillator with configurable thresholds.',
  pane: 'separate',
  isBuiltIn: true,
  defaultHeight: 160,
  inputs: [
    {
      key: 'src',
      label: 'Source',
      type: 'source',
      defaultValue: 'close',
      options: ['close', 'open', 'high', 'low', 'hl2', 'hlc3', 'ohlc4'],
    },
    {
      key: 'length',
      label: 'Length',
      type: 'number',
      defaultValue: 14,
      min: 2,
      max: 200,
      step: 1,
    },
    {
      key: 'overbought',
      label: 'Overbought',
      type: 'number',
      defaultValue: 70,
      min: 50,
      max: 100,
      step: 1,
    },
    {
      key: 'oversold',
      label: 'Oversold',
      type: 'number',
      defaultValue: 30,
      min: 0,
      max: 50,
      step: 1,
    },
    {
      key: 'color',
      label: 'Color',
      type: 'color',
      defaultValue: '#7E57C2',
    },
  ],
};

export function computeStandardRsi(
  candles: readonly Candle[],
  params: Record<string, number | boolean | string> = {}
): IndicatorResult {
  const srcField = strParam(params, 'src', 'close') as IndicatorSourceField;
  const length = Math.max(2, Math.floor(numParam(params, 'length', 14)));
  const overbought = numParam(params, 'overbought', 70);
  const oversold = numParam(params, 'oversold', 30);
  const color = strParam(params, 'color', '#7E57C2');

  const source = extractSource(candles, srcField);
  const values = rsi(source, length);

  return {
    indicatorId: 'rsi',
    pane: 'separate',
    plots: [
      {
        id: 'rsi',
        title: `RSI (${length})`,
        style: 'line',
        color,
        lineWidth: 2,
        display: 'pane',
        data: makePoints(candles, values),
      },
      {
        id: 'overbought',
        title: 'Overbought',
        style: 'hline',
        color: 'rgba(139, 148, 158, 0.45)',
        lineWidth: 1,
        lineStyle: 'dashed',
        display: 'pane',
        constantValue: overbought,
        data: makeConstantLine(candles, overbought),
      },
      {
        id: 'oversold',
        title: 'Oversold',
        style: 'hline',
        color: 'rgba(139, 148, 158, 0.45)',
        lineWidth: 1,
        lineStyle: 'dashed',
        display: 'pane',
        constantValue: oversold,
        data: makeConstantLine(candles, oversold),
      },
    ],
    markers: [],
    divergences: [],
    legendValues: {
      rsi: latestFinite(values),
    },
  };
}

export const rsiPlugin: IndicatorPlugin = {
  definition: RSI_DEFINITION,
  compute: computeStandardRsi,
};

export const AO_DEFINITION: IndicatorDefinition = {
  id: 'ao',
  name: 'Awesome Oscillator',
  shortName: 'AO',
  description: 'Standard Bill Williams Awesome Oscillator (SMA5 - SMA34 of HL2).',
  pane: 'separate',
  isBuiltIn: true,
  defaultHeight: 160,
  inputs: [
    {
      key: 'fastLength',
      label: 'Fast Length',
      type: 'number',
      defaultValue: 5,
      min: 1,
      max: 100,
      step: 1,
    },
    {
      key: 'slowLength',
      label: 'Slow Length',
      type: 'number',
      defaultValue: 34,
      min: 2,
      max: 200,
      step: 1,
    },
    {
      key: 'bullColor',
      label: 'Bull Color',
      type: 'color',
      defaultValue: '#009688',
    },
    {
      key: 'bearColor',
      label: 'Bear Color',
      type: 'color',
      defaultValue: '#F44336',
    },
  ],
};

export function computeStandardAo(
  candles: readonly Candle[],
  params: Record<string, number | boolean | string> = {}
): IndicatorResult {
  const fastLength = Math.max(1, Math.floor(numParam(params, 'fastLength', 5)));
  const slowLength = Math.max(2, Math.floor(numParam(params, 'slowLength', 34)));
  const bullColor = strParam(params, 'bullColor', '#009688');
  const bearColor = strParam(params, 'bearColor', '#F44336');

  const hl2 = extractSource(candles, 'hl2');
  const fast = sma(hl2, fastLength);
  const slow = sma(hl2, slowLength);
  const values = nanArray(candles.length);

  for (let i = 0; i < candles.length; i += 1) {
    const f = fast[i]!;
    const s = slow[i]!;
    if (Number.isFinite(f) && Number.isFinite(s)) {
      values[i] = f - s;
    }
  }

  return {
    indicatorId: 'ao',
    pane: 'separate',
    plots: [
      {
        id: 'zero',
        title: 'Zero Line',
        style: 'hline',
        color: 'rgba(139, 148, 158, 0.45)',
        lineWidth: 1,
        lineStyle: 'dashed',
        display: 'pane',
        constantValue: 0,
        data: makeConstantLine(candles, 0),
      },
      {
        id: 'ao',
        title: 'AO',
        style: 'columns',
        color: bullColor,
        display: 'pane',
        data: makePoints(candles, values, (idx, val) => {
          const prev = idx > 0 ? values[idx - 1]! : 0;
          const prevVal = Number.isFinite(prev) ? prev : 0;
          return val - prevVal <= 0 ? bearColor : bullColor;
        }),
      },
    ],
    markers: [],
    divergences: [],
    legendValues: {
      ao: latestFinite(values),
    },
  };
}

export const aoPlugin: IndicatorPlugin = {
  definition: AO_DEFINITION,
  compute: computeStandardAo,
};

export const ADX_DEFINITION: IndicatorDefinition = {
  id: 'adx',
  name: 'Average Directional Index',
  shortName: 'ADX',
  description: 'Standard Wilder ADX with optional +DI and -DI directional lines.',
  pane: 'separate',
  isBuiltIn: true,
  defaultHeight: 160,
  inputs: [
    {
      key: 'diLength',
      label: 'DI Length',
      type: 'number',
      defaultValue: 14,
      min: 1,
      max: 200,
      step: 1,
    },
    {
      key: 'adxLength',
      label: 'ADX Smoothing',
      type: 'number',
      defaultValue: 14,
      min: 1,
      max: 200,
      step: 1,
    },
    {
      key: 'showDi',
      label: 'Show +DI / -DI',
      type: 'boolean',
      defaultValue: true,
    },
    {
      key: 'adxColor',
      label: 'ADX Color',
      type: 'color',
      defaultValue: '#FF5252',
    },
    {
      key: 'plusDiColor',
      label: '+DI Color',
      type: 'color',
      defaultValue: '#009688',
    },
    {
      key: 'minusDiColor',
      label: '-DI Color',
      type: 'color',
      defaultValue: '#F44336',
    },
  ],
};

export function computeStandardAdx(
  candles: readonly Candle[],
  params: Record<string, number | boolean | string> = {}
): IndicatorResult {
  const diLength = Math.max(1, Math.floor(numParam(params, 'diLength', 14)));
  const adxLength = Math.max(1, Math.floor(numParam(params, 'adxLength', 14)));
  const showDi = boolParam(params, 'showDi', true);
  const adxColor = strParam(params, 'adxColor', '#FF5252');
  const plusDiColor = strParam(params, 'plusDiColor', '#009688');
  const minusDiColor = strParam(params, 'minusDiColor', '#F44336');

  const { adx: adxVals, plus, minus } = dmi(candles, diLength, adxLength);

  return {
    indicatorId: 'adx',
    pane: 'separate',
    plots: [
      {
        id: 'adx',
        title: `ADX (${diLength}, ${adxLength})`,
        style: 'line',
        color: adxColor,
        lineWidth: 2,
        display: 'pane',
        data: makePoints(candles, adxVals),
      },
      {
        id: 'plus_di',
        title: '+DI',
        style: 'line',
        color: plusDiColor,
        lineWidth: 1,
        display: showDi ? 'pane' : 'none',
        data: makePoints(candles, plus),
      },
      {
        id: 'minus_di',
        title: '-DI',
        style: 'line',
        color: minusDiColor,
        lineWidth: 1,
        display: showDi ? 'pane' : 'none',
        data: makePoints(candles, minus),
      },
    ],
    markers: [],
    divergences: [],
    legendValues: {
      adx: latestFinite(adxVals),
      plusDi: latestFinite(plus),
      minusDi: latestFinite(minus),
    },
  };
}

export const adxPlugin: IndicatorPlugin = {
  definition: ADX_DEFINITION,
  compute: computeStandardAdx,
};

export const SMA_DEFINITION: IndicatorDefinition = {
  id: 'sma',
  name: 'Media Móvil Simple (SMA)',
  shortName: 'SMA',
  description: 'Simple Moving Average overlaid on the main price chart.',
  pane: 'overlay',
  isBuiltIn: true,
  inputs: [
    {
      key: 'src',
      label: 'Source',
      type: 'source',
      defaultValue: 'close',
      options: ['close', 'open', 'high', 'low', 'hl2', 'hlc3', 'ohlc4'],
    },
    {
      key: 'length',
      label: 'Length',
      type: 'number',
      defaultValue: 20,
      min: 1,
      max: 500,
      step: 1,
    },
    {
      key: 'color',
      label: 'Color',
      type: 'color',
      defaultValue: '#2962FF',
    },
    {
      key: 'lineWidth',
      label: 'Grosor',
      type: 'number',
      defaultValue: 2,
      min: 1,
      max: 4,
      step: 1,
    },
  ],
};

export function computeStandardSma(
  candles: readonly Candle[],
  params: Record<string, number | boolean | string> = {}
): IndicatorResult {
  const srcField = strParam(params, 'src', 'close') as IndicatorSourceField;
  const length = Math.max(1, Math.floor(numParam(params, 'length', 20)));
  const color = strParam(params, 'color', '#2962FF');
  const lineWidth = Math.max(1, Math.min(4, Math.round(numParam(params, 'lineWidth', 2))));

  const values = sma(extractSource(candles, srcField), length);
  return {
    indicatorId: 'sma',
    pane: 'overlay',
    plots: [
      {
        id: 'sma',
        title: `SMA (${length})`,
        style: 'line',
        color,
        lineWidth,
        display: 'pane',
        legendLabel: `SMA ${length}`,
        data: makePoints(candles, values),
      },
    ],
    markers: [],
    divergences: [],
    legendValues: {
      sma: latestFinite(values),
    },
  };
}

export const smaPlugin: IndicatorPlugin = {
  definition: SMA_DEFINITION,
  compute: computeStandardSma,
};

export const EMA_DEFINITION: IndicatorDefinition = {
  id: 'ema',
  name: 'Media Móvil Exponencial (EMA)',
  shortName: 'EMA',
  description: 'Exponential Moving Average overlaid on the main price chart.',
  pane: 'overlay',
  isBuiltIn: true,
  inputs: [
    {
      key: 'src',
      label: 'Source',
      type: 'source',
      defaultValue: 'close',
      options: ['close', 'open', 'high', 'low', 'hl2', 'hlc3', 'ohlc4'],
    },
    {
      key: 'length',
      label: 'Length',
      type: 'number',
      defaultValue: 20,
      min: 1,
      max: 500,
      step: 1,
    },
    {
      key: 'color',
      label: 'Color',
      type: 'color',
      defaultValue: '#FF9800',
    },
    {
      key: 'lineWidth',
      label: 'Grosor',
      type: 'number',
      defaultValue: 2,
      min: 1,
      max: 4,
      step: 1,
    },
  ],
};

export function computeStandardEma(
  candles: readonly Candle[],
  params: Record<string, number | boolean | string> = {}
): IndicatorResult {
  const srcField = strParam(params, 'src', 'close') as IndicatorSourceField;
  const length = Math.max(1, Math.floor(numParam(params, 'length', 20)));
  const color = strParam(params, 'color', '#FF9800');
  const lineWidth = Math.max(1, Math.min(4, Math.round(numParam(params, 'lineWidth', 2))));

  const values = ema(extractSource(candles, srcField), length);
  return {
    indicatorId: 'ema',
    pane: 'overlay',
    plots: [
      {
        id: 'ema',
        title: `EMA (${length})`,
        style: 'line',
        color,
        lineWidth,
        display: 'pane',
        legendLabel: `EMA ${length}`,
        data: makePoints(candles, values),
      },
    ],
    markers: [],
    divergences: [],
    legendValues: {
      ema: latestFinite(values),
    },
  };
}

export const emaPlugin: IndicatorPlugin = {
  definition: EMA_DEFINITION,
  compute: computeStandardEma,
};

export const BB_DEFINITION: IndicatorDefinition = {
  id: 'bb',
  name: 'Bandas de Bollinger (BB)',
  shortName: 'BB',
  description: 'Bollinger Bands (Basis SMA +/- Mult * StDev) overlaid on price.',
  pane: 'overlay',
  isBuiltIn: true,
  inputs: [
    {
      key: 'src',
      label: 'Source',
      type: 'source',
      defaultValue: 'close',
      options: ['close', 'open', 'high', 'low', 'hl2', 'hlc3', 'ohlc4'],
    },
    {
      key: 'length',
      label: 'Length',
      type: 'number',
      defaultValue: 20,
      min: 2,
      max: 200,
      step: 1,
    },
    {
      key: 'mult',
      label: 'StdDev Mult',
      type: 'number',
      defaultValue: 2,
      min: 0.1,
      max: 10,
      step: 0.1,
    },
    {
      key: 'basisColor',
      label: 'Basis Color',
      type: 'color',
      defaultValue: '#FF9800',
    },
    {
      key: 'bandColor',
      label: 'Bands Color',
      type: 'color',
      defaultValue: '#2962FF',
    },
  ],
};

export function computeStandardBb(
  candles: readonly Candle[],
  params: Record<string, number | boolean | string> = {}
): IndicatorResult {
  const srcField = strParam(params, 'src', 'close') as IndicatorSourceField;
  const length = Math.max(2, Math.floor(numParam(params, 'length', 20)));
  const mult = numParam(params, 'mult', 2);
  const basisColor = strParam(params, 'basisColor', '#FF9800');
  const bandColor = strParam(params, 'bandColor', '#2962FF');

  const source = extractSource(candles, srcField);
  const basis = sma(source, length);
  const dev = stdev(source, length);
  const n = candles.length;
  const upper = nanArray(n);
  const lower = nanArray(n);
  for (let i = 0; i < n; i += 1) {
    const b = basis[i]!;
    const d = dev[i]!;
    if (Number.isFinite(b) && Number.isFinite(d)) {
      upper[i] = b + mult * d;
      lower[i] = b - mult * d;
    }
  }

  return {
    indicatorId: 'bb',
    pane: 'overlay',
    plots: [
      {
        id: 'basis',
        title: `BB Basis (${length})`,
        style: 'line',
        color: basisColor,
        lineWidth: 1,
        display: 'pane',
        legendLabel: 'Basis',
        data: makePoints(candles, basis),
      },
      {
        id: 'upper',
        title: 'BB Upper',
        style: 'line',
        color: bandColor,
        lineWidth: 1,
        display: 'pane',
        legendLabel: 'Upper',
        data: makePoints(candles, upper),
      },
      {
        id: 'lower',
        title: 'BB Lower',
        style: 'line',
        color: bandColor,
        lineWidth: 1,
        display: 'pane',
        legendLabel: 'Lower',
        data: makePoints(candles, lower),
      },
    ],
    markers: [],
    divergences: [],
    legendValues: {
      basis: latestFinite(basis),
      upper: latestFinite(upper),
      lower: latestFinite(lower),
    },
  };
}

export const bbPlugin: IndicatorPlugin = {
  definition: BB_DEFINITION,
  compute: computeStandardBb,
};

export const VWAP_DEFINITION: IndicatorDefinition = {
  id: 'vwap',
  name: 'VWAP (Sesión Diaria)',
  shortName: 'VWAP',
  description: 'Volume Weighted Average Price with daily UTC session reset.',
  pane: 'overlay',
  isBuiltIn: true,
  inputs: [
    {
      key: 'color',
      label: 'Color',
      type: 'color',
      defaultValue: '#E040FB',
    },
    {
      key: 'lineWidth',
      label: 'Grosor',
      type: 'number',
      defaultValue: 2,
      min: 1,
      max: 4,
      step: 1,
    },
  ],
};

export function computeStandardVwap(
  candles: readonly Candle[],
  params: Record<string, number | boolean | string> = {}
): IndicatorResult {
  const color = strParam(params, 'color', '#E040FB');
  const lineWidth = Math.max(1, Math.min(4, Math.round(numParam(params, 'lineWidth', 2))));

  const n = candles.length;
  const values = nanArray(n);
  let curDay = -1;
  let cumPv = 0;
  let cumVol = 0;

  for (let i = 0; i < n; i += 1) {
    const c = candles[i]!;
    const day = Math.floor(c.time / 86400);
    if (day !== curDay) {
      curDay = day;
      cumPv = 0;
      cumVol = 0;
    }
    const typical = (c.high + c.low + c.close) / 3;
    const vol = Math.max(0, c.volume);
    cumPv += typical * vol;
    cumVol += vol;
    values[i] = cumVol > 0 ? cumPv / cumVol : typical;
  }

  return {
    indicatorId: 'vwap',
    pane: 'overlay',
    plots: [
      {
        id: 'vwap',
        title: 'VWAP',
        style: 'line',
        color,
        lineWidth,
        display: 'pane',
        legendLabel: 'VWAP',
        data: makePoints(candles, values),
      },
    ],
    markers: [],
    divergences: [],
    legendValues: {
      vwap: latestFinite(values),
    },
  };
}

export const vwapPlugin: IndicatorPlugin = {
  definition: VWAP_DEFINITION,
  compute: computeStandardVwap,
};

export const MACD_DEFINITION: IndicatorDefinition = {
  id: 'macd',
  name: 'MACD (12, 26, 9)',
  shortName: 'MACD',
  description: 'Moving Average Convergence Divergence with Signal and Histogram.',
  pane: 'separate',
  isBuiltIn: true,
  defaultHeight: 165,
  inputs: [
    {
      key: 'src',
      label: 'Source',
      type: 'source',
      defaultValue: 'close',
      options: ['close', 'open', 'high', 'low', 'hl2', 'hlc3', 'ohlc4'],
    },
    {
      key: 'fastLength',
      label: 'Fast Length',
      type: 'number',
      defaultValue: 12,
      min: 1,
      max: 200,
      step: 1,
    },
    {
      key: 'slowLength',
      label: 'Slow Length',
      type: 'number',
      defaultValue: 26,
      min: 2,
      max: 300,
      step: 1,
    },
    {
      key: 'signalLength',
      label: 'Signal Smoothing',
      type: 'number',
      defaultValue: 9,
      min: 1,
      max: 100,
      step: 1,
    },
    {
      key: 'macdColor',
      label: 'MACD Color',
      type: 'color',
      defaultValue: '#2962FF',
    },
    {
      key: 'signalColor',
      label: 'Signal Color',
      type: 'color',
      defaultValue: '#FF6D00',
    },
  ],
};

export function computeStandardMacd(
  candles: readonly Candle[],
  params: Record<string, number | boolean | string> = {}
): IndicatorResult {
  const srcField = strParam(params, 'src', 'close') as IndicatorSourceField;
  const fastLength = Math.max(1, Math.floor(numParam(params, 'fastLength', 12)));
  const slowLength = Math.max(2, Math.floor(numParam(params, 'slowLength', 26)));
  const signalLength = Math.max(1, Math.floor(numParam(params, 'signalLength', 9)));
  const macdColor = strParam(params, 'macdColor', '#2962FF');
  const signalColor = strParam(params, 'signalColor', '#FF6D00');

  const source = extractSource(candles, srcField);
  const fast = ema(source, fastLength);
  const slow = ema(source, slowLength);
  const n = candles.length;
  const macdVals = nanArray(n);
  for (let i = 0; i < n; i += 1) {
    const f = fast[i]!;
    const s = slow[i]!;
    if (Number.isFinite(f) && Number.isFinite(s)) {
      macdVals[i] = f - s;
    }
  }
  const signalVals = ema(macdVals, signalLength);
  const histVals = nanArray(n);
  for (let i = 0; i < n; i += 1) {
    const m = macdVals[i]!;
    const s = signalVals[i]!;
    if (Number.isFinite(m) && Number.isFinite(s)) {
      histVals[i] = m - s;
    }
  }

  return {
    indicatorId: 'macd',
    pane: 'separate',
    plots: [
      {
        id: 'zero',
        title: 'Zero',
        style: 'hline',
        color: 'rgba(139, 148, 158, 0.45)',
        lineWidth: 1,
        lineStyle: 'dashed',
        display: 'pane',
        constantValue: 0,
        data: makeConstantLine(candles, 0),
      },
      {
        id: 'hist',
        title: 'Histogram',
        style: 'columns',
        color: '#26A69A',
        display: 'pane',
        legendLabel: 'Hist',
        data: makePoints(candles, histVals, (idx, val) => {
          const prev = idx > 0 && Number.isFinite(histVals[idx - 1]!) ? histVals[idx - 1]! : 0;
          if (val >= 0) return val >= prev ? '#26A69A' : '#B2DFDB';
          return val <= prev ? '#FF5252' : '#FFCDD2';
        }),
      },
      {
        id: 'macd',
        title: 'MACD',
        style: 'line',
        color: macdColor,
        lineWidth: 2,
        display: 'pane',
        legendLabel: 'MACD',
        data: makePoints(candles, macdVals),
      },
      {
        id: 'signal',
        title: 'Signal',
        style: 'line',
        color: signalColor,
        lineWidth: 2,
        display: 'pane',
        legendLabel: 'Signal',
        data: makePoints(candles, signalVals),
      },
    ],
    markers: [],
    divergences: [],
    legendValues: {
      macd: latestFinite(macdVals),
      signal: latestFinite(signalVals),
      hist: latestFinite(histVals),
    },
  };
}

export const macdPlugin: IndicatorPlugin = {
  definition: MACD_DEFINITION,
  compute: computeStandardMacd,
};

export const STOCH_DEFINITION: IndicatorDefinition = {
  id: 'stoch',
  name: 'Estocástico (Stoch %K / %D)',
  shortName: 'Stoch',
  description: 'Stochastic oscillator (%K smoothed and %D signal).',
  pane: 'separate',
  isBuiltIn: true,
  defaultHeight: 160,
  inputs: [
    {
      key: 'kLength',
      label: '%K Length',
      type: 'number',
      defaultValue: 14,
      min: 1,
      max: 200,
      step: 1,
    },
    {
      key: 'kSmooth',
      label: '%K Smoothing',
      type: 'number',
      defaultValue: 3,
      min: 1,
      max: 50,
      step: 1,
    },
    {
      key: 'dSmooth',
      label: '%D Smoothing',
      type: 'number',
      defaultValue: 3,
      min: 1,
      max: 50,
      step: 1,
    },
    {
      key: 'overbought',
      label: 'Overbought',
      type: 'number',
      defaultValue: 80,
      min: 50,
      max: 100,
      step: 1,
    },
    {
      key: 'oversold',
      label: 'Oversold',
      type: 'number',
      defaultValue: 20,
      min: 0,
      max: 50,
      step: 1,
    },
    {
      key: 'kColor',
      label: '%K Color',
      type: 'color',
      defaultValue: '#2962FF',
    },
    {
      key: 'dColor',
      label: '%D Color',
      type: 'color',
      defaultValue: '#FF6D00',
    },
  ],
};

export function computeStandardStoch(
  candles: readonly Candle[],
  params: Record<string, number | boolean | string> = {}
): IndicatorResult {
  const kLength = Math.max(1, Math.floor(numParam(params, 'kLength', 14)));
  const kSmooth = Math.max(1, Math.floor(numParam(params, 'kSmooth', 3)));
  const dSmooth = Math.max(1, Math.floor(numParam(params, 'dSmooth', 3)));
  const overbought = numParam(params, 'overbought', 80);
  const oversold = numParam(params, 'oversold', 20);
  const kColor = strParam(params, 'kColor', '#2962FF');
  const dColor = strParam(params, 'dColor', '#FF6D00');

  const high = extractSource(candles, 'high');
  const low = extractSource(candles, 'low');
  const close = extractSource(candles, 'close');
  const hh = highest(high, kLength);
  const ll = lowest(low, kLength);
  const n = candles.length;
  const rawK = nanArray(n);

  for (let i = 0; i < n; i += 1) {
    const h = hh[i]!;
    const l = ll[i]!;
    const c = close[i]!;
    if (Number.isFinite(h) && Number.isFinite(l) && Number.isFinite(c)) {
      const denom = h - l;
      rawK[i] = denom === 0 ? 50 : ((c - l) / denom) * 100;
    }
  }

  const kVals = sma(rawK, kSmooth);
  const dVals = sma(kVals, dSmooth);

  return {
    indicatorId: 'stoch',
    pane: 'separate',
    plots: [
      {
        id: 'overbought',
        title: 'Overbought',
        style: 'hline',
        color: 'rgba(139, 148, 158, 0.45)',
        lineWidth: 1,
        lineStyle: 'dashed',
        display: 'pane',
        constantValue: overbought,
        data: makeConstantLine(candles, overbought),
      },
      {
        id: 'oversold',
        title: 'Oversold',
        style: 'hline',
        color: 'rgba(139, 148, 158, 0.45)',
        lineWidth: 1,
        lineStyle: 'dashed',
        display: 'pane',
        constantValue: oversold,
        data: makeConstantLine(candles, oversold),
      },
      {
        id: 'k',
        title: '%K',
        style: 'line',
        color: kColor,
        lineWidth: 2,
        display: 'pane',
        legendLabel: '%K',
        data: makePoints(candles, kVals),
      },
      {
        id: 'd',
        title: '%D',
        style: 'line',
        color: dColor,
        lineWidth: 2,
        display: 'pane',
        legendLabel: '%D',
        data: makePoints(candles, dVals),
      },
    ],
    markers: [],
    divergences: [],
    legendValues: {
      k: latestFinite(kVals),
      d: latestFinite(dVals),
    },
  };
}

export const stochPlugin: IndicatorPlugin = {
  definition: STOCH_DEFINITION,
  compute: computeStandardStoch,
};

export const ATR_DEFINITION: IndicatorDefinition = {
  id: 'atr',
  name: 'Average True Range (ATR)',
  shortName: 'ATR',
  description: 'Wilder smoothed Average True Range volatility indicator.',
  pane: 'separate',
  isBuiltIn: true,
  defaultHeight: 150,
  inputs: [
    {
      key: 'length',
      label: 'Length',
      type: 'number',
      defaultValue: 14,
      min: 1,
      max: 200,
      step: 1,
    },
    {
      key: 'color',
      label: 'Color',
      type: 'color',
      defaultValue: '#F59E0B',
    },
  ],
};

export function computeStandardAtr(
  candles: readonly Candle[],
  params: Record<string, number | boolean | string> = {}
): IndicatorResult {
  const length = Math.max(1, Math.floor(numParam(params, 'length', 14)));
  const color = strParam(params, 'color', '#F59E0B');

  const trVals = tr(candles, true);
  const atrVals = rma(trVals, length);

  return {
    indicatorId: 'atr',
    pane: 'separate',
    plots: [
      {
        id: 'atr',
        title: `ATR (${length})`,
        style: 'line',
        color,
        lineWidth: 2,
        display: 'pane',
        legendLabel: `ATR ${length}`,
        data: makePoints(candles, atrVals),
      },
    ],
    markers: [],
    divergences: [],
    legendValues: {
      atr: latestFinite(atrVals),
    },
  };
}

export const atrPlugin: IndicatorPlugin = {
  definition: ATR_DEFINITION,
  compute: computeStandardAtr,
};

export const VOLUME_DEFINITION: IndicatorDefinition = {
  id: 'volume',
  name: 'Volumen (Volume + MA)',
  shortName: 'Vol',
  description: 'Trading volume histogram with optional moving average.',
  pane: 'separate',
  isBuiltIn: true,
  defaultHeight: 150,
  inputs: [
    {
      key: 'maLength',
      label: 'MA Length',
      type: 'number',
      defaultValue: 20,
      min: 1,
      max: 200,
      step: 1,
    },
    {
      key: 'showMa',
      label: 'Show Volume MA',
      type: 'boolean',
      defaultValue: true,
    },
    {
      key: 'upColor',
      label: 'Up Color',
      type: 'color',
      defaultValue: '#26A69A',
    },
    {
      key: 'downColor',
      label: 'Down Color',
      type: 'color',
      defaultValue: '#EF5350',
    },
    {
      key: 'maColor',
      label: 'MA Color',
      type: 'color',
      defaultValue: '#FF9800',
    },
  ],
};

export function computeStandardVolume(
  candles: readonly Candle[],
  params: Record<string, number | boolean | string> = {}
): IndicatorResult {
  const maLength = Math.max(1, Math.floor(numParam(params, 'maLength', 20)));
  const showMa = boolParam(params, 'showMa', true);
  const upColor = strParam(params, 'upColor', '#26A69A');
  const downColor = strParam(params, 'downColor', '#EF5350');
  const maColor = strParam(params, 'maColor', '#FF9800');

  const n = candles.length;
  const volArr = new Float64Array(n);
  for (let i = 0; i < n; i += 1) {
    volArr[i] = Math.max(0, candles[i]!.volume);
  }
  const maVals = sma(volArr, maLength);

  return {
    indicatorId: 'volume',
    pane: 'separate',
    plots: [
      {
        id: 'volume',
        title: 'Volumen',
        style: 'columns',
        color: upColor,
        display: 'pane',
        legendLabel: 'Vol',
        data: makePoints(candles, volArr, (idx) => {
          const c = candles[idx]!;
          return c.close >= c.open ? upColor : downColor;
        }),
      },
      {
        id: 'vol_ma',
        title: `Vol MA (${maLength})`,
        style: 'line',
        color: maColor,
        lineWidth: 2,
        display: showMa ? 'pane' : 'none',
        legendLabel: `MA ${maLength}`,
        data: makePoints(candles, maVals),
      },
    ],
    markers: [],
    divergences: [],
    legendValues: {
      volume: latestFinite(volArr),
      volMa: latestFinite(maVals),
    },
  };
}

export const volumePlugin: IndicatorPlugin = {
  definition: VOLUME_DEFINITION,
  compute: computeStandardVolume,
};
