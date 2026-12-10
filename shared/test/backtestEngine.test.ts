import { describe, expect, it } from 'vitest';
import type { Candle, UserScript } from '../src/types.js';
import {
  computeBbwpSeries,
  createDefaultBotStrategy,
  DEFAULT_WEBHOOK_PAYLOAD_TEMPLATE,
  inferDefaultSignalKeys,
  renderWebhookTemplate,
  resampleCandlesToTimeframe,
  runStrategyBacktest,
  runStrategyOptimizationGrid,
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

  it('arms Break-Even stop after trigger move and protects runner with conservative intrabar ordering', () => {
    const candles = makeHourlyCandles([
      { o: 100, h: 100.5, l: 99.5, c: 100 }, // bar 0: signalLong -> enters bar 1 @ 100 (SL=98, TP=Runner)
      { o: 100, h: 100.8, l: 99.2, c: 100.5 }, // bar 1: open Long, below +1% BE trigger
      { o: 100.5, h: 101.6, l: 100.2, c: 101.2 }, // bar 2: high >= 101 -> arms BE @ ~100.12 for next bars
      { o: 101.2, h: 101.3, l: 99.0, c: 99.2 }, // bar 3: low <= BE -> exits at break_even instead of 98 SL
      { o: 99.2, h: 99.5, l: 99.0, c: 99.3 },
    ]);

    const script = makeCustomSignalScript([0], []);
    const strategy = createDefaultBotStrategy({
      indicatorId: script.id,
      longSignalKey: 'signalLong',
      shortSignalKey: 'signalShort',
      takeProfitPct: 0, // uncapped runner
      stopLossPct: 2,
      breakEvenTriggerPct: 1,
      commissionPct: 0.05,
      slippagePct: 0.02,
      initialCapital: 10_000,
      positionSizePct: 100,
      leverage: 1,
    });

    const res = runStrategyBacktest(candles, strategy, [script]);
    expect(res.trades).toHaveLength(1);
    expect(res.trades[0]!.exitReason).toBe('break_even');
    expect(res.metrics.beHits).toBe(1);
    expect(res.metrics.slHits).toBe(0);
    // Net PnL at break-even should be virtually zero (within ±$5 on $10k)
    expect(Math.abs(res.trades[0]!.netPnl)).toBeLessThan(5);

    // Conservative intrabar test: if SL (98) and BE trigger (101) BOTH touch on bar 1, SL fills first!
    const whipsawCandles = makeHourlyCandles([
      { o: 100, h: 100.5, l: 99.5, c: 100 },
      { o: 100, h: 102.0, l: 97.5, c: 101.0 }, // touches both SL 98 and BE trigger 101
      { o: 101, h: 102, l: 100, c: 101 },
    ]);
    const whipRes = runStrategyBacktest(whipsawCandles, strategy, [script]);
    expect(whipRes.trades[0]!.exitReason).toBe('stop_loss');
  });

  it('executes Partial TP + automatic Break-Even runner with exact capital conservation', () => {
    const candles = makeHourlyCandles([
      { o: 100, h: 100.2, l: 99.8, c: 100 }, // bar 0: signalLong
      { o: 100, h: 100.5, l: 99.5, c: 100.4 }, // bar 1: enters Long @ 100 (SL=98, TP=0, Partial 50% @ 101)
      { o: 100.4, h: 101.5, l: 100.3, c: 101.2 }, // bar 2: hits partial TP @ 101 -> closes 50% (+1%), moves SL to 100
      { o: 101.2, h: 103.0, l: 101.0, c: 102.5 }, // bar 3: runner rides higher
      { o: 102.5, h: 102.6, l: 99.0, c: 99.5 }, // bar 4: pulls back to BE @ 100 -> closes remaining 50% at 0%
      { o: 99.5, h: 99.8, l: 99.2, c: 99.5 },
    ]);

    const script = makeCustomSignalScript([0], []);
    const strategy = createDefaultBotStrategy({
      indicatorId: script.id,
      longSignalKey: 'signalLong',
      shortSignalKey: 'signalShort',
      takeProfitPct: 0,
      stopLossPct: 2,
      partialTpPct: 1,
      partialClosePct: 50,
      commissionPct: 0,
      slippagePct: 0,
      initialCapital: 10_000,
      positionSizePct: 100,
      leverage: 1,
    });

    const res = runStrategyBacktest(candles, strategy, [script]);
    expect(res.trades).toHaveLength(2);
    expect(res.trades[0]!.exitReason).toBe('partial_tp');
    expect(res.trades[0]!.netPnl).toBeCloseTo(50, 4); // 50% of $10,000 * +1% = +$50
    expect(res.trades[1]!.exitReason).toBe('break_even');
    expect(res.trades[1]!.netPnl).toBeCloseTo(0, 4);
    expect(res.metrics.partialTpHits).toBe(1);
    expect(res.metrics.beHits).toBe(1);
    expect(res.metrics.finalEquity).toBeCloseTo(10_050, 4);
  });

  it('applies SMA/ADX/AO confluence filters and evaluates multi-regime H1/H2 optimization grid', () => {
    // 65-bar steady downtrend (close < SMA 10, ADX > 15, AO < 0 after 34-bar warmup)
    const downCandles = makeHourlyCandles(
      Array.from({ length: 65 }, (_, i) => {
        const p = 250 - i * 1.5;
        return { o: p + 0.3, h: p + 1.0, l: p - 1.0, c: p };
      })
    );
    const script = makeCustomSignalScript([40], [45]);
    const filteredStrategy = createDefaultBotStrategy({
      indicatorId: script.id,
      longSignalKey: 'signalLong',
      shortSignalKey: 'signalShort',
      takeProfitPct: 5,
      stopLossPct: 5,
      commissionPct: 0,
      slippagePct: 0,
      filters: {
        smaEnabled: true,
        smaPeriod: 10,
        adxEnabled: true,
        adxPeriod: 14,
        minAdx: 15,
        aoEnabled: true,
      },
    });

    const filteredRes = runStrategyBacktest(downCandles, filteredStrategy, [script]);
    // Bar 20 Long MUST be blocked (close < SMA 10 and AO < 0), only bar 25 Short executes
    expect(filteredRes.trades).toHaveLength(1);
    expect(filteredRes.trades[0]!.side).toBe('short');

    // Run optimization grid on alternating sine wave candles with built-in ao-norm-adx
    const waveCandles = makeHourlyCandles(
      Array.from({ length: 120 }, (_, i) => {
        const base = 100 + Math.sin(i / 6) * 8 + i * 0.1;
        return { o: base, h: base + 1.2, l: base - 1.2, c: base + Math.cos(i / 6) * 0.5 };
      })
    );
    const baseAoStrategy = createDefaultBotStrategy({
      id: 'opt-test',
      indicatorId: 'ao-norm-adx',
      longSignalKey: 'changeToGreen',
      shortSignalKey: 'changeToRed',
      takeProfitPct: 1,
      stopLossPct: 1,
      positionSizePct: 10,
      leverage: 10,
    });

    const optRes = runStrategyOptimizationGrid(waveCandles, baseAoStrategy, []);
    expect(optRes.candidatesEvaluated).toBeGreaterThanOrEqual(40);
    expect(optRes.candidates.length).toBeGreaterThan(0);
    expect(optRes.candidates.some((c) => c.isCurrentConfig)).toBe(true);
    expect(optRes.splitTime).toBeGreaterThan(waveCandles[0]!.time);
    for (let i = 1; i < optRes.candidates.length; i += 1) {
      if (!optRes.candidates[i]!.isCurrentConfig) {
        expect(optRes.candidates[i - 1]!.score).toBeGreaterThanOrEqual(optRes.candidates[i]!.score);
      }
    }
  });

  it('enforces zero-lookahead MTF (4h) 3-state bias gating and custom profit-only exit signals', () => {
    // 24 hourly bars (aligned to 4h UTC boundaries: 1_700_006_400 % 14400 === 0)
    // Bucket 0 (bars 0..3): bullish 4h bar (close > 105) -> zoneLong = true (confirmed at bar 3!)
    // Bucket 1 (bars 4..7): neutral 4h bar (close = 102) -> gray (zoneLong=false, zoneShort=false)
    // Bucket 2 (bars 8..11): bearish 4h bar (close < 95) -> zoneShort = true (confirmed at bar 11!)
    // Bucket 3..5 (bars 12..23): steady continuation
    const alignedStart = Math.floor(1_700_000_000 / 14400) * 14400;
    const candles: Candle[] = Array.from({ length: 24 }, (_, i) => {
      const bucket = Math.floor(i / 4);
      const px = bucket === 0 ? 108 : bucket === 1 ? 102 : bucket === 2 ? 92 : bucket === 3 ? 115 : 110;
      return {
        time: alignedStart + i * 3600,
        open: px,
        high: px + 1,
        low: px - 1,
        close: px,
        volume: 500,
      };
    });

    const resampled = resampleCandlesToTimeframe(candles, '4h');
    expect(resampled.candles).toHaveLength(6);
    expect(resampled.closedAtBaseIdx[0]).toBe(3);
    expect(resampled.closedAtBaseIdx[1]).toBe(7);

    // Custom indicator emitting explicit 3-state zoneLong/zoneShort + entry & bearishDiv exit signals
    const mtfScript: UserScript = {
      id: 'test-mtf-zone-script',
      name: 'MTF Zone Script',
      pane: 'separate',
      inputs: [],
      code: `export function compute(ctx) {
  const n = ctx.length;
  const signalLong = new Array(n).fill(false);
  const signalShort = new Array(n).fill(false);
  const bearishDiv = new Array(n).fill(false);
  const zoneLong = new Array(n).fill(false);
  const zoneShort = new Array(n).fill(false);
  for (let i = 0; i < n; i++) {
    const c = ctx.close[i];
    if (c >= 105) zoneLong[i] = true;
    else if (c <= 95) zoneShort[i] = true;
  }
  // Base-timeframe entries: bar 1 (before 4h bucket 0 closes -> must be blocked!),
  // bar 4 (bucket 0 closed bullish -> allowed Long!),
  // bar 8 (bucket 1 closed gray -> Short must be blocked!),
  // bar 13 (bearishDiv fires while Long is in profit @ 115 vs entry 102 -> signal_exit!)
  if (n > 15) {
    signalLong[1] = true;
    signalLong[4] = true;
    signalShort[8] = true;
    bearishDiv[13] = true;
  }
  return {
    pane: 'separate',
    plots: [],
    signals: { signalLong, signalShort, bearishDiv, zoneLong, zoneShort },
  };
}`,
      enabled: true,
      createdAt: 1,
      updatedAt: 1,
      deletedAt: null,
    };

    const strategy = createDefaultBotStrategy({
      id: 'mtf-test-bot',
      indicatorId: mtfScript.id,
      timeframe: '1h',
      longSignalKey: 'signalLong',
      shortSignalKey: 'signalShort',
      longExitSignalKey: 'bearishDiv',
      exitSignalOnlyInProfit: true,
      takeProfitPct: 0,
      stopLossPct: 20,
      commissionPct: 0,
      slippagePct: 0,
      filters: {
        htfEnabled: true,
        htfTimeframe: '4h',
      },
    });

    const res = runStrategyBacktest(candles, strategy, [mtfScript]);
    // Bar 1 Long was blocked (zero look-ahead: 4h bucket 0 not closed yet).
    // Bar 4 Long entered at bar 5 open (102).
    // Bar 8 Short was blocked (4h bucket 1 closed gray).
    // Bar 13 bearishDiv closed the Long at bar 14 open (115) in profit with exitReason 'signal_exit'!
    expect(res.trades).toHaveLength(1);
    expect(res.trades[0]!.side).toBe('long');
    expect(res.trades[0]!.entryTime).toBe(candles[5]!.time);
    expect(res.trades[0]!.exitTime).toBe(candles[14]!.time);
    expect(res.trades[0]!.exitReason).toBe('signal_exit');
    expect(res.metrics.signalExitHits).toBe(1);

    // Sanity check BBWP series outputs valid 0..100 values after basis warmup
    const closes = Float64Array.from({ length: 40 }, (_, i) => 100 + Math.sin(i / 3) * (i > 20 ? 5 : 1));
    const bbwp = computeBbwpSeries(closes, 13, 252);
    expect(Number.isFinite(bbwp[35]!)).toBe(true);
    expect(bbwp[35]!).toBeGreaterThanOrEqual(0);
    expect(bbwp[35]!).toBeLessThanOrEqual(100);
  });

  it('opens parallel trades on overlapping Long & Short signals up to maxConcurrentPositions until each hits TP or SL', () => {
    // 10 bars:
    // Bar 1 fires Long -> opens Long #1 at bar 2 open (100), TP=110, SL=90
    // Bar 2 fires Short while Long #1 is still open -> opens Short #2 in parallel at bar 3 open (102), TP=91.8, SL=112.2
    // Bar 3 fires Long while #1 & #2 are open -> opens Long #3 in parallel at bar 4 open (101), TP=111.1, SL=90.9
    // Bar 5 jumps to high 113 -> Long #1 hits TP (110), Long #3 hits TP (111.1), Short #2 hits SL (112.2)!
    const candles = makeHourlyCandles([
      { o: 100, h: 101, l: 99, c: 100 },
      { o: 100, h: 101, l: 99, c: 100 },
      { o: 100, h: 102, l: 99, c: 102 },
      { o: 102, h: 103, l: 100, c: 101 },
      { o: 101, h: 103, l: 100, c: 102 },
      { o: 103, h: 113, l: 102, c: 112 },
      { o: 112, h: 113, l: 111, c: 112 },
    ]);

    const script = makeCustomSignalScript([1, 3], [2]);
    const strategy = createDefaultBotStrategy({
      id: 'parallel-10-10-test',
      indicatorId: script.id,
      longSignalKey: 'signalLong',
      shortSignalKey: 'signalShort',
      positionMode: 'pyramiding',
      maxConcurrentPositions: 10,
      takeProfitPct: 10,
      stopLossPct: 10,
      tpSlMode: 'price',
      positionSizePct: 10,
      leverage: 1,
      commissionPct: 0,
      slippagePct: 0,
    });

    const res = runStrategyBacktest(candles, strategy, [script]);
    expect(res.trades).toHaveLength(3);
    const longs = res.trades.filter((t) => t.side === 'long');
    const shorts = res.trades.filter((t) => t.side === 'short');
    expect(longs).toHaveLength(2);
    expect(shorts).toHaveLength(1);
    expect(longs.every((t) => t.exitReason === 'take_profit')).toBe(true);
    expect(shorts[0]!.exitReason).toBe('stop_loss');
    expect(res.metrics.tpHits).toBe(2);
    expect(res.metrics.slHits).toBe(1);
    expect(res.metrics.reverseHits).toBe(0);
  });

  it('supports htfMode not_opposite: blocks opposite HTF zone while allowing neutral/gray and aligned zones', () => {
    const alignedStart = Math.floor(1_700_000_000 / 14400) * 14400;
    // Bucket 0 (bars 0..3): close 108 -> 4h GREEN (+1)
    // Bucket 1 (bars 4..7): close 102 -> 4h GRAY (0)
    // Bucket 2 (bars 8..11): close 92 -> 4h RED (-1)
    // Bucket 3..4 (bars 12..19): close 100
    const candles: Candle[] = Array.from({ length: 20 }, (_, i) => {
      const bucket = Math.floor(i / 4);
      const px = bucket === 0 ? 108 : bucket === 1 ? 102 : bucket === 2 ? 92 : 100;
      return {
        time: alignedStart + i * 3600,
        open: px,
        high: px + 0.5,
        low: px - 0.5,
        close: px,
        volume: 500,
      };
    });

    const script: UserScript = {
      id: 'test-htf-not-opp',
      name: 'HTF Not Opposite Test',
      pane: 'separate',
      inputs: [],
      code: `export function compute(ctx) {
        const n = ctx.length;
        const signalLong = new Array(n).fill(false);
        const signalShort = new Array(n).fill(false);
        const zoneLong = new Array(n).fill(false);
        const zoneShort = new Array(n).fill(false);
        for (let i = 0; i < n; i++) {
          if (ctx.close[i] >= 105) zoneLong[i] = true;
          else if (ctx.close[i] <= 95) zoneShort[i] = true;
        }
        if (n > 15) {
          // Bar 4: bucket 0 closed GREEN -> Short MUST be blocked!
          signalShort[4] = true;
          // Bar 8: bucket 1 closed GRAY -> Short MUST be allowed (4h is NOT green)!
          signalShort[8] = true;
          // Bar 12: bucket 2 closed RED -> Long MUST be blocked (4h IS red)!
          signalLong[12] = true;
        }
        return { pane: 'separate', plots: [], signals: { signalLong, signalShort, zoneLong, zoneShort } };
      }`,
      enabled: true,
      createdAt: 1,
      updatedAt: 1,
      deletedAt: null,
    };

    const strategy = createDefaultBotStrategy({
      id: 'htf-not-opp-bot',
      indicatorId: script.id,
      timeframe: '1h',
      longSignalKey: 'signalLong',
      shortSignalKey: 'signalShort',
      positionMode: 'pyramiding',
      maxConcurrentPositions: 10,
      takeProfitPct: 50,
      stopLossPct: 50,
      positionSizePct: 20,
      leverage: 1,
      commissionPct: 0,
      slippagePct: 0,
      filters: {
        htfEnabled: true,
        htfTimeframe: '4h',
        htfMode: 'not_opposite',
      },
    });

    const res = runStrategyBacktest(candles, strategy, [script]);
    // Only bar 8 Short (executes at bar 9 open) should enter!
    expect(res.trades).toHaveLength(1);
    expect(res.trades[0]!.side).toBe('short');
    expect(res.trades[0]!.entryTime).toBe(candles[9]!.time);
  });
});
