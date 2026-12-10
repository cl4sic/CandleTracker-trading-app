import { transform as sucraseTransform } from 'sucrase';
import type {
  Candle,
  CandleColorOverride,
  DivergenceSegment,
  IndicatorDefinition,
  IndicatorInputSchema,
  IndicatorPaneTarget,
  IndicatorResult,
  IndicatorTableCell,
  IndicatorTableOverlay,
  MarkerSignal,
  PlotSeriesOutput,
  PlotSeriesPoint,
  PlotSeriesStyle,
  UserScript,
} from '../types.js';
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
  nowMs,
  nz,
  pivothigh,
  pivotlow,
  rma,
  rsi,
  shift,
  shiftBool,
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
} from './primitives.js';
import { resolveIndicatorParams } from './registry.js';

export const USER_SCRIPT_PRIMITIVES = {
  isNa,
  nz,
  extractSource,
  heikinAshi,
  sma,
  ema,
  wma,
  rma,
  hma,
  dema,
  tema,
  t3,
  alma,
  linreg,
  rsi,
  stdev,
  vwma,
  mfi,
  stoch,
  tr,
  dirmov,
  adx,
  ao,
  highest,
  lowest,
  pivothigh,
  pivotlow,
  crossover,
  crossunder,
  valuewhen,
  barssince,
  fixnan,
  change,
  shift,
  shiftBool,
  toChartValues,
} as const;

export interface UserScriptContext {
  candles: readonly Candle[];
  length: number;
  time: Float64Array;
  open: Float64Array;
  high: Float64Array;
  low: Float64Array;
  close: Float64Array;
  volume: Float64Array;
  hl2: Float64Array;
  hlc3: Float64Array;
  ohlc4: Float64Array;
  params: Record<string, number | boolean | string>;
  ta: typeof USER_SCRIPT_PRIMITIVES;
  toChartPoints: (
    series: ArrayLike<number>,
    colors?: readonly string[]
  ) => PlotSeriesPoint[];
}

export interface UserScriptError {
  phase: 'compile' | 'security' | 'runtime' | 'validation';
  message: string;
  line?: number;
  column?: number;
}

export type CompiledUserScriptFn = (
  ctx: UserScriptContext,
  params: Record<string, number | boolean | string>
) => unknown;

export type CompileUserScriptResult =
  | {
      ok: true;
      compiledCode: string;
      execute: CompiledUserScriptFn;
    }
  | {
      ok: false;
      errors: UserScriptError[];
    };

export type RunUserScriptResult =
  | {
      ok: true;
      result: IndicatorResult;
    }
  | {
      ok: false;
      errors: UserScriptError[];
    };

const MAX_SCRIPT_CODE_LENGTH = 100_000;
const MAX_SCRIPT_CANDLES = 50_000;
const MAX_PLOTS_PER_SCRIPT = 32;

const ALLOWED_PLOT_STYLES: ReadonlySet<PlotSeriesStyle> = new Set([
  'line',
  'histogram',
  'columns',
  'circles',
  'area',
  'hline',
]);

const BLOCKED_IDENTIFIERS_RE =
  /\b(eval|Function|globalThis|window|document|self|fetch|XMLHttpRequest|WebSocket|Worker|importScripts|localStorage|sessionStorage|indexedDB|process|require|module|exports|__dirname|__filename|constructor)\b/;

const DYNAMIC_IMPORT_RE = /\bimport\s*\(/;
const RUNTIME_IMPORT_STMT_RE = /(^|;|\n)\s*import\s+(?!type\b)/m;

const SHADOWED_GLOBALS = [
  'window',
  'document',
  'globalThis',
  'self',
  'fetch',
  'XMLHttpRequest',
  'WebSocket',
  'Worker',
  'importScripts',
  'localStorage',
  'sessionStorage',
  'indexedDB',
  'process',
  'require',
  'module',
  'exports',
  'Function',
] as const;

const PRIMITIVE_KEYS = Object.keys(USER_SCRIPT_PRIMITIVES) as Array<
  keyof typeof USER_SCRIPT_PRIMITIVES
>;

function stripCommentsAndStringsForSecurityScan(source: string): string {
  // Replace block comments, line comments, and string literals with whitespace
  // so identifiers inside comments/labels do not trigger false positives.
  return source
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\n]*/g, ' ')
    .replace(/'(?:\\.|[^'\\])*'/g, "''")
    .replace(/"(?:\\.|[^"\\])*"/g, '""');
}

