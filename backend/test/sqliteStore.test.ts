import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type {
  AlertRule,
  AlertTriggerEvent,
  ChartPreferences,
  DrawingObject,
  UserScript,
  WatchlistItem,
} from '@candletracker/shared';
import { SqliteStore } from '../src/storage/sqliteStore.js';
import { buildServer } from '../src/server.js';

const tempDirs: string[] = [];

function createTempDbPath(filename = 'nested/candletracker.sqlite'): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'candletracker-backend-test-'));
  tempDirs.push(dir);
  return path.join(dir, filename);
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('SqliteStore & LWW Sync', () => {
  it('creates missing parent directories, seeds defaults, and persists across restarts', () => {
    const dbPath = createTempDbPath('deep/dir/candletracker.sqlite');
    const store1 = new SqliteStore({ dbPath });

    expect(store1.isReady()).toBe(true);
    expect(fs.existsSync(dbPath)).toBe(true);

    const seededWatchlist = store1.listWatchlist();
    expect(seededWatchlist.map((w) => w.symbol)).toEqual([
      'BTCUSDT',
      'GOLD',
      'USOIL',
      'SP500',
    ]);

    const drawing: DrawingObject = {
      id: 'draw-1',
      symbol: 'BTCUSDT',
      tool: 'trendline',
      anchors: [
        { time: 1700000000, price: 36000 },
        { time: 1700086400, price: 38500 },
      ],
      style: { color: '#2962FF', lineWidth: 2, lineStyle: 'solid' },
      locked: false,
      visible: true,
      createdAt: 1000,
      updatedAt: 1000,
      deletedAt: null,
    };
    store1.upsertDrawing(drawing);

    const script: UserScript = {
      id: 'script-1',
      name: 'EMA Ribbon Test',
      pane: 'overlay',
      code: 'return { plots: [] };',
      inputs: [{ key: 'len', label: 'Length', type: 'number', defaultValue: 20 }],
      enabled: true,
      createdAt: 1100,
      updatedAt: 1100,
      deletedAt: null,
    };
    store1.upsertUserScript(script);
    store1.close();

    // Reopen same SQLite file
    const store2 = new SqliteStore({ dbPath });
    expect(store2.listDrawings('BTCUSDT')).toHaveLength(1);
    expect(store2.listDrawings('BTCUSDT')[0]?.anchors[1]?.price).toBe(38500);
    expect(store2.listUserScripts()).toHaveLength(1);
    expect(store2.listUserScripts()[0]?.name).toBe('EMA Ribbon Test');
    store2.close();
  });

  it('enforces Last-Write-Wins (LWW) and soft-delete tombstones during sync', () => {
    const dbPath = createTempDbPath('lww.sqlite');
    const store = new SqliteStore({ dbPath, seedDefaults: false });

    const baseDrawing: DrawingObject = {
      id: 'draw-lww',
      symbol: 'GOLD',
      tool: 'hline',
      anchors: [{ time: 1700000000, price: 2000 }],
      style: { color: '#009688', lineWidth: 2, lineStyle: 'dashed' },
      locked: false,
      createdAt: 1000,
      updatedAt: 2000,
      deletedAt: null,
    };

    const alertRule: AlertRule = {
      id: 'alert-1',
      name: 'Gold Break',
      symbol: 'GOLD',
      timeframe: '4h',
      condition: 'price_cross_above',
      targetPrice: 2050,
      enabled: true,
      soundEnabled: true,
      createdAt: 1000,
      updatedAt: 2000,
      deletedAt: null,
    };

    const alertEvent: AlertTriggerEvent = {
      id: 'evt-1',
      alertId: 'alert-1',
      alertName: 'Gold Break',
      symbol: 'GOLD',
      timeframe: '4h',
      condition: 'price_cross_above',
      message: 'GOLD crossed 2050',
      price: 2051.5,
      candleTime: 1700014400,
      triggeredAt: 2100,
      acknowledged: false,
      updatedAt: 2100,
      deletedAt: null,
    };

    const customWatchlistItem: WatchlistItem = {
      id: 'wl-ethusdt',
      symbol: 'ETHUSDT',
      displayName: 'Ethereum / TetherUS',
      provider: 'binance',
      upstreamSymbol: 'ETHUSDT',
      category: 'crypto',
      order: 10,
      createdAt: 1000,
      updatedAt: 2000,
      deletedAt: null,
    };

    const prefs: ChartPreferences = {
      id: 'default',
      activeSymbol: 'GOLD',
      timeframe: '1D',
      seriesMode: 'heikin-ashi',
      priceScaleMode: 'logarithmic',
      magnetEnabled: true,
      drawingsVisible: true,
      watchlistOpen: true,
      soundAlertsEnabled: false,
      activeIndicators: [],
      updatedAt: 2000,
      deletedAt: null,
    };

    store.sync({
      drawings: [baseDrawing],
      alerts: [alertRule],
      alertEvents: [alertEvent],
      watchlist: [customWatchlistItem],
      preferences: prefs,
    });

    // Stale update (updatedAt: 1500 < 2000) MUST NOT overwrite price 2000
    const staleRes = store.sync({
      drawings: [
        {
          ...baseDrawing,
          anchors: [{ time: 1700000000, price: 1900 }],
          updatedAt: 1500,
        },
      ],
      preferences: {
        ...prefs,
        priceScaleMode: 'normal',
        updatedAt: 1500,
      },
    });

    expect(staleRes.snapshot.drawings[0]?.anchors[0]?.price).toBe(2000);
    expect(staleRes.snapshot.preferences?.priceScaleMode).toBe('logarithmic');

    // Newer update (updatedAt: 3000 > 2000) MUST win
    const newerRes = store.sync({
      drawings: [
        {
          ...baseDrawing,
          anchors: [{ time: 1700000000, price: 2125 }],
          updatedAt: 3000,
        },
      ],
    });
    expect(newerRes.snapshot.drawings[0]?.anchors[0]?.price).toBe(2125);

    // Newer soft delete (updatedAt: 4000) creates tombstone in sync snapshot, hidden from active list
    const deleteRes = store.sync({
      drawings: [
        {
          ...baseDrawing,
          anchors: [{ time: 1700000000, price: 2125 }],
          updatedAt: 4000,
          deletedAt: 4000,
        },
      ],
    });

    expect(store.listDrawings('GOLD')).toHaveLength(0);
    expect(deleteRes.snapshot.drawings).toHaveLength(1);
    expect(deleteRes.snapshot.drawings[0]?.deletedAt).toBe(4000);

    // Stale un-delete (updatedAt: 3500 < 4000) MUST NOT resurrect deleted drawing
    store.sync({
      drawings: [
        {
          ...baseDrawing,
          updatedAt: 3500,
          deletedAt: null,
        },
      ],
    });
    expect(store.listDrawings('GOLD')).toHaveLength(0);

    store.close();
  });
});

