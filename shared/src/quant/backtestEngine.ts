import type {
  BacktestDateRange,
  BacktestEquityPoint,
  BacktestExitReason,
  BacktestMetrics,
  BacktestMonthlyReturn,
  BacktestResult,
  BacktestTrade,
  BotStrategyConfig,
  Candle,
  IndicatorId,
  IndicatorResult,
  UserScript,
} from '../types.js';
import { nowMs } from './primitives.js';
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
    allowLong: overrides.allowLong ?? true,
    allowShort: overrides.allowShort ?? true,
    positionMode: overrides.positionMode ?? 'reverse_on_opposite',
    takeProfitPct: overrides.takeProfitPct ?? 10,
    stopLossPct: overrides.stopLossPct ?? 10,
    ...(overrides.trailingStopPct !== undefined
      ? { trailingStopPct: overrides.trailingStopPct }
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
  error?: string;
}

export function evaluateStrategySignals(
  candles: readonly Candle[],
  indicatorId: string,
  params: Record<string, number | boolean | string>,
  userScripts: readonly UserScript[],
  longSignalKey: string,
  shortSignalKey: string
): EvaluatedStrategySignals {
  const n = candles.length;
  const emptyLong = new Array<boolean>(n).fill(false);
  const emptyShort = new Array<boolean>(n).fill(false);
  if (n === 0) {
    return {
      result: null,
      availableSignals: [],
      longSignals: emptyLong,
      shortSignals: emptyShort,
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
        error: run.errors[0]?.message ?? `Failed executing script "${script.name}"`,
      };
    }
    result = run.result;
  }

  const signalsMap = result?.signals ?? {};
  const availableSignals = Object.keys(signalsMap);
  const rawLong = signalsMap[longSignalKey];
  const rawShort = signalsMap[shortSignalKey];

  const longSignals =
    rawLong && rawLong.length === n ? rawLong.map(Boolean) : emptyLong;
  const shortSignals =
    rawShort && rawShort.length === n ? rawShort.map(Boolean) : emptyShort;

  return {
    result,
    availableSignals,
    longSignals,
    shortSignals,
  };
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

/**
 * Deterministic, zero-lookahead historical backtesting engine.
 * - Indicator runs on ALL provided `candles` for accurate warmup before evaluating the target range.
 * - Signals confirmed on bar `i` close execute at `open[i + 1]` (with slippage & commission).
 * - Intrabar `high`/`low` checks TP/SL (and optional trailing stop) with conservative SL-first tie-breaker.
 */
