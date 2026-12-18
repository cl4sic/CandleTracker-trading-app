import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CANDLETRACKER_APP_NAME,
  BUILT_IN_INDICATOR_DEFINITIONS,
  SUPPORTED_TIMEFRAMES,
  createDefaultChartPreferences,
  createDefaultWatchlistItems,
  evaluateAlertRules,
  getIndicatorPlugin,
  makeAlertDeduplicationKey,
  mergeLiveCandle,
  resolveAssetDescriptor,
  resolveIndicatorParams,
  userScriptToDefinition,
  type AlertRule,
  type AlertTriggerEvent,
  type AppLanguage,
  type Asset,
  type BacktestTrade,
  type Candle,
  type ChartPreferences,
  type ChartSeriesMode,
  type DrawingObject,
  type DrawingStyle,
  type DrawingToolType,
  type IndicatorDefinition,
  type IndicatorInstanceConfig,
  type IndicatorResult,
  type PriceScaleModeType,
  type SymbolSearchResult,
  type Timeframe,
  type UserScript,
  type WatchlistItem,
  type WorkspaceSnapshot,
} from '@candletracker/shared';
import {
  Bell,
  BookOpen,
  Bot,
  CandlestickChart,
  Code2,
  Command,
  Download,
  Globe,
  HelpCircle,
  Keyboard,
  List,
  Magnet,
  Maximize2,
  PanelRightClose,
  PanelRightOpen,
  PencilRuler,
  RefreshCw,
  Search,
  SlidersHorizontal,
  TrendingUp,
  Upload,
  X,
} from 'lucide-react';
import { CandleTrackerChart } from './chart/CandleTrackerChart';
import { inferMedianBarIntervalSec } from './chart/drawings/drawingGeometry';
import { AlertsModal } from './components/AlertsModal';
import { BotsWorkspace } from './components/BotsWorkspace';
import { CandleTrackerLogo } from './components/CandleTrackerLogo';
import {
  CommandPaletteModal,
  type CommandPaletteAction,
} from './components/CommandPaletteModal';
import { DrawingContextBar } from './components/DrawingContextBar';
import { DrawingToolbar } from './components/DrawingToolbar';
import { IndicatorManagerModal } from './components/IndicatorManagerModal';
import { SymbolSearchModal } from './components/SymbolSearchModal';
import {
  UserManualModal,
  type ManualModalTab,
} from './components/UserManualModal';
import { UserScriptEditorModal } from './components/UserScriptEditorModal';
import { WatchlistPanel, type WatchlistQuote } from './components/WatchlistPanel';
import { I18nProvider, getTranslations } from './i18n/I18nContext';
import {
  defaultMarketDataClient,
  type FeedConnectionStatus,
} from './market/marketDataClient';
import { QuantCancelledError, defaultQuantClient } from './quant/quantClient';
import { defaultSyncClient } from './storage/syncClient';
import {
  DrawingHistoryManager,
  type DrawingTransitionDiff,
} from './utils/drawingHistory';
import { playAlertChime } from './utils/alertSound';

interface CandleTrackerDesktopBridge {
  onMenuAction?: (callback: (action: string) => void) => (() => void) | void;
  platform?: string;
}

declare global {
  interface Window {
    candleTrackerDesktop?: CandleTrackerDesktopBridge;
  }
}

function formatTitlePrice(price: number): string {
  if (!Number.isFinite(price)) return '';
  if (Math.abs(price) >= 1000) {
    return price.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }
  if (Math.abs(price) >= 1) return price.toFixed(2);
  return price.toFixed(4);
}

interface ToastMessage {
  id: string;
  title: string;
  body: string;
  tone: 'info' | 'alert' | 'error';
}

const DEFAULT_DRAWING_STYLE: DrawingStyle = {
  color: '#2962FF',
  lineWidth: 2,
  lineStyle: 'solid',
  fontSize: 13,
};

