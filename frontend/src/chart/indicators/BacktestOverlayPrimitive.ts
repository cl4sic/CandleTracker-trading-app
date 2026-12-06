import type {
  IChartApiBase,
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  ISeriesApi,
  ISeriesPrimitive,
  Logical,
  PrimitivePaneViewZOrder,
  SeriesAttachedParameter,
  SeriesType,
  Time,
} from 'lightweight-charts';
import type { BacktestTrade, Candle } from '@candletracker/shared';
import { resolveTimeToX, type ChartProjection } from '../drawings/drawingGeometry';

type CanvasRenderingTarget2D = Parameters<IPrimitivePaneRenderer['draw']>[0];

function exitReasonTag(reason: BacktestTrade['exitReason']): string {
  switch (reason) {
    case 'take_profit':
      return 'TP';
    case 'partial_tp':
      return 'PTP';
    case 'break_even':
      return 'BE';
    case 'stop_loss':
      return 'SL';
    case 'trailing_stop':
      return 'TRAIL';
    case 'signal_exit':
      return 'EXIT';
    case 'signal_reverse':
      return 'REV';
    case 'end_of_range':
      return 'END';
  }
}

class BacktestOverlayRenderer implements IPrimitivePaneRenderer {
  constructor(private readonly owner: BacktestOverlayPrimitive) {}

  draw(target: CanvasRenderingTarget2D): void {
    const trades = this.owner.getTrades();
    if (trades.length === 0) return;

    const projection = this.owner.buildProjection();
    if (!projection) return;
    const highlightedId = this.owner.getHighlightedTradeId();

    target.useBitmapCoordinateSpace(
      ({ context, horizontalPixelRatio: hpr, verticalPixelRatio: vpr, bitmapSize }) => {
        const minPr = Math.min(hpr, vpr);

        for (const trade of trades) {
          const x1 = resolveTimeToX(trade.entryTime, projection);
          const x2 = resolveTimeToX(trade.exitTime, projection);
          const y1 = projection.priceToY(trade.entryPrice);
          const y2 = projection.priceToY(trade.exitPrice);

          if (
            x1 === null ||
            x2 === null ||
            y1 === null ||
            y2 === null ||
            !Number.isFinite(x1) ||
            !Number.isFinite(x2) ||
            !Number.isFinite(y1) ||
            !Number.isFinite(y2)
          ) {
            continue;
          }

          const bx1 = x1 * hpr;
          const by1 = y1 * vpr;
          const bx2 = x2 * hpr;
          const by2 = y2 * vpr;

          if (
            (bx1 < -60 && bx2 < -60) ||
            (bx1 > bitmapSize.width + 60 && bx2 > bitmapSize.width + 60)
          ) {
            continue;
          }

          const isWin = trade.netPnl >= 0;
          const isHighlighted = trade.id === highlightedId;
          const lineColor = isWin ? '#26A69A' : '#EF5350';
          const entryColor = trade.side === 'long' ? '#00E676' : '#FF5252';

          context.save();

          // Highlight TP/SL bracket band for the focused trade
          if (isHighlighted && trade.tpPrice > 0 && trade.slPrice > 0) {
            const yTp = projection.priceToY(trade.tpPrice);
            const ySl = projection.priceToY(trade.slPrice);
            const boxL = Math.min(bx1, bx2);
            const boxW = Math.max(24 * hpr, Math.abs(bx2 - bx1));
            if (yTp !== null && Number.isFinite(yTp)) {
              const tpPx = yTp * vpr;
              context.fillStyle = 'rgba(38, 166, 154, 0.14)';
              context.fillRect(boxL, Math.min(by1, tpPx), boxW, Math.abs(tpPx - by1));
            }
            if (ySl !== null && Number.isFinite(ySl)) {
              const slPx = ySl * vpr;
              context.fillStyle = 'rgba(239, 83, 80, 0.14)';
              context.fillRect(boxL, Math.min(by1, slPx), boxW, Math.abs(slPx - by1));
            }
          }

          // Dashed entry -> exit trade trajectory
          context.strokeStyle = lineColor;
          context.lineWidth = (isHighlighted ? 2.5 : 1.5) * minPr;
          context.setLineDash([5 * minPr, 4 * minPr]);
          context.beginPath();
          context.moveTo(bx1, by1);
          context.lineTo(bx2, by2);
          context.stroke();
          context.setLineDash([]);

          // Entry triangle marker
          const tri = (isHighlighted ? 7.5 : 5.5) * minPr;
          context.beginPath();
          if (trade.side === 'long') {
            context.moveTo(bx1, by1 - tri);
            context.lineTo(bx1 - tri * 0.85, by1 + tri * 0.7);
            context.lineTo(bx1 + tri * 0.85, by1 + tri * 0.7);
          } else {
            context.moveTo(bx1, by1 + tri);
            context.lineTo(bx1 - tri * 0.85, by1 - tri * 0.7);
            context.lineTo(bx1 + tri * 0.85, by1 - tri * 0.7);
          }
          context.closePath();
          context.fillStyle = entryColor;
          context.fill();
          context.lineWidth = 1 * minPr;
          context.strokeStyle = '#0B0E14';
          context.stroke();

          // Exit dot
          context.beginPath();
          context.arc(bx2, by2, (isHighlighted ? 5 : 3.5) * minPr, 0, Math.PI * 2);
          context.fillStyle = lineColor;
          context.fill();
          context.strokeStyle = '#0B0E14';
          context.lineWidth = 1.2 * minPr;
          context.stroke();

          // Exit reason + % badge (always shown on highlighted trade, or compact when trades <= 80)
          if (isHighlighted || trades.length <= 80) {
            const pctStr = `${trade.roePct >= 0 ? '+' : ''}${trade.roePct.toFixed(1)}%`;
            const label = `${exitReasonTag(trade.exitReason)} ${pctStr}`;
            const fz = Math.round((isHighlighted ? 10.5 : 9) * vpr);
            context.font = `700 ${fz}px ui-monospace, SFMono-Regular, Menlo, monospace`;
            const tw = context.measureText(label).width;
            const padX = 4 * hpr;
            const bw = tw + padX * 2;
            const bh = (isHighlighted ? 16 : 14) * vpr;
            const bx = Math.max(
              2 * hpr,
              Math.min(bitmapSize.width - bw - 2 * hpr, bx2 - bw * 0.5)
            );
            const rawBy = isWin ? by2 - bh - 6 * vpr : by2 + 6 * vpr;
            const by = Math.max(
              2 * vpr,
              Math.min(bitmapSize.height - bh - 2 * vpr, rawBy)
            );

            context.fillStyle = isHighlighted
              ? isWin
                ? '#0F4C44'
                : '#5C1A1A'
              : 'rgba(11, 14, 20, 0.88)';
            context.strokeStyle = lineColor;
            context.lineWidth = (isHighlighted ? 1.5 : 1) * minPr;
            context.beginPath();
            context.roundRect(bx, by, bw, bh, 3 * minPr);
            context.fill();
            context.stroke();

            context.fillStyle = isWin ? '#A7F3D0' : '#FECACA';
            context.textBaseline = 'middle';
            context.fillText(label, bx + padX, by + bh * 0.5);
          }

          context.restore();
        }
      }
    );
  }
}

