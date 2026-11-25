import type {
  AlertConditionType,
  AlertRule,
  AlertTriggerEvent,
  Candle,
  IndicatorResult,
  Timeframe,
  UserScript,
} from '../types.js';
import { getIndicatorPlugin, runBuiltInIndicator } from './registry.js';
import { runUserScript } from './userScriptRuntime.js';

export interface EvaluateAlertRulesOptions {
  rules: readonly AlertRule[];
  candles: readonly Candle[];
  symbol?: string;
  timeframe?: Timeframe;
  barIndex?: number;
  userScripts?: readonly UserScript[];
  alreadyTriggeredKeys?: ReadonlySet<string>;
  now?: number;
}

export interface AlertEvaluationError {
  ruleId: string;
  message: string;
}

export interface EvaluateAlertRulesOutput {
  events: AlertTriggerEvent[];
  errors: AlertEvaluationError[];
  triggeredKeys: string[];
}

export function makeAlertDeduplicationKey(
  ruleId: string,
  candleTime: number
): string {
  return `${ruleId}:${candleTime}`;
}

function stableParamsKey(
  params: Record<string, number | boolean | string> | undefined
): string {
  if (!params) return '';
  const entries = Object.entries(params).sort(([a], [b]) => a.localeCompare(b));
  return JSON.stringify(entries);
}

function formatRuleMessage(
  rule: AlertRule,
  price: number
): string {
  const formattedPrice = Number.isFinite(price) ? price.toString() : 'N/A';
  switch (rule.condition) {
    case 'price_cross_above':
      return `${rule.symbol} (${rule.timeframe}) crossed above ${rule.targetPrice ?? 'target'} (close: ${formattedPrice})`;
    case 'price_cross_below':
      return `${rule.symbol} (${rule.timeframe}) crossed below ${rule.targetPrice ?? 'target'} (close: ${formattedPrice})`;
    case 'ml_rsi_long':
      return `Cluster RSI [LONG] signal confirmed on ${rule.symbol} (${rule.timeframe}) @ ${formattedPrice}`;
    case 'ml_rsi_short':
      return `Cluster RSI [SHORT] signal confirmed on ${rule.symbol} (${rule.timeframe}) @ ${formattedPrice}`;
    case 'ml_rsi_div_bull':
      return `Cluster RSI Bullish Divergence (DIV+) confirmed on ${rule.symbol} (${rule.timeframe}) @ ${formattedPrice}`;
    case 'ml_rsi_div_bear':
      return `Cluster RSI Bearish Divergence (DIV-) confirmed on ${rule.symbol} (${rule.timeframe}) @ ${formattedPrice}`;
    case 'ao_change_green':
      return `AO_Norm+ADX changed to green on ${rule.symbol} (${rule.timeframe}) @ ${formattedPrice}`;
    case 'ao_change_red':
      return `AO_Norm+ADX changed to red on ${rule.symbol} (${rule.timeframe}) @ ${formattedPrice}`;
    case 'ao_cross_up':
      return `AO_Norm+ADX crossed zero upward on ${rule.symbol} (${rule.timeframe}) @ ${formattedPrice}`;
    case 'ao_cross_down':
      return `AO_Norm+ADX crossed zero downward on ${rule.symbol} (${rule.timeframe}) @ ${formattedPrice}`;
    case 'custom_indicator':
      return `Custom indicator alert "${rule.name}" triggered on ${rule.symbol} (${rule.timeframe}) @ ${formattedPrice}`;
  }
}

function getIndicatorConditionMapping(
  condition: AlertConditionType
): { indicatorId: string; signalKey: string } | null {
  switch (condition) {
    case 'ml_rsi_long':
      return { indicatorId: 'ml-rsi-backquant', signalKey: 'signalLong' };
    case 'ml_rsi_short':
      return { indicatorId: 'ml-rsi-backquant', signalKey: 'signalShort' };
    case 'ml_rsi_div_bull':
      return { indicatorId: 'ml-rsi-backquant', signalKey: 'bullishDiv' };
    case 'ml_rsi_div_bear':
      return { indicatorId: 'ml-rsi-backquant', signalKey: 'bearishDiv' };
    case 'ao_change_green':
      return { indicatorId: 'ao-norm-adx', signalKey: 'changeToGreen' };
    case 'ao_change_red':
      return { indicatorId: 'ao-norm-adx', signalKey: 'changeToRed' };
    case 'ao_cross_up':
      return { indicatorId: 'ao-norm-adx', signalKey: 'ao_crossUp' };
    case 'ao_cross_down':
      return { indicatorId: 'ao-norm-adx', signalKey: 'ao_crossDown' };
    default:
      return null;
  }
}

/**
 * Deterministically evaluates a set of `AlertRule`s against OHLCV candles at `barIndex`
 * (defaulting to the latest candle), deduplicating by `(ruleId, candleTime)`.
 */
