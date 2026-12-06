import { describe, expect, it } from 'vitest';
import type { Candle, UserScript } from '../src/types.js';
import {
  createDefaultBotStrategy,
  DEFAULT_WEBHOOK_PAYLOAD_TEMPLATE,
  inferDefaultSignalKeys,
  renderWebhookTemplate,
  runStrategyBacktest,
} from '../src/quant/backtestEngine.js';

function makeCustomSignalScript(longBars: number[], shortBars: number[]): UserScript {
  const longSet = JSON.stringify(longBars);
  const shortSet = JSON.stringify(shortBars);
  return {
    id: 'test-signals-script',
    name: 'Test Signal Script',
    pane: 'separate',
    inputs: [],
    code: `export function compute(ctx) {
  const n = ctx.length;
  const longs = new Set(${longSet});
  const shorts = new Set(${shortSet});
  const signalLong = new Array(n).fill(false);
  const signalShort = new Array(n).fill(false);
  for (let i = 0; i < n; i++) {
    if (longs.has(i)) signalLong[i] = true;
    if (shorts.has(i)) signalShort[i] = true;
  }
  return {
    pane: 'separate',
    plots: [],
    signals: { signalLong, signalShort },
  };
}`,
    enabled: true,
    createdAt: 1,
    updatedAt: 1,
    deletedAt: null,
  };
}

function makeHourlyCandles(prices: Array<{ o: number; h: number; l: number; c: number }>): Candle[] {
  const start = 1_700_000_000;
  return prices.map((p, idx) => ({
    time: start + idx * 3600,
    open: p.o,
    high: p.h,
    low: p.l,
    close: p.c,
    volume: 1000,
  }));
}

