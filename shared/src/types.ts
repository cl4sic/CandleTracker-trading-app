/**
 * Canonical domain contracts shared across CandleTracker (@candletracker/shared, @candletracker/backend, @candletracker/frontend).
 */

export type Timeframe = '15m' | '1h' | '4h' | '1D' | '1W' | '2W' | '1M';

export interface Candle {
  /** UTC Unix timestamp in whole seconds. */
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  /** Volume >= 0 (0 if an index does not report volume). */
  volume: number;
}

export type AssetCategory = 'crypto' | 'commodity' | 'index' | 'stock' | 'forex';

export type MarketProvider = 'binance' | 'yahoo';

export interface Asset {
  /** Canonical symbol inside CandleTracker (e.g. BTCUSDT, GOLD, USOIL, SP500). */
  symbol: string;
  displayName: string;
  provider: MarketProvider;
  /** Provider-specific ticker (e.g. BTCUSDT, GC=F, CL=F, ^GSPC). */
  upstreamSymbol: string;
  category: AssetCategory;
  exchange?: string;
  currency?: string;
  baseAsset?: string;
  quoteAsset?: string;
  pricePrecision?: number;
  tickSize?: number;
}

export interface SymbolSearchResult extends Asset {
  isDefault?: boolean;
  score?: number;
}

export interface MarketCandlesResponse {
  symbol: string;
  upstreamSymbol: string;
  provider: MarketProvider;
  timeframe: Timeframe;
  candles: Candle[];
  /** Present when candles were deterministically aggregated from a base interval (e.g. 1h -> 4h, 1W -> 2W). */
  aggregatedFrom?: Timeframe;
  cached?: boolean;
  fetchedAt: number;
  hasMore?: boolean;
}

export type MarketWsClientMessage =
  | {
      type: 'subscribe';
      symbol: string;
      timeframe: Timeframe;
      provider?: MarketProvider;
      upstreamSymbol?: string;
    }
  | {
      type: 'unsubscribe';
      symbol: string;
      timeframe: Timeframe;
      provider?: MarketProvider;
      upstreamSymbol?: string;
    }
  | {
      type: 'ping';
    };

export type MarketWsServerMessage =
  | {
      type: 'subscribed';
      channel: string;
      symbol: string;
      upstreamSymbol: string;
      provider: MarketProvider;
      timeframe: Timeframe;
    }
  | {
      type: 'unsubscribed';
      channel: string;
    }
  | {
      type: 'candle';
      channel: string;
      symbol: string;
      upstreamSymbol: string;
      provider: MarketProvider;
      timeframe: Timeframe;
      candle: Candle;
      isClosed?: boolean;
    }
  | {
      type: 'error';
      code?: string;
      message: string;
    }
  | {
      type: 'pong';
      timestamp: number;
    };

export type ChartSeriesMode = 'candles' | 'heikin-ashi' | 'line';

export type PriceScaleModeType = 'normal' | 'logarithmic';

export type IndicatorId =
  | 'ao-norm-adx'
  | 'sma'
  | 'ema'
  | 'bb'
  | 'vwap'
  | 'rsi'
  | 'macd'
  | 'stoch'
  | 'ao'
  | 'adx'
  | 'atr'
  | 'volume'
  | (string & {});

export type IndicatorInputType =
  | 'number'
  | 'boolean'
  | 'string'
  | 'color'
  | 'select'
  | 'source';

export type IndicatorSourceField =
  | 'close'
  | 'open'
  | 'high'
  | 'low'
  | 'hl2'
  | 'hlc3'
  | 'ohlc4';

export interface IndicatorInputOption {
  label: string;
  value: string | number;
}

export interface IndicatorInputSchema {
  key: string;
  label: string;
  type: IndicatorInputType;
  defaultValue: number | boolean | string;
  group?: string;
  tooltip?: string;
  min?: number;
  max?: number;
  step?: number;
  options?: ReadonlyArray<string | IndicatorInputOption>;
}

export type IndicatorParamSchema = IndicatorInputSchema;

export type IndicatorPaneTarget = 'overlay' | 'separate';

export interface IndicatorAlertConditionMeta {
  key: string;
  label: string;
  description?: string;
}

export interface IndicatorDefinition {
  id: IndicatorId;
  name: string;
  shortName: string;
  description?: string;
  pane: IndicatorPaneTarget;
  isBuiltIn: boolean;
  defaultHeight?: number;
  inputs: IndicatorInputSchema[];
  alertConditions?: IndicatorAlertConditionMeta[];
}