function preprocessUserScriptExports(code: string): string {
  return code
    .replace(/\bexport\s+default\s+function\s+([A-Za-z_$][\w$]*)?/g, (_m, name) =>
      name ? `const compute = function ${name}` : 'const compute = function'
    )
    .replace(/\bexport\s+(?=(async\s+)?function\b|const\b|let\b|var\b|class\b)/g, '')
    .replace(/\bexport\s+(?=(type|interface|enum)\b)/g, '');
}

function buildContext(
  candles: readonly Candle[],
  params: Record<string, number | boolean | string>
): UserScriptContext {
  const n = candles.length;
  const time = new Float64Array(n);
  const open = new Float64Array(n);
  const high = new Float64Array(n);
  const low = new Float64Array(n);
  const close = new Float64Array(n);
  const volume = new Float64Array(n);
  const hl2 = new Float64Array(n);
  const hlc3 = new Float64Array(n);
  const ohlc4 = new Float64Array(n);

  for (let i = 0; i < n; i += 1) {
    const c = candles[i]!;
    time[i] = c.time;
    open[i] = c.open;
    high[i] = c.high;
    low[i] = c.low;
    close[i] = c.close;
    volume[i] = c.volume;
    hl2[i] = (c.high + c.low) / 2;
    hlc3[i] = (c.high + c.low + c.close) / 3;
    ohlc4[i] = (c.open + c.high + c.low + c.close) / 4;
  }

  return {
    candles,
    length: n,
    time,
    open,
    high,
    low,
    close,
    volume,
    hl2,
    hlc3,
    ohlc4,
    params,
    ta: USER_SCRIPT_PRIMITIVES,
    toChartPoints: (series: ArrayLike<number>, colors?: readonly string[]) => {
      const len = Math.min(series.length, n);
      const pts = new Array<PlotSeriesPoint>(len);
      for (let i = 0; i < len; i += 1) {
        const raw = series[i]!;
        const val = Number.isFinite(raw) ? raw : null;
        const point: PlotSeriesPoint = {
          time: candles[i]!.time,
          value: val,
        };
        const col = colors?.[i];
        if (val !== null && typeof col === 'string' && col.length > 0) {
          point.color = col;
        }
        pts[i] = point;
      }
      return pts;
    },
  };
}

