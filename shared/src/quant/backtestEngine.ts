import type {
  BacktestDateRange,
  BacktestEquityPoint,
  BacktestExitReason,
  BacktestMetrics,
  BacktestMonthlyReturn,
  BacktestOptimizationCandidate,
  BacktestOptimizationPatch,
  BacktestOptimizationResult,
  BacktestResult,
  BacktestTrade,
  BotConfluenceFilters,
  BotPositionMode,
  BotStrategyConfig,
  Candle,
  IndicatorId,
  IndicatorResult,
  Timeframe,
  UserScript,
} from '../types.js';
import { adx, ao, nowMs, sma } from './primitives.js';
import { getIndicatorPlugin, runBuiltInIndicator } from './registry.js';
import { runUserScript } from './userScriptRuntime.js';

export const DEFAULT_WEBHOOK_PAYLOAD_TEMPLATE = JSON.stringify(
  {
    bot: '{{botName}}',
    action: '{{action}}',
    side: '{{side}}',
    symbol: '{{symbol}}',
    timeframe: '{{timeframe}}',
    price: '{{price}}',
    takeProfit: '{{tpPrice}}',
    stopLoss: '{{slPrice}}',
    quantity: '{{quantity}}',
    reason: '{{reason}}',
    timestamp: '{{timestamp}}',
  },
  null,
  2
);

export const WEBHOOK_PRESET_TEMPLATES: Record<'generic' | '3commas' | 'wundertrading', string> = {
  generic: DEFAULT_WEBHOOK_PAYLOAD_TEMPLATE,
  '3commas': JSON.stringify(
    {
      message_type: 'bot',
      bot_id: 0,
      email_token: 'YOUR_3COMMAS_TOKEN',
      delay_seconds: 0,
      pair: '{{symbol}}',
      action: '{{action}}',
      price: '{{price}}',
    },
    null,
    2
  ),
  wundertrading: JSON.stringify(
    {
      code: 'YOUR_WUNDERTRADING_CODE',
      action: '{{action}}',
      symbol: '{{symbol}}',
      price: '{{price}}',
      take_profit: '{{tpPrice}}',
      stop_loss: '{{slPrice}}',
    },
    null,
    2
  ),
};

export interface WebhookTemplateVariables {
  botName: string;
  action: string;
  side: 'long' | 'short';
  symbol: string;
  timeframe: string;
  price: number;
  tpPrice: number;
  slPrice: number;
  quantity: number;
  reason: string;
  timestamp: string;
}

export function renderWebhookTemplate(
  template: string,
  vars: WebhookTemplateVariables
): string {
  const map: Record<string, string> = {
    botName: vars.botName,
    action: vars.action,
    side: vars.side,
    symbol: vars.symbol,
    timeframe: vars.timeframe,
    price: Number.isFinite(vars.price) ? String(Number(vars.price.toFixed(6))) : '0',
    tpPrice: Number.isFinite(vars.tpPrice) ? String(Number(vars.tpPrice.toFixed(6))) : '0',
    slPrice: Number.isFinite(vars.slPrice) ? String(Number(vars.slPrice.toFixed(6))) : '0',
    quantity: Number.isFinite(vars.quantity) ? String(Number(vars.quantity.toFixed(6))) : '0',
    reason: vars.reason,
    timestamp: vars.timestamp,
  };

  return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (match, key: string) =>
    key in map ? map[key]! : match
  );
}

export function inferDefaultSignalKeys(signalKeys: readonly string[]): {
  longSignalKey: string;
  shortSignalKey: string;
} {
  const lowerMap = new Map(signalKeys.map((k) => [k.toLowerCase(), k]));
  const pick = (candidates: readonly string[]): string => {
    for (const cand of candidates) {
      const exact = lowerMap.get(cand.toLowerCase());
      if (exact) return exact;
    }
    return '';
  };

  const longSignalKey =
    pick([
      'signalLong',
      'long',
      'buy',
      'bullCross',
      'changeToGreen',
      'ao_crossUp',
      'crossUp',
      'bullishDiv',
    ]) ||
    signalKeys.find((k) => /long|buy|bull|green|up/i.test(k)) ||
    signalKeys[0] ||
    'signalLong';

  const shortSignalKey =
    pick([
      'signalShort',
      'short',
      'sell',
      'bearCross',
      'changeToRed',
      'ao_crossDown',
      'crossDown',
      'bearishDiv',
    ]) ||
    signalKeys.find((k) => k !== longSignalKey && /short|sell|bear|red|down/i.test(k)) ||
    signalKeys[1] ||
    'signalShort';

  return { longSignalKey, shortSignalKey };
}

