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
  extractSource,
  nanArray,
  rsi,
  sma,
  toChartValues,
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
