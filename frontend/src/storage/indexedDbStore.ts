import {
  WORKSPACE_SNAPSHOT_VERSION,
  createDefaultChartPreferences,
  createDefaultWatchlistItems,
  type AlertRule,
  type AlertTriggerEvent,
  type ChartPreferences,
  type DrawingObject,
  type UserScript,
  type WatchlistItem,
  type WorkspaceSnapshot,
} from '@candletracker/shared';

export type StoreName =
  | 'drawings'
  | 'watchlist'
  | 'alerts'
  | 'alertEvents'
  | 'userScripts'
  | 'preferences';

const STORE_NAMES: readonly StoreName[] = [
  'drawings',
  'watchlist',
  'alerts',
  'alertEvents',
  'userScripts',
  'preferences',
];

export interface LwwEntity {
  id: string;
  updatedAt: number;
  deletedAt?: number | null;
}

export function shouldApplyLww(
  existing: LwwEntity | undefined,
  incoming: LwwEntity
): boolean {
  if (!existing) return true;
  if (incoming.updatedAt > existing.updatedAt) return true;
  if (incoming.updatedAt === existing.updatedAt) {
    const incomingDeleted = incoming.deletedAt ?? null;
    const existingDeleted = existing.deletedAt ?? null;
    return incomingDeleted !== null && existingDeleted === null;
  }
  return false;
}

export class IndexedDbStore {
  private readonly dbName: string;
  private readonly dbVersion = 1;
  private dbPromise: Promise<IDBDatabase | null> | null = null;
  private memoryFallback = new Map<StoreName, Map<string, LwwEntity>>();
  private seeded = false;

  constructor(dbName = 'candletracker-terminal-db') {
    this.dbName = dbName;
    for (const name of STORE_NAMES) {
      this.memoryFallback.set(name, new Map());
    }
  }

  private async openDb(): Promise<IDBDatabase | null> {
    if (this.dbPromise) return this.dbPromise;

    this.dbPromise = new Promise<IDBDatabase | null>((resolve) => {
      if (typeof globalThis.indexedDB === 'undefined') {
        resolve(null);
        return;
      }

      try {
        const request = globalThis.indexedDB.open(this.dbName, this.dbVersion);

        request.onupgradeneeded = () => {
          const db = request.result;
          for (const storeName of STORE_NAMES) {
            if (!db.objectStoreNames.contains(storeName)) {
              db.createObjectStore(storeName, { keyPath: 'id' });
            }
          }
        };

        request.onsuccess = () => {
          resolve(request.result);
        };

        request.onerror = () => {
          resolve(null);
        };
      } catch {
        resolve(null);
      }
    });

    return this.dbPromise;
  }

  public async ensureSeeded(): Promise<void> {
    if (this.seeded) return;
    this.seeded = true;

    const existingWatchlist = await this.getAllRaw<WatchlistItem>('watchlist');
    if (existingWatchlist.length === 0) {
      await this.mergeRecords('watchlist', createDefaultWatchlistItems(1));
    }

    const existingPrefs = await this.getAllRaw<ChartPreferences>('preferences');
    if (existingPrefs.length === 0) {
      await this.mergeRecords('preferences', [createDefaultChartPreferences(1)]);
    }
  }

