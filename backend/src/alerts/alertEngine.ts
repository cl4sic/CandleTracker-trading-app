import {
  evaluateAlertRules,
  makeAlertDeduplicationKey,
  type AlertRule,
  type AlertTriggerEvent,
  type Timeframe,
} from '@candletracker/shared';
import type { MarketService } from '../market/marketService.js';
import type { SqliteStore } from '../storage/sqliteStore.js';

export interface AlertEngineLogger {
  info?: (obj: unknown, msg?: string) => void;
  warn?: (obj: unknown, msg?: string) => void;
  error?: (obj: unknown, msg?: string) => void;
}

export interface AlertEngineOptions {
  store: SqliteStore;
  marketService: MarketService;
  pollIntervalMs?: number;
  candleLimit?: number;
  fetchImpl?: typeof fetch;
  logger?: AlertEngineLogger;
}

function isValidHttpWebhookUrl(rawUrl: string | undefined): rawUrl is string {
  if (!rawUrl || rawUrl.trim().length === 0) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export class AlertEngine {
  private readonly store: SqliteStore;
  private readonly marketService: MarketService;
  private readonly pollIntervalMs: number;
  private readonly candleLimit: number;
  private readonly fetchImpl: typeof fetch;
  private readonly logger?: AlertEngineLogger;
  private readonly seenKeys = new Set<string>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private evaluating = false;
  private seededHistory = false;

  constructor(options: AlertEngineOptions) {
    this.store = options.store;
    this.marketService = options.marketService;
    this.pollIntervalMs = Math.max(1000, options.pollIntervalMs ?? 60_000);
    this.candleLimit = Math.max(100, Math.min(options.candleLimit ?? 3000, 3000));
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
    this.logger = options.logger;
  }

  private ensureHistorySeeded(): void {
    if (this.seededHistory) return;
    const existingEvents = this.store.listAlertEvents(true);
    for (const ev of existingEvents) {
      this.seenKeys.add(makeAlertDeduplicationKey(ev.alertId, ev.candleTime));
    }
    this.seededHistory = true;
  }

  public isRunning(): boolean {
    return this.timer !== null;
  }

  public start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      void this.evaluateOnce();
    }, this.pollIntervalMs);
    this.timer.unref?.();
  }

  public stop(): void {
    if (!this.timer) return;
    clearInterval(this.timer);
    this.timer = null;
  }

  public async evaluateOnce(now = Date.now()): Promise<AlertTriggerEvent[]> {
    if (this.evaluating) return [];
    this.evaluating = true;

    try {
      this.ensureHistorySeeded();

      const activeRules = this.store
        .listAlerts(false)
        .filter((rule) => rule.enabled && rule.deletedAt === null);

      if (activeRules.length === 0) {
        return [];
      }

      const userScripts = this.store
        .listUserScripts(false)
        .filter((s) => s.enabled && s.deletedAt === null);

      const rulesByChannel = new Map<
        string,
        { symbol: string; timeframe: Timeframe; rules: AlertRule[] }
      >();

      for (const rule of activeRules) {
        const key = `${rule.symbol.trim().toUpperCase()}::${rule.timeframe}`;
        let group = rulesByChannel.get(key);
        if (!group) {
          group = {
            symbol: rule.symbol.trim().toUpperCase(),
            timeframe: rule.timeframe,
            rules: [],
          };
          rulesByChannel.set(key, group);
        }
        group.rules.push(rule);
      }

      const allTriggered: AlertTriggerEvent[] = [];

      for (const group of rulesByChannel.values()) {
        try {
          const marketRes = await this.marketService.getCandles({
            symbol: group.symbol,
            timeframe: group.timeframe,
            limit: this.candleLimit,
          });

          if (marketRes.candles.length === 0) continue;

          const { events, errors, triggeredKeys } = evaluateAlertRules({
            rules: group.rules,
            candles: marketRes.candles,
            symbol: group.symbol,
            timeframe: group.timeframe,
            userScripts,
            alreadyTriggeredKeys: this.seenKeys,
            now,
          });

          for (const err of errors) {
            this.logger?.warn?.(err, 'Alert rule evaluation warning');
          }

          for (const key of triggeredKeys) {
            this.seenKeys.add(key);
          }

          const ruleById = new Map(group.rules.map((r) => [r.id, r]));
          for (const event of events) {
            const savedEvent = this.store.upsertAlertEvent(event);
            allTriggered.push(savedEvent);

            const rule = ruleById.get(event.alertId);
            if (rule) {
              this.store.upsertAlert({
                ...rule,
                lastTriggeredAt: savedEvent.triggeredAt,
                updatedAt: Math.max(rule.updatedAt + 1, savedEvent.triggeredAt),
              });

              if (isValidHttpWebhookUrl(rule.webhookUrl)) {
                void this.sendWebhook(rule.webhookUrl, savedEvent);
              }
            }
          }
        } catch (err) {
          this.logger?.error?.(
            { symbol: group.symbol, timeframe: group.timeframe, err },
            'AlertEngine failed to evaluate symbol channel'
          );
        }
      }

      return allTriggered;
    } finally {
      this.evaluating = false;
    }
  }

  private async sendWebhook(
    webhookUrl: string,
    event: AlertTriggerEvent
  ): Promise<void> {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      try {
        await this.fetchImpl(webhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: event.message,
            content: event.message,
            event,
          }),
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timeout);
      }
    } catch (err) {
      this.logger?.warn?.(
        { alertId: event.alertId, err },
        'Optional alert webhook delivery failed'
      );
    }
  }
}
