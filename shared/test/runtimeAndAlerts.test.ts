import { describe, expect, it } from 'vitest';
import type { AlertRule, Candle, UserScript } from '../src/types.js';
import {
  compileUserScript,
  createDefaultUserScriptTemplate,
  evaluateAlertRules,
  makeAlertDeduplicationKey,
  runUserScript,
} from '../src/quant/index.js';

function makeCandles(closes: number[]): Candle[] {
  return closes.map((close, idx) => ({
    time: 1700000000 + idx * 3600,
    open: idx === 0 ? close : closes[idx - 1]!,
    high: close + 2,
    low: close - 2,
    close,
    volume: 100,
  }));
}

describe('shared/quant/userScriptRuntime', () => {
  it('compiles and runs valid TypeScript UserScripts with safe quant primitives', () => {
    const template = createDefaultUserScriptTemplate();
    const candles = makeCandles(Array.from({ length: 40 }, (_, i) => 100 + i));

    const compiled = compileUserScript(template);
    expect(compiled.ok).toBe(true);

    const run = runUserScript(template, candles, { fastLen: 5, slowLen: 12 });
    expect(run.ok).toBe(true);
    if (!run.ok) return;

    expect(run.result.indicatorId).toBe(template.id);
    expect(run.result.pane).toBe('overlay');
    expect(run.result.plots).toHaveLength(2);
    expect(run.result.plots[0]!.data).toHaveLength(40);
    // Warmup points must be null, never NaN
    expect(run.result.plots[0]!.data[0]!.value).toBeNull();
    expect(run.result.plots[0]!.data[10]!.value).not.toBeNull();
  });

  it('captures TypeScript compile errors, sandbox violations, runtime throws, and invalid shapes cleanly', () => {
    const candles = makeCandles([100, 101, 102, 103, 104]);
    const base: UserScript = {
      id: 'bad-script',
      name: 'Bad Script',
      pane: 'separate',
      code: '',
      inputs: [],
      enabled: true,
      createdAt: 1,
      updatedAt: 1,
      deletedAt: null,
    };

    // 1. TS syntax error
    const syntaxErr = runUserScript(
      { ...base, code: 'export function compute(ctx) { const x: number = ; }' },
      candles
    );
    expect(syntaxErr.ok).toBe(false);
    if (!syntaxErr.ok) {
      expect(syntaxErr.errors[0]!.phase).toBe('compile');
    }

    // 2. Security sandbox violation (fetch / window / process)
    for (const unsafeCode of [
      'export function compute(ctx) { return fetch("https://evil.test"); }',
      'export function compute(ctx) { return window.location; }',
      'export function compute(ctx) { return process.env; }',
      'import fs from "node:fs"; export function compute() { return { plots: [] }; }',
    ]) {
      const secErr = runUserScript({ ...base, code: unsafeCode }, candles);
      expect(secErr.ok).toBe(false);
      if (!secErr.ok) {
        expect(secErr.errors[0]!.phase).toBe('security');
      }
    }

    // 3. Runtime error
    const runtimeErr = runUserScript(
      {
        ...base,
        code: 'export function compute() { throw new Error("boom inside script"); }',
      },
      candles
    );
    expect(runtimeErr.ok).toBe(false);
    if (!runtimeErr.ok) {
      expect(runtimeErr.errors[0]!.phase).toBe('runtime');
      expect(runtimeErr.errors[0]!.message).toContain('boom inside script');
    }

    // 4. Invalid return shape
    const shapeErr = runUserScript(
      { ...base, code: 'export function compute() { return { wrong: 123 }; }' },
      candles
    );
    expect(shapeErr.ok).toBe(false);
    if (!shapeErr.ok) {
      expect(shapeErr.errors[0]!.phase).toBe('validation');
    }
  });

  it('preserves forceOverlay plots and validates Pine-style HUD table overlays', () => {
    const candles = makeCandles([100, 102, 104, 103, 105]);
    const script: UserScript = {
      id: 'overlay-table-script',
      name: 'Overlay + Table',
      pane: 'separate',
      code: `export function compute(ctx) {
        return {
          pane: 'separate',
          plots: [
            { id: 'hist', title: 'Hist', style: 'columns', color: '#00ff00', data: ctx.toChartPoints(ctx.close) },
            { id: 'dyn', title: 'Dynamic Trend', style: 'line', color: '#00ff00', lineWidth: 2, forceOverlay: true, data: ctx.toChartPoints(ctx.close) },
          ],
          table: {
            position: 'top-right',
            forceOverlay: true,
            rows: [
              [{ text: '' }, { text: 'Average Wave', tooltip: 'Avg tooltip' }],
              [{ text: 'Dominance' }, { text: 'Bullish +1.5x', textColor: '#00FF00', bold: true }],
            ],
          },
        };
      }`,
      inputs: [],
      enabled: true,
      createdAt: 1,
      updatedAt: 1,
      deletedAt: null,
    };
    const res = runUserScript(script, candles);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.result.plots[0]!.forceOverlay).toBeUndefined();
      expect(res.result.plots[1]!.forceOverlay).toBe(true);
      expect(res.result.table?.position).toBe('top-right');
      expect(res.result.table?.forceOverlay).toBe(true);
      expect(res.result.table?.rows).toHaveLength(2);
      expect(res.result.table?.rows[1]![1]!.textColor).toBe('#00FF00');
    }
  });
});

