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
  /** When true, plots this series onto the main price pane (Pane 0) even if the indicator lives in a separate pane (Pine Script v5/v6 force_overlay). */
  forceOverlay?: boolean;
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

export interface IndicatorTableCell {
  text: string;
  textColor?: string;
  bgColor?: string;
  tooltip?: string;
  align?: 'left' | 'center' | 'right';
  bold?: boolean;
}

export interface IndicatorTableOverlay {
  position?: 'top-right' | 'bottom-right' | 'top-left' | 'bottom-left';
  /** When true (default), renders on the main price pane (Pane 0). */
  forceOverlay?: boolean;
  rows: IndicatorTableCell[][];
}

export interface IndicatorResult {
  indicatorId: IndicatorId;
  instanceId?: string;
  pane: IndicatorPaneTarget;
  plots: PlotSeriesOutput[];
  markers: MarkerSignal[];
  divergences: DivergenceSegment[];
  candleColors?: CandleColorOverride[];
  /** Optional Pine-style HUD statistics table overlay (e.g. table.new). */
  table?: IndicatorTableOverlay;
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

// -------------------- Trading Bots & Backtesting --------------------

export type BotPositionMode =
  | 'reverse_on_opposite'
  | 'ignore_while_open'
  | 'pyramiding';

export type BotTpSlMode = 'price' | 'roe';

export type BotActionChannel = 'paper' | 'alert' | 'webhook' | 'binance';

export type BotBinanceMarketType = 'spot' | 'futures';

export interface BotAlertActionConfig {
  enabled: boolean;
  soundEnabled: boolean;
  /** Optional Discord or Telegram webhook URL for alert notifications. */
  webhookUrl?: string;
}

export interface BotWebhookActionConfig {
  enabled: boolean;
  url: string;
  headers?: Record<string, string>;
  /** JSON template supporting {{action}}, {{side}}, {{symbol}}, {{price}}, {{tpPrice}}, {{slPrice}}, {{quantity}}, {{timeframe}}, {{botName}}, {{reason}}, {{timestamp}}. */
  payloadTemplate: string;
}

export interface BotBinanceActionConfig {
  enabled: boolean;
  /** Defaults to true (Binance Testnet) for safety until explicitly switched to Live. */
  testnet: boolean;
  marketType: BotBinanceMarketType;
  quantityMode: 'quote_usdt' | 'fixed_base';
  /** Order notional in USDT (when quote_usdt) or base asset quantity (when fixed_base). */
  orderAmount: number;
  leverage?: number;
  attachTpSlOrders?: boolean;
}

export interface BotPaperPosition {
  id?: string;
  side: 'long' | 'short';
  entryTime: number;
  entryPrice: number;
  quantity: number;
  tpPrice: number;
  slPrice: number;
  highestSinceEntry?: number;
  lowestSinceEntry?: number;
  breakEvenActive?: boolean;
  partialTaken?: boolean;
}

export type BotHtfFilterMode = 'aligned' | 'not_opposite';

export interface BotConfluenceFilters {
  /** Only allow Long when close > SMA(smaPeriod) and Short when close < SMA(smaPeriod). */
  smaEnabled?: boolean;
  smaPeriod?: number;
  /** Only allow entries when ADX(adxPeriod) >= minAdx. */
  adxEnabled?: boolean;
  adxPeriod?: number;
  minAdx?: number;
  /** Only allow entries when ADX(adxPeriod) is rising bar-over-bar (adx[i] > adx[i-1]). */
  adxRising?: boolean;
  /** Only allow Long when Awesome Oscillator > 0 and Short when AO < 0. */
  aoEnabled?: boolean;
  /** Multi-Timeframe (Top-Down) filter: evaluate indicator on a higher timeframe (e.g. 4h / 1D) with zero look-ahead. */
  htfEnabled?: boolean;
  htfTimeframe?: Timeframe;
  /**
   * 'aligned' (default): Long requires HTF Green (+1) and Short requires HTF Red (-1).
   * 'not_opposite': Long allowed when HTF is not Red (Green or Neutral), Short allowed when HTF is not Green (Red or Neutral).
   */
  htfMode?: BotHtfFilterMode;
  /** Optional HTF signal keys defining bullish/bearish active zones (defaults to zoneLong / zoneShort). */
  htfLongZoneKey?: string;
  htfShortZoneKey?: string;
  /** Require Bollinger Band Width Percentile rising out of recent compression (<= bbwpMaxRecent within 10 bars). */
  bbwpExpansionEnabled?: boolean;
  bbwpMaxRecent?: number;
}

export interface BotStrategyConfig {
  id: string;
  name: string;
  description?: string;
  symbol: string;
  provider: MarketProvider;
  upstreamSymbol?: string;
  timeframe: Timeframe;
  /** Built-in IndicatorId or custom/personal UserScript id. */
  indicatorId: string;
  indicatorName?: string;
  indicatorParams: Record<string, number | boolean | string>;
  /** Signal key from indicator result.signals for Long entries (e.g. 'signalLong'). */
  longSignalKey: string;
  /** Signal key from indicator result.signals for Short entries (e.g. 'signalShort'). */
  shortSignalKey: string;
  /** Optional signal key that exits an open LONG position (e.g. 'bearishDiv'). */
  longExitSignalKey?: string;
  /** Optional signal key that exits an open SHORT position (e.g. 'bullishDiv'). */
  shortExitSignalKey?: string;
  /** When true (default), custom exit signals only trigger if the open position is currently in profit. */
  exitSignalOnlyInProfit?: boolean;
  allowLong: boolean;
  allowShort: boolean;
  positionMode: BotPositionMode;
  /** Maximum concurrent parallel trades when positionMode === 'pyramiding' (default 5, max 200). */
  maxConcurrentPositions?: number;
  takeProfitPct: number;
  stopLossPct: number;
  trailingStopPct?: number;
  /** Move SL to break-even (+ fees buffer) when favorable move reaches this % (0 = disabled). */
  breakEvenTriggerPct?: number;
  /** Close a fraction of the position at this favorable % and move SL to break-even (0 = disabled). */
  partialTpPct?: number;
  /** Fraction of position closed at partialTpPct (5..95, default 50). */
  partialClosePct?: number;
  /** Optional confluence filters (SMA trend, Min ADX, AO momentum). */
  filters?: BotConfluenceFilters;
  tpSlMode: BotTpSlMode;
  initialCapital: number;
  /** Percentage of available equity allocated per trade (1..100). */
  positionSizePct: number;
  leverage: number;
  /** Fee per side in percent (e.g. 0.05 = 0.05%). */
  commissionPct: number;
  /** Slippage per side in percent (e.g. 0.02 = 0.02%). */
  slippagePct: number;
  /** Master live runner toggle (evaluated on closed candles in background BotEngine). */
  enabled: boolean;
  paperEnabled: boolean;
  alertAction: BotAlertActionConfig;
  webhookAction: BotWebhookActionConfig;
  binanceAction: BotBinanceActionConfig;
  openPosition?: BotPaperPosition | null;
  /** All concurrent open paper positions when running in parallel/pyramiding mode. */
  openPositions?: BotPaperPosition[];
  lastEvaluatedCandleTime?: number;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
}

export type BotExecutionActionType =
  | 'OPEN_LONG'
  | 'OPEN_SHORT'
  | 'PARTIAL_TP'
  | 'CLOSE_TP'
  | 'CLOSE_BE'
  | 'CLOSE_SL'
  | 'CLOSE_TRAILING'
  | 'CLOSE_SIGNAL'
  | 'REVERSE_TO_LONG'
  | 'REVERSE_TO_SHORT'
  | 'WEBHOOK_TEST'
  | 'BINANCE_TEST';

export interface BotExecutionLog {
  id: string;
  botId: string;
  botName: string;
  symbol: string;
  timeframe: Timeframe;
  action: BotExecutionActionType;
  side: 'long' | 'short';
  price: number;
  quantity: number;
  pnl?: number;
  pnlPct?: number;
  channel: BotActionChannel;
  status: 'ok' | 'error' | 'skipped';
  detail: string;
  candleTime: number;
  executedAt: number;
}

export interface BinanceCredentialsStatus {
  configured: boolean;
  testnet: boolean;
  apiKeyMasked?: string;
  updatedAt?: number;
}

export interface BacktestDateRange {
  /** Inclusive UTC Unix timestamp in seconds. */
  startTimeSec?: number;
  /** Inclusive UTC Unix timestamp in seconds. */
  endTimeSec?: number;
}

export type BacktestExitReason =
  | 'take_profit'
  | 'partial_tp'
  | 'break_even'
  | 'stop_loss'
  | 'trailing_stop'
  | 'signal_exit'
  | 'signal_reverse'
  | 'end_of_range';

export interface BacktestTrade {
  id: string;
  index: number;
  side: 'long' | 'short';
  entryTime: number;
  entryPrice: number;
  exitTime: number;
  exitPrice: number;
  quantity: number;
  grossPnl: number;
  feePaid: number;
  netPnl: number;
  /** Raw asset price move % in trade direction. */
  pnlPct: number;
  /** Return on allocated margin % (reflecting leverage and fees). */
  roePct: number;
  exitReason: BacktestExitReason;
  tpPrice: number;
  slPrice: number;
  barsHeld: number;
  equityAfter: number;
}

export interface BacktestEquityPoint {
  time: number;
  equity: number;
  drawdownPct: number;
  buyHoldEquity: number;
}

export interface BacktestMonthlyReturn {
  /** YYYY-MM */
  month: string;
  returnPct: number;
  trades: number;
}

export interface BacktestMetrics {
  initialCapital: number;
  finalEquity: number;
  netProfit: number;
  netProfitPct: number;
  buyAndHoldPct: number;
  alphaPct: number;
  totalTrades: number;
  longTrades: number;
  shortTrades: number;
  winningTrades: number;
  losingTrades: number;
  winRatePct: number;
  profitFactor: number;
  maxDrawdown: number;
  maxDrawdownPct: number;
  sharpeRatio: number;
  sortinoRatio: number;
  avgWinPct: number;
  avgLossPct: number;
  expectancy: number;
  maxConsecutiveWins: number;
  maxConsecutiveLosses: number;
  totalFees: number;
  avgHoldBars: number;
  tpHits: number;
  partialTpHits: number;
  beHits: number;
  slHits: number;
  signalExitHits: number;
  reverseHits: number;
  rangeStartTime: number;
  rangeEndTime: number;
  barsEvaluated: number;
}

export interface BacktestResult {
  strategyId: string;
  symbol: string;
  timeframe: Timeframe;
  metrics: BacktestMetrics;
  trades: BacktestTrade[];
  equityCurve: BacktestEquityPoint[];
  monthlyReturns: BacktestMonthlyReturn[];
  availableSignals: string[];
  computeTimeMs: number;
}

export interface BacktestOptimizationPatch {
  takeProfitPct: number;
  stopLossPct: number;
  breakEvenTriggerPct: number;
  partialTpPct: number;
  partialClosePct: number;
  positionMode: BotPositionMode;
  filters: BotConfluenceFilters;
}

export interface BacktestOptimizationCandidate {
  id: string;
  label: string;
  isCurrentConfig?: boolean;
  patch: BacktestOptimizationPatch;
  netProfitPct: number;
  h1ReturnPct: number;
  h2ReturnPct: number;
  consistentOos: boolean;
  profitFactor: number;
  winRatePct: number;
  maxDrawdownPct: number;
  sharpeRatio: number;
  totalTrades: number;
  expectancy: number;
  score: number;
}

export interface BacktestOptimizationResult {
  strategyId: string;
  symbol: string;
  timeframe: Timeframe;
  candidatesEvaluated: number;
  candidates: BacktestOptimizationCandidate[];
  buyAndHoldPct: number;
  splitTime: number;
  computeTimeMs: number;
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