  public async getAllRaw<T extends LwwEntity>(storeName: StoreName): Promise<T[]> {
    const db = await this.openDb();
    if (!db) {
      const mem = this.memoryFallback.get(storeName);
      return mem ? (Array.from(mem.values()) as T[]) : [];
    }

    return new Promise<T[]>((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result ?? []) as T[]);
      req.onerror = () => reject(req.error);
    });
  }

  public async getActive<T extends LwwEntity>(storeName: StoreName): Promise<T[]> {
    await this.ensureSeeded();
    const all = await this.getAllRaw<T>(storeName);
    return all.filter((item) => (item.deletedAt ?? null) === null);
  }

  public async putWithLww<T extends LwwEntity>(
    storeName: StoreName,
    record: T
  ): Promise<T> {
    await this.ensureSeeded();
    const [merged] = await this.mergeRecords(storeName, [record]);
    return merged ?? record;
  }

  public async mergeRecords<T extends LwwEntity>(
    storeName: StoreName,
    incomingList: readonly T[]
  ): Promise<T[]> {
    if (incomingList.length === 0) return [];

    const db = await this.openDb();
    if (!db) {
      const mem = this.memoryFallback.get(storeName)!;
      const results: T[] = [];
      for (const incoming of incomingList) {
        const existing = mem.get(incoming.id) as T | undefined;
        if (shouldApplyLww(existing, incoming)) {
          const normalized = {
            ...incoming,
            deletedAt: incoming.deletedAt ?? null,
          };
          mem.set(incoming.id, normalized);
          results.push(normalized);
        } else if (existing) {
          results.push(existing);
        }
      }
      return results;
    }

    return new Promise<T[]>((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      const results: T[] = [];

      for (const incoming of incomingList) {
        const getReq = store.get(incoming.id);
        getReq.onsuccess = () => {
          const existing = getReq.result as T | undefined;
          if (shouldApplyLww(existing, incoming)) {
            const normalized = {
              ...incoming,
              deletedAt: incoming.deletedAt ?? null,
            };
            store.put(normalized);
            results.push(normalized);
          } else if (existing) {
            results.push(existing);
          }
        };
      }

      tx.oncomplete = () => resolve(results);
      tx.onerror = () => reject(tx.error);
    });
  }

  public async softDelete(
    storeName: StoreName,
    id: string,
    deletedAt = Date.now()
  ): Promise<void> {
    await this.ensureSeeded();
    const all = await this.getAllRaw<LwwEntity>(storeName);
    const existing = all.find((item) => item.id === id);
    if (!existing) return;

    const ts = Math.max(existing.updatedAt + 1, deletedAt);
    await this.mergeRecords(storeName, [
      {
        ...existing,
        updatedAt: ts,
        deletedAt: ts,
      },
    ]);
  }

  public async getSnapshot(includeDeleted = false): Promise<WorkspaceSnapshot> {
    await this.ensureSeeded();
    const read = async <T extends LwwEntity>(name: StoreName): Promise<T[]> => {
      const rows = await this.getAllRaw<T>(name);
      return includeDeleted
        ? rows
        : rows.filter((row) => (row.deletedAt ?? null) === null);
    };

    const [drawings, watchlist, alerts, alertEvents, userScripts, prefs] =
      await Promise.all([
        read<DrawingObject>('drawings'),
        read<WatchlistItem>('watchlist'),
        read<AlertRule>('alerts'),
        read<AlertTriggerEvent>('alertEvents'),
        read<UserScript>('userScripts'),
        read<ChartPreferences>('preferences'),
      ]);

    watchlist.sort((a, b) => a.order - b.order);

    return {
      version: WORKSPACE_SNAPSHOT_VERSION,
      exportedAt: Date.now(),
      drawings,
      watchlist,
      alerts,
      alertEvents,
      userScripts,
      preferences: prefs.find((p) => p.id === 'default') ?? prefs[0] ?? null,
    };
  }

  public async mergeSnapshot(snapshot: WorkspaceSnapshot): Promise<void> {
    await this.ensureSeeded();
    await Promise.all([
      this.mergeRecords('drawings', snapshot.drawings ?? []),
      this.mergeRecords('watchlist', snapshot.watchlist ?? []),
      this.mergeRecords('alerts', snapshot.alerts ?? []),
      this.mergeRecords('alertEvents', snapshot.alertEvents ?? []),
      this.mergeRecords('userScripts', snapshot.userScripts ?? []),
      snapshot.preferences
        ? this.mergeRecords('preferences', [snapshot.preferences])
        : Promise.resolve([]),
    ]);
  }
}
