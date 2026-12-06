import {
  WORKSPACE_SNAPSHOT_VERSION,
  type AlertRule,
  type AlertTriggerEvent,
  type ChartPreferences,
  type DrawingObject,
  type StorageAdapter,
  type SyncRequest,
  type SyncResponse,
  type UserScript,
  type WatchlistItem,
  type WorkspaceSnapshot,
} from '@candletracker/shared';
import { IndexedDbStore } from './indexedDbStore';

export interface SyncClientOptions {
  baseUrl?: string;
  store?: IndexedDbStore;
  fetchImpl?: typeof fetch;
  autoSync?: boolean;
}

function getDefaultFetch(): typeof fetch {
  return globalThis.fetch.bind(globalThis);
}

export class SyncClient implements StorageAdapter {
  private readonly baseUrl: string;
  private readonly store: IndexedDbStore;
  private readonly fetchImpl: typeof fetch;
  private readonly autoSync: boolean;
  private syncInFlight: Promise<SyncResponse> | null = null;
  private resyncPending = false;

  constructor(options: SyncClientOptions = {}) {
    this.baseUrl = options.baseUrl ?? '';
    this.store = options.store ?? new IndexedDbStore();
    this.fetchImpl = options.fetchImpl ?? getDefaultFetch();
    this.autoSync = options.autoSync ?? true;
  }

  private triggerBackgroundSync(): void {
    if (!this.autoSync) return;
    void this.syncWithServer().catch(() => undefined);
  }

  // -------------------- Drawings --------------------

  public async getDrawings(symbol?: string): Promise<DrawingObject[]> {
    const all = await this.store.getActive<DrawingObject>('drawings');
    const filtered = symbol ? all.filter((d) => d.symbol === symbol) : all;
    return filtered.sort((a, b) => a.createdAt - b.createdAt);
  }

  public async saveDrawing(drawing: DrawingObject): Promise<DrawingObject> {
    const saved = await this.store.putWithLww('drawings', drawing);
    this.triggerBackgroundSync();
    return saved;
  }

  public async deleteDrawing(id: string): Promise<void> {
    await this.store.softDelete('drawings', id);
    this.triggerBackgroundSync();
  }

  // -------------------- Watchlist --------------------

  public async getWatchlist(): Promise<WatchlistItem[]> {
    const items = await this.store.getActive<WatchlistItem>('watchlist');
    return items.sort((a, b) => a.order - b.order);
  }

  public async saveWatchlistItem(item: WatchlistItem): Promise<WatchlistItem> {
    const saved = await this.store.putWithLww('watchlist', item);
    this.triggerBackgroundSync();
    return saved;
  }

  public async deleteWatchlistItem(id: string): Promise<void> {
    await this.store.softDelete('watchlist', id);
    this.triggerBackgroundSync();
  }

  // -------------------- Alerts --------------------

  public async getAlerts(): Promise<AlertRule[]> {
    const alerts = await this.store.getActive<AlertRule>('alerts');
    return alerts.sort((a, b) => b.createdAt - a.createdAt);
  }

  public async saveAlert(alert: AlertRule): Promise<AlertRule> {
    const saved = await this.store.putWithLww('alerts', alert);
    this.triggerBackgroundSync();
    return saved;
  }

  public async deleteAlert(id: string): Promise<void> {
    await this.store.softDelete('alerts', id);
    this.triggerBackgroundSync();
  }

  // -------------------- Alert Events --------------------

  public async getAlertEvents(): Promise<AlertTriggerEvent[]> {
    const events = await this.store.getActive<AlertTriggerEvent>('alertEvents');
    return events.sort((a, b) => b.triggeredAt - a.triggeredAt);
  }

  public async saveAlertEvent(
    event: AlertTriggerEvent
  ): Promise<AlertTriggerEvent> {
    const saved = await this.store.putWithLww('alertEvents', event);
    this.triggerBackgroundSync();
    return saved;
  }

  // -------------------- User Scripts --------------------

  public async getUserScripts(): Promise<UserScript[]> {
    const scripts = await this.store.getActive<UserScript>('userScripts');
    return scripts.sort((a, b) => b.createdAt - a.createdAt);
  }

