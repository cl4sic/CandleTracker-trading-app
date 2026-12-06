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
  Sliders,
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
  type BacktestResult,
  type BacktestTrade,
  type BinanceCredentialsStatus,
  type BotBinanceMarketType,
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
type ResultTab = 'overview' | 'trades' | 'executions';
type TradeFilter = 'all' | 'wins' | 'losses' | 'long' | 'short';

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
      takeProfitPct: 10,
      stopLossPct: 10,
    });
    setSelectedBotId(null);
    setDraft(created);
    setBacktestResult(null);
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

  const handleRunBacktest = useCallback(async () => {
    setBacktesting(true);
    setBacktestError(null);

    try {
      const asset = resolveAssetDescriptor(draft.symbol);
      const neededLimit = estimateNeededCandles(draft.timeframe, rangePreset);
      const cacheKey = `${asset.symbol}:${asset.provider}:${draft.timeframe}:${neededLimit}`;

      let candles: Candle[];
      if (cachedCandlesMeta && cachedCandlesMeta.key === cacheKey && cachedCandlesMeta.candles.length > 0) {
        candles = cachedCandlesMeta.candles;
      } else {
        const marketRes = await defaultMarketDataClient.loadHistoricalCandles(
          asset,
          draft.timeframe,
          neededLimit
        );
        candles = marketRes.candles;
        setCachedCandlesMeta({ key: cacheKey, candles });
      }

      if (candles.length < 10) {
        throw new Error(
          isEs
            ? `Histórico insuficiente para ${asset.symbol} (${draft.timeframe}).`
            : `Not enough historical candles for ${asset.symbol} (${draft.timeframe}).`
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

      const result = await defaultQuantClient.runBacktest(
        candles,
        {
          ...draft,
          symbol: asset.symbol,
          provider: asset.provider,
          upstreamSymbol: asset.upstreamSymbol,
        },
        userScripts,
        range,
        `backtest:${draft.id}`
      );

      // Auto-suggest detected signals if the selected keys didn't match anything on a custom script
      if (
        result.availableSignals.length > 0 &&
        !result.availableSignals.includes(draft.longSignalKey) &&
        !result.availableSignals.includes(draft.shortSignalKey)
      ) {
        const inferred = inferDefaultSignalKeys(result.availableSignals);
        const rerun = await defaultQuantClient.runBacktest(
          candles,
          {
            ...draft,
            longSignalKey: inferred.longSignalKey,
            shortSignalKey: inferred.shortSignalKey,
          },
          userScripts,
          range,
          `backtest:${draft.id}:inferred`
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
  }, [cachedCandlesMeta, customFromDate, customToDate, draft, isEs, rangePreset, userScripts]);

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
    if (draft.indicatorId === 'ao-norm-adx') {
      set.add('changeToGreen');
      set.add('changeToRed');
      set.add('ao_crossUp');
      set.add('ao_crossDown');
    } else {
      set.add('signalLong');
      set.add('signalShort');
    }
    return Array.from(set);
  }, [backtestResult, draft.indicatorId, draft.longSignalKey, draft.shortSignalKey]);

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
                        {bot.symbol} · {bot.timeframe} · TP {bot.takeProfitPct}% / SL {bot.stopLossPct}%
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
      <div className="flex-1 min-w-0 flex flex-col lg:overflow-y-auto p-3 sm:p-4 space-y-4">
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
                data-testid="run-backtest-btn"
                disabled={backtesting}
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
                        ? 'Permitir múltiples operaciones (Pyramiding)'
                        : 'Allow Multiple Positions (Pyramiding)'}
                    </option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="block text-[11px] font-medium text-[#26A69A]">
                    Take Profit (%)
                  </label>
                  <input
                    type="number"
                    step="0.5"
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
                  <label className="block text-[11px] font-medium text-[#EF5350]">
                    Stop Loss (%)
                  </label>
                  <input
                    type="number"
                    step="0.5"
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
                  step="0.5"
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
                <div className="text-xs font-semibold mt-1 flex items-center gap-2">
                  <span className="text-[#26A69A]">TP {m.tpHits}</span>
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

          {/* TAB 3: LIVE BOT EXECUTION LOGS */}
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
