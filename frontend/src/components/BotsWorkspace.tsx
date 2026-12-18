import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Bell,
  Bot,
  CheckCircle2,
  Copy,
  FlaskConical,
  KeyRound,
  LineChart,
  Play,
  Plus,
  RefreshCw,
  Save,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Sparkles,
  Trash2,
  TrendingDown,
  TrendingUp,
  Webhook,
  XCircle,
} from 'lucide-react';
import {
  BUILT_IN_INDICATOR_DEFINITIONS,
  SUPPORTED_TIMEFRAMES,
  WEBHOOK_PRESET_TEMPLATES,
  createDefaultBotStrategy,
  inferDefaultSignalKeys,
  resolveAssetDescriptor,
  resolveIndicatorParams,
  userScriptToDefinition,
  type BacktestDateRange,
  type BacktestEquityPoint,
  type BacktestOptimizationCandidate,
  type BacktestOptimizationResult,
  type BacktestResult,
  type BacktestTrade,
  type BinanceCredentialsStatus,
  type BotBinanceMarketType,
  type BotConfluenceFilters,
  type BotExecutionLog,
  type BotPositionMode,
  type BotStrategyConfig,
  type BotTpSlMode,
  type Candle,
  type IndicatorDefinition,
  type Timeframe,
  type UserScript,
  type WatchlistItem,
} from '@candletracker/shared';
import {
  createBot,
  deleteBinanceCredentialsApi,
  deleteBot,
  fetchBinanceCredentialsStatus,
  fetchBotExecutions,
  fetchBots,
  saveBinanceCredentialsApi,
  saveBot,
  testBinanceConnectionApi,
  testBotWebhook,
  type BinanceTestResponse,
} from '../bots/botApiClient';
import { defaultMarketDataClient } from '../market/marketDataClient';
import { defaultQuantClient } from '../quant/quantClient';
import { useI18n } from '../i18n/I18nContext';

export interface BotsWorkspaceProps {
  watchlist: WatchlistItem[];
  userScripts: UserScript[];
  activeSymbol: string;
  activeTimeframe: Timeframe;
  onInspectOnChart: (payload: {
    strategyName: string;
    symbol: string;
    timeframe: Timeframe;
    trades: BacktestTrade[];
    highlightedTradeId?: string | null;
    focusTime?: number | null;
  }) => void;
}

type RangePreset = '7d' | '30d' | '90d' | '180d' | '1y' | 'all';
type EditorSection = 'strategy' | 'risk' | 'actions';
type ResultTab = 'overview' | 'trades' | 'optimizer' | 'executions';
type TradeFilter = 'all' | 'wins' | 'losses' | 'long' | 'short';

function formatMoveEquivalence(
  pct: number,
  leverage: number,
  tpSlMode: BotTpSlMode,
  isEs: boolean
): string | null {
  if (!Number.isFinite(pct) || pct <= 0 || leverage <= 1) return null;
  if (tpSlMode === 'price') {
    return `${(pct * leverage).toFixed(1)}% ROE @ ${leverage}x`;
  }
  return `${(pct / leverage).toFixed(2)}% ${isEs ? 'precio' : 'price'} @ ${leverage}x`;
}

function formatMoney(v: number): string {
  const sign = v > 0 ? '+' : v < 0 ? '-' : '';
  return `${sign}$${Math.abs(v).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatPrice(v: number): string {
  if (!Number.isFinite(v)) return '—';
  const abs = Math.abs(v);
  if (abs >= 1000) return v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (abs >= 1) return v.toFixed(3);
  return v.toFixed(5);
}

function formatUtcDateTime(unixSec: number): string {
  if (!unixSec) return '—';
  const d = new Date(unixSec * 1000);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${y}-${m}-${day} ${hh}:${mm}`;
}

function toIsoDateInput(unixSec: number): string {
  const d = new Date(unixSec * 1000);
  return d.toISOString().slice(0, 10);
}

function rangePresetDays(preset: RangePreset): number | null {
  switch (preset) {
    case '7d':
      return 7;
    case '30d':
      return 30;
    case '90d':
      return 90;
    case '180d':
      return 180;
    case '1y':
      return 365;
    case 'all':
      return null;
  }
}

function estimateNeededCandles(timeframe: Timeframe, preset: RangePreset): number {
  const days = rangePresetDays(preset) ?? 400;
  const barsPerDay =
    timeframe === '15m'
      ? 96
      : timeframe === '1h'
        ? 24
        : timeframe === '4h'
          ? 6
          : timeframe === '1D'
            ? 1
            : timeframe === '1W'
              ? 0.15
              : 0.08;
  // Include warmup buffer (at least 1000 bars, capped at 10,000 for 1Y+ on 1h)
  return Math.max(1500, Math.min(10_000, Math.ceil(days * barsPerDay + 1200)));
}