class BacktestOverlayPaneView implements IPrimitivePaneView {
  private readonly rendererInstance: BacktestOverlayRenderer;

  constructor(owner: BacktestOverlayPrimitive) {
    this.rendererInstance = new BacktestOverlayRenderer(owner);
  }

  zOrder(): PrimitivePaneViewZOrder {
    return 'top';
  }

  renderer(): IPrimitivePaneRenderer | null {
    return this.rendererInstance;
  }
}

export class BacktestOverlayPrimitive implements ISeriesPrimitive<Time> {
  private chart: IChartApiBase<Time> | null = null;
  private series: ISeriesApi<SeriesType, Time> | null = null;
  private requestUpdateCallback: (() => void) | null = null;

  private trades: BacktestTrade[] = [];
  private highlightedTradeId: string | null = null;
  private candles: readonly Candle[] = [];
  private isLogarithmic = false;
  private readonly paneViewsList: readonly IPrimitivePaneView[];

  constructor() {
    this.paneViewsList = [new BacktestOverlayPaneView(this)];
  }

  attached(param: SeriesAttachedParameter<Time, SeriesType>): void {
    this.chart = param.chart;
    this.series = param.series;
    this.requestUpdateCallback = param.requestUpdate;
    this.requestUpdate();
  }

  detached(): void {
    this.chart = null;
    this.series = null;
    this.requestUpdateCallback = null;
  }

  updateAllViews(): void {}

  paneViews(): readonly IPrimitivePaneView[] {
    return this.paneViewsList;
  }

  requestUpdate(): void {
    this.requestUpdateCallback?.();
  }

  setTrades(trades: BacktestTrade[]): void {
    this.trades = trades;
    this.requestUpdate();
  }

  setHighlightedTradeId(id: string | null): void {
    if (this.highlightedTradeId === id) return;
    this.highlightedTradeId = id;
    this.requestUpdate();
  }

  setCandles(candles: readonly Candle[]): void {
    this.candles = candles;
    this.requestUpdate();
  }

  setIsLogarithmic(isLog: boolean): void {
    if (this.isLogarithmic === isLog) return;
    this.isLogarithmic = isLog;
    this.requestUpdate();
  }

  getTrades(): readonly BacktestTrade[] {
    return this.trades;
  }

  getHighlightedTradeId(): string | null {
    return this.highlightedTradeId;
  }

  buildProjection(): ChartProjection | null {
    if (!this.chart || !this.series) return null;
    const timeScale = this.chart.timeScale();
    const size = this.chart.paneSize(0);
    return {
      timeToX: (time: number) => timeScale.timeToCoordinate(time as Time),
      priceToY: (price: number) => {
        if (this.isLogarithmic && price <= 0) return null;
        return this.series!.priceToCoordinate(price);
      },
      logicalToX: (logical: number) => timeScale.logicalToCoordinate(logical as Logical),
      candles: this.candles,
      width: size.width,
      height: size.height,
      isLogarithmic: this.isLogarithmic,
    };
  }
}