describe('shared/quant/alertEvaluator', () => {
  it('evaluates price crosses, indicator signals, custom scripts, and deduplicates by (ruleId, candleTime)', () => {
    const candles = makeCandles([100, 101, 102, 106, 98]);

    const customScript: UserScript = {
      id: 'custom-signal-script',
      name: 'Close > 105',
      pane: 'separate',
      code: `export function compute(ctx) {
        const sig = ctx.candles.map((c) => c.close > 105);
        return {
          plots: [{ id: 'c', title: 'Close', style: 'line', color: '#fff', data: ctx.toChartPoints(ctx.close) }],
          signals: { above105: sig },
        };
      }`,
      inputs: [],
      enabled: true,
      createdAt: 1,
      updatedAt: 1,
      deletedAt: null,
    };

    const rules: AlertRule[] = [
      {
        id: 'rule-above',
        name: 'Cross Above 105',
        symbol: 'BTCUSDT',
        timeframe: '1h',
        condition: 'price_cross_above',
        targetPrice: 105,
        enabled: true,
        soundEnabled: true,
        createdAt: 1,
        updatedAt: 1,
        deletedAt: null,
      },
      {
        id: 'rule-below',
        name: 'Cross Below 100',
        symbol: 'BTCUSDT',
        timeframe: '1h',
        condition: 'price_cross_below',
        targetPrice: 100,
        enabled: true,
        soundEnabled: true,
        createdAt: 1,
        updatedAt: 1,
        deletedAt: null,
      },
      {
        id: 'rule-custom',
        name: 'Custom > 105',
        symbol: 'BTCUSDT',
        timeframe: '1h',
        condition: 'custom_indicator',
        indicatorId: 'custom-signal-script',
        indicatorParams: { signalKey: 'above105' },
        enabled: true,
        soundEnabled: false,
        createdAt: 1,
        updatedAt: 1,
        deletedAt: null,
      },
      {
        id: 'rule-disabled',
        name: 'Disabled Rule',
        symbol: 'BTCUSDT',
        timeframe: '1h',
        condition: 'price_cross_above',
        targetPrice: 100,
        enabled: false,
        soundEnabled: false,
        createdAt: 1,
        updatedAt: 1,
        deletedAt: null,
      },
    ];

    // Evaluate at bar 3 (close 106 -> crosses above 105 and triggers custom > 105)
    const first = evaluateAlertRules({
      rules,
      candles,
      barIndex: 3,
      userScripts: [customScript],
      now: 10_000,
    });
    expect(first.errors).toHaveLength(0);
    expect(first.events.map((e) => e.alertId)).toEqual(['rule-above', 'rule-custom']);

    // Re-evaluating the same bar with alreadyTriggeredKeys must deduplicate completely
    const seen = new Set(first.triggeredKeys);
    expect(seen.has(makeAlertDeduplicationKey('rule-above', candles[3]!.time))).toBe(
      true
    );

    const duplicateRun = evaluateAlertRules({
      rules,
      candles,
      barIndex: 3,
      userScripts: [customScript],
      alreadyTriggeredKeys: seen,
      now: 10_500,
    });
    expect(duplicateRun.events).toHaveLength(0);

    // Evaluate at bar 4 (close 98 -> crosses below 100)
    const nextBar = evaluateAlertRules({
      rules,
      candles,
      barIndex: 4,
      userScripts: [customScript],
      alreadyTriggeredKeys: seen,
      now: 11_000,
    });
    expect(nextBar.events.map((e) => e.alertId)).toEqual(['rule-below']);
  });
});