const EquityAndDrawdownChart: React.FC<{
  points: readonly BacktestEquityPoint[];
  initialCapital: number;
  isEs: boolean;
}> = ({ points, initialCapital, isEs }) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  if (points.length < 2) {
    return (
      <div className="h-56 flex items-center justify-center text-xs text-[#8B949E] border border-[#2A2E39] rounded-lg bg-[#0B0E14]">
        {isEs ? 'Ejecuta una simulación para visualizar la curva de capital.' : 'Run a backtest to render the equity & drawdown curve.'}
      </div>
    );
  }

  const W = 900;
  const H_EQ = 175;
  const H_DD = 65;
  const GAP = 14;
  const PAD_L = 58;
  const PAD_R = 14;
  const PAD_T = 14;
  const H_TOTAL = H_EQ + GAP + H_DD + 24;
  const plotW = W - PAD_L - PAD_R;

  let minEq = initialCapital;
  let maxEq = initialCapital;
  let maxDd = 1;
  for (const pt of points) {
    if (pt.equity < minEq) minEq = pt.equity;
    if (pt.equity > maxEq) maxEq = pt.equity;
    if (pt.buyHoldEquity < minEq) minEq = pt.buyHoldEquity;
    if (pt.buyHoldEquity > maxEq) maxEq = pt.buyHoldEquity;
    if (pt.drawdownPct > maxDd) maxDd = pt.drawdownPct;
  }
  const eqSpan = Math.max(1, maxEq - minEq);
  minEq -= eqSpan * 0.06;
  maxEq += eqSpan * 0.06;

  const xAt = (idx: number) => PAD_L + (idx / (points.length - 1)) * plotW;
  const yEq = (val: number) => PAD_T + ((maxEq - val) / (maxEq - minEq)) * (H_EQ - PAD_T - 8);
  const ddTop = H_EQ + GAP;
  const yDd = (ddPct: number) => ddTop + (Math.min(ddPct, maxDd) / maxDd) * (H_DD - 4);

  const strategyPath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yEq(p.equity).toFixed(1)}`)
    .join(' ');
  const bhPath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yEq(p.buyHoldEquity).toFixed(1)}`)
    .join(' ');
  const eqAreaPath = `${strategyPath} L${xAt(points.length - 1).toFixed(1)},${(H_EQ - 8).toFixed(1)} L${PAD_L},${(H_EQ - 8).toFixed(1)} Z`;

  const ddPath = [
    `M${PAD_L},${ddTop}`,
    ...points.map((p, i) => `L${xAt(i).toFixed(1)},${yDd(p.drawdownPct).toFixed(1)}`),
    `L${xAt(points.length - 1).toFixed(1)},${ddTop} Z`,
  ].join(' ');

  const finalEq = points[points.length - 1]!.equity;
  const strokeMain = finalEq >= initialCapital ? '#26A69A' : '#EF5350';
  const activePt = hoverIdx !== null ? points[hoverIdx] : points[points.length - 1]!;
  const activeX = hoverIdx !== null ? xAt(hoverIdx) : null;

  const handleMouseMove = (ev: React.MouseEvent<SVGSVGElement>) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const relX = ((ev.clientX - rect.left) / rect.width) * W;
    const ratio = Math.max(0, Math.min(1, (relX - PAD_L) / plotW));
    setHoverIdx(Math.round(ratio * (points.length - 1)));
  };

  return (
    <div className="rounded-lg border border-[#2A2E39] bg-[#0B0E14] p-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] mb-1.5 px-1">
        <div className="flex flex-wrap items-center gap-3 tabular-nums">
          <span className="inline-flex items-center gap-1.5 font-semibold text-[#E6EDF3]">
            <span className="w-2.5 h-0.5 inline-block" style={{ backgroundColor: strokeMain }} />
            {isEs ? 'Estrategia' : 'Strategy'}: ${activePt!.equity.toLocaleString('en-US', { maximumFractionDigits: 2 })}
          </span>
          <span className="inline-flex items-center gap-1.5 text-[#8B949E]">
            <span className="w-2.5 h-0.5 inline-block bg-[#64748B] border-b border-dashed border-[#94A3B8]" />
            Buy &amp; Hold: ${activePt!.buyHoldEquity.toLocaleString('en-US', { maximumFractionDigits: 2 })}
          </span>
          <span className="text-[#EF5350]">
            DD: -{activePt!.drawdownPct.toFixed(2)}%
          </span>
        </div>
        <span className="text-[#8B949E] tabular-nums">{formatUtcDateTime(activePt!.time)} UTC</span>
      </div>

      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H_TOTAL}`}
        className="w-full h-auto select-none cursor-crosshair"
        onMouseMove={handleMouseMove}
        onMouseLeave={() => setHoverIdx(null)}
      >
        <defs>
          <linearGradient id="ctEqGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={strokeMain} stopOpacity="0.28" />
            <stop offset="100%" stopColor={strokeMain} stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {/* Horizontal grid lines for equity */}
        {[0, 0.33, 0.66, 1].map((t) => {
          const val = maxEq - t * (maxEq - minEq);
          const y = yEq(val);
          return (
            <g key={t}>
              <line x1={PAD_L} y1={y} x2={W - PAD_R} y2={y} stroke="#1E222D" strokeWidth="1" />
              <text x={PAD_L - 6} y={y + 3} textAnchor="end" fill="#8B949E" fontSize="9.5" fontFamily="monospace">
                ${Math.round(val).toLocaleString('en-US')}
              </text>
            </g>
          );
        })}

        {/* Initial capital baseline */}
        <line
          x1={PAD_L}
          y1={yEq(initialCapital)}
          x2={W - PAD_R}
          y2={yEq(initialCapital)}
          stroke="#2A2E39"
          strokeDasharray="4 4"
        />

        {/* Buy & Hold line */}
        <path d={bhPath} fill="none" stroke="#64748B" strokeWidth="1.4" strokeDasharray="4 3" />

        {/* Strategy Equity Area + Line */}
        <path d={eqAreaPath} fill="url(#ctEqGrad)" />
        <path d={strategyPath} fill="none" stroke={strokeMain} strokeWidth="2.2" />

        {/* Drawdown Panel */}
        <line x1={PAD_L} y1={ddTop} x2={W - PAD_R} y2={ddTop} stroke="#2A2E39" strokeWidth="1" />
        <path d={ddPath} fill="rgba(239, 83, 80, 0.25)" stroke="#EF5350" strokeWidth="1.2" />
        <text x={PAD_L - 6} y={ddTop + 10} textAnchor="end" fill="#8B949E" fontSize="9" fontFamily="monospace">
          0%
        </text>
        <text x={PAD_L - 6} y={ddTop + H_DD - 4} textAnchor="end" fill="#EF5350" fontSize="9" fontFamily="monospace">
          -{maxDd.toFixed(1)}%
        </text>

        {/* Crosshair */}
        {activeX !== null && (
          <g>
            <line x1={activeX} y1={PAD_T} x2={activeX} y2={ddTop + H_DD} stroke="#2962FF" strokeWidth="1" strokeDasharray="3 3" />
            <circle cx={activeX} cy={yEq(activePt!.equity)} r="3.5" fill={strokeMain} stroke="#0B0E14" strokeWidth="1.5" />
          </g>
        )}

        {/* X Axis start / mid / end dates */}
        {[0, Math.floor(points.length / 2), points.length - 1].map((idx) => (
          <text
            key={idx}
            x={xAt(idx)}
            y={H_TOTAL - 4}
            textAnchor={idx === 0 ? 'start' : idx === points.length - 1 ? 'end' : 'middle'}
            fill="#8B949E"
            fontSize="9.5"
            fontFamily="monospace"
          >
            {toIsoDateInput(points[idx]!.time)}
          </text>
        ))}
      </svg>
    </div>
  );
};

export const BotsWorkspace: React.FC<BotsWorkspaceProps> = ({
  watchlist,
  userScripts,
  activeSymbol,
  activeTimeframe,
  onInspectOnChart,
}) => {
  const { lang } = useI18n();
  const isEs = lang === 'es';

  const [bots, setBots] = useState<BotStrategyConfig[]>([]);
  const [selectedBotId, setSelectedBotId] = useState<string | null>(null);
  const [draft, setDraft] = useState<BotStrategyConfig>(() =>
    createDefaultBotStrategy({
      symbol: activeSymbol,
      timeframe: activeTimeframe,
    })
  );
  const [loadingBots, setLoadingBots] = useState(true);
  const [savingBot, setSavingBot] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);

  const [editorSection, setEditorSection] = useState<EditorSection>('strategy');
  const [resultTab, setResultTab] = useState<ResultTab>('overview');
  const [tradeFilter, setTradeFilter] = useState<TradeFilter>('all');

  // Backtest range & state
  const [rangePreset, setRangePreset] = useState<RangePreset>('1y');
  const [customFromDate, setCustomFromDate] = useState('');
  const [customToDate, setCustomToDate] = useState('');
  const [backtesting, setBacktesting] = useState(false);
  const [backtestError, setBacktestError] = useState<string | null>(null);
  const [backtestResult, setBacktestResult] = useState<BacktestResult | null>(null);
  const [optimizing, setOptimizing] = useState(false);
  const [optimizationResult, setOptimizationResult] =
    useState<BacktestOptimizationResult | null>(null);
  const [cachedCandlesMeta, setCachedCandlesMeta] = useState<{
    key: string;
    candles: Candle[];
  } | null>(null);

  // Live executions & external connectors
  const [executions, setExecutions] = useState<BotExecutionLog[]>([]);
  const [webhookTesting, setWebhookTesting] = useState(false);
  const [webhookTestMsg, setWebhookTestMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const [binanceStatus, setBinanceStatus] = useState<BinanceCredentialsStatus>({
    configured: false,
    testnet: true,
  });
  const [binanceApiKeyInput, setBinanceApiKeyInput] = useState('');
  const [binanceApiSecretInput, setBinanceApiSecretInput] = useState('');
  const [binanceConnMsg, setBinanceConnMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [testingBinance, setTestingBinance] = useState(false);

  // All available signal sources (built-in indicators + custom/personal UserScripts)
  const indicatorCatalog = useMemo<IndicatorDefinition[]>(() => {
    const scriptDefs = userScripts
      .filter((s) => s.deletedAt === null)
      .map((s) => userScriptToDefinition(s));
    return [...scriptDefs, ...BUILT_IN_INDICATOR_DEFINITIONS];
  }, [userScripts]);

  const selectedIndicatorDef = useMemo(
    () => indicatorCatalog.find((d) => d.id === draft.indicatorId) ?? null,
    [indicatorCatalog, draft.indicatorId]
  );

  // Load saved bots, executions, and masked Binance credential status on mount
  const reloadBotsAndLogs = useCallback(async () => {
    try {
      const [loadedBots, loadedLogs, credsStatus] = await Promise.all([
        fetchBots(),
        fetchBotExecutions(undefined, 150),
        fetchBinanceCredentialsStatus(),
      ]);
      setBots(loadedBots);
      setExecutions(loadedLogs);
      setBinanceStatus(credsStatus);

      setSelectedBotId((prevId) => {
        if (prevId && loadedBots.some((b) => b.id === prevId)) {
          return prevId;
        }
        if (loadedBots.length > 0) {
          setDraft(loadedBots[0]!);
          return loadedBots[0]!.id;
        }
        return null;
      });
    } catch {
      // Offline / backend not reachable
    } finally {
      setLoadingBots(false);
    }
  }, []);

  useEffect(() => {
    void reloadBotsAndLogs();
  }, [reloadBotsAndLogs]);

  const selectBot = (bot: BotStrategyConfig) => {
    setSelectedBotId(bot.id);
    setDraft(bot);
    setBacktestResult(null);
    setOptimizationResult(null);
    setBacktestError(null);
    setSaveFeedback(null);
    setWebhookTestMsg(null);
  };

  const handleNewBot = () => {
    const firstScript = userScripts.find((s) => s.deletedAt === null);
    const defaultInd = firstScript ? firstScript.id : 'ao-norm-adx';
    const def = indicatorCatalog.find((d) => d.id === defaultInd);
    const created = createDefaultBotStrategy({
      name: isEs ? `Bot ${activeSymbol} ${activeTimeframe}` : `${activeSymbol} ${activeTimeframe} Strategy`,
      symbol: activeSymbol,
      timeframe: activeTimeframe,
      indicatorId: defaultInd,
      indicatorName: def?.name,
      indicatorParams: def ? resolveIndicatorParams(def, {}) : {},
      longSignalKey: firstScript ? 'signalLong' : 'changeToGreen',
      shortSignalKey: firstScript ? 'signalShort' : 'changeToRed',
      positionMode: 'reverse_on_opposite',
      takeProfitPct: 0,
      stopLossPct: 2,
      breakEvenTriggerPct: 1,
      positionSizePct: 10,
      leverage: 10,
      filters: { smaEnabled: true, smaPeriod: 200 },
    });
    setSelectedBotId(null);
    setDraft(created);
    setBacktestResult(null);
    setOptimizationResult(null);
    setBacktestError(null);
    setSaveFeedback(null);
  };

  const handleSaveBot = async (): Promise<BotStrategyConfig | null> => {
    setSavingBot(true);
    setSaveFeedback(null);
    try {
      const asset = resolveAssetDescriptor(draft.symbol);
      const payload: BotStrategyConfig = {
        ...draft,
        symbol: asset.symbol,
        provider: asset.provider,
        upstreamSymbol: asset.upstreamSymbol,
        indicatorName: selectedIndicatorDef?.name ?? draft.indicatorName,
        updatedAt: Date.now(),
      };
      const exists = bots.some((b) => b.id === payload.id);
      const saved = exists ? await saveBot(payload) : await createBot(payload);
      setBots((prev) =>
        exists ? prev.map((b) => (b.id === saved.id ? saved : b)) : [saved, ...prev]
      );
      setSelectedBotId(saved.id);
      setDraft(saved);
      setSaveFeedback(isEs ? 'Estrategia guardada en SQLite' : 'Strategy saved to SQLite');
      return saved;
    } catch (err) {
      setSaveFeedback(err instanceof Error ? err.message : 'Save failed');
      return null;
    } finally {
      setSavingBot(false);
    }
  };

  const handleDuplicateBot = async (bot: BotStrategyConfig) => {
    const copy = createDefaultBotStrategy({
      ...bot,
      id: undefined,
      name: `${bot.name} (Copy)`,
      enabled: false,
      openPosition: null,
    });
    const saved = await createBot(copy);
    setBots((prev) => [saved, ...prev]);
    selectBot(saved);
  };

  const handleDeleteBot = async (id: string) => {
    await deleteBot(id);
    const remaining = bots.filter((b) => b.id !== id);
    setBots(remaining);
    if (selectedBotId === id) {
      if (remaining.length > 0) {
        selectBot(remaining[0]!);
      } else {
        handleNewBot();
      }
    }
  };

  const handleToggleBotEnabled = async (bot: BotStrategyConfig) => {
    const updated: BotStrategyConfig = {
      ...bot,
      enabled: !bot.enabled,
      updatedAt: Date.now(),
    };
    const saved = await saveBot(updated);
    setBots((prev) => prev.map((b) => (b.id === saved.id ? saved : b)));
    if (draft.id === saved.id) {
      setDraft(saved);
    }
  };

  const handleIndicatorChange = (newIndicatorId: string) => {
    const def = indicatorCatalog.find((d) => d.id === newIndicatorId);
    const defaults: Record<string, number | boolean | string> = {};
    if (def) {
      for (const inp of def.inputs) {
        defaults[inp.key] = inp.defaultValue;
      }
    }
    const isAo = newIndicatorId === 'ao-norm-adx';
    setDraft((prev) => ({
      ...prev,
      indicatorId: newIndicatorId,
      indicatorName: def?.name ?? newIndicatorId,
      indicatorParams: defaults,
      longSignalKey: isAo ? 'changeToGreen' : 'signalLong',
      shortSignalKey: isAo ? 'changeToRed' : 'signalShort',
    }));
  };

  const loadCandlesAndRange = useCallback(
    async (target: BotStrategyConfig): Promise<{ candles: Candle[]; range: BacktestDateRange; asset: ReturnType<typeof resolveAssetDescriptor> }> => {
      const asset = resolveAssetDescriptor(target.symbol);
      const neededLimit = estimateNeededCandles(target.timeframe, rangePreset);
      const cacheKey = `${asset.symbol}:${asset.provider}:${target.timeframe}:${neededLimit}`;

      let candles: Candle[];
      if (
        cachedCandlesMeta &&
        cachedCandlesMeta.key === cacheKey &&
        cachedCandlesMeta.candles.length > 0
      ) {
        candles = cachedCandlesMeta.candles;
      } else {
        const marketRes = await defaultMarketDataClient.loadHistoricalCandles(
          asset,
          target.timeframe,
          neededLimit
        );
        candles = marketRes.candles;
        setCachedCandlesMeta({ key: cacheKey, candles });
      }

      if (candles.length < 10) {
        throw new Error(
          isEs
            ? `Histórico insuficiente para ${asset.symbol} (${target.timeframe}).`
            : `Not enough historical candles for ${asset.symbol} (${target.timeframe}).`
        );
      }

      const lastTime = candles[candles.length - 1]!.time;
      const range: BacktestDateRange = {};
      if (customFromDate) {
        const parsed = Date.parse(`${customFromDate}T00:00:00Z`);
        if (Number.isFinite(parsed)) range.startTimeSec = Math.floor(parsed / 1000);
      } else {
        const presetDays = rangePresetDays(rangePreset);
        if (presetDays !== null) {
          range.startTimeSec = Math.max(candles[0]!.time, lastTime - presetDays * 86_400);
        }
      }
      if (customToDate) {
        const parsed = Date.parse(`${customToDate}T23:59:59Z`);
        if (Number.isFinite(parsed)) range.endTimeSec = Math.floor(parsed / 1000);
      }

      return { candles, range, asset };
    },
    [cachedCandlesMeta, customFromDate, customToDate, isEs, rangePreset]
  );

  const executeBacktest = useCallback(
    async (overrideStrategy?: BotStrategyConfig) => {
      const target = overrideStrategy ?? draft;
      setBacktesting(true);
      setBacktestError(null);

      try {
        const { candles, range, asset } = await loadCandlesAndRange(target);

        const result = await defaultQuantClient.runBacktest(
          candles,
          {
            ...target,
            symbol: asset.symbol,
            provider: asset.provider,
            upstreamSymbol: asset.upstreamSymbol,
          },
          userScripts,
          range,
          `backtest:${target.id}`
        );

        // Auto-suggest detected signals if the selected keys didn't match anything on a custom script
        if (
          result.availableSignals.length > 0 &&
          !result.availableSignals.includes(target.longSignalKey) &&
          !result.availableSignals.includes(target.shortSignalKey)
        ) {
          const inferred = inferDefaultSignalKeys(result.availableSignals);
          const rerun = await defaultQuantClient.runBacktest(
            candles,
            {
              ...target,
              longSignalKey: inferred.longSignalKey,
              shortSignalKey: inferred.shortSignalKey,
            },
            userScripts,
            range,
            `backtest:${target.id}:inferred`
          );
          setDraft((prev) => ({
            ...prev,
            longSignalKey: inferred.longSignalKey,
            shortSignalKey: inferred.shortSignalKey,
          }));
          setBacktestResult(rerun);
        } else {
          setBacktestResult(result);
        }
      } catch (err) {
        setBacktestError(err instanceof Error ? err.message : 'Backtest failed');
      } finally {
        setBacktesting(false);
      }
    },
    [draft, loadCandlesAndRange, userScripts]
  );

  const handleRunBacktest = useCallback(() => executeBacktest(), [executeBacktest]);

  const handleRunOptimization = useCallback(async () => {
    setOptimizing(true);
    setBacktestError(null);
    setResultTab('optimizer');

    try {
      const { candles, range, asset } = await loadCandlesAndRange(draft);
      const optRes = await defaultQuantClient.runOptimization(
        candles,
        {
          ...draft,
          symbol: asset.symbol,
          provider: asset.provider,
          upstreamSymbol: asset.upstreamSymbol,
        },
        userScripts,
        range,
        `optimize:${draft.id}`
      );
      setOptimizationResult(optRes);
    } catch (err) {
      setBacktestError(err instanceof Error ? err.message : 'Optimization failed');
    } finally {
      setOptimizing(false);
    }
  }, [draft, loadCandlesAndRange, userScripts]);

  const handleApplyCandidate = useCallback(
    (candidate: BacktestOptimizationCandidate) => {
      const patched: BotStrategyConfig = {
        ...draft,
        takeProfitPct: candidate.patch.takeProfitPct,
        stopLossPct: candidate.patch.stopLossPct,
        breakEvenTriggerPct: candidate.patch.breakEvenTriggerPct,
        partialTpPct: candidate.patch.partialTpPct,
        partialClosePct: candidate.patch.partialClosePct,
        positionMode: candidate.patch.positionMode,
        filters: { ...candidate.patch.filters },
      };
      setDraft(patched);
      setResultTab('overview');
      setSaveFeedback(
        isEs
          ? `Preset aplicado (${candidate.label}). Pulsa Guardar si deseas conservarlo.`
          : `Preset applied (${candidate.label}). Click Save Bot to persist it.`
      );
      void executeBacktest(patched);
    },
    [draft, executeBacktest, isEs]
  );

  const updateFilters = (patch: Partial<BotConfluenceFilters>) => {
    setDraft((prev) => ({
      ...prev,
      filters: {
        ...(prev.filters ?? {}),
        ...patch,
      },
    }));
  };

  const handleTestWebhook = async () => {
    setWebhookTesting(true);
    setWebhookTestMsg(null);
    try {
      const log = await testBotWebhook(draft);
      setWebhookTestMsg({ ok: log.status === 'ok', text: log.detail });
      setExecutions((prev) => [log, ...prev]);
    } catch (err) {
      setWebhookTestMsg({
        ok: false,
        text: err instanceof Error ? err.message : 'Webhook test failed',
      });
    } finally {
      setWebhookTesting(false);
    }
  };

  const handleSaveBinanceKeys = async () => {
    setBinanceConnMsg(null);
    try {
      const status = await saveBinanceCredentialsApi({
        apiKey: binanceApiKeyInput,
        apiSecret: binanceApiSecretInput,
        testnet: draft.binanceAction.testnet,
      });
      setBinanceStatus(status);
      setBinanceApiKeyInput('');
      setBinanceApiSecretInput('');
      setBinanceConnMsg({
        ok: true,
        text: isEs
          ? 'Claves guardadas localmente en SQLite (nunca se suben a Git).'
          : 'Credentials saved locally in SQLite (never synced to Git).',
      });
    } catch (err) {
      setBinanceConnMsg({
        ok: false,
        text: err instanceof Error ? err.message : 'Failed saving credentials',
      });
    }
  };

  const handleTestBinance = async () => {
    setTestingBinance(true);
    setBinanceConnMsg(null);
    try {
      const res: BinanceTestResponse = await testBinanceConnectionApi(
        draft.binanceAction.marketType,
        draft.binanceAction.testnet
      );
      const balStr =
        res.balances && res.balances.length > 0
          ? ` — ${res.balances.map((b) => `${b.asset}: ${Number(b.free).toFixed(4)}`).join(', ')}`
          : '';
      setBinanceConnMsg({ ok: res.ok, text: `${res.message}${balStr}` });
    } catch (err) {
      setBinanceConnMsg({
        ok: false,
        text: err instanceof Error ? err.message : 'Binance test failed',
      });
    } finally {
      setTestingBinance(false);
    }
  };

  const filteredTrades = useMemo(() => {
    const list = backtestResult?.trades ?? [];
    switch (tradeFilter) {
      case 'wins':
        return list.filter((tr) => tr.netPnl > 0);
      case 'losses':
        return list.filter((tr) => tr.netPnl <= 0);
      case 'long':
        return list.filter((tr) => tr.side === 'long');
      case 'short':
        return list.filter((tr) => tr.side === 'short');
      default:
        return list;
    }
  }, [backtestResult, tradeFilter]);

  const availableSignalOptions = useMemo(() => {
    const set = new Set<string>(backtestResult?.availableSignals ?? []);
    if (draft.longSignalKey) set.add(draft.longSignalKey);
    if (draft.shortSignalKey) set.add(draft.shortSignalKey);
    if (draft.longExitSignalKey) set.add(draft.longExitSignalKey);
    if (draft.shortExitSignalKey) set.add(draft.shortExitSignalKey);
    if (draft.indicatorId === 'ao-norm-adx') {
      set.add('changeToGreen');
      set.add('changeToRed');
      set.add('ao_crossUp');
      set.add('ao_crossDown');
    } else {
      set.add('signalLong');
      set.add('signalShort');
      set.add('bullishDiv');
      set.add('bearishDiv');
    }
    return Array.from(set);
  }, [
    backtestResult,
    draft.indicatorId,
    draft.longSignalKey,
    draft.shortSignalKey,
    draft.longExitSignalKey,
    draft.shortExitSignalKey,
  ]);

  const m = backtestResult?.metrics ?? null;

  return (
    <div
      data-testid="bots-workspace"
      className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden bg-[#0B0E14] text-[#E6EDF3]"
    >
      {/* LEFT SIDEBAR: SAVED STRATEGIES & LIVE BOTS */}
      <aside className="w-full lg:w-72 shrink-0 border-b lg:border-b-0 lg:border-r border-[#2A2E39] bg-[#131722] flex flex-col max-h-64 lg:max-h-none overflow-hidden">
        <div className="px-3 py-2.5 border-b border-[#2A2E39] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Bot className="w-4 h-4 text-[#2962FF] shrink-0" />
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#E6EDF3] truncate">
              {isEs ? 'Bots y Estrategias' : 'Bots & Strategies'}
            </h2>
            <span className="px-1.5 py-0.2 rounded-full bg-[#0B0E14] border border-[#2A2E39] text-[10px] font-semibold text-[#8B949E] tabular-nums shrink-0">
              {bots.length}
            </span>
          </div>
          <button
            type="button"
            data-testid="bot-new-btn"
            onClick={handleNewBot}
            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#2962FF] hover:bg-[#1E53E5] text-white text-[11px] font-semibold cursor-pointer shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{isEs ? 'Nuevo' : 'New'}</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
          {loadingBots ? (
            <div className="p-3 text-xs text-[#8B949E]">
              {isEs ? 'Cargando estrategias...' : 'Loading strategies...'}
            </div>
          ) : bots.length === 0 ? (
            <div className="p-3 rounded-lg border border-dashed border-[#2A2E39] text-xs text-[#8B949E] leading-relaxed">
              {isEs
                ? 'Aún no hay bots guardados. Configura tu estrategia a la derecha, simula su rentabilidad histórica y guárdala.'
                : 'No saved bots yet. Configure a strategy on the right, backtest its profitability, and save it.'}
            </div>
          ) : (
            bots.map((bot) => {
              const selected = bot.id === selectedBotId;
              return (
                <div
                  key={bot.id}
                  data-testid={`bot-list-item-${bot.id}`}
                  onClick={() => selectBot(bot)}
                  className={`p-2.5 rounded-lg border transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[#1E222D] border-[#2962FF]'
                      : 'bg-[#0B0E14]/70 border-[#2A2E39] hover:border-[#3A4050]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#E6EDF3] truncate">
                        {bot.name}
                      </div>
                      <div className="text-[11px] text-[#8B949E] tabular-nums mt-0.5">
                        {bot.symbol} · {bot.timeframe} ·{' '}
                        {bot.takeProfitPct > 0 ? `TP ${bot.takeProfitPct}%` : 'Runner'} / SL {bot.stopLossPct}%
                        {bot.leverage > 1 ? ` · ${bot.leverage}x` : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      data-testid={`bot-toggle-live-${bot.id}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleToggleBotEnabled(bot);
                      }}
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase shrink-0 cursor-pointer border ${
                        bot.enabled
                          ? 'bg-[#26A69A]/20 text-[#26A69A] border-[#26A69A]/50'
                          : 'bg-[#1E222D] text-[#8B949E] border-[#2A2E39]'
                      }`}
                    >
                      {bot.enabled ? (isEs ? 'ACTIVO' : 'LIVE') : isEs ? 'PAUSA' : 'PAUSED'}
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-1 mt-2">
                    <div className="flex flex-wrap items-center gap-1">
                      {bot.paperEnabled && (
                        <span className="px-1.5 py-0.5 rounded bg-[#2962FF]/15 text-[#8AB4F8] text-[9.5px] font-semibold">
                          PAPER
                        </span>
                      )}
                      {bot.alertAction.enabled && (
                        <span className="px-1.5 py-0.5 rounded bg-[#FF9800]/15 text-[#FFB74D] text-[9.5px] font-semibold">
                          ALERT
                        </span>
                      )}
                      {bot.webhookAction.enabled && (
                        <span className="px-1.5 py-0.5 rounded bg-purple-500/15 text-purple-300 text-[9.5px] font-semibold">
                          WEBHOOK
                        </span>
                      )}
                      {bot.binanceAction.enabled && (
                        <span className="px-1.5 py-0.5 rounded bg-yellow-500/15 text-yellow-300 text-[9.5px] font-semibold">
                          {bot.binanceAction.testnet ? 'BINANCE TEST' : 'BINANCE LIVE'}
                        </span>
                      )}
                      {bot.filters?.htfEnabled && (
                        <span className="px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-300 text-[9.5px] font-semibold">
                          MTF {bot.filters.htfTimeframe ?? '4h'}
                          {bot.filters.htfMode === 'not_opposite' ? ' ≠' : ''}
                        </span>
                      )}
                      {(bot.maxConcurrentPositions ?? 1) > 1 && (
                        <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 text-[9.5px] font-semibold tabular-nums">
                          ×{bot.maxConcurrentPositions}
                        </span>
                      )}
                      {bot.filters?.smaEnabled && (
                        <span className="px-1.5 py-0.5 rounded bg-[#26A69A]/15 text-[#26A69A] text-[9.5px] font-semibold">
                          SMA{bot.filters.smaPeriod ?? 200}
                        </span>
                      )}
                      {bot.filters?.bbwpExpansionEnabled && (
                        <span className="px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300 text-[9.5px] font-semibold">
                          BBWP↑
                        </span>
                      )}
                      {(bot.longExitSignalKey || bot.shortExitSignalKey) && (
                        <span className="px-1.5 py-0.5 rounded bg-fuchsia-500/20 text-fuchsia-300 text-[9.5px] font-semibold">
                          EXIT-SIG
                        </span>
                      )}
                      {(bot.breakEvenTriggerPct ?? 0) > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 text-[9.5px] font-semibold">
                          BE
                        </span>
                      )}
                      {(bot.partialTpPct ?? 0) > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300 text-[9.5px] font-semibold">
                          PTP
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        title={isEs ? 'Duplicar' : 'Duplicate'}
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleDuplicateBot(bot);
                        }}
                        className="p-1 rounded text-[#8B949E] hover:text-[#E6EDF3] hover:bg-[#2A2E39] cursor-pointer"
                      >
                        <Copy className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        title={isEs ? 'Eliminar' : 'Delete'}
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleDeleteBot(bot.id);
                        }}
                        className="p-1 rounded text-[#8B949E] hover:text-[#EF5350] hover:bg-[#2A2E39] cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </aside>

      {/* MAIN PANEL: STRATEGY BUILDER + BACKTEST SIMULATOR */}
      <div className="flex-1 min-w-0 flex flex-col lg:overflow-y-auto p-3 sm:p-4 pb-8 space-y-4">
        {/* TOP HEADER / ACTION BAR */}
        <div className="rounded-xl border border-[#2A2E39] bg-[#131722] p-3 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[220px]">
              <input
                type="text"
                data-testid="bot-name-input"
                value={draft.name}
                onChange={(e) => setDraft((p) => ({ ...p, name: e.target.value }))}
                placeholder={isEs ? 'Nombre del bot o estrategia' : 'Bot / Strategy Name'}
                className="px-2.5 py-1.5 rounded-lg bg-[#0B0E14] border border-[#2A2E39] text-sm font-semibold text-[#E6EDF3] focus:outline-none focus:border-[#2962FF] min-w-[180px] flex-1 max-w-xs"
              />

              <select
                data-testid="bot-symbol-select"
                value={draft.symbol}
                onChange={(e) => setDraft((p) => ({ ...p, symbol: e.target.value }))}
                className="px-2.5 py-1.5 rounded-lg bg-[#0B0E14] border border-[#2A2E39] text-xs font-semibold text-[#E6EDF3]"
              >
                {Array.from(new Set([draft.symbol, ...watchlist.map((w) => w.symbol)])).map(
                  (sym) => (
                    <option key={sym} value={sym}>
                      {sym}
                    </option>
                  )
                )}
              </select>

              <select
                data-testid="bot-timeframe-select"
                value={draft.timeframe}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, timeframe: e.target.value as Timeframe }))
                }
                className="px-2.5 py-1.5 rounded-lg bg-[#0B0E14] border border-[#2A2E39] text-xs font-semibold text-[#E6EDF3] tabular-nums"
              >
                {SUPPORTED_TIMEFRAMES.map((tf) => (
                  <option key={tf} value={tf}>
                    {tf}
                  </option>
                ))}
              </select>

              <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#0B0E14] border border-[#2A2E39] text-xs cursor-pointer select-none">
                <input
                  type="checkbox"
                  data-testid="bot-enabled-checkbox"
                  checked={draft.enabled}
                  onChange={(e) => setDraft((p) => ({ ...p, enabled: e.target.checked }))}
                  className="accent-[#26A69A]"
                />
                <span className={draft.enabled ? 'text-[#26A69A] font-semibold' : 'text-[#8B949E]'}>
                  {isEs ? 'Bot Activo en Vivo' : 'Live Runner ON'}
                </span>
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="bot-save-btn"
                disabled={savingBot}
                onClick={() => void handleSaveBot()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1E222D] hover:bg-[#2A2E39] border border-[#2A2E39] text-xs font-semibold text-[#E6EDF3] cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5 text-[#2962FF]" />
                <span>{savingBot ? '...' : isEs ? 'Guardar' : 'Save Bot'}</span>
              </button>

              <button
                type="button"
                data-testid="run-optimize-btn"
                disabled={optimizing || backtesting}
                title={
                  isEs
                    ? 'Búsqueda combinatoria determinista en rejilla H1 (muestra) / H2 (fuera de muestra) en Web Worker'
                    : 'Deterministic combinatorial grid search split into H1 (in-sample) / H2 (out-of-sample) in Web Worker'
                }
                onClick={() => void handleRunOptimization()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/50 text-amber-300 text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {optimizing ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                <span>
                  {optimizing
                    ? isEs
                      ? 'Optimizando...'
                      : 'Optimizing...'
                    : isEs
                      ? 'Optimizar / Comparar'
                      : 'Optimize / Compare'}
                </span>
              </button>

              <button
                type="button"
                data-testid="run-backtest-btn"
                disabled={backtesting || optimizing}
                onClick={() => void handleRunBacktest()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#2962FF] hover:bg-[#1E53E5] text-white text-xs font-semibold shadow-sm cursor-pointer disabled:opacity-50"
              >
                {backtesting ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Play className="w-3.5 h-3.5 fill-current" />
                )}
                <span>
                  {backtesting
                    ? isEs
                      ? 'Simulando...'
                      : 'Simulating...'
                    : isEs
                      ? 'Simular Estrategia'
                      : 'Run Backtest'}
                </span>
              </button>
            </div>
          </div>

          {saveFeedback && (
            <div className="text-[11px] text-[#26A69A] flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{saveFeedback}</span>
            </div>
          )}

          {/* DATE RANGE SELECTOR FOR SIMULATION */}
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#2A2E39]/70 text-xs">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[#8B949E]">
              {isEs ? 'Periodo de Simulación:' : 'Backtest Window:'}
            </span>
            <div className="flex items-center bg-[#0B0E14] rounded-lg border border-[#2A2E39] p-0.5">
              {(
                [
                  { id: '7d', label: '7D' },
                  { id: '30d', label: '30D' },
                  { id: '90d', label: '90D' },
                  { id: '180d', label: '6M' },
                  { id: '1y', label: '1Y' },
                  { id: 'all', label: 'MAX' },
                ] as const
              ).map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  data-testid={`range-preset-${preset.id}`}
                  onClick={() => {
                    setRangePreset(preset.id);
                    setCustomFromDate('');
                    setCustomToDate('');
                  }}
                  className={`px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer ${
                    rangePreset === preset.id && !customFromDate && !customToDate
                      ? 'bg-[#2962FF] text-white'
                      : 'text-[#8B949E] hover:text-[#E6EDF3]'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5 text-[11px] text-[#8B949E]">
              <span>{isEs ? 'Desde' : 'From'}</span>
              <input
                type="date"
                value={customFromDate}
                onChange={(e) => setCustomFromDate(e.target.value)}
                className="px-2 py-0.5 rounded bg-[#0B0E14] border border-[#2A2E39] text-[#E6EDF3] text-[11px]"
              />
              <span>{isEs ? 'Hasta' : 'To'}</span>
              <input
                type="date"
                value={customToDate}
                onChange={(e) => setCustomToDate(e.target.value)}
                className="px-2 py-0.5 rounded bg-[#0B0E14] border border-[#2A2E39] text-[#E6EDF3] text-[11px]"
              />
            </div>
          </div>

          {/* EDITOR SECTION SUB-TABS */}
          <div className="flex flex-wrap items-center gap-1 pt-1 border-t border-[#2A2E39]/70">
            {(
              [
                {
                  id: 'strategy',
                  label: isEs ? '1. Señales e Indicador' : '1. Signals & Indicator',
                  icon: FlaskConical,
                },
                {
                  id: 'risk',
                  label: isEs ? '2. TP / SL y Gestión de Riesgo' : '2. TP / SL & Risk Controls',
                  icon: Sliders,
                },
                {
                  id: 'actions',
                  label: isEs ? '3. Acciones (Alertas / Webhook / Exchange)' : '3. Live Actions (Alerts / Webhook / Exchange)',
                  icon: Webhook,
                },
              ] as const
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                data-testid={`bot-section-${id}`}
                onClick={() => setEditorSection(id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  editorSection === id
                    ? 'bg-[#1E222D] text-[#E6EDF3] border border-[#2962FF]/70'
                    : 'text-[#8B949E] hover:text-[#E6EDF3] border border-transparent'
                }`}
              >
                <Icon className="w-3.5 h-3.5 text-[#2962FF]" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          {/* SECTION 1: STRATEGY & INDICATOR SIGNALS */}
          {editorSection === 'strategy' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-[#8B949E]">
                  {isEs ? 'Indicador / Script Fuente' : 'Signal Indicator / Script'}
                </label>
                <select
                  data-testid="bot-indicator-select"
                  value={draft.indicatorId}
                  onChange={(e) => handleIndicatorChange(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-[#0B0E14] border border-[#2A2E39] text-xs text-[#E6EDF3]"
                >
                  {indicatorCatalog.map((def) => (
                    <option key={def.id} value={def.id}>
                      {def.name} {def.isBuiltIn ? '' : '(Script)'}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-[#8B949E]">
                  {isEs ? 'Señal de Entrada LONG' : 'LONG Entry Signal'}
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={draft.allowLong}
                    onChange={(e) => setDraft((p) => ({ ...p, allowLong: e.target.checked }))}
                    className="accent-[#26A69A]"
                    title="Enable Long"
                  />
                  <select
                    data-testid="bot-long-signal-select"
                    value={draft.longSignalKey}
                    onChange={(e) => setDraft((p) => ({ ...p, longSignalKey: e.target.value }))}
                    className="flex-1 px-2.5 py-1.5 rounded-lg bg-[#0B0E14] border border-[#2A2E39] text-xs text-[#26A69A] font-mono"
                  >
                    {availableSignalOptions.map((key) => (
                      <option key={key} value={key}>
                        {key}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-[#8B949E]">
                  {isEs ? 'Señal de Entrada SHORT' : 'SHORT Entry Signal'}
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={draft.allowShort}
                    onChange={(e) => setDraft((p) => ({ ...p, allowShort: e.target.checked }))}
                    className="accent-[#EF5350]"
                    title="Enable Short"
                  />
                  <select
                    data-testid="bot-short-signal-select"
                    value={draft.shortSignalKey}
                    onChange={(e) => setDraft((p) => ({ ...p, shortSignalKey: e.target.value }))}
                    className="flex-1 px-2.5 py-1.5 rounded-lg bg-[#0B0E14] border border-[#2A2E39] text-xs text-[#EF5350] font-mono"
                  >
                    {availableSignalOptions.map((key) => (
                      <option key={key} value={key}>
                        {key}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="md:col-span-3 grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                <div className="space-y-1">
                  <label className="block text-[11px] font-medium text-[#8B949E]">
                    {isEs ? 'Gestión ante Señal Contraria' : 'Position Handling Mode'}
                  </label>
                  <select
                    data-testid="bot-position-mode-select"
                    value={draft.positionMode}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        positionMode: e.target.value as BotPositionMode,
                      }))
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#0B0E14] border border-[#2A2E39] text-xs text-[#E6EDF3]"
                  >
                    <option value="reverse_on_opposite">
                      {isEs
                        ? 'Revertir en señal contraria (Reverse)'
                        : 'Reverse on Opposite Signal'}
                    </option>
                    <option value="ignore_while_open">
                      {isEs
                        ? 'Esperar a TP o SL (1 operación)'
                        : 'Wait for TP / SL (Single Position)'}
                    </option>
                    <option value="pyramiding">
                      {isEs
                        ? 'Abrir trades en paralelo (Pyramiding / Hedging)'
                        : 'Open Parallel Trades (Pyramiding / Hedging)'}
                    </option>
                  </select>
                  {draft.positionMode === 'pyramiding' && (
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <label className="text-[10.5px] text-[#8B949E]">
                        {isEs ? 'Máx. trades paralelos' : 'Max parallel trades'}
                      </label>
                      <input
                        type="number"
                        min="1"
                        max="100"
                        step="1"
                        data-testid="bot-max-concurrent-input"
                        value={draft.maxConcurrentPositions ?? 5}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            maxConcurrentPositions: Math.max(
                              1,
                              Math.min(100, Math.round(Number(e.target.value) || 5))
                            ),
                          }))
                        }
                        className="w-16 px-2 py-0.5 rounded bg-[#0B0E14] border border-[#2A2E39] text-[11px] text-right text-[#E6EDF3] tabular-nums"
                      />
                    </div>
                  )}
                  {draft.positionMode === 'pyramiding' && draft.positionSizePct >= 100 && (
                    <div className="text-[10px] text-amber-300/90 leading-snug pt-0.5">
                      {isEs
                        ? 'Consejo: usa Tamaño de Posición < 100% (ej. 10%) en Riesgo para tener margen libre al abrir trades en paralelo.'
                        : 'Tip: set Position Size < 100% (e.g. 10%) in Risk Controls so cash remains free for parallel trades.'}
                    </div>
                  )}
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-1">
                    <label className="block text-[11px] font-medium text-[#26A69A]">
                      Take Profit ({draft.tpSlMode === 'roe' ? '% ROE' : '%'})
                    </label>
                    {draft.takeProfitPct === 0 ? (
                      <span
                        data-testid="bot-tp-roe-badge"
                        className="text-[10px] font-semibold text-cyan-300"
                      >
                        {isEs ? '0 = Runner libre' : '0 = Uncapped Runner'}
                      </span>
                    ) : (
                      formatMoveEquivalence(draft.takeProfitPct, draft.leverage, draft.tpSlMode, isEs) && (
                        <span
                          data-testid="bot-tp-roe-badge"
                          className="text-[10px] font-semibold text-[#26A69A]/90 tabular-nums"
                        >
                          ≈ +{formatMoveEquivalence(draft.takeProfitPct, draft.leverage, draft.tpSlMode, isEs)}
                        </span>
                      )
                    )}
                  </div>
                  <input
                    type="number"
                    step="0.25"
                    min="0"
                    data-testid="bot-tp-input"
                    value={draft.takeProfitPct}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, takeProfitPct: Math.max(0, Number(e.target.value) || 0) }))
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#0B0E14] border border-[#26A69A]/40 text-xs text-[#E6EDF3] tabular-nums"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-1">
                    <label className="block text-[11px] font-medium text-[#EF5350]">
                      Stop Loss ({draft.tpSlMode === 'roe' ? '% ROE' : '%'})
                    </label>
                    {formatMoveEquivalence(draft.stopLossPct, draft.leverage, draft.tpSlMode, isEs) && (
                      <span
                        data-testid="bot-sl-roe-badge"
                        className="text-[10px] font-semibold text-[#EF5350]/90 tabular-nums"
                      >
                        ≈ -{formatMoveEquivalence(draft.stopLossPct, draft.leverage, draft.tpSlMode, isEs)}
                      </span>
                    )}
                  </div>
                  <input
                    type="number"
                    step="0.25"
                    min="0"
                    data-testid="bot-sl-input"
                    value={draft.stopLossPct}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, stopLossPct: Math.max(0, Number(e.target.value) || 0) }))
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#0B0E14] border border-[#EF5350]/40 text-xs text-[#E6EDF3] tabular-nums"
                  />
                </div>
              </div>

                {/* Optional Custom Exit Signals (e.g. bearishDiv / bullishDiv) */}
              <div className="md:col-span-3 grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1 border-t border-[#2A2E39]/50">
                <div className="space-y-1">
                  <label className="block text-[11px] font-medium text-[#8B949E]">
                    {isEs ? 'Salida LONG por Señal (opc.)' : 'LONG Exit Signal (opt.)'}
                  </label>
                  <select
                    data-testid="bot-long-exit-select"
                    value={draft.longExitSignalKey ?? ''}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        longExitSignalKey: e.target.value || undefined,
                      }))
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#0B0E14] border border-[#2A2E39] text-xs text-fuchsia-300 font-mono"
                  >
                    <option value="">{isEs ? '— Ninguna —' : '— None —'}</option>
                    {availableSignalOptions.map((key) => (
                      <option key={key} value={key}>
                        {key}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="block text-[11px] font-medium text-[#8B949E]">
                    {isEs ? 'Salida SHORT por Señal (opc.)' : 'SHORT Exit Signal (opt.)'}
                  </label>
                  <select
                    data-testid="bot-short-exit-select"
                    value={draft.shortExitSignalKey ?? ''}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        shortExitSignalKey: e.target.value || undefined,
                      }))
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#0B0E14] border border-[#2A2E39] text-xs text-fuchsia-300 font-mono"
                  >
                    <option value="">{isEs ? '— Ninguna —' : '— None —'}</option>
                    {availableSignalOptions.map((key) => (
                      <option key={key} value={key}>
                        {key}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-end pb-1">
                  <label className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[#0B0E14] border border-[#2A2E39] text-[11px] cursor-pointer w-full">
                    <input
                      type="checkbox"
                      data-testid="bot-exit-profit-only-toggle"
                      disabled={!draft.longExitSignalKey && !draft.shortExitSignalKey}
                      checked={draft.exitSignalOnlyInProfit ?? true}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          exitSignalOnlyInProfit: e.target.checked,
                        }))
                      }
                      className="accent-fuchsia-400"
                    />
                    <span
                      className={
                        !draft.longExitSignalKey && !draft.shortExitSignalKey
                          ? 'text-[#8B949E]/50'
                          : 'text-[#E6EDF3]'
                      }
                    >
                      {isEs
                        ? 'Cerrar por señal solo en ganancia'
                        : 'Trigger exit signal only in profit'}
                    </span>
                  </label>
                </div>
              </div>

              {/* Optional Confluence Filters (MTF Top-Down, SMA Trend, ADX/ADX↑, AO, BBWP Expansion) */}
              <div
                data-testid="bot-confluence-filters"
                className="md:col-span-3 pt-2 border-t border-[#2A2E39]/60 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-[#8B949E] inline-flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#26A69A]" />
                    <span>
                      {isEs
                        ? 'Filtros Multi-Temporal y de Confluencia (Opcionales)'
                        : 'Multi-Timeframe & Confluence Filters (Optional)'}
                    </span>
                  </span>
                  <span className="text-[10px] text-[#8B949E]">
                    {isEs
                      ? 'Top-Down (verde=Long, rojo=Short, gris=sin entrada) · sin look-ahead'
                      : 'Top-Down (green=Long, red=Short, gray=flat) · zero look-ahead'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2">
                  {/* Multi-Timeframe Top-Down Filter */}
                  <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#0B0E14] border border-indigo-500/40">
                    <label className="inline-flex items-center gap-1.5 text-[11px] cursor-pointer min-w-0">
                      <input
                        type="checkbox"
                        data-testid="bot-filter-htf-toggle"
                        checked={Boolean(draft.filters?.htfEnabled)}
                        onChange={(e) =>
                          updateFilters({
                            htfEnabled: e.target.checked,
                            htfTimeframe: draft.filters?.htfTimeframe ?? '4h',
                          })
                        }
                        className="accent-indigo-400"
                      />
                      <span className="truncate font-medium text-indigo-200">
                        {isEs ? 'Filtro Top-Down (HTF)' : 'Top-Down HTF Bias'}
                      </span>
                    </label>
                    <div className="flex items-center gap-1 shrink-0">
                      <select
                        data-testid="bot-filter-htf-mode"
                        disabled={!draft.filters?.htfEnabled}
                        value={draft.filters?.htfMode ?? 'aligned'}
                        onChange={(e) =>
                          updateFilters({
                            htfMode: e.target.value as 'aligned' | 'not_opposite',
                          })
                        }
                        title={
                          isEs
                            ? 'Misma dirección: exige zona verde/roja. No contraria: bloquea solo la zona opuesta (permite gris).'
                            : 'Aligned: requires green/red HTF zone. Not opposite: only blocks opposite zone (allows neutral/gray).'
                        }
                        className="px-1.5 py-0.5 rounded bg-[#131722] border border-[#2A2E39] text-[10.5px] text-[#E6EDF3] disabled:opacity-40"
                      >
                        <option value="aligned">
                          {isEs ? 'Alineado' : 'Aligned'}
                        </option>
                        <option value="not_opposite">
                          {isEs ? 'No contrario' : 'Not opposite'}
                        </option>
                      </select>
                      <select
                        data-testid="bot-filter-htf-tf"
                        disabled={!draft.filters?.htfEnabled}
                        value={draft.filters?.htfTimeframe ?? '4h'}
                        onChange={(e) =>
                          updateFilters({ htfTimeframe: e.target.value as Timeframe })
                        }
                        className="px-1.5 py-0.5 rounded bg-[#131722] border border-[#2A2E39] text-[11px] text-[#E6EDF3] tabular-nums disabled:opacity-40"
                      >
                        {(['4h', '1D', '1W'] as const).map((tf) => (
                          <option key={tf} value={tf}>
                            {tf}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* SMA Trend Filter */}
                  <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#0B0E14] border border-[#2A2E39]">
                    <label className="inline-flex items-center gap-1.5 text-[11px] cursor-pointer min-w-0">
                      <input
                        type="checkbox"
                        data-testid="bot-filter-sma-toggle"
                        checked={Boolean(draft.filters?.smaEnabled)}
                        onChange={(e) =>
                          updateFilters({
                            smaEnabled: e.target.checked,
                            smaPeriod: draft.filters?.smaPeriod ?? 200,
                          })
                        }
                        className="accent-[#26A69A]"
                      />
                      <span className="truncate font-medium text-[#E6EDF3]">
                        {isEs ? 'Tendencia SMA' : 'SMA Trend'}
                      </span>
                    </label>
                    <input
                      type="number"
                      min="5"
                      max="500"
                      data-testid="bot-filter-sma-period"
                      disabled={!draft.filters?.smaEnabled}
                      value={draft.filters?.smaPeriod ?? 200}
                      onChange={(e) =>
                        updateFilters({
                          smaPeriod: Math.max(5, Math.min(500, Math.round(Number(e.target.value) || 200))),
                        })
                      }
                      className="w-16 px-1.5 py-0.5 rounded bg-[#131722] border border-[#2A2E39] text-[11px] text-right tabular-nums disabled:opacity-40"
                    />
                  </div>

                  {/* Min ADX + ADX Rising Filter */}
                  <div className="flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#0B0E14] border border-[#2A2E39]">
                    <label className="inline-flex items-center gap-1.5 text-[11px] cursor-pointer min-w-0">
                      <input
                        type="checkbox"
                        data-testid="bot-filter-adx-toggle"
                        checked={Boolean(draft.filters?.adxEnabled)}
                        onChange={(e) =>
                          updateFilters({
                            adxEnabled: e.target.checked,
                            adxPeriod: draft.filters?.adxPeriod ?? 14,
                            minAdx: draft.filters?.minAdx ?? 18,
                          })
                        }
                        className="accent-[#2962FF]"
                      />
                      <span className="truncate font-medium text-[#E6EDF3]">ADX ≥</span>
                    </label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min="5"
                        max="60"
                        data-testid="bot-filter-adx-min"
                        disabled={!draft.filters?.adxEnabled}
                        value={draft.filters?.minAdx ?? 18}
                        onChange={(e) =>
                          updateFilters({
                            minAdx: Math.max(5, Math.min(60, Number(e.target.value) || 18)),
                          })
                        }
                        className="w-12 px-1 py-0.5 rounded bg-[#131722] border border-[#2A2E39] text-[11px] text-right tabular-nums disabled:opacity-40"
                      />
                      <label
                        title={isEs ? 'Requerir ADX subiendo' : 'Require rising ADX'}
                        className="inline-flex items-center gap-1 text-[10.5px] text-[#8AB4F8] cursor-pointer shrink-0"
                      >
                        <input
                          type="checkbox"
                          data-testid="bot-filter-adx-rising"
                          checked={Boolean(draft.filters?.adxRising)}
                          onChange={(e) => updateFilters({ adxRising: e.target.checked })}
                          className="accent-[#2962FF]"
                        />
                        <span>↑</span>
                      </label>
                    </div>
                  </div>

                  {/* AO Direction Filter */}
                  <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#0B0E14] border border-[#2A2E39]">
                    <label className="inline-flex items-center gap-1.5 text-[11px] cursor-pointer min-w-0">
                      <input
                        type="checkbox"
                        data-testid="bot-filter-ao-toggle"
                        checked={Boolean(draft.filters?.aoEnabled)}
                        onChange={(e) => updateFilters({ aoEnabled: e.target.checked })}
                        className="accent-amber-400"
                      />
                      <span className="truncate font-medium text-[#E6EDF3]">
                        {isEs ? 'Dirección AO (L>0 / S<0)' : 'AO Momentum (L>0 / S<0)'}
                      </span>
                    </label>
                  </div>

                  {/* BBWP Expansion Filter */}
                  <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#0B0E14] border border-[#2A2E39]">
                    <label className="inline-flex items-center gap-1.5 text-[11px] cursor-pointer min-w-0">
                      <input
                        type="checkbox"
                        data-testid="bot-filter-bbwp-toggle"
                        checked={Boolean(draft.filters?.bbwpExpansionEnabled)}
                        onChange={(e) =>
                          updateFilters({
                            bbwpExpansionEnabled: e.target.checked,
                            bbwpMaxRecent: draft.filters?.bbwpMaxRecent ?? 35,
                          })
                        }
                        className="accent-sky-400"
                      />
                      <span className="truncate font-medium text-[#E6EDF3]">
                        {isEs ? 'Expansión BBWP ≤' : 'BBWP Expansion ≤'}
                      </span>
                    </label>
                    <input
                      type="number"
                      min="10"
                      max="90"
                      data-testid="bot-filter-bbwp-max"
                      disabled={!draft.filters?.bbwpExpansionEnabled}
                      value={draft.filters?.bbwpMaxRecent ?? 35}
                      onChange={(e) =>
                        updateFilters({
                          bbwpMaxRecent: Math.max(10, Math.min(90, Number(e.target.value) || 35)),
                        })
                      }
                      className="w-14 px-1.5 py-0.5 rounded bg-[#131722] border border-[#2A2E39] text-[11px] text-right tabular-nums disabled:opacity-40"
                    />
                  </div>
                </div>
              </div>

              {/* Editable indicator inputs (compact grid) */}
              {selectedIndicatorDef && selectedIndicatorDef.inputs.length > 0 && (
                <div className="md:col-span-3 pt-2 border-t border-[#2A2E39]/60">
                  <div className="text-[11px] font-semibold text-[#8B949E] mb-2">
                    {isEs ? 'Parámetros del Indicador' : 'Indicator Inputs'} ({selectedIndicatorDef.name})
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2">
                    {selectedIndicatorDef.inputs
                      .filter((inp) => inp.type === 'number' || inp.type === 'select' || inp.type === 'boolean')
                      .slice(0, 12)
                      .map((inp) => {
                        const val = draft.indicatorParams[inp.key] ?? inp.defaultValue;
                        return (
                          <div key={inp.key} className="space-y-0.5">
                            <label className="block text-[10px] text-[#8B949E] truncate" title={inp.label}>
                              {inp.label}
                            </label>
                            {inp.type === 'boolean' ? (
                              <input
                                type="checkbox"
                                checked={Boolean(val)}
                                onChange={(e) =>
                                  setDraft((p) => ({
                                    ...p,
                                    indicatorParams: {
                                      ...p.indicatorParams,
                                      [inp.key]: e.target.checked,
                                    },
                                  }))
                                }
                                className="accent-[#2962FF]"
                              />
                            ) : inp.type === 'select' ? (
                              <select
                                value={String(val)}
                                onChange={(e) =>
                                  setDraft((p) => ({
                                    ...p,
                                    indicatorParams: {
                                      ...p.indicatorParams,
                                      [inp.key]: e.target.value,
                                    },
                                  }))
                                }
                                className="w-full px-1.5 py-1 rounded bg-[#0B0E14] border border-[#2A2E39] text-[11px] text-[#E6EDF3]"
                              >
                                {(inp.options ?? []).map((opt) => {
                                  const optVal = typeof opt === 'string' ? opt : opt.value;
                                  const optLabel = typeof opt === 'string' ? opt : opt.label;
                                  return (
                                    <option key={optVal} value={optVal}>
                                      {optLabel}
                                    </option>
                                  );
                                })}
                              </select>
                            ) : (
                              <input
                                type="number"
                                step={inp.step ?? 1}
                                value={Number(val)}
                                onChange={(e) =>
                                  setDraft((p) => ({
                                    ...p,
                                    indicatorParams: {
                                      ...p.indicatorParams,
                                      [inp.key]: Number(e.target.value),
                                    },
                                  }))
                                }
                                className="w-full px-1.5 py-1 rounded bg-[#0B0E14] border border-[#2A2E39] text-[11px] text-[#E6EDF3] tabular-nums"
                              />
                            )}
                          </div>
                        );
                      })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* SECTION 2: RISK & SIMULATOR SETTINGS */}
          {editorSection === 'risk' && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 pt-1">
              <div className="space-y-1">
                <label className="block text-[11px] text-[#8B949E]">
                  {isEs ? 'Capital Inicial ($)' : 'Initial Capital ($)'}
                </label>
                <input
                  type="number"
                  min="10"
                  value={draft.initialCapital}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, initialCapital: Math.max(10, Number(e.target.value) || 1000) }))
                  }
                  className="w-full px-2 py-1.5 rounded-lg bg-[#0B0E14] border border-[#2A2E39] text-xs tabular-nums"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] text-[#8B949E]">
                  {isEs ? 'Tamaño Posición (%)' : 'Position Size (%)'}
                </label>
                <input
                  type="number"
                  min="1"
                  max="100"
                  value={draft.positionSizePct}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      positionSizePct: Math.max(1, Math.min(100, Number(e.target.value) || 100)),
                    }))
                  }
                  className="w-full px-2 py-1.5 rounded-lg bg-[#0B0E14] border border-[#2A2E39] text-xs tabular-nums"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] text-[#8B949E]">
                  {isEs ? 'Apalancamiento (x)' : 'Leverage (x)'}
                </label>
                <input
                  type="number"
                  min="1"
                  max="50"
                  value={draft.leverage}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      leverage: Math.max(1, Math.min(50, Number(e.target.value) || 1)),
                    }))
                  }
                  className="w-full px-2 py-1.5 rounded-lg bg-[#0B0E14] border border-[#2A2E39] text-xs tabular-nums"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] text-[#8B949E]">
                  {isEs ? 'Base de TP / SL' : 'TP / SL Mode'}
                </label>
                <select
                  value={draft.tpSlMode}
                  onChange={(e) => setDraft((p) => ({ ...p, tpSlMode: e.target.value as BotTpSlMode }))}
                  className="w-full px-2 py-1.5 rounded-lg bg-[#0B0E14] border border-[#2A2E39] text-xs"
                >
                  <option value="price">{isEs ? '% Precio Activo' : 'Asset Price %'}</option>
                  <option value="roe">{isEs ? '% Margen (ROE)' : 'Margin ROE %'}</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] text-[#8B949E]">
                  {isEs ? 'Comisión / lado (%)' : 'Fee / side (%)'}
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={draft.commissionPct}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, commissionPct: Math.max(0, Number(e.target.value) || 0) }))
                  }
                  className="w-full px-2 py-1.5 rounded-lg bg-[#0B0E14] border border-[#2A2E39] text-xs tabular-nums"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] text-[#8B949E]">
                  {isEs ? 'Slippage (%)' : 'Slippage (%)'}
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={draft.slippagePct}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, slippagePct: Math.max(0, Number(e.target.value) || 0) }))
                  }
                  className="w-full px-2 py-1.5 rounded-lg bg-[#0B0E14] border border-[#2A2E39] text-xs tabular-nums"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] text-[#8B949E]">
                  {isEs ? 'Trailing Stop (% opc.)' : 'Trailing Stop (% opt.)'}
                </label>
                <input
                  type="number"
                  step="0.25"
                  min="0"
                  value={draft.trailingStopPct ?? 0}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      trailingStopPct: Math.max(0, Number(e.target.value) || 0),
                    }))
                  }
                  className="w-full px-2 py-1.5 rounded-lg bg-[#0B0E14] border border-[#2A2E39] text-xs tabular-nums"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between gap-1">
                  <label className="block text-[11px] text-amber-300">
                    {isEs ? 'Break-Even @ (%)' : 'Break-Even @ (%)'}
                  </label>
                  {formatMoveEquivalence(draft.breakEvenTriggerPct ?? 0, draft.leverage, draft.tpSlMode, isEs) && (
                    <span className="text-[9.5px] text-amber-300/80 tabular-nums">
                      {formatMoveEquivalence(draft.breakEvenTriggerPct ?? 0, draft.leverage, draft.tpSlMode, isEs)}
                    </span>
                  )}
                </div>
                <input
                  type="number"
                  step="0.25"
                  min="0"
                  data-testid="bot-be-input"
                  value={draft.breakEvenTriggerPct ?? 0}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      breakEvenTriggerPct: Math.max(0, Number(e.target.value) || 0),
                    }))
                  }
                  className="w-full px-2 py-1.5 rounded-lg bg-[#0B0E14] border border-amber-500/40 text-xs tabular-nums"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between gap-1">
                  <label className="block text-[11px] text-cyan-300">
                    {isEs ? 'TP Parcial @ (%)' : 'Partial TP @ (%)'}
                  </label>
                  {formatMoveEquivalence(draft.partialTpPct ?? 0, draft.leverage, draft.tpSlMode, isEs) && (
                    <span className="text-[9.5px] text-cyan-300/80 tabular-nums">
                      {formatMoveEquivalence(draft.partialTpPct ?? 0, draft.leverage, draft.tpSlMode, isEs)}
                    </span>
                  )}
                </div>
                <input
                  type="number"
                  step="0.25"
                  min="0"
                  data-testid="bot-partial-tp-input"
                  value={draft.partialTpPct ?? 0}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      partialTpPct: Math.max(0, Number(e.target.value) || 0),
                    }))
                  }
                  className="w-full px-2 py-1.5 rounded-lg bg-[#0B0E14] border border-cyan-500/40 text-xs tabular-nums"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] text-cyan-300/90">
                  {isEs ? 'Cierre Parcial (%)' : 'Partial Close (%)'}
                </label>
                <input
                  type="number"
                  step="5"
                  min="5"
                  max="95"
                  data-testid="bot-partial-close-input"
                  disabled={(draft.partialTpPct ?? 0) <= 0}
                  value={draft.partialClosePct ?? 50}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      partialClosePct: Math.max(5, Math.min(95, Number(e.target.value) || 50)),
                    }))
                  }
                  className="w-full px-2 py-1.5 rounded-lg bg-[#0B0E14] border border-cyan-500/30 text-xs tabular-nums disabled:opacity-40"
                />
              </div>

              {/* Live Risk-per-Trade & Leverage/ROE Summary */}
              {(() => {
                const effNotionalX = (draft.positionSizePct * draft.leverage) / 100;
                const slRoePct =
                  draft.tpSlMode === 'roe'
                    ? draft.stopLossPct
                    : draft.stopLossPct * draft.leverage;
                const acctRiskPct = (draft.positionSizePct * slRoePct) / 100;
                const tpRoePct =
                  draft.tpSlMode === 'roe'
                    ? draft.takeProfitPct
                    : draft.takeProfitPct * draft.leverage;
                return (
                  <div
                    data-testid="bot-risk-summary"
                    className="col-span-2 sm:col-span-3 lg:col-span-6 px-3 py-2 rounded-lg bg-[#0B0E14] border border-[#2A2E39] flex flex-wrap items-center justify-between gap-2 text-[11px] tabular-nums"
                  >
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="text-[#8B949E]">
                        {isEs ? 'Exposición Nominal:' : 'Notional Exposure:'}{' '}
                        <strong className="text-[#E6EDF3]">
                          {effNotionalX.toFixed(2)}x
                        </strong>{' '}
                        ({draft.positionSizePct}% × {draft.leverage}x)
                      </span>
                      <span className="text-[#EF5350]">
                        {isEs ? 'Riesgo por SL:' : 'SL Risk:'}{' '}
                        <strong>-{slRoePct.toFixed(1)}% ROE</strong> ({`-${acctRiskPct.toFixed(2)}%`}{' '}
                        {isEs ? 'cuenta' : 'acct'})
                      </span>
                      <span className="text-[#26A69A]">
                        {draft.takeProfitPct > 0
                          ? `TP: +${tpRoePct.toFixed(1)}% ROE`
                          : isEs
                            ? 'TP: Runner (sin techo)'
                            : 'TP: Uncapped Runner'}
                      </span>
                    </div>
                    <span className="text-[10.5px] text-[#8B949E]">
                      {(draft.partialTpPct ?? 0) > 0
                        ? isEs
                          ? `Parcial ${draft.partialClosePct ?? 50}% @ +${draft.partialTpPct}% + BE automático`
                          : `Partial ${draft.partialClosePct ?? 50}% @ +${draft.partialTpPct}% + auto-BE`
                        : (draft.breakEvenTriggerPct ?? 0) > 0
                          ? isEs
                            ? `Mueve SL a Break-Even (+comisiones) al tocar +${draft.breakEvenTriggerPct}%`
                            : `Moves SL to Break-Even (+fees) after +${draft.breakEvenTriggerPct}% move`
                          : isEs
                            ? 'Tip: TP = 0 deja correr ganancias hasta señal opuesta o SL'
                            : 'Tip: Set TP = 0 to let winners run until opposite signal or SL'}
                    </span>
                  </div>
                );
              })()}
            </div>
          )}

          {/* SECTION 3: MULTI-ACTION DESTINATIONS (PAPER / ALERTS / WEBHOOK / BINANCE) */}
          {editorSection === 'actions' && (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-3 pt-1">
              {/* Card A: Paper + Notifications / Alarm */}
              <div className="rounded-lg border border-[#2A2E39] bg-[#0B0E14] p-3 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-semibold">
                    <Bell className="w-4 h-4 text-[#FF9800]" />
                    <span>{isEs ? 'Paper Trading + Alarma / Notificaciones' : 'Paper Trading + Alarm & Notifications'}</span>
                  </div>
                </div>

                <div className="flex flex-wrap gap-4 text-xs">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.paperEnabled}
                      onChange={(e) => setDraft((p) => ({ ...p, paperEnabled: e.target.checked }))}
                      className="accent-[#2962FF]"
                    />
                    <span>{isEs ? 'Registrar en Paper Trading en vivo' : 'Track in Live Paper Ledger'}</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.alertAction.enabled}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          alertAction: { ...p.alertAction, enabled: e.target.checked },
                        }))
                      }
                      className="accent-[#FF9800]"
                    />
                    <span>{isEs ? 'Notificación / Alarma In-App' : 'In-App Alarm & Toast'}</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.alertAction.soundEnabled}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          alertAction: { ...p.alertAction, soundEnabled: e.target.checked },
                        }))
                      }
                      className="accent-[#FF9800]"
                    />
                    <span>{isEs ? 'Sonido' : 'Sound'}</span>
                  </label>
                </div>

                <div className="space-y-1">
                  <label className="block text-[11px] text-[#8B949E]">
                    {isEs ? 'Webhook Discord / Telegram (opcional)' : 'Discord / Telegram Notification URL (optional)'}
                  </label>
                  <input
                    type="url"
                    value={draft.alertAction.webhookUrl ?? ''}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        alertAction: { ...p.alertAction, webhookUrl: e.target.value },
                      }))
                    }
                    placeholder="https://discord.com/api/webhooks/..."
                    className="w-full px-2.5 py-1.5 rounded bg-[#131722] border border-[#2A2E39] text-xs"
                  />
                </div>

                {/* External Trading App Webhook */}
                <div className="pt-2 border-t border-[#2A2E39] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
                      <input
                        type="checkbox"
                        data-testid="bot-webhook-enabled"
                        checked={draft.webhookAction.enabled}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            webhookAction: { ...p.webhookAction, enabled: e.target.checked },
                          }))
                        }
                        className="accent-purple-400"
                      />
                      <Webhook className="w-3.5 h-3.5 text-purple-400" />
                      <span>
                        {isEs
                          ? 'Webhook App de Trading (3Commas, WunderTrading, n8n)'
                          : 'External Trading App Webhook (3Commas, WunderTrading, n8n)'}
                      </span>
                    </label>

                    <button
                      type="button"
                      data-testid="bot-test-webhook-btn"
                      disabled={webhookTesting}
                      onClick={() => void handleTestWebhook()}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#1E222D] hover:bg-[#2A2E39] border border-[#2A2E39] text-[11px] font-semibold cursor-pointer"
                    >
                      <Send className="w-3 h-3 text-purple-400" />
                      <span>{isEs ? 'Probar' : 'Test'}</span>
                    </button>
                  </div>

                  <input
                    type="url"
                    data-testid="bot-webhook-url-input"
                    value={draft.webhookAction.url}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        webhookAction: { ...p.webhookAction, url: e.target.value },
                      }))
                    }
                    placeholder="https://app.3commas.io/trade_signal/trading_view"
                    className="w-full px-2.5 py-1.5 rounded bg-[#131722] border border-[#2A2E39] text-xs font-mono"
                  />

                  <div className="flex items-center gap-1.5 text-[10px]">
                    <span className="text-[#8B949E]">{isEs ? 'Plantillas:' : 'Presets:'}</span>
                    {(['generic', '3commas', 'wundertrading'] as const).map((presetKey) => (
                      <button
                        key={presetKey}
                        type="button"
                        onClick={() =>
                          setDraft((p) => ({
                            ...p,
                            webhookAction: {
                              ...p.webhookAction,
                              payloadTemplate: WEBHOOK_PRESET_TEMPLATES[presetKey],
                            },
                          }))
                        }
                        className="px-1.5 py-0.5 rounded bg-[#1E222D] hover:bg-[#2A2E39] text-[#E6EDF3] border border-[#2A2E39] cursor-pointer"
                      >
                        {presetKey}
                      </button>
                    ))}
                  </div>

                  <textarea
                    rows={4}
                    value={draft.webhookAction.payloadTemplate}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        webhookAction: { ...p.webhookAction, payloadTemplate: e.target.value },
                      }))
                    }
                    className="w-full px-2.5 py-1.5 rounded bg-[#131722] border border-[#2A2E39] text-[11px] font-mono text-[#E6EDF3]"
                  />

                  {webhookTestMsg && (
                    <div
                      data-testid="bot-webhook-test-msg"
                      className={`text-[11px] flex items-center gap-1.5 ${
                        webhookTestMsg.ok ? 'text-[#26A69A]' : 'text-[#EF5350]'
                      }`}
                    >
                      {webhookTestMsg.ok ? (
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <XCircle className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span>{webhookTestMsg.text}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Card B: Direct Binance Spot / Futures Connector */}
              <div className="rounded-lg border border-[#2A2E39] bg-[#0B0E14] p-3 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.binanceAction.enabled}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          binanceAction: { ...p.binanceAction, enabled: e.target.checked },
                        }))
                      }
                      className="accent-yellow-400"
                    />
                    <KeyRound className="w-4 h-4 text-yellow-400" />
                    <span>{isEs ? 'Ejecución Directa Binance API' : 'Direct Binance Exchange API'}</span>
                  </label>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                      draft.binanceAction.testnet
                        ? 'bg-[#26A69A]/15 text-[#26A69A]'
                        : 'bg-[#EF5350]/20 text-[#EF5350]'
                    }`}
                  >
                    {draft.binanceAction.testnet ? 'TESTNET' : 'REAL MONEY (LIVE)'}
                  </span>
                </div>

                {!draft.binanceAction.testnet && (
                  <div className="p-2 rounded bg-[#EF5350]/10 border border-[#EF5350]/40 text-[11px] text-[#FECACA] flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4 text-[#EF5350] shrink-0" />
                    <span>
                      {isEs
                        ? 'Modo LIVE activo: enviará órdenes reales con fondos de tu cuenta Binance.'
                        : 'LIVE mode enabled: real market orders will execute on your Binance account.'}
                    </span>
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                  <div className="space-y-0.5">
                    <label className="block text-[10px] text-[#8B949E]">{isEs ? 'Entorno' : 'Environment'}</label>
                    <select
                      value={draft.binanceAction.testnet ? 'testnet' : 'live'}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          binanceAction: { ...p.binanceAction, testnet: e.target.value === 'testnet' },
                        }))
                      }
                      className="w-full px-2 py-1 rounded bg-[#131722] border border-[#2A2E39] text-xs"
                    >
                      <option value="testnet">Testnet (Safe)</option>
                      <option value="live">Live (Real)</option>
                    </select>
                  </div>

                  <div className="space-y-0.5">
                    <label className="block text-[10px] text-[#8B949E]">{isEs ? 'Mercado' : 'Market'}</label>
                    <select
                      value={draft.binanceAction.marketType}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          binanceAction: {
                            ...p.binanceAction,
                            marketType: e.target.value as BotBinanceMarketType,
                          },
                        }))
                      }
                      className="w-full px-2 py-1 rounded bg-[#131722] border border-[#2A2E39] text-xs"
                    >
                      <option value="spot">Spot</option>
                      <option value="futures">USDT-M Futures</option>
                    </select>
                  </div>

                  <div className="space-y-0.5">
                    <label className="block text-[10px] text-[#8B949E]">
                      {draft.binanceAction.quantityMode === 'quote_usdt'
                        ? isEs
                          ? 'Importe (USDT)'
                          : 'Order Size (USDT)'
                        : isEs
                          ? 'Cantidad Base'
                          : 'Base Qty'}
                    </label>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={draft.binanceAction.orderAmount}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          binanceAction: {
                            ...p.binanceAction,
                            orderAmount: Math.max(0.0001, Number(e.target.value) || 10),
                          },
                        }))
                      }
                      className="w-full px-2 py-1 rounded bg-[#131722] border border-[#2A2E39] text-xs tabular-nums"
                    />
                  </div>
                </div>

                <label className="inline-flex items-center gap-1.5 text-xs text-[#8B949E] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(draft.binanceAction.attachTpSlOrders)}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        binanceAction: { ...p.binanceAction, attachTpSlOrders: e.target.checked },
                      }))
                    }
                    className="accent-yellow-400"
                  />
                  <span>
                    {isEs
                      ? 'Adjuntar órdenes automáticas TP / SL en Futuros'
                      : 'Attach automatic TP / SL stop orders on Futures'}
                  </span>
                </label>

                {/* Local-only API credentials form */}
                <div className="pt-2 border-t border-[#2A2E39] space-y-2">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-[#E6EDF3]">
                      {isEs ? 'Credenciales Locales (Solo SQLite)' : 'Local API Credentials (SQLite Only)'}
                    </span>
                    <span className={binanceStatus.configured ? 'text-[#26A69A]' : 'text-[#8B949E]'}>
                      {binanceStatus.configured
                        ? `${binanceStatus.apiKeyMasked} (${binanceStatus.testnet ? 'Testnet' : 'Live'})`
                        : isEs
                          ? 'No configuradas'
                          : 'Not configured'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="password"
                      value={binanceApiKeyInput}
                      onChange={(e) => setBinanceApiKeyInput(e.target.value)}
                      placeholder="Binance API Key"
                      className="px-2.5 py-1.5 rounded bg-[#131722] border border-[#2A2E39] text-xs"
                    />
                    <input
                      type="password"
                      value={binanceApiSecretInput}
                      onChange={(e) => setBinanceApiSecretInput(e.target.value)}
                      placeholder="Binance API Secret"
                      className="px-2.5 py-1.5 rounded bg-[#131722] border border-[#2A2E39] text-xs"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={!binanceApiKeyInput.trim() || !binanceApiSecretInput.trim()}
                      onClick={() => void handleSaveBinanceKeys()}
                      className="px-2.5 py-1 rounded bg-[#1E222D] hover:bg-[#2A2E39] border border-[#2A2E39] text-[11px] font-semibold disabled:opacity-40 cursor-pointer"
                    >
                      {isEs ? 'Guardar Claves' : 'Save Local Keys'}
                    </button>
                    <button
                      type="button"
                      disabled={!binanceStatus.configured || testingBinance}
                      onClick={() => void handleTestBinance()}
                      className="px-2.5 py-1 rounded bg-[#2962FF]/20 hover:bg-[#2962FF]/35 border border-[#2962FF]/50 text-[11px] font-semibold text-[#8AB4F8] disabled:opacity-40 cursor-pointer"
                    >
                      {testingBinance
                        ? '...'
                        : isEs
                          ? 'Probar Conexión'
                          : 'Test Connection'}
                    </button>
                    {binanceStatus.configured && (
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteBinanceCredentialsApi();
                          setBinanceStatus({ configured: false, testnet: true });
                          setBinanceConnMsg(null);
                        }}
                        className="px-2 py-1 rounded text-[11px] text-[#EF5350] hover:bg-[#EF5350]/10 cursor-pointer"
                      >
                        {isEs ? 'Borrar' : 'Remove'}
                      </button>
                    )}
                  </div>

                  {binanceConnMsg && (
                    <div
                      className={`text-[11px] ${
                        binanceConnMsg.ok ? 'text-[#26A69A]' : 'text-[#EF5350]'
                      }`}
                    >
                      {binanceConnMsg.text}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* BACKTEST ERROR BANNER */}
        {backtestError && (
          <div className="p-3 rounded-xl border border-[#EF5350]/50 bg-[#EF5350]/10 text-xs text-[#FECACA] flex items-center gap-2">
            <XCircle className="w-4 h-4 text-[#EF5350] shrink-0" />
            <span>{backtestError}</span>
          </div>
        )}

        {/* BACKTEST RESULTS DASHBOARD */}
        <div
          data-testid="backtest-results-panel"
          className="rounded-xl border border-[#2A2E39] bg-[#131722] p-3 sm:p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#2962FF]" />
              <h3 className="text-sm font-bold text-[#E6EDF3]">
                {isEs ? 'Simulador y Resultados de Rentabilidad' : 'Strategy Backtest Performance'}
              </h3>
              {backtestResult && (
                <span className="text-[11px] text-[#8B949E] tabular-nums">
                  ({backtestResult.metrics.barsEvaluated.toLocaleString()} {isEs ? 'velas' : 'bars'} ·{' '}
                  {backtestResult.computeTimeMs.toFixed(0)}ms)
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {backtestResult && backtestResult.trades.length > 0 && (
                <button
                  type="button"
                  data-testid="backtest-view-on-chart-btn"
                  onClick={() =>
                    onInspectOnChart({
                      strategyName: draft.name,
                      symbol: draft.symbol,
                      timeframe: draft.timeframe,
                      trades: backtestResult.trades,
                      focusTime:
                        backtestResult.trades[backtestResult.trades.length - 1]?.exitTime ?? null,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#26A69A]/15 hover:bg-[#26A69A]/25 border border-[#26A69A]/50 text-[#26A69A] text-xs font-semibold cursor-pointer"
                >
                  <LineChart className="w-3.5 h-3.5" />
                  <span>{isEs ? 'Ver Operaciones en Gráfico' : 'Overlay Trades on Chart'}</span>
                </button>
              )}

              <div className="flex items-center bg-[#0B0E14] rounded-lg border border-[#2A2E39] p-0.5 text-xs">
                {(
                  [
                    { id: 'overview', label: isEs ? 'Resumen' : 'Overview' },
                    {
                      id: 'trades',
                      label: `${isEs ? 'Operaciones' : 'Trades'} (${backtestResult?.trades.length ?? 0})`,
                    },
                    {
                      id: 'optimizer',
                      label: `${isEs ? 'Optimizador' : 'Optimizer'}${
                        optimizationResult ? ` (${optimizationResult.candidatesEvaluated})` : ''
                      }`,
                    },
                    {
                      id: 'executions',
                      label: `${isEs ? 'Logs en Vivo' : 'Live Logs'} (${executions.length})`,
                    },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    data-testid={`backtest-tab-${tab.id}`}
                    onClick={() => setResultTab(tab.id)}
                    className={`px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                      resultTab === tab.id
                        ? 'bg-[#2962FF] text-white'
                        : 'text-[#8B949E] hover:text-[#E6EDF3]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* 8 KPI CARDS */}
          {m && (
            <div
              data-testid="backtest-kpi-grid"
              className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 tabular-nums"
            >
              <div className="p-2.5 rounded-lg bg-[#0B0E14] border border-[#2A2E39]">
                <div className="text-[10.5px] text-[#8B949E]">
                  {isEs ? 'Beneficio Neto' : 'Net Profit'}
                </div>
                <div
                  className={`text-base font-bold mt-0.5 ${
                    m.netProfit >= 0 ? 'text-[#26A69A]' : 'text-[#EF5350]'
                  }`}
                >
                  {m.netProfitPct >= 0 ? '+' : ''}
                  {m.netProfitPct.toFixed(2)}%
                </div>
                <div className="text-[11px] text-[#8B949E]">
                  {formatMoney(m.netProfit)} → ${m.finalEquity.toLocaleString('en-US', { maximumFractionDigits: 2 })}
                </div>
              </div>

              <div className="p-2.5 rounded-lg bg-[#0B0E14] border border-[#2A2E39]">
                <div className="text-[10.5px] text-[#8B949E]">Buy &amp; Hold / Alpha</div>
                <div
                  className={`text-base font-bold mt-0.5 ${
                    m.alphaPct >= 0 ? 'text-[#26A69A]' : 'text-[#EF5350]'
                  }`}
                >
                  {m.alphaPct >= 0 ? '+' : ''}
                  {m.alphaPct.toFixed(2)}% α
                </div>
                <div className="text-[11px] text-[#8B949E]">
                  B&amp;H: {m.buyAndHoldPct >= 0 ? '+' : ''}
                  {m.buyAndHoldPct.toFixed(2)}%
                </div>
              </div>

              <div className="p-2.5 rounded-lg bg-[#0B0E14] border border-[#2A2E39]">
                <div className="text-[10.5px] text-[#8B949E]">
                  {isEs ? 'Tasa de Acierto (Win Rate)' : 'Win Rate'}
                </div>
                <div className="text-base font-bold mt-0.5 text-[#E6EDF3]">
                  {m.winRatePct.toFixed(1)}%
                </div>
                <div className="text-[11px] text-[#8B949E]">
                  {m.winningTrades}W / {m.losingTrades}L ({m.totalTrades} {isEs ? 'ops' : 'trades'})
                </div>
              </div>

              <div className="p-2.5 rounded-lg bg-[#0B0E14] border border-[#2A2E39]">
                <div className="text-[10.5px] text-[#8B949E]">Profit Factor</div>
                <div
                  className={`text-base font-bold mt-0.5 ${
                    m.profitFactor >= 1.2
                      ? 'text-[#26A69A]'
                      : m.profitFactor >= 1
                        ? 'text-[#FFB74D]'
                        : 'text-[#EF5350]'
                  }`}
                >
                  {m.profitFactor.toFixed(2)}
                </div>
                <div className="text-[11px] text-[#8B949E]">
                  Avg +{m.avgWinPct.toFixed(1)}% / {m.avgLossPct.toFixed(1)}%
                </div>
              </div>

              <div className="p-2.5 rounded-lg bg-[#0B0E14] border border-[#2A2E39]">
                <div className="text-[10.5px] text-[#8B949E]">Max Drawdown</div>
                <div className="text-base font-bold mt-0.5 text-[#EF5350]">
                  -{m.maxDrawdownPct.toFixed(2)}%
                </div>
                <div className="text-[11px] text-[#8B949E]">
                  -${m.maxDrawdown.toLocaleString('en-US', { maximumFractionDigits: 2 })}
                </div>
              </div>

              <div className="p-2.5 rounded-lg bg-[#0B0E14] border border-[#2A2E39]">
                <div className="text-[10.5px] text-[#8B949E]">Sharpe / Sortino</div>
                <div className="text-base font-bold mt-0.5 text-[#E6EDF3]">
                  {m.sharpeRatio.toFixed(2)} / {m.sortinoRatio.toFixed(2)}
                </div>
                <div className="text-[11px] text-[#8B949E]">
                  {isEs ? 'Rachas' : 'Streaks'}: +{m.maxConsecutiveWins} / -{m.maxConsecutiveLosses}
                </div>
              </div>

              <div className="p-2.5 rounded-lg bg-[#0B0E14] border border-[#2A2E39]">
                <div className="text-[10.5px] text-[#8B949E]">
                  {isEs ? 'Desglose Salidas' : 'Exit Breakdown'}
                </div>
                <div className="text-xs font-semibold mt-1 flex flex-wrap items-center gap-2">
                  <span className="text-[#26A69A]">TP {m.tpHits}</span>
                  {m.partialTpHits > 0 && (
                    <span className="text-cyan-300">PTP {m.partialTpHits}</span>
                  )}
                  {m.beHits > 0 && (
                    <span className="text-amber-300">BE {m.beHits}</span>
                  )}
                  {m.signalExitHits > 0 && (
                    <span className="text-fuchsia-300">EXIT {m.signalExitHits}</span>
                  )}
                  <span className="text-[#EF5350]">SL {m.slHits}</span>
                  <span className="text-[#8AB4F8]">REV {m.reverseHits}</span>
                </div>
                <div className="text-[11px] text-[#8B949E] mt-0.5">
                  L:{m.longTrades} · S:{m.shortTrades} · ~{m.avgHoldBars.toFixed(1)} {isEs ? 'velas' : 'bars'}
                </div>
              </div>

              <div className="p-2.5 rounded-lg bg-[#0B0E14] border border-[#2A2E39]">
                <div className="text-[10.5px] text-[#8B949E]">
                  {isEs ? 'Esperanza / Comisiones' : 'Expectancy / Fees'}
                </div>
                <div
                  className={`text-base font-bold mt-0.5 ${
                    m.expectancy >= 0 ? 'text-[#26A69A]' : 'text-[#EF5350]'
                  }`}
                >
                  {formatMoney(m.expectancy)}
                </div>
                <div className="text-[11px] text-[#8B949E]">
                  {isEs ? 'Comisiones' : 'Fees'}: ${m.totalFees.toFixed(2)}
                </div>
              </div>
            </div>
          )}

          {/* TAB 1: OVERVIEW (EQUITY CURVE + MONTHLY RETURNS) */}
          {resultTab === 'overview' && (
            <div className="space-y-3">
              <EquityAndDrawdownChart
                points={backtestResult?.equityCurve ?? []}
                initialCapital={draft.initialCapital}
                isEs={isEs}
              />

              {backtestResult && backtestResult.monthlyReturns.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-[#8B949E]">
                    {isEs ? 'Rentabilidad Mensual' : 'Monthly Returns'}
                  </div>
                  <div className="flex flex-wrap gap-1.5 tabular-nums">
                    {backtestResult.monthlyReturns.map((mr) => (
                      <div
                        key={mr.month}
                        className={`px-2 py-1 rounded border text-[11px] ${
                          mr.returnPct >= 0
                            ? 'bg-[#26A69A]/15 border-[#26A69A]/40 text-[#A7F3D0]'
                            : 'bg-[#EF5350]/15 border-[#EF5350]/40 text-[#FECACA]'
                        }`}
                      >
                        <span className="text-[#8B949E] mr-1.5">{mr.month}</span>
                        <span className="font-bold">
                          {mr.returnPct >= 0 ? '+' : ''}
                          {mr.returnPct.toFixed(1)}%
                        </span>
                        <span className="text-[10px] opacity-75 ml-1">({mr.trades})</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: TRADES LIST */}
          {resultTab === 'trades' && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1">
                  {(['all', 'wins', 'losses', 'long', 'short'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setTradeFilter(f)}
                      className={`px-2 py-0.5 rounded text-[11px] font-semibold uppercase cursor-pointer ${
                        tradeFilter === f
                          ? 'bg-[#2962FF] text-white'
                          : 'bg-[#0B0E14] text-[#8B949E] border border-[#2A2E39]'
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
                <span className="text-[11px] text-[#8B949E]">
                  {isEs
                    ? 'Haz clic en una fila para verla en el gráfico'
                    : 'Click any trade to inspect it directly on the chart'}
                </span>
              </div>

              <div className="overflow-x-auto rounded-lg border border-[#2A2E39] max-h-80 overflow-y-auto">
                <table className="w-full text-left border-collapse text-[11px] tabular-nums">
                  <thead className="bg-[#0B0E14] text-[#8B949E] sticky top-0">
                    <tr>
                      <th className="px-2.5 py-2">#</th>
                      <th className="px-2.5 py-2">{isEs ? 'Lado' : 'Side'}</th>
                      <th className="px-2.5 py-2">{isEs ? 'Entrada' : 'Entry'}</th>
                      <th className="px-2.5 py-2">{isEs ? 'Salida' : 'Exit'}</th>
                      <th className="px-2.5 py-2">{isEs ? 'Motivo' : 'Reason'}</th>
                      <th className="px-2.5 py-2 text-right">PnL ($)</th>
                      <th className="px-2.5 py-2 text-right">ROE (%)</th>
                      <th className="px-2.5 py-2 text-right">{isEs ? 'Velas' : 'Bars'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#2A2E39]/60">
                    {filteredTrades.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="px-3 py-6 text-center text-[#8B949E]">
                          {isEs ? 'No hay operaciones en este filtro.' : 'No trades match this filter.'}
                        </td>
                      </tr>
                    ) : (
                      filteredTrades.map((tr) => (
                        <tr
                          key={tr.id}
                          onClick={() =>
                            onInspectOnChart({
                              strategyName: draft.name,
                              symbol: draft.symbol,
                              timeframe: draft.timeframe,
                              trades: backtestResult?.trades ?? [],
                              highlightedTradeId: tr.id,
                              focusTime: tr.entryTime,
                            })
                          }
                          className="hover:bg-[#1E222D] cursor-pointer transition-colors"
                        >
                          <td className="px-2.5 py-1.5 text-[#8B949E]">{tr.index}</td>
                          <td className="px-2.5 py-1.5">
                            <span
                              className={`inline-flex items-center gap-1 font-bold uppercase ${
                                tr.side === 'long' ? 'text-[#26A69A]' : 'text-[#EF5350]'
                              }`}
                            >
                              {tr.side === 'long' ? (
                                <TrendingUp className="w-3 h-3" />
                              ) : (
                                <TrendingDown className="w-3 h-3" />
                              )}
                              {tr.side}
                            </span>
                          </td>
                          <td className="px-2.5 py-1.5">
                            <div>{formatPrice(tr.entryPrice)}</div>
                            <div className="text-[10px] text-[#8B949E]">{formatUtcDateTime(tr.entryTime)}</div>
                          </td>
                          <td className="px-2.5 py-1.5">
                            <div>{formatPrice(tr.exitPrice)}</div>
                            <div className="text-[10px] text-[#8B949E]">{formatUtcDateTime(tr.exitTime)}</div>
                          </td>
                          <td className="px-2.5 py-1.5">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                                tr.exitReason === 'take_profit'
                                  ? 'bg-[#26A69A]/20 text-[#26A69A]'
                                  : tr.exitReason === 'partial_tp'
                                    ? 'bg-cyan-500/20 text-cyan-300'
                                    : tr.exitReason === 'break_even'
                                      ? 'bg-amber-500/20 text-amber-300'
                                      : tr.exitReason === 'signal_exit'
                                        ? 'bg-fuchsia-500/20 text-fuchsia-300'
                                        : tr.exitReason === 'stop_loss' || tr.exitReason === 'trailing_stop'
                                        ? 'bg-[#EF5350]/20 text-[#EF5350]'
                                        : 'bg-[#2962FF]/20 text-[#8AB4F8]'
                              }`}
                            >
                              {tr.exitReason.replace('_', ' ')}
                            </span>
                          </td>
                          <td
                            className={`px-2.5 py-1.5 text-right font-semibold ${
                              tr.netPnl >= 0 ? 'text-[#26A69A]' : 'text-[#EF5350]'
                            }`}
                          >
                            {formatMoney(tr.netPnl)}
                          </td>
                          <td
                            className={`px-2.5 py-1.5 text-right font-semibold ${
                              tr.roePct >= 0 ? 'text-[#26A69A]' : 'text-[#EF5350]'
                            }`}
                          >
                            {tr.roePct >= 0 ? '+' : ''}
                            {tr.roePct.toFixed(2)}%
                          </td>
                          <td className="px-2.5 py-1.5 text-right text-[#8B949E]">{tr.barsHeld}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 3: STRATEGY OPTIMIZER / OUT-OF-SAMPLE COMPARATOR */}
          {resultTab === 'optimizer' && (
            <div data-testid="optimizer-results-panel" className="space-y-2.5">
              {!optimizationResult ? (
                <div className="p-6 rounded-lg border border-dashed border-[#2A2E39] bg-[#0B0E14] text-center space-y-2">
                  <Sparkles className="w-5 h-5 text-amber-300 mx-auto" />
                  <div className="text-xs font-semibold text-[#E6EDF3]">
                    {isEs
                      ? 'Optimizador Multi-Régimen con Validación Out-of-Sample (H1 / H2)'
                      : 'Multi-Regime Optimizer with H1 / H2 Out-of-Sample Split'}
                  </div>
                  <p className="text-[11px] text-[#8B949E] max-w-xl mx-auto">
                    {isEs
                      ? 'Evalúa automáticamente más de 50 combinaciones de filtros (SMA 200, ADX, AO), Break-Even, TP Parcial y Runner libre en un Web Worker, separando la primera y segunda mitad del periodo para detectar estrategias robustas sin sobreajuste.'
                      : 'Automatically evaluates 50+ combinations of filters (SMA 200, ADX, AO), Break-Even, Partial TP, and uncapped Runner exits in a Web Worker, checking both H1 and H2 halves to surface robust strategies.'}
                  </p>
                  <button
                    type="button"
                    disabled={optimizing}
                    onClick={() => void handleRunOptimization()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/50 text-amber-200 text-xs font-semibold cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>
                      {optimizing
                        ? isEs
                          ? 'Calculando combinaciones...'
                          : 'Evaluating grid...'
                        : isEs
                          ? 'Ejecutar Optimizador Ahora'
                          : 'Run Optimizer Now'}
                    </span>
                  </button>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#8B949E] tabular-nums">
                    <span>
                      {isEs ? 'Combinaciones evaluadas:' : 'Evaluated:'}{' '}
                      <strong className="text-[#E6EDF3]">{optimizationResult.candidatesEvaluated}</strong> ·{' '}
                      {isEs ? 'Corte H1/H2:' : 'H1/H2 Split:'}{' '}
                      <strong className="text-[#E6EDF3]">
                        {toIsoDateInput(optimizationResult.splitTime)}
                      </strong>{' '}
                      · Buy &amp; Hold:{' '}
                      <strong
                        className={
                          optimizationResult.buyAndHoldPct >= 0 ? 'text-[#26A69A]' : 'text-[#EF5350]'
                        }
                      >
                        {optimizationResult.buyAndHoldPct >= 0 ? '+' : ''}
                        {optimizationResult.buyAndHoldPct.toFixed(1)}%
                      </strong>
                    </span>
                    <span>{optimizationResult.computeTimeMs.toFixed(0)}ms</span>
                  </div>

                  <div className="overflow-x-auto rounded-lg border border-[#2A2E39] max-h-96 overflow-y-auto">
                    <table
                      data-testid="optimizer-results-table"
                      className="w-full text-left border-collapse text-[11px] tabular-nums"
                    >
                      <thead className="bg-[#0B0E14] text-[#8B949E] sticky top-0">
                        <tr>
                          <th className="px-2.5 py-2">#</th>
                          <th className="px-2.5 py-2">
                            {isEs ? 'Configuración' : 'Strategy Preset'}
                          </th>
                          <th className="px-2.5 py-2 text-right">
                            {isEs ? 'Retorno' : 'Return'}
                          </th>
                          <th className="px-2.5 py-2 text-right">H1</th>
                          <th className="px-2.5 py-2 text-right">H2</th>
                          <th className="px-2.5 py-2 text-right">PF</th>
                          <th className="px-2.5 py-2 text-right">WR</th>
                          <th className="px-2.5 py-2 text-right">Max DD</th>
                          <th className="px-2.5 py-2 text-right">
                            {isEs ? 'Ops' : 'Trades'}
                          </th>
                          <th className="px-2.5 py-2 text-right">
                            {isEs ? 'Acción' : 'Action'}
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#2A2E39]/60">
                        {optimizationResult.candidates.map((cand, idx) => (
                          <tr
                            key={cand.id}
                            className={`hover:bg-[#1E222D] transition-colors ${
                              cand.isCurrentConfig ? 'bg-[#2962FF]/10' : ''
                            }`}
                          >
                            <td className="px-2.5 py-1.5 text-[#8B949E]">{idx + 1}</td>
                            <td className="px-2.5 py-1.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-medium text-[#E6EDF3]">{cand.label}</span>
                                {cand.consistentOos && (
                                  <span className="px-1.5 py-0.5 rounded bg-[#26A69A]/20 text-[#26A69A] text-[9.5px] font-bold">
                                    OOS ✓
                                  </span>
                                )}
                                {cand.isCurrentConfig && (
                                  <span className="px-1.5 py-0.5 rounded bg-[#2962FF]/25 text-[#8AB4F8] text-[9.5px] font-bold">
                                    {isEs ? 'ACTUAL' : 'CURRENT'}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td
                              className={`px-2.5 py-1.5 text-right font-bold ${
                                cand.netProfitPct >= 0 ? 'text-[#26A69A]' : 'text-[#EF5350]'
                              }`}
                            >
                              {cand.netProfitPct >= 0 ? '+' : ''}
                              {cand.netProfitPct.toFixed(1)}%
                            </td>
                            <td
                              className={`px-2.5 py-1.5 text-right ${
                                cand.h1ReturnPct >= 0 ? 'text-[#26A69A]' : 'text-[#EF5350]'
                              }`}
                            >
                              {cand.h1ReturnPct >= 0 ? '+' : ''}
                              {cand.h1ReturnPct.toFixed(1)}%
                            </td>
                            <td
                              className={`px-2.5 py-1.5 text-right ${
                                cand.h2ReturnPct >= 0 ? 'text-[#26A69A]' : 'text-[#EF5350]'
                              }`}
                            >
                              {cand.h2ReturnPct >= 0 ? '+' : ''}
                              {cand.h2ReturnPct.toFixed(1)}%
                            </td>
                            <td
                              className={`px-2.5 py-1.5 text-right font-semibold ${
                                cand.profitFactor >= 1.2
                                  ? 'text-[#26A69A]'
                                  : cand.profitFactor >= 1
                                    ? 'text-[#FFB74D]'
                                    : 'text-[#EF5350]'
                              }`}
                            >
                              {cand.profitFactor.toFixed(2)}
                            </td>
                            <td className="px-2.5 py-1.5 text-right text-[#E6EDF3]">
                              {cand.winRatePct.toFixed(0)}%
                            </td>
                            <td className="px-2.5 py-1.5 text-right text-[#EF5350]">
                              -{cand.maxDrawdownPct.toFixed(1)}%
                            </td>
                            <td className="px-2.5 py-1.5 text-right text-[#8B949E]">
                              {cand.totalTrades}
                            </td>
                            <td className="px-2.5 py-1.5 text-right">
                              <button
                                type="button"
                                data-testid={`optimizer-apply-${idx}`}
                                onClick={() => handleApplyCandidate(cand)}
                                className="px-2 py-0.5 rounded bg-[#2962FF]/20 hover:bg-[#2962FF] text-[#8AB4F8] hover:text-white border border-[#2962FF]/50 text-[10.5px] font-semibold cursor-pointer transition-colors"
                              >
                                {isEs ? 'Aplicar' : 'Apply'}
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          )}

          {/* TAB 4: LIVE BOT EXECUTION LOGS */}
          {resultTab === 'executions' && (
            <div className="space-y-2">
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => void reloadBotsAndLogs()}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#0B0E14] border border-[#2A2E39] text-[11px] text-[#8B949E] hover:text-[#E6EDF3] cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>{isEs ? 'Actualizar' : 'Refresh'}</span>
                </button>
              </div>
              <div className="overflow-x-auto rounded-lg border border-[#2A2E39] max-h-72 overflow-y-auto">
                <table className="w-full text-left border-collapse text-[11px] tabular-nums">
                  <thead className="bg-[#0B0E14] text-[#8B949E] sticky top-0">
                    <tr>
                      <th className="px-2.5 py-2">{isEs ? 'Fecha' : 'Time'}</th>
                      <th className="px-2.5 py-2">Bot</th>
                      <th className="px-2.5 py-2">{isEs ? 'Acción' : 'Action'}</th>
                      <th className="px-2.5 py-2">{isEs ? 'Canal' : 'Channel'}</th>
                      <th className="px-2.5 py-2">{isEs ? 'Estado' : 'Status'}</th>
                      <th className="px-2.5 py-2">{isEs ? 'Detalle' : 'Detail'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#2A2E39]/60">
                    {executions.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-3 py-6 text-center text-[#8B949E]">
                          {isEs
                            ? 'Sin ejecuciones en vivo todavía.'
                            : 'No live bot executions recorded yet.'}
                        </td>
                      </tr>
                    ) : (
                      executions.map((log) => (
                        <tr key={log.id}>
                          <td className="px-2.5 py-1.5 text-[#8B949E]">
                            {formatUtcDateTime(Math.floor(log.executedAt / 1000))}
                          </td>
                          <td className="px-2.5 py-1.5 font-semibold">{log.botName}</td>
                          <td className="px-2.5 py-1.5">{log.action}</td>
                          <td className="px-2.5 py-1.5 uppercase">{log.channel}</td>
                          <td className="px-2.5 py-1.5">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                                log.status === 'ok'
                                  ? 'bg-[#26A69A]/20 text-[#26A69A]'
                                  : 'bg-[#EF5350]/20 text-[#EF5350]'
                              }`}
                            >
                              {log.status}
                            </span>
                          </td>
                          <td className="px-2.5 py-1.5 text-[#8B949E]">{log.detail}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
