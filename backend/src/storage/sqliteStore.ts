import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  WORKSPACE_SNAPSHOT_VERSION,
  createDefaultBotStrategy,
  createDefaultChartPreferences,
  createDefaultWatchlistItems,
  type AlertRule,
  type AlertTriggerEvent,
  type BinanceCredentialsStatus,
  type BotExecutionLog,
  type BotStrategyConfig,
  type ChartPreferences,
  type DrawingObject,
  type SyncRequest,
  type SyncResponse,
  type UserScript,
  type WatchlistItem,
  type WorkspaceSnapshot,
} from '@candletracker/shared';
import type { BinanceStoredCredentials } from '../bots/binanceExecutor.js';

export interface SqliteStoreOptions {
  dbPath?: string;
  seedDefaults?: boolean;
  personalScriptsPath?: string;
  personalBotsPath?: string;
}

interface ExistingTimestampRow {
  updated_at: number;
  deleted_at: number | null;
}

function shouldApplyLww(
  existing: ExistingTimestampRow | undefined,
  incomingUpdatedAt: number,
  incomingDeletedAt: number | null
): boolean {
  if (!existing) return true;
  if (incomingUpdatedAt > existing.updated_at) return true;
  if (incomingUpdatedAt === existing.updated_at) {
    // Deterministic tie-breaker: soft-delete wins over active at identical timestamp
    return incomingDeletedAt !== null && existing.deleted_at === null;
  }
  return false;
}