export function createDefaultBotStrategy(
  overrides: Partial<BotStrategyConfig> = {}
): BotStrategyConfig {
  const now = Date.now();
  return {
    id: overrides.id ?? `bot-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name: overrides.name ?? 'New Strategy Bot',
    description: overrides.description ?? '',
    symbol: overrides.symbol ?? 'BTCUSDT',
    provider: overrides.provider ?? 'binance',
    ...(overrides.upstreamSymbol ? { upstreamSymbol: overrides.upstreamSymbol } : {}),
    timeframe: overrides.timeframe ?? '1h',
    indicatorId: overrides.indicatorId ?? 'ao-norm-adx',
    ...(overrides.indicatorName ? { indicatorName: overrides.indicatorName } : {}),
    indicatorParams: overrides.indicatorParams ? { ...overrides.indicatorParams } : {},
    longSignalKey: overrides.longSignalKey ?? 'changeToGreen',
    shortSignalKey: overrides.shortSignalKey ?? 'changeToRed',
    ...(overrides.longExitSignalKey ? { longExitSignalKey: overrides.longExitSignalKey } : {}),
    ...(overrides.shortExitSignalKey ? { shortExitSignalKey: overrides.shortExitSignalKey } : {}),
    ...(overrides.exitSignalOnlyInProfit !== undefined
      ? { exitSignalOnlyInProfit: overrides.exitSignalOnlyInProfit }
      : {}),
    allowLong: overrides.allowLong ?? true,
    allowShort: overrides.allowShort ?? true,
    positionMode: overrides.positionMode ?? 'reverse_on_opposite',
    ...(overrides.maxConcurrentPositions !== undefined
      ? { maxConcurrentPositions: overrides.maxConcurrentPositions }
      : {}),
    takeProfitPct: overrides.takeProfitPct ?? 10,
    stopLossPct: overrides.stopLossPct ?? 10,
    ...(overrides.trailingStopPct !== undefined
      ? { trailingStopPct: overrides.trailingStopPct }
      : {}),
    ...(overrides.breakEvenTriggerPct !== undefined
      ? { breakEvenTriggerPct: overrides.breakEvenTriggerPct }
      : {}),
    ...(overrides.partialTpPct !== undefined
      ? { partialTpPct: overrides.partialTpPct }
      : {}),
    ...(overrides.partialClosePct !== undefined
      ? { partialClosePct: overrides.partialClosePct }
      : {}),
    ...(overrides.filters !== undefined
      ? { filters: { ...overrides.filters } }
      : {}),
    tpSlMode: overrides.tpSlMode ?? 'price',
    initialCapital: overrides.initialCapital ?? 10_000,
    positionSizePct: overrides.positionSizePct ?? 100,
    leverage: overrides.leverage ?? 1,
    commissionPct: overrides.commissionPct ?? 0.05,
    slippagePct: overrides.slippagePct ?? 0.02,
    enabled: overrides.enabled ?? false,
    paperEnabled: overrides.paperEnabled ?? true,
    alertAction: overrides.alertAction ?? {
      enabled: true,
      soundEnabled: true,
    },
    webhookAction: overrides.webhookAction ?? {
      enabled: false,
      url: '',
      payloadTemplate: DEFAULT_WEBHOOK_PAYLOAD_TEMPLATE,
    },
    binanceAction: overrides.binanceAction ?? {
      enabled: false,
      testnet: true,
      marketType: 'spot',
      quantityMode: 'quote_usdt',
      orderAmount: 100,
      leverage: 1,
      attachTpSlOrders: true,
    },
    openPosition: overrides.openPosition ?? null,
    ...(overrides.openPositions !== undefined
      ? { openPositions: overrides.openPositions }
      : {}),
    ...(overrides.lastEvaluatedCandleTime !== undefined
      ? { lastEvaluatedCandleTime: overrides.lastEvaluatedCandleTime }
      : {}),
    createdAt: overrides.createdAt ?? now,
    updatedAt: overrides.updatedAt ?? now,
    deletedAt: overrides.deletedAt ?? null,
  };
}

export interface EvaluatedStrategySignals {
  result: IndicatorResult | null;
  availableSignals: string[];
  longSignals: boolean[];
  shortSignals: boolean[];
  longExitSignals: boolean[];
  shortExitSignals: boolean[];
  error?: string;
}

export function evaluateStrategySignals(
  candles: readonly Candle[],
  indicatorId: string,
  params: Record<string, number | boolean | string>,
  userScripts: readonly UserScript[],
  longSignalKey: string,
  shortSignalKey: string,
  longExitSignalKey?: string,
  shortExitSignalKey?: string
): EvaluatedStrategySignals {
  const n = candles.length;
  const emptyLong = new Array<boolean>(n).fill(false);
  const emptyShort = new Array<boolean>(n).fill(false);
  const emptyExitLong = new Array<boolean>(n).fill(false);
  const emptyExitShort = new Array<boolean>(n).fill(false);
  if (n === 0) {
    return {
      result: null,
      availableSignals: [],
      longSignals: emptyLong,
      shortSignals: emptyShort,
      longExitSignals: emptyExitLong,
      shortExitSignals: emptyExitShort,
    };
  }

  let result: IndicatorResult | null = null;
  const builtIn = getIndicatorPlugin(indicatorId as IndicatorId);
  if (builtIn) {
    result = runBuiltInIndicator(indicatorId as IndicatorId, candles, params);
  } else {
    const script = userScripts.find(
      (s) => s.id === indicatorId && s.deletedAt === null
    );
    if (!script) {
      return {
        result: null,
        availableSignals: [],
        longSignals: emptyLong,
        shortSignals: emptyShort,
        longExitSignals: emptyExitLong,
        shortExitSignals: emptyExitShort,
        error: `Indicator or script "${indicatorId}" not found`,
      };
    }
    const run = runUserScript(script, candles, params);
    if (!run.ok) {
      return {
        result: null,
        availableSignals: [],
        longSignals: emptyLong,
        shortSignals: emptyShort,
        longExitSignals: emptyExitLong,
        shortExitSignals: emptyExitShort,
        error: run.errors[0]?.message ?? `Failed executing script "${script.name}"`,
      };
    }
    result = run.result;
  }

  const signalsMap = result?.signals ?? {};
  const availableSignals = Object.keys(signalsMap);
  const rawLong = signalsMap[longSignalKey];
  const rawShort = signalsMap[shortSignalKey];
  const rawExitLong = longExitSignalKey ? signalsMap[longExitSignalKey] : undefined;
  const rawExitShort = shortExitSignalKey ? signalsMap[shortExitSignalKey] : undefined;

  const longSignals =
    rawLong && rawLong.length === n ? rawLong.map(Boolean) : emptyLong;
  const shortSignals =
    rawShort && rawShort.length === n ? rawShort.map(Boolean) : emptyShort;
  const longExitSignals =
    rawExitLong && rawExitLong.length === n ? rawExitLong.map(Boolean) : emptyExitLong;
  const shortExitSignals =
    rawExitShort && rawExitShort.length === n ? rawExitShort.map(Boolean) : emptyExitShort;

  return {
    result,
    availableSignals,
    longSignals,
    shortSignals,
    longExitSignals,
    shortExitSignals,
  };
}

export function timeframeToSeconds(tf: Timeframe): number {
  switch (tf) {
    case '15m':
      return 15 * 60;
    case '1h':
      return 60 * 60;
    case '4h':
      return 4 * 60 * 60;
    case '1D':
      return 24 * 60 * 60;
    case '1W':
      return 7 * 24 * 60 * 60;
    case '2W':
      return 14 * 24 * 60 * 60;
    case '1M':
      return 30 * 24 * 60 * 60;
  }
}

function inferBaseCandleIntervalSec(candles: readonly Candle[]): number {
  const n = candles.length;
  if (n < 2) return 3600;
  const diffs: number[] = [];
  const start = Math.max(1, n - 25);
  for (let i = start; i < n; i += 1) {
    const d = candles[i]!.time - candles[i - 1]!.time;
    if (d > 0) diffs.push(d);
  }
  if (diffs.length === 0) return 3600;
  diffs.sort((a, b) => a - b);
  return diffs[Math.floor(diffs.length / 2)]!;
}

export interface ResampledCandlesResult {
  candles: Candle[];
  /** Base-array index at which each HTF candle became officially closed (Infinity if still forming). */
  closedAtBaseIdx: number[];
}

/**
 * Deterministically aggregates lower-timeframe OHLCV candles into a higher timeframe bucket.
 * Tracks the exact base bar index at which each HTF bar closes to enforce strict zero look-ahead.
 */
export function resampleCandlesToTimeframe(
  candles: readonly Candle[],
  targetTimeframe: Timeframe
): ResampledCandlesResult {
  const n = candles.length;
  if (n === 0) return { candles: [], closedAtBaseIdx: [] };

  const bucketSec = timeframeToSeconds(targetTimeframe);
  const baseStepSec = inferBaseCandleIntervalSec(candles);
  const out: Candle[] = [];
  const closedAtBaseIdx: number[] = [];

  let cur: Candle | null = null;
  let curBucket = -1;

  for (let i = 0; i < n; i += 1) {
    const c = candles[i]!;
    const bucket = Math.floor(c.time / bucketSec) * bucketSec;
    if (bucket !== curBucket) {
      if (cur !== null) {
        out.push(cur);
        closedAtBaseIdx.push(i - 1);
      }
      curBucket = bucket;
      cur = {
        time: bucket,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
        volume: c.volume,
      };
    } else if (cur !== null) {
      if (c.high > cur.high) cur.high = c.high;
      if (c.low < cur.low) cur.low = c.low;
      cur.close = c.close;
      cur.volume += c.volume;
    }
  }

  if (cur !== null) {
    out.push(cur);
    const lastBaseTime = candles[n - 1]!.time;
    const isFinalClosed = lastBaseTime + baseStepSec >= cur.time + bucketSec;
    closedAtBaseIdx.push(isFinalClosed ? n - 1 : Number.POSITIVE_INFINITY);
  }

  return { candles: out, closedAtBaseIdx };
}

/**
 * Standard Bollinger Band Width Percentile (0..100) using rolling SMA(13) & 252-bar dynamic rank.
 */
export function computeBbwpSeries(
  close: ArrayLike<number>,
  basisLen = 13,
  lookback = 252
): Float64Array {
  const n = close.length;
  const out = new Float64Array(n).fill(Number.NaN);
  if (n < basisLen) return out;

  const basis = sma(close, basisLen);
  const bbw = new Float64Array(n).fill(Number.NaN);

  for (let i = basisLen - 1; i < n; i += 1) {
    const mean = basis[i]!;
    if (!Number.isFinite(mean) || Math.abs(mean) < 1e-12) continue;
    let sumSq = 0;
    for (let j = i - basisLen + 1; j <= i; j += 1) {
      const d = close[j]! - mean;
      sumSq += d * d;
    }
    const sd = Math.sqrt(sumSq / basisLen);
    bbw[i] = (4 * sd) / Math.abs(mean);
  }

  for (let i = basisLen - 1; i < n; i += 1) {
    const cur = bbw[i]!;
    if (!Number.isFinite(cur)) continue;
    const winStart = Math.max(basisLen - 1, i - lookback + 1);
    let total = 0;
    let below = 0;
    for (let j = winStart; j <= i; j += 1) {
      const v = bbw[j]!;
      if (!Number.isFinite(v)) continue;
      total += 1;
      if (v < cur) below += 1;
    }
    if (total > 1) {
      out[i] = (below / total) * 100;
    }
  }

  return out;
}

export interface HtfEvaluationContext {
  indicatorId: string;
  indicatorParams: Record<string, number | boolean | string>;
  longSignalKey: string;
  shortSignalKey: string;
  userScripts: readonly UserScript[];
}

export function computeHtfBiasZones(
  candles: readonly Candle[],
  htfTimeframe: Timeframe,
  ctx: HtfEvaluationContext,
  htfLongZoneKey?: string,
  htfShortZoneKey?: string
): Int8Array | null {
  const n = candles.length;
  if (n < 4) return null;
  const baseStepSec = inferBaseCandleIntervalSec(candles);
  const targetSec = timeframeToSeconds(htfTimeframe);
  if (targetSec <= baseStepSec) return null;

  const { candles: htfCandles, closedAtBaseIdx } = resampleCandlesToTimeframe(
    candles,
    htfTimeframe
  );
  if (htfCandles.length < 4) return null;

  const htfEval = evaluateStrategySignals(
    htfCandles,
    ctx.indicatorId,
    ctx.indicatorParams,
    ctx.userScripts,
    ctx.longSignalKey,
    ctx.shortSignalKey
  );
  if (htfEval.error || !htfEval.result) return null;

  const signalsMap = htfEval.result.signals ?? {};
  const longKey = htfLongZoneKey || 'zoneLong';
  const shortKey = htfShortZoneKey || 'zoneShort';
  const explicitLongZone = signalsMap[longKey];
  const explicitShortZone = signalsMap[shortKey];

  const htfLen = htfCandles.length;
  const htfState = new Int8Array(htfLen);

  if (
    explicitLongZone &&
    explicitShortZone &&
    explicitLongZone.length === htfLen &&
    explicitShortZone.length === htfLen
  ) {
    // Priority 1: Explicit 3-state zone signals (Green=+1, Red=-1, Gray=0)
    for (let h = 0; h < htfLen; h += 1) {
      const isL = Boolean(explicitLongZone[h]);
      const isS = Boolean(explicitShortZone[h]);
      if (isL && !isS) htfState[h] = 1;
      else if (isS && !isL) htfState[h] = -1;
      else htfState[h] = 0;
    }
  } else {
    // Priority 2: Generic threshold-band indicator (main line vs long_threshold / short_threshold)
    const plots = htfEval.result.plots ?? [];
    const longThPlot = plots.find((p) => p.id === 'long_threshold');
    const shortThPlot = plots.find((p) => p.id === 'short_threshold');
    const mainLinePlot =
      longThPlot && shortThPlot
        ? plots.find(
            (p) => p.id !== 'long_threshold' && p.id !== 'short_threshold' && p.data.length === htfLen
          )
        : undefined;

    if (
      mainLinePlot &&
      longThPlot &&
      shortThPlot &&
      longThPlot.data.length === htfLen &&
      shortThPlot.data.length === htfLen
    ) {
      for (let h = 0; h < htfLen; h += 1) {
        const v = mainLinePlot.data[h]?.value;
        const l = longThPlot.data[h]?.value;
        const s = shortThPlot.data[h]?.value;
        if (
          v !== null &&
          v !== undefined &&
          l !== null &&
          l !== undefined &&
          s !== null &&
          s !== undefined &&
          Number.isFinite(v) &&
          Number.isFinite(l) &&
          Number.isFinite(s)
        ) {
          if (v > l) htfState[h] = 1;
          else if (v < s) htfState[h] = -1;
          else htfState[h] = 0;
        }
      }
    } else {
      // Priority 3: Generic fallback holding latest directional signal state on HTF
      let lastDir: -1 | 0 | 1 = 0;
      for (let h = 0; h < htfLen; h += 1) {
        const isL = Boolean(htfEval.longSignals[h]);
        const isS = Boolean(htfEval.shortSignals[h]);
        if (isL && !isS) lastDir = 1;
        else if (isS && !isL) lastDir = -1;
        htfState[h] = lastDir;
      }
    }
  }

  // Project onto base candles using ONLY fully closed HTF bars (zero look-ahead)
  const projected = new Int8Array(n);
  let h = -1;
  for (let i = 0; i < n; i += 1) {
    while (h + 1 < htfLen && closedAtBaseIdx[h + 1]! <= i) {
      h += 1;
    }
    if (h >= 0) {
      projected[i] = htfState[h]!;
    }
  }
  return projected;
}

export interface ConfluenceSeriesCache {
  close: Float64Array;
  smaByPeriod: Map<number, Float64Array>;
  adxByPeriod: Map<number, Float64Array>;
  aoSeries?: Float64Array;
  bbwpSeries?: Float64Array;
  htfZonesByKey: Map<string, Int8Array | null>;
}

export function createConfluenceSeriesCache(candles: readonly Candle[]): ConfluenceSeriesCache {
  const close = new Float64Array(candles.length);
  for (let i = 0; i < candles.length; i += 1) {
    close[i] = candles[i]!.close;
  }
  return {
    close,
    smaByPeriod: new Map(),
    adxByPeriod: new Map(),
    htfZonesByKey: new Map(),
  };
}

export function hasActiveConfluenceFilters(filters?: BotConfluenceFilters): boolean {
  if (!filters) return false;
  return Boolean(
    filters.smaEnabled ||
      filters.adxEnabled ||
      filters.adxRising ||
      filters.aoEnabled ||
      filters.htfEnabled ||
      filters.bbwpExpansionEnabled
  );
}

/**
 * Applies optional market regime, momentum, volatility & multi-timeframe confluence filters
 * (SMA trend, Min ADX / ADX Rising, AO direction, BBWP expansion, and HTF Top-Down bias)
 * to raw indicator Long/Short signal arrays with strict zero look-ahead.
 */
export function applyConfluenceFilters(
  candles: readonly Candle[],
  rawLong: readonly boolean[],
  rawShort: readonly boolean[],
  filters?: BotConfluenceFilters,
  cache?: ConfluenceSeriesCache,
  htfCtx?: HtfEvaluationContext
): { longSignals: boolean[]; shortSignals: boolean[] } {
  const n = candles.length;
  if (!hasActiveConfluenceFilters(filters) || n === 0) {
    return {
      longSignals: rawLong.slice(),
      shortSignals: rawShort.slice(),
    };
  }

  const seriesCache = cache ?? createConfluenceSeriesCache(candles);

  let smaArr: Float64Array | null = null;
  if (filters?.smaEnabled) {
    const period = Math.max(2, Math.round(Number(filters.smaPeriod) || 200));
    smaArr = seriesCache.smaByPeriod.get(period) ?? null;
    if (!smaArr) {
      smaArr = sma(seriesCache.close, period);
      seriesCache.smaByPeriod.set(period, smaArr);
    }
  }

  let adxArr: Float64Array | null = null;
  const needAdx = Boolean(filters?.adxEnabled || filters?.adxRising);
  const minAdx = Math.max(0, Number(filters?.minAdx ?? 18));
  if (needAdx) {
    const period = Math.max(2, Math.round(Number(filters?.adxPeriod) || 14));
    adxArr = seriesCache.adxByPeriod.get(period) ?? null;
    if (!adxArr) {
      adxArr = adx(candles, period, period);
      seriesCache.adxByPeriod.set(period, adxArr);
    }
  }

  let aoArr: Float64Array | null = null;
  if (filters?.aoEnabled) {
    if (!seriesCache.aoSeries) {
      seriesCache.aoSeries = ao(candles);
    }
    aoArr = seriesCache.aoSeries;
  }

  let bbwpArr: Float64Array | null = null;
  const bbwpMaxRecent = Math.max(5, Math.min(95, Number(filters?.bbwpMaxRecent ?? 35)));
  if (filters?.bbwpExpansionEnabled) {
    if (!seriesCache.bbwpSeries) {
      seriesCache.bbwpSeries = computeBbwpSeries(seriesCache.close, 13, 252);
    }
    bbwpArr = seriesCache.bbwpSeries;
  }

  let htfZones: Int8Array | null = null;
  if (filters?.htfEnabled && htfCtx) {
    const tf: Timeframe = filters.htfTimeframe ?? '4h';
    const hKey = `${tf}|${filters.htfLongZoneKey ?? ''}|${filters.htfShortZoneKey ?? ''}`;
    if (seriesCache.htfZonesByKey.has(hKey)) {
      htfZones = seriesCache.htfZonesByKey.get(hKey) ?? null;
    } else {
      htfZones = computeHtfBiasZones(
        candles,
        tf,
        htfCtx,
        filters.htfLongZoneKey,
        filters.htfShortZoneKey
      );
      seriesCache.htfZonesByKey.set(hKey, htfZones);
    }
  }

  const htfMode = filters?.htfMode ?? 'aligned';
  const longSignals = new Array<boolean>(n).fill(false);
  const shortSignals = new Array<boolean>(n).fill(false);

  for (let i = 0; i < n; i += 1) {
    const wantLong = Boolean(rawLong[i]);
    const wantShort = Boolean(rawShort[i]);
    if (!wantLong && !wantShort) continue;

    if (adxArr) {
      const a = adxArr[i]!;
      if (!Number.isFinite(a)) continue;
      if (filters?.adxEnabled && a < minAdx) continue;
      if (filters?.adxRising) {
        const prevA = i > 0 ? adxArr[i - 1]! : Number.NaN;
        if (!Number.isFinite(prevA) || a <= prevA) continue;
      }
    }

    if (bbwpArr) {
      const b = bbwpArr[i]!;
      const prevB = i > 0 ? bbwpArr[i - 1]! : Number.NaN;
      if (!Number.isFinite(b) || !Number.isFinite(prevB) || b <= prevB) continue;
      let wasCompressed = false;
      const winStart = Math.max(0, i - 10);
      for (let k = winStart; k <= i; k += 1) {
        const v = bbwpArr[k]!;
        if (Number.isFinite(v) && v <= bbwpMaxRecent) {
          wasCompressed = true;
          break;
        }
      }
      if (!wasCompressed) continue;
    }

    const closePrice = candles[i]!.close;
    if (wantLong) {
      let ok = true;
      if (htfZones) {
        if (htfMode === 'not_opposite' ? htfZones[i] === -1 : htfZones[i] !== 1) ok = false;
      }
      if (ok && smaArr) {
        const s = smaArr[i]!;
        if (!Number.isFinite(s) || closePrice <= s) ok = false;
      }
      if (ok && aoArr) {
        const o = aoArr[i]!;
        if (!Number.isFinite(o) || o <= 0) ok = false;
      }
      longSignals[i] = ok;
    }

    if (wantShort) {
      let ok = true;
      if (htfZones) {
        if (htfMode === 'not_opposite' ? htfZones[i] === 1 : htfZones[i] !== -1) ok = false;
      }
      if (ok && smaArr) {
        const s = smaArr[i]!;
        if (!Number.isFinite(s) || closePrice >= s) ok = false;
      }
      if (ok && aoArr) {
        const o = aoArr[i]!;
        if (!Number.isFinite(o) || o >= 0) ok = false;
      }
      shortSignals[i] = ok;
    }
  }

  return { longSignals, shortSignals };
}

/**
 * Evaluates raw indicator signals, custom exit signals, and optional confluence/MTF filters.
 * Shared by both historical backtests and the live backend BotEngine for 100% parity.
 */
export function evaluateFilteredStrategySignals(
  candles: readonly Candle[],
  strategy: Pick<
    BotStrategyConfig,
    | 'indicatorId'
    | 'indicatorParams'
    | 'longSignalKey'
    | 'shortSignalKey'
    | 'longExitSignalKey'
    | 'shortExitSignalKey'
    | 'filters'
  >,
  userScripts: readonly UserScript[] = []
): EvaluatedStrategySignals {
  const raw = evaluateStrategySignals(
    candles,
    strategy.indicatorId,
    strategy.indicatorParams,
    userScripts,
    strategy.longSignalKey,
    strategy.shortSignalKey,
    strategy.longExitSignalKey,
    strategy.shortExitSignalKey
  );
  if (raw.error || !hasActiveConfluenceFilters(strategy.filters)) {
    return raw;
  }
  const filtered = applyConfluenceFilters(
    candles,
    raw.longSignals,
    raw.shortSignals,
    strategy.filters,
    undefined,
    {
      indicatorId: strategy.indicatorId,
      indicatorParams: strategy.indicatorParams,
      longSignalKey: strategy.longSignalKey,
      shortSignalKey: strategy.shortSignalKey,
      userScripts,
    }
  );
  return {
    ...raw,
    longSignals: filtered.longSignals,
    shortSignals: filtered.shortSignals,
  };
}

export function computeBreakEvenPrice(
  side: 'long' | 'short',
  entryPrice: number,
  commissionRate: number,
  slippageRate: number
): number {
  const buffer = Math.max(0, 2 * commissionRate + slippageRate);
  if (side === 'long') {
    return entryPrice * (1 + buffer);
  }
  return Math.max(1e-9, entryPrice * (1 - buffer));
}

export function computeTpSlPrices(
  side: 'long' | 'short',
  entryPrice: number,
  takeProfitPct: number,
  stopLossPct: number,
  leverage: number,
  tpSlMode: 'price' | 'roe'
): { tpPrice: number; slPrice: number } {
  const effLeverage = tpSlMode === 'roe' ? Math.max(1, leverage) : 1;
  const tpMove = Math.max(0, takeProfitPct) / 100 / effLeverage;
  const slMove = Math.max(0, stopLossPct) / 100 / effLeverage;

  if (side === 'long') {
    return {
      tpPrice: tpMove > 0 ? entryPrice * (1 + tpMove) : Number.POSITIVE_INFINITY,
      slPrice: slMove > 0 ? Math.max(1e-9, entryPrice * (1 - slMove)) : 0,
    };
  }
  return {
    tpPrice: tpMove > 0 ? Math.max(1e-9, entryPrice * (1 - tpMove)) : 0,
    slPrice: slMove > 0 ? entryPrice * (1 + slMove) : Number.POSITIVE_INFINITY,
  };
}

interface ActiveSimPosition {
  side: 'long' | 'short';
  entryBarIndex: number;
  entryTime: number;
  entryPrice: number;
  quantity: number;
  marginAllocated: number;
  entryFee: number;
  tpPrice: number;
  slPrice: number;
  trailingStopPct: number;
  peakPrice: number;
  breakEvenActive: boolean;
  partialTaken: boolean;
}

function formatYearMonth(unixSec: number): string {
  const d = new Date(unixSec * 1000);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function downsampleEquityCurve(
  points: BacktestEquityPoint[],
  maxPoints = 900
): BacktestEquityPoint[] {
  if (points.length <= maxPoints) return points;
  const out: BacktestEquityPoint[] = [];
  const step = (points.length - 1) / (maxPoints - 1);
  for (let i = 0; i < maxPoints - 1; i += 1) {
    out.push(points[Math.round(i * step)]!);
  }
  out.push(points[points.length - 1]!);
  return out;
}

function resolveRangeIndices(
  candles: readonly Candle[],
  range: BacktestDateRange
): { startIdx: number; endIdx: number } {
  const n = candles.length;
  let startIdx = 0;
  let endIdx = n - 1;
  if (range.startTimeSec !== undefined && Number.isFinite(range.startTimeSec)) {
    const found = candles.findIndex((c) => c.time >= range.startTimeSec!);
    startIdx = found >= 0 ? found : n;
  }
  if (range.endTimeSec !== undefined && Number.isFinite(range.endTimeSec)) {
    let foundEnd = -1;
    for (let i = n - 1; i >= 0; i -= 1) {
      if (candles[i]!.time <= range.endTimeSec!) {
        foundEnd = i;
        break;
      }
    }
    endIdx = foundEnd;
  }
  return { startIdx, endIdx };
}

interface SimulationSliceOptions {
  startIdx: number;
  endIdx: number;
  availableSignals: string[];
  collectCurve?: boolean;
  longExitSignals?: readonly boolean[];
  shortExitSignals?: readonly boolean[];
}

function simulateFromSignals(
  candles: readonly Candle[],
  strategy: BotStrategyConfig,
  longSignals: readonly boolean[],
  shortSignals: readonly boolean[],
  opts: SimulationSliceOptions
): BacktestResult {
  const t0 = nowMs();
  const n = candles.length;
  const {
    startIdx,
    endIdx,
    availableSignals,
    collectCurve = true,
    longExitSignals,
    shortExitSignals,
  } = opts;
  const exitOnlyInProfit = strategy.exitSignalOnlyInProfit ?? true;

  const initialCapital = Math.max(1, Number(strategy.initialCapital) || 10_000);
  const positionSizePct = Math.max(1, Math.min(100, Number(strategy.positionSizePct) || 100));
  const leverage = Math.max(1, Math.min(125, Number(strategy.leverage) || 1));
  const commissionRate = Math.max(0, Number(strategy.commissionPct) || 0) / 100;
  const slippageRate = Math.max(0, Number(strategy.slippagePct) || 0) / 100;
  const tpPct = Math.max(0, Number(strategy.takeProfitPct) || 0);
  const slPct = Math.max(0, Number(strategy.stopLossPct) || 0);
  const trailingStopPct = Math.max(0, Number(strategy.trailingStopPct ?? 0));
  const breakEvenTriggerPct = Math.max(0, Number(strategy.breakEvenTriggerPct ?? 0));
  const partialTpPct = Math.max(0, Number(strategy.partialTpPct ?? 0));
  const partialCloseFraction =
    Math.max(5, Math.min(95, Number(strategy.partialClosePct ?? 50))) / 100;
  const effLeverage = strategy.tpSlMode === 'roe' ? leverage : 1;
  const rawMaxConcurrent = Math.floor(Number(strategy.maxConcurrentPositions ?? 5));
  const maxConcurrent =
    strategy.positionMode === 'pyramiding'
      ? Math.max(1, Math.min(200, Number.isFinite(rawMaxConcurrent) && rawMaxConcurrent > 0 ? rawMaxConcurrent : 5))
      : 1;

  if (n < 2 || startIdx >= n || endIdx <= startIdx) {
    return {
      strategyId: strategy.id,
      symbol: strategy.symbol,
      timeframe: strategy.timeframe,
      metrics: buildEmptyMetrics(initialCapital),
      trades: [],
      equityCurve: [],
      monthlyReturns: [],
      availableSignals,
      computeTimeMs: nowMs() - t0,
    };
  }

  const buyHoldStartPrice =
    candles[startIdx]!.open > 0 ? candles[startIdx]!.open : candles[startIdx]!.close;
  let cash = initialCapital;
  let peakEquity = initialCapital;
  let maxDrawdown = 0;
  let maxDrawdownPct = 0;
  let totalFees = 0;

  const openPositions: ActiveSimPosition[] = [];
  const trades: BacktestTrade[] = [];
  const rawEquityCurve: BacktestEquityPoint[] = [];

  const computeUnrealizedPnl = (pos: ActiveSimPosition, markPrice: number): number =>
    pos.side === 'long'
      ? (markPrice - pos.entryPrice) * pos.quantity
      : (pos.entryPrice - markPrice) * pos.quantity;

  const getMarkToMarketEquity = (markPrice: number): number => {
    let eq = cash;
    for (const pos of openPositions) {
      eq += pos.marginAllocated + computeUnrealizedPnl(pos, markPrice);
    }
    return Math.max(0, eq);
  };

  const openPositionAtBar = (
    side: 'long' | 'short',
    barIdx: number,
    rawOpenPrice: number
  ): void => {
    if (openPositions.length >= maxConcurrent) return;
    if (rawOpenPrice <= 0 || cash <= 1e-6) return;

    const currentEq = getMarkToMarketEquity(rawOpenPrice);
    const desiredMargin = (currentEq * positionSizePct) / 100;
    const marginAllocated = Math.min(cash, desiredMargin);
    if (marginAllocated <= 1e-6) return;

    const fillPrice =
      side === 'long'
        ? rawOpenPrice * (1 + slippageRate)
        : Math.max(1e-9, rawOpenPrice * (1 - slippageRate));

    const notional = marginAllocated * leverage;
    const entryFee = notional * commissionRate;
    const effectiveNotional = Math.max(0, notional - entryFee);
    if (effectiveNotional <= 1e-6) return;

    const quantity = effectiveNotional / fillPrice;
    cash -= marginAllocated;
    totalFees += entryFee;

    const { tpPrice, slPrice } = computeTpSlPrices(
      side,
      fillPrice,
      tpPct,
      slPct,
      leverage,
      strategy.tpSlMode
    );

    openPositions.push({
      side,
      entryBarIndex: barIdx,
      entryTime: candles[barIdx]!.time,
      entryPrice: fillPrice,
      quantity,
      marginAllocated,
      entryFee,
      tpPrice,
      slPrice,
      trailingStopPct,
      peakPrice: fillPrice,
      breakEvenActive: false,
      partialTaken: false,
    });
  };

  const closePartialPositionAt = (
    pos: ActiveSimPosition,
    barIdx: number,
    rawExitPrice: number,
    fraction: number
  ): void => {
    const exitFill =
      pos.side === 'long'
        ? Math.max(1e-9, rawExitPrice * (1 - slippageRate))
        : rawExitPrice * (1 + slippageRate);

    const partQty = pos.quantity * fraction;
    const partMargin = pos.marginAllocated * fraction;
    const partEntryFee = pos.entryFee * fraction;

    pos.quantity -= partQty;
    pos.marginAllocated -= partMargin;
    pos.entryFee -= partEntryFee;
    pos.partialTaken = true;

    const grossPnl =
      pos.side === 'long'
        ? (exitFill - pos.entryPrice) * partQty
        : (pos.entryPrice - exitFill) * partQty;
    const exitFee = exitFill * partQty * commissionRate;
    totalFees += exitFee;

    const totalTradeFee = partEntryFee + exitFee;
    const netPnl = grossPnl - totalTradeFee;
    const returnedCash = Math.max(0, partMargin + grossPnl - exitFee);
    cash += returnedCash;

    const priceMovePct =
      pos.entryPrice > 0
        ? ((pos.side === 'long' ? exitFill - pos.entryPrice : pos.entryPrice - exitFill) /
            pos.entryPrice) *
          100
        : 0;
    const roePct = partMargin > 0 ? (netPnl / partMargin) * 100 : 0;
    const equityAfter = getMarkToMarketEquity(exitFill);

    trades.push({
      id: `tr-${trades.length + 1}-${pos.entryTime}`,
      index: trades.length + 1,
      side: pos.side,
      entryTime: pos.entryTime,
      entryPrice: pos.entryPrice,
      exitTime: candles[barIdx]!.time,
      exitPrice: exitFill,
      quantity: partQty,
      grossPnl,
      feePaid: totalTradeFee,
      netPnl,
      pnlPct: priceMovePct,
      roePct,
      exitReason: 'partial_tp',
      tpPrice: Number.isFinite(pos.tpPrice) ? pos.tpPrice : 0,
      slPrice: Number.isFinite(pos.slPrice) ? pos.slPrice : 0,
      barsHeld: Math.max(1, barIdx - pos.entryBarIndex),
      equityAfter,
    });

    // Automatically protect the remaining runner at Break-Even
    const bePrice = computeBreakEvenPrice(
      pos.side,
      pos.entryPrice,
      commissionRate,
      slippageRate
    );
    if (pos.side === 'long') {
      if (bePrice > pos.slPrice) {
        pos.slPrice = bePrice;
        pos.breakEvenActive = true;
      }
    } else if (bePrice < pos.slPrice) {
      pos.slPrice = bePrice;
      pos.breakEvenActive = true;
    }
  };

  const closePositionAt = (
    posIdx: number,
    barIdx: number,
    rawExitPrice: number,
    reason: BacktestExitReason
  ): void => {
    const pos = openPositions.splice(posIdx, 1)[0]!;
    const exitFill =
      pos.side === 'long'
        ? Math.max(1e-9, rawExitPrice * (1 - slippageRate))
        : rawExitPrice * (1 + slippageRate);

    const grossPnl = computeUnrealizedPnl(pos, exitFill);
    const exitNotional = exitFill * pos.quantity;
    const exitFee = exitNotional * commissionRate;
    totalFees += exitFee;

    const totalTradeFee = pos.entryFee + exitFee;
    const netPnl = grossPnl - totalTradeFee;
    const returnedCash = Math.max(0, pos.marginAllocated + grossPnl - exitFee);
    cash += returnedCash;

    const priceMovePct =
      pos.entryPrice > 0
        ? ((pos.side === 'long' ? exitFill - pos.entryPrice : pos.entryPrice - exitFill) /
            pos.entryPrice) *
          100
        : 0;
    const roePct = pos.marginAllocated > 0 ? (netPnl / pos.marginAllocated) * 100 : 0;
    const equityAfter = getMarkToMarketEquity(exitFill);

    trades.push({
      id: `tr-${trades.length + 1}-${pos.entryTime}`,
      index: trades.length + 1,
      side: pos.side,
      entryTime: pos.entryTime,
      entryPrice: pos.entryPrice,
      exitTime: candles[barIdx]!.time,
      exitPrice: exitFill,
      quantity: pos.quantity,
      grossPnl,
      feePaid: totalTradeFee,
      netPnl,
      pnlPct: priceMovePct,
      roePct,
      exitReason: reason,
      tpPrice: Number.isFinite(pos.tpPrice) ? pos.tpPrice : 0,
      slPrice: Number.isFinite(pos.slPrice) ? pos.slPrice : 0,
      barsHeld: Math.max(1, barIdx - pos.entryBarIndex),
      equityAfter,
    });
  };

  for (let i = startIdx; i <= endIdx; i += 1) {
    const bar = candles[i]!;

    // 1. Check pending exit & entry signals from previous bar `i - 1` (zero look-ahead: executes at bar[i].open)
    if (i > startIdx) {
      const prevIdx = i - 1;

      // 1a. Custom signal exits (e.g. bearishDiv closes Long, bullishDiv closes Short)
      if (openPositions.length > 0 && (longExitSignals || shortExitSignals)) {
        const exitLongSig = Boolean(longExitSignals?.[prevIdx]);
        const exitShortSig = Boolean(shortExitSignals?.[prevIdx]);
        if (exitLongSig || exitShortSig) {
          for (let k = openPositions.length - 1; k >= 0; k -= 1) {
            const pos = openPositions[k]!;
            const shouldExit =
              (pos.side === 'long' && exitLongSig) || (pos.side === 'short' && exitShortSig);
            if (!shouldExit) continue;
            if (exitOnlyInProfit) {
              const inProfit =
                pos.side === 'long' ? bar.open > pos.entryPrice : bar.open < pos.entryPrice;
              if (!inProfit) continue;
            }
            closePositionAt(k, i, bar.open, 'signal_exit');
          }
        }
      }

      // 1b. Entry / reversal signals
      const sigLong = Boolean(strategy.allowLong && longSignals[prevIdx]);
      const sigShort = Boolean(strategy.allowShort && shortSignals[prevIdx]);

      const desiredSide: 'long' | 'short' | null =
        sigLong && !sigShort ? 'long' : sigShort && !sigLong ? 'short' : null;

      if (desiredSide !== null) {
        if (openPositions.length === 0) {
          openPositionAtBar(desiredSide, i, bar.open);
        } else if (strategy.positionMode === 'reverse_on_opposite') {
          const hasOpposite = openPositions.some((p) => p.side !== desiredSide);
          if (hasOpposite) {
            for (let k = openPositions.length - 1; k >= 0; k -= 1) {
              if (openPositions[k]!.side !== desiredSide) {
                closePositionAt(k, i, bar.open, 'signal_reverse');
              }
            }
            openPositionAtBar(desiredSide, i, bar.open);
          }
        } else if (strategy.positionMode === 'pyramiding') {
          openPositionAtBar(desiredSide, i, bar.open);
        }
      }
    }

    // 2. Check intrabar Stop Loss / Break-Even / Trailing, Partial TP, Full TP, and BE Arming
    for (let k = openPositions.length - 1; k >= 0; k -= 1) {
      const pos = openPositions[k]!;

      let effectiveSl = pos.slPrice;
      let isTrailingSl = false;
      if (pos.trailingStopPct > 0) {
        const trailMove = pos.trailingStopPct / 100 / effLeverage;
        if (pos.side === 'long') {
          if (bar.high > pos.peakPrice) pos.peakPrice = bar.high;
          const trailSl = pos.peakPrice * (1 - trailMove);
          if (trailSl > effectiveSl) {
            effectiveSl = trailSl;
            isTrailingSl = true;
          }
        } else {
          if (bar.low < pos.peakPrice) pos.peakPrice = bar.low;
          const trailSl = pos.peakPrice * (1 + trailMove);
          if (trailSl < effectiveSl) {
            effectiveSl = trailSl;
            isTrailingSl = true;
          }
        }
      }

      const slExitReason: BacktestExitReason = isTrailingSl
        ? 'trailing_stop'
        : pos.breakEvenActive
          ? 'break_even'
          : 'stop_loss';

      if (pos.side === 'long') {
        const slHit = effectiveSl > 0 && bar.low <= effectiveSl;
        // Conservative tie-breaker: active SL fills first if touched within the same candle
        if (slHit) {
          const fillPx = bar.open <= effectiveSl ? bar.open : effectiveSl;
          closePositionAt(k, i, fillPx, slExitReason);
          continue;
        }

        // Partial TP + automatic Break-Even upgrade on remaining runner
        if (partialTpPct > 0 && !pos.partialTaken) {
          const partialTrigger = pos.entryPrice * (1 + partialTpPct / 100 / effLeverage);
          if (bar.high >= partialTrigger) {
            const fillPx = bar.open >= partialTrigger ? bar.open : partialTrigger;
            closePartialPositionAt(pos, i, fillPx, partialCloseFraction);
          }
        }

        const tpHit = Number.isFinite(pos.tpPrice) && bar.high >= pos.tpPrice;
        if (tpHit) {
          const fillPx = bar.open >= pos.tpPrice ? bar.open : pos.tpPrice;
          closePositionAt(k, i, fillPx, 'take_profit');
          continue;
        }

        // Arm Break-Even stop for subsequent bars once favorable move crosses trigger
        if (breakEvenTriggerPct > 0 && !pos.breakEvenActive) {
          const beTrigger = pos.entryPrice * (1 + breakEvenTriggerPct / 100 / effLeverage);
          if (bar.high >= beTrigger) {
            const bePrice = computeBreakEvenPrice(
              'long',
              pos.entryPrice,
              commissionRate,
              slippageRate
            );
            if (bePrice > pos.slPrice) {
              pos.slPrice = bePrice;
              pos.breakEvenActive = true;
            }
          }
        }
      } else {
        const slHit = Number.isFinite(effectiveSl) && bar.high >= effectiveSl;
        if (slHit) {
          const fillPx = bar.open >= effectiveSl ? bar.open : effectiveSl;
          closePositionAt(k, i, fillPx, slExitReason);
          continue;
        }

        if (partialTpPct > 0 && !pos.partialTaken) {
          const partialTrigger = Math.max(
            1e-9,
            pos.entryPrice * (1 - partialTpPct / 100 / effLeverage)
          );
          if (bar.low <= partialTrigger) {
            const fillPx = bar.open <= partialTrigger ? bar.open : partialTrigger;
            closePartialPositionAt(pos, i, fillPx, partialCloseFraction);
          }
        }

        const tpHit = pos.tpPrice > 0 && bar.low <= pos.tpPrice;
        if (tpHit) {
          const fillPx = bar.open <= pos.tpPrice ? bar.open : pos.tpPrice;
          closePositionAt(k, i, fillPx, 'take_profit');
          continue;
        }

        if (breakEvenTriggerPct > 0 && !pos.breakEvenActive) {
          const beTrigger = Math.max(
            1e-9,
            pos.entryPrice * (1 - breakEvenTriggerPct / 100 / effLeverage)
          );
          if (bar.low <= beTrigger) {
            const bePrice = computeBreakEvenPrice(
              'short',
              pos.entryPrice,
              commissionRate,
              slippageRate
            );
            if (bePrice < pos.slPrice) {
              pos.slPrice = bePrice;
              pos.breakEvenActive = true;
            }
          }
        }
      }
    }

    // 3. Record equity curve point at bar close
    const eq = getMarkToMarketEquity(bar.close);
    if (eq > peakEquity) peakEquity = eq;
    const dd = Math.max(0, peakEquity - eq);
    const ddPct = peakEquity > 0 ? (dd / peakEquity) * 100 : 0;
    if (dd > maxDrawdown) maxDrawdown = dd;
    if (ddPct > maxDrawdownPct) maxDrawdownPct = ddPct;

    const bhEquity =
      buyHoldStartPrice > 0 ? initialCapital * (bar.close / buyHoldStartPrice) : initialCapital;

    rawEquityCurve.push({
      time: bar.time,
      equity: eq,
      drawdownPct: ddPct,
      buyHoldEquity: bhEquity,
    });
  }

  // Close any open position at end of date range for transparent final valuation
  for (let k = openPositions.length - 1; k >= 0; k -= 1) {
    closePositionAt(k, endIdx, candles[endIdx]!.close, 'end_of_range');
  }

  const finalEquity = Math.max(0, cash);
  if (rawEquityCurve.length > 0) {
    const last = rawEquityCurve[rawEquityCurve.length - 1]!;
    last.equity = finalEquity;
  }

  const netProfit = finalEquity - initialCapital;
  const netProfitPct = (netProfit / initialCapital) * 100;
  const buyHoldEndPrice = candles[endIdx]!.close;
  const buyAndHoldPct =
    buyHoldStartPrice > 0 ? ((buyHoldEndPrice - buyHoldStartPrice) / buyHoldStartPrice) * 100 : 0;

  let winningTrades = 0;
  let losingTrades = 0;
  let longTrades = 0;
  let shortTrades = 0;
  let grossProfitSum = 0;
  let grossLossSum = 0;
  let winPctSum = 0;
  let lossPctSum = 0;
  let maxConsecutiveWins = 0;
  let maxConsecutiveLosses = 0;
  let curWins = 0;
  let curLosses = 0;
  let barsHeldSum = 0;
  let tpHits = 0;
  let partialTpHits = 0;
  let beHits = 0;
  let slHits = 0;
  let signalExitHits = 0;
  let reverseHits = 0;

  const monthlyMap = new Map<string, { startEq: number; endEq: number; trades: number }>();
  if (collectCurve) {
    for (const pt of rawEquityCurve) {
      const m = formatYearMonth(pt.time);
      const existing = monthlyMap.get(m);
      if (!existing) {
        monthlyMap.set(m, { startEq: pt.equity, endEq: pt.equity, trades: 0 });
      } else {
        existing.endEq = pt.equity;
      }
    }
  }

  for (const tr of trades) {
    if (tr.side === 'long') longTrades += 1;
    else shortTrades += 1;
    barsHeldSum += tr.barsHeld;

    if (tr.exitReason === 'take_profit') tpHits += 1;
    else if (tr.exitReason === 'partial_tp') partialTpHits += 1;
    else if (tr.exitReason === 'break_even') beHits += 1;
    else if (tr.exitReason === 'stop_loss' || tr.exitReason === 'trailing_stop') slHits += 1;
    else if (tr.exitReason === 'signal_exit') signalExitHits += 1;
    else if (tr.exitReason === 'signal_reverse') reverseHits += 1;

    if (collectCurve) {
      const exitMonth = formatYearMonth(tr.exitTime);
      const mEntry = monthlyMap.get(exitMonth);
      if (mEntry) mEntry.trades += 1;
    }

    if (tr.netPnl > 0) {
      winningTrades += 1;
      grossProfitSum += tr.netPnl;
      winPctSum += tr.roePct;
      curWins += 1;
      curLosses = 0;
      if (curWins > maxConsecutiveWins) maxConsecutiveWins = curWins;
    } else {
      losingTrades += 1;
      grossLossSum += Math.abs(tr.netPnl);
      lossPctSum += tr.roePct;
      curLosses += 1;
      curWins = 0;
      if (curLosses > maxConsecutiveLosses) maxConsecutiveLosses = curLosses;
    }
  }

  const totalTrades = trades.length;
  const winRatePct = totalTrades > 0 ? (winningTrades / totalTrades) * 100 : 0;
  const profitFactor =
    grossLossSum > 1e-9
      ? grossProfitSum / grossLossSum
      : grossProfitSum > 0
        ? 99.99
        : 0;
  const avgWinPct = winningTrades > 0 ? winPctSum / winningTrades : 0;
  const avgLossPct = losingTrades > 0 ? lossPctSum / losingTrades : 0;
  const expectancy = totalTrades > 0 ? netProfit / totalTrades : 0;
  const avgHoldBars = totalTrades > 0 ? barsHeldSum / totalTrades : 0;

  const { sharpeRatio, sortinoRatio } = computeRiskAdjustedRatios(
    rawEquityCurve,
    strategy.timeframe
  );

  const monthlyReturns: BacktestMonthlyReturn[] = [];
  if (collectCurve) {
    let prevEndEq = initialCapital;
    for (const [month, entry] of monthlyMap.entries()) {
      const base = prevEndEq > 0 ? prevEndEq : entry.startEq || initialCapital;
      const returnPct = base > 0 ? ((entry.endEq - base) / base) * 100 : 0;
      monthlyReturns.push({ month, returnPct, trades: entry.trades });
      prevEndEq = entry.endEq;
    }
  }

  const metrics: BacktestMetrics = {
    initialCapital,
    finalEquity,
    netProfit,
    netProfitPct,
    buyAndHoldPct,
    alphaPct: netProfitPct - buyAndHoldPct,
    totalTrades,
    longTrades,
    shortTrades,
    winningTrades,
    losingTrades,
    winRatePct,
    profitFactor,
    maxDrawdown,
    maxDrawdownPct,
    sharpeRatio,
    sortinoRatio,
    avgWinPct,
    avgLossPct,
    expectancy,
    maxConsecutiveWins,
    maxConsecutiveLosses,
    totalFees,
    avgHoldBars,
    tpHits,
    partialTpHits,
    beHits,
    slHits,
    signalExitHits,
    reverseHits,
    rangeStartTime: candles[startIdx]!.time,
    rangeEndTime: candles[endIdx]!.time,
    barsEvaluated: endIdx - startIdx + 1,
  };

  return {
    strategyId: strategy.id,
    symbol: strategy.symbol,
    timeframe: strategy.timeframe,
    metrics,
    trades: collectCurve ? trades : [],
    equityCurve: collectCurve ? downsampleEquityCurve(rawEquityCurve) : [],
    monthlyReturns,
    availableSignals,
    computeTimeMs: nowMs() - t0,
  };
}

/**
 * Deterministic, zero-lookahead historical backtesting engine.
 * - Indicator runs on ALL provided `candles` for accurate warmup before evaluating the target range.
 * - Signals confirmed on bar `i` close execute at `open[i + 1]` (with slippage & commission).
 * - Supports optional SMA/ADX/AO confluence filters, Break-Even SL, Partial TP + Auto-BE Runner,
 *   uncapped TP (`takeProfitPct = 0`), and conservative intrabar SL-first ordering.
 */
export function runStrategyBacktest(
  candles: readonly Candle[],
  strategy: BotStrategyConfig,
  userScripts: readonly UserScript[] = [],
  range: BacktestDateRange = {}
): BacktestResult {
  const t0 = nowMs();
  const evaluated = evaluateFilteredStrategySignals(candles, strategy, userScripts);
  const { startIdx, endIdx } = resolveRangeIndices(candles, range);

  const result = simulateFromSignals(
    candles,
    strategy,
    evaluated.longSignals,
    evaluated.shortSignals,
    {
      startIdx,
      endIdx,
      availableSignals: evaluated.availableSignals,
      collectCurve: true,
      longExitSignals: evaluated.longExitSignals,
      shortExitSignals: evaluated.shortExitSignals,
    }
  );
  return {
    ...result,
    computeTimeMs: nowMs() - t0,
  };
}

function normalizeFilters(f?: BotConfluenceFilters): BotConfluenceFilters {
  return {
    smaEnabled: Boolean(f?.smaEnabled),
    smaPeriod: Math.max(2, Math.round(Number(f?.smaPeriod) || 200)),
    adxEnabled: Boolean(f?.adxEnabled),
    adxPeriod: Math.max(2, Math.round(Number(f?.adxPeriod) || 14)),
    minAdx: Math.max(0, Number(f?.minAdx ?? 18)),
    adxRising: Boolean(f?.adxRising),
    aoEnabled: Boolean(f?.aoEnabled),
    htfEnabled: Boolean(f?.htfEnabled),
    htfTimeframe: f?.htfTimeframe ?? '4h',
    htfMode: f?.htfMode === 'not_opposite' ? 'not_opposite' : 'aligned',
    ...(f?.htfLongZoneKey ? { htfLongZoneKey: f.htfLongZoneKey } : {}),
    ...(f?.htfShortZoneKey ? { htfShortZoneKey: f.htfShortZoneKey } : {}),
    bbwpExpansionEnabled: Boolean(f?.bbwpExpansionEnabled),
    bbwpMaxRecent: Math.max(5, Math.min(95, Number(f?.bbwpMaxRecent ?? 35))),
  };
}

function patchFingerprint(p: BacktestOptimizationPatch): string {
  const f = normalizeFilters(p.filters);
  return [
    p.takeProfitPct.toFixed(2),
    p.stopLossPct.toFixed(2),
    p.breakEvenTriggerPct.toFixed(2),
    p.partialTpPct.toFixed(2),
    p.partialTpPct > 0 ? p.partialClosePct.toFixed(0) : '0',
    p.positionMode,
    f.htfEnabled ? `htf${f.htfTimeframe}:${f.htfMode ?? 'aligned'}` : 'nohtf',
    f.smaEnabled ? `sma${f.smaPeriod}` : 'nosma',
    f.adxEnabled ? `adx${f.adxPeriod}:${f.minAdx}` : 'noadx',
    f.adxRising ? 'adxup' : 'noadxup',
    f.aoEnabled ? 'ao' : 'noao',
    f.bbwpExpansionEnabled ? `bbwp${f.bbwpMaxRecent}` : 'nobbwp',
  ].join('|');
}

function formatPatchLabel(p: BacktestOptimizationPatch): string {
  const f = normalizeFilters(p.filters);
  const regimeParts: string[] = [];
  if (f.htfEnabled) {
    regimeParts.push(
      f.htfMode === 'not_opposite' ? `MTF ${f.htfTimeframe} ≠Opp` : `MTF ${f.htfTimeframe}`
    );
  }
  if (f.smaEnabled) regimeParts.push(`SMA${f.smaPeriod}`);
  if (f.adxEnabled) regimeParts.push(`ADX≥${f.minAdx}${f.adxRising ? '↑' : ''}`);
  else if (f.adxRising) regimeParts.push('ADX↑');
  if (f.aoEnabled) regimeParts.push('AO');
  if (f.bbwpExpansionEnabled) regimeParts.push(`BBWP≤${f.bbwpMaxRecent}↑`);
  const regime = regimeParts.length > 0 ? regimeParts.join('+') : 'Raw';

  const exitParts: string[] = [];
  if (p.partialTpPct > 0) {
    exitParts.push(`Part ${p.partialClosePct}%@${p.partialTpPct}%`);
  }
  exitParts.push(p.takeProfitPct > 0 ? `TP ${p.takeProfitPct}%` : 'Runner');
  exitParts.push(`SL ${p.stopLossPct}%`);
  if (p.breakEvenTriggerPct > 0) {
    exitParts.push(`BE@${p.breakEvenTriggerPct}%`);
  }
  if (p.positionMode === 'ignore_while_open') {
    exitParts.push('1Pos');
  } else if (p.positionMode === 'pyramiding') {
    exitParts.push('Parallel');
  }
  return `${regime} · ${exitParts.join(' / ')}`;
}

/**
 * Fast, anti-overfitting strategy parameter sweep with H1/H2 out-of-sample validation.
 * Evaluates the underlying indicator and SMA/ADX/AO series ONCE, then tests curated
 * combinations of confluence filters, TP/SL/Runner, Break-Even, and Partial TP.
 */
export function runStrategyOptimizationGrid(
  candles: readonly Candle[],
  baseStrategy: BotStrategyConfig,
  userScripts: readonly UserScript[] = [],
  range: BacktestDateRange = {}
): BacktestOptimizationResult {
  const t0 = nowMs();
  const { startIdx, endIdx } = resolveRangeIndices(candles, range);

  if (candles.length < 4 || startIdx >= candles.length || endIdx - startIdx < 4) {
    return {
      strategyId: baseStrategy.id,
      symbol: baseStrategy.symbol,
      timeframe: baseStrategy.timeframe,
      candidatesEvaluated: 0,
      candidates: [],
      buyAndHoldPct: 0,
      splitTime: 0,
      computeTimeMs: nowMs() - t0,
    };
  }

  const rawEval = evaluateStrategySignals(
    candles,
    baseStrategy.indicatorId,
    baseStrategy.indicatorParams,
    userScripts,
    baseStrategy.longSignalKey,
    baseStrategy.shortSignalKey,
    baseStrategy.longExitSignalKey,
    baseStrategy.shortExitSignalKey
  );

  const seriesCache = createConfluenceSeriesCache(candles);
  const htfCtx: HtfEvaluationContext = {
    indicatorId: baseStrategy.indicatorId,
    indicatorParams: baseStrategy.indicatorParams,
    longSignalKey: baseStrategy.longSignalKey,
    shortSignalKey: baseStrategy.shortSignalKey,
    userScripts,
  };
  const midIdx = Math.floor((startIdx + endIdx) / 2);
  const splitTime = candles[midIdx]!.time;
  const scale =
    baseStrategy.tpSlMode === 'roe' ? Math.max(1, Number(baseStrategy.leverage) || 1) : 1;
  const sc = (pct: number): number => Number((pct * scale).toFixed(2));
  const baseIntervalSec = inferBaseCandleIntervalSec(candles);

  const filterRegimes: BotConfluenceFilters[] = [
    { smaEnabled: false, smaPeriod: 200, adxEnabled: false, adxPeriod: 14, minAdx: 18, aoEnabled: false },
    { smaEnabled: true, smaPeriod: 200, adxEnabled: false, adxPeriod: 14, minAdx: 18, aoEnabled: false },
    { smaEnabled: true, smaPeriod: 200, adxEnabled: true, adxPeriod: 14, minAdx: 18, aoEnabled: false },
    { smaEnabled: true, smaPeriod: 200, adxEnabled: false, adxPeriod: 14, minAdx: 18, aoEnabled: true },
    { smaEnabled: true, smaPeriod: 200, adxEnabled: true, adxPeriod: 14, minAdx: 18, aoEnabled: true },
  ];
  if (baseIntervalSec < timeframeToSeconds('4h')) {
    filterRegimes.push(
      { htfEnabled: true, htfTimeframe: '4h', htfMode: 'not_opposite', smaEnabled: false, smaPeriod: 200, adxEnabled: false, adxPeriod: 14, minAdx: 18, aoEnabled: false },
      { htfEnabled: true, htfTimeframe: '4h', htfMode: 'aligned', smaEnabled: false, smaPeriod: 200, adxEnabled: true, adxPeriod: 14, minAdx: 18, aoEnabled: false },
      { htfEnabled: true, htfTimeframe: '4h', htfMode: 'aligned', smaEnabled: true, smaPeriod: 200, adxEnabled: true, adxPeriod: 14, minAdx: 18, adxRising: true, aoEnabled: false }
    );
  }

  const exitProfiles: Array<{
    tp: number;
    sl: number;
    be: number;
    partialTp: number;
    partialClose: number;
    mode: BotPositionMode;
  }> = [
    { tp: sc(1), sl: sc(1), be: 0, partialTp: 0, partialClose: 50, mode: 'reverse_on_opposite' },
    { tp: sc(2), sl: sc(1), be: 0, partialTp: 0, partialClose: 50, mode: 'reverse_on_opposite' },
    { tp: sc(3), sl: sc(1.5), be: 0, partialTp: 0, partialClose: 50, mode: 'reverse_on_opposite' },
    { tp: sc(4), sl: sc(1.5), be: sc(1), partialTp: 0, partialClose: 50, mode: 'reverse_on_opposite' },
    { tp: 0, sl: sc(1.5), be: 0, partialTp: 0, partialClose: 50, mode: 'reverse_on_opposite' },
    { tp: 0, sl: sc(2), be: 0, partialTp: 0, partialClose: 50, mode: 'reverse_on_opposite' },
    { tp: 0, sl: sc(2), be: sc(1), partialTp: 0, partialClose: 50, mode: 'reverse_on_opposite' },
    { tp: 0, sl: sc(1.5), be: sc(0.8), partialTp: 0, partialClose: 50, mode: 'reverse_on_opposite' },
    { tp: 0, sl: sc(1.5), be: sc(1), partialTp: sc(1), partialClose: 50, mode: 'reverse_on_opposite' },
    { tp: 0, sl: sc(2), be: sc(1), partialTp: sc(1), partialClose: 50, mode: 'reverse_on_opposite' },
    { tp: sc(4), sl: sc(2), be: sc(1.5), partialTp: sc(1.5), partialClose: 50, mode: 'ignore_while_open' },
  ];

  const currentPatch: BacktestOptimizationPatch = {
    takeProfitPct: Math.max(0, Number(baseStrategy.takeProfitPct) || 0),
    stopLossPct: Math.max(0, Number(baseStrategy.stopLossPct) || 0),
    breakEvenTriggerPct: Math.max(0, Number(baseStrategy.breakEvenTriggerPct ?? 0)),
    partialTpPct: Math.max(0, Number(baseStrategy.partialTpPct ?? 0)),
    partialClosePct: Math.max(5, Math.min(95, Number(baseStrategy.partialClosePct ?? 50))),
    positionMode: baseStrategy.positionMode,
    filters: normalizeFilters(baseStrategy.filters),
  };

  const uniquePatches: Array<{ patch: BacktestOptimizationPatch; isCurrentConfig: boolean }> = [];
  const seen = new Set<string>();

  const currentKey = patchFingerprint(currentPatch);
  seen.add(currentKey);
  uniquePatches.push({ patch: currentPatch, isCurrentConfig: true });

  for (const filters of filterRegimes) {
    for (const profile of exitProfiles) {
      const patch: BacktestOptimizationPatch = {
        takeProfitPct: profile.tp,
        stopLossPct: profile.sl,
        breakEvenTriggerPct: profile.be,
        partialTpPct: profile.partialTp,
        partialClosePct: profile.partialClose,
        positionMode: profile.mode,
        filters: { ...filters },
      };
      const key = patchFingerprint(patch);
      if (seen.has(key)) continue;
      seen.add(key);
      uniquePatches.push({ patch, isCurrentConfig: false });
    }
  }

  // Cache filtered signal arrays per filter regime key
  const filteredSignalCache = new Map<
    string,
    { longSignals: boolean[]; shortSignals: boolean[] }
  >();
  const getFilteredSignals = (filters: BotConfluenceFilters) => {
    const f = normalizeFilters(filters);
    const fKey = [
      f.htfEnabled ? `${f.htfTimeframe}:${f.htfMode ?? 'aligned'}` : '0',
      f.smaEnabled ? f.smaPeriod : 0,
      f.adxEnabled ? `${f.adxPeriod}:${f.minAdx}` : 0,
      f.adxRising ? 1 : 0,
      f.aoEnabled ? 1 : 0,
      f.bbwpExpansionEnabled ? f.bbwpMaxRecent : 0,
    ].join('|');
    let entry = filteredSignalCache.get(fKey);
    if (!entry) {
      entry = applyConfluenceFilters(
        candles,
        rawEval.longSignals,
        rawEval.shortSignals,
        f,
        seriesCache,
        htfCtx
      );
      filteredSignalCache.set(fKey, entry);
    }
    return entry;
  };

  let buyAndHoldPct = 0;
  const evaluatedCandidates: BacktestOptimizationCandidate[] = [];

  for (let idx = 0; idx < uniquePatches.length; idx += 1) {
    const { patch, isCurrentConfig } = uniquePatches[idx]!;
    const candidateStrategy: BotStrategyConfig = {
      ...baseStrategy,
      takeProfitPct: patch.takeProfitPct,
      stopLossPct: patch.stopLossPct,
      breakEvenTriggerPct: patch.breakEvenTriggerPct,
      partialTpPct: patch.partialTpPct,
      partialClosePct: patch.partialClosePct,
      positionMode: patch.positionMode,
      filters: patch.filters,
    };
    const { longSignals, shortSignals } = getFilteredSignals(patch.filters);

    const full = simulateFromSignals(candles, candidateStrategy, longSignals, shortSignals, {
      startIdx,
      endIdx,
      availableSignals: rawEval.availableSignals,
      collectCurve: false,
      longExitSignals: rawEval.longExitSignals,
      shortExitSignals: rawEval.shortExitSignals,
    });
    if (idx === 0) buyAndHoldPct = full.metrics.buyAndHoldPct;

    const h1 = simulateFromSignals(candles, candidateStrategy, longSignals, shortSignals, {
      startIdx,
      endIdx: midIdx,
      availableSignals: rawEval.availableSignals,
      collectCurve: false,
      longExitSignals: rawEval.longExitSignals,
      shortExitSignals: rawEval.shortExitSignals,
    });
    const h2 = simulateFromSignals(candles, candidateStrategy, longSignals, shortSignals, {
      startIdx: midIdx,
      endIdx,
      availableSignals: rawEval.availableSignals,
      collectCurve: false,
      longExitSignals: rawEval.longExitSignals,
      shortExitSignals: rawEval.shortExitSignals,
    });

    const m = full.metrics;
    const h1ReturnPct = h1.metrics.netProfitPct;
    const h2ReturnPct = h2.metrics.netProfitPct;
    const consistentOos = h1ReturnPct > 0 && h2ReturnPct > 0 && m.totalTrades >= 6;

    const calmar =
      m.maxDrawdownPct > 0.5 ? m.netProfitPct / m.maxDrawdownPct : m.netProfitPct;
    const pfClamped = Math.min(m.profitFactor, 5);
    const oosBonus = consistentOos
      ? 25
      : h1ReturnPct > 0 || h2ReturnPct > 0
        ? 0
        : -15;
    const samplePenalty = m.totalTrades < 5 ? -40 : m.totalTrades < 10 ? -10 : 0;
    const score = calmar * 10 + (pfClamped - 1) * 15 + oosBonus + samplePenalty;

    evaluatedCandidates.push({
      id: `opt-${idx + 1}`,
      label: formatPatchLabel(patch),
      ...(isCurrentConfig ? { isCurrentConfig: true } : {}),
      patch,
      netProfitPct: m.netProfitPct,
      h1ReturnPct,
      h2ReturnPct,
      consistentOos,
      profitFactor: m.profitFactor,
      winRatePct: m.winRatePct,
      maxDrawdownPct: m.maxDrawdownPct,
      sharpeRatio: m.sharpeRatio,
      totalTrades: m.totalTrades,
      expectancy: m.expectancy,
      score,
    });
  }

  evaluatedCandidates.sort((a, b) => b.score - a.score);
  const top = evaluatedCandidates.slice(0, 20);
  if (!top.some((c) => c.isCurrentConfig)) {
    const current = evaluatedCandidates.find((c) => c.isCurrentConfig);
    if (current) top.push(current);
  }

  return {
    strategyId: baseStrategy.id,
    symbol: baseStrategy.symbol,
    timeframe: baseStrategy.timeframe,
    candidatesEvaluated: evaluatedCandidates.length,
    candidates: top,
    buyAndHoldPct,
    splitTime,
    computeTimeMs: nowMs() - t0,
  };
}

function barsPerYear(timeframe: string): number {
  switch (timeframe) {
    case '15m':
      return 365 * 24 * 4;
    case '1h':
      return 365 * 24;
    case '4h':
      return 365 * 6;
    case '1D':
      return 365;
    case '1W':
      return 52;
    case '2W':
      return 26;
    case '1M':
      return 12;
    default:
      return 365;
  }
}

function computeRiskAdjustedRatios(
  equityCurve: readonly BacktestEquityPoint[],
  timeframe: string
): { sharpeRatio: number; sortinoRatio: number } {
  if (equityCurve.length < 3) return { sharpeRatio: 0, sortinoRatio: 0 };
  const returns: number[] = [];
  for (let i = 1; i < equityCurve.length; i += 1) {
    const prev = equityCurve[i - 1]!.equity;
    const curr = equityCurve[i]!.equity;
    if (prev > 1e-9) {
      returns.push((curr - prev) / prev);
    }
  }
  if (returns.length < 2) return { sharpeRatio: 0, sortinoRatio: 0 };

  let mean = 0;
  for (const r of returns) mean += r;
  mean /= returns.length;

  let varSum = 0;
  let downsideVarSum = 0;
  for (const r of returns) {
    const d = r - mean;
    varSum += d * d;
    if (r < 0) {
      downsideVarSum += r * r;
    }
  }

  const std = Math.sqrt(varSum / returns.length);
  const downsideStd = Math.sqrt(downsideVarSum / returns.length);
  const scale = Math.sqrt(barsPerYear(timeframe));

  const sharpeRatio = std > 1e-12 ? (mean / std) * scale : 0;
  const sortinoRatio = downsideStd > 1e-12 ? (mean / downsideStd) * scale : sharpeRatio;
  return {
    sharpeRatio: Number.isFinite(sharpeRatio) ? sharpeRatio : 0,
    sortinoRatio: Number.isFinite(sortinoRatio) ? sortinoRatio : 0,
  };
}

function buildEmptyMetrics(initialCapital: number): BacktestMetrics {
  return {
    initialCapital,
    finalEquity: initialCapital,
    netProfit: 0,
    netProfitPct: 0,
    buyAndHoldPct: 0,
    alphaPct: 0,
    totalTrades: 0,
    longTrades: 0,
    shortTrades: 0,
    winningTrades: 0,
    losingTrades: 0,
    winRatePct: 0,
    profitFactor: 0,
    maxDrawdown: 0,
    maxDrawdownPct: 0,
    sharpeRatio: 0,
    sortinoRatio: 0,
    avgWinPct: 0,
    avgLossPct: 0,
    expectancy: 0,
    maxConsecutiveWins: 0,
    maxConsecutiveLosses: 0,
    totalFees: 0,
    avgHoldBars: 0,
    tpHits: 0,
    partialTpHits: 0,
    beHits: 0,
    slHits: 0,
    signalExitHits: 0,
    reverseHits: 0,
    rangeStartTime: 0,
    rangeEndTime: 0,
    barsEvaluated: 0,
  };
}
