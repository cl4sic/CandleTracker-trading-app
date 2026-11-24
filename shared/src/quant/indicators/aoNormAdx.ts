import type {
  Candle,
  IndicatorDefinition,
  IndicatorPlugin,
  IndicatorResult,
  PlotSeriesPoint,
} from '../../types.js';
import {
  adx,
  ao,
  crossover,
  crossunder,
  extractSource,
  highest,
  nanArray,
  nowMs,
  nz,
  toChartValues,
} from '../primitives.js';

export const AO_NORM_ADX_DEFINITION: IndicatorDefinition = {
  id: 'ao-norm-adx',
  name: 'AO Normalizado 75% + ADX',
  shortName: 'AO_Norm+ADX',
  description:
    'Awesome Oscillator normalized to +/-75 using previous lookback maximum (max_ao_raw[1]) with scaled visual ADX and real ADX data-window readout.',
  pane: 'separate',
  isBuiltIn: true,
  defaultHeight: 190,
  alertConditions: [
    {
      key: 'changeToGreen',
      label: 'AO a Verde',
      description: 'El Awesome Oscillator cambió a verde.',
    },
    {
      key: 'changeToRed',
      label: 'AO a Rojo',
      description: 'El Awesome Oscillator cambió a rojo.',
    },
    {
      key: 'ao_crossUp',
      label: 'AO Cruzó Cero Arriba',
      description: 'El AO ha cruzado el 0 hacia arriba.',
    },
    {
      key: 'ao_crossDown',
      label: 'AO Cruzó Cero Abajo',
      description: 'El AO ha cruzado el 0 hacia abajo.',
    },
  ],
  inputs: [
    {
      key: 'adxlen',
      label: 'ADX Smoothing',
      type: 'number',
      defaultValue: 14,
      min: 1,
      max: 200,
      step: 1,
      group: 'Configuración ADX',
    },
    {
      key: 'dilen',
      label: 'DI Length',
      type: 'number',
      defaultValue: 14,
      min: 1,
      max: 200,
      step: 1,
      group: 'Configuración ADX',
    },
    {
      key: 'adx_multi',
      label: 'Multiplicador Visual ADX',
      type: 'number',
      defaultValue: 2.0,
      min: 0.1,
      max: 20,
      step: 0.5,
      group: 'Configuración ADX',
      tooltip:
        'Aumenta el tamaño de la línea del ADX en el gráfico sin alterar su valor real en los datos.',
    },
    {
      key: 'lookback',
      label: 'Velas de Normalización',
      type: 'number',
      defaultValue: 200,
      min: 1,
      max: 3000,
      step: 1,
      group: 'Configuración AO Normalizado',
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

export function computeAoNormAdx(
  candles: readonly Candle[],
  params: Record<string, number | boolean | string> = {}
): IndicatorResult {
  const startedAt = nowMs();

  const adxlen = Math.max(1, Math.floor(numParam(params, 'adxlen', 14)));
  const dilen = Math.max(1, Math.floor(numParam(params, 'dilen', 14)));
  const adxMulti = numParam(params, 'adx_multi', 2.0);
  const lookback = Math.max(1, Math.floor(numParam(params, 'lookback', 200)));

  const n = candles.length;
  const high = extractSource(candles, 'high');
  const low = extractSource(candles, 'low');
  const close = extractSource(candles, 'close');

  // 1. ADX real (`sig`) & visual (`adx_visual = sig * adx_multi`)
  const sig = adx(high, low, close, dilen, adxlen);
  const adxVisual = nanArray(n);
  for (let i = 0; i < n; i += 1) {
    const s = sig[i]!;
    if (Number.isFinite(s)) {
      adxVisual[i] = s * adxMulti;
    }
  }

  // 2. AO raw & previous-bar absolute lookback maximum (`max_ao = max_ao_raw[1]`)
  const aoRaw = ao(high, low);
  const absAoRaw = nanArray(n);
  for (let i = 0; i < n; i += 1) {
    const v = aoRaw[i]!;
    if (Number.isFinite(v)) {
      absAoRaw[i] = Math.abs(v);
    }
  }
  const maxAoRaw = highest(absAoRaw, lookback);

  const aoNorm = nanArray(n);
  const diffRaw = nanArray(n);
  const aoColors = new Array<string>(n).fill('#009688');

  for (let i = 0; i < n; i += 1) {
    const raw = aoRaw[i]!;
    if (!Number.isFinite(raw)) continue;

    const prevMax = i > 0 ? maxAoRaw[i - 1]! : Number.NaN;
    const maxAo = !Number.isFinite(prevMax) || prevMax === 0 ? 1 : prevMax;
    aoNorm[i] = (raw / maxAo) * 75;

    const prevRaw = i > 0 ? nz(aoRaw[i - 1]!, 0) : 0;
    const diff = raw - prevRaw;
    diffRaw[i] = diff;
    aoColors[i] = diff <= 0 ? '#F44336' : '#009688';
  }

  // 3. Zero-cross & color-change events
  const ao_crossUp = crossover(aoRaw, 0);
  const ao_crossDown = crossunder(aoRaw, 0);
  const changeToGreen = crossover(diffRaw, 0);
  const changeToRed = crossunder(diffRaw, 0);

  // 4. Build chart-safe series
  const aoNormChart = toChartValues(aoNorm);
  const adxVisualChart = toChartValues(adxVisual);
  const sigChart = toChartValues(sig);

  const zeroPoints = new Array<PlotSeriesPoint>(n);
  const aoNormPoints = new Array<PlotSeriesPoint>(n);
  const adxVisualPoints = new Array<PlotSeriesPoint>(n);
  const adxRealPoints = new Array<PlotSeriesPoint>(n);
  const crossUpPoints = new Array<PlotSeriesPoint>(n);
  const crossDownPoints = new Array<PlotSeriesPoint>(n);

  for (let i = 0; i < n; i += 1) {
    const time = candles[i]!.time;
    const aoVal = aoNormChart[i]!;
    const visVal = adxVisualChart[i]!;
    const realVal = sigChart[i]!;

    zeroPoints[i] = { time, value: 0 };
    aoNormPoints[i] =
      aoVal !== null ? { time, value: aoVal, color: aoColors[i] } : { time, value: null };
    adxVisualPoints[i] = { time, value: visVal };
    adxRealPoints[i] = { time, value: realVal };
    crossUpPoints[i] = {
      time,
      value: ao_crossUp[i] && visVal !== null ? visVal : null,
      color: '#00FFFF',
    };
    crossDownPoints[i] = {
      time,
      value: ao_crossDown[i] && visVal !== null ? visVal : null,
      color: '#FFFF00',
    };
  }

  let latestAoNorm: number | null = null;
  let latestAoRaw: number | null = null;
  let latestAdxReal: number | null = null;
  let latestAdxVisual: number | null = null;
  for (let i = n - 1; i >= 0; i -= 1) {
    if (latestAoNorm === null && aoNormChart[i] !== null) latestAoNorm = aoNormChart[i]!;
    if (latestAoRaw === null && Number.isFinite(aoRaw[i]!)) latestAoRaw = aoRaw[i]!;
    if (latestAdxReal === null && sigChart[i] !== null) latestAdxReal = sigChart[i]!;
    if (latestAdxVisual === null && adxVisualChart[i] !== null) {
      latestAdxVisual = adxVisualChart[i]!;
    }
    if (
      latestAoNorm !== null &&
      latestAoRaw !== null &&
      latestAdxReal !== null &&
      latestAdxVisual !== null
    ) {
      break;
    }
  }

  const computeTimeMs = Math.round((nowMs() - startedAt) * 1000) / 1000;

  return {
    indicatorId: 'ao-norm-adx',
    pane: 'separate',
    plots: [
      {
        id: 'zero_line',
        title: 'Línea Cero',
        style: 'hline',
        color: 'rgba(120, 123, 134, 0.5)',
        lineWidth: 1,
        lineStyle: 'dashed',
        display: 'pane',
        constantValue: 0,
        data: zeroPoints,
      },
      {
        id: 'ao_norm',
        title: 'AO Normalizado (75%)',
        style: 'columns',
        color: '#009688',
        display: 'pane',
        legendLabel: 'AO Norm',
        data: aoNormPoints,
      },
      {
        id: 'adx_visual',
        title: 'ADX (Visual Ampliado)',
        style: 'line',
        color: '#FF5252',
        lineWidth: 2,
        display: 'pane',
        legendLabel: 'ADX (Visual)',
        data: adxVisualPoints,
      },
      {
        id: 'adx_real',
        title: 'ADX (Valor Real)',
        style: 'line',
        color: 'rgba(255, 82, 82, 0)',
        lineWidth: 1,
        display: 'data-window',
        legendLabel: 'ADX (Real)',
        data: adxRealPoints,
      },
      {
        id: 'ao_cross_up_dots',
        title: 'Cruce Alcista 0 (Punto)',
        style: 'circles',
        color: '#00FFFF',
        lineWidth: 4,
        display: 'pane',
        data: crossUpPoints,
      },
      {
        id: 'ao_cross_down_dots',
        title: 'Cruce Bajista 0 (Punto)',
        style: 'circles',
        color: '#FFFF00',
        lineWidth: 4,
        display: 'pane',
        data: crossDownPoints,
      },
    ],
    markers: [],
    divergences: [],
    legendValues: {
      aoNorm: latestAoNorm,
      aoRaw: latestAoRaw,
      adxReal: latestAdxReal,
      adxVisual: latestAdxVisual,
    },
    signals: {
      changeToGreen,
      changeToRed,
      ao_crossUp,
      ao_crossDown,
    },
    computeTimeMs,
  };
}

export const aoNormAdxPlugin: IndicatorPlugin = {
  definition: AO_NORM_ADX_DEFINITION,
  compute: computeAoNormAdx,
};