function validateAndNormalizeResult(
  raw: unknown,
  indicatorId: string,
  defaultPane: IndicatorPaneTarget,
  computeTimeMs: number
): IndicatorResult {
  if (!raw || typeof raw !== 'object') {
    throw new Error(
      'UserScript must return an object containing a "plots" array.'
    );
  }

  const candidate = raw as Record<string, unknown>;
  if (!Array.isArray(candidate.plots)) {
    throw new Error('UserScript return value must include a "plots" array.');
  }
  if (candidate.plots.length > MAX_PLOTS_PER_SCRIPT) {
    throw new Error(`Too many plots (${candidate.plots.length} > ${MAX_PLOTS_PER_SCRIPT}).`);
  }

  const plots: PlotSeriesOutput[] = candidate.plots.map((rawPlot, idx) => {
    if (!rawPlot || typeof rawPlot !== 'object') {
      throw new Error(`Plot at index ${idx} must be an object.`);
    }
    const p = rawPlot as Record<string, unknown>;
    const id = typeof p.id === 'string' && p.id.trim().length > 0 ? p.id : `plot_${idx}`;
    const title =
      typeof p.title === 'string' && p.title.trim().length > 0 ? p.title : id;
    const style = p.style as PlotSeriesStyle;
    if (!ALLOWED_PLOT_STYLES.has(style)) {
      throw new Error(
        `Plot "${id}" has invalid style "${String(p.style)}". Expected one of line, histogram, columns, circles, area, hline.`
      );
    }
    const color =
      typeof p.color === 'string' && p.color.trim().length > 0 ? p.color : '#2962FF';

    if (!Array.isArray(p.data)) {
      throw new Error(`Plot "${id}" must provide a "data" array.`);
    }

    const data: PlotSeriesPoint[] = p.data.map((rawPt, ptIdx) => {
      if (!rawPt || typeof rawPt !== 'object') {
        throw new Error(`Plot "${id}" point at index ${ptIdx} must be an object.`);
      }
      const pt = rawPt as Record<string, unknown>;
      if (typeof pt.time !== 'number' || !Number.isFinite(pt.time)) {
        throw new Error(
          `Plot "${id}" point at index ${ptIdx} has invalid time: ${String(pt.time)}.`
        );
      }
      let value: number | null;
      if (pt.value === null || pt.value === undefined) {
        value = null;
      } else if (typeof pt.value === 'number') {
        value = Number.isFinite(pt.value) ? pt.value : null;
      } else {
        throw new Error(
          `Plot "${id}" point at index ${ptIdx} has non-numeric value.`
        );
      }

      const normalizedPt: PlotSeriesPoint = { time: pt.time, value };
      if (typeof pt.color === 'string' && pt.color.length > 0) {
        normalizedPt.color = pt.color;
      }
      return normalizedPt;
    });

    const outPlot: PlotSeriesOutput = {
      id,
      title,
      style,
      color,
      data,
    };
    if (typeof p.lineWidth === 'number' && Number.isFinite(p.lineWidth)) {
      outPlot.lineWidth = p.lineWidth;
    }
    if (
      p.lineStyle === 'solid' ||
      p.lineStyle === 'dashed' ||
      p.lineStyle === 'dotted'
    ) {
      outPlot.lineStyle = p.lineStyle;
    }
    if (
      p.display === 'pane' ||
      p.display === 'data-window' ||
      p.display === 'all' ||
      p.display === 'none'
    ) {
      outPlot.display = p.display;
    }
    if (typeof p.legendLabel === 'string') {
      outPlot.legendLabel = p.legendLabel;
    }
    if (typeof p.constantValue === 'number' && Number.isFinite(p.constantValue)) {
      outPlot.constantValue = p.constantValue;
    }
    if (p.forceOverlay === true) {
      outPlot.forceOverlay = true;
    }
    return outPlot;
  });

  const markers: MarkerSignal[] = [];
  if (candidate.markers !== undefined) {
    if (!Array.isArray(candidate.markers)) {
      throw new Error('UserScript "markers" field must be an array when provided.');
    }
    for (const m of candidate.markers) {
      if (!m || typeof m !== 'object') {
        throw new Error('Each marker entry must be an object.');
      }
      const mk = m as Record<string, unknown>;
      if (typeof mk.time !== 'number' || !Number.isFinite(mk.time)) {
        throw new Error('Marker requires finite numeric "time".');
      }
      markers.push(mk as unknown as MarkerSignal);
    }
  }

  const divergences: DivergenceSegment[] = [];
  if (candidate.divergences !== undefined) {
    if (!Array.isArray(candidate.divergences)) {
      throw new Error(
        'UserScript "divergences" field must be an array when provided.'
      );
    }
    for (const d of candidate.divergences) {
      if (!d || typeof d !== 'object') {
        throw new Error('Each divergence entry must be an object.');
      }
      divergences.push(d as DivergenceSegment);
    }
  }

  let candleColors: CandleColorOverride[] | undefined;
  if (candidate.candleColors !== undefined) {
    if (!Array.isArray(candidate.candleColors)) {
      throw new Error(
        'UserScript "candleColors" field must be an array when provided.'
      );
    }
    candleColors = candidate.candleColors as CandleColorOverride[];
  }

  let table: IndicatorTableOverlay | undefined;
  if (candidate.table !== undefined && candidate.table !== null) {
    if (typeof candidate.table !== 'object' || Array.isArray(candidate.table)) {
      throw new Error('UserScript "table" field must be an object when provided.');
    }
    const rawTbl = candidate.table as Record<string, unknown>;
    if (!Array.isArray(rawTbl.rows)) {
      throw new Error('UserScript "table.rows" must be a 2D array of cells.');
    }
    const rows: IndicatorTableCell[][] = rawTbl.rows.map((rawRow) => {
      if (!Array.isArray(rawRow)) return [];
      return rawRow.map((rawCell): IndicatorTableCell => {
        if (!rawCell || typeof rawCell !== 'object') {
          return { text: String(rawCell ?? '') };
        }
        const c = rawCell as Record<string, unknown>;
        const cell: IndicatorTableCell = {
          text: typeof c.text === 'string' ? c.text : String(c.text ?? ''),
        };
        if (typeof c.textColor === 'string' && c.textColor.length > 0) {
          cell.textColor = c.textColor;
        }
        if (typeof c.bgColor === 'string' && c.bgColor.length > 0) {
          cell.bgColor = c.bgColor;
        }
        if (typeof c.tooltip === 'string' && c.tooltip.length > 0) {
          cell.tooltip = c.tooltip;
        }
        if (c.align === 'left' || c.align === 'center' || c.align === 'right') {
          cell.align = c.align;
        }
        if (c.bold === true) {
          cell.bold = true;
        }
        return cell;
      });
    });
    const position =
      rawTbl.position === 'top-right' ||
      rawTbl.position === 'bottom-right' ||
      rawTbl.position === 'top-left' ||
      rawTbl.position === 'bottom-left'
        ? rawTbl.position
        : 'top-right';
    table = {
      position,
      forceOverlay: rawTbl.forceOverlay !== false,
      rows,
    };
  }

  let signals: Record<string, boolean[]> | undefined;
  if (candidate.signals !== undefined) {
    if (!candidate.signals || typeof candidate.signals !== 'object' || Array.isArray(candidate.signals)) {
      throw new Error('UserScript "signals" must be a dictionary of boolean arrays.');
    }
    signals = {};
    for (const [k, arr] of Object.entries(candidate.signals)) {
      if (!Array.isArray(arr)) {
        throw new Error(`Signal "${k}" must be an array of booleans.`);
      }
      signals[k] = arr.map((v) => Boolean(v));
    }
  }

  let legendValues: Record<string, number | string | null> | undefined;
  if (
    candidate.legendValues !== undefined &&
    candidate.legendValues !== null &&
    typeof candidate.legendValues === 'object'
  ) {
    legendValues = {};
    for (const [k, v] of Object.entries(candidate.legendValues as Record<string, unknown>)) {
      if (typeof v === 'number') {
        legendValues[k] = Number.isFinite(v) ? v : null;
      } else if (typeof v === 'string' || v === null) {
        legendValues[k] = v;
      }
    }
  }

  const pane: IndicatorPaneTarget =
    candidate.pane === 'overlay' || candidate.pane === 'separate'
      ? candidate.pane
      : defaultPane;

  return {
    indicatorId,
    pane,
    plots,
    markers,
    divergences,
    ...(candleColors ? { candleColors } : {}),
    ...(table ? { table } : {}),
    ...(legendValues ? { legendValues } : {}),
    ...(signals ? { signals } : {}),
    computeTimeMs,
  };
}