export function runStrategyBacktest(
  candles: readonly Candle[],
  strategy: BotStrategyConfig,
  userScripts: readonly UserScript[] = [],
  range: BacktestDateRange = {}
): BacktestResult {
  const t0 = nowMs();
  const n = candles.length;

  const initialCapital = Math.max(1, Number(strategy.initialCapital) || 10_000);
  const positionSizePct = Math.max(1, Math.min(100, Number(strategy.positionSizePct) || 100));
  const leverage = Math.max(1, Math.min(125, Number(strategy.leverage) || 1));
  const commissionRate = Math.max(0, Number(strategy.commissionPct) || 0) / 100;
  const slippageRate = Math.max(0, Number(strategy.slippagePct) || 0) / 100;
  const tpPct = Math.max(0, Number(strategy.takeProfitPct) || 0);
  const slPct = Math.max(0, Number(strategy.stopLossPct) || 0);
  const trailingStopPct = Math.max(0, Number(strategy.trailingStopPct ?? 0));
  const maxConcurrent = strategy.positionMode === 'pyramiding' ? 5 : 1;

  const evaluated = evaluateStrategySignals(
    candles,
    strategy.indicatorId,
    strategy.indicatorParams,
    userScripts,
    strategy.longSignalKey,
    strategy.shortSignalKey
  );

  if (n < 2) {
    return {
      strategyId: strategy.id,
      symbol: strategy.symbol,
      timeframe: strategy.timeframe,
      metrics: buildEmptyMetrics(initialCapital),
      trades: [],
      equityCurve: [],
      monthlyReturns: [],
      availableSignals: evaluated.availableSignals,
      computeTimeMs: nowMs() - t0,
    };
  }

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

  if (startIdx >= n || endIdx <= startIdx) {
    return {
      strategyId: strategy.id,
      symbol: strategy.symbol,
      timeframe: strategy.timeframe,
      metrics: buildEmptyMetrics(initialCapital),
      trades: [],
      equityCurve: [],
      monthlyReturns: [],
      availableSignals: evaluated.availableSignals,
      computeTimeMs: nowMs() - t0,
    };
  }

  const buyHoldStartPrice = candles[startIdx]!.open > 0 ? candles[startIdx]!.open : candles[startIdx]!.close;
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
    });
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

    // 1. Check pending signal from previous bar `i - 1` (zero look-ahead: executes at bar[i].open)
    if (i > startIdx) {
      const prevIdx = i - 1;
      const sigLong = Boolean(strategy.allowLong && evaluated.longSignals[prevIdx]);
      const sigShort = Boolean(strategy.allowShort && evaluated.shortSignals[prevIdx]);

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
        // In 'ignore_while_open', ignore all new signals while any position is active.
      }
    }

    // 2. Check intrabar Stop Loss, Trailing Stop, and Take Profit on current bar[i]
    for (let k = openPositions.length - 1; k >= 0; k -= 1) {
      const pos = openPositions[k]!;

      // Update trailing stop peak before evaluating exit
      let effectiveSl = pos.slPrice;
      let isTrailingSl = false;
      if (pos.trailingStopPct > 0) {
        const effLev = strategy.tpSlMode === 'roe' ? Math.max(1, leverage) : 1;
        const trailMove = pos.trailingStopPct / 100 / effLev;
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

      if (pos.side === 'long') {
        const slHit = effectiveSl > 0 && bar.low <= effectiveSl;
        const tpHit = Number.isFinite(pos.tpPrice) && bar.high >= pos.tpPrice;

        // Conservative tie-breaker: SL fills first if both touch within the same candle
        if (slHit) {
          const fillPx = bar.open <= effectiveSl ? bar.open : effectiveSl;
          closePositionAt(k, i, fillPx, isTrailingSl ? 'trailing_stop' : 'stop_loss');
        } else if (tpHit) {
          const fillPx = bar.open >= pos.tpPrice ? bar.open : pos.tpPrice;
          closePositionAt(k, i, fillPx, 'take_profit');
        }
      } else {
        const slHit = Number.isFinite(effectiveSl) && bar.high >= effectiveSl;
        const tpHit = pos.tpPrice > 0 && bar.low <= pos.tpPrice;

        if (slHit) {
          const fillPx = bar.open >= effectiveSl ? bar.open : effectiveSl;
          closePositionAt(k, i, fillPx, isTrailingSl ? 'trailing_stop' : 'stop_loss');
        } else if (tpHit) {
          const fillPx = bar.open <= pos.tpPrice ? bar.open : pos.tpPrice;
          closePositionAt(k, i, fillPx, 'take_profit');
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
  let slHits = 0;
  let reverseHits = 0;

  const monthlyMap = new Map<string, { startEq: number; endEq: number; trades: number }>();
  for (const pt of rawEquityCurve) {
    const m = formatYearMonth(pt.time);
    const existing = monthlyMap.get(m);
    if (!existing) {
      monthlyMap.set(m, { startEq: pt.equity, endEq: pt.equity, trades: 0 });
    } else {
      existing.endEq = pt.equity;
    }
  }

  for (const tr of trades) {
    if (tr.side === 'long') longTrades += 1;
    else shortTrades += 1;
    barsHeldSum += tr.barsHeld;

    if (tr.exitReason === 'take_profit') tpHits += 1;
    else if (tr.exitReason === 'stop_loss' || tr.exitReason === 'trailing_stop') slHits += 1;
    else if (tr.exitReason === 'signal_reverse') reverseHits += 1;

    const exitMonth = formatYearMonth(tr.exitTime);
    const mEntry = monthlyMap.get(exitMonth);
    if (mEntry) mEntry.trades += 1;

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

  // Annualized Sharpe & Sortino from per-trade returns (or bar equity returns)
  const { sharpeRatio, sortinoRatio } = computeRiskAdjustedRatios(rawEquityCurve, strategy.timeframe);

  const monthlyReturns: BacktestMonthlyReturn[] = [];
  let prevEndEq = initialCapital;
  for (const [month, entry] of monthlyMap.entries()) {
    const base = prevEndEq > 0 ? prevEndEq : entry.startEq || initialCapital;
    const returnPct = base > 0 ? ((entry.endEq - base) / base) * 100 : 0;
    monthlyReturns.push({ month, returnPct, trades: entry.trades });
    prevEndEq = entry.endEq;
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
    slHits,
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
    trades,
    equityCurve: downsampleEquityCurve(rawEquityCurve),
    monthlyReturns,
    availableSignals: evaluated.availableSignals,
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
    slHits: 0,
    reverseHits: 0,
    rangeStartTime: 0,
    rangeEndTime: 0,
    barsEvaluated: 0,
  };
}