export interface IndicatorInstanceConfig {
  instanceId: string;
  indicatorId: IndicatorId;
  visible: boolean;
  /** Optional user-defined display title for the indicator legend/row. */
  customTitle?: string;
  paneIndex?: number;
  paneHeight?: number;
  /** Optional host indicator instanceId to overlay in the same sub-pane (like TradingView). */
  mergedIntoInstanceId?: string;
  /** Which Y-axis scale this indicator uses within its pane ('right' default, 'left' when merged). */
  priceScaleSide?: 'left' | 'right';
  params: Record<string, number | boolean | string>;
}

export interface PlotSeriesPoint {
  time: number;
  value: number | null;
  color?: string;
}

export type PlotSeriesStyle =
  | 'line'
  | 'histogram'
  | 'columns'
  | 'circles'
  | 'area'
  | 'hline';

export type PlotSeriesDisplay = 'pane' | 'data-window' | 'all' | 'none';

export interface PlotSeriesOutput {
  id: string;
  title: string;
  style: PlotSeriesStyle;
  color: string;
  lineWidth?: number;
  lineStyle?: DrawingLineStyle;
  display?: PlotSeriesDisplay;
  legendLabel?: string;
  constantValue?: number;
  data: PlotSeriesPoint[];
}

export type PlotSeries = PlotSeriesOutput;

export type MarkerPosition = 'aboveBar' | 'belowBar' | 'inBar';

export type MarkerShape =
  | 'circle'
  | 'square'
  | 'arrowUp'
  | 'arrowDown'
  | 'triangleUp'
  | 'triangleDown';

export interface MarkerSignal {
  id?: string;
  time: number;
  position: MarkerPosition;
  shape: MarkerShape;
  color: string;
  text?: string;
  size?: number;
  seriesId?: string;
  signalType?: string;
}

export interface DivergenceSegment {
  id: string;
  kind: 'bullish' | 'bearish';
  label: string;
  startTime: number;
  startValue: number;
  endTime: number;
  endValue: number;
  color: string;
  lineWidth?: number;
  confirmedAtTime?: number;
}

export interface CandleColorOverride {
  time: number;
  color: string;
  wickColor?: string;
  borderColor?: string;
}

export interface IndicatorResult {
  indicatorId: IndicatorId;
  instanceId?: string;
  pane: IndicatorPaneTarget;
  plots: PlotSeriesOutput[];
  markers: MarkerSignal[];
  divergences: DivergenceSegment[];
  candleColors?: CandleColorOverride[];
  /** Latest or custom computed readout values (e.g. adxReal vs adxVisual). */
  legendValues?: Record<string, number | string | null>;
  /** Per-bar boolean signal flags keyed by alert condition name. */
  signals?: Record<string, boolean[]>;
  computeTimeMs?: number;
}

export interface IndicatorPlugin {
  definition: IndicatorDefinition;
  compute(
    candles: readonly Candle[],
    params: Record<string, number | boolean | string>
  ): IndicatorResult | Promise<IndicatorResult>;
}

export type DrawingToolType =
  | 'trendline'
  | 'autotrend'
  | 'vline'
  | 'hline'
  | 'channel'
  | 'long_position'
  | 'short_position'
  | 'brush'
  | 'ruler'
  | 'text';

export interface DrawingAnchor {
  /** UTC Unix timestamp in seconds. */
  time: number;
  price: number;
}

export type DrawingLineStyle = 'solid' | 'dashed' | 'dotted';

export interface DrawingStyle {
  color: string;
  lineWidth: number;
  lineStyle: DrawingLineStyle;
  fillColor?: string;
  fontSize?: number;
}

export interface DrawingObject {
  id: string;
  symbol: string;
  tool: DrawingToolType;
  anchors: DrawingAnchor[];
  style: DrawingStyle;
  text?: string;
  locked: boolean;
  visible?: boolean;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
}

export interface WatchlistItem {
  id: string;
  symbol: string;
  displayName: string;
  provider: MarketProvider;
  upstreamSymbol: string;
  category: AssetCategory;
  order: number;
  exchange?: string;
  currency?: string;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
}

export interface Watchlist {
  items: WatchlistItem[];
  updatedAt: number;
}