const COMPILE_CACHE = new Map<string, CompileUserScriptResult>();
const MAX_COMPILE_CACHE_ENTRIES = 64;

/**
 * Compiles and validates a TypeScript `UserScript` using Sucrase + isolated Function scope.
 */
export function compileUserScript(
  script: Pick<UserScript, 'id' | 'name' | 'pane' | 'code' | 'inputs'>
): CompileUserScriptResult {
  const code = typeof script.code === 'string' ? script.code : '';
  const cached = COMPILE_CACHE.get(code);
  if (cached) {
    return cached;
  }
  if (code.trim().length === 0) {
    return {
      ok: false,
      errors: [{ phase: 'compile', message: 'Script code cannot be empty.' }],
    };
  }
  if (code.length > MAX_SCRIPT_CODE_LENGTH) {
    return {
      ok: false,
      errors: [
        {
          phase: 'security',
          message: `Script code exceeds maximum allowed size (${MAX_SCRIPT_CODE_LENGTH} characters).`,
        },
      ],
    };
  }

  const strippedForScan = stripCommentsAndStringsForSecurityScan(code);
  const blockedMatch = BLOCKED_IDENTIFIERS_RE.exec(strippedForScan);
  if (blockedMatch) {
    return {
      ok: false,
      errors: [
        {
          phase: 'security',
          message: `Disallowed identifier "${blockedMatch[1]}" in UserScript sandbox.`,
        },
      ],
    };
  }
  if (DYNAMIC_IMPORT_RE.test(strippedForScan) || RUNTIME_IMPORT_STMT_RE.test(strippedForScan)) {
    return {
      ok: false,
      errors: [
        {
          phase: 'security',
          message: 'Runtime module imports are disallowed inside UserScripts.',
        },
      ],
    };
  }

  const normalizedSource = preprocessUserScriptExports(code);
  let compiledCode: string;
  try {
    compiledCode = sucraseTransform(normalizedSource, {
      transforms: ['typescript'],
      disableESTransforms: true,
    }).code;
  } catch (err) {
    const loc =
      err && typeof err === 'object' && 'loc' in err
        ? (err as { loc?: { line?: number; column?: number } }).loc
        : undefined;
    return {
      ok: false,
      errors: [
        {
          phase: 'compile',
          message: err instanceof Error ? err.message : 'TypeScript compilation error',
          ...(loc?.line !== undefined ? { line: loc.line } : {}),
          ...(loc?.column !== undefined ? { column: loc.column } : {}),
        },
      ],
    };
  }

  const wrappedBody = [
    '"use strict";',
    compiledCode,
    'if (typeof compute === "function") {',
    '  return compute(ctx, params);',
    '}',
    'return undefined;',
  ].join('\n');

  let compiledFn: (...args: unknown[]) => unknown;
  try {
    compiledFn = new Function(
      'ctx',
      'params',
      'ta',
      ...PRIMITIVE_KEYS,
      ...SHADOWED_GLOBALS,
      wrappedBody
    ) as (...args: unknown[]) => unknown;
  } catch (err) {
    return {
      ok: false,
      errors: [
        {
          phase: 'compile',
          message: err instanceof Error ? err.message : 'JavaScript syntax error',
        },
      ],
    };
  }

  const primitiveValues = PRIMITIVE_KEYS.map((k) => USER_SCRIPT_PRIMITIVES[k]);
  const undefinedGlobals = SHADOWED_GLOBALS.map(() => undefined);

  const compileOk: CompileUserScriptResult = {
    ok: true,
    compiledCode,
    execute: (ctx, params) =>
      compiledFn(ctx, params, USER_SCRIPT_PRIMITIVES, ...primitiveValues, ...undefinedGlobals),
  };
  if (COMPILE_CACHE.size >= MAX_COMPILE_CACHE_ENTRIES) {
    const oldestKey = COMPILE_CACHE.keys().next().value;
    if (oldestKey !== undefined) COMPILE_CACHE.delete(oldestKey);
  }
  COMPILE_CACHE.set(code, compileOk);
  return compileOk;
}

