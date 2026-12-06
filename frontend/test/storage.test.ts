import { describe, expect, it } from 'vitest';
import type { DrawingObject, SyncResponse } from '@candletracker/shared';
import { IndexedDbStore } from '../src/storage/indexedDbStore';
import { SyncClient } from '../src/storage/syncClient';

describe('IndexedDbStore & SyncClient (memory fallback in test runtime)', () => {
  it('seeds default watchlist, supports LWW updates, and exports/imports JSON', async () => {
    const store = new IndexedDbStore('test-db');
    const client = new SyncClient({ store, autoSync: false });

    const watchlist = await client.getWatchlist();
    expect(watchlist.map((item) => item.symbol)).toEqual([
      'BTCUSDT',
      'GOLD',
      'USOIL',
      'SP500',
    ]);

    const drawing: DrawingObject = {
      id: 'fe-draw-1',
      symbol: 'BTCUSDT',
      tool: 'trendline',
      anchors: [
        { time: 1700000000, price: 42000 },
        { time: 1700086400, price: 44500 },
      ],
      style: { color: '#2962FF', lineWidth: 2, lineStyle: 'solid' },
      locked: false,
      createdAt: 1000,
      updatedAt: 2000,
      deletedAt: null,
    };

    await client.saveDrawing(drawing);
    expect(await client.getDrawings('BTCUSDT')).toHaveLength(1);

    // Stale drawing update must be ignored by LWW
    await client.saveDrawing({
      ...drawing,
      anchors: [{ time: 1700000000, price: 30000 }],
      updatedAt: 1500,
    });
    const afterStale = await client.getDrawings('BTCUSDT');
    expect(afterStale[0]?.anchors[0]?.price).toBe(42000);

    // Export JSON and import into a fresh store
    const exported = await client.exportJson();
    const client2 = new SyncClient({
      store: new IndexedDbStore('test-db-2'),
      autoSync: false,
    });
    const imported = await client2.importJson(exported);
    expect(imported.drawings).toHaveLength(1);
    expect(imported.drawings[0]?.id).toBe('fe-draw-1');
  });

  it('merges server snapshot via /api/storage/sync', async () => {
    const store = new IndexedDbStore('test-sync-db');
    const mockFetch: typeof fetch = async (_input, init) => {
      const reqBody = JSON.parse(String(init?.body ?? '{}'));
      const responsePayload: SyncResponse = {
        serverTime: 9000,
        snapshot: {
          version: 1,
          exportedAt: 9000,
          drawings: [
            ...(reqBody.drawings ?? []),
            {
              id: 'server-draw-1',
              symbol: 'SP500',
              tool: 'hline',
              anchors: [{ time: 1700000000, price: 5000 }],
              style: { color: '#009688', lineWidth: 1, lineStyle: 'dotted' },
              locked: false,
              createdAt: 5000,
              updatedAt: 5000,
              deletedAt: null,
            },
          ],
          watchlist: reqBody.watchlist ?? [],
          alerts: [],
          alertEvents: [],
          userScripts: [],
          preferences: reqBody.preferences ?? null,
        },
      };
      return new Response(JSON.stringify(responsePayload), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    };

    const client = new SyncClient({ store, fetchImpl: mockFetch, autoSync: false });
    const synced = await client.syncWithServer();
    expect(synced.serverTime).toBe(9000);
    expect(await client.getDrawings('SP500')).toHaveLength(1);
  });

  it('queues a follow-up sync when a write triggers while another sync is in flight', async () => {
    const store = new IndexedDbStore('test-coalesce-db');
    let serverCount = 0;
    let releaseFirstSync!: () => void;
    const firstSyncGate = new Promise<void>((resolve) => {
      releaseFirstSync = resolve;
    });

    const mockFetch: typeof fetch = async (_input, init) => {
      serverCount += 1;
      const callIdx = serverCount;
      if (callIdx === 1) {
        await firstSyncGate;
      }
      const reqBody = JSON.parse(String(init?.body ?? '{}'));
      const responsePayload: SyncResponse = {
        serverTime: callIdx * 1000,
        snapshot: {
          version: 1,
          exportedAt: callIdx * 1000,
          drawings: reqBody.drawings ?? [],
          watchlist: reqBody.watchlist ?? [],
          alerts: reqBody.alerts ?? [],
          alertEvents: reqBody.alertEvents ?? [],
          userScripts: reqBody.userScripts ?? [],
          preferences: reqBody.preferences ?? null,
        },
      };
      return new Response(JSON.stringify(responsePayload), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    };

    const client = new SyncClient({ store, fetchImpl: mockFetch, autoSync: true });
    const firstSync = client.syncWithServer();
    await new Promise((r) => setTimeout(r, 10));

    await client.saveDrawing({
      id: 'coalesced-draw-1',
      symbol: 'BTCUSDT',
      tool: 'hline',
      anchors: [{ time: 1700000000, price: 60000 }],
      style: { color: '#2962FF', lineWidth: 2, lineStyle: 'solid' },
      locked: false,
      createdAt: 1000,
      updatedAt: 5000,
      deletedAt: null,
    });

    releaseFirstSync();
    await firstSync;
    await new Promise((r) => setTimeout(r, 20));

    expect(serverCount).toBe(2);
  });
});