function makeInstanceId(indicatorId: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `ind-${indicatorId}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `ind-${indicatorId}-${Date.now().toString(36)}`;
}

export function App(): React.ReactElement {
  const [hydrated, setHydrated] = useState(false);
  const [preferences, setPreferences] = useState<ChartPreferences>(() =>
    createDefaultChartPreferences()
  );
  const language: AppLanguage = preferences.language === 'es' ? 'es' : 'en';
  const t = getTranslations(language);
  const [watchlist, setWatchlist] = useState<WatchlistItem[]>(() =>
    createDefaultWatchlistItems()
  );
  const [drawings, setDrawings] = useState<DrawingObject[]>([]);
  const [alerts, setAlerts] = useState<AlertRule[]>([]);
  const [alertEvents, setAlertEvents] = useState<AlertTriggerEvent[]>([]);
  const [userScripts, setUserScripts] = useState<UserScript[]>([]);
  const [adHocAssets, setAdHocAssets] = useState<Map<string, Asset>>(() => new Map());

  // Market data state
  const [candles, setCandles] = useState<Candle[]>([]);
  const [candlesLoading, setCandlesLoading] = useState(true);
  const [candlesError, setCandlesError] = useState<string | null>(null);
  const [feedStatus, setFeedStatus] = useState<FeedConnectionStatus>('connecting');
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [streamReconnectSeq, setStreamReconnectSeq] = useState(0);
  const [quotes, setQuotes] = useState<Map<string, WatchlistQuote>>(() => new Map());
  const quoteBasePriceRef = useRef<Map<string, number>>(new Map());

  // Indicator computation state
  const [indicatorResults, setIndicatorResults] = useState<
    Map<string, IndicatorResult>
  >(() => new Map());

  // Drawing interaction state
  const [activeTool, setActiveTool] = useState<DrawingToolType | null>(null);
  const [selectedDrawingId, setSelectedDrawingId] = useState<string | null>(null);
  const editTextTriggerRef = useRef<((drawing: DrawingObject) => void) | null>(null);

  // Modals & Drawers
  const [searchOpen, setSearchOpen] = useState(false);
  const [indicatorsModalOpen, setIndicatorsModalOpen] = useState(false);
  const [editingIndicatorInstanceId, setEditingIndicatorInstanceId] = useState<
    string | null
  >(null);
  const [scriptsModalOpen, setScriptsModalOpen] = useState(false);
  const [alertsModalOpen, setAlertsModalOpen] = useState(false);
  const [manualModalOpen, setManualModalOpen] = useState(false);
  const [manualInitialTab, setManualInitialTab] = useState<ManualModalTab>('manual');
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [chartFullscreen, setChartFullscreen] = useState(false);
  const [activeWorkspace, setActiveWorkspace] = useState<'chart' | 'bots'>('chart');
  const [backtestOverlay, setBacktestOverlay] = useState<{
    strategyName: string;
    symbol: string;
    timeframe: Timeframe;
    trades: BacktestTrade[];
    highlightedTradeId: string | null;
    focusTime: number | null;
  } | null>(null);
  const [mobileDrawer, setMobileDrawer] = useState<'watchlist' | 'drawings' | null>(
    null
  );

  // Toasts & File import ref
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const triggeredAlertKeysRef = useRef<Set<string>>(new Set());
  const drawingsRef = useRef<DrawingObject[]>(drawings);
  drawingsRef.current = drawings;
  const preferencesRef = useRef<ChartPreferences>(preferences);
  preferencesRef.current = preferences;
  const drawingHistoryRef = useRef(new DrawingHistoryManager());
  const [historyRev, setHistoryRev] = useState(0);

  const pushToast = useCallback((toast: Omit<ToastMessage, 'id'>) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [{ id, ...toast }, ...prev].slice(0, 4));
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 6000);
  }, []);

  const applySnapshotToState = useCallback((snap: WorkspaceSnapshot) => {
    drawingsRef.current = snap.drawings;
    setDrawings(snap.drawings);
    setWatchlist(snap.watchlist);
    setAlerts(snap.alerts);
    setAlertEvents(snap.alertEvents);
    setUserScripts(snap.userScripts);
    if (snap.preferences) {
      preferencesRef.current = snap.preferences;
      setPreferences(snap.preferences);
    }
    for (const ev of snap.alertEvents) {
      triggeredAlertKeysRef.current.add(
        makeAlertDeduplicationKey(ev.alertId, ev.candleTime)
      );
    }
  }, []);

  // 1. Hydrate from IndexedDB immediately, then LWW sync with SQLite backend
  useEffect(() => {
    let active = true;

    const bootstrap = async () => {
      try {
        const localSnap = await defaultSyncClient.getSnapshot(false);
        if (active) {
          applySnapshotToState(localSnap);
          setHydrated(true);
        }
      } catch {
        if (active) setHydrated(true);
      }

      try {
        const synced = await defaultSyncClient.syncWithServer();
        if (active) {
          applySnapshotToState(synced.snapshot);
        }
      } catch {
        // Offline-capable local-first mode
      }
    };

    void bootstrap();
    return () => {
      active = false;
    };
  }, [applySnapshotToState]);

  // Periodically pull server snapshot to surface background backend AlertEngine events
  useEffect(() => {
    const interval = setInterval(() => {
      void defaultSyncClient
        .syncWithServer()
        .then((res) => {
          setAlertEvents((prev) => {
            const knownIds = new Set(prev.map((e) => e.id));
            const brandNew = res.snapshot.alertEvents.filter(
              (e) => !knownIds.has(e.id) && !e.acknowledged
            );
            if (brandNew.length > 0) {
              for (const ev of brandNew) {
                pushToast({
                  title: ev.alertName,
                  body: ev.message,
                  tone: 'alert',
                });
              }
              playAlertChime(preferences.soundAlertsEnabled);
            }
            return res.snapshot.alertEvents;
          });
        })
        .catch(() => undefined);
    }, 20_000);

    return () => clearInterval(interval);
  }, [preferences.soundAlertsEnabled, pushToast]);

  // Persist preference updates cleanly outside React StrictMode state updater
  const updatePreferences = useCallback(
    (updater: (prev: ChartPreferences) => ChartPreferences) => {
      const prev = preferencesRef.current;
      const next: ChartPreferences = {
        ...updater(prev),
        id: prev.id || 'default',
        updatedAt: Math.max(Date.now(), prev.updatedAt + 1),
        deletedAt: null,
      };
      preferencesRef.current = next;
      setPreferences(next);
      void defaultSyncClient.savePreferences(next).catch(() => undefined);
    },
    []
  );

  // Active asset descriptor resolution
  const activeAsset = useMemo<Asset>(() => {
    const upper = preferences.activeSymbol.toUpperCase();
    const wlItem = watchlist.find((w) => w.symbol.toUpperCase() === upper);
    if (wlItem) {
      return {
        symbol: wlItem.symbol,
        displayName: wlItem.displayName,
        provider: wlItem.provider,
        upstreamSymbol: wlItem.upstreamSymbol,
        category: wlItem.category,
        exchange: wlItem.exchange,
        currency: wlItem.currency,
      };
    }
    const adHoc = adHocAssets.get(upper);
    if (adHoc) return adHoc;
    return resolveAssetDescriptor(preferences.activeSymbol);
  }, [preferences.activeSymbol, watchlist, adHocAssets]);

  // Browser online/offline detection with automatic reconnect recovery
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      setStreamReconnectSeq((n) => n + 1);
    };
    const handleOffline = () => {
      setIsOnline(false);
      setFeedStatus('offline');
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Load initial quotes for watchlist items
  useEffect(() => {
    if (!hydrated || watchlist.length === 0) return;
    let cancelled = false;

    const loadQuotes = async () => {
      await Promise.all(
        watchlist.map(async (item) => {
          try {
            const res = await defaultMarketDataClient.loadHistoricalCandles(
              {
                symbol: item.symbol,
                displayName: item.displayName,
                provider: item.provider,
                upstreamSymbol: item.upstreamSymbol,
                category: item.category,
              },
              '1D',
              3
            );
            if (cancelled || res.candles.length === 0) return;
            const last = res.candles[res.candles.length - 1]!;
            const prev =
              res.candles.length >= 2 ? res.candles[res.candles.length - 2]! : last;
            const base = prev.close || last.open;
            const symKey = item.symbol.toUpperCase();
            if (base > 0) {
              quoteBasePriceRef.current.set(symKey, base);
            }
            const changePct = base !== 0 ? ((last.close - base) / base) * 100 : 0;
            setQuotes((old) => {
              const next = new Map(old);
              next.set(symKey, {
                price: last.close,
                changePct,
              });
              return next;
            });
          } catch {
            // Keep existing quote or placeholder
          }
        })
      );
    };

    void loadQuotes();
    return () => {
      cancelled = true;
    };
  }, [hydrated, watchlist]);

  // Load historical candles & subscribe to live WebSocket/polling updates
  useEffect(() => {
    if (!hydrated) return;

    const controller = new AbortController();
    let unsubscribeLive: (() => void) | null = null;
    let active = true;

    setCandlesLoading(true);
    setCandlesError(null);
    setFeedStatus(isOnline ? 'connecting' : 'offline');

    const startStream = async () => {
      try {
        const response = await defaultMarketDataClient.loadHistoricalCandles(
          activeAsset,
          preferences.timeframe,
          3000,
          controller.signal
        );
        if (!active || controller.signal.aborted) return;

        setCandles(response.candles);
        setCandlesLoading(false);

        if (response.candles.length > 0) {
          const last = response.candles[response.candles.length - 1]!;
          const prev =
            response.candles.length >= 2
              ? response.candles[response.candles.length - 2]!
              : last;
          const symKey = activeAsset.symbol.toUpperCase();
          const base = quoteBasePriceRef.current.get(symKey) ?? (prev.close || last.open);
          if (base > 0 && !quoteBasePriceRef.current.has(symKey)) {
            quoteBasePriceRef.current.set(symKey, base);
          }
          const changePct = base !== 0 ? ((last.close - base) / base) * 100 : 0;
          setQuotes((old) => {
            const next = new Map(old);
            next.set(symKey, {
              price: last.close,
              changePct,
            });
            return next;
          });
        }

        unsubscribeLive = defaultMarketDataClient.subscribeLiveCandles(
          activeAsset,
          preferences.timeframe,
          (incomingCandle) => {
            if (!active) return;
            setCandles((prev) => mergeLiveCandle(prev, incomingCandle, preferences.timeframe));

            setQuotes((old) => {
              const next = new Map(old);
              const symKey = activeAsset.symbol.toUpperCase();
              const base =
                quoteBasePriceRef.current.get(symKey) ??
                (incomingCandle.open > 0 ? incomingCandle.open : 0);
              const pct =
                base > 0 ? ((incomingCandle.close - base) / base) * 100 : 0;
              next.set(symKey, {
                price: incomingCandle.close,
                changePct: pct,
              });
              return next;
            });
          },
          {
            onStatusChange: (status) => {
              if (active) setFeedStatus(status);
            },
          }
        );
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        if (!active) return;
        setCandles([]);
        setCandlesLoading(false);
        setFeedStatus(typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'reconnecting');
        setCandlesError(
          err instanceof Error
            ? err.message
            : preferencesRef.current.language === 'es'
              ? 'Error cargando velas históricas'
              : 'Failed to load historical candles'
        );
      }
    };

    void startStream();

    return () => {
      active = false;
      controller.abort();
      unsubscribeLive?.();
    };
  }, [hydrated, activeAsset, preferences.timeframe, streamReconnectSeq, isOnline]);

  // Indicator definitions dictionary (built-ins + enabled UserScripts)
  const allIndicatorDefinitions = useMemo<IndicatorDefinition[]>(() => {
    const customDefs = userScripts
      .filter((s) => s.enabled && s.deletedAt === null)
      .map((s) => userScriptToDefinition(s));
    return [...BUILT_IN_INDICATOR_DEFINITIONS, ...customDefs];
  }, [userScripts]);

  const indicatorDefinitionsMap = useMemo(
    () => new Map(allIndicatorDefinitions.map((d) => [d.id, d])),
    [allIndicatorDefinitions]
  );

  // Compute all active indicators inside Web Worker via QuantClient
  useEffect(() => {
    if (candles.length === 0) {
      setIndicatorResults(new Map());
      return;
    }

    const activeIds = new Set(preferences.activeIndicators.map((i) => i.instanceId));
    setIndicatorResults((prev) => {
      let changed = false;
      const next = new Map(prev);
      for (const k of next.keys()) {
        if (!activeIds.has(k)) {
          next.delete(k);
          changed = true;
        }
      }
      return changed ? next : prev;
    });

    const scriptById = new Map(
      userScripts
        .filter((s) => s.enabled && s.deletedAt === null)
        .map((s) => [s.id, s])
    );

    let cancelled = false;

    for (const inst of preferences.activeIndicators) {
      const builtIn = getIndicatorPlugin(inst.indicatorId);
      if (builtIn) {
        void defaultQuantClient
          .computeBuiltIn(inst.indicatorId, candles, inst.params, {
            instanceId: inst.instanceId,
            cancelKey: inst.instanceId,
          })
          .then((result) => {
            if (cancelled) return;
            setIndicatorResults((prev) => {
              const next = new Map(prev);
              next.set(inst.instanceId, result);
              return next;
            });
          })
          .catch((err) => {
            if (err instanceof QuantCancelledError) return;
          });
      } else {
        const script = scriptById.get(inst.indicatorId);
        if (!script) continue;
        void defaultQuantClient
          .computeUserScript(script, candles, inst.params, {
            instanceId: inst.instanceId,
            cancelKey: inst.instanceId,
          })
          .then((result) => {
            if (cancelled) return;
            setIndicatorResults((prev) => {
              const next = new Map(prev);
              next.set(inst.instanceId, result);
              return next;
            });
          })
          .catch((err) => {
            if (err instanceof QuantCancelledError) return;
          });
      }
    }

    return () => {
      cancelled = true;
    };
  }, [candles, preferences.activeIndicators, userScripts]);

  // Evaluate alert rules on incoming candles
  useEffect(() => {
    if (!hydrated || candles.length < 2 || alerts.length === 0) return;

    const { events: triggered, triggeredKeys } = evaluateAlertRules({
      rules: alerts,
      candles,
      symbol: activeAsset.symbol,
      timeframe: preferences.timeframe,
      userScripts,
      alreadyTriggeredKeys: triggeredAlertKeysRef.current,
    });

    if (triggered.length === 0) return;

    for (const k of triggeredKeys) {
      triggeredAlertKeysRef.current.add(k);
    }

    setAlertEvents((prev) => [...triggered, ...prev]);

    for (const ev of triggered) {
      void defaultSyncClient.saveAlertEvent(ev).catch(() => undefined);
      pushToast({
        title: ev.alertName,
        body: ev.message,
        tone: 'alert',
      });
    }

    playAlertChime(preferences.soundAlertsEnabled);
  }, [
    hydrated,
    candles,
    alerts,
    activeAsset.symbol,
    preferences.timeframe,
    preferences.soundAlertsEnabled,
    userScripts,
    pushToast,
  ]);

  // Symbol-scoped drawings
  const symbolDrawings = useMemo(
    () =>
      drawings.filter(
        (d) =>
          d.deletedAt === null &&
          d.symbol.toUpperCase() === activeAsset.symbol.toUpperCase()
      ),
    [drawings, activeAsset.symbol]
  );

  const selectedDrawing = useMemo(
    () =>
      selectedDrawingId
        ? symbolDrawings.find((d) => d.id === selectedDrawingId) ?? null
        : null,
    [symbolDrawings, selectedDrawingId]
  );

  // Handlers
  const getActiveDrawingsForSymbol = useCallback((symbol: string) => {
    const target = symbol.toUpperCase();
    return drawingsRef.current.filter(
      (d) => d.deletedAt === null && d.symbol.toUpperCase() === target
    );
  }, []);

  const handleSaveDrawing = useCallback(
    (drawing: DrawingObject) => {
      drawingHistoryRef.current.recordSnapshot(
        drawing.symbol,
        getActiveDrawingsForSymbol(drawing.symbol)
      );
      setHistoryRev((r) => r + 1);
      const prev = drawingsRef.current;
      const idx = prev.findIndex((d) => d.id === drawing.id);
      const existing = idx >= 0 ? prev[idx]! : null;
      const normalizedDrawing: DrawingObject = existing
        ? {
            ...drawing,
            updatedAt: Math.max(drawing.updatedAt, existing.updatedAt + 1, Date.now()),
          }
        : drawing;
      const next =
        idx >= 0
          ? prev.map((d, i) => (i === idx ? normalizedDrawing : d))
          : [...prev, normalizedDrawing];
      drawingsRef.current = next;
      setDrawings(next);
      void defaultSyncClient.saveDrawing(normalizedDrawing).catch(() => undefined);
    },
    [getActiveDrawingsForSymbol]
  );

  const handleDeleteDrawing = useCallback(
    (id: string) => {
      const target = drawingsRef.current.find((d) => d.id === id);
      const sym = target?.symbol ?? activeAsset.symbol;
      drawingHistoryRef.current.recordSnapshot(
        sym,
        getActiveDrawingsForSymbol(sym)
      );
      setHistoryRev((r) => r + 1);
      const next = drawingsRef.current.filter((d) => d.id !== id);
      drawingsRef.current = next;
      setDrawings(next);
      setSelectedDrawingId((sel) => (sel === id ? null : sel));
      void defaultSyncClient.deleteDrawing(id).catch(() => undefined);
    },
    [activeAsset.symbol, getActiveDrawingsForSymbol]
  );

  const handleDuplicateDrawing = useCallback(
    (drawingOrId: DrawingObject | string) => {
      const source =
        typeof drawingOrId === 'string'
          ? symbolDrawings.find((d) => d.id === drawingOrId) ?? null
          : drawingOrId;
      if (!source) return;

      const stepSec =
        candles.length >= 2 ? Math.max(1, inferMedianBarIntervalSec(candles)) : 3600;
      const timeDelta = source.tool === 'hline' ? 0 : stepSec * 4;

      const avgPrice =
        source.anchors.length > 0
          ? source.anchors.reduce((sum, a) => sum + a.price, 0) / source.anchors.length
          : candles.length > 0
            ? candles[candles.length - 1]!.close
            : 100;

      let lo = Infinity;
      let hi = -Infinity;
      for (let i = Math.max(0, candles.length - 120); i < candles.length; i++) {
        const c = candles[i]!;
        if (c.low < lo) lo = c.low;
        if (c.high > hi) hi = c.high;
      }
      const span = Number.isFinite(hi - lo) && hi > lo ? hi - lo : 0;
      const magnitude = span > 0 ? span * 0.045 : Math.max(Math.abs(avgPrice) * 0.006, 0.01);
      const goDown = span > 0 && avgPrice > lo + span * 0.72;
      const priceDelta =
        source.tool === 'vline' ? 0 : goDown ? -magnitude : magnitude;

      const now = Date.now();
      const cloneId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? `draw-${source.tool}-${crypto.randomUUID().slice(0, 8)}`
          : `draw-${source.tool}-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

      const copy: DrawingObject = {
        ...source,
        id: cloneId,
        locked: false,
        anchors: source.anchors.map((a) => ({
          time: a.time + timeDelta,
          price: a.price + priceDelta,
        })),
        style: { ...source.style },
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      };

      handleSaveDrawing(copy);
      setSelectedDrawingId(copy.id);
    },
    [symbolDrawings, candles, handleSaveDrawing]
  );

  const handleClearSymbolDrawings = useCallback(() => {
    const current = getActiveDrawingsForSymbol(activeAsset.symbol);
    const idsToRemove = current.map((d) => d.id);
    if (idsToRemove.length === 0) return;
    drawingHistoryRef.current.recordSnapshot(activeAsset.symbol, current);
    setHistoryRev((r) => r + 1);
    const idSet = new Set(idsToRemove);
    const next = drawingsRef.current.filter((d) => !idSet.has(d.id));
    drawingsRef.current = next;
    setDrawings(next);
    setSelectedDrawingId(null);
    for (const id of idsToRemove) {
      void defaultSyncClient.deleteDrawing(id).catch(() => undefined);
    }
  }, [activeAsset.symbol, getActiveDrawingsForSymbol]);

  const applyDrawingHistoryTransition = useCallback(
    (symbol: string, diff: DrawingTransitionDiff | null) => {
      if (!diff) return;
      const targetUpper = symbol.toUpperCase();
      const others = drawingsRef.current.filter(
        (d) => d.symbol.toUpperCase() !== targetUpper
      );
      const nextAll = [...others, ...diff.nextSymbolDrawings];
      drawingsRef.current = nextAll;
      setDrawings(nextAll);
      setSelectedDrawingId((sel) =>
        sel && diff.nextSymbolDrawings.some((d) => d.id === sel) ? sel : null
      );
      setHistoryRev((r) => r + 1);

      for (const saved of diff.toSave) {
        void defaultSyncClient.saveDrawing(saved).catch(() => undefined);
      }
      for (const delId of diff.toDeleteIds) {
        void defaultSyncClient.deleteDrawing(delId).catch(() => undefined);
      }
    },
    []
  );

  const handleUndoDrawing = useCallback(() => {
    const current = getActiveDrawingsForSymbol(activeAsset.symbol);
    const diff = drawingHistoryRef.current.undo(activeAsset.symbol, current);
    applyDrawingHistoryTransition(activeAsset.symbol, diff);
  }, [activeAsset.symbol, getActiveDrawingsForSymbol, applyDrawingHistoryTransition]);

  const handleRedoDrawing = useCallback(() => {
    const current = getActiveDrawingsForSymbol(activeAsset.symbol);
    const diff = drawingHistoryRef.current.redo(activeAsset.symbol, current);
    applyDrawingHistoryTransition(activeAsset.symbol, diff);
  }, [activeAsset.symbol, getActiveDrawingsForSymbol, applyDrawingHistoryTransition]);

  const canUndoDrawing = useMemo(() => {
    void historyRev;
    return drawingHistoryRef.current.canUndo(activeAsset.symbol);
  }, [activeAsset.symbol, historyRev]);

  const canRedoDrawing = useMemo(() => {
    void historyRev;
    return drawingHistoryRef.current.canRedo(activeAsset.symbol);
  }, [activeAsset.symbol, historyRev]);

  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      const mod = ev.metaKey || ev.ctrlKey;
      if (!mod || ev.altKey) return;

      const target = ev.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (
        activeWorkspace !== 'chart' ||
        searchOpen ||
        indicatorsModalOpen ||
        scriptsModalOpen ||
        alertsModalOpen ||
        manualModalOpen ||
        commandPaletteOpen
      ) {
        return;
      }

      const key = ev.key.toLowerCase();
      if (key === 'z' && !ev.shiftKey) {
        if (!drawingHistoryRef.current.canUndo(activeAsset.symbol)) return;
        ev.preventDefault();
        handleUndoDrawing();
      } else if ((key === 'z' && ev.shiftKey) || (key === 'y' && !ev.shiftKey)) {
        if (!drawingHistoryRef.current.canRedo(activeAsset.symbol)) return;
        ev.preventDefault();
        handleRedoDrawing();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeAsset.symbol,
    handleUndoDrawing,
    handleRedoDrawing,
    activeWorkspace,
    searchOpen,
    indicatorsModalOpen,
    scriptsModalOpen,
    alertsModalOpen,
    manualModalOpen,
    commandPaletteOpen,
  ]);

  const handleSelectSymbol = useCallback(
    (asset: Asset | WatchlistItem | SymbolSearchResult) => {
      setSelectedDrawingId(null);
      setAdHocAssets((prev) => {
        const next = new Map(prev);
        next.set(asset.symbol.toUpperCase(), {
          symbol: asset.symbol,
          displayName: asset.displayName,
          provider: asset.provider,
          upstreamSymbol: asset.upstreamSymbol,
          category: asset.category,
          exchange: asset.exchange,
          currency: asset.currency,
        });
        return next;
      });
      updatePreferences((prev) => ({ ...prev, activeSymbol: asset.symbol }));
      setMobileDrawer(null);
    },
    [updatePreferences]
  );

  const handleToggleWatchlist = useCallback(
    (asset: SymbolSearchResult) => {
      const existing = watchlist.find(
        (w) => w.symbol.toUpperCase() === asset.symbol.toUpperCase()
      );
      if (existing) {
        if (watchlist.length <= 1) return;
        setWatchlist((prev) => prev.filter((w) => w.id !== existing.id));
        void defaultSyncClient.deleteWatchlistItem(existing.id).catch(() => undefined);
        return;
      }

      const now = Date.now();
      const maxOrder = watchlist.reduce((m, w) => Math.max(m, w.order), -1);
      const item: WatchlistItem = {
        id: `wl-${asset.symbol.toLowerCase()}-${now.toString(36)}`,
        symbol: asset.symbol,
        displayName: asset.displayName,
        provider: asset.provider,
        upstreamSymbol: asset.upstreamSymbol,
        category: asset.category,
        order: maxOrder + 1,
        exchange: asset.exchange,
        currency: asset.currency,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      };
      setWatchlist((prev) => [...prev, item]);
      void defaultSyncClient.saveWatchlistItem(item).catch(() => undefined);
    },
    [watchlist]
  );

  const handleRemoveWatchlistItem = useCallback(
    (id: string) => {
      if (watchlist.length <= 1) return;
      const target = watchlist.find((w) => w.id === id);
      const next = watchlist.filter((w) => w.id !== id);
      setWatchlist(next);
      void defaultSyncClient.deleteWatchlistItem(id).catch(() => undefined);

      if (
        target &&
        target.symbol.toUpperCase() === preferences.activeSymbol.toUpperCase() &&
        next[0]
      ) {
        updatePreferences((prev) => ({ ...prev, activeSymbol: next[0]!.symbol }));
      }
    },
    [watchlist, preferences.activeSymbol, updatePreferences]
  );

  const handleAddIndicator = useCallback(
    (def: IndicatorDefinition) => {
      const instanceId = makeInstanceId(def.id);
      const defaultParams = resolveIndicatorParams(def, {});
      const instance: IndicatorInstanceConfig = {
        instanceId,
        indicatorId: def.id,
        visible: true,
        paneHeight: def.defaultHeight,
        params: defaultParams,
      };
      updatePreferences((prev) => ({
        ...prev,
        activeIndicators: [...prev.activeIndicators, instance],
      }));
    },
    [updatePreferences]
  );

  const handleUpdateIndicatorParams = useCallback(
    (instanceId: string, params: Record<string, number | boolean | string>) => {
      updatePreferences((prev) => ({
        ...prev,
        activeIndicators: prev.activeIndicators.map((inst) =>
          inst.instanceId === instanceId ? { ...inst, params } : inst
        ),
      }));
    },
    [updatePreferences]
  );

  const handleUpdateIndicatorCustomTitle = useCallback(
    (instanceId: string, customTitle: string) => {
      const normalized = customTitle.trim() ? customTitle : undefined;
      updatePreferences((prev) => ({
        ...prev,
        activeIndicators: prev.activeIndicators.map((inst) =>
          inst.instanceId === instanceId
            ? { ...inst, customTitle: normalized }
            : inst
        ),
      }));
    },
    [updatePreferences]
  );

  const handleToggleIndicatorVisibility = useCallback(
    (instanceId: string) => {
      updatePreferences((prev) => ({
        ...prev,
        activeIndicators: prev.activeIndicators.map((inst) =>
          inst.instanceId === instanceId
            ? { ...inst, visible: !inst.visible }
            : inst
        ),
      }));
    },
    [updatePreferences]
  );

  const handleMoveIndicator = useCallback(
    (instanceId: string, direction: 'up' | 'down') => {
      updatePreferences((prev) => {
        const list = [...prev.activeIndicators];
        const idx = list.findIndex((i) => i.instanceId === instanceId);
        if (idx < 0) return prev;
        const targetDef = indicatorDefinitionsMap.get(list[idx]!.indicatorId);
        const targetPane = targetDef?.pane ?? 'separate';

        // Find adjacent indicator with same pane target (usually separate)
        const step = direction === 'up' ? -1 : 1;
        let swapIdx = idx + step;
        while (swapIdx >= 0 && swapIdx < list.length) {
          const candDef = indicatorDefinitionsMap.get(list[swapIdx]!.indicatorId);
          if ((candDef?.pane ?? 'separate') === targetPane) {
            break;
          }
          swapIdx += step;
        }
        if (swapIdx < 0 || swapIdx >= list.length) return prev;
        const temp = list[idx]!;
        list[idx] = list[swapIdx]!;
        list[swapIdx] = temp;
        return { ...prev, activeIndicators: list };
      });
    },
    [updatePreferences, indicatorDefinitionsMap]
  );

  const handleRemoveIndicator = useCallback(
    (instanceId: string) => {
      updatePreferences((prev) => ({
        ...prev,
        activeIndicators: prev.activeIndicators
          .filter((i) => i.instanceId !== instanceId)
          .map((i) =>
            i.mergedIntoInstanceId === instanceId
              ? { ...i, mergedIntoInstanceId: undefined, priceScaleSide: 'right' }
              : i
          ),
      }));
    },
    [updatePreferences]
  );

  const handleMergeIndicator = useCallback(
    (instanceId: string, targetHostInstanceId: string | null) => {
      updatePreferences((prev) => ({
        ...prev,
        activeIndicators: prev.activeIndicators.map((i) => {
          if (i.instanceId !== instanceId) return i;
          if (!targetHostInstanceId) {
            return {
              ...i,
              mergedIntoInstanceId: undefined,
              priceScaleSide: 'right',
            };
          }
          return {
            ...i,
            mergedIntoInstanceId: targetHostInstanceId,
            priceScaleSide: 'left',
          };
        }),
      }));
    },
    [updatePreferences]
  );

  const handleToggleIndicatorScaleSide = useCallback(
    (instanceId: string) => {
      updatePreferences((prev) => ({
        ...prev,
        activeIndicators: prev.activeIndicators.map((i) => {
          if (i.instanceId !== instanceId) return i;
          const current =
            i.priceScaleSide ?? (i.mergedIntoInstanceId ? 'left' : 'right');
          return {
            ...i,
            priceScaleSide: current === 'left' ? 'right' : 'left',
          };
        }),
      }));
    },
    [updatePreferences]
  );

  const handleSaveAndApplyUserScript = useCallback(
    async (script: UserScript) => {
      const saved = await defaultSyncClient.saveUserScript(script);
      setUserScripts((prev) => {
        const idx = prev.findIndex((s) => s.id === saved.id);
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = saved;
          return next;
        }
        return [saved, ...prev];
      });

      const def = userScriptToDefinition(saved);
      const alreadyActive = preferences.activeIndicators.some(
        (i) => i.indicatorId === saved.id
      );
      if (!alreadyActive) {
        const inst: IndicatorInstanceConfig = {
          instanceId: makeInstanceId(saved.id),
          indicatorId: saved.id,
          visible: true,
          paneHeight: 170,
          params: resolveIndicatorParams(def, {}),
        };
        updatePreferences((prev) => ({
          ...prev,
          activeIndicators: [...prev.activeIndicators, inst],
        }));
      }

      pushToast({
        title: language === 'es' ? 'Script aplicado' : 'Script applied',
        body:
          language === 'es'
            ? `"${saved.name}" guardado y activo en el gráfico.`
            : `"${saved.name}" saved and active on chart.`,
        tone: 'info',
      });
    },
    [preferences.activeIndicators, updatePreferences, pushToast, language]
  );

  const handleDeleteUserScript = useCallback(
    async (id: string) => {
      await defaultSyncClient.deleteUserScript(id);
      setUserScripts((prev) => prev.filter((s) => s.id !== id));
      updatePreferences((prev) => ({
        ...prev,
        activeIndicators: prev.activeIndicators.filter(
          (i) => i.indicatorId !== id
        ),
      }));
    },
    [updatePreferences]
  );

  const handleExportJson = useCallback(async () => {
    const json = await defaultSyncClient.exportJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `candletracker-workspace-${Date.now()}.json`;
    link.click();
    URL.revokeObjectURL(url);
    pushToast({
      title: language === 'es' ? 'Workspace exportado' : 'Workspace exported',
      body:
        language === 'es'
          ? 'Descarga de copia JSON completada.'
          : 'JSON backup download complete.',
      tone: 'info',
    });
  }, [pushToast, language]);

  const handleImportJsonFile = useCallback(
    async (ev: React.ChangeEvent<HTMLInputElement>) => {
      const file = ev.target.files?.[0];
      ev.target.value = '';
      if (!file) return;
      try {
        const raw = await file.text();
        const imported = await defaultSyncClient.importJson(raw);
        drawingHistoryRef.current.clearAll();
        setHistoryRev((r) => r + 1);
        applySnapshotToState(imported);
        pushToast({
          title: language === 'es' ? 'Workspace importado' : 'Workspace imported',
          body:
            language === 'es'
              ? `${imported.drawings.length} dibujos, ${imported.watchlist.length} activos y ${imported.userScripts.length} scripts restaurados.`
              : `Restored ${imported.drawings.length} drawings, ${imported.watchlist.length} symbols, and ${imported.userScripts.length} scripts.`,
          tone: 'info',
        });
      } catch (err) {
        pushToast({
          title: language === 'es' ? 'Error al importar JSON' : 'JSON import error',
          body:
            err instanceof Error
              ? err.message
              : language === 'es'
                ? 'Archivo inválido'
                : 'Invalid file',
          tone: 'error',
        });
      }
    },
    [applySnapshotToState, pushToast, language]
  );

  const unreadAlertsCount = useMemo(
    () => alertEvents.filter((e) => !e.acknowledged).length,
    [alertEvents]
  );

  const latestClosePrice =
    candles.length > 0 ? candles[candles.length - 1]!.close : null;

  // Dynamic live price in browser tab / desktop window title
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (latestClosePrice !== null && Number.isFinite(latestClosePrice)) {
      const formatted = formatTitlePrice(latestClosePrice);
      document.title = `${activeAsset.symbol} ${formatted} (${preferences.timeframe}) · ${CANDLETRACKER_APP_NAME}`;
    } else {
      document.title = `${CANDLETRACKER_APP_NAME} — Market & Quant Terminal`;
    }
  }, [activeAsset.symbol, preferences.timeframe, latestClosePrice]);

  const openManual = useCallback((tab: ManualModalTab = 'manual') => {
    setManualInitialTab(tab);
    setManualModalOpen(true);
  }, []);

  const handleManualReconnect = useCallback(() => {
    setStreamReconnectSeq((n) => n + 1);
    pushToast({
      title: language === 'es' ? 'Reconectando feed' : 'Refreshing feed',
      body:
        language === 'es'
          ? `Sincronizando ${activeAsset.symbol} (${preferences.timeframe})...`
          : `Syncing ${activeAsset.symbol} (${preferences.timeframe})...`,
      tone: 'info',
    });
  }, [activeAsset.symbol, preferences.timeframe, language, pushToast]);

  // Electron Desktop native menu actions bridge
  useEffect(() => {
    const cleanup = window.candleTrackerDesktop?.onMenuAction?.((action) => {
      switch (action) {
        case 'open-manual':
          openManual('manual');
          break;
        case 'open-shortcuts':
          openManual('shortcuts');
          break;
        case 'open-command-palette':
          setCommandPaletteOpen(true);
          break;
        case 'toggle-bots':
          setActiveWorkspace((cur) => (cur === 'bots' ? 'chart' : 'bots'));
          break;
        case 'export-json':
          void handleExportJson();
          break;
        case 'import-json':
          importInputRef.current?.click();
          break;
      }
    });
    return () => {
      if (typeof cleanup === 'function') cleanup();
    };
  }, [openManual, handleExportJson]);

  // Global TradingView-style keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      const mod = ev.metaKey || ev.ctrlKey;
      const key = ev.key.toLowerCase();

      // Ctrl/Cmd + K toggles Command Palette from anywhere
      if (mod && !ev.altKey && key === 'k') {
        ev.preventDefault();
        setCommandPaletteOpen((open) => !open);
        return;
      }

      // F1 opens User Manual
      if (ev.key === 'F1') {
        ev.preventDefault();
        openManual('manual');
        return;
      }

      const target = ev.target as HTMLElement | null;
      const isEditingField = Boolean(
        target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.tagName === 'SELECT' ||
            target.isContentEditable)
      );

      // Esc unwinds modals -> drawers -> fullscreen -> active drawing tool -> selection
      if (ev.key === 'Escape') {
        if (commandPaletteOpen) {
          setCommandPaletteOpen(false);
          return;
        }
        if (manualModalOpen) {
          setManualModalOpen(false);
          return;
        }
        if (searchOpen) {
          setSearchOpen(false);
          return;
        }
        if (indicatorsModalOpen) {
          setIndicatorsModalOpen(false);
          setEditingIndicatorInstanceId(null);
          return;
        }
        if (scriptsModalOpen) {
          setScriptsModalOpen(false);
          return;
        }
        if (alertsModalOpen) {
          setAlertsModalOpen(false);
          return;
        }
        if (mobileDrawer) {
          setMobileDrawer(null);
          return;
        }
        if (chartFullscreen) {
          setChartFullscreen(false);
          return;
        }
        if (activeTool !== null) {
          setActiveTool(null);
          return;
        }
        if (selectedDrawingId !== null) {
          setSelectedDrawingId(null);
        }
        return;
      }

      if (isEditingField || mod || ev.altKey) return;

      const anyOverlayOpen =
        commandPaletteOpen ||
        manualModalOpen ||
        searchOpen ||
        indicatorsModalOpen ||
        scriptsModalOpen ||
        alertsModalOpen;
      if (anyOverlayOpen) return;

      if (ev.key === '?') {
        ev.preventDefault();
        openManual('shortcuts');
        return;
      }

      if (key === 'b') {
        ev.preventDefault();
        setActiveWorkspace((cur) => (cur === 'bots' ? 'chart' : 'bots'));
        return;
      }

      if (activeWorkspace !== 'chart') return;

      if (ev.key === '/') {
        ev.preventDefault();
        setSearchOpen(true);
        return;
      }

      const tfIndex = Number(ev.key) - 1;
      if (
        ev.key.length === 1 &&
        tfIndex >= 0 &&
        tfIndex < SUPPORTED_TIMEFRAMES.length
      ) {
        const nextTf = SUPPORTED_TIMEFRAMES[tfIndex];
        if (nextTf) {
          ev.preventDefault();
          updatePreferences((p) => ({ ...p, timeframe: nextTf }));
        }
        return;
      }

      if (key === 'l') {
        ev.preventDefault();
        updatePreferences((p) => ({
          ...p,
          priceScaleMode:
            p.priceScaleMode === 'logarithmic' ? 'normal' : 'logarithmic',
        }));
      } else if (key === 'a') {
        ev.preventDefault();
        updatePreferences((p) => ({
          ...p,
          autoScaleEnabled: !Boolean(p.autoScaleEnabled),
        }));
      } else if (key === 'm') {
        ev.preventDefault();
        updatePreferences((p) => ({ ...p, magnetEnabled: !p.magnetEnabled }));
      } else if (key === 'f') {
        ev.preventDefault();
        setChartFullscreen((prev) => !prev);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeWorkspace,
    activeTool,
    selectedDrawingId,
    chartFullscreen,
    commandPaletteOpen,
    manualModalOpen,
    searchOpen,
    indicatorsModalOpen,
    scriptsModalOpen,
    alertsModalOpen,
    mobileDrawer,
    openManual,
    updatePreferences,
  ]);

  const activeToolLabels = useMemo<Record<DrawingToolType, string>>(
    () => ({
      trendline: t.toolTrendline,
      hline: t.toolHline,
      vline: t.toolVline,
      channel: t.toolChannel,
      long_position: t.toolLongPosition,
      short_position: t.toolShortPosition,
      brush: t.toolBrush,
      ruler: t.toolRuler,
      text: t.toolText,
    }),
    [t]
  );

  const commandPaletteActions = useMemo<CommandPaletteAction[]>(() => {
    const isEs = language === 'es';
    const gSymbols = isEs ? 'Símbolos y Watchlist' : 'Symbols & Watchlist';
    const gTimeframes = isEs ? 'Temporalidades' : 'Timeframes';
    const gChart = isEs ? 'Gráfico y Escalas' : 'Chart & Scales';
    const gTools = isEs ? 'Herramientas de Dibujo' : 'Drawing Tools';
    const gIndicators = isEs ? 'Añadir Indicador' : 'Add Indicator';
    const gWorkspace = isEs ? 'Espacios y Utilidades' : 'Workspace & Utilities';

    const list: CommandPaletteAction[] = [
      {
        id: 'symbol-search',
        label: isEs ? 'Buscar cualquier símbolo (Binance / Yahoo)...' : 'Search any symbol (Binance / Yahoo)...',
        group: gSymbols,
        shortcut: '/',
        keywords: 'ticker search market crypto stocks',
        icon: <Search className="w-3.5 h-3.5" />,
        onSelect: () => {
          setActiveWorkspace('chart');
          setSearchOpen(true);
        },
      },
      ...watchlist.map((item) => ({
        id: `wl-${item.symbol}`,
        label: item.symbol,
        subtitle: item.displayName,
        group: gSymbols,
        badge: item.provider === 'binance' ? 'CRYPTO' : item.category,
        active: item.symbol.toUpperCase() === activeAsset.symbol.toUpperCase(),
        keywords: `${item.symbol} ${item.displayName} ${item.upstreamSymbol}`,
        icon: <TrendingUp className="w-3.5 h-3.5" />,
        onSelect: () => {
          setActiveWorkspace('chart');
          handleSelectSymbol(item);
        },
      })),
      ...SUPPORTED_TIMEFRAMES.map((tf, idx) => ({
        id: `tf-${tf}`,
        label: `${isEs ? 'Temporalidad' : 'Timeframe'} ${tf}`,
        group: gTimeframes,
        shortcut: String(idx + 1),
        active: preferences.timeframe === tf,
        keywords: `timeframe tf ${tf}`,
        onSelect: () => {
          setActiveWorkspace('chart');
          updatePreferences((p) => ({ ...p, timeframe: tf }));
        },
      })),
      {
        id: 'mode-candles',
        label: t.candles,
        group: gChart,
        active: preferences.seriesMode === 'candles',
        icon: <CandlestickChart className="w-3.5 h-3.5" />,
        onSelect: () => updatePreferences((p) => ({ ...p, seriesMode: 'candles' })),
      },
      {
        id: 'mode-heikin-ashi',
        label: t.heikinAshi,
        group: gChart,
        active: preferences.seriesMode === 'heikin-ashi',
        icon: <CandlestickChart className="w-3.5 h-3.5" />,
        onSelect: () => updatePreferences((p) => ({ ...p, seriesMode: 'heikin-ashi' })),
      },
      {
        id: 'mode-line',
        label: t.line,
        group: gChart,
        active: preferences.seriesMode === 'line',
        icon: <TrendingUp className="w-3.5 h-3.5" />,
        onSelect: () => updatePreferences((p) => ({ ...p, seriesMode: 'line' })),
      },
      {
        id: 'toggle-log',
        label: t.toggleScaleTitle,
        group: gChart,
        shortcut: 'L',
        active: preferences.priceScaleMode === 'logarithmic',
        keywords: 'log logarithmic normal scale',
        onSelect: () =>
          updatePreferences((p) => ({
            ...p,
            priceScaleMode:
              p.priceScaleMode === 'logarithmic' ? 'normal' : 'logarithmic',
          })),
      },
      {
        id: 'toggle-autoscale',
        label: t.autoScaleTitle,
        group: gChart,
        shortcut: 'A',
        active: Boolean(preferences.autoScaleEnabled),
        keywords: 'auto scale fit vertical',
        onSelect: () =>
          updatePreferences((p) => ({
            ...p,
            autoScaleEnabled: !Boolean(p.autoScaleEnabled),
          })),
      },
      {
        id: 'toggle-fullscreen',
        label: isEs ? 'Alternar Pantalla Completa del gráfico' : 'Toggle Fullscreen Chart',
        group: gChart,
        shortcut: 'F',
        active: chartFullscreen,
        icon: <Maximize2 className="w-3.5 h-3.5" />,
        onSelect: () => {
          setActiveWorkspace('chart');
          setChartFullscreen((v) => !v);
        },
      },
      {
        id: 'reconnect-feed',
        label: isEs ? 'Refrescar velas y reconectar feed en vivo' : 'Refresh candles & reconnect live feed',
        group: gChart,
        keywords: 'reload refresh reconnect feed offline',
        icon: <RefreshCw className="w-3.5 h-3.5" />,
        onSelect: handleManualReconnect,
      },
      {
        id: 'tool-magnet',
        label: t.magnetTitle,
        group: gTools,
        shortcut: 'M',
        active: preferences.magnetEnabled,
        icon: <Magnet className="w-3.5 h-3.5" />,
        onSelect: () =>
          updatePreferences((p) => ({ ...p, magnetEnabled: !p.magnetEnabled })),
      },
      ...(
        [
          ['trendline', t.toolTrendline],
          ['hline', t.toolHline],
          ['vline', t.toolVline],
          ['channel', t.toolChannel],
          ['long_position', t.toolLongPosition],
          ['short_position', t.toolShortPosition],
          ['brush', t.toolBrush],
          ['ruler', t.toolRuler],
          ['text', t.toolText],
        ] as const
      ).map(([toolId, label]) => ({
        id: `draw-${toolId}`,
        label,
        group: gTools,
        active: activeTool === toolId,
        keywords: `draw tool ${toolId} ${label}`,
        icon: <PencilRuler className="w-3.5 h-3.5" />,
        onSelect: () => {
          setActiveWorkspace('chart');
          setActiveTool(toolId);
          if (!preferences.drawingsVisible) {
            updatePreferences((p) => ({ ...p, drawingsVisible: true }));
          }
        },
      })),
      {
        id: 'ws-bots',
        label:
          activeWorkspace === 'bots'
            ? isEs
              ? 'Volver al Gráfico'
              : 'Return to Chart'
            : isEs
              ? 'Abrir Bots y Backtester'
              : 'Open Bots & Backtester',
        group: gWorkspace,
        shortcut: 'B',
        active: activeWorkspace === 'bots',
        icon: <Bot className="w-3.5 h-3.5" />,
        onSelect: () =>
          setActiveWorkspace((cur) => (cur === 'bots' ? 'chart' : 'bots')),
      },
      {
        id: 'open-indicators',
        label: t.indicatorsModalTitle,
        group: gWorkspace,
        icon: <SlidersHorizontal className="w-3.5 h-3.5" />,
        onSelect: () => {
          setEditingIndicatorInstanceId(null);
          setIndicatorsModalOpen(true);
        },
      },
      {
        id: 'open-scripts',
        label: t.scriptsModalTitle,
        group: gWorkspace,
        icon: <Code2 className="w-3.5 h-3.5" />,
        onSelect: () => setScriptsModalOpen(true),
      },
      {
        id: 'open-alerts',
        label: t.alertsCenterTitle,
        group: gWorkspace,
        icon: <Bell className="w-3.5 h-3.5" />,
        onSelect: () => setAlertsModalOpen(true),
      },
      {
        id: 'open-manual',
        label: isEs ? 'Abrir Manual de Usuario' : 'Open User Manual',
        group: gWorkspace,
        shortcut: 'F1',
        keywords: 'help docs guide manual',
        icon: <BookOpen className="w-3.5 h-3.5" />,
        onSelect: () => openManual('manual'),
      },
      {
        id: 'open-shortcuts',
        label: isEs ? 'Ver Atajos de Teclado' : 'View Keyboard Shortcuts',
        group: gWorkspace,
        shortcut: '?',
        keywords: 'keys hotkeys shortcuts',
        icon: <Keyboard className="w-3.5 h-3.5" />,
        onSelect: () => openManual('shortcuts'),
      },
      {
        id: 'toggle-language',
        label: t.switchLanguageTitle,
        group: gWorkspace,
        badge: language.toUpperCase(),
        icon: <Globe className="w-3.5 h-3.5" />,
        onSelect: () =>
          updatePreferences((p) => ({
            ...p,
            language: p.language === 'es' ? 'en' : 'es',
          })),
      },
      {
        id: 'toggle-watchlist',
        label: t.toggleWatchlist,
        group: gWorkspace,
        active: preferences.watchlistOpen,
        icon: <List className="w-3.5 h-3.5" />,
        onSelect: () =>
          updatePreferences((p) => ({ ...p, watchlistOpen: !p.watchlistOpen })),
      },
      {
        id: 'export-json',
        label: t.exportJson,
        group: gWorkspace,
        icon: <Download className="w-3.5 h-3.5" />,
        onSelect: () => void handleExportJson(),
      },
      {
        id: 'import-json',
        label: t.importJson,
        group: gWorkspace,
        icon: <Upload className="w-3.5 h-3.5" />,
        onSelect: () => importInputRef.current?.click(),
      },
      ...allIndicatorDefinitions.map((def) => ({
        id: `add-ind-${def.id}`,
        label: def.name,
        subtitle: def.description,
        group: gIndicators,
        badge: def.pane === 'overlay' ? t.overlayTag : t.subpaneTag,
        keywords: `indicator ${def.id} ${def.name} ${def.shortName}`,
        icon: <SlidersHorizontal className="w-3.5 h-3.5" />,
        onSelect: () => {
          setActiveWorkspace('chart');
          handleAddIndicator(def);
        },
      })),
    ];

    return list;
  }, [
    language,
    t,
    watchlist,
    activeAsset.symbol,
    preferences.timeframe,
    preferences.seriesMode,
    preferences.priceScaleMode,
    preferences.autoScaleEnabled,
    preferences.magnetEnabled,
    preferences.drawingsVisible,
    preferences.watchlistOpen,
    chartFullscreen,
    activeTool,
    activeWorkspace,
    allIndicatorDefinitions,
    handleSelectSymbol,
    handleManualReconnect,
    handleAddIndicator,
    handleExportJson,
    openManual,
    updatePreferences,
  ]);

  const effectiveFeedStatus: FeedConnectionStatus = !isOnline
    ? 'offline'
    : feedStatus;

  const feedStatusVisual =
    effectiveFeedStatus === 'live'
      ? {
          dotClass: 'bg-[#26A69A]',
          pillClass:
            'bg-[#009688]/10 border-[#009688]/40 text-[#26A69A] hover:bg-[#009688]/20',
          label: t.feedLive,
        }
      : effectiveFeedStatus === 'polling'
        ? {
            dotClass: 'bg-[#5B8DEF]',
            pillClass:
              'bg-[#2962FF]/10 border-[#2962FF]/40 text-[#8AB4F8] hover:bg-[#2962FF]/20',
            label: t.feedPolling,
          }
        : effectiveFeedStatus === 'offline'
          ? {
              dotClass: 'bg-[#EF5350]',
              pillClass:
                'bg-[#F44336]/15 border-[#F44336]/50 text-[#EF5350] hover:bg-[#F44336]/25',
              label: t.feedOffline,
            }
          : {
              dotClass: 'bg-[#FF9800] animate-pulse',
              pillClass:
                'bg-[#FF9800]/10 border-[#FF9800]/40 text-[#FFB74D] hover:bg-[#FF9800]/20',
              label: t.feedSyncing,
            };

  return (
    <I18nProvider language={language}>
    <div className="h-[100dvh] w-full bg-[#0B0E14] text-[#E6EDF3] flex flex-col overflow-hidden">
      {/* Hidden Import JSON input */}
      <input
        ref={importInputRef}
        type="file"
        accept="application/json,.json"
        data-testid="import-json-input"
        className="hidden"
        onChange={(e) => void handleImportJsonFile(e)}
      />

      {/* TOP HEADER BAR */}
      <header className="h-12 shrink-0 bg-[#131722] border-b border-[#2A2E39] px-1.5 sm:px-3 flex items-center justify-between gap-1.5 sm:gap-2 min-w-0 select-none">
        {/* Left: Brand + Symbol Search + Timeframes */}
        <div className="flex items-center gap-1 sm:gap-2 min-w-0 flex-1 overflow-x-auto no-scrollbar">
          <div className="flex items-center gap-1.5 shrink-0 pr-0.5 sm:pr-1">
            <CandleTrackerLogo size={24} />
            <span className="hidden sm:inline font-bold tracking-tight text-sm text-[#E6EDF3]">
              {CANDLETRACKER_APP_NAME}
            </span>
          </div>

          <button
            type="button"
            data-testid="open-symbol-search-btn"
            aria-label={t.searchSymbolAria(activeAsset.symbol)}
            onClick={() => setSearchOpen(true)}
            className="inline-flex items-center gap-1 sm:gap-1.5 px-1.5 sm:px-2.5 py-1 rounded bg-[#1E222D] hover:bg-[#2A2E39] border border-[#2A2E39] text-[11px] sm:text-xs font-semibold text-[#E6EDF3] shrink-0 transition-colors cursor-pointer"
          >
            <Search className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#2962FF]" />
            <span>{activeAsset.symbol}</span>
          </button>

          {/* Timeframe Selector (Desktop buttons / Mobile select) */}
          <div className="hidden md:flex items-center bg-[#0B0E14] rounded border border-[#2A2E39] p-0.5">
            {SUPPORTED_TIMEFRAMES.map((tf) => {
              const active = preferences.timeframe === tf;
              return (
                <button
                  key={tf}
                  type="button"
                  data-testid={`tf-btn-${tf}`}
                  aria-pressed={active}
                  onClick={() =>
                    updatePreferences((p) => ({ ...p, timeframe: tf }))
                  }
                  className={`px-2 py-0.5 rounded text-[11px] font-medium tabular-nums transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#2962FF] text-white'
                      : 'text-[#8B949E] hover:text-[#E6EDF3]'
                  }`}
                >
                  {tf}
                </button>
              );
            })}
          </div>

          <select
            data-testid="tf-select-mobile"
            aria-label={t.timeframeLabel}
            value={preferences.timeframe}
            onChange={(e) =>
              updatePreferences((p) => ({
                ...p,
                timeframe: e.target.value as Timeframe,
              }))
            }
            className="md:hidden px-1 sm:px-2 py-1 rounded bg-[#1E222D] border border-[#2A2E39] text-[11px] sm:text-xs font-medium text-[#E6EDF3] tabular-nums shrink-0"
          >
            {SUPPORTED_TIMEFRAMES.map((tf) => (
              <option key={tf} value={tf}>
                {tf}
              </option>
            ))}
          </select>

          {/* Series Mode Selector: Candles / Heikin Ashi / Line */}
          <div className="hidden xl:flex items-center bg-[#0B0E14] rounded border border-[#2A2E39] p-0.5">
            {(
              [
                { mode: 'candles', label: t.candles, icon: CandlestickChart },
                { mode: 'heikin-ashi', label: t.heikinAshi, icon: CandlestickChart },
                { mode: 'line', label: t.line, icon: TrendingUp },
              ] as const
            ).map(({ mode, label }) => {
              const active = preferences.seriesMode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  data-testid={`series-mode-${mode}`}
                  aria-pressed={active}
                  onClick={() =>
                    updatePreferences((p) => ({ ...p, seriesMode: mode }))
                  }
                  className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#1E222D] text-[#E6EDF3] border border-[#2A2E39]'
                      : 'text-[#8B949E] hover:text-[#E6EDF3]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <select
            data-testid="series-mode-select"
            aria-label={t.candles}
            value={preferences.seriesMode}
            onChange={(e) =>
              updatePreferences((p) => ({
                ...p,
                seriesMode: e.target.value as ChartSeriesMode,
              }))
            }
            className="xl:hidden px-1 py-1 rounded bg-[#1E222D] border border-[#2A2E39] text-[11px] text-[#E6EDF3] max-w-[66px] sm:max-w-[90px] shrink-0"
          >
            <option value="candles">{t.candles}</option>
            <option value="heikin-ashi">{t.heikinAshi}</option>
            <option value="line">{t.line}</option>
          </select>

          {/* Normal / Log Scale Toggle */}
          <button
            type="button"
            data-testid="scale-toggle-btn"
            aria-label={t.toggleScaleTitle}
            aria-pressed={preferences.priceScaleMode === 'logarithmic'}
            onClick={() =>
              updatePreferences((p) => ({
                ...p,
                priceScaleMode:
                  p.priceScaleMode === 'logarithmic' ? 'normal' : 'logarithmic',
              }))
            }
            className={`px-1.5 sm:px-2 py-1 rounded text-[11px] font-semibold border shrink-0 transition-colors cursor-pointer ${
              preferences.priceScaleMode === 'logarithmic'
                ? 'bg-[#2962FF]/20 border-[#2962FF] text-[#E6EDF3]'
                : 'bg-[#1E222D] border-[#2A2E39] text-[#8B949E] hover:text-[#E6EDF3]'
            }`}
          >
            {preferences.priceScaleMode === 'logarithmic' ? t.logScale : t.normalScale}
          </button>

          {/* Vertical Auto-Scale Toggle (OFF by default) */}
          <button
            type="button"
            data-testid="autoscale-toggle-btn"
            aria-label={t.autoScaleTitle}
            aria-pressed={Boolean(preferences.autoScaleEnabled)}
            title={`${t.autoScaleTitle} (A)`}
            onClick={() =>
              updatePreferences((p) => ({
                ...p,
                autoScaleEnabled: !Boolean(p.autoScaleEnabled),
              }))
            }
            className={`px-1.5 sm:px-2 py-1 rounded text-[11px] font-semibold border shrink-0 transition-colors cursor-pointer ${
              preferences.autoScaleEnabled
                ? 'bg-[#2962FF]/20 border-[#2962FF] text-[#E6EDF3]'
                : 'bg-[#1E222D] border-[#2A2E39] text-[#8B949E] hover:text-[#E6EDF3]'
            }`}
          >
            {t.autoBtn}
          </button>

          {/* Live Feed Connection Status Pill */}
          <button
            type="button"
            data-testid="feed-status-badge"
            title={t.feedReconnectHint}
            aria-label={`${feedStatusVisual.label} — ${t.feedReconnectHint}`}
            onClick={handleManualReconnect}
            className={`hidden md:inline-flex items-center gap-1.5 px-2 py-1 rounded-full text-[10px] font-semibold tracking-wide border shrink-0 transition-colors cursor-pointer ${feedStatusVisual.pillClass}`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${feedStatusVisual.dotClass}`} />
            <span className="hidden lg:inline">{feedStatusVisual.label}</span>
          </button>
        </div>

        {/* Right: Bots, Indicators, Scripts, Alerts, Commands, Help, Language, JSON, Watchlist */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          <button
            type="button"
            data-testid="workspace-tab-bots"
            aria-pressed={activeWorkspace === 'bots'}
            onClick={() =>
              setActiveWorkspace((cur) => (cur === 'bots' ? 'chart' : 'bots'))
            }
            className={`hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-semibold border cursor-pointer transition-colors ${
              activeWorkspace === 'bots'
                ? 'bg-[#2962FF] border-[#2962FF] text-white'
                : 'bg-[#1E222D] hover:bg-[#2A2E39] border-[#2A2E39] text-[#E6EDF3]'
            }`}
          >
            <Bot className="w-3.5 h-3.5" />
            <span>{activeWorkspace === 'bots' ? t.chartWorkspace : t.botsWorkspace}</span>
          </button>

          <button
            type="button"
            data-testid="open-indicators-btn"
            onClick={() => {
              setEditingIndicatorInstanceId(null);
              setIndicatorsModalOpen(true);
            }}
            className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium bg-[#1E222D] hover:bg-[#2A2E39] border border-[#2A2E39] text-[#E6EDF3] cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#2962FF]" />
            <span>{t.indicators}</span>
            {preferences.activeIndicators.length > 0 && (
              <span className="px-1 rounded bg-[#2962FF]/20 text-[#2962FF] text-[10px] tabular-nums">
                {preferences.activeIndicators.length}
              </span>
            )}
          </button>

          <button
            type="button"
            data-testid="open-scripts-btn"
            onClick={() => setScriptsModalOpen(true)}
            className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium bg-[#1E222D] hover:bg-[#2A2E39] border border-[#2A2E39] text-[#E6EDF3] cursor-pointer"
          >
            <Code2 className="w-3.5 h-3.5 text-[#2962FF]" />
            <span>{t.scripts}</span>
          </button>

          <button
            type="button"
            data-testid="open-alerts-btn"
            aria-label={t.alertsCenterTitle}
            onClick={() => setAlertsModalOpen(true)}
            className="hidden lg:inline-flex relative items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium bg-[#1E222D] hover:bg-[#2A2E39] border border-[#2A2E39] text-[#E6EDF3] cursor-pointer"
          >
            <Bell className="w-3.5 h-3.5 text-[#2962FF]" />
            <span>{t.alerts}</span>
            {unreadAlertsCount > 0 && (
              <span
                data-testid="alerts-unread-badge"
                className="px-1.5 py-0.2 rounded-full bg-[#F44336] text-white text-[10px] font-semibold tabular-nums"
              >
                {unreadAlertsCount}
              </span>
            )}
          </button>

          {/* Command Palette Trigger (Ctrl+K) */}
          <button
            type="button"
            data-testid="open-command-palette-btn"
            aria-label={t.commandPaletteTitle}
            title={t.commandPaletteTitle}
            onClick={() => setCommandPaletteOpen(true)}
            className="hidden xl:inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium bg-[#0B0E14] hover:bg-[#1E222D] border border-[#2A2E39] text-[#8B949E] hover:text-[#E6EDF3] shrink-0 transition-colors cursor-pointer"
          >
            <Command className="w-3 h-3 text-[#2962FF]" />
            <span className="font-mono text-[10px]">Ctrl+K</span>
          </button>

          {/* User Manual & Shortcuts Button (?) */}
          <button
            type="button"
            data-testid="open-manual-btn"
            aria-label={t.userManualTitle}
            title={t.userManualTitle}
            onClick={() => openManual('manual')}
            className="inline-flex items-center justify-center p-1 sm:p-1.5 rounded bg-[#1E222D] hover:bg-[#2A2E39] border border-[#2A2E39] text-[#8B949E] hover:text-[#E6EDF3] shrink-0 transition-colors cursor-pointer"
          >
            <HelpCircle className="w-3.5 h-3.5 text-[#5B8DEF]" />
          </button>

          {/* Language Switcher (EN / ES) */}
          <button
            type="button"
            data-testid="language-toggle-btn"
            aria-label={t.switchLanguageTitle}
            title={t.switchLanguageTitle}
            onClick={() =>
              updatePreferences((p) => ({
                ...p,
                language: p.language === 'es' ? 'en' : 'es',
              }))
            }
            className="inline-flex items-center gap-1 px-1.5 sm:px-2 py-1 rounded text-[11px] font-semibold bg-[#1E222D] hover:bg-[#2A2E39] border border-[#2A2E39] text-[#E6EDF3] shrink-0 cursor-pointer"
          >
            <Globe className="hidden sm:block w-3 h-3 text-[#2962FF]" />
            <span>{t.languageLabel}</span>
          </button>

          <div className="hidden lg:flex items-center gap-1 border-l border-[#2A2E39] pl-1.5">
            <button
              type="button"
              data-testid="export-json-btn"
              title={t.exportJson}
              aria-label={t.exportJson}
              onClick={() => void handleExportJson()}
              className="p-1.5 rounded bg-[#1E222D] hover:bg-[#2A2E39] border border-[#2A2E39] text-[#8B949E] hover:text-[#E6EDF3] cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              data-testid="import-json-btn"
              title={t.importJson}
              aria-label={t.importJson}
              onClick={() => importInputRef.current?.click()}
              className="p-1.5 rounded bg-[#1E222D] hover:bg-[#2A2E39] border border-[#2A2E39] text-[#8B949E] hover:text-[#E6EDF3] cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            data-testid="toggle-watchlist-btn"
            aria-label={t.toggleWatchlist}
            aria-pressed={preferences.watchlistOpen}
            onClick={() =>
              updatePreferences((p) => ({
                ...p,
                watchlistOpen: !p.watchlistOpen,
              }))
            }
            className="hidden lg:inline-flex items-center gap-1 p-1.5 rounded bg-[#1E222D] hover:bg-[#2A2E39] border border-[#2A2E39] text-[#8B949E] hover:text-[#E6EDF3] cursor-pointer"
          >
            {preferences.watchlistOpen ? (
              <PanelRightClose className="w-4 h-4 text-[#2962FF]" />
            ) : (
              <PanelRightOpen className="w-4 h-4" />
            )}
          </button>
        </div>
      </header>

      {/* MAIN WORKSPACE */}
      {activeWorkspace === 'bots' ? (
        <BotsWorkspace
          watchlist={watchlist}
          userScripts={userScripts}
          activeSymbol={activeAsset.symbol}
          activeTimeframe={preferences.timeframe}
          onInspectOnChart={({
            strategyName,
            symbol,
            timeframe,
            trades,
            highlightedTradeId,
            focusTime,
          }) => {
            setBacktestOverlay({
              strategyName,
              symbol,
              timeframe,
              trades,
              highlightedTradeId: highlightedTradeId ?? null,
              focusTime: focusTime ?? null,
            });
            updatePreferences((p) => ({
              ...p,
              activeSymbol: symbol,
              timeframe,
            }));
            setActiveWorkspace('chart');
          }}
        />
      ) : (
      <div className="flex-1 min-h-0 flex relative overflow-hidden">
        {/* Left Vertical Drawing Toolbar (Desktop) */}
        <DrawingToolbar
          orientation="vertical"
          activeTool={activeTool}
          magnetEnabled={preferences.magnetEnabled}
          drawingsVisible={preferences.drawingsVisible}
          hasSelectedDrawing={selectedDrawing !== null}
          hasAnyDrawings={symbolDrawings.length > 0}
          canUndo={canUndoDrawing}
          canRedo={canRedoDrawing}
          onSelectTool={(tool) => {
            setActiveTool(tool);
            if (tool !== null && !preferences.drawingsVisible) {
              updatePreferences((p) => ({ ...p, drawingsVisible: true }));
            }
          }}
          onToggleMagnet={() =>
            updatePreferences((p) => ({ ...p, magnetEnabled: !p.magnetEnabled }))
          }
          onToggleDrawingsVisible={() =>
            updatePreferences((p) => ({
              ...p,
              drawingsVisible: !p.drawingsVisible,
            }))
          }
          onUndo={handleUndoDrawing}
          onRedo={handleRedoDrawing}
          onDeleteSelected={() => {
            if (selectedDrawing) handleDeleteDrawing(selectedDrawing.id);
          }}
          onClearAllDrawings={handleClearSymbolDrawings}
        />

        {/* Center Chart Canvas Area */}
        <main
          className={
            chartFullscreen
              ? 'fixed inset-0 z-40 bg-[#0B0E14] flex flex-col'
              : 'flex-1 min-w-0 min-h-0 relative flex flex-col'
          }
        >
          <CandleTrackerChart
            symbol={activeAsset.symbol}
            displayName={activeAsset.displayName}
            timeframe={preferences.timeframe}
            candles={candles}
            loading={candlesLoading}
            error={candlesError}
            onRetry={handleManualReconnect}
            seriesMode={preferences.seriesMode}
            priceScaleMode={preferences.priceScaleMode}
            autoScaleEnabled={Boolean(preferences.autoScaleEnabled)}
            activeTool={activeTool}
            magnetEnabled={preferences.magnetEnabled}
            drawingsVisible={preferences.drawingsVisible}
            drawings={symbolDrawings}
            selectedDrawingId={selectedDrawingId}
            defaultDrawingStyle={DEFAULT_DRAWING_STYLE}
            indicators={preferences.activeIndicators}
            indicatorResults={indicatorResults}
            indicatorDefinitions={indicatorDefinitionsMap}
            backtestTrades={
              backtestOverlay &&
              backtestOverlay.symbol.toUpperCase() === activeAsset.symbol.toUpperCase() &&
              backtestOverlay.timeframe === preferences.timeframe
                ? backtestOverlay.trades
                : []
            }
            highlightedBacktestTradeId={
              backtestOverlay &&
              backtestOverlay.symbol.toUpperCase() === activeAsset.symbol.toUpperCase() &&
              backtestOverlay.timeframe === preferences.timeframe
                ? backtestOverlay.highlightedTradeId
                : null
            }
            focusTradeTime={
              backtestOverlay &&
              backtestOverlay.symbol.toUpperCase() === activeAsset.symbol.toUpperCase() &&
              backtestOverlay.timeframe === preferences.timeframe
                ? backtestOverlay.focusTime
                : null
            }
            onConsumeFocusTrade={() =>
              setBacktestOverlay((prev) =>
                prev && prev.focusTime !== null ? { ...prev, focusTime: null } : prev
              )
            }
            pricePrecision={activeAsset.pricePrecision ?? 2}
            onSelectDrawing={setSelectedDrawingId}
            onSaveDrawing={handleSaveDrawing}
            onDeleteDrawing={handleDeleteDrawing}
            onDuplicateDrawing={handleDuplicateDrawing}
            onActiveToolComplete={() => setActiveTool(null)}
            onToggleIndicatorVisibility={handleToggleIndicatorVisibility}
            onEditIndicator={(instanceId) => {
              setEditingIndicatorInstanceId(instanceId);
              setIndicatorsModalOpen(true);
            }}
            onMoveIndicator={handleMoveIndicator}
            onRemoveIndicator={handleRemoveIndicator}
            onMergeIndicator={handleMergeIndicator}
            onToggleIndicatorScaleSide={handleToggleIndicatorScaleSide}
            chartFullscreen={chartFullscreen}
            onToggleChartFullscreen={() => setChartFullscreen((prev) => !prev)}
            onRequestEditTextRef={editTextTriggerRef}
          />

          {/* Contextual Floating Toolbar for Selected Drawing */}
          {selectedDrawing && (
            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 max-w-[94%]">
              <DrawingContextBar
                drawing={selectedDrawing}
                onUpdateDrawing={handleSaveDrawing}
                onEditText={(d) => editTextTriggerRef.current?.(d)}
                onDuplicate={(d) => handleDuplicateDrawing(d)}
                onDelete={handleDeleteDrawing}
              />
            </div>
          )}

          {/* Top-Right Stacked Chart Status Pills (Backtest Overlay + Active Tool Hint) */}
          {(activeTool ||
            (backtestOverlay &&
              backtestOverlay.symbol.toUpperCase() === activeAsset.symbol.toUpperCase() &&
              backtestOverlay.timeframe === preferences.timeframe)) && (
            <div className="absolute top-2 right-16 z-20 flex flex-col items-end gap-1.5 pointer-events-none">
              {backtestOverlay &&
                backtestOverlay.symbol.toUpperCase() === activeAsset.symbol.toUpperCase() &&
                backtestOverlay.timeframe === preferences.timeframe && (
                  <div
                    data-testid="chart-backtest-overlay-pill"
                    className="pointer-events-auto flex items-center gap-2 px-2.5 py-1 rounded-lg bg-[#131722]/95 backdrop-blur border border-[#26A69A]/70 text-[#E6EDF3] text-[11px] font-medium shadow-lg"
                  >
                    <Bot className="w-3.5 h-3.5 text-[#26A69A]" />
                    <span>
                      {backtestOverlay.strategyName} ({backtestOverlay.trades.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveWorkspace('bots')}
                      className="px-1.5 py-0.5 rounded bg-[#2962FF]/20 hover:bg-[#2962FF]/35 text-[#8AB4F8] text-[10px] font-semibold cursor-pointer"
                    >
                      {t.botsWorkspace}
                    </button>
                    <button
                      type="button"
                      aria-label="Clear backtest overlay"
                      onClick={() => setBacktestOverlay(null)}
                      className="p-0.5 rounded hover:bg-white/15 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                )}

              {activeTool && (
                <div
                  data-testid="active-drawing-hint"
                  className="pointer-events-auto flex items-center gap-2 px-2.5 py-1 rounded-lg bg-[#2962FF]/95 backdrop-blur text-white text-[11px] font-medium shadow-lg"
                >
                  <span>
                    {t.toolHintPrefix}{' '}
                    <strong>{activeToolLabels[activeTool] ?? activeTool}</strong>
                    <span className="sr-only"> ({activeTool})</span>
                  </span>
                  <button
                    type="button"
                    aria-label={t.cancelTool}
                    onClick={() => setActiveTool(null)}
                    className="p-0.5 rounded hover:bg-white/20 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              )}
            </div>
          )}
        </main>

        {/* Right Collapsible Watchlist Sidebar (Desktop, open by default) */}
        {preferences.watchlistOpen && (
          <aside
            data-testid="watchlist-sidebar"
            className="hidden lg:flex w-64 shrink-0 border-l border-[#2A2E39] flex-col"
          >
            <WatchlistPanel
              items={watchlist}
              activeSymbol={activeAsset.symbol}
              quotes={quotes}
              onSelectSymbol={handleSelectSymbol}
              onRemoveItem={handleRemoveWatchlistItem}
              onOpenSearch={() => setSearchOpen(true)}
            />
          </aside>
        )}
      </div>
      )}

      {/* MOBILE BOTTOM NAVIGATION BAR (PWA Mobile 390x844) */}
      <nav
        aria-label="CandleTracker Mobile Navigation"
        data-testid="mobile-bottom-bar"
        className="lg:hidden min-h-13 shrink-0 bg-[#131722] border-t border-[#2A2E39] px-1 safe-pb flex items-center justify-around"
      >
        <button
          type="button"
          data-testid="mobile-tab-watchlist"
          onClick={() =>
            setMobileDrawer((cur) => (cur === 'watchlist' ? null : 'watchlist'))
          }
          className={`flex flex-col items-center justify-center gap-0.5 px-2.5 py-1 rounded text-[10px] ${
            mobileDrawer === 'watchlist' ? 'text-[#2962FF]' : 'text-[#8B949E]'
          }`}
        >
          <List className="w-4 h-4" />
          <span>{t.mobileWatchlist}</span>
        </button>

        <button
          type="button"
          data-testid="mobile-tab-drawings"
          onClick={() =>
            setMobileDrawer((cur) => (cur === 'drawings' ? null : 'drawings'))
          }
          className={`flex flex-col items-center justify-center gap-0.5 px-2.5 py-1 rounded text-[10px] ${
            mobileDrawer === 'drawings' || activeTool !== null
              ? 'text-[#2962FF]'
              : 'text-[#8B949E]'
          }`}
        >
          <PencilRuler className="w-4 h-4" />
          <span>{t.mobileDrawings}</span>
        </button>

        <button
          type="button"
          data-testid="mobile-tab-indicators"
          onClick={() => {
            setMobileDrawer(null);
            setEditingIndicatorInstanceId(null);
            setIndicatorsModalOpen(true);
          }}
          className="flex flex-col items-center justify-center gap-0.5 px-2.5 py-1 rounded text-[10px] text-[#8B949E]"
        >
          <SlidersHorizontal className="w-4 h-4" />
          <span>{t.mobileIndicators}</span>
        </button>

        <button
          type="button"
          data-testid="mobile-tab-alerts"
          onClick={() => {
            setMobileDrawer(null);
            setAlertsModalOpen(true);
          }}
          className="relative flex flex-col items-center justify-center gap-0.5 px-2.5 py-1 rounded text-[10px] text-[#8B949E]"
        >
          <Bell className="w-4 h-4" />
          <span>{t.mobileAlerts}</span>
          {unreadAlertsCount > 0 && (
            <span className="absolute top-0.5 right-1.5 w-2 h-2 rounded-full bg-[#F44336]" />
          )}
        </button>

        <button
          type="button"
          data-testid="mobile-tab-scripts"
          onClick={() => {
            setMobileDrawer(null);
            setScriptsModalOpen(true);
          }}
          className="flex flex-col items-center justify-center gap-0.5 px-2 py-1 rounded text-[10px] text-[#8B949E]"
        >
          <Code2 className="w-4 h-4" />
          <span>{t.mobileScripts}</span>
        </button>

        <button
          type="button"
          data-testid="mobile-tab-bots"
          onClick={() => {
            setMobileDrawer(null);
            setActiveWorkspace((cur) => (cur === 'bots' ? 'chart' : 'bots'));
          }}
          className={`flex flex-col items-center justify-center gap-0.5 px-2 py-1 rounded text-[10px] ${
            activeWorkspace === 'bots' ? 'text-[#2962FF]' : 'text-[#8B949E]'
          }`}
        >
          <Bot className="w-4 h-4" />
          <span>{t.mobileBots}</span>
        </button>
      </nav>

      {/* MOBILE BOTTOM SHEET DRAWER */}
      {mobileDrawer && (
        <div
          data-testid="mobile-drawer"
          className="lg:hidden fixed inset-0 z-40 bg-black/60 flex flex-col justify-end"
          onClick={() => setMobileDrawer(null)}
        >
          <div
            className="bg-[#131722] border-t border-[#2A2E39] rounded-t-2xl max-h-[72dvh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-2.5 border-b border-[#2A2E39] flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#E6EDF3]">
                {mobileDrawer === 'watchlist' ? t.watchlistTitle : t.mobileDrawings}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleExportJson()}
                  aria-label={t.exportJson}
                  className="p-1 rounded bg-[#1E222D] text-[#8B949E]"
                >
                  <Download className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => importInputRef.current?.click()}
                  aria-label={t.importJson}
                  className="p-1 rounded bg-[#1E222D] text-[#8B949E]"
                >
                  <Upload className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  data-testid="mobile-drawer-close"
                  aria-label={t.closePanelLabel}
                  onClick={() => setMobileDrawer(null)}
                  className="p-1 rounded hover:bg-[#1E222D] text-[#8B949E]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3">
              {mobileDrawer === 'watchlist' ? (
                <WatchlistPanel
                  items={watchlist}
                  activeSymbol={activeAsset.symbol}
                  quotes={quotes}
                  onSelectSymbol={handleSelectSymbol}
                  onRemoveItem={handleRemoveWatchlistItem}
                  onOpenSearch={() => {
                    setMobileDrawer(null);
                    setSearchOpen(true);
                  }}
                />
              ) : (
                <DrawingToolbar
                  orientation="grid"
                  activeTool={activeTool}
                  magnetEnabled={preferences.magnetEnabled}
                  drawingsVisible={preferences.drawingsVisible}
                  hasSelectedDrawing={selectedDrawing !== null}
                  hasAnyDrawings={symbolDrawings.length > 0}
                  canUndo={canUndoDrawing}
                  canRedo={canRedoDrawing}
                  onSelectTool={(tool) => {
                    setActiveTool(tool);
                    if (tool !== null && !preferences.drawingsVisible) {
                      updatePreferences((p) => ({ ...p, drawingsVisible: true }));
                    }
                    setMobileDrawer(null);
                  }}
                  onToggleMagnet={() =>
                    updatePreferences((p) => ({
                      ...p,
                      magnetEnabled: !p.magnetEnabled,
                    }))
                  }
                  onToggleDrawingsVisible={() =>
                    updatePreferences((p) => ({
                      ...p,
                      drawingsVisible: !p.drawingsVisible,
                    }))
                  }
                  onUndo={() => {
                    handleUndoDrawing();
                    setMobileDrawer(null);
                  }}
                  onRedo={() => {
                    handleRedoDrawing();
                    setMobileDrawer(null);
                  }}
                  onDeleteSelected={() => {
                    if (selectedDrawing) handleDeleteDrawing(selectedDrawing.id);
                    setMobileDrawer(null);
                  }}
                  onClearAllDrawings={() => {
                    handleClearSymbolDrawings();
                    setMobileDrawer(null);
                  }}
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODALS */}
      <CommandPaletteModal
        open={commandPaletteOpen}
        actions={commandPaletteActions}
        onClose={() => setCommandPaletteOpen(false)}
      />

      <UserManualModal
        open={manualModalOpen}
        initialTab={manualInitialTab}
        language={language}
        onToggleLanguage={() =>
          updatePreferences((p) => ({
            ...p,
            language: p.language === 'es' ? 'en' : 'es',
          }))
        }
        onClose={() => setManualModalOpen(false)}
      />

      <SymbolSearchModal
        open={searchOpen}
        watchlist={watchlist}
        onClose={() => setSearchOpen(false)}
        onSelectSymbol={handleSelectSymbol}
        onToggleWatchlist={handleToggleWatchlist}
      />

      <IndicatorManagerModal
        open={indicatorsModalOpen}
        editingInstanceId={editingIndicatorInstanceId}
        definitions={allIndicatorDefinitions}
        activeInstances={preferences.activeIndicators}
        onClose={() => {
          setIndicatorsModalOpen(false);
          setEditingIndicatorInstanceId(null);
        }}
        onSelectEditingInstance={setEditingIndicatorInstanceId}
        onAddIndicator={handleAddIndicator}
        onUpdateParams={handleUpdateIndicatorParams}
        onUpdateCustomTitle={handleUpdateIndicatorCustomTitle}
        onToggleVisibility={handleToggleIndicatorVisibility}
        onMoveIndicator={handleMoveIndicator}
        onMergeIndicator={handleMergeIndicator}
        onToggleIndicatorScaleSide={handleToggleIndicatorScaleSide}
        onRemoveIndicator={handleRemoveIndicator}
        onOpenScriptsEditor={() => setScriptsModalOpen(true)}
      />

      <UserScriptEditorModal
        open={scriptsModalOpen}
        scripts={userScripts}
        candles={candles}
        onClose={() => setScriptsModalOpen(false)}
        onSaveAndApplyScript={handleSaveAndApplyUserScript}
        onDeleteScript={handleDeleteUserScript}
      />

      <AlertsModal
        open={alertsModalOpen}
        activeSymbol={activeAsset.symbol}
        activeTimeframe={preferences.timeframe}
        latestPrice={latestClosePrice}
        soundAlertsEnabled={preferences.soundAlertsEnabled}
        rules={alerts}
        events={alertEvents}
        indicatorDefinitions={allIndicatorDefinitions}
        onClose={() => setAlertsModalOpen(false)}
        onToggleSound={() =>
          updatePreferences((p) => ({
            ...p,
            soundAlertsEnabled: !p.soundAlertsEnabled,
          }))
        }
        onCreateRule={async (rule) => {
          const saved = await defaultSyncClient.saveAlert(rule);
          setAlerts((prev) => [saved, ...prev]);
          pushToast({
            title: language === 'es' ? 'Alerta creada' : 'Alert created',
            body: `${saved.name} (${saved.symbol} · ${saved.timeframe})`,
            tone: 'info',
          });
        }}
        onToggleRule={async (rule) => {
          const saved = await defaultSyncClient.saveAlert(rule);
          setAlerts((prev) => prev.map((a) => (a.id === saved.id ? saved : a)));
        }}
        onDeleteRule={async (id) => {
          await defaultSyncClient.deleteAlert(id);
          setAlerts((prev) => prev.filter((a) => a.id !== id));
        }}
        onAcknowledgeAllEvents={async () => {
          const now = Date.now();
          const updatedList = alertEvents.map((ev) => ({
            ...ev,
            acknowledged: true,
            updatedAt: Math.max(ev.updatedAt + 1, now),
          }));
          setAlertEvents(updatedList);
          await Promise.all(
            updatedList.map((ev) => defaultSyncClient.saveAlertEvent(ev))
          );
        }}
      />

      {/* TOAST NOTIFICATIONS */}
      {toasts.length > 0 && (
        <div
          data-testid="toast-container"
          className="fixed top-14 right-3 z-50 flex flex-col gap-2 max-w-xs w-full pointer-events-none"
        >
          {toasts.map((toast) => (
            <div
              key={toast.id}
              data-testid={toast.tone === 'alert' ? 'alert-toast' : 'info-toast'}
              className={`pointer-events-auto rounded-lg p-3 border shadow-2xl text-xs bg-[#1E222D]/95 backdrop-blur ${
                toast.tone === 'alert'
                  ? 'border-[#2962FF] text-[#E6EDF3]'
                  : toast.tone === 'error'
                    ? 'border-[#F44336] text-[#EF5350]'
                    : 'border-[#2A2E39] text-[#E6EDF3]'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="font-semibold">{toast.title}</span>
                <button
                  type="button"
                  onClick={() =>
                    setToasts((prev) => prev.filter((t) => t.id !== toast.id))
                  }
                  className="text-[#8B949E] hover:text-[#E6EDF3] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="mt-1 text-[11px] text-[#8B949E]">{toast.body}</div>
            </div>
          ))}
        </div>
      )}
    </div>
    </I18nProvider>
  );
}

export default App;