/**
 * Compiles (if valid) and executes a `UserScript` against OHLCV candles, returning
 * either a validated `IndicatorResult` or structured errors for the in-app script console.
 */
export function runUserScript(
  script: UserScript,
  candles: readonly Candle[],
  params: Record<string, number | boolean | string> = {},
  instanceId?: string
): RunUserScriptResult {
  if (candles.length > MAX_SCRIPT_CANDLES) {
    return {
      ok: false,
      errors: [
        {
          phase: 'security',
          message: `Candle count (${candles.length}) exceeds UserScript limit (${MAX_SCRIPT_CANDLES}).`,
        },
      ],
    };
  }

  const compiled = compileUserScript(script);
  if (!compiled.ok) {
    return compiled;
  }

  const definition = userScriptToDefinition(script);
  const resolvedParams = resolveIndicatorParams(definition, params);
  const ctx = buildContext(candles, resolvedParams);

  const startedAt = nowMs();
  let rawOutput: unknown;
  try {
    rawOutput = compiled.execute(ctx, resolvedParams);
  } catch (err) {
    return {
      ok: false,
      errors: [
        {
          phase: 'runtime',
          message: err instanceof Error ? err.message : String(err),
        },
      ],
    };
  }

  if (rawOutput === undefined) {
    return {
      ok: false,
      errors: [
        {
          phase: 'validation',
          message:
            'UserScript did not return a result. Define `function compute(ctx, params)` or return `{ plots: [...] }`.',
        },
      ],
    };
  }

  const elapsed = Math.round((nowMs() - startedAt) * 1000) / 1000;
  try {
    const normalized = validateAndNormalizeResult(
      rawOutput,
      script.id,
      script.pane,
      elapsed
    );
    return {
      ok: true,
      result: {
        ...normalized,
        ...(instanceId ? { instanceId } : {}),
      },
    };
  } catch (err) {
    return {
      ok: false,
      errors: [
        {
          phase: 'validation',
          message: err instanceof Error ? err.message : String(err),
        },
      ],
    };
  }
}

