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
import type { Candle, DivergenceSegment } from '@candletracker/shared';

type CanvasRenderingTarget2D = Parameters<IPrimitivePaneRenderer['draw']>[0];
import { resolveTimeToX, type ChartProjection } from '../drawings/drawingGeometry';

class DivergencePaneRenderer implements IPrimitivePaneRenderer {
  constructor(private readonly owner: DivergencePrimitive) {}

  draw(target: CanvasRenderingTarget2D): void {
    if (!this.owner.isVisible()) return;
    const divergences = this.owner.getDivergences();
    if (divergences.length === 0) return;

    const projection = this.owner.buildProjection();
    if (!projection) return;

    target.useBitmapCoordinateSpace(
      ({ context, horizontalPixelRatio: hpr, verticalPixelRatio: vpr, bitmapSize }) => {
        const minPr = Math.min(hpr, vpr);

        for (const div of divergences) {
          const x1 = resolveTimeToX(div.startTime, projection);
          const x2 = resolveTimeToX(div.endTime, projection);
          const y1 = projection.priceToY(div.startValue);
          const y2 = projection.priceToY(div.endValue);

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
            (bx1 < -40 && bx2 < -40) ||
            (bx1 > bitmapSize.width + 40 && bx2 > bitmapSize.width + 40)
          ) {
            continue;
          }

          context.save();
          context.strokeStyle = div.color;
          context.lineWidth = Math.max(1.5, div.lineWidth ?? 2) * minPr;
          context.lineCap = 'round';
          context.beginPath();
          context.moveTo(bx1, by1);
          context.lineTo(bx2, by2);
          context.stroke();

          // Anchor dots
          const dotR = 3 * minPr;
          for (const [dx, dy] of [
            [bx1, by1],
            [bx2, by2],
          ] as const) {
            context.beginPath();
            context.arc(dx, dy, dotR, 0, Math.PI * 2);
            context.fillStyle = div.color;
            context.fill();
          }

          // DIV+ / DIV- badge at second pivot
          const label = div.label || (div.kind === 'bullish' ? 'DIV+' : 'DIV-');
          const fontSize = Math.round(10 * vpr);
          context.font = `700 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
          const tw = context.measureText(label).width;
          const padX = 4 * hpr;
          const badgeW = tw + padX * 2;
          const badgeH = 15 * vpr;
          const badgeX = Math.max(
            2 * hpr,
            Math.min(bitmapSize.width - badgeW - 2 * hpr, bx2 - badgeW * 0.5)
          );
          const rawBadgeY =
            div.kind === 'bullish' ? by2 + 6 * vpr : by2 - badgeH - 6 * vpr;
          const badgeY = Math.max(
            2 * vpr,
            Math.min(bitmapSize.height - badgeH - 2 * vpr, rawBadgeY)
          );

          context.fillStyle = 'rgba(11, 14, 20, 0.88)';
          context.strokeStyle = div.color;
          context.lineWidth = 1 * minPr;
          context.beginPath();
          context.roundRect(badgeX, badgeY, badgeW, badgeH, 3 * minPr);
          context.fill();
          context.stroke();

          context.fillStyle = div.color;
          context.textBaseline = 'middle';
          context.fillText(label, badgeX + padX, badgeY + badgeH * 0.5);
          context.restore();
        }
      }
    );
  }
}

class DivergencePaneView implements IPrimitivePaneView {
  private readonly rendererInstance: DivergencePaneRenderer;

  constructor(owner: DivergencePrimitive) {
    this.rendererInstance = new DivergencePaneRenderer(owner);
  }

  zOrder(): PrimitivePaneViewZOrder {
    return 'top';
  }

  renderer(): IPrimitivePaneRenderer | null {
    return this.rendererInstance;
  }
}

export class DivergencePrimitive implements ISeriesPrimitive<Time> {
  private chart: IChartApiBase<Time> | null = null;
  private series: ISeriesApi<SeriesType, Time> | null = null;
  private requestUpdateCallback: (() => void) | null = null;

  private divergences: DivergenceSegment[] = [];
  private candles: readonly Candle[] = [];
  private visible = true;
  private readonly paneViewsList: readonly IPrimitivePaneView[];

  constructor() {
    this.paneViewsList = [new DivergencePaneView(this)];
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

  updateAllViews(): void {
    // Coordinates resolve dynamically from current viewport.
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return this.paneViewsList;
  }

  requestUpdate(): void {
    this.requestUpdateCallback?.();
  }

  setData(divergences: DivergenceSegment[], candles: readonly Candle[]): void {
    this.divergences = divergences;
    this.candles = candles;
    this.requestUpdate();
  }

  setVisible(visible: boolean): void {
    if (this.visible === visible) return;
    this.visible = visible;
    this.requestUpdate();
  }

  isVisible(): boolean {
    return this.visible;
  }

  getDivergences(): readonly DivergenceSegment[] {
    return this.divergences;
  }

  buildProjection(): ChartProjection | null {
    if (!this.chart || !this.series) return null;
    const chart = this.chart;
    const series = this.series;
    const timeScale = chart.timeScale();
    const paneIdx = series.getPane().paneIndex();
    const size = chart.paneSize(paneIdx);

    return {
      timeToX: (time: number) => timeScale.timeToCoordinate(time as Time),
      priceToY: (price: number) => series.priceToCoordinate(price),
      logicalToX: (logical: number) => timeScale.logicalToCoordinate(logical as Logical),
      candles: this.candles,
      width: size.width,
      height: size.height,
      isLogarithmic: false,
    };
  }
}
