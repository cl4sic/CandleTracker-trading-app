import { describe, expect, it } from 'vitest';
import type { DrawingObject } from '@candletracker/shared';
import { DrawingHistoryManager } from '../src/utils/drawingHistory';

function makeTrend(id: string, symbol = 'BTCUSDT', p1 = 50000): DrawingObject {
  return {
    id,
    symbol,
    tool: 'trendline',
    anchors: [
      { time: 1700000000, price: p1 },
      { time: 1700003600, price: p1 + 500 },
    ],
    style: { color: '#2962FF', lineWidth: 2, lineStyle: 'solid' },
    locked: false,
    visible: true,
    createdAt: 100,
    updatedAt: 100,
    deletedAt: null,
  };
}

describe('frontend/src/utils/drawingHistory (per-symbol Undo/Redo)', () => {
  it('reverts creation, movement, duplication, deletion, and supports Redo independently per symbol', () => {
    const history = new DrawingHistoryManager(50);
    const d1 = makeTrend('d1', 'BTCUSDT', 50000);
    const d2 = makeTrend('d2', 'BTCUSDT', 52000);
    const gold1 = makeTrend('g1', 'GOLD', 2400);

    // Step 1: create d1 on BTCUSDT
    history.recordSnapshot('BTCUSDT', []);
    let btc = [d1];

    // Step 2: move anchor/price of d1
    const d1Moved = {
      ...d1,
      anchors: [
        { time: 1700000000, price: 51000 },
        { time: 1700003600, price: 51500 },
      ],
    };
    history.recordSnapshot('BTCUSDT', btc);
    btc = [d1Moved];

    // Step 3: duplicate to d2
    history.recordSnapshot('BTCUSDT', btc);
    btc = [d1Moved, d2];

    // Separate symbol history for GOLD does not affect BTCUSDT
    history.recordSnapshot('GOLD', []);
    const gold = [gold1];
    expect(history.canUndo('BTCUSDT')).toBe(true);
    expect(history.canUndo('GOLD')).toBe(true);

    // Undo Step 3 (removes d2 only)
    const undoDup = history.undo('BTCUSDT', btc)!;
    expect(undoDup).not.toBeNull();
    expect(undoDup.toDeleteIds).toEqual(['d2']);
    expect(undoDup.toSave).toHaveLength(0);
    btc = undoDup.nextSymbolDrawings;
    expect(btc).toHaveLength(1);
    expect(history.canRedo('BTCUSDT')).toBe(true);

    // Undo Step 2 (reverts d1 back to 50000 with strictly bumped updatedAt)
    const undoMove = history.undo('BTCUSDT', btc)!;
    expect(undoMove.toDeleteIds).toEqual([]);
    expect(undoMove.toSave).toHaveLength(1);
    expect(undoMove.toSave[0]!.anchors[0]!.price).toBe(50000);
    expect(undoMove.toSave[0]!.updatedAt).toBeGreaterThan(d1Moved.updatedAt);
    btc = undoMove.nextSymbolDrawings;

    // Redo Step 2 (restores moved d1 at 51000)
    const redoMove = history.redo('BTCUSDT', btc)!;
    expect(redoMove.toSave).toHaveLength(1);
    expect(redoMove.toSave[0]!.anchors[0]!.price).toBe(51000);
    btc = redoMove.nextSymbolDrawings;

    // GOLD history remains intact independently
    const undoGold = history.undo('GOLD', gold)!;
    expect(undoGold.toDeleteIds).toEqual(['g1']);
  });
});