export function userScriptToDefinition(script: UserScript): IndicatorDefinition {
  return {
    id: script.id,
    name: script.name,
    shortName: script.name,
    ...(script.description ? { description: script.description } : {}),
    pane: script.pane,
    isBuiltIn: false,
    inputs: script.inputs,
  };
}

export function createDefaultUserScriptTemplate(
  id = 'custom-ema-cross',
  now = Date.now()
): UserScript {
  const inputs: IndicatorInputSchema[] = [
    {
      key: 'fastLen',
      label: 'Fast EMA',
      type: 'number',
      defaultValue: 9,
      min: 1,
      max: 200,
      step: 1,
    },
    {
      key: 'slowLen',
      label: 'Slow EMA',
      type: 'number',
      defaultValue: 21,
      min: 2,
      max: 400,
      step: 1,
    },
  ];

  const code = `export function compute(ctx: UserScriptContext, params: Record<string, number | boolean | string>) {
  const fastLen = Number(params.fastLen ?? 9);
  const slowLen = Number(params.slowLen ?? 21);

  const fast = ema(ctx.close, fastLen);
  const slow = ema(ctx.close, slowLen);
  const bullCross = crossover(fast, slow);
  const bearCross = crossunder(fast, slow);

  return {
    pane: 'overlay' as const,
    plots: [
      {
        id: 'fast',
        title: \`EMA \${fastLen}\`,
        style: 'line' as const,
        color: '#2962FF',
        lineWidth: 2,
        data: ctx.toChartPoints(fast),
      },
      {
        id: 'slow',
        title: \`EMA \${slowLen}\`,
        style: 'line' as const,
        color: '#FF9800',
        lineWidth: 2,
        data: ctx.toChartPoints(slow),
      },
    ],
    signals: {
      bullCross,
      bearCross,
    },
  };
}`;

  return {
    id,
    name: 'EMA Cross (Custom)',
    description: 'Sample custom TypeScript indicator using CandleTracker Quant primitives.',
    pane: 'overlay',
    code,
    inputs,
    enabled: true,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };
}
