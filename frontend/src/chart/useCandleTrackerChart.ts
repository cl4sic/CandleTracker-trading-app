import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AreaSeries,
  BaselineSeries,
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  PriceScaleMode,
  createChart,
  createSeriesMarkers,
  type BaselineData,
  type CandlestickData,
  type HistogramData,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type ISeriesMarkersPluginApi,
  type LineData,
  type LineWidth,
  type MouseEventParams,
  type SeriesMarker,
  type SeriesMarkerShape,
  type SeriesType,
  type Time,
  type WhitespaceData,
} from 'lightweight-charts';
import {
  CANDLETRACKER_THEME,
  heikinAshi,
  type BacktestTrade,
  type Candle,
  type CandleColorOverride,
  type ChartSeriesMode,
  type DrawingAnchor,
  type DrawingLineStyle,
  type DrawingObject,
  type DrawingStyle,
  type DrawingToolType,
  type IndicatorDefinition,
  type IndicatorInstanceConfig,
  type IndicatorResult,
  type IndicatorTableOverlay,
  type MarkerSignal,
  type PlotSeriesOutput,
  type PriceScaleModeType,
} from '@candletracker/shared';
import {
  buildDefaultPositionAnchors,
  resolveXToTime,
  screenPointToAnchor,
  snapToNearestOhlc,
  translateAnchorsByScreenDelta,
  type PointerInputType,
  type ScreenPoint,
} from './drawings/drawingGeometry';
import { DrawingsPrimitive } from './drawings/DrawingsPrimitive';
import { BacktestOverlayPrimitive } from './indicators/BacktestOverlayPrimitive';
import { DivergencePrimitive } from './indicators/DivergencePrimitive';

export interface PaneOverlayRect {
  paneIndex: number;
  top: number;
  height: number;
  leftOffset: number;
  width: number;
  scaleMode: PriceScaleModeType;
}

export interface PriceLegendReadout {
  time: number | null;
  open: number | null;
  high: number | null;
  low: number | null;
  close: number | null;
  volume: number | null;
  change: number | null;
  changePct: number | null;
  isHeikinAshi: boolean;
}

export interface IndicatorPlotLegendItem {
  id: string;
  label: string;
  color: string;
  value: number | null;
  display: string;
}

export interface IndicatorLegendReadout {
  instanceId: string;
  indicatorId: string;
  title: string;
  pane: 'overlay' | 'separate';
  paneIndex: number;
  visible: boolean;
  mergedIntoInstanceId?: string;
  priceScaleSide: 'left' | 'right';
  items: IndicatorPlotLegendItem[];
}

export interface TextDraftState {
  anchor: DrawingAnchor;
  screenPoint: ScreenPoint;
  existingDrawingId?: string;
  initialText: string;
}

export interface IndicatorTableReadout {
  instanceId: string;
  indicatorId: string;
  title: string;
  paneIndex: number;
  table: IndicatorTableOverlay;
}

interface MountedPlotEntry {
  style: PlotSeriesOutput['style'];
  targetPaneIndex: number;
  series: ISeriesApi<'Line' | 'Histogram' | 'Area' | 'Baseline', Time>;
  lastPoints: Array<{ time: number; value: number | null; color?: string }>;
  lastVisualSig: string;
}

interface MountedIndicator {
  instanceId: string;
  indicatorId: string;
  paneTarget: 'overlay' | 'separate';
  paneIndex: number;
  priceScaleId: 'left' | 'right';
  visible: boolean;
  plots: Map<string, MountedPlotEntry>;
  priceLines: Array<{ series: ISeriesApi<SeriesType, Time>; line: IPriceLine }>;
  primarySeries: ISeriesApi<SeriesType, Time> | null;
  markersApi: ISeriesMarkersPluginApi<Time> | null;
  divergencePrimitive: DivergencePrimitive | null;
  valueMaps: Map<
    string,
    {
      label: string;
      color: string;
      display: string;
      byTime: Map<number, number | null>;
      latestValue: number | null;
    }
  >;
  layoutSignature: string;
}

export interface UseCandleTrackerChartOptions {
  containerRef: React.RefObject<HTMLDivElement | null>;
  symbol: string;
  timeframe: string;
  candles: readonly Candle[];
  loading?: boolean;
  seriesMode: ChartSeriesMode;
  priceScaleMode: PriceScaleModeType;
  autoScaleEnabled?: boolean;
  activeTool: DrawingToolType | null;
  magnetEnabled: boolean;
  drawingsVisible: boolean;
  drawings: DrawingObject[];
  selectedDrawingId: string | null;
  defaultDrawingStyle: DrawingStyle;
  indicators: IndicatorInstanceConfig[];
  indicatorResults: ReadonlyMap<string, IndicatorResult>;
  indicatorDefinitions: ReadonlyMap<string, IndicatorDefinition>;
  backtestTrades?: BacktestTrade[];
  highlightedBacktestTradeId?: string | null;
  focusTradeTime?: number | null;
  onConsumeFocusTrade?: () => void;
  pricePrecision?: number;
  onSelectDrawing: (id: string | null) => void;
  onSaveDrawing: (drawing: DrawingObject) => void;
  onDeleteDrawing?: (id: string) => void;
  onDuplicateDrawing?: (id: string) => void;
  onActiveToolComplete?: () => void;
  onToggleChartFullscreen?: () => void;
}

function mapLineStyle(style?: DrawingLineStyle): LineStyle {
  switch (style) {
    case 'dashed':
      return LineStyle.Dashed;
    case 'dotted':
      return LineStyle.Dotted;
    case 'solid':
    default:
      return LineStyle.Solid;
  }
}

function mapLineWidth(width?: number): LineWidth {
  const rounded = Math.round(width ?? 2);
  if (rounded <= 1) return 1;
  if (rounded === 2) return 2;
  if (rounded === 3) return 3;
  return 4;
}

function mapMarkerShape(shape: MarkerSignal['shape']): SeriesMarkerShape {
  if (shape === 'triangleUp') return 'arrowUp';
  if (shape === 'triangleDown') return 'arrowDown';
  return shape;
}

function toSingleLinePoint(
  pt: PlotSeriesOutput['data'][number]
): LineData<Time> | WhitespaceData<Time> {
  const time = pt.time as Time;
  if (pt.value === null || !Number.isFinite(pt.value)) {
    return { time };
  }
  return pt.color ? { time, value: pt.value, color: pt.color } : { time, value: pt.value };
}

function toSingleHistogramPoint(
  pt: PlotSeriesOutput['data'][number]
): HistogramData<Time> | WhitespaceData<Time> {
  const time = pt.time as Time;
  if (pt.value === null || !Number.isFinite(pt.value)) {
    return { time };
  }
  return pt.color ? { time, value: pt.value, color: pt.color } : { time, value: pt.value };
}

function computeColorSignature(
  colorMap: ReadonlyMap<number, CandleColorOverride> | null
): string {
  if (!colorMap || colorMap.size === 0) return 'none';
  let h = 5381;
  for (const [time, val] of colorMap.entries()) {
    h = ((h << 5) + h + (time | 0)) | 0;
    for (let i = 0; i < val.color.length; i += 1) {
      h = ((h << 5) + h + val.color.charCodeAt(i)) | 0;
    }
  }
  return `${colorMap.size}:${h}`;
}

function plotPointsEqual(
  a: { time: number; value: number | null; color?: string },
  b: { time: number; value: number | null; color?: string }
): boolean {
  return a.time === b.time && a.value === b.value && a.color === b.color;
}

function toLineData(plot: PlotSeriesOutput): Array<LineData<Time> | WhitespaceData<Time>> {
  return plot.data.map(toSingleLinePoint);
}

function withHexAlpha(color: string, hexAlpha: string): string {
  const c = color.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(c)) {
    return `${c}${hexAlpha}`;
  }
  if (/^#[0-9a-fA-F]{8}$/.test(c)) {
    return `${c.slice(0, 7)}${hexAlpha}`;
  }
  if (/^#[0-9a-fA-F]{3}$/.test(c)) {
    const r = c[1]!;
    const g = c[2]!;
    const b = c[3]!;
    return `#${r}${r}${g}${g}${b}${b}${hexAlpha}`;
  }
  return c;
}

function toHistogramData(
  plot: PlotSeriesOutput
): Array<HistogramData<Time> | WhitespaceData<Time>> {
  return plot.data.map(toSingleHistogramPoint);
}

function toCandlestickData(
  bars: readonly Candle[],
  colorMap: ReadonlyMap<number, CandleColorOverride> | null
): CandlestickData<Time>[] {
  return bars.map((c) => {
    const override = colorMap?.get(c.time);
    return {
      time: c.time as Time,
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
      ...(override
        ? {
            color: override.color,
            wickColor: override.wickColor ?? override.color,
            borderColor: override.borderColor ?? override.color,
          }
        : {}),
    };
  });
}

function buildLayoutSignature(
  paneIndex: number,
  priceScaleId: 'left' | 'right',
  result: IndicatorResult | undefined
): string {
  if (!result) return `pane:${paneIndex}:${priceScaleId}:empty`;
  const plotKeys = result.plots
    .filter((p) => p.style !== 'hline' && p.display !== 'data-window')
    .map((p) => `${p.id}:${p.style}:${p.forceOverlay ? 'ov' : 'sp'}`)
    .join('|');
  return `pane:${paneIndex}:${priceScaleId}:${plotKeys}`;
}

function getLatestFinitePlotValue(plot: PlotSeriesOutput): number | null {
  for (let i = plot.data.length - 1; i >= 0; i -= 1) {
    const val = plot.data[i]!.value;
    if (val !== null && Number.isFinite(val)) return val;
  }
  return null;
}

function buildPriceReadout(
  candle: Candle | undefined,
  prevCandle: Candle | undefined,
  isHeikinAshi: boolean
): PriceLegendReadout {
  if (!candle) {
    return {
      time: null,
      open: null,
      high: null,
      low: null,
      close: null,
      volume: null,
      change: null,
      changePct: null,
      isHeikinAshi,
    };
  }
  const refClose = prevCandle?.close ?? candle.open;
  const change = candle.close - refClose;
  const changePct = refClose !== 0 ? (change / refClose) * 100 : 0;
  return {
    time: candle.time,
    open: candle.open,
    high: candle.high,
    low: candle.low,
    close: candle.close,
    volume: candle.volume,
    change,
    changePct,
    isHeikinAshi,
  };
}