describe('Fastify API Routes (/api/health & /api/storage)', () => {
  it('serves health check and storage snapshot/sync/CRUD endpoints', async () => {
    const dbPath = createTempDbPath('http.sqlite');
    const app = await buildServer({ dbPath });

    const healthRes = await app.inject({
      method: 'GET',
      url: '/api/health',
    });
    expect(healthRes.statusCode).toBe(200);
    const healthBody = healthRes.json();
    expect(healthBody.status).toBe('ok');
    expect(healthBody.storage).toEqual({ driver: 'sqlite', ready: true });

    const snapRes = await app.inject({
      method: 'GET',
      url: '/api/storage/snapshot',
    });
    expect(snapRes.statusCode).toBe(200);
    const snapBody = snapRes.json();
    expect(snapBody.watchlist).toHaveLength(4);

    const createDrawRes = await app.inject({
      method: 'POST',
      url: '/api/storage/drawings',
      payload: {
        id: 'api-draw-1',
        symbol: 'SP500',
        tool: 'ruler',
        anchors: [
          { time: 1700000000, price: 4500 },
          { time: 1700086400, price: 4600 },
        ],
        style: { color: '#2962FF', lineWidth: 2, lineStyle: 'solid' },
        locked: false,
        createdAt: 5000,
        updatedAt: 5000,
        deletedAt: null,
      },
    });
    expect(createDrawRes.statusCode).toBe(200);

    const listDrawRes = await app.inject({
      method: 'GET',
      url: '/api/storage/drawings?symbol=SP500',
    });
    expect(listDrawRes.statusCode).toBe(200);
    expect(listDrawRes.json()).toHaveLength(1);

    const delRes = await app.inject({
      method: 'DELETE',
      url: '/api/storage/drawings/api-draw-1',
    });
    expect(delRes.statusCode).toBe(200);

    const listAfterDel = await app.inject({
      method: 'GET',
      url: '/api/storage/drawings?symbol=SP500',
    });
    expect(listAfterDel.json()).toHaveLength(0);

    await app.close();
  });

  it('optionally seeds personal scripts from disk without overwriting user deletions', () => {
    const dbPath = createTempDbPath('candletracker.sqlite');
    const personalPath = path.join(path.dirname(dbPath), 'personal-scripts.json');
    fs.writeFileSync(
      personalPath,
      JSON.stringify([
        {
          id: 'personal-sample-1',
          name: 'Personal Sample',
          pane: 'separate',
          code: 'export function compute(ctx) { return { pane: "separate", plots: [] }; }',
          inputs: [],
          enabled: true,
          createdAt: 10,
          updatedAt: 10,
          deletedAt: null,
        },
      ]),
      'utf8'
    );

    const store1 = new SqliteStore({ dbPath, personalScriptsPath: personalPath });
    expect(store1.listUserScripts().map((s) => s.id)).toContain('personal-sample-1');

    // User deletes it -> reopen must NOT resurrect deleted personal script
    store1.softDeleteUserScript('personal-sample-1');
    store1.close();

    const store2 = new SqliteStore({ dbPath, personalScriptsPath: personalPath });
    expect(store2.listUserScripts()).toHaveLength(0);
    store2.close();
  });
});
