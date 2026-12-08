import { describe, expect, it } from 'vitest';
import type { Candle } from '../src/types.js';
import {
  FOUR_HOURS_SEC,
  TWO_WEEKS_SEC,
  UTC_MONDAY_OFFSET_SEC,
  aggregateCandles,
  coalesceCandlesByTimeframe,
  getAggregationBucketTime,
  isSameTimeframePeriod,
  mergeCandles,
  mergeLiveCandle,
  normalizeTimestampToUtcSeconds,
  sanitizeCandles,
  validateCandleIntegrity,
} from '../src/market.js';

describe('shared/market OHLCV normalization and deterministic aggregation', () => {
  it('normalizes ms/sec timestamps, filters invalid bars, deduplicates keeping latest, and enforces OHLC invariants', () => {
    const raw = [
      // Out-of-order later candle (in seconds) with inverted high/low that must be corrected
      { time: 1700003600, open: 100, high: 95, low: 105, close: 102, volume: -10 },
      // Earlier candle in milliseconds
      { time: 1700000000_000, open: 90, high: 98, low: 89, close: 95, volume: null },
      // Duplicate at 1700000000 in seconds (more recent update must win)
      { time: 1700000000, open: 91, high: 99, low: 88, close: 97, volume: 250 },
      // Invalid candles to filter out
      { time: 1700007200, open: Number.NaN, high: 100, low: 90, close: 95, volume: 10 },
      { time: 1700010800, open: 100, high: Number.POSITIVE_INFINITY, low: 90, close: 95, volume: 10 },
      { time: 1700014400, open: 100, high: 105, low: 0, close: 102, volume: 10 },
      { time: 1700018000, open: 100, high: 105, low: 95, close: -5, volume: 10 },
      { time: 1700021600, open: 100, high: 105, low: 95, close: 102, volume: Number.NaN },
      null,
      undefined,
    ];

    const sanitized = sanitizeCandles(raw);
    expect(sanitized).toEqual<Candle[]>([
      {
        time: 1700000000,
        open: 91,
        high: 99,
        low: 88,
        close: 97,
        volume: 250,
      },
      {
        time: 1700003600,
        open: 100,
        high: 105,
        low: 95,
        close: 102,
        volume: 0,
      },
    ]);

    expect(validateCandleIntegrity(sanitized)).toEqual({
      valid: true,
      count: 2,
      errors: [],
    });
  });

  it('supports negative pre-1970 UTC seconds timestamps without treating them as invalid', () => {
    expect(normalizeTimestampToUtcSeconds(-97009200)).toBe(-97009200);
    expect(normalizeTimestampToUtcSeconds(1795546800999)).toBe(1795546800);

    const sanitized = sanitizeCandles([
      { time: -97009200, open: 85, high: 86, low: 84, close: 85.5, volume: 1000 },
      { time: 0, open: 92, high: 93, low: 91, close: 92.5, volume: 2000 },
    ]);
    expect(sanitized).toHaveLength(2);
    expect(validateCandleIntegrity(sanitized).valid).toBe(true);
  });

  it('merges existing and incoming candles in strict chronological order without duplicates', () => {
    const existing: Candle[] = [
      { time: 1700000000, open: 100, high: 105, low: 99, close: 103, volume: 10 },
      { time: 1700003600, open: 103, high: 106, low: 101, close: 104, volume: 15 },
    ];
    const incoming: Candle[] = [
      // Update existing bar
      { time: 1700003600, open: 103, high: 108, low: 101, close: 107, volume: 22 },
      // Append new bar
      { time: 1700007200, open: 107, high: 110, low: 106, close: 109, volume: 8 },
    ];

    const merged = mergeCandles(existing, incoming);
    expect(merged).toEqual([
      { time: 1700000000, open: 100, high: 105, low: 99, close: 103, volume: 10 },
      { time: 1700003600, open: 103, high: 108, low: 101, close: 107, volume: 22 },
      { time: 1700007200, open: 107, high: 110, low: 106, close: 109, volume: 8 },
    ]);
    expect(validateCandleIntegrity(merged).valid).toBe(true);
  });

  it('aggregates 1h -> 4h aligned strictly to UTC 4-hour blocks', () => {
    // 2026-11-24T00:00:00Z = 1795478400 (divisible by 14400)
    const block0 = Math.floor(Date.UTC(2026, 10, 24, 0, 0, 0) / 1000);
    expect(block0 % FOUR_HOURS_SEC).toBe(0);

    const hourly: Candle[] = [
      { time: block0, open: 100, high: 104, low: 99, close: 102, volume: 10 },
      { time: block0 + 3600, open: 102, high: 108, low: 101, close: 106, volume: 15 },
      // Gap at +7200, plus half-hour Yahoo timestamp like 14:30 UTC mapped into same 4h bucket
      { time: block0 + 10800, open: 106, high: 107, low: 97, close: 98, volume: 20 },
      // Next 4h bucket
      { time: block0 + 14400, open: 98, high: 101, low: 96, close: 100, volume: 12 },
      { time: block0 + 14400 + 1800, open: 100, high: 105, low: 99, close: 104, volume: 5 },
    ];

    const fourHour = aggregateCandles(hourly, '4h', '1h');
    expect(fourHour).toEqual([
      { time: block0, open: 100, high: 108, low: 97, close: 98, volume: 45 },
      { time: block0 + 14400, open: 98, high: 105, low: 96, close: 104, volume: 17 },
    ]);
    expect(validateCandleIntegrity(fourHour).valid).toBe(true);
  });

  it('aggregates 1W -> 2W aligned to UTC Monday 2-week epoch blocks without overlaps or duplicates', () => {
    // Epoch Monday: 1970-01-05T00:00:00Z = 345600
    expect(new Date(UTC_MONDAY_OFFSET_SEC * 1000).getUTCDay()).toBe(1);

    // 2026-11-09T00:00:00Z (Monday) -> exact 2W bucket boundary
    const monNov09 = Math.floor(Date.UTC(2026, 10, 9, 0, 0, 0) / 1000);
    const monNov16 = Math.floor(Date.UTC(2026, 10, 16, 0, 0, 0) / 1000);
    const monNov23 = Math.floor(Date.UTC(2026, 10, 23, 0, 0, 0) / 1000);

    expect(getAggregationBucketTime(monNov09, '2W')).toBe(monNov09);
    expect(getAggregationBucketTime(monNov16, '2W')).toBe(monNov09);
    // Boundary check: 1 second before monNov23 belongs to monNov09 bucket; monNov23 starts new bucket
    expect(getAggregationBucketTime(monNov23 - 1, '2W')).toBe(monNov09);
    expect(getAggregationBucketTime(monNov23, '2W')).toBe(monNov23);
    expect(monNov23 - monNov09).toBe(TWO_WEEKS_SEC);

    // Test with Yahoo-style NY exchange offset (05:00Z on Mondays + intrabar Tuesday snapshot)
    const weeklyWithTzOffset: Candle[] = [
      { time: monNov09 + 5 * 3600, open: 3800, high: 3920, low: 3780, close: 3870, volume: 100 },
      { time: monNov16 + 5 * 3600, open: 3869, high: 3904, low: 3502, close: 3515, volume: 200 },
      { time: monNov23 + 5 * 3600, open: 3570, high: 3691, low: 3552, close: 3651, volume: 150 },
      { time: monNov23 + 86400 + 18 * 3600, open: 3636, high: 3676, low: 3551, close: 3555, volume: 50 },
    ];

    const twoWeek = aggregateCandles(weeklyWithTzOffset, '2W', '1W');
    expect(twoWeek).toEqual([
      { time: monNov09, open: 3800, high: 3920, low: 3502, close: 3515, volume: 300 },
      { time: monNov23, open: 3570, high: 3691, low: 3551, close: 3555, volume: 200 },
    ]);
    expect(validateCandleIntegrity(twoWeek).valid).toBe(true);
  });

  it('rejects unsupported aggregations and detects integrity violations', () => {
    expect(() => aggregateCandles([], '1D', '1h')).toThrow(/Unsupported candle aggregation/);

    const badCandles: Candle[] = [
      { time: 1000, open: 10, high: 12, low: 9, close: 11, volume: 5 },
      { time: 1000, open: 10, high: 9, low: 11, close: 10, volume: -1 },
    ];
    const result = validateCandleIntegrity(badCandles);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.includes('Duplicate timestamp'))).toBe(true);
    expect(result.errors.some((e) => e.includes('OHLC invariant violated'))).toBe(true);
    expect(result.errors.some((e) => e.includes('Invalid volume'))).toBe(true);
  });

  it('coalesces Yahoo-style unaligned live trailing ticks across 15m, 1h, 1D, 1W, and 1M without duplicate candles', () => {
    // 1W: Monday 2026-12-07T05:00:00Z + Tuesday live snapshot 2026-12-08T18:40:15Z -> single weekly bar!
    const monDec07 = Math.floor(Date.UTC(2026, 11, 7, 5, 0, 0) / 1000);
    const tueLive1 = Math.floor(Date.UTC(2026, 11, 8, 18, 40, 15) / 1000);
    const tueLive2 = Math.floor(Date.UTC(2026, 11, 8, 18, 40, 45) / 1000);
    const nextMon = Math.floor(Date.UTC(2026, 11, 14, 5, 0, 0) / 1000);

    expect(isSameTimeframePeriod(monDec07, tueLive1, '1W')).toBe(true);
    expect(isSameTimeframePeriod(monDec07, nextMon, '1W')).toBe(false);

    const rawWeekly: Candle[] = [
      { time: monDec07, open: 26923.75, high: 26950, low: 26400, close: 26490.75, volume: 1000 },
      { time: tueLive1, open: 26525, high: 26742.5, low: 26411.75, close: 26647, volume: 1200 },
    ];
    const coalesced1W = coalesceCandlesByTimeframe(rawWeekly, '1W');
    expect(coalesced1W).toHaveLength(1);
    expect(coalesced1W[0]).toEqual({
      time: monDec07,
      open: 26923.75,
      high: 26950,
      low: 26400,
      close: 26647,
      volume: 1200,
    });

    // Repeated 30s live polls MUST update the single weekly bar in-place, never append!
    const afterPoll = mergeLiveCandle(
      coalesced1W,
      { time: tueLive2, open: 26525, high: 26990, low: 26450, close: 26680, volume: 1300 },
      '1W'
    );
    expect(afterPoll).toHaveLength(1);
    expect(afterPoll[0]!.time).toBe(monDec07);
    expect(afterPoll[0]!.open).toBe(26923.75);
    expect(afterPoll[0]!.high).toBe(26990);
    expect(afterPoll[0]!.close).toBe(26680);

    // 1h NYSE (:30 open) + unaligned :50:18 tick -> single 1h bar
    const h1830 = Math.floor(Date.UTC(2026, 11, 8, 18, 30, 0) / 1000);
    const h1850 = Math.floor(Date.UTC(2026, 11, 8, 18, 50, 18) / 1000);
    const h1930 = Math.floor(Date.UTC(2026, 11, 8, 19, 30, 0) / 1000);
    expect(isSameTimeframePeriod(h1830, h1850, '1h')).toBe(true);
    expect(isSameTimeframePeriod(h1830, h1930, '1h')).toBe(false);

    // 1M: Dec 1 + Dec 8 live tick -> single monthly bar; Jan 1 -> new bar
    const dec01 = Math.floor(Date.UTC(2026, 11, 1, 5, 0, 0) / 1000);
    const jan01 = Math.floor(Date.UTC(2027, 0, 1, 5, 0, 0) / 1000);
    expect(isSameTimeframePeriod(dec01, tueLive1, '1M')).toBe(true);
    expect(isSameTimeframePeriod(dec01, jan01, '1M')).toBe(false);

    // 1D: DST 23h gap is STILL two distinct days; 13h intra-day tick is SAME day
    const dstSun = Math.floor(Date.UTC(2026, 2, 8, 5, 0, 0) / 1000);
    const dstMon = Math.floor(Date.UTC(2026, 2, 9, 4, 0, 0) / 1000); // 23h later
    const sameDayTick = dstSun + 13 * 3600;
    expect(isSameTimeframePeriod(dstSun, sameDayTick, '1D')).toBe(true);
    expect(isSameTimeframePeriod(dstSun, dstMon, '1D')).toBe(false);
  });
});