function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function syncPanePriceScales(
  chart: IChartApi,
  isLog: boolean,
  autoScaleDefault: boolean,
  panesWithLeftScale: ReadonlySet<number>,
  lastSigRef?: React.MutableRefObject<string>,
  autoScaleOnceScales?: ReadonlySet<string>
): void {
  const panes = chart.panes();
  if (panes.length === 0) return;

  const sigParts: string[] = [`len:${panes.length}`, `log:${isLog ? 1 : 0}`];
  const anyPaneUsesLeft = panesWithLeftScale.size > 0;
  for (let i = 0; i < panes.length; i += 1) {
    const leftAuto = autoScaleOnceScales?.has(`${i}:left`) ? true : autoScaleDefault;
    const rightAuto = autoScaleOnceScales?.has(`${i}:right`) ? true : autoScaleDefault;
    sigParts.push(
      `${i}:L${leftAuto ? 1 : 0}R${rightAuto ? 1 : 0}:${anyPaneUsesLeft ? 1 : 0}`
    );
  }
  const nextSig = sigParts.join('|');
  if (lastSigRef && lastSigRef.current === nextSig) {
    return;
  }
  if (lastSigRef) {
    lastSigRef.current = nextSig;
  }

  // LWC v5 requires leftPriceScale.visible to match chart-wide across all panes whenever
  // any pane mounts series on 'left' (otherwise ChartWidget.FM() throws `Value is null`).
  for (let i = 1; i < panes.length; i += 1) {
    const rightAuto = autoScaleOnceScales?.has(`${i}:right`) ? true : autoScaleDefault;
    const leftAuto = autoScaleOnceScales?.has(`${i}:left`) ? true : autoScaleDefault;
    chart.priceScale('right', i).applyOptions({
      mode: PriceScaleMode.Normal,
      autoScale: rightAuto,
    });
    chart.priceScale('left', i).applyOptions({
      mode: PriceScaleMode.Normal,
      autoScale: leftAuto,
      visible: anyPaneUsesLeft,
      borderColor: CANDLETRACKER_THEME.border,
    });
  }

  const pane0LeftAuto = autoScaleOnceScales?.has('0:left') ? true : autoScaleDefault;
  const pane0RightAuto = autoScaleOnceScales?.has('0:right') ? true : autoScaleDefault;
  chart.priceScale('left', 0).applyOptions({
    mode: isLog ? PriceScaleMode.Logarithmic : PriceScaleMode.Normal,
    autoScale: pane0LeftAuto,
    visible: anyPaneUsesLeft,
    borderColor: CANDLETRACKER_THEME.border,
  });
  chart.priceScale('right', 0).applyOptions({
    mode: isLog ? PriceScaleMode.Logarithmic : PriceScaleMode.Normal,
    autoScale: pane0RightAuto,
  });
}