function parseJson<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export class SqliteStore {
  private readonly db: DatabaseSync;
  public readonly dbPath: string;

  constructor(options: SqliteStoreOptions = {}) {
    const rawPath =
      options.dbPath ??
      process.env.CANDLETRACKER_DB_PATH ??
      path.resolve(process.cwd(), 'data/candletracker.sqlite');

    if (rawPath === ':memory:') {
      this.dbPath = ':memory:';
    } else {
      this.dbPath = path.resolve(rawPath);
      fs.mkdirSync(path.dirname(this.dbPath), { recursive: true });
      if (
        !options.dbPath &&
        !process.env.CANDLETRACKER_DB_PATH &&
        !fs.existsSync(this.dbPath)
      ) {
        // Silent one-time migration fallback for pre-rebrand databases
        const legacyPath = path.resolve(path.dirname(this.dbPath), 'aries.sqlite');
        if (fs.existsSync(legacyPath)) {
          fs.copyFileSync(legacyPath, this.dbPath);
        }
      }
    }

    this.db = new DatabaseSync(this.dbPath);
    if (this.dbPath !== ':memory:') {
      this.db.exec('PRAGMA journal_mode = WAL;');
      this.db.exec('PRAGMA synchronous = NORMAL;');
      this.db.exec('PRAGMA busy_timeout = 5000;');
    }
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.initSchema();

    if (options.seedDefaults !== false) {
      this.ensureDefaultWatchlist();
      this.ensurePersonalScriptsFromDisk(options.personalScriptsPath);
      this.ensurePersonalBotsFromDisk(options.personalBotsPath);
    }
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS drawings (
        id TEXT PRIMARY KEY,
        symbol TEXT NOT NULL,
        tool TEXT NOT NULL,
        anchors_json TEXT NOT NULL,
        style_json TEXT NOT NULL,
        text TEXT,
        locked INTEGER NOT NULL DEFAULT 0,
        visible INTEGER NOT NULL DEFAULT 1,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        deleted_at INTEGER
      );
      CREATE INDEX IF NOT EXISTS idx_drawings_symbol_deleted
        ON drawings(symbol, deleted_at);
      CREATE INDEX IF NOT EXISTS idx_drawings_updated
        ON drawings(updated_at);

      CREATE TABLE IF NOT EXISTS watchlist (
        id TEXT PRIMARY KEY,
        symbol TEXT NOT NULL,
        display_name TEXT NOT NULL,
        provider TEXT NOT NULL,
        upstream_symbol TEXT NOT NULL,
        category TEXT NOT NULL,
        sort_order INTEGER NOT NULL DEFAULT 0,
        exchange TEXT,
        currency TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        deleted_at INTEGER
      );
      CREATE INDEX IF NOT EXISTS idx_watchlist_order
        ON watchlist(sort_order, deleted_at);

      CREATE TABLE IF NOT EXISTS alerts (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        symbol TEXT NOT NULL,
        timeframe TEXT NOT NULL,
        condition TEXT NOT NULL,
        target_price REAL,
        indicator_id TEXT,
        indicator_params_json TEXT,
        enabled INTEGER NOT NULL DEFAULT 1,
        sound_enabled INTEGER NOT NULL DEFAULT 1,
        webhook_url TEXT,
        last_triggered_at INTEGER,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        deleted_at INTEGER
      );
      CREATE INDEX IF NOT EXISTS idx_alerts_symbol_enabled
        ON alerts(symbol, enabled, deleted_at);

      CREATE TABLE IF NOT EXISTS alert_events (
        id TEXT PRIMARY KEY,
        alert_id TEXT NOT NULL,
        alert_name TEXT NOT NULL,
        symbol TEXT NOT NULL,
        timeframe TEXT NOT NULL,
        condition TEXT NOT NULL,
        message TEXT NOT NULL,
        price REAL NOT NULL,
        candle_time INTEGER NOT NULL,
        triggered_at INTEGER NOT NULL,
        acknowledged INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL,
        deleted_at INTEGER
      );
      CREATE INDEX IF NOT EXISTS idx_alert_events_triggered
        ON alert_events(triggered_at DESC);

      CREATE TABLE IF NOT EXISTS user_scripts (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT,
        pane TEXT NOT NULL,
        code TEXT NOT NULL,
        inputs_json TEXT NOT NULL,
        enabled INTEGER NOT NULL DEFAULT 1,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        deleted_at INTEGER
      );

      CREATE TABLE IF NOT EXISTS preferences (
        id TEXT PRIMARY KEY,
        data_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL,
        deleted_at INTEGER
      );

      CREATE TABLE IF NOT EXISTS bots (
        id TEXT PRIMARY KEY,
        data_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL,
        deleted_at INTEGER
      );

      CREATE TABLE IF NOT EXISTS bot_executions (
        id TEXT PRIMARY KEY,
        bot_id TEXT NOT NULL,
        data_json TEXT NOT NULL,
        executed_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_bot_executions_bot_time
        ON bot_executions(bot_id, executed_at DESC);

      CREATE TABLE IF NOT EXISTS bot_credentials (
        provider TEXT PRIMARY KEY,
        api_key TEXT NOT NULL,
        api_secret TEXT NOT NULL,
        testnet INTEGER NOT NULL DEFAULT 1,
        updated_at INTEGER NOT NULL
      );
    `);
  }

  private ensureDefaultWatchlist(): void {
    const row = this.db
      .prepare('SELECT COUNT(*) AS count FROM watchlist')
      .get() as { count: number } | undefined;
    if ((row?.count ?? 0) === 0) {
      // Seed at epoch 1 so any client edit/delete at real timestamps wins LWW cleanly.
      const defaults = createDefaultWatchlistItems(1);
      for (const item of defaults) {
        this.upsertWatchlistItem(item);
      }
    }

    const prefRow = this.db
      .prepare('SELECT COUNT(*) AS count FROM preferences')
      .get() as { count: number } | undefined;
    if ((prefRow?.count ?? 0) === 0) {
      this.upsertPreferences(createDefaultChartPreferences(1));
    }
  }

  private ensurePersonalScriptsFromDisk(explicitPath?: string): void {
    if (!explicitPath && process.env.CANDLETRACKER_DISABLE_PERSONAL_SEED === '1') {
      return;
    }

    const candidates: string[] = [];
    if (explicitPath) {
      candidates.push(path.resolve(explicitPath));
    } else {
      if (this.dbPath !== ':memory:') {
        candidates.push(path.resolve(path.dirname(this.dbPath), 'personal-scripts.json'));
        candidates.push(
          path.resolve(path.dirname(path.dirname(this.dbPath)), 'personal-scripts.json')
        );
      }
      const inTmpDir =
        this.dbPath !== ':memory:' && this.dbPath.startsWith(os.tmpdir());
      if (!inTmpDir) {
        candidates.push(path.resolve(process.cwd(), 'personal/scripts.json'));
        candidates.push(path.resolve(process.cwd(), '../personal/scripts.json'));
      }
    }

    const filePath = candidates.find((p) => fs.existsSync(p));
    if (!filePath) return;

    try {
      const raw = fs.readFileSync(filePath, 'utf8');
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) return;

      for (const item of parsed) {
        if (!item || typeof item !== 'object') continue;
        const script = item as UserScript;
        if (typeof script.id !== 'string' || typeof script.code !== 'string') continue;

        // Only insert when never seen before (including tombstones), preserving user edits/deletions
        const existing = this.db
          .prepare('SELECT id FROM user_scripts WHERE id = ?')
          .get(script.id) as { id: string } | undefined;
        if (!existing) {
          this.upsertUserScript({
            ...script,
            createdAt: script.createdAt || 1,
            updatedAt: script.updatedAt || 1,
            deletedAt: null,
          });
        }
      }
    } catch {
      // Ignore malformed optional personal scripts bundle
    }
  }

  private ensurePersonalBotsFromDisk(explicitPath?: string): void {
    if (!explicitPath && process.env.CANDLETRACKER_DISABLE_PERSONAL_SEED === '1') {
      return;
    }

    const candidates: string[] = [];
    if (explicitPath) {
      candidates.push(path.resolve(explicitPath));
    } else {
      if (this.dbPath !== ':memory:') {
        candidates.push(path.resolve(path.dirname(this.dbPath), 'personal-bots.json'));
        candidates.push(
          path.resolve(path.dirname(path.dirname(this.dbPath)), 'personal-bots.json')
        );
      }
      const inTmpDir =
        this.dbPath !== ':memory:' && this.dbPath.startsWith(os.tmpdir());
      if (!inTmpDir) {
        candidates.push(path.resolve(process.cwd(), 'personal/bots.json'));
        candidates.push(path.resolve(process.cwd(), '../personal/bots.json'));
      }
    }

    const filePath = candidates.find((p) => fs.existsSync(p));
    if (!filePath) return;

    try {
      const raw = fs.readFileSync(filePath, 'utf8');
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) return;

      for (const item of parsed) {
        if (!item || typeof item !== 'object') continue;
        const partial = item as Partial<BotStrategyConfig>;
        if (typeof partial.id !== 'string' || typeof partial.name !== 'string') continue;

        const existing = this.db
          .prepare('SELECT id FROM bots WHERE id = ?')
          .get(partial.id) as { id: string } | undefined;
        if (!existing) {
          this.upsertBot(
            createDefaultBotStrategy({
              ...partial,
              createdAt: partial.createdAt || 1,
              updatedAt: partial.updatedAt || 1,
              deletedAt: null,
            })
          );
        }
      }
    } catch {
      // Ignore malformed optional personal bots bundle
    }
  }

  public isReady(): boolean {
    try {
      const row = this.db.prepare('SELECT 1 AS ok').get() as { ok: number } | undefined;
      return row?.ok === 1;
    } catch {
      return false;
    }
  }

  public close(): void {
    this.db.close();
  }

  private runInTransaction<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  // -------------------- Drawings --------------------

  public listDrawings(symbol?: string, includeDeleted = false): DrawingObject[] {
    const clauses: string[] = [];
    const params: Array<string | number> = [];

    if (symbol) {
      clauses.push('symbol = ?');
      params.push(symbol);
    }
    if (!includeDeleted) {
      clauses.push('deleted_at IS NULL');
    }

    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = this.db
      .prepare(
        `SELECT id, symbol, tool, anchors_json, style_json, text, locked, visible, created_at, updated_at, deleted_at
         FROM drawings ${where} ORDER BY created_at ASC, id ASC`
      )
      .all(...params) as Array<{
      id: string;
      symbol: string;
      tool: DrawingObject['tool'];
      anchors_json: string;
      style_json: string;
      text: string | null;
      locked: number;
      visible: number;
      created_at: number;
      updated_at: number;
      deleted_at: number | null;
    }>;

    return rows.map((row) => ({
      id: row.id,
      symbol: row.symbol,
      tool: row.tool,
      anchors: parseJson(row.anchors_json, []),
      style: parseJson(row.style_json, {
        color: '#2962FF',
        lineWidth: 2,
        lineStyle: 'solid',
      }),
      ...(row.text !== null ? { text: row.text } : {}),
      locked: row.locked === 1,
      visible: row.visible === 1,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      deletedAt: row.deleted_at,
    }));
  }

  public upsertDrawing(drawing: DrawingObject): DrawingObject {
    const existing = this.db
      .prepare('SELECT updated_at, deleted_at FROM drawings WHERE id = ?')
      .get(drawing.id) as ExistingTimestampRow | undefined;

    const deletedAt = drawing.deletedAt ?? null;
    if (!shouldApplyLww(existing, drawing.updatedAt, deletedAt)) {
      const winner = this.getDrawingById(drawing.id);
      return winner ?? drawing;
    }

    this.db
      .prepare(
        `INSERT INTO drawings (
          id, symbol, tool, anchors_json, style_json, text, locked, visible, created_at, updated_at, deleted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          symbol = excluded.symbol,
          tool = excluded.tool,
          anchors_json = excluded.anchors_json,
          style_json = excluded.style_json,
          text = excluded.text,
          locked = excluded.locked,
          visible = excluded.visible,
          created_at = excluded.created_at,
          updated_at = excluded.updated_at,
          deleted_at = excluded.deleted_at`
      )
      .run(
        drawing.id,
        drawing.symbol,
        drawing.tool,
        JSON.stringify(drawing.anchors),
        JSON.stringify(drawing.style),
        drawing.text ?? null,
        drawing.locked ? 1 : 0,
        drawing.visible === false ? 0 : 1,
        drawing.createdAt,
        drawing.updatedAt,
        deletedAt
      );

    return this.getDrawingById(drawing.id) ?? drawing;
  }

  public getDrawingById(id: string): DrawingObject | null {
    const row = this.db
      .prepare(
        `SELECT id, symbol, tool, anchors_json, style_json, text, locked, visible, created_at, updated_at, deleted_at
         FROM drawings WHERE id = ?`
      )
      .get(id) as
      | {
          id: string;
          symbol: string;
          tool: DrawingObject['tool'];
          anchors_json: string;
          style_json: string;
          text: string | null;
          locked: number;
          visible: number;
          created_at: number;
          updated_at: number;
          deleted_at: number | null;
        }
      | undefined;

    if (!row) return null;
    return {
      id: row.id,
      symbol: row.symbol,
      tool: row.tool,
      anchors: parseJson(row.anchors_json, []),
      style: parseJson(row.style_json, {
        color: '#2962FF',
        lineWidth: 2,
        lineStyle: 'solid',
      }),
      ...(row.text !== null ? { text: row.text } : {}),
      locked: row.locked === 1,
      visible: row.visible === 1,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      deletedAt: row.deleted_at,
    };
  }

  public softDeleteDrawing(id: string, deletedAt = Date.now()): boolean {
    const existing = this.db
      .prepare('SELECT updated_at FROM drawings WHERE id = ?')
      .get(id) as { updated_at: number } | undefined;
    if (!existing) return false;
    const ts = Math.max(existing.updated_at + 1, deletedAt);
    this.db
      .prepare('UPDATE drawings SET deleted_at = ?, updated_at = ? WHERE id = ?')
      .run(ts, ts, id);
    return true;
  }

  // -------------------- Watchlist --------------------

  public listWatchlist(includeDeleted = false): WatchlistItem[] {
    const where = includeDeleted ? '' : 'WHERE deleted_at IS NULL';
    const rows = this.db
      .prepare(
        `SELECT id, symbol, display_name, provider, upstream_symbol, category, sort_order, exchange, currency, created_at, updated_at, deleted_at
         FROM watchlist ${where} ORDER BY sort_order ASC, created_at ASC`
      )
      .all() as Array<{
      id: string;
      symbol: string;
      display_name: string;
      provider: WatchlistItem['provider'];
      upstream_symbol: string;
      category: WatchlistItem['category'];
      sort_order: number;
      exchange: string | null;
      currency: string | null;
      created_at: number;
      updated_at: number;
      deleted_at: number | null;
    }>;

    return rows.map((row) => ({
      id: row.id,
      symbol: row.symbol,
      displayName: row.display_name,
      provider: row.provider,
      upstreamSymbol: row.upstream_symbol,
      category: row.category,
      order: row.sort_order,
      ...(row.exchange !== null ? { exchange: row.exchange } : {}),
      ...(row.currency !== null ? { currency: row.currency } : {}),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      deletedAt: row.deleted_at,
    }));
  }

  public upsertWatchlistItem(item: WatchlistItem): WatchlistItem {
    const existing = this.db
      .prepare('SELECT updated_at, deleted_at FROM watchlist WHERE id = ?')
      .get(item.id) as ExistingTimestampRow | undefined;

    const deletedAt = item.deletedAt ?? null;
    if (!shouldApplyLww(existing, item.updatedAt, deletedAt)) {
      return this.getWatchlistItemById(item.id) ?? item;
    }

    this.db
      .prepare(
        `INSERT INTO watchlist (
          id, symbol, display_name, provider, upstream_symbol, category, sort_order, exchange, currency, created_at, updated_at, deleted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          symbol = excluded.symbol,
          display_name = excluded.display_name,
          provider = excluded.provider,
          upstream_symbol = excluded.upstream_symbol,
          category = excluded.category,
          sort_order = excluded.sort_order,
          exchange = excluded.exchange,
          currency = excluded.currency,
          created_at = excluded.created_at,
          updated_at = excluded.updated_at,
          deleted_at = excluded.deleted_at`
      )
      .run(
        item.id,
        item.symbol,
        item.displayName,
        item.provider,
        item.upstreamSymbol,
        item.category,
        item.order,
        item.exchange ?? null,
        item.currency ?? null,
        item.createdAt,
        item.updatedAt,
        deletedAt
      );

    return this.getWatchlistItemById(item.id) ?? item;
  }

  public getWatchlistItemById(id: string): WatchlistItem | null {
    const row = this.db
      .prepare(
        `SELECT id, symbol, display_name, provider, upstream_symbol, category, sort_order, exchange, currency, created_at, updated_at, deleted_at
         FROM watchlist WHERE id = ?`
      )
      .get(id) as
      | {
          id: string;
          symbol: string;
          display_name: string;
          provider: WatchlistItem['provider'];
          upstream_symbol: string;
          category: WatchlistItem['category'];
          sort_order: number;
          exchange: string | null;
          currency: string | null;
          created_at: number;
          updated_at: number;
          deleted_at: number | null;
        }
      | undefined;

    if (!row) return null;
    return {
      id: row.id,
      symbol: row.symbol,
      displayName: row.display_name,
      provider: row.provider,
      upstreamSymbol: row.upstream_symbol,
      category: row.category,
      order: row.sort_order,
      ...(row.exchange !== null ? { exchange: row.exchange } : {}),
      ...(row.currency !== null ? { currency: row.currency } : {}),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      deletedAt: row.deleted_at,
    };
  }

  public softDeleteWatchlistItem(id: string, deletedAt = Date.now()): boolean {
    const existing = this.db
      .prepare('SELECT updated_at FROM watchlist WHERE id = ?')
      .get(id) as { updated_at: number } | undefined;
    if (!existing) return false;
    const ts = Math.max(existing.updated_at + 1, deletedAt);
    this.db
      .prepare('UPDATE watchlist SET deleted_at = ?, updated_at = ? WHERE id = ?')
      .run(ts, ts, id);
    return true;
  }

  // -------------------- Alerts --------------------

  public listAlerts(includeDeleted = false): AlertRule[] {
    const where = includeDeleted ? '' : 'WHERE deleted_at IS NULL';
    const rows = this.db
      .prepare(
        `SELECT id, name, symbol, timeframe, condition, target_price, indicator_id, indicator_params_json, enabled, sound_enabled, webhook_url, last_triggered_at, created_at, updated_at, deleted_at
         FROM alerts ${where} ORDER BY created_at DESC`
      )
      .all() as Array<{
      id: string;
      name: string;
      symbol: string;
      timeframe: AlertRule['timeframe'];
      condition: AlertRule['condition'];
      target_price: number | null;
      indicator_id: string | null;
      indicator_params_json: string | null;
      enabled: number;
      sound_enabled: number;
      webhook_url: string | null;
      last_triggered_at: number | null;
      created_at: number;
      updated_at: number;
      deleted_at: number | null;
    }>;

    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      symbol: row.symbol,
      timeframe: row.timeframe,
      condition: row.condition,
      ...(row.target_price !== null ? { targetPrice: row.target_price } : {}),
      ...(row.indicator_id !== null ? { indicatorId: row.indicator_id } : {}),
      ...(row.indicator_params_json !== null
        ? { indicatorParams: parseJson(row.indicator_params_json, {}) }
        : {}),
      enabled: row.enabled === 1,
      soundEnabled: row.sound_enabled === 1,
      ...(row.webhook_url !== null ? { webhookUrl: row.webhook_url } : {}),
      lastTriggeredAt: row.last_triggered_at,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      deletedAt: row.deleted_at,
    }));
  }

  public upsertAlert(alert: AlertRule): AlertRule {
    const existing = this.db
      .prepare('SELECT updated_at, deleted_at FROM alerts WHERE id = ?')
      .get(alert.id) as ExistingTimestampRow | undefined;

    const deletedAt = alert.deletedAt ?? null;
    if (!shouldApplyLww(existing, alert.updatedAt, deletedAt)) {
      return this.getAlertById(alert.id) ?? alert;
    }

    this.db
      .prepare(
        `INSERT INTO alerts (
          id, name, symbol, timeframe, condition, target_price, indicator_id, indicator_params_json, enabled, sound_enabled, webhook_url, last_triggered_at, created_at, updated_at, deleted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          name = excluded.name,
          symbol = excluded.symbol,
          timeframe = excluded.timeframe,
          condition = excluded.condition,
          target_price = excluded.target_price,
          indicator_id = excluded.indicator_id,
          indicator_params_json = excluded.indicator_params_json,
          enabled = excluded.enabled,
          sound_enabled = excluded.sound_enabled,
          webhook_url = excluded.webhook_url,
          last_triggered_at = excluded.last_triggered_at,
          created_at = excluded.created_at,
          updated_at = excluded.updated_at,
          deleted_at = excluded.deleted_at`
      )
      .run(
        alert.id,
        alert.name,
        alert.symbol,
        alert.timeframe,
        alert.condition,
        alert.targetPrice ?? null,
        alert.indicatorId ?? null,
        alert.indicatorParams ? JSON.stringify(alert.indicatorParams) : null,
        alert.enabled ? 1 : 0,
        alert.soundEnabled ? 1 : 0,
        alert.webhookUrl ?? null,
        alert.lastTriggeredAt ?? null,
        alert.createdAt,
        alert.updatedAt,
        deletedAt
      );

    return this.getAlertById(alert.id) ?? alert;
  }

  public getAlertById(id: string): AlertRule | null {
    const row = this.db
      .prepare(
        `SELECT id, name, symbol, timeframe, condition, target_price, indicator_id, indicator_params_json, enabled, sound_enabled, webhook_url, last_triggered_at, created_at, updated_at, deleted_at
         FROM alerts WHERE id = ?`
      )
      .get(id) as
      | {
          id: string;
          name: string;
          symbol: string;
          timeframe: AlertRule['timeframe'];
          condition: AlertRule['condition'];
          target_price: number | null;
          indicator_id: string | null;
          indicator_params_json: string | null;
          enabled: number;
          sound_enabled: number;
          webhook_url: string | null;
          last_triggered_at: number | null;
          created_at: number;
          updated_at: number;
          deleted_at: number | null;
        }
      | undefined;

    if (!row) return null;
    return {
      id: row.id,
      name: row.name,
      symbol: row.symbol,
      timeframe: row.timeframe,
      condition: row.condition,
      ...(row.target_price !== null ? { targetPrice: row.target_price } : {}),
      ...(row.indicator_id !== null ? { indicatorId: row.indicator_id } : {}),
      ...(row.indicator_params_json !== null
        ? { indicatorParams: parseJson(row.indicator_params_json, {}) }
        : {}),
      enabled: row.enabled === 1,
      soundEnabled: row.sound_enabled === 1,
      ...(row.webhook_url !== null ? { webhookUrl: row.webhook_url } : {}),
      lastTriggeredAt: row.last_triggered_at,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      deletedAt: row.deleted_at,
    };
  }

  public softDeleteAlert(id: string, deletedAt = Date.now()): boolean {
    const existing = this.db
      .prepare('SELECT updated_at FROM alerts WHERE id = ?')
      .get(id) as { updated_at: number } | undefined;
    if (!existing) return false;
    const ts = Math.max(existing.updated_at + 1, deletedAt);
    this.db
      .prepare('UPDATE alerts SET deleted_at = ?, updated_at = ? WHERE id = ?')
      .run(ts, ts, id);
    return true;
  }

  // -------------------- Alert Events --------------------

  public listAlertEvents(includeDeleted = false): AlertTriggerEvent[] {
    const where = includeDeleted ? '' : 'WHERE deleted_at IS NULL';
    const rows = this.db
      .prepare(
        `SELECT id, alert_id, alert_name, symbol, timeframe, condition, message, price, candle_time, triggered_at, acknowledged, updated_at, deleted_at
         FROM alert_events ${where} ORDER BY triggered_at DESC`
      )
      .all() as Array<{
      id: string;
      alert_id: string;
      alert_name: string;
      symbol: string;
      timeframe: AlertTriggerEvent['timeframe'];
      condition: AlertTriggerEvent['condition'];
      message: string;
      price: number;
      candle_time: number;
      triggered_at: number;
      acknowledged: number;
      updated_at: number;
      deleted_at: number | null;
    }>;

    return rows.map((row) => ({
      id: row.id,
      alertId: row.alert_id,
      alertName: row.alert_name,
      symbol: row.symbol,
      timeframe: row.timeframe,
      condition: row.condition,
      message: row.message,
      price: row.price,
      candleTime: row.candle_time,
      triggeredAt: row.triggered_at,
      acknowledged: row.acknowledged === 1,
      updatedAt: row.updated_at,
      deletedAt: row.deleted_at,
    }));
  }

  public upsertAlertEvent(event: AlertTriggerEvent): AlertTriggerEvent {
    const existing = this.db
      .prepare('SELECT updated_at, deleted_at FROM alert_events WHERE id = ?')
      .get(event.id) as ExistingTimestampRow | undefined;

    const deletedAt = event.deletedAt ?? null;
    if (!shouldApplyLww(existing, event.updatedAt, deletedAt)) {
      return this.getAlertEventById(event.id) ?? event;
    }

    this.db
      .prepare(
        `INSERT INTO alert_events (
          id, alert_id, alert_name, symbol, timeframe, condition, message, price, candle_time, triggered_at, acknowledged, updated_at, deleted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          alert_id = excluded.alert_id,
          alert_name = excluded.alert_name,
          symbol = excluded.symbol,
          timeframe = excluded.timeframe,
          condition = excluded.condition,
          message = excluded.message,
          price = excluded.price,
          candle_time = excluded.candle_time,
          triggered_at = excluded.triggered_at,
          acknowledged = excluded.acknowledged,
          updated_at = excluded.updated_at,
          deleted_at = excluded.deleted_at`
      )
      .run(
        event.id,
        event.alertId,
        event.alertName,
        event.symbol,
        event.timeframe,
        event.condition,
        event.message,
        event.price,
        event.candleTime,
        event.triggeredAt,
        event.acknowledged ? 1 : 0,
        event.updatedAt,
        deletedAt
      );

    return this.getAlertEventById(event.id) ?? event;
  }

  public getAlertEventById(id: string): AlertTriggerEvent | null {
    const row = this.db
      .prepare(
        `SELECT id, alert_id, alert_name, symbol, timeframe, condition, message, price, candle_time, triggered_at, acknowledged, updated_at, deleted_at
         FROM alert_events WHERE id = ?`
      )
      .get(id) as
      | {
          id: string;
          alert_id: string;
          alert_name: string;
          symbol: string;
          timeframe: AlertTriggerEvent['timeframe'];
          condition: AlertTriggerEvent['condition'];
          message: string;
          price: number;
          candle_time: number;
          triggered_at: number;
          acknowledged: number;
          updated_at: number;
          deleted_at: number | null;
        }
      | undefined;

    if (!row) return null;
    return {
      id: row.id,
      alertId: row.alert_id,
      alertName: row.alert_name,
      symbol: row.symbol,
      timeframe: row.timeframe,
      condition: row.condition,
      message: row.message,
      price: row.price,
      candleTime: row.candle_time,
      triggeredAt: row.triggered_at,
      acknowledged: row.acknowledged === 1,
      updatedAt: row.updated_at,
      deletedAt: row.deleted_at,
    };
  }

  // -------------------- User Scripts --------------------

  public listUserScripts(includeDeleted = false): UserScript[] {
    const where = includeDeleted ? '' : 'WHERE deleted_at IS NULL';
    const rows = this.db
      .prepare(
        `SELECT id, name, description, pane, code, inputs_json, enabled, created_at, updated_at, deleted_at
         FROM user_scripts ${where} ORDER BY created_at DESC`
      )
      .all() as Array<{
      id: string;
      name: string;
      description: string | null;
      pane: UserScript['pane'];
      code: string;
      inputs_json: string;
      enabled: number;
      created_at: number;
      updated_at: number;
      deleted_at: number | null;
    }>;

    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      ...(row.description !== null ? { description: row.description } : {}),
      pane: row.pane,
      code: row.code,
      inputs: parseJson(row.inputs_json, []),
      enabled: row.enabled === 1,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      deletedAt: row.deleted_at,
    }));
  }

  public upsertUserScript(script: UserScript): UserScript {
    const existing = this.db
      .prepare('SELECT updated_at, deleted_at FROM user_scripts WHERE id = ?')
      .get(script.id) as ExistingTimestampRow | undefined;

    const deletedAt = script.deletedAt ?? null;
    if (!shouldApplyLww(existing, script.updatedAt, deletedAt)) {
      return this.getUserScriptById(script.id) ?? script;
    }

    this.db
      .prepare(
        `INSERT INTO user_scripts (
          id, name, description, pane, code, inputs_json, enabled, created_at, updated_at, deleted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          name = excluded.name,
          description = excluded.description,
          pane = excluded.pane,
          code = excluded.code,
          inputs_json = excluded.inputs_json,
          enabled = excluded.enabled,
          created_at = excluded.created_at,
          updated_at = excluded.updated_at,
          deleted_at = excluded.deleted_at`
      )
      .run(
        script.id,
        script.name,
        script.description ?? null,
        script.pane,
        script.code,
        JSON.stringify(script.inputs),
        script.enabled ? 1 : 0,
        script.createdAt,
        script.updatedAt,
        deletedAt
      );

    return this.getUserScriptById(script.id) ?? script;
  }

  public getUserScriptById(id: string): UserScript | null {
    const row = this.db
      .prepare(
        `SELECT id, name, description, pane, code, inputs_json, enabled, created_at, updated_at, deleted_at
         FROM user_scripts WHERE id = ?`
      )
      .get(id) as
      | {
          id: string;
          name: string;
          description: string | null;
          pane: UserScript['pane'];
          code: string;
          inputs_json: string;
          enabled: number;
          created_at: number;
          updated_at: number;
          deleted_at: number | null;
        }
      | undefined;

    if (!row) return null;
    return {
      id: row.id,
      name: row.name,
      ...(row.description !== null ? { description: row.description } : {}),
      pane: row.pane,
      code: row.code,
      inputs: parseJson(row.inputs_json, []),
      enabled: row.enabled === 1,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      deletedAt: row.deleted_at,
    };
  }

  public softDeleteUserScript(id: string, deletedAt = Date.now()): boolean {
    const existing = this.db
      .prepare('SELECT updated_at FROM user_scripts WHERE id = ?')
      .get(id) as { updated_at: number } | undefined;
    if (!existing) return false;
    const ts = Math.max(existing.updated_at + 1, deletedAt);
    this.db
      .prepare('UPDATE user_scripts SET deleted_at = ?, updated_at = ? WHERE id = ?')
      .run(ts, ts, id);
    return true;
  }

  // -------------------- Preferences --------------------

  public getPreferences(id = 'default'): ChartPreferences | null {
    const row = this.db
      .prepare('SELECT data_json, deleted_at FROM preferences WHERE id = ?')
      .get(id) as { data_json: string; deleted_at: number | null } | undefined;
    if (!row || row.deleted_at !== null) return null;
    return parseJson<ChartPreferences | null>(row.data_json, null);
  }

  public upsertPreferences(prefs: ChartPreferences): ChartPreferences {
    const existing = this.db
      .prepare('SELECT updated_at, deleted_at FROM preferences WHERE id = ?')
      .get(prefs.id) as ExistingTimestampRow | undefined;

    const deletedAt = prefs.deletedAt ?? null;
    if (!shouldApplyLww(existing, prefs.updatedAt, deletedAt)) {
      return this.getPreferences(prefs.id) ?? prefs;
    }

    const normalized: ChartPreferences = {
      ...prefs,
      deletedAt,
    };

    this.db
      .prepare(
        `INSERT INTO preferences (id, data_json, updated_at, deleted_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           data_json = excluded.data_json,
           updated_at = excluded.updated_at,
           deleted_at = excluded.deleted_at`
      )
      .run(
        normalized.id,
        JSON.stringify(normalized),
        normalized.updatedAt,
        deletedAt
      );

    return this.getPreferences(normalized.id) ?? normalized;
  }

  // -------------------- Trading Bots & Executions --------------------

  public listBots(includeDeleted = false): BotStrategyConfig[] {
    const rows = this.db
      .prepare(
        includeDeleted
          ? 'SELECT data_json FROM bots ORDER BY updated_at DESC'
          : 'SELECT data_json FROM bots WHERE deleted_at IS NULL ORDER BY updated_at DESC'
      )
      .all() as Array<{ data_json: string }>;

    const out: BotStrategyConfig[] = [];
    for (const row of rows) {
      const parsed = parseJson<BotStrategyConfig | null>(row.data_json, null);
      if (parsed) out.push(parsed);
    }
    return out;
  }

  public getBot(id: string): BotStrategyConfig | null {
    const row = this.db
      .prepare('SELECT data_json, deleted_at FROM bots WHERE id = ?')
      .get(id) as { data_json: string; deleted_at: number | null } | undefined;
    if (!row || row.deleted_at !== null) return null;
    return parseJson<BotStrategyConfig | null>(row.data_json, null);
  }

  public upsertBot(bot: BotStrategyConfig): BotStrategyConfig {
    const existing = this.db
      .prepare('SELECT updated_at, deleted_at FROM bots WHERE id = ?')
      .get(bot.id) as ExistingTimestampRow | undefined;

    const deletedAt = bot.deletedAt ?? null;
    const nextUpdatedAt = existing
      ? Math.max(bot.updatedAt, existing.updated_at + 1, Date.now())
      : bot.updatedAt || Date.now();

    const normalized: BotStrategyConfig = {
      ...bot,
      updatedAt: nextUpdatedAt,
      deletedAt,
    };

    this.db
      .prepare(
        `INSERT INTO bots (id, data_json, updated_at, deleted_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           data_json = excluded.data_json,
           updated_at = excluded.updated_at,
           deleted_at = excluded.deleted_at`
      )
      .run(
        normalized.id,
        JSON.stringify(normalized),
        normalized.updatedAt,
        deletedAt
      );

    return normalized;
  }

  public softDeleteBot(id: string, deletedAt = Date.now()): boolean {
    const existing = this.db
      .prepare('SELECT updated_at FROM bots WHERE id = ?')
      .get(id) as { updated_at: number } | undefined;
    if (!existing) return false;
    const ts = Math.max(existing.updated_at + 1, deletedAt);
    this.db
      .prepare('UPDATE bots SET deleted_at = ?, updated_at = ? WHERE id = ?')
      .run(ts, ts, id);
    return true;
  }

  public insertBotExecution(log: BotExecutionLog): void {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO bot_executions (id, bot_id, data_json, executed_at)
         VALUES (?, ?, ?, ?)`
      )
      .run(log.id, log.botId, JSON.stringify(log), log.executedAt);
  }

  public listBotExecutions(botId?: string, limit = 150): BotExecutionLog[] {
    const rows = (
      botId
        ? this.db
            .prepare(
              'SELECT data_json FROM bot_executions WHERE bot_id = ? ORDER BY executed_at DESC LIMIT ?'
            )
            .all(botId, limit)
        : this.db
            .prepare(
              'SELECT data_json FROM bot_executions ORDER BY executed_at DESC LIMIT ?'
            )
            .all(limit)
    ) as Array<{ data_json: string }>;

    const out: BotExecutionLog[] = [];
    for (const row of rows) {
      const parsed = parseJson<BotExecutionLog | null>(row.data_json, null);
      if (parsed) out.push(parsed);
    }
    return out;
  }

  // -------------------- Local-only Exchange Credentials --------------------

  public getBinanceCredentials(): BinanceStoredCredentials | null {
    const row = this.db
      .prepare(
        'SELECT api_key, api_secret, testnet, updated_at FROM bot_credentials WHERE provider = ?'
      )
      .get('binance') as
      | { api_key: string; api_secret: string; testnet: number; updated_at: number }
      | undefined;
    if (!row) return null;
    return {
      apiKey: row.api_key,
      apiSecret: row.api_secret,
      testnet: row.testnet === 1,
      updatedAt: row.updated_at,
    };
  }

  public getBinanceCredentialsStatus(): BinanceCredentialsStatus {
    const creds = this.getBinanceCredentials();
    if (!creds) {
      return { configured: false, testnet: true };
    }
    const masked =
      creds.apiKey.length > 8
        ? `${creds.apiKey.slice(0, 4)}••••${creds.apiKey.slice(-4)}`
        : '••••••••';
    return {
      configured: true,
      testnet: creds.testnet,
      apiKeyMasked: masked,
      updatedAt: creds.updatedAt,
    };
  }

  public saveBinanceCredentials(input: {
    apiKey: string;
    apiSecret: string;
    testnet: boolean;
  }): BinanceCredentialsStatus {
    const now = Date.now();
    this.db
      .prepare(
        `INSERT INTO bot_credentials (provider, api_key, api_secret, testnet, updated_at)
         VALUES ('binance', ?, ?, ?, ?)
         ON CONFLICT(provider) DO UPDATE SET
           api_key = excluded.api_key,
           api_secret = excluded.api_secret,
           testnet = excluded.testnet,
           updated_at = excluded.updated_at`
      )
      .run(input.apiKey, input.apiSecret, input.testnet ? 1 : 0, now);
    return this.getBinanceCredentialsStatus();
  }

  public deleteBinanceCredentials(): void {
    this.db.prepare("DELETE FROM bot_credentials WHERE provider = 'binance'").run();
  }

  // -------------------- Snapshot & LWW Sync --------------------

  public getSnapshot(includeDeleted = false): WorkspaceSnapshot {
    return {
      version: WORKSPACE_SNAPSHOT_VERSION,
      exportedAt: Date.now(),
      drawings: this.listDrawings(undefined, includeDeleted),
      watchlist: this.listWatchlist(includeDeleted),
      alerts: this.listAlerts(includeDeleted),
      alertEvents: this.listAlertEvents(includeDeleted),
      userScripts: this.listUserScripts(includeDeleted),
      preferences: this.getPreferences(),
    };
  }

  public sync(payload: SyncRequest): SyncResponse {
    const serverTime = Date.now();
    const snapshot = this.runInTransaction(() => {
      if (payload.drawings) {
        for (const drawing of payload.drawings) {
          this.upsertDrawing(drawing);
        }
      }
      if (payload.watchlist) {
        for (const item of payload.watchlist) {
          this.upsertWatchlistItem(item);
        }
      }
      if (payload.alerts) {
        for (const alert of payload.alerts) {
          this.upsertAlert(alert);
        }
      }
      if (payload.alertEvents) {
        for (const event of payload.alertEvents) {
          this.upsertAlertEvent(event);
        }
      }
      if (payload.userScripts) {
        for (const script of payload.userScripts) {
          this.upsertUserScript(script);
        }
      }
      if (payload.preferences) {
        this.upsertPreferences(payload.preferences);
      }

      // Return tombstones too so multi-device clients learn about deletions via LWW.
      return this.getSnapshot(true);
    });

    return {
      serverTime,
      snapshot,
    };
  }
}