export type AlertConditionType =
  | 'price_cross_above'
  | 'price_cross_below'
  | 'ml_rsi_long'
  | 'ml_rsi_short'
  | 'ml_rsi_div_bull'
  | 'ml_rsi_div_bear'
  | 'ao_change_green'
  | 'ao_change_red'
  | 'ao_cross_up'
  | 'ao_cross_down'
  | 'custom_indicator';

export interface AlertRule {
  id: string;
  name: string;
  symbol: string;
  timeframe: Timeframe;
  condition: AlertConditionType;
  targetPrice?: number;
  indicatorId?: IndicatorId;
  indicatorParams?: Record<string, number | boolean | string>;
  enabled: boolean;
  soundEnabled: boolean;
  webhookUrl?: string;
  lastTriggeredAt?: number | null;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
}

export interface AlertTriggerEvent {
  id: string;
  alertId: string;
  alertName: string;
  symbol: string;
  timeframe: Timeframe;
  condition: AlertConditionType;
  message: string;
  price: number;
  candleTime: number;
  triggeredAt: number;
  acknowledged: boolean;
  updatedAt: number;
  deletedAt: number | null;
}

export interface UserScript {
  id: string;
  name: string;
  description?: string;
  pane: IndicatorPaneTarget;
  code: string;
  inputs: IndicatorInputSchema[];
  enabled: boolean;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
}

export type AppLanguage = 'en' | 'es';

export interface ChartPreferences {
  id: string;
  activeSymbol: string;
  timeframe: Timeframe;
  seriesMode: ChartSeriesMode;
  priceScaleMode: PriceScaleModeType;
  autoScaleEnabled?: boolean;
  language?: AppLanguage;
  magnetEnabled: boolean;
  drawingsVisible: boolean;
  watchlistOpen: boolean;
  soundAlertsEnabled: boolean;
  activeIndicators: IndicatorInstanceConfig[];
  updatedAt: number;
  deletedAt: number | null;
}

export interface WorkspaceSnapshot {
  version: number;
  exportedAt: number;
  drawings: DrawingObject[];
  watchlist: WatchlistItem[];
  alerts: AlertRule[];
  alertEvents: AlertTriggerEvent[];
  userScripts: UserScript[];
  preferences: ChartPreferences | null;
}

export interface SyncRequest {
  clientId?: string;
  lastSyncedAt?: number;
  drawings?: DrawingObject[];
  watchlist?: WatchlistItem[];
  alerts?: AlertRule[];
  alertEvents?: AlertTriggerEvent[];
  userScripts?: UserScript[];
  preferences?: ChartPreferences | null;
}

export type SyncPayload = SyncRequest;

export interface SyncResponse {
  serverTime: number;
  snapshot: WorkspaceSnapshot;
}

export interface HealthResponse {
  status: 'ok';
  service: string;
  version: string;
  timestamp: number;
  uptimeSeconds: number;
  storage: {
    driver: 'sqlite';
    ready: boolean;
  };
}

export interface StorageAdapter {
  getDrawings(symbol?: string): Promise<DrawingObject[]>;
  saveDrawing(drawing: DrawingObject): Promise<DrawingObject>;
  deleteDrawing(id: string): Promise<void>;

  getWatchlist(): Promise<WatchlistItem[]>;
  saveWatchlistItem(item: WatchlistItem): Promise<WatchlistItem>;
  deleteWatchlistItem(id: string): Promise<void>;

  getAlerts(): Promise<AlertRule[]>;
  saveAlert(alert: AlertRule): Promise<AlertRule>;
  deleteAlert(id: string): Promise<void>;

  getAlertEvents(): Promise<AlertTriggerEvent[]>;
  saveAlertEvent(event: AlertTriggerEvent): Promise<AlertTriggerEvent>;

  getUserScripts(): Promise<UserScript[]>;
  saveUserScript(script: UserScript): Promise<UserScript>;
  deleteUserScript(id: string): Promise<void>;

  getPreferences(): Promise<ChartPreferences | null>;
  savePreferences(prefs: ChartPreferences): Promise<ChartPreferences>;

  getSnapshot(includeDeleted?: boolean): Promise<WorkspaceSnapshot>;
  syncWithServer(): Promise<SyncResponse>;
  exportJson(): Promise<string>;
  importJson(rawJson: string): Promise<WorkspaceSnapshot>;
}