export function useCandleTrackerChart(options: UseCandleTrackerChartOptions) {
  const {
    containerRef,
    symbol,
    timeframe,
    candles,
    loading = false,
    seriesMode,
    priceScaleMode,
    autoScaleEnabled = false,
    activeTool,
    magnetEnabled,
    drawingsVisible,
    drawings,
    selectedDrawingId,
    defaultDrawingStyle,
    indicators,
    indicatorResults,
    indicatorDefinitions,
    backtestTrades = [],
    highlightedBacktestTradeId = null,
    focusTradeTime = null,
    onConsumeFocusTrade,
    pricePrecision = 2,
    onSelectDrawing,
    onSaveDrawing,
    onDeleteDrawing,
    onDuplicateDrawing,
    onActiveToolComplete,
    onToggleChartFullscreen,
  } = options;

  const chartRef = useRef<IChartApi | null>(null);
  const priceSeriesRef = useRef<ISeriesApi<'Candlestick' | 'Line', Time> | null>(null);
  const priceSeriesKindRef = useRef<'candlestick' | 'line' | null>(null);
  const drawingsPrimitiveRef = useRef<DrawingsPrimitive | null>(null);
  const backtestPrimitiveRef = useRef<BacktestOverlayPrimitive | null>(null);
  const appliedFocusKeyRef = useRef<string | null>(null);
  const mountedIndicatorsRef = useRef<Map<string, MountedIndicator>>(new Map());
  const paneHeightsRef = useRef<Map<string, number>>(new Map());
  const prevViewportKeyRef = useRef<string>('');
  const prevCandlesLenRef = useRef<number>(0);
  const prevCandlesRef = useRef<readonly Candle[]>([]);
  const prevSeriesModeRef = useRef<ChartSeriesMode>(seriesMode);
  const prevColorSigRef = useRef<string>('none');
  const lastScaleSyncSigRef = useRef<string>('');
  const pendingViewportFitRef = useRef<boolean>(false);
  const pendingViewportOldCandlesRef = useRef<readonly Candle[] | null>(null);
  const initializedScalesRef = useRef<Set<string>>(new Set());
  const panesWithLeftScaleRef = useRef<Set<number>>(new Set());
  const pointerDownInChartRef = useRef<boolean>(false);
  const pendingDeferredSyncRef = useRef<boolean>(false);
  const candlesByTimeRef = useRef<Map<number, { candle: Candle; index: number }>>(new Map());
  const hoveredTimeRef = useRef<number | null>(null);
  const rafLegendRef = useRef<number | null>(null);
  const lastSeparateOrderSigRef = useRef<string>('');
  const [deferredSyncSeq, setDeferredSyncSeq] = useState(0);
  const [maximizedPaneIndex, setMaximizedPaneIndex] = useState<number | null>(null);
  const maximizedPaneIndexRef = useRef<number | null>(null);
  maximizedPaneIndexRef.current = maximizedPaneIndex;
  const preMaximizeStretchFactorsRef = useRef<number[] | null>(null);

  // Keep latest props in refs for DOM event handlers without re-binding listeners
  const latestRef = useRef({
    symbol,
    candles,
    seriesMode,
    priceScaleMode,
    autoScaleEnabled,
    activeTool,
    magnetEnabled,
    drawingsVisible,
    drawings,
    selectedDrawingId,
    defaultDrawingStyle,
    indicators,
    indicatorResults,
    indicatorDefinitions,
    onSelectDrawing,
    onSaveDrawing,
    onDeleteDrawing,
    onDuplicateDrawing,
    onActiveToolComplete,
    onToggleChartFullscreen,
    onConsumeFocusTrade,
  });
  latestRef.current = {
    symbol,
    candles,
    seriesMode,
    priceScaleMode,
    autoScaleEnabled,
    activeTool,
    magnetEnabled,
    drawingsVisible,
    drawings,
    selectedDrawingId,
    defaultDrawingStyle,
    indicators,
    indicatorResults,
    indicatorDefinitions,
    onSelectDrawing,
    onSaveDrawing,
    onDeleteDrawing,
    onDuplicateDrawing,
    onActiveToolComplete,
    onToggleChartFullscreen,
    onConsumeFocusTrade,
  };

  const [paneRects, setPaneRects] = useState<PaneOverlayRect[]>([]);
  const [priceLegend, setPriceLegend] = useState<PriceLegendReadout>(() =>
    buildPriceReadout(undefined, undefined, seriesMode === 'heikin-ashi')
  );
  const [indicatorLegends, setIndicatorLegends] = useState<IndicatorLegendReadout[]>([]);
  const [indicatorTables, setIndicatorTables] = useState<IndicatorTableReadout[]>([]);
  const [textDraft, setTextDraft] = useState<TextDraftState | null>(null);
  const [cursorStyle, setCursorStyle] = useState<string>('crosshair');

  const measurePaneRects = useCallback(() => {
    const chart = chartRef.current;
    const container = containerRef.current;
    if (!chart || !container) return;

    const containerRect = container.getBoundingClientRect();
    const panes = chart.panes();
    const nextRects: PaneOverlayRect[] = [];

    for (let i = 0; i < panes.length; i += 1) {
      const pane = panes[i]!;
      const el = pane.getHTMLElement();
      if (!el) {
        // Newly added pane hasn't flushed its DOM widget yet; retry on next frame.
        requestAnimationFrame(() => measurePaneRects());
        return;
      }

      let size: { width: number; height: number };
      try {
        size = chart.paneSize(i);
      } catch {
        requestAnimationFrame(() => measurePaneRects());
        return;
      }

      const leftWidth = chart.priceScale('left', i).width();
      const paneRect = el.getBoundingClientRect();
      const top = paneRect.top - containerRect.top;

      const scaleMode: PriceScaleModeType =
        chart.priceScale('right', i).options().mode === PriceScaleMode.Logarithmic
          ? 'logarithmic'
          : 'normal';

      nextRects.push({
        paneIndex: i,
        top,
        height: size.height,
        leftOffset: leftWidth,
        width: size.width,
        scaleMode,
      });
    }

    setPaneRects((prev) => {
      if (
        prev.length === nextRects.length &&
        prev.every(
          (p, idx) =>
            Math.abs(p.top - nextRects[idx]!.top) < 1 &&
            Math.abs(p.height - nextRects[idx]!.height) < 1 &&
            Math.abs(p.width - nextRects[idx]!.width) < 1 &&
            p.scaleMode === nextRects[idx]!.scaleMode
        )
      ) {
        return prev;
      }
      return nextRects;
    });
  }, [containerRef]);

  const computeLegendSnapshot = useCallback((targetTime: number | null) => {
    const {
      candles: curCandles,
      seriesMode: curMode,
      indicators: curIndicators,
      indicatorDefinitions: curDefs,
    } = latestRef.current;

    const isHA = curMode === 'heikin-ashi';
    const displayBars = isHA ? heikinAshi(curCandles) : curCandles;

    let barIdx = curCandles.length - 1;
    if (targetTime !== null) {
      const found = candlesByTimeRef.current.get(targetTime);
      if (found) {
        barIdx = found.index;
      }
    }

    const bar = barIdx >= 0 ? displayBars[barIdx] : undefined;
    const prevBar = barIdx > 0 ? displayBars[barIdx - 1] : undefined;
    setPriceLegend(buildPriceReadout(bar, prevBar, isHA));

    const mountedMap = mountedIndicatorsRef.current;
    const nextIndLegends: IndicatorLegendReadout[] = [];

    for (const inst of curIndicators) {
      const def = curDefs.get(inst.indicatorId);
      const mounted = mountedMap.get(inst.instanceId);
      const items: IndicatorPlotLegendItem[] = [];

      if (mounted) {
        for (const [plotId, entry] of mounted.valueMaps.entries()) {
          if (entry.display === 'none') continue;
          const val =
            targetTime !== null && entry.byTime.has(targetTime)
              ? (entry.byTime.get(targetTime) ?? null)
              : entry.latestValue;
          items.push({
            id: plotId,
            label: entry.label,
            color: entry.color,
            value: val,
            display: entry.display,
          });
        }
      }

      nextIndLegends.push({
        instanceId: inst.instanceId,
        indicatorId: inst.indicatorId,
        title: inst.customTitle?.trim() || def?.shortName || def?.name || inst.indicatorId,
        pane: def?.pane ?? 'separate',
        paneIndex: mounted?.paneIndex ?? 0,
        visible: inst.visible,
        mergedIntoInstanceId: inst.mergedIntoInstanceId,
        priceScaleSide: mounted?.priceScaleId ?? inst.priceScaleSide ?? 'right',
        items,
      });
    }

    setIndicatorLegends(nextIndLegends);
  }, []);

  // Initialize Lightweight Charts v5 instance once
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const chart = createChart(container, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: CANDLETRACKER_THEME.bgPrimary },
        textColor: CANDLETRACKER_THEME.textSecondary,
        fontSize: 11,
        fontFamily:
          'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
        attributionLogo: false,
        panes: {
          enableResize: true,
          separatorColor: CANDLETRACKER_THEME.border,
          separatorHoverColor: CANDLETRACKER_THEME.accent,
        },
      },
      grid: {
        vertLines: { color: 'rgba(42, 46, 57, 0.45)' },
        horzLines: { color: 'rgba(42, 46, 57, 0.45)' },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: '#6E7681',
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: CANDLETRACKER_THEME.bgElevated,
        },
        horzLine: {
          color: '#6E7681',
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: CANDLETRACKER_THEME.bgElevated,
        },
      },
      rightPriceScale: {
        borderColor: CANDLETRACKER_THEME.border,
        scaleMargins: { top: 0.1, bottom: 0.1 },
        autoScale: latestRef.current.autoScaleEnabled,
      },
      leftPriceScale: {
        borderColor: CANDLETRACKER_THEME.border,
        autoScale: latestRef.current.autoScaleEnabled,
        visible: false,
      },
      timeScale: {
        borderColor: CANDLETRACKER_THEME.border,
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 8,
        minBarSpacing: 1.5,
        shiftVisibleRangeOnNewBar: latestRef.current.autoScaleEnabled,
      },
      handleScroll: true,
      handleScale: true,
    });

    chartRef.current = chart;
    chart.panes()[0]?.setPreserveEmptyPane(true);
    drawingsPrimitiveRef.current = new DrawingsPrimitive();
    backtestPrimitiveRef.current = new BacktestOverlayPrimitive();

    const onCrosshairMove = (param: MouseEventParams<Time>) => {
      const timeVal = typeof param.time === 'number' ? param.time : null;
      hoveredTimeRef.current = timeVal;

      if (rafLegendRef.current !== null) return;
      rafLegendRef.current = requestAnimationFrame(() => {
        rafLegendRef.current = null;
        computeLegendSnapshot(hoveredTimeRef.current);
      });
    };

    const onSizeChange = () => {
      measurePaneRects();
    };

    chart.subscribeCrosshairMove(onCrosshairMove);
    chart.timeScale().subscribeSizeChange(onSizeChange);

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            measurePaneRects();
          })
        : null;
    resizeObserver?.observe(container);

    const onPointerDownForPaneDrag = () => {
      pointerDownInChartRef.current = true;
    };

    const onPointerUpForPaneDrag = () => {
      if (!pointerDownInChartRef.current) return;
      pointerDownInChartRef.current = false;
      // Save user-adjusted pane heights only when not in maximized-pane mode
      if (maximizedPaneIndexRef.current === null) {
        const panes = chart.panes();
        const instById = new Map(latestRef.current.indicators.map((i) => [i.instanceId, i]));
        for (const mounted of mountedIndicatorsRef.current.values()) {
          const inst = instById.get(mounted.instanceId);
          if (
            mounted.paneTarget === 'separate' &&
            !inst?.mergedIntoInstanceId &&
            panes[mounted.paneIndex]
          ) {
            paneHeightsRef.current.set(
              mounted.instanceId,
              panes[mounted.paneIndex]!.getHeight()
            );
          }
        }
      }
      if (pendingDeferredSyncRef.current) {
        pendingDeferredSyncRef.current = false;
        setDeferredSyncSeq((n) => n + 1);
      }
      requestAnimationFrame(() => measurePaneRects());
    };
    container.addEventListener('pointerdown', onPointerDownForPaneDrag, { capture: true });
    window.addEventListener('pointerup', onPointerUpForPaneDrag);
    window.addEventListener('pointercancel', onPointerUpForPaneDrag);

    return () => {
      container.removeEventListener('pointerdown', onPointerDownForPaneDrag, { capture: true });
      window.removeEventListener('pointerup', onPointerUpForPaneDrag);
      window.removeEventListener('pointercancel', onPointerUpForPaneDrag);
      resizeObserver?.disconnect();
      chart.unsubscribeCrosshairMove(onCrosshairMove);
      chart.timeScale().unsubscribeSizeChange(onSizeChange);
      if (rafLegendRef.current !== null) {
        cancelAnimationFrame(rafLegendRef.current);
        rafLegendRef.current = null;
      }
      mountedIndicatorsRef.current.clear();
      priceSeriesRef.current = null;
      priceSeriesKindRef.current = null;
      drawingsPrimitiveRef.current = null;
      backtestPrimitiveRef.current = null;
      chart.remove();
      chartRef.current = null;
    };
  }, [containerRef, computeLegendSnapshot, measurePaneRects]);

  // Keep candle time index map synchronized
  useEffect(() => {
    const map = new Map<number, { candle: Candle; index: number }>();
    for (let i = 0; i < candles.length; i += 1) {
      map.set(candles[i]!.time, { candle: candles[i]!, index: i });
    }
    candlesByTimeRef.current = map;
    drawingsPrimitiveRef.current?.setCandles(candles);
    backtestPrimitiveRef.current?.setCandles(candles);
  }, [candles]);

  useEffect(() => {
    backtestPrimitiveRef.current?.setTrades(backtestTrades);
  }, [backtestTrades]);

  useEffect(() => {
    backtestPrimitiveRef.current?.setHighlightedTradeId(highlightedBacktestTradeId);
  }, [highlightedBacktestTradeId]);

  // One-shot navigation to a requested backtest trade timestamp (never re-locks viewport on live ticks)
  useEffect(() => {
    if (!focusTradeTime) {
      appliedFocusKeyRef.current = null;
      return;
    }
    if (
      loading ||
      !chartRef.current ||
      candles.length === 0 ||
      pendingViewportFitRef.current
    ) {
      return;
    }

    const focusKey = `${symbol}:${timeframe}:${focusTradeTime}:${highlightedBacktestTradeId ?? 'all'}`;
    if (appliedFocusKeyRef.current === focusKey) {
      return;
    }

    const entry = candlesByTimeRef.current.get(focusTradeTime);
    const centerIdx =
      entry?.index ?? candles.findIndex((c) => c.time >= focusTradeTime);
    if (centerIdx < 0) return;

    const leftBars = highlightedBacktestTradeId ? 60 : 140;
    const rightBars = highlightedBacktestTradeId ? 60 : 20;
    const from = Math.max(0, centerIdx - leftBars);
    const to = Math.min(candles.length + 8, centerIdx + rightBars);

    const rafId = requestAnimationFrame(() => {
      if (appliedFocusKeyRef.current === focusKey) return;
      appliedFocusKeyRef.current = focusKey;
      try {
        chartRef.current?.timeScale().setVisibleLogicalRange({ from, to });
      } catch {
        // Ignore if chart not ready
      }
      latestRef.current.onConsumeFocusTrade?.();
    });

    return () => cancelAnimationFrame(rafId);
  }, [focusTradeTime, highlightedBacktestTradeId, symbol, timeframe, loading, candles]);

  // Synchronize Normal/Log & Vertical AutoScale options without rewriting series data or time range
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    const isLog = priceScaleMode === 'logarithmic';
    drawingsPrimitiveRef.current?.setIsLogarithmic(isLog);
    backtestPrimitiveRef.current?.setIsLogarithmic(isLog);
    chart.timeScale().applyOptions({
      shiftVisibleRangeOnNewBar: autoScaleEnabled,
    });
    syncPanePriceScales(
      chart,
      isLog,
      autoScaleEnabled,
      panesWithLeftScaleRef.current,
      lastScaleSyncSigRef
    );
    requestAnimationFrame(() => {
      measurePaneRects();
    });
  }, [priceScaleMode, autoScaleEnabled, measurePaneRects]);

  // Synchronize Price Series (Panel 0: Candles / Heikin Ashi / Line + paintCandles)
  useEffect(() => {
    const chart = chartRef.current;
    const primitive = drawingsPrimitiveRef.current;
    if (!chart || !primitive) return;

    const viewportKey = `${symbol}::${timeframe}`;
    if (prevViewportKeyRef.current !== viewportKey) {
      prevViewportKeyRef.current = viewportKey;
      pendingViewportFitRef.current = true;
      pendingViewportOldCandlesRef.current = prevCandlesRef.current;
      initializedScalesRef.current.clear();
      lastScaleSyncSigRef.current = '';
    }

    const newDataArrivedForViewport =
      pendingViewportFitRef.current &&
      candles.length > 0 &&
      candles !== pendingViewportOldCandlesRef.current;
    const isInitialDataLoad = prevCandlesLenRef.current === 0 && candles.length > 0;
    const shouldAutoFitInitial = newDataArrivedForViewport || isInitialDataLoad;

    if (pointerDownInChartRef.current && !shouldAutoFitInitial) {
      pendingDeferredSyncRef.current = true;
      return;
    }

    const targetKind = seriesMode === 'line' ? 'line' : 'candlestick';
    const minMove = Math.pow(10, -Math.max(0, Math.min(6, pricePrecision)));
    let seriesRecreated = false;

    // Recreate Pane 0 main price series when switching Candlestick <-> Line.
    // Add the replacement series BEFORE removing the old one so LWC never deletes Pane 0.
    if (priceSeriesKindRef.current !== targetKind || !priceSeriesRef.current) {
      seriesRecreated = true;
      chart.panes()[0]?.setPreserveEmptyPane(true);
      const oldSeries = priceSeriesRef.current;

      const newSeries =
        targetKind === 'line'
          ? chart.addSeries(
              LineSeries,
              {
                color: CANDLETRACKER_THEME.accent,
                lineWidth: 2,
                priceFormat: { type: 'price', precision: pricePrecision, minMove },
                lastValueVisible: true,
                priceLineVisible: true,
              },
              0
            )
          : chart.addSeries(
              CandlestickSeries,
              {
                upColor: CANDLETRACKER_THEME.bullish,
                downColor: CANDLETRACKER_THEME.bearish,
                borderVisible: true,
                borderUpColor: CANDLETRACKER_THEME.bullish,
                borderDownColor: CANDLETRACKER_THEME.bearish,
                wickVisible: true,
                wickUpColor: CANDLETRACKER_THEME.bullishAlt,
                wickDownColor: CANDLETRACKER_THEME.bearishAlt,
                priceFormat: { type: 'price', precision: pricePrecision, minMove },
              },
              0
            );

      if (oldSeries) {
        try {
          oldSeries.detachPrimitive(primitive);
        } catch {
          // Ignore detach if already gone
        }
        if (backtestPrimitiveRef.current) {
          try {
            oldSeries.detachPrimitive(backtestPrimitiveRef.current);
          } catch {
            // Ignore detach if already gone
          }
        }
        try {
          chart.removeSeries(oldSeries);
        } catch {
          // Ignore remove if already gone
        }
      }

      newSeries.setSeriesOrder(0);
      newSeries.attachPrimitive(primitive);
      if (backtestPrimitiveRef.current) {
        newSeries.attachPrimitive(backtestPrimitiveRef.current);
      }
      priceSeriesRef.current = newSeries;
      priceSeriesKindRef.current = targetKind;
    } else {
      priceSeriesRef.current.applyOptions({
        priceFormat: { type: 'price', precision: pricePrecision, minMove },
      });
    }

    const priceSeries = priceSeriesRef.current;

    // Resolve optional candleColors from visible indicators (e.g., ML RSI paintCandles)
    let colorMap: Map<number, CandleColorOverride> | null = null;
    for (const inst of indicators) {
      if (!inst.visible) continue;
      const res = indicatorResults.get(inst.instanceId);
      if (res?.candleColors && res.candleColors.length > 0) {
        colorMap = new Map();
        for (const item of res.candleColors) {
          colorMap.set(item.time, item);
        }
        break;
      }
    }
    const colorSig = computeColorSignature(colorMap);
    const seriesModeChanged = prevSeriesModeRef.current !== seriesMode;
    const colorChanged = prevColorSigRef.current !== colorSig;
    const prevCandles = prevCandlesRef.current;

    const isTailUpdate =
      !shouldAutoFitInitial &&
      !pendingViewportFitRef.current &&
      !seriesRecreated &&
      !seriesModeChanged &&
      !colorChanged &&
      prevCandles.length > 0 &&
      candles.length >= prevCandles.length &&
      candles.length - prevCandles.length <= 1 &&
      candles[0]?.time === prevCandles[0]?.time &&
      candles[candles.length - 1]!.time >= prevCandles[prevCandles.length - 1]!.time;

    if (isTailUpdate) {
      const prevLast = prevCandles[prevCandles.length - 1]!;
      const nextLast = candles[candles.length - 1]!;
      const tailChanged =
        candles.length !== prevCandles.length ||
        nextLast.time !== prevLast.time ||
        nextLast.open !== prevLast.open ||
        nextLast.high !== prevLast.high ||
        nextLast.low !== prevLast.low ||
        nextLast.close !== prevLast.close;

      if (tailChanged) {
        if (targetKind === 'line') {
          (priceSeries as ISeriesApi<'Line', Time>).update({
            time: nextLast.time as Time,
            value: nextLast.close,
          });
        } else {
          const candleSeries = priceSeries as ISeriesApi<'Candlestick', Time>;
          const sourceBars = seriesMode === 'heikin-ashi' ? heikinAshi(candles) : candles;
          if (candles.length > prevCandles.length && sourceBars.length >= 2) {
            const prevHa = sourceBars[sourceBars.length - 2]!;
            candleSeries.update(toCandlestickData([prevHa], colorMap)[0]!);
          }
          const lastBar = sourceBars[sourceBars.length - 1]!;
          candleSeries.update(toCandlestickData([lastBar], colorMap)[0]!);
        }
      }

      prevCandlesRef.current = candles;
      prevCandlesLenRef.current = candles.length;
      computeLegendSnapshot(hoveredTimeRef.current);
      return;
    }

    // Full setData path (viewport switch, initial load, series mode change, color change, or full history reload)
    const savedRange = shouldAutoFitInitial
      ? null
      : chart.timeScale().getVisibleLogicalRange();

    const isLog = latestRef.current.priceScaleMode === 'logarithmic';
    if (shouldAutoFitInitial) {
      pendingViewportFitRef.current = false;
      pendingViewportOldCandlesRef.current = null;
      const fitOnce = new Set<string>(['0:right', '0:left']);
      for (let i = 1; i < chart.panes().length; i += 1) {
        fitOnce.add(`${i}:right`);
        fitOnce.add(`${i}:left`);
      }
      syncPanePriceScales(
        chart,
        isLog,
        latestRef.current.autoScaleEnabled,
        panesWithLeftScaleRef.current,
        lastScaleSyncSigRef,
        fitOnce
      );
      initializedScalesRef.current.add('0:right');
      initializedScalesRef.current.add('0:left');
    }

    if (targetKind === 'line') {
      const lineSeries = priceSeries as ISeriesApi<'Line', Time>;
      lineSeries.setData(
        candles.map((c) => ({
          time: c.time as Time,
          value: c.close,
        }))
      );
    } else {
      const candleSeries = priceSeries as ISeriesApi<'Candlestick', Time>;
      const sourceBars = seriesMode === 'heikin-ashi' ? heikinAshi(candles) : candles;
      candleSeries.setData(toCandlestickData(sourceBars, colorMap));
    }

    prevCandlesRef.current = candles;
    prevCandlesLenRef.current = candles.length;
    prevSeriesModeRef.current = seriesMode;
    prevColorSigRef.current = colorSig;

    if (candles.length > 0) {
      if (shouldAutoFitInitial) {
        const visibleBars = Math.min(candles.length, 160);
        chart.timeScale().setVisibleLogicalRange({
          from: Math.max(-2, candles.length - visibleBars),
          to: candles.length + 6,
        });
      } else if (savedRange) {
        chart.timeScale().setVisibleLogicalRange(savedRange);
      }
    }

    primitive.requestUpdate();
    computeLegendSnapshot(hoveredTimeRef.current);
    requestAnimationFrame(() => {
      if (shouldAutoFitInitial && !latestRef.current.autoScaleEnabled) {
        syncPanePriceScales(
          chart,
          latestRef.current.priceScaleMode === 'logarithmic',
          false,
          panesWithLeftScaleRef.current,
          lastScaleSyncSigRef
        );
      }
      measurePaneRects();
    });
  }, [
    symbol,
    timeframe,
    candles,
    seriesMode,
    pricePrecision,
    indicators,
    indicatorResults,
    deferredSyncSeq,
    computeLegendSnapshot,
    measurePaneRects,
  ]);

  // Synchronize Drawings Primitive state
  useEffect(() => {
    const primitive = drawingsPrimitiveRef.current;
    if (!primitive) return;
    primitive.setDrawings(drawings);
    primitive.setSelectedDrawingId(selectedDrawingId);
    primitive.setDrawingsVisible(drawingsVisible);
  }, [drawings, selectedDrawingId, drawingsVisible]);

  // Synchronize Multi-Panel Indicators (Overlay on Pane 0 + Separate Panes 1..N)
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;

    if (pointerDownInChartRef.current) {
      pendingDeferredSyncRef.current = true;
      return;
    }

    const savedRangeBeforeIndicators = chart.timeScale().getVisibleLogicalRange();
    let didUseFullSetData = false;
    const newlyCreatedScales = new Set<string>();
    const currentLastCandleTime =
      candles.length > 0 ? candles[candles.length - 1]!.time : null;

    const mountedMap = mountedIndicatorsRef.current;

    const unmountIndicator = (mounted: MountedIndicator) => {
      for (const { series, line } of mounted.priceLines) {
        try {
          series.removePriceLine(line);
        } catch {
          // Ignore already removed
        }
      }
      if (mounted.markersApi) {
        try {
          mounted.markersApi.detach();
        } catch {
          // Ignore
        }
      }
      if (mounted.divergencePrimitive && mounted.primarySeries) {
        try {
          mounted.primarySeries.detachPrimitive(mounted.divergencePrimitive);
        } catch {
          // Ignore
        }
      }
      for (const entry of mounted.plots.values()) {
        try {
          chart.removeSeries(entry.series);
        } catch {
          // Ignore
        }
      }
    };

    const separateOrderList: string[] = [];
    const targetPaneIndexById = new Map<string, number>();
    const targetScaleById = new Map<string, 'left' | 'right'>();
    const panesWithLeftScale = new Set<number>();
    let nextSeparatePane = 1;

    // Pass 1: assign panes to overlay (0) and standalone separate indicators (1..N)
    for (const inst of indicators) {
      const def = indicatorDefinitions.get(inst.indicatorId);
      const res = indicatorResults.get(inst.instanceId);
      const paneTarget = res?.pane ?? def?.pane ?? 'separate';
      if (paneTarget === 'overlay') {
        targetPaneIndexById.set(inst.instanceId, 0);
        targetScaleById.set(inst.instanceId, inst.priceScaleSide ?? 'right');
      } else if (!inst.mergedIntoInstanceId) {
        targetPaneIndexById.set(inst.instanceId, nextSeparatePane);
        const side = inst.priceScaleSide ?? 'right';
        targetScaleById.set(inst.instanceId, side);
        if (side === 'left') panesWithLeftScale.add(nextSeparatePane);
        separateOrderList.push(`${inst.instanceId}:${nextSeparatePane}:${side}`);
        nextSeparatePane += 1;
      }
    }

    // Pass 2: assign merged separate indicators into their host's pane (defaulting to left Y-axis)
    for (const inst of indicators) {
      if (targetPaneIndexById.has(inst.instanceId)) continue;
      const hostId = inst.mergedIntoInstanceId;
      const hostPane = hostId ? targetPaneIndexById.get(hostId) : undefined;
      if (hostPane !== undefined && hostPane > 0) {
        targetPaneIndexById.set(inst.instanceId, hostPane);
        const side = inst.priceScaleSide ?? 'left';
        targetScaleById.set(inst.instanceId, side);
        if (side === 'left') panesWithLeftScale.add(hostPane);
        separateOrderList.push(`${inst.instanceId}:${hostPane}:${side}`);
      } else {
        targetPaneIndexById.set(inst.instanceId, nextSeparatePane);
        const side = inst.priceScaleSide ?? 'right';
        targetScaleById.set(inst.instanceId, side);
        if (side === 'left') panesWithLeftScale.add(nextSeparatePane);
        separateOrderList.push(`${inst.instanceId}:${nextSeparatePane}:${side}`);
        nextSeparatePane += 1;
      }
    }

    panesWithLeftScaleRef.current = panesWithLeftScale;

    const newSeparateOrderSig = separateOrderList.join('|');
    const separateOrderChanged =
      lastSeparateOrderSigRef.current !== '' &&
      lastSeparateOrderSigRef.current !== newSeparateOrderSig;
    lastSeparateOrderSigRef.current = newSeparateOrderSig;

    // When separate panes reorder or merge/unmerge, clear sub-pane scale initialization
    // so moved indicators (e.g. AO <-> ML RSI) re-fit cleanly instead of inheriting an old pane's Y-range.
    if (separateOrderChanged) {
      for (const key of Array.from(initializedScalesRef.current)) {
        if (!key.startsWith('0:')) {
          initializedScalesRef.current.delete(key);
        }
      }
      lastScaleSyncSigRef.current = '';
    }

    // Remove stale or structurally changed indicators first (or all separate if pane order shifted)
    const activeIds = new Set(indicators.map((i) => i.instanceId));
    for (const [id, mounted] of Array.from(mountedMap.entries())) {
      const inst = indicators.find((i) => i.instanceId === id);
      const res = indicatorResults.get(id);
      const targetPane = targetPaneIndexById.get(id);
      const targetScale = targetScaleById.get(id) ?? 'right';
      const nextSig = buildLayoutSignature(targetPane ?? -1, targetScale, res);

      const shouldUnmount =
        !activeIds.has(id) ||
        !inst ||
        mounted.layoutSignature !== nextSig ||
        (separateOrderChanged && mounted.paneTarget === 'separate');

      if (shouldUnmount) {
        unmountIndicator(mounted);
        mountedMap.delete(id);
      }
    }

    const containerHeight = containerRef.current?.clientHeight ?? 700;
    let anySeparatePaneCreated = false;
    const separateTargetHeights = new Map<number, number>();

    // Mount or update in exact pane order so Lightweight Charts assigns panes 1..N cleanly
    for (const inst of indicators) {
      const def = indicatorDefinitions.get(inst.indicatorId);
      const res = indicatorResults.get(inst.instanceId);
      const paneTarget = res?.pane ?? def?.pane ?? 'separate';
      const paneIndex = targetPaneIndexById.get(inst.instanceId) ?? 0;
      const priceScaleId = targetScaleById.get(inst.instanceId) ?? 'right';
      const layoutSignature = buildLayoutSignature(paneIndex, priceScaleId, res);

      let mounted = mountedMap.get(inst.instanceId);
      const needsCreate = !mounted;

      if (!mounted) {
        mounted = {
          instanceId: inst.instanceId,
          indicatorId: inst.indicatorId,
          paneTarget,
          paneIndex,
          priceScaleId,
          visible: inst.visible,
          plots: new Map(),
          priceLines: [],
          primarySeries: null,
          markersApi: null,
          divergencePrimitive: null,
          valueMaps: new Map(),
          layoutSignature,
        };
        mountedMap.set(inst.instanceId, mounted);
      }

      if (!res) {
        mounted.valueMaps.clear();
        continue;
      }

      // 1) Create / Update canvas series for non-hline, non-data-window plots
      const canvasPlots = res.plots.filter(
        (p) => p.style !== 'hline' && p.display !== 'data-window'
      );

      if (needsCreate) {
        let firstFallbackSeries: ISeriesApi<SeriesType, Time> | null = null;
        for (const plot of canvasPlots) {
          const isPlotVisible = inst.visible && plot.display !== 'none';
          const lineWidth = mapLineWidth(plot.lineWidth);
          const lineStyle = mapLineStyle(plot.lineStyle);
          const plotPaneIndex = plot.forceOverlay ? 0 : paneIndex;
          const plotScaleId = plot.forceOverlay ? 'right' : priceScaleId;

          let series: ISeriesApi<'Line' | 'Histogram' | 'Area' | 'Baseline', Time>;

          if (plot.style === 'columns' || plot.style === 'histogram') {
            const hideAxisTag = plot.legendLabel === '';
            series = chart.addSeries(
              HistogramSeries,
              {
                color: plot.color,
                base: 0,
                priceScaleId: plotScaleId,
                visible: isPlotVisible,
                lastValueVisible: isPlotVisible && plotPaneIndex > 0 && !hideAxisTag,
                priceLineVisible: false,
              },
              plotPaneIndex
            );
          } else if (plot.style === 'area') {
            if (plotPaneIndex > 0) {
              const basePrice =
                plot.constantValue !== undefined && Number.isFinite(plot.constantValue)
                  ? plot.constantValue
                  : 0;
              series = chart.addSeries(
                BaselineSeries,
                {
                  baseValue: { type: 'price', price: basePrice },
                  topLineColor: plot.color,
                  topFillColor1: withHexAlpha(plot.color, 'D9'),
                  topFillColor2: withHexAlpha(plot.color, '55'),
                  bottomLineColor: plot.color,
                  bottomFillColor1: withHexAlpha(plot.color, '55'),
                  bottomFillColor2: withHexAlpha(plot.color, 'C0'),
                  lineWidth,
                  lineStyle,
                  priceScaleId: plotScaleId,
                  visible: isPlotVisible,
                  lastValueVisible: isPlotVisible,
                  priceLineVisible: false,
                },
                plotPaneIndex
              );
            } else {
              series = chart.addSeries(
                AreaSeries,
                {
                  lineColor: plot.color,
                  topColor: withHexAlpha(plot.color, '99'),
                  bottomColor: withHexAlpha(plot.color, '14'),
                  lineWidth,
                  lineStyle,
                  priceScaleId: plotScaleId,
                  visible: isPlotVisible,
                  lastValueVisible: false,
                  priceLineVisible: false,
                },
                plotPaneIndex
              );
            }
          } else if (plot.style === 'circles') {
            series = chart.addSeries(
              LineSeries,
              {
                color: plot.color,
                lineVisible: false,
                pointMarkersVisible: true,
                pointMarkersRadius: Math.max(3, Math.round((plot.lineWidth ?? 4) * 1.1)),
                priceScaleId: plotScaleId,
                visible: isPlotVisible,
                lastValueVisible: false,
                priceLineVisible: false,
                crosshairMarkerVisible: false,
              },
              plotPaneIndex
            );
          } else {
            series = chart.addSeries(
              LineSeries,
              {
                color: plot.color,
                lineWidth,
                lineStyle,
                priceScaleId: plotScaleId,
                visible: isPlotVisible,
                lastValueVisible: isPlotVisible && plotPaneIndex > 0,
                priceLineVisible: false,
              },
              plotPaneIndex
            );
          }

          mounted.plots.set(plot.id, {
            style: plot.style,
            targetPaneIndex: plotPaneIndex,
            series,
            lastPoints: [],
            lastVisualSig: '',
          });
          if (!firstFallbackSeries) {
            firstFallbackSeries = series;
          }
          if (!mounted.primarySeries && !plot.forceOverlay) {
            mounted.primarySeries = series;
          }
        }
        if (!mounted.primarySeries && firstFallbackSeries) {
          mounted.primarySeries = firstFallbackSeries;
        }

        // Fallback invisible anchor series if an indicator only produces hlines
        if (!mounted.primarySeries && res.plots.some((p) => p.style === 'hline')) {
          const anchorSeries = chart.addSeries(
            LineSeries,
            {
              color: 'transparent',
              lineVisible: false,
              priceScaleId,
              lastValueVisible: false,
              priceLineVisible: false,
              crosshairMarkerVisible: false,
              visible: inst.visible,
            },
            paneIndex
          );
          mounted.plots.set('__hline_anchor__', {
            style: 'line',
            targetPaneIndex: paneIndex,
            series: anchorSeries,
            lastPoints: [],
            lastVisualSig: '',
          });
          mounted.primarySeries = anchorSeries;
        }
      }

      const scaleKey = `${paneIndex}:${priceScaleId}`;
      const resultMatchesCurrentCandles =
        !pendingViewportFitRef.current &&
        currentLastCandleTime !== null &&
        canvasPlots.some(
          (p) =>
            p.data.length > 0 &&
            p.data[p.data.length - 1]?.time === currentLastCandleTime
        );
      if (paneIndex > 0 && resultMatchesCurrentCandles && !initializedScalesRef.current.has(scaleKey)) {
        newlyCreatedScales.add(scaleKey);
      }

      // Update plot data incrementally when only the tail bar changed; avoid full setData resets
      for (const plot of canvasPlots) {
        const entry = mounted.plots.get(plot.id);
        if (!entry) continue;
        const plotPaneIndex = entry.targetPaneIndex;
        const isPlotVisible = inst.visible && plot.display !== 'none';
        const lineWidth = mapLineWidth(plot.lineWidth);
        const lineStyle = mapLineStyle(plot.lineStyle);
        const basePrice =
          plot.constantValue !== undefined && Number.isFinite(plot.constantValue)
            ? plot.constantValue
            : 0;
        const visualSig = `${plot.style}:${plot.color}:${lineWidth}:${lineStyle}:${isPlotVisible ? 1 : 0}:${plotPaneIndex > 0 ? 1 : 0}:${basePrice}`;
        const visualChanged = entry.lastVisualSig !== visualSig;

        if (visualChanged) {
          entry.lastVisualSig = visualSig;
          if (plot.style === 'columns' || plot.style === 'histogram') {
            const hideAxisTag = plot.legendLabel === '';
            (entry.series as ISeriesApi<'Histogram', Time>).applyOptions({
              color: plot.color,
              visible: isPlotVisible,
              lastValueVisible: isPlotVisible && plotPaneIndex > 0 && !hideAxisTag,
            });
          } else if (plot.style === 'area') {
            if (plotPaneIndex > 0) {
              (entry.series as ISeriesApi<'Baseline', Time>).applyOptions({
                baseValue: { type: 'price', price: basePrice },
                topLineColor: plot.color,
                topFillColor1: withHexAlpha(plot.color, 'D9'),
                topFillColor2: withHexAlpha(plot.color, '55'),
                bottomLineColor: plot.color,
                bottomFillColor1: withHexAlpha(plot.color, '55'),
                bottomFillColor2: withHexAlpha(plot.color, 'C0'),
                lineWidth,
                lineStyle,
                visible: isPlotVisible,
                lastValueVisible: isPlotVisible,
              });
            } else {
              (entry.series as ISeriesApi<'Area', Time>).applyOptions({
                lineColor: plot.color,
                topColor: withHexAlpha(plot.color, '99'),
                bottomColor: withHexAlpha(plot.color, '14'),
                lineWidth,
                lineStyle,
                visible: isPlotVisible,
                lastValueVisible: false,
              });
            }
          } else if (plot.style === 'circles') {
            (entry.series as ISeriesApi<'Line', Time>).applyOptions({
              color: plot.color,
              lineVisible: false,
              pointMarkersVisible: true,
              pointMarkersRadius: Math.max(3, Math.round((plot.lineWidth ?? 4) * 1.1)),
              visible: isPlotVisible,
            });
          } else {
            (entry.series as ISeriesApi<'Line', Time>).applyOptions({
              color: plot.color,
              lineWidth,
              lineStyle,
              visible: isPlotVisible,
              lastValueVisible: isPlotVisible && plotPaneIndex > 0,
            });
          }
        }

        const prevPts = entry.lastPoints;
        const nextPts = plot.data;
        let canSkip = false;
        let canTailUpdate = false;

        if (prevPts.length > 0 && (nextPts.length === prevPts.length || nextPts.length === prevPts.length + 1)) {
          const prefixLen = prevPts.length - 1;
          let prefixMatch = true;
          for (let i = 0; i < prefixLen; i += 1) {
            if (!plotPointsEqual(prevPts[i]!, nextPts[i]!)) {
              prefixMatch = false;
              break;
            }
          }
          if (prefixMatch) {
            if (nextPts.length === prevPts.length) {
              if (plotPointsEqual(prevPts[prefixLen]!, nextPts[prefixLen]!)) {
                canSkip = true;
              } else if (nextPts[prefixLen]!.time >= prevPts[prefixLen]!.time) {
                canTailUpdate = true;
              }
            } else if (nextPts[nextPts.length - 1]!.time >= prevPts[prefixLen]!.time) {
              canTailUpdate = true;
            }
          }
        }

        if (!canSkip) {
          if (canTailUpdate) {
            const indicesToPush =
              nextPts.length > prevPts.length
                ? [prevPts.length - 1, nextPts.length - 1]
                : [nextPts.length - 1];
            for (const idx of indicesToPush) {
              const pt = nextPts[idx]!;
              if (plot.style === 'columns' || plot.style === 'histogram') {
                (entry.series as ISeriesApi<'Histogram', Time>).update(toSingleHistogramPoint(pt));
              } else if (plot.style === 'area' && plotPaneIndex > 0) {
                (entry.series as ISeriesApi<'Baseline', Time>).update(
                  toSingleLinePoint(pt) as BaselineData<Time> | WhitespaceData<Time>
                );
              } else {
                (entry.series as ISeriesApi<'Line' | 'Area', Time>).update(toSingleLinePoint(pt));
              }
            }
          } else {
            didUseFullSetData = true;
            if (plot.style === 'columns' || plot.style === 'histogram') {
              (entry.series as ISeriesApi<'Histogram', Time>).setData(toHistogramData(plot));
            } else if (plot.style === 'area' && plotPaneIndex > 0) {
              (entry.series as ISeriesApi<'Baseline', Time>).setData(
                toLineData(plot) as Array<BaselineData<Time> | WhitespaceData<Time>>
              );
            } else {
              (entry.series as ISeriesApi<'Line' | 'Area', Time>).setData(toLineData(plot));
            }
          }
          entry.lastPoints = nextPts.map((pt) => ({
            time: pt.time,
            value: pt.value,
            ...(pt.color ? { color: pt.color } : {}),
          }));
        }
      }

      // Collect target heights for standalone separate panes; apply all stretch factors together after the loop
      // so sequential setHeight() calls don't steal height from earlier indicator panes.
      if (paneTarget === 'separate' && !inst.mergedIntoInstanceId) {
        if (needsCreate) {
          anySeparatePaneCreated = true;
        }
        const userSavedHeight = paneHeightsRef.current.get(inst.instanceId);
        if (userSavedHeight !== undefined) {
          separateTargetHeights.set(paneIndex, userSavedHeight);
        } else {
          const desired = inst.paneHeight ?? def?.defaultHeight ?? 170;
          const maxAllowed = Math.max(105, Math.floor(containerHeight * 0.28));
          const appliedHeight = Math.min(desired, maxAllowed);
          separateTargetHeights.set(paneIndex, appliedHeight);
          paneHeightsRef.current.set(inst.instanceId, appliedHeight);
        }
      }

      // 2) Re-sync hline PriceLines on primarySeries
      for (const { series, line } of mounted.priceLines) {
        try {
          series.removePriceLine(line);
        } catch {
          // Ignore
        }
      }
      mounted.priceLines = [];
      if (mounted.primarySeries) {
        const hlinePlots = res.plots.filter((p) => p.style === 'hline');
        for (const hplot of hlinePlots) {
          const price =
            hplot.constantValue ??
            hplot.data.find((d) => d.value !== null && Number.isFinite(d.value))?.value;
          if (price === undefined || price === null || !Number.isFinite(price)) continue;
          const lineVisible = inst.visible && hplot.display !== 'none';
          const priceLine = mounted.primarySeries.createPriceLine({
            price,
            color: hplot.color,
            lineWidth: mapLineWidth(hplot.lineWidth ?? 1),
            lineStyle: mapLineStyle(hplot.lineStyle ?? 'dashed'),
            lineVisible,
            axisLabelVisible: false,
            title: '',
          });
          mounted.priceLines.push({ series: mounted.primarySeries, line: priceLine });
        }
      }

      // 3) Sync Markers (`createSeriesMarkers`)
      const targetMarkerSeries = mounted.primarySeries;
      if (targetMarkerSeries) {
        if (!mounted.markersApi) {
          mounted.markersApi = createSeriesMarkers(targetMarkerSeries, [], {
            autoScale: true,
            zOrder: 'aboveSeries',
          });
        }
        const sortedMarkers: SeriesMarker<Time>[] = inst.visible
          ? [...res.markers]
              .sort((a, b) => a.time - b.time)
              .map((m) => ({
                time: m.time as Time,
                position: m.position,
                shape: mapMarkerShape(m.shape),
                color: m.color,
                ...(m.text ? { text: m.text } : {}),
                ...(m.size ? { size: m.size } : {}),
                ...(m.id ? { id: m.id } : {}),
              }))
          : [];
        mounted.markersApi.setMarkers(sortedMarkers);
      }

      // 4) Sync Divergences (`DivergencePrimitive`)
      if (mounted.primarySeries) {
        if (!mounted.divergencePrimitive) {
          mounted.divergencePrimitive = new DivergencePrimitive();
          mounted.primarySeries.attachPrimitive(mounted.divergencePrimitive);
        }
        mounted.divergencePrimitive.setVisible(inst.visible);
        mounted.divergencePrimitive.setData(res.divergences ?? [], candles);
      }

      // 5) Build legend value lookup maps (including display === 'data-window' like ADX Real!)
      mounted.valueMaps.clear();
      for (const plot of res.plots) {
        if (plot.style === 'hline' || plot.style === 'circles' || plot.legendLabel === '') continue;
        const byTime = new Map<number, number | null>();
        for (const pt of plot.data) {
          byTime.set(pt.time, pt.value);
        }
        mounted.valueMaps.set(plot.id, {
          label: plot.legendLabel ?? plot.title,
          color: plot.display === 'data-window' ? '#E6EDF3' : plot.color,
          display: plot.display ?? 'pane',
          byTime,
          latestValue: getLatestFinitePlotValue(plot),
        });
      }

      mounted.paneIndex = paneIndex;
      mounted.visible = inst.visible;
      mounted.layoutSignature = layoutSignature;
    }

    // Collect optional Pine-style HUD tables from visible indicators
    const nextTables: IndicatorTableReadout[] = [];
    for (const inst of indicators) {
      if (!inst.visible) continue;
      const res = indicatorResults.get(inst.instanceId);
      if (!res?.table || res.table.rows.length === 0) continue;
      const def = indicatorDefinitions.get(inst.indicatorId);
      const mounted = mountedMap.get(inst.instanceId);
      nextTables.push({
        instanceId: inst.instanceId,
        indicatorId: inst.indicatorId,
        title: inst.customTitle?.trim() || def?.shortName || def?.name || inst.indicatorId,
        paneIndex: res.table.forceOverlay !== false ? 0 : (mounted?.paneIndex ?? 0),
        table: res.table,
      });
    }
    setIndicatorTables(nextTables);

    if (didUseFullSetData && savedRangeBeforeIndicators && prevCandlesLenRef.current > 0) {
      chart.timeScale().setVisibleLogicalRange(savedRangeBeforeIndicators);
    }

    if (
      maximizedPaneIndexRef.current !== null &&
      (separateOrderChanged || maximizedPaneIndexRef.current >= chart.panes().length)
    ) {
      preMaximizeStretchFactorsRef.current = null;
      maximizedPaneIndexRef.current = null;
      setMaximizedPaneIndex(null);
    }

    if (
      anySeparatePaneCreated &&
      maximizedPaneIndexRef.current === null &&
      separateTargetHeights.size > 0
    ) {
      const panes = chart.panes();
      const timeAxisAndBorders = 32 + Math.max(0, panes.length - 1);
      const available = Math.max(280, containerHeight - timeAxisAndBorders);
      let totalSub = 0;
      for (const h of separateTargetHeights.values()) totalSub += h;
      const minMainHeight = Math.max(160, Math.floor(available * 0.35));
      const maxSubBudget = Math.max(90, available - minMainHeight);
      const subScale = totalSub > maxSubBudget ? maxSubBudget / totalSub : 1;
      const mainHeight = Math.max(minMainHeight, available - totalSub * subScale);

      panes[0]?.setStretchFactor(mainHeight);
      for (const [pIdx, h] of separateTargetHeights.entries()) {
        panes[pIdx]?.setStretchFactor(Math.max(85, Math.round(h * subScale)));
      }
    }

    syncPanePriceScales(
      chart,
      latestRef.current.priceScaleMode === 'logarithmic',
      latestRef.current.autoScaleEnabled,
      panesWithLeftScale,
      lastScaleSyncSigRef,
      newlyCreatedScales.size > 0 ? newlyCreatedScales : undefined
    );
    for (const sKey of newlyCreatedScales) {
      initializedScalesRef.current.add(sKey);
    }

    requestAnimationFrame(() => {
      if (newlyCreatedScales.size > 0 && !latestRef.current.autoScaleEnabled) {
        syncPanePriceScales(
          chart,
          latestRef.current.priceScaleMode === 'logarithmic',
          false,
          panesWithLeftScaleRef.current,
          lastScaleSyncSigRef
        );
      }
      measurePaneRects();
      computeLegendSnapshot(hoveredTimeRef.current);
    });
  }, [
    indicators,
    indicatorResults,
    indicatorDefinitions,
    candles,
    deferredSyncSeq,
    containerRef,
    measurePaneRects,
    computeLegendSnapshot,
  ]);

  // Pointer & Keyboard interaction for unlimited Drawing Tools (Mouse + Touch + Playwright)
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    type InteractionState =
      | { kind: 'idle' }
      | {
          kind: 'creating-first';
          tool: DrawingToolType;
          downPoint: ScreenPoint;
          draft: DrawingObject;
          movedPastClickThreshold: boolean;
        }
      | {
          kind: 'placing-second';
          tool: 'trendline' | 'ruler' | 'channel';
          draft: DrawingObject;
        }
      | {
          kind: 'placing-third';
          draft: DrawingObject;
        }
      | {
          kind: 'dragging-brush';
          draft: DrawingObject;
          lastPoint: ScreenPoint;
        }
      | {
          kind: 'dragging-anchor';
          drawing: DrawingObject;
          anchorIndex: number;
          draft: DrawingObject;
        }
      | {
          kind: 'dragging-body';
          drawing: DrawingObject;
          startPoint: ScreenPoint;
          draft: DrawingObject;
        };

    let state: InteractionState = { kind: 'idle' };

    const setScrollScaleEnabled = (enabled: boolean) => {
      chartRef.current?.applyOptions({
        handleScroll: enabled,
        handleScale: enabled,
      });
    };

    const getPane0LocalPoint = (
      clientX: number,
      clientY: number
    ): { point: ScreenPoint; inside: boolean } | null => {
      const chart = chartRef.current;
      if (!chart) return null;
      const pane0 = chart.panes()[0];
      const paneEl = pane0?.getHTMLElement();
      const size = chart.paneSize(0);
      if (size.width <= 0 || size.height <= 0) return null;

      const leftScaleW = chart.priceScale('left', 0).width();
      const baseRect = paneEl?.getBoundingClientRect() ?? container.getBoundingClientRect();
      const x = clientX - baseRect.left - leftScaleW;
      const y = clientY - baseRect.top;
      const inside = x >= 0 && x <= size.width && y >= 0 && y <= size.height;
      return { point: { x, y }, inside };
    };

    const toSnappedAnchor = (pt: ScreenPoint): DrawingAnchor | null => {
      const primitive = drawingsPrimitiveRef.current;
      if (!primitive) return null;
      const projection = primitive.buildProjection();
      if (!projection) return null;

      const clamped: ScreenPoint = {
        x: Math.max(0, Math.min(projection.width, pt.x)),
        y: Math.max(0, Math.min(projection.height, pt.y)),
      };
      const raw = screenPointToAnchor(clamped, projection);
      if (!raw) return null;

      if (latestRef.current.magnetEnabled && latestRef.current.candles.length > 0) {
        const snapped = snapToNearestOhlc(
          raw.time,
          raw.price,
          latestRef.current.candles,
          projection.priceToY,
          clamped.y
        );
        return { time: snapped.time, price: snapped.price };
      }

      return raw;
    };

    const makeBaseDrawing = (
      tool: DrawingToolType,
      anchors: DrawingAnchor[],
      text?: string
    ): DrawingObject => {
      const now = Date.now();
      return {
        id: createId(`draw-${tool}`),
        symbol: latestRef.current.symbol,
        tool,
        anchors,
        style: { ...latestRef.current.defaultDrawingStyle },
        ...(text !== undefined ? { text } : {}),
        locked: false,
        visible: true,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      };
    };

    const finishDraft = (finalDrawing: DrawingObject) => {
      drawingsPrimitiveRef.current?.setDraftDrawing(null);
      state = { kind: 'idle' };
      setScrollScaleEnabled(true);
      latestRef.current.onSaveDrawing({
        ...finalDrawing,
        updatedAt: Date.now(),
      });
      latestRef.current.onSelectDrawing(finalDrawing.id);
      latestRef.current.onActiveToolComplete?.();
    };

    const cancelInteraction = () => {
      drawingsPrimitiveRef.current?.setDraftDrawing(null);
      state = { kind: 'idle' };
      setScrollScaleEnabled(true);
    };

    const onPointerDown = (ev: PointerEvent) => {
      if (ev.button !== 0 && ev.pointerType === 'mouse') return;
      const primitive = drawingsPrimitiveRef.current;
      if (!primitive) return;

      const pointerType = (ev.pointerType as PointerInputType) || 'mouse';
      primitive.setLastPointerType(pointerType);

      const local = getPane0LocalPoint(ev.clientX, ev.clientY);
      if (!local || !local.inside) return;

      const tool = latestRef.current.activeTool;

      // Continue multi-click placement if already awaiting 2nd or 3rd point
      if (state.kind === 'placing-second') {
        const anchor = toSnappedAnchor(local.point);
        if (!anchor) return;
        const nextAnchors = [state.draft.anchors[0]!, anchor];
        if (state.tool === 'channel') {
          const updated: DrawingObject = {
            ...state.draft,
            anchors: [...nextAnchors, anchor],
          };
          state = { kind: 'placing-third', draft: updated };
          primitive.setDraftDrawing(updated);
          return;
        }
        finishDraft({ ...state.draft, anchors: nextAnchors });
        return;
      }

      if (state.kind === 'placing-third') {
        const anchor = toSnappedAnchor(local.point);
        if (!anchor) return;
        const nextAnchors = [
          state.draft.anchors[0]!,
          state.draft.anchors[1]!,
          anchor,
        ];
        finishDraft({ ...state.draft, anchors: nextAnchors });
        return;
      }

      // Start new drawing when a tool is active
      if (tool !== null) {
        const anchor = toSnappedAnchor(local.point);
        if (!anchor) return;

        if (tool === 'hline' || tool === 'vline') {
          finishDraft(makeBaseDrawing(tool, [anchor]));
          return;
        }

        if (tool === 'long_position' || tool === 'short_position') {
          const posAnchors = buildDefaultPositionAnchors(
            tool,
            anchor,
            latestRef.current.candles,
            latestRef.current.priceScaleMode === 'logarithmic'
          );
          finishDraft(makeBaseDrawing(tool, posAnchors));
          return;
        }

        if (tool === 'text') {
          setTextDraft({
            anchor,
            screenPoint: local.point,
            initialText: '',
          });
          return;
        }

        setScrollScaleEnabled(false);

        if (tool === 'brush') {
          const draft = makeBaseDrawing('brush', [anchor]);
          state = {
            kind: 'dragging-brush',
            draft,
            lastPoint: local.point,
          };
          primitive.setDraftDrawing(draft);
          return;
        }

        const draft = makeBaseDrawing(tool, [anchor, anchor]);
        state = {
          kind: 'creating-first',
          tool,
          downPoint: local.point,
          draft,
          movedPastClickThreshold: false,
        };
        primitive.setDraftDrawing(draft);
        return;
      }

      // Pointer mode: hit-test existing drawings for selection / drag
      const hit = primitive.hitTest(local.point.x, local.point.y);
      if (!hit) {
        latestRef.current.onSelectDrawing(null);
        return;
      }

      const drawing = latestRef.current.drawings.find(
        (d) => d.id === hit.externalId
      );
      if (!drawing) return;

      latestRef.current.onSelectDrawing(drawing.id);

      if (drawing.locked) {
        return;
      }

      setScrollScaleEnabled(false);

      // Re-run detailed hit test for anchor vs body distinction
      const projection = primitive.buildProjection();
      if (!projection) return;
      const anchorPt0 = primitive.getScreenAnchor(drawing.id, 0);
      const anchorPt1 = primitive.getScreenAnchor(drawing.id, 1);
      const anchorPt2 = primitive.getScreenAnchor(drawing.id, 2);
      const anchorPts = [anchorPt0, anchorPt1, anchorPt2];
      const tol = pointerType === 'touch' ? 24 : 10;

      let hitAnchorIndex = -1;
      let minAnchorDist = Number.POSITIVE_INFINITY;
      if (drawing.tool !== 'brush') {
        for (let i = 0; i < anchorPts.length; i += 1) {
          const apt = anchorPts[i];
          if (!apt) continue;
          const dist = Math.hypot(local.point.x - apt.x, local.point.y - apt.y);
          if (dist <= tol && dist < minAnchorDist) {
            minAnchorDist = dist;
            hitAnchorIndex = i;
          }
        }
      }

      const draftCopy: DrawingObject = {
        ...drawing,
        anchors: drawing.anchors.map((a) => ({ ...a })),
      };

      if (hitAnchorIndex >= 0) {
        state = {
          kind: 'dragging-anchor',
          drawing,
          anchorIndex: hitAnchorIndex,
          draft: draftCopy,
        };
      } else {
        state = {
          kind: 'dragging-body',
          drawing,
          startPoint: local.point,
          draft: draftCopy,
        };
      }
      primitive.setDraftDrawing(draftCopy);
    };

    const onPointerMove = (ev: PointerEvent) => {
      const primitive = drawingsPrimitiveRef.current;
      if (!primitive) return;

      const local = getPane0LocalPoint(ev.clientX, ev.clientY);
      if (!local) return;

      if (state.kind === 'idle') {
        if (latestRef.current.activeTool !== null) {
          setCursorStyle('crosshair');
          primitive.setHoveredDrawingId(null);
          return;
        }
        if (local.inside) {
          const hit = primitive.hitTest(local.point.x, local.point.y);
          primitive.setHoveredDrawingId(hit?.externalId ?? null);
          setCursorStyle(hit?.cursorStyle ?? 'crosshair');
        } else {
          primitive.setHoveredDrawingId(null);
          setCursorStyle('crosshair');
        }
        return;
      }

      if (state.kind === 'creating-first') {
        const anchor = toSnappedAnchor(local.point);
        if (!anchor) return;
        const dist = Math.hypot(
          local.point.x - state.downPoint.x,
          local.point.y - state.downPoint.y
        );
        if (dist > 6) {
          state.movedPastClickThreshold = true;
        }
        const nextDraft: DrawingObject = {
          ...state.draft,
          anchors: [state.draft.anchors[0]!, anchor],
        };
        state.draft = nextDraft;
        primitive.setDraftDrawing(nextDraft);
        return;
      }

      if (state.kind === 'placing-second') {
        const anchor = toSnappedAnchor(local.point);
        if (!anchor) return;
        const nextDraft: DrawingObject = {
          ...state.draft,
          anchors: [state.draft.anchors[0]!, anchor],
        };
        state.draft = nextDraft;
        primitive.setDraftDrawing(nextDraft);
        return;
      }

      if (state.kind === 'placing-third') {
        const anchor = toSnappedAnchor(local.point);
        if (!anchor) return;
        const nextDraft: DrawingObject = {
          ...state.draft,
          anchors: [
            state.draft.anchors[0]!,
            state.draft.anchors[1]!,
            anchor,
          ],
        };
        state.draft = nextDraft;
        primitive.setDraftDrawing(nextDraft);
        return;
      }

      if (state.kind === 'dragging-brush') {
        const dist = Math.hypot(
          local.point.x - state.lastPoint.x,
          local.point.y - state.lastPoint.y
        );
        if (dist < 3) return;
        const anchor = toSnappedAnchor(local.point);
        if (!anchor) return;
        state.lastPoint = local.point;
        const nextDraft: DrawingObject = {
          ...state.draft,
          anchors: [...state.draft.anchors, anchor],
        };
        state.draft = nextDraft;
        primitive.setDraftDrawing(nextDraft);
        return;
      }

      if (state.kind === 'dragging-anchor') {
        const anchor = toSnappedAnchor(local.point);
        if (!anchor) return;
        const targetAnchorIdx = state.anchorIndex;
        let nextAnchors = state.drawing.anchors.map((a, idx) =>
          idx === targetAnchorIdx ? anchor : a
        );
        // Keep right edge synchronized for Long/Short Risk-Reward boxes when dragging TP or SL handles
        if (
          (state.drawing.tool === 'long_position' || state.drawing.tool === 'short_position') &&
          nextAnchors.length >= 3
        ) {
          if (targetAnchorIdx === 1) {
            nextAnchors = [
              nextAnchors[0]!,
              nextAnchors[1]!,
              { time: anchor.time, price: nextAnchors[2]!.price },
            ];
          } else if (targetAnchorIdx === 2) {
            nextAnchors = [
              nextAnchors[0]!,
              { time: anchor.time, price: nextAnchors[1]!.price },
              nextAnchors[2]!,
            ];
          }
        }
        const nextDraft: DrawingObject = {
          ...state.draft,
          anchors: nextAnchors,
        };
        state.draft = nextDraft;
        primitive.setDraftDrawing(nextDraft);
        return;
      }

      if (state.kind === 'dragging-body') {
        const projection = primitive.buildProjection();
        if (!projection) return;
        const dx = local.point.x - state.startPoint.x;
        const dy = local.point.y - state.startPoint.y;

        if (state.drawing.tool === 'hline') {
          const moved = translateAnchorsByScreenDelta(
            state.drawing.anchors,
            0,
            dy,
            projection
          );
          if (!moved) return;
          const nextDraft: DrawingObject = { ...state.draft, anchors: moved };
          state.draft = nextDraft;
          primitive.setDraftDrawing(nextDraft);
          return;
        }

        if (state.drawing.tool === 'vline') {
          const moved = translateAnchorsByScreenDelta(
            state.drawing.anchors,
            dx,
            0,
            projection
          );
          if (!moved) return;
          const nextDraft: DrawingObject = { ...state.draft, anchors: moved };
          state.draft = nextDraft;
          primitive.setDraftDrawing(nextDraft);
          return;
        }

        const moved = translateAnchorsByScreenDelta(
          state.drawing.anchors,
          dx,
          dy,
          projection
        );
        if (!moved) return;
        const nextDraft: DrawingObject = { ...state.draft, anchors: moved };
        state.draft = nextDraft;
        primitive.setDraftDrawing(nextDraft);
      }
    };

    const onPointerUp = (ev: PointerEvent) => {
      const primitive = drawingsPrimitiveRef.current;
      if (!primitive) return;
      if (state.kind === 'idle') return;

      const local = getPane0LocalPoint(ev.clientX, ev.clientY);

      if (state.kind === 'creating-first') {
        if (!state.movedPastClickThreshold) {
          // Click-to-place: switch to live preview waiting for 2nd click
          state = {
            kind: 'placing-second',
            tool: state.tool as 'trendline' | 'ruler' | 'channel',
            draft: state.draft,
          };
          setScrollScaleEnabled(true);
          return;
        }

        const anchor = local ? toSnappedAnchor(local.point) : null;
        const p1 = anchor ?? state.draft.anchors[1] ?? state.draft.anchors[0]!;
        const p0 = state.draft.anchors[0]!;

        if (state.tool === 'channel') {
          const updated: DrawingObject = {
            ...state.draft,
            anchors: [p0, p1, p1],
          };
          state = { kind: 'placing-third', draft: updated };
          primitive.setDraftDrawing(updated);
          setScrollScaleEnabled(true);
          return;
        }

        finishDraft({ ...state.draft, anchors: [p0, p1] });
        return;
      }

      if (state.kind === 'dragging-brush') {
        finishDraft(state.draft);
        return;
      }

      if (state.kind === 'dragging-anchor' || state.kind === 'dragging-body') {
        const finalObj: DrawingObject = {
          ...state.draft,
          updatedAt: Date.now(),
        };
        primitive.setDraftDrawing(null);
        state = { kind: 'idle' };
        setScrollScaleEnabled(true);
        latestRef.current.onSaveDrawing(finalObj);
      }
    };

    const onDoubleClick = (ev: MouseEvent) => {
      const chart = chartRef.current;
      if (!chart) return;

      const panes = chart.panes();
      let clickedPane = -1;
      for (let i = 0; i < panes.length; i += 1) {
        const paneEl = panes[i]?.getHTMLElement();
        if (!paneEl) continue;
        const rect = paneEl.getBoundingClientRect();
        const size = chart.paneSize(i);
        const leftW = chart.priceScale('left', i).width();
        const x = ev.clientX - rect.left - leftW;
        const y = ev.clientY - rect.top;
        if (x >= 0 && x <= size.width && y >= 0 && y <= size.height) {
          clickedPane = i;
          break;
        }
      }
      if (clickedPane < 0) return;

      // Preserve inline editing for text drawings on Pane 0 when double-clicking a text label
      if (clickedPane === 0 && latestRef.current.activeTool === null) {
        const primitive = drawingsPrimitiveRef.current;
        const local = getPane0LocalPoint(ev.clientX, ev.clientY);
        if (primitive && local?.inside) {
          const hit = primitive.hitTest(local.point.x, local.point.y);
          if (hit) {
            const drawing = latestRef.current.drawings.find(
              (d) => d.id === hit.externalId
            );
            if (drawing && drawing.tool === 'text' && !drawing.locked) {
              setTextDraft({
                anchor: drawing.anchors[0]!,
                screenPoint: local.point,
                existingDrawingId: drawing.id,
                initialText: drawing.text ?? '',
              });
              return;
            }
          }
        }
      }

      if (panes.length <= 1) {
        latestRef.current.onToggleChartFullscreen?.();
        requestAnimationFrame(() => measurePaneRects());
        return;
      }

      if (maximizedPaneIndexRef.current === clickedPane) {
        const savedFactors = preMaximizeStretchFactorsRef.current;
        for (let k = 0; k < panes.length; k += 1) {
          const fallbackFactor = k === 0 ? 2 : 1;
          panes[k]!.setStretchFactor(savedFactors?.[k] ?? fallbackFactor);
        }
        preMaximizeStretchFactorsRef.current = null;
        maximizedPaneIndexRef.current = null;
        setMaximizedPaneIndex(null);
      } else {
        if (maximizedPaneIndexRef.current === null) {
          preMaximizeStretchFactorsRef.current = panes.map((p) => p.getStretchFactor());
        }
        for (let k = 0; k < panes.length; k += 1) {
          panes[k]!.setStretchFactor(k === clickedPane ? 10000 : 0);
        }
        maximizedPaneIndexRef.current = clickedPane;
        setMaximizedPaneIndex(clickedPane);
      }
      requestAnimationFrame(() => measurePaneRects());
    };

    const onKeyDown = (ev: KeyboardEvent) => {
      const target = ev.target as HTMLElement | null;
      const isEditingInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);
      if (isEditingInput) return;

      if (ev.key === 'Escape') {
        if (maximizedPaneIndexRef.current !== null) {
          const chart = chartRef.current;
          const panes = chart?.panes() ?? [];
          const savedFactors = preMaximizeStretchFactorsRef.current;
          for (let k = 0; k < panes.length; k += 1) {
            panes[k]!.setStretchFactor(savedFactors?.[k] ?? (k === 0 ? 2 : 1));
          }
          preMaximizeStretchFactorsRef.current = null;
          maximizedPaneIndexRef.current = null;
          setMaximizedPaneIndex(null);
          requestAnimationFrame(() => measurePaneRects());
          return;
        }
        cancelInteraction();
        setTextDraft(null);
        latestRef.current.onSelectDrawing(null);
        return;
      }

      if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'd') {
        const selId = latestRef.current.selectedDrawingId;
        if (!selId) return;
        ev.preventDefault();
        latestRef.current.onDuplicateDrawing?.(selId);
        return;
      }

      if (ev.key === 'Delete' || ev.key === 'Backspace') {
        const selId = latestRef.current.selectedDrawingId;
        if (!selId) return;
        const selected = latestRef.current.drawings.find((d) => d.id === selId);
        if (!selected || selected.locked) return;
        ev.preventDefault();
        latestRef.current.onDeleteDrawing?.(selId);
        latestRef.current.onSelectDrawing(null);
      }
    };

    container.addEventListener('pointerdown', onPointerDown, { capture: true });
    container.addEventListener('dblclick', onDoubleClick, { capture: true });
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', cancelInteraction);
    window.addEventListener('keydown', onKeyDown);

    return () => {
      container.removeEventListener('pointerdown', onPointerDown, { capture: true });
      container.removeEventListener('dblclick', onDoubleClick, { capture: true });
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', cancelInteraction);
      window.removeEventListener('keydown', onKeyDown);
      setScrollScaleEnabled(true);
    };
  }, [containerRef]);

  const commitTextDraft = useCallback(
    (textValue: string) => {
      if (!textDraft) return;
      const trimmed = textValue.trim();
      if (!trimmed) {
        setTextDraft(null);
        return;
      }
      const { symbol: curSymbol, drawings: curDrawings, defaultDrawingStyle: style, onSaveDrawing: save, onSelectDrawing: select, onActiveToolComplete: complete } =
        latestRef.current;

      const now = Date.now();
      if (textDraft.existingDrawingId) {
        const existing = curDrawings.find((d) => d.id === textDraft.existingDrawingId);
        if (existing) {
          save({
            ...existing,
            text: trimmed,
            updatedAt: now,
          });
          select(existing.id);
        }
      } else {
        const created: DrawingObject = {
          id: createId('draw-text'),
          symbol: curSymbol,
          tool: 'text',
          anchors: [textDraft.anchor],
          style: { ...style },
          text: trimmed,
          locked: false,
          visible: true,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        };
        save(created);
        select(created.id);
        complete?.();
      }
      setTextDraft(null);
    },
    [textDraft]
  );

  const openTextEditorForDrawing = useCallback((drawing: DrawingObject) => {
    const primitive = drawingsPrimitiveRef.current;
    if (!primitive || drawing.tool !== 'text' || drawing.anchors.length === 0) return;
    const screenPt = primitive.getScreenAnchor(drawing.id, 0) ?? { x: 120, y: 120 };
    setTextDraft({
      anchor: drawing.anchors[0]!,
      screenPoint: screenPt,
      existingDrawingId: drawing.id,
      initialText: drawing.text ?? '',
    });
  }, []);

  const fitChartContent = useCallback(() => {
    const chart = chartRef.current;
    const { candles: curCandles } = latestRef.current;
    if (!chart || curCandles.length === 0) return;
    const visibleBars = Math.min(curCandles.length, 160);
    chart.timeScale().setVisibleLogicalRange({
      from: Math.max(-2, curCandles.length - visibleBars),
      to: curCandles.length + 6,
    });
  }, []);

  const toggleMaximizePane = useCallback(
    (targetPaneIndex: number) => {
      const chart = chartRef.current;
      if (!chart) return;
      const panes = chart.panes();
      if (panes.length <= 1) {
        latestRef.current.onToggleChartFullscreen?.();
        requestAnimationFrame(() => measurePaneRects());
        return;
      }
      if (targetPaneIndex < 0 || targetPaneIndex >= panes.length) return;

      if (maximizedPaneIndexRef.current === targetPaneIndex) {
        const savedFactors = preMaximizeStretchFactorsRef.current;
        for (let k = 0; k < panes.length; k += 1) {
          panes[k]!.setStretchFactor(savedFactors?.[k] ?? (k === 0 ? 2 : 1));
        }
        preMaximizeStretchFactorsRef.current = null;
        maximizedPaneIndexRef.current = null;
        setMaximizedPaneIndex(null);
      } else {
        if (maximizedPaneIndexRef.current === null) {
          preMaximizeStretchFactorsRef.current = panes.map((p) => p.getStretchFactor());
        }
        for (let k = 0; k < panes.length; k += 1) {
          panes[k]!.setStretchFactor(k === targetPaneIndex ? 10000 : 0);
        }
        maximizedPaneIndexRef.current = targetPaneIndex;
        setMaximizedPaneIndex(targetPaneIndex);
      }
      requestAnimationFrame(() => measurePaneRects());
    },
    [measurePaneRects]
  );

  return {
    paneRects,
    priceLegend,
    indicatorLegends,
    indicatorTables,
    textDraft,
    setTextDraft,
    commitTextDraft,
    openTextEditorForDrawing,
    fitChartContent,
    maximizedPaneIndex,
    toggleMaximizePane,
    cursorStyle,
    resolveXToTimeForTest: resolveXToTime,
  };
}