export function evaluateAlertRules(
  options: EvaluateAlertRulesOptions
): EvaluateAlertRulesOutput {
  const {
    rules,
    candles,
    symbol,
    timeframe,
    userScripts = [],
    alreadyTriggeredKeys,
    now = Date.now(),
  } = options;

  const events: AlertTriggerEvent[] = [];
  const errors: AlertEvaluationError[] = [];
  const triggeredKeys: string[] = [];

  if (candles.length === 0 || rules.length === 0) {
    return { events, errors, triggeredKeys };
  }

  const barIndex =
    options.barIndex !== undefined
      ? Math.max(0, Math.min(options.barIndex, candles.length - 1))
      : candles.length - 1;
  const currCandle = candles[barIndex]!;
  const prevCandle = barIndex > 0 ? candles[barIndex - 1] : undefined;

  const seenThisRun = new Set<string>();
  const indicatorCache = new Map<string, IndicatorResult>();
  const scriptById = new Map<string, UserScript>(
    userScripts
      .filter((s) => s.enabled && s.deletedAt === null)
      .map((s) => [s.id, s])
  );

  const normalizedFilterSymbol = symbol?.trim().toUpperCase();

  const getOrComputeBuiltIn = (
    indicatorId: string,
    params?: Record<string, number | boolean | string>
  ): IndicatorResult => {
    const cacheKey = `builtin:${indicatorId}:${stableParamsKey(params)}`;
    const cached = indicatorCache.get(cacheKey);
    if (cached) return cached;
    const computed = runBuiltInIndicator(indicatorId, candles, params);
    indicatorCache.set(cacheKey, computed);
    return computed;
  };

  for (const rule of rules) {
    if (!rule.enabled || rule.deletedAt !== null) continue;
    if (
      normalizedFilterSymbol &&
      rule.symbol.trim().toUpperCase() !== normalizedFilterSymbol
    ) {
      continue;
    }
    if (timeframe && rule.timeframe !== timeframe) {
      continue;
    }

    const dedupKey = makeAlertDeduplicationKey(rule.id, currCandle.time);
    if (alreadyTriggeredKeys?.has(dedupKey) || seenThisRun.has(dedupKey)) {
      continue;
    }

    let triggered = false;
    try {
      if (rule.condition === 'price_cross_above') {
        if (
          typeof rule.targetPrice === 'number' &&
          Number.isFinite(rule.targetPrice) &&
          prevCandle !== undefined
        ) {
          triggered =
            prevCandle.close <= rule.targetPrice &&
            currCandle.close > rule.targetPrice;
        }
      } else if (rule.condition === 'price_cross_below') {
        if (
          typeof rule.targetPrice === 'number' &&
          Number.isFinite(rule.targetPrice) &&
          prevCandle !== undefined
        ) {
          triggered =
            prevCandle.close >= rule.targetPrice &&
            currCandle.close < rule.targetPrice;
        }
      } else if (rule.condition === 'custom_indicator') {
        const indicatorId = rule.indicatorId;
        if (!indicatorId) {
          errors.push({
            ruleId: rule.id,
            message: 'custom_indicator rule requires indicatorId',
          });
          continue;
        }

        let result: IndicatorResult;
        if (getIndicatorPlugin(indicatorId)) {
          result = getOrComputeBuiltIn(indicatorId, rule.indicatorParams);
        } else {
          const script = scriptById.get(indicatorId);
          if (!script) {
            errors.push({
              ruleId: rule.id,
              message: `Unknown indicatorId "${indicatorId}" for alert rule "${rule.id}"`,
            });
            continue;
          }
          const cacheKey = `script:${script.id}:${script.updatedAt}:${stableParamsKey(rule.indicatorParams)}`;
          const cached = indicatorCache.get(cacheKey);
          if (cached) {
            result = cached;
          } else {
            const run = runUserScript(script, candles, rule.indicatorParams);
            if (!run.ok) {
              errors.push({
                ruleId: rule.id,
                message: run.errors.map((e) => e.message).join('; '),
              });
              continue;
            }
            result = run.result;
            indicatorCache.set(cacheKey, result);
          }
        }

        const signalKey =
          typeof rule.indicatorParams?.signalKey === 'string' &&
          rule.indicatorParams.signalKey.length > 0
            ? rule.indicatorParams.signalKey
            : undefined;
        if (signalKey) {
          triggered = result.signals?.[signalKey]?.[barIndex] === true;
        } else if (result.signals) {
          triggered = Object.values(result.signals).some(
            (arr) => arr[barIndex] === true
          );
        }
      } else {
        const mapping = getIndicatorConditionMapping(rule.condition);
        if (mapping) {
          if (getIndicatorPlugin(mapping.indicatorId)) {
            const result = getOrComputeBuiltIn(
              mapping.indicatorId,
              rule.indicatorParams
            );
            triggered = result.signals?.[mapping.signalKey]?.[barIndex] === true;
          } else {
            const personalScript =
              scriptById.get('personal-cluster-rsi') ??
              scriptById.get(mapping.indicatorId);
            if (personalScript) {
              const run = runUserScript(
                personalScript,
                candles,
                rule.indicatorParams
              );
              if (run.ok) {
                triggered =
                  run.result.signals?.[mapping.signalKey]?.[barIndex] === true;
              }
            }
          }
        }
      }
    } catch (err) {
      errors.push({
        ruleId: rule.id,
        message: err instanceof Error ? err.message : String(err),
      });
      continue;
    }

    if (triggered) {
      seenThisRun.add(dedupKey);
      triggeredKeys.push(dedupKey);
      events.push({
        id: `evt-${rule.id}-${currCandle.time}`,
        alertId: rule.id,
        alertName: rule.name,
        symbol: rule.symbol,
        timeframe: rule.timeframe,
        condition: rule.condition,
        message: formatRuleMessage(rule, currCandle.close),
        price: currCandle.close,
        candleTime: currCandle.time,
        triggeredAt: now,
        acknowledged: false,
        updatedAt: now,
        deletedAt: null,
      });
    }
  }

  return { events, errors, triggeredKeys };
}
