import { describe, expect, it } from 'vitest';
import {
  createDefaultChartPreferences,
  createDefaultUserScriptTemplate,
  createDefaultWatchlistItems,
  evaluateAlertRules,
  type Candle,
  type ChartPreferences,
  type DrawingObject,
  type SyncRequest,
  type SyncResponse,
  type WorkspaceSnapshot,
} from '@aries/shared';
import { IndexedDbStore } from '../src/storage/indexedDbStore';
import { SyncClient } from '../src/storage/syncClient';

/**
 * Simulates a persistent SQLite server across full frontend page reloads.
 */
function createMockServerSyncFetch(): {
  fetchImpl: typeof fetch;
  serverState: WorkspaceSnapshot;
} {
  const serverState: WorkspaceSnapshot = {
    version: 1,
    exportedAt: 1,
    drawings: [],
    watchlist: createDefaultWatchlistItems(1),
    alerts: [],
    alertEvents: [],
    userScripts: [],
    preferences: createDefaultChartPreferences(1),
  };

  const mergeByLww = <T extends { id: string; updatedAt: number; deletedAt?: number | null }>(
    current: T[],
    incoming: T[] | undefined
  ): T[] => {
    if (!incoming || incoming.length === 0) return current;
    const byId = new Map(current.map((item) => [item.id, item]));
    for (const item of incoming) {
      const existing = byId.get(item.id);
      if (
        !existing ||
        item.updatedAt > existing.updatedAt ||
        (item.updatedAt === existing.updatedAt &&
          (item.deletedAt ?? null) !== null &&
          (existing.deletedAt ?? null) === null)
      ) {
        byId.set(item.id, { ...item, deletedAt: item.deletedAt ?? null });
      }
    }
    return Array.from(byId.values());
  };

  const fetchImpl: typeof fetch = async (_input, init) => {
    const req = JSON.parse(String(init?.body ?? '{}')) as SyncRequest;
    serverState.drawings = mergeByLww(serverState.drawings, req.drawings);
    serverState.watchlist = mergeByLww(serverState.watchlist, req.watchlist);
    serverState.alerts = mergeByLww(serverState.alerts, req.alerts);
    serverState.alertEvents = mergeByLww(serverState.alertEvents, req.alertEvents);
    serverState.userScripts = mergeByLww(serverState.userScripts, req.userScripts);
    if (
      req.preferences &&
      (!serverState.preferences ||
        req.preferences.updatedAt > serverState.preferences.updatedAt)
    ) {
      serverState.preferences = req.preferences;
    }

    const activeSnapshot: WorkspaceSnapshot = {
      version: 1,
      exportedAt: Date.now(),
      drawings: serverState.drawings.filter((d) => d.deletedAt === null),
      watchlist: serverState.watchlist
        .filter((w) => w.deletedAt === null)
        .sort((a, b) => a.order - b.order),
      alerts: serverState.alerts.filter((a) => a.deletedAt === null),
      alertEvents: serverState.alertEvents.filter((e) => e.deletedAt === null),
      userScripts: serverState.userScripts.filter((s) => s.deletedAt === null),
      preferences: serverState.preferences,
    };

    const payload: SyncResponse = {
      serverTime: Date.now(),
      snapshot: activeSnapshot,
    };

    return new Response(JSON.stringify(payload), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  return { fetchImpl, serverState };
}

describe('Persistence across simulated page reloads (Drawings, Preferences, Watchlist, UserScripts & Alerts)', () => {
  it('persists symbol-scoped drawings, log scale, indicators, watchlist additions, and user scripts across reload', async () => {
    const { fetchImpl } = createMockServerSyncFetch();

    // Session 1 (before page reload)
    const client1 = new SyncClient({
      store: new IndexedDbStore('session-1'),
      fetchImpl,
      autoSync: false,
    });

    const btcTrend: DrawingObject = {
      id: 'draw-btc-trend',
      symbol: 'BTCUSDT',
      tool: 'trendline',
      anchors: [
        { time: 1700000000, price: 35000 },
        { time: 1700086400, price: 38500 },
      ],
      style: { color: '#2962FF', lineWidth: 2, lineStyle: 'solid' },
      locked: false,
      visible: true,
      createdAt: 1000,
      updatedAt: 2000,
      deletedAt: null,
    };

    const goldChannel: DrawingObject = {
      id: 'draw-gold-chan',
      symbol: 'GOLD',
      tool: 'channel',
      anchors: [
        { time: 1700000000, price: 2000 },
        { time: 1700086400, price: 2050 },
        { time: 1700043200, price: 2075 },
      ],
      style: { color: '#00E676', lineWidth: 2, lineStyle: 'dashed' },
      locked: false,
      visible: true,
      createdAt: 1100,
      updatedAt: 2100,
      deletedAt: null,
    };

    await client1.saveDrawing(btcTrend);
    await client1.saveDrawing(goldChannel);

    // Add ETHUSDT to watchlist
    await client1.saveWatchlistItem({
      id: 'wl-ethusdt',
      symbol: 'ETHUSDT',
      displayName: 'Ethereum / TetherUS',
      provider: 'binance',
      upstreamSymbol: 'ETHUSDT',
      category: 'crypto',
      order: 4,
      createdAt: 2000,
      updatedAt: 2500,
      deletedAt: null,
    });

    // Save custom UserScript
    const customScript = createDefaultUserScriptTemplate('script-ema-9-21', 3000);
    await client1.saveUserScript(customScript);

    // Save updated ChartPreferences (logarithmic scale, Heikin Ashi, active indicators)
    const prefs: ChartPreferences = {
      ...createDefaultChartPreferences(3100),
      activeSymbol: 'BTCUSDT',
      timeframe: '1D',
      seriesMode: 'heikin-ashi',
      priceScaleMode: 'logarithmic',
      magnetEnabled: true,
      watchlistOpen: false,
      activeIndicators: [
        {
          instanceId: 'ind-ml-rsi-1',
          indicatorId: 'ml-rsi-backquant',
          visible: true,
          params: { rsiLength: 21, maType: 'ALMA' },
        },
        {
          instanceId: 'ind-ao-adx-1',
          indicatorId: 'ao-norm-adx',
          visible: true,
          params: { adx_multi: 2.5 },
        },
      ],
      updatedAt: 3200,
    };
    await client1.savePreferences(prefs);

    await client1.syncWithServer();

    // Session 2 (fresh client simulating browser reload)
    const client2 = new SyncClient({
      store: new IndexedDbStore('session-2-after-reload'),
      fetchImpl,
      autoSync: false,
    });
    const reloaded = await client2.syncWithServer();

    expect(reloaded.snapshot.preferences?.priceScaleMode).toBe('logarithmic');
    expect(reloaded.snapshot.preferences?.seriesMode).toBe('heikin-ashi');
    expect(reloaded.snapshot.preferences?.timeframe).toBe('1D');
    expect(reloaded.snapshot.preferences?.magnetEnabled).toBe(true);
    expect(reloaded.snapshot.preferences?.activeIndicators).toHaveLength(2);

    // Drawings remain strictly scoped by symbol across all timeframes
    const btcDrawings = await client2.getDrawings('BTCUSDT');
    const goldDrawings = await client2.getDrawings('GOLD');
    expect(btcDrawings).toHaveLength(1);
    expect(btcDrawings[0]?.id).toBe('draw-btc-trend');
    expect(goldDrawings).toHaveLength(1);
    expect(goldDrawings[0]?.anchors).toHaveLength(3);

    // Watchlist & UserScripts survived
    const wl = await client2.getWatchlist();
    expect(wl.map((i) => i.symbol)).toContain('ETHUSDT');
    const scripts = await client2.getUserScripts();
    expect(scripts.some((s) => s.id === 'script-ema-9-21')).toBe(true);

    // Export / Import JSON roundtrip into an isolated third store
    const exportedJson = await client2.exportJson();
    const client3 = new SyncClient({
      store: new IndexedDbStore('session-3-import'),
      autoSync: false,
    });
    const imported = await client3.importJson(exportedJson);
    expect(imported.drawings).toHaveLength(2);
    expect(imported.userScripts).toHaveLength(1);
    expect(imported.preferences?.priceScaleMode).toBe('logarithmic');
  });

  it('evaluates live price & UserScript alerts and persists triggered events', async () => {
    const client = new SyncClient({
      store: new IndexedDbStore('alerts-test'),
      autoSync: false,
    });

    const script = createDefaultUserScriptTemplate('custom-ema-alert', 1000);
    await client.saveUserScript(script);

    const priceRule = await client.saveAlert({
      id: 'rule-btc-breakout',
      name: 'BTC > 40000',
      symbol: 'BTCUSDT',
      timeframe: '4h',
      condition: 'price_cross_above',
      targetPrice: 40000,
      enabled: true,
      soundEnabled: true,
      createdAt: 1000,
      updatedAt: 1000,
      deletedAt: null,
    });

    const candles: Candle[] = [
      { time: 1700000000, open: 39200, high: 39800, low: 39100, close: 39700, volume: 10 },
      { time: 1700014400, open: 39700, high: 40500, low: 39600, close: 40350, volume: 15 },
    ];

    const eval1 = evaluateAlertRules({
      rules: [priceRule],
      candles,
      symbol: 'BTCUSDT',
      timeframe: '4h',
      userScripts: [script],
    });
    expect(eval1.events).toHaveLength(1);
    expect(eval1.events[0]!.alertId).toBe('rule-btc-breakout');

    await client.saveAlertEvent(eval1.events[0]!);
    const savedEvents = await client.getAlertEvents();
    expect(savedEvents).toHaveLength(1);
    expect(savedEvents[0]!.price).toBe(40350);
  });
});
