import type {
  Candle,
  IndicatorDefinition,
  IndicatorId,
  IndicatorPlugin,
  IndicatorResult,
} from '../types.js';
import { nowMs } from './primitives.js';
import { aoNormAdxPlugin } from './indicators/aoNormAdx.js';
import { mlRsiBackquantPlugin } from './indicators/mlRsiBackquant.js';
import {
  adxPlugin,
  aoPlugin,
  atrPlugin,
  bbPlugin,
  emaPlugin,
  macdPlugin,
  rsiPlugin,
  smaPlugin,
  stochPlugin,
  volumePlugin,
  vwapPlugin,
} from './indicators/standard.js';

export const BUILT_IN_INDICATORS: readonly IndicatorPlugin[] = [
  mlRsiBackquantPlugin,
  aoNormAdxPlugin,
  smaPlugin,
  emaPlugin,
  bbPlugin,
  vwapPlugin,
  rsiPlugin,
  macdPlugin,
  stochPlugin,
  aoPlugin,
  adxPlugin,
  atrPlugin,
  volumePlugin,
] as const;

export const BUILT_IN_INDICATOR_DEFINITIONS: readonly IndicatorDefinition[] =
  BUILT_IN_INDICATORS.map((plugin) => plugin.definition);

const PLUGIN_BY_ID = new Map<string, IndicatorPlugin>(
  BUILT_IN_INDICATORS.map((plugin) => [plugin.definition.id, plugin])
);

export function getIndicatorPlugin(id: IndicatorId): IndicatorPlugin | undefined {
  return PLUGIN_BY_ID.get(id);
}

export function getIndicatorDefinition(id: IndicatorId): IndicatorDefinition | undefined {
  return PLUGIN_BY_ID.get(id)?.definition;
}

export function resolveIndicatorParams(
  definition: IndicatorDefinition,
  rawParams: Record<string, number | boolean | string> = {}
): Record<string, number | boolean | string> {
  const resolved: Record<string, number | boolean | string> = {};
  for (const schema of definition.inputs) {
    const incoming = rawParams[schema.key];
    if (incoming === undefined) {
      resolved[schema.key] = schema.defaultValue;
      continue;
    }

    if (schema.type === 'number' && typeof incoming === 'number' && Number.isFinite(incoming)) {
      let val = incoming;
      if (schema.min !== undefined) val = Math.max(schema.min, val);
      if (schema.max !== undefined) val = Math.min(schema.max, val);
      resolved[schema.key] = val;
    } else if (schema.type === 'boolean' && typeof incoming === 'boolean') {
      resolved[schema.key] = incoming;
    } else if (
      (schema.type === 'string' ||
        schema.type === 'color' ||
        schema.type === 'select' ||
        schema.type === 'source') &&
      typeof incoming === 'string'
    ) {
      resolved[schema.key] = incoming;
    } else {
      resolved[schema.key] = schema.defaultValue;
    }
  }
  return resolved;
}

export function runBuiltInIndicator(
  id: IndicatorId,
  candles: readonly Candle[],
  params: Record<string, number | boolean | string> = {},
  instanceId?: string
): IndicatorResult {
  const plugin = getIndicatorPlugin(id);
  if (!plugin) {
    throw new Error(`Unknown built-in indicator: ${id}`);
  }

  const startedAt = nowMs();
  const resolvedParams = resolveIndicatorParams(plugin.definition, params);
  const result = plugin.compute(candles, resolvedParams);
  if (result instanceof Promise) {
    throw new Error(`Built-in indicator "${id}" returned unexpected Promise`);
  }

  const elapsed = Math.round((nowMs() - startedAt) * 1000) / 1000;
  return {
    ...result,
    ...(instanceId ? { instanceId } : {}),
    computeTimeMs: result.computeTimeMs ?? elapsed,
  };
}