describe('Backtest Engine (zero-lookahead TP/SL, Reverse, Warmup & Webhooks)', () => {
  it('executes Long +10% TP and Short -10% SL accurately with zero look-ahead', () => {
    const candles = makeHourlyCandles([
      { o: 100, h: 101, l: 99, c: 100 },  // bar 0: signalLong fires here -> enters bar 1 open (100)
      { o: 100, h: 104, l: 98, c: 103 },  // bar 1: open Long @ 100, TP=110, SL=90
      { o: 103, h: 111, l: 102, c: 109 }, // bar 2: high 111 >= 110 -> TP hit @ 110 (+10%)
      { o: 109, h: 110, l: 108, c: 109 }, // bar 3: signalShort fires here -> enters bar 4 open (110)
      { o: 110, h: 112, l: 107, c: 108 }, // bar 4: open Short @ 110, TP=99, SL=121
      { o: 108, h: 122, l: 107, c: 120 }, // bar 5: high 122 >= 121 -> SL hit @ 121 (-10%)
      { o: 120, h: 121, l: 119, c: 120 }, // bar 6
    ]);

    const script = makeCustomSignalScript([0], [3]);
    const strategy = createDefaultBotStrategy({
      id: 'bot-tp-sl',
      indicatorId: script.id,
      longSignalKey: 'signalLong',
      shortSignalKey: 'signalShort',
      positionMode: 'reverse_on_opposite',
      takeProfitPct: 10,
      stopLossPct: 10,
      initialCapital: 10_000,
      commissionPct: 0,
      slippagePct: 0,
    });

    const result = runStrategyBacktest(candles, strategy, [script]);
    expect(result.trades).toHaveLength(2);

    const t1 = result.trades[0]!;
    expect(t1.side).toBe('long');
    expect(t1.entryPrice).toBeCloseTo(100, 6);
    expect(t1.exitPrice).toBeCloseTo(110, 6);
    expect(t1.exitReason).toBe('take_profit');
    expect(t1.netPnl).toBeCloseTo(1000, 4);

    const t2 = result.trades[1]!;
    expect(t2.side).toBe('short');
    expect(t2.entryPrice).toBeCloseTo(110, 6);
    expect(t2.exitPrice).toBeCloseTo(121, 6);
    expect(t2.exitReason).toBe('stop_loss');
    expect(t2.netPnl).toBeCloseTo(-1100, 4);

    expect(result.metrics.finalEquity).toBeCloseTo(9900, 4);
    expect(result.metrics.tpHits).toBe(1);
    expect(result.metrics.slHits).toBe(1);
    expect(result.metrics.winRatePct).toBeCloseTo(50, 4);
  });

  it('reverses open position on opposite signal in reverse_on_opposite mode vs ignoring in ignore_while_open', () => {
    const candles = makeHourlyCandles([
      { o: 100, h: 101, l: 99, c: 100 },  // bar 0: Long signal
      { o: 100, h: 106, l: 99, c: 105 },  // bar 1: enters Long @ 100; Short signal fires here!
      { o: 105, h: 106, l: 94, c: 95 },   // bar 2: reverses @ open 105 -> opens Short @ 105 (TP=94.5) -> low=94 hits TP!
      { o: 95, h: 96, l: 94, c: 95 },     // bar 3
    ]);

    const script = makeCustomSignalScript([0], [1]);

    const reverseStrategy = createDefaultBotStrategy({
      indicatorId: script.id,
      longSignalKey: 'signalLong',
      shortSignalKey: 'signalShort',
      positionMode: 'reverse_on_opposite',
      takeProfitPct: 10,
      stopLossPct: 10,
      commissionPct: 0,
      slippagePct: 0,
    });
    const revRes = runStrategyBacktest(candles, reverseStrategy, [script]);
    expect(revRes.trades).toHaveLength(2);
    expect(revRes.trades[0]!.exitReason).toBe('signal_reverse');
    expect(revRes.trades[0]!.exitPrice).toBeCloseTo(105, 6);
    expect(revRes.trades[1]!.side).toBe('short');
    expect(revRes.trades[1]!.exitReason).toBe('take_profit');
    expect(revRes.metrics.reverseHits).toBe(1);

    const ignoreStrategy = createDefaultBotStrategy({
      ...reverseStrategy,
      positionMode: 'ignore_while_open',
    });
    const ignRes = runStrategyBacktest(candles, ignoreStrategy, [script]);
    expect(ignRes.trades).toHaveLength(1);
    expect(ignRes.trades[0]!.side).toBe('long');
    expect(ignRes.trades[0]!.exitReason).toBe('end_of_range');
  });

  it('applies conservative SL-first tie-breaker when a single bar hits both TP and SL', () => {
    const candles = makeHourlyCandles([
      { o: 100, h: 101, l: 99, c: 100 },  // bar 0: signalLong
      { o: 100, h: 115, l: 85, c: 105 },  // bar 1: hits BOTH TP (110) and SL (90)
      { o: 105, h: 106, l: 104, c: 105 },
    ]);

    const script = makeCustomSignalScript([0], []);
    const strategy = createDefaultBotStrategy({
      indicatorId: script.id,
      longSignalKey: 'signalLong',
      shortSignalKey: 'signalShort',
      takeProfitPct: 10,
      stopLossPct: 10,
      commissionPct: 0,
      slippagePct: 0,
    });
    const res = runStrategyBacktest(candles, strategy, [script]);
    expect(res.trades).toHaveLength(1);
    expect(res.trades[0]!.exitReason).toBe('stop_loss');
    expect(res.trades[0]!.exitPrice).toBeCloseTo(90, 6);
  });

  it('infers signal keys and renders webhook templates safely', () => {
    expect(inferDefaultSignalKeys(['changeToGreen', 'changeToRed', 'ao_crossUp'])).toEqual({
      longSignalKey: 'changeToGreen',
      shortSignalKey: 'changeToRed',
    });

    const rendered = renderWebhookTemplate(DEFAULT_WEBHOOK_PAYLOAD_TEMPLATE, {
      botName: 'Cluster Bot',
      action: 'OPEN_LONG',
      side: 'long',
      symbol: 'BTCUSDT',
      timeframe: '1h',
      price: 65000,
      tpPrice: 71500,
      slPrice: 58500,
      quantity: 0.15,
      reason: 'signalLong',
      timestamp: '2026-12-06T12:00:00.000Z',
    });
    const parsed = JSON.parse(rendered) as Record<string, string>;
    expect(parsed.action).toBe('OPEN_LONG');
    expect(parsed.symbol).toBe('BTCUSDT');
    expect(parsed.takeProfit).toBe('71500');
    expect(parsed.stopLoss).toBe('58500');
  });
});