  public async saveUserScript(script: UserScript): Promise<UserScript> {
    const saved = await this.store.putWithLww('userScripts', script);
    this.triggerBackgroundSync();
    return saved;
  }

  public async deleteUserScript(id: string): Promise<void> {
    await this.store.softDelete('userScripts', id);
    this.triggerBackgroundSync();
  }

  // -------------------- Preferences --------------------

  public async getPreferences(): Promise<ChartPreferences | null> {
    const prefs = await this.store.getActive<ChartPreferences>('preferences');
    return prefs.find((p) => p.id === 'default') ?? prefs[0] ?? null;
  }

  public async savePreferences(
    prefs: ChartPreferences
  ): Promise<ChartPreferences> {
    const normalized: ChartPreferences = {
      ...prefs,
      id: prefs.id || 'default',
    };
    const saved = await this.store.putWithLww('preferences', normalized);
    this.triggerBackgroundSync();
    return saved;
  }

  // -------------------- Snapshot, Sync & JSON Portability --------------------

  public async getSnapshot(includeDeleted = false): Promise<WorkspaceSnapshot> {
    return this.store.getSnapshot(includeDeleted);
  }

  public async syncWithServer(): Promise<SyncResponse> {
    if (this.syncInFlight) {
      this.resyncPending = true;
      try {
        const firstResult = await this.syncInFlight;
        if (this.resyncPending) {
          this.resyncPending = false;
          return await this.syncWithServer();
        }
        return this.syncInFlight ?? firstResult;
      } catch (err) {
        this.resyncPending = false;
        throw err;
      }
    }

    const task = (async (): Promise<SyncResponse> => {
      const localFull = await this.store.getSnapshot(true);
      const payload: SyncRequest = {
        drawings: localFull.drawings,
        watchlist: localFull.watchlist,
        alerts: localFull.alerts,
        alertEvents: localFull.alertEvents,
        userScripts: localFull.userScripts,
        preferences: localFull.preferences,
      };

      const response = await this.fetchImpl(`${this.baseUrl}/api/storage/sync`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        throw new Error(`Storage sync failed with status ${response.status}`);
      }

      const data = (await response.json()) as SyncResponse;
      await this.store.mergeSnapshot(data.snapshot);
      const activeSnapshot = await this.store.getSnapshot(false);

      return {
        serverTime: data.serverTime,
        snapshot: activeSnapshot,
      };
    })();

    this.syncInFlight = task;
    try {
      return await task;
    } finally {
      this.syncInFlight = null;
    }
  }

  public async exportJson(): Promise<string> {
    const snapshot = await this.store.getSnapshot(false);
    return JSON.stringify(snapshot, null, 2);
  }

  public async importJson(rawJson: string): Promise<WorkspaceSnapshot> {
    const parsed = JSON.parse(rawJson) as Partial<WorkspaceSnapshot>;
    if (!parsed || typeof parsed !== 'object') {
      throw new Error('Invalid CandleTracker workspace JSON format');
    }

    const now = Date.now();
    const bump = <T extends { updatedAt?: number; deletedAt?: number | null }>(
      items: T[] | undefined
    ): T[] =>
      (items ?? []).map((item) => ({
        ...item,
        updatedAt: Math.max(item.updatedAt ?? 0, now),
        deletedAt: item.deletedAt ?? null,
      }));

    const normalized: WorkspaceSnapshot = {
      version: parsed.version ?? WORKSPACE_SNAPSHOT_VERSION,
      exportedAt: parsed.exportedAt ?? now,
      drawings: bump(parsed.drawings),
      watchlist: bump(parsed.watchlist),
      alerts: bump(parsed.alerts),
      alertEvents: bump(parsed.alertEvents),
      userScripts: bump(parsed.userScripts),
      preferences: parsed.preferences
        ? {
            ...parsed.preferences,
            id: parsed.preferences.id || 'default',
            updatedAt: Math.max(parsed.preferences.updatedAt ?? 0, now),
            deletedAt: parsed.preferences.deletedAt ?? null,
          }
        : null,
    };

    await this.store.mergeSnapshot(normalized);
    this.triggerBackgroundSync();
    return this.store.getSnapshot(false);
  }
}

export const defaultSyncClient = new SyncClient();
