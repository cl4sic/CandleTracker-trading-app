import type { DrawingObject } from '@candletracker/shared';

export const MAX_DRAWING_HISTORY = 50;

let lastMonotonicTs = 0;

export function nextMutationTimestamp(minFloor = 0): number {
  const now = Math.max(Date.now(), lastMonotonicTs + 1, minFloor + 1);
  lastMonotonicTs = now;
  return now;
}

export function cloneDrawing(drawing: DrawingObject): DrawingObject {
  return {
    ...drawing,
    anchors: drawing.anchors.map((a) => ({ time: a.time, price: a.price })),
    style: { ...drawing.style },
  };
}

export function cloneDrawingsList(list: readonly DrawingObject[]): DrawingObject[] {
  return list.map(cloneDrawing);
}

function drawingsEquivalent(a: DrawingObject, b: DrawingObject): boolean {
  if (
    a.id !== b.id ||
    a.symbol !== b.symbol ||
    a.tool !== b.tool ||
    (a.text ?? '') !== (b.text ?? '') ||
    Boolean(a.locked) !== Boolean(b.locked) ||
    (a.visible ?? true) !== (b.visible ?? true) ||
    (a.deletedAt ?? null) !== (b.deletedAt ?? null) ||
    a.style.color !== b.style.color ||
    a.style.lineWidth !== b.style.lineWidth ||
    a.style.lineStyle !== b.style.lineStyle ||
    (a.style.fontSize ?? 13) !== (b.style.fontSize ?? 13) ||
    a.anchors.length !== b.anchors.length
  ) {
    return false;
  }

  for (let i = 0; i < a.anchors.length; i += 1) {
    if (
      a.anchors[i]!.time !== b.anchors[i]!.time ||
      a.anchors[i]!.price !== b.anchors[i]!.price
    ) {
      return false;
    }
  }
  return true;
}

export interface DrawingTransitionDiff {
  nextSymbolDrawings: DrawingObject[];
  toSave: DrawingObject[];
  toDeleteIds: string[];
}

export function computeDrawingTransitionDiff(
  current: readonly DrawingObject[],
  target: readonly DrawingObject[]
): DrawingTransitionDiff {
  const currentById = new Map(current.map((d) => [d.id, d]));
  const targetIds = new Set(target.map((d) => d.id));

  let maxCurrentTs = 0;
  for (const d of current) {
    if (d.updatedAt > maxCurrentTs) maxCurrentTs = d.updatedAt;
  }

  const nextSymbolDrawings: DrawingObject[] = [];
  const toSave: DrawingObject[] = [];

  for (const targetItem of target) {
    const existing = currentById.get(targetItem.id);
    if (existing && drawingsEquivalent(existing, targetItem)) {
      nextSymbolDrawings.push(cloneDrawing(existing));
      continue;
    }

    const updated: DrawingObject = {
      ...cloneDrawing(targetItem),
      updatedAt: nextMutationTimestamp(Math.max(maxCurrentTs, targetItem.updatedAt)),
      deletedAt: null,
    };
    nextSymbolDrawings.push(updated);
    toSave.push(updated);
  }

  const toDeleteIds: string[] = [];
  for (const currItem of current) {
    if (!targetIds.has(currItem.id)) {
      toDeleteIds.push(currItem.id);
    }
  }

  return { nextSymbolDrawings, toSave, toDeleteIds };
}

interface SymbolStack {
  undo: DrawingObject[][];
  redo: DrawingObject[][];
}

/**
 * Per-symbol Undo/Redo history manager for chart drawings (up to 50 steps).
 */
export class DrawingHistoryManager {
  private readonly stacks = new Map<string, SymbolStack>();
  private readonly maxEntries: number;

  constructor(maxEntries = MAX_DRAWING_HISTORY) {
    this.maxEntries = Math.max(1, maxEntries);
  }

  private key(symbol: string): string {
    return symbol.trim().toUpperCase();
  }

  private getOrCreate(symbol: string): SymbolStack {
    const k = this.key(symbol);
    let stack = this.stacks.get(k);
    if (!stack) {
      stack = { undo: [], redo: [] };
      this.stacks.set(k, stack);
    }
    return stack;
  }

  public recordSnapshot(symbol: string, previousDrawings: readonly DrawingObject[]): void {
    const stack = this.getOrCreate(symbol);
    stack.undo.push(cloneDrawingsList(previousDrawings));
    if (stack.undo.length > this.maxEntries) {
      stack.undo.shift();
    }
    stack.redo = [];
  }

  public canUndo(symbol: string): boolean {
    return (this.stacks.get(this.key(symbol))?.undo.length ?? 0) > 0;
  }

  public canRedo(symbol: string): boolean {
    return (this.stacks.get(this.key(symbol))?.redo.length ?? 0) > 0;
  }

  public undo(
    symbol: string,
    currentDrawings: readonly DrawingObject[]
  ): DrawingTransitionDiff | null {
    const stack = this.stacks.get(this.key(symbol));
    if (!stack || stack.undo.length === 0) return null;

    const target = stack.undo.pop()!;
    stack.redo.push(cloneDrawingsList(currentDrawings));
    return computeDrawingTransitionDiff(currentDrawings, target);
  }

  public redo(
    symbol: string,
    currentDrawings: readonly DrawingObject[]
  ): DrawingTransitionDiff | null {
    const stack = this.stacks.get(this.key(symbol));
    if (!stack || stack.redo.length === 0) return null;

    const target = stack.redo.pop()!;
    stack.undo.push(cloneDrawingsList(currentDrawings));
    if (stack.undo.length > this.maxEntries) {
      stack.undo.shift();
    }
    return computeDrawingTransitionDiff(currentDrawings, target);
  }

  public clearAll(): void {
    this.stacks.clear();
  }
}
