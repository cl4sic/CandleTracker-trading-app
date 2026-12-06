import {
  computeBreakEvenPrice,
  computeTpSlPrices,
  evaluateFilteredStrategySignals,
  renderWebhookTemplate,
  type AlertTriggerEvent,
  type BotExecutionActionType,
  type BotExecutionLog,
  type BotPaperPosition,
  type BotStrategyConfig,
  type Timeframe,
} from '@candletracker/shared';
import type { MarketService } from '../market/marketService.js';
import type { SqliteStore } from '../storage/sqliteStore.js';
import { BinanceExecutor, type BinanceTestConnectionResult } from './binanceExecutor.js';

export interface BotEngineLogger {
  info?: (obj: unknown, msg?: string) => void;
  warn?: (obj: unknown, msg?: string) => void;
  error?: (obj: unknown, msg?: string) => void;
}

export interface BotEngineOptions {
  store: SqliteStore;
  marketService: MarketService;
  binanceExecutor?: BinanceExecutor;
  pollIntervalMs?: number;
  candleLimit?: number;
  fetchImpl?: typeof fetch;
  logger?: BotEngineLogger;
}

function isValidHttpUrl(rawUrl: string | undefined): rawUrl is string {
  if (!rawUrl || !rawUrl.trim()) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function makeLogId(botId: string, channel: string, candleTime: number): string {
  return `bex-${botId}-${channel}-${candleTime}-${Math.random().toString(36).slice(2, 6)}`;
}

export class BotEngine {
  private readonly store: SqliteStore;
  private readonly marketService: MarketService;
  private readonly binanceExecutor: BinanceExecutor;
  private readonly pollIntervalMs: number;
  private readonly candleLimit: number;
  private readonly fetchImpl: typeof fetch;
  private readonly logger?: BotEngineLogger;
  private timer: ReturnType<typeof setInterval> | null = null;
  private evaluating = false;

  constructor(options: BotEngineOptions) {
    this.store = options.store;
    this.marketService = options.marketService;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.binanceExecutor =
      options.binanceExecutor ?? new BinanceExecutor({ fetchImpl: this.fetchImpl });
    this.pollIntervalMs = Math.max(1000, options.pollIntervalMs ?? 60_000);
    this.candleLimit = Math.max(200, Math.min(options.candleLimit ?? 3000, 10_000));
    this.logger = options.logger;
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

  public async evaluateOnce(now = Date.now()): Promise<BotExecutionLog[]> {
    if (this.evaluating) return [];
    this.evaluating = true;

    try {
      const bots = this.store.listBots(false).filter((b) => b.enabled && b.deletedAt === null);
      if (bots.length === 0) return [];

      const userScripts = this.store.listUserScripts(false);
      const createdLogs: BotExecutionLog[] = [];

      // Group bots by (symbol, timeframe) to fetch candles once per pair
      const grouped = new Map<string, BotStrategyConfig[]>();
      for (const bot of bots) {
        const key = `${bot.symbol.toUpperCase()}::${bot.timeframe}`;
        const list = grouped.get(key);
        if (list) list.push(bot);
        else grouped.set(key, [bot]);
      }

      for (const groupBots of grouped.values()) {
        const first = groupBots[0]!;
        let candles;
        try {
          const marketRes = await this.marketService.getCandles({
            symbol: first.symbol,
            provider: first.provider,
            upstreamSymbol: first.upstreamSymbol,
            timeframe: first.timeframe as Timeframe,
            limit: this.candleLimit,
          });
          candles = marketRes.candles;
        } catch (err) {
          this.logger?.warn?.(
            { err, symbol: first.symbol, timeframe: first.timeframe },
            'BotEngine failed fetching market candles'
          );
          continue;
        }

        if (candles.length < 3) continue;
        // Evaluate latest CONFIRMED closed candle (`candles.length - 2`) to prevent repainting
        const closedIdx = candles.length - 2;
        const closedBar = candles[closedIdx]!;
        const liveBar = candles[candles.length - 1]!;

        for (const bot of groupBots) {
          if (bot.lastEvaluatedCandleTime === closedBar.time) continue;

          const evalRes = evaluateFilteredStrategySignals(
            candles.slice(0, closedIdx + 1),
            bot,
            userScripts
          );

          const sigLong = Boolean(bot.allowLong && evalRes.longSignals[closedIdx]);
          const sigShort = Boolean(bot.allowShort && evalRes.shortSignals[closedIdx]);
          const desiredSide: 'long' | 'short' | null =
            sigLong && !sigShort ? 'long' : sigShort && !sigLong ? 'short' : null;

          let nextPos: BotPaperPosition | null = bot.openPosition ? { ...bot.openPosition } : null;
          const execPrice = liveBar.open > 0 ? liveBar.open : closedBar.close;
          const effLev = bot.tpSlMode === 'roe' ? Math.max(1, bot.leverage) : 1;
          const commRate = Math.max(0, Number(bot.commissionPct) || 0) / 100;
          const slipRate = Math.max(0, Number(bot.slippagePct) || 0) / 100;
          const trailingStopPct = Math.max(0, Number(bot.trailingStopPct ?? 0));
          const breakEvenTriggerPct = Math.max(0, Number(bot.breakEvenTriggerPct ?? 0));
          const partialTpPct = Math.max(0, Number(bot.partialTpPct ?? 0));
          const partialCloseFrac =
            Math.max(5, Math.min(95, Number(bot.partialClosePct ?? 50))) / 100;

          // 1. Check SL / Break-Even / Trailing, Partial TP, Full TP, and BE Arming on closed bar
          if (nextPos) {
            const isLong = nextPos.side === 'long';
            let effectiveSl =
              Number.isFinite(nextPos.slPrice) && nextPos.slPrice > 0 ? nextPos.slPrice : 0;
            let isTrailingSl = false;

            if (trailingStopPct > 0) {
              const trailMove = trailingStopPct / 100 / effLev;
              if (isLong) {
                const peak = Math.max(
                  nextPos.highestSinceEntry ?? nextPos.entryPrice,
                  closedBar.high
                );
                nextPos.highestSinceEntry = peak;
                const trailSl = peak * (1 - trailMove);
                if (effectiveSl === 0 || trailSl > effectiveSl) {
                  effectiveSl = trailSl;
                  isTrailingSl = true;
                }
              } else {
                const trough = Math.min(
                  nextPos.lowestSinceEntry ?? nextPos.entryPrice,
                  closedBar.low
                );
                nextPos.lowestSinceEntry = trough;
                const trailSl = trough * (1 + trailMove);
                if (effectiveSl === 0 || trailSl < effectiveSl) {
                  effectiveSl = trailSl;
                  isTrailingSl = true;
                }
              }
            }

            const hasTp = Number.isFinite(nextPos.tpPrice) && nextPos.tpPrice > 0;
            const slHit =
              effectiveSl > 0 &&
              (isLong ? closedBar.low <= effectiveSl : closedBar.high >= effectiveSl);

            if (slHit) {
              const exitPrice = effectiveSl;
              const pnl = isLong
                ? (exitPrice - nextPos.entryPrice) * nextPos.quantity
                : (nextPos.entryPrice - exitPrice) * nextPos.quantity;
              const pnlPct =
                nextPos.entryPrice > 0
                  ? ((isLong ? exitPrice - nextPos.entryPrice : nextPos.entryPrice - exitPrice) /
                      nextPos.entryPrice) *
                    100
                  : 0;
              const action: BotExecutionActionType = isTrailingSl
                ? 'CLOSE_TRAILING'
                : nextPos.breakEvenActive
                  ? 'CLOSE_BE'
                  : 'CLOSE_SL';
              const reason = isTrailingSl
                ? 'trailing_stop'
                : nextPos.breakEvenActive
                  ? 'break_even'
                  : 'stop_loss';
              const logs = await this.dispatchBotAction(bot, {
                action,
                side: nextPos.side,
                price: exitPrice,
                quantity: nextPos.quantity,
                tpPrice: hasTp ? nextPos.tpPrice : 0,
                slPrice: effectiveSl,
                pnl,
                pnlPct,
                reason,
                candleTime: closedBar.time,
                executedAt: now,
                isClose: true,
              });
              createdLogs.push(...logs);
              nextPos = null;
            } else {
              // Partial TP + automatic Break-Even upgrade on remaining runner
              if (partialTpPct > 0 && !nextPos.partialTaken) {
                const partialPrice = isLong
                  ? nextPos.entryPrice * (1 + partialTpPct / 100 / effLev)
                  : Math.max(1e-9, nextPos.entryPrice * (1 - partialTpPct / 100 / effLev));
                const partialHit = isLong
                  ? closedBar.high >= partialPrice
                  : closedBar.low <= partialPrice;

                if (partialHit) {
                  const partQty = nextPos.quantity * partialCloseFrac;
                  const pnl = isLong
                    ? (partialPrice - nextPos.entryPrice) * partQty
                    : (nextPos.entryPrice - partialPrice) * partQty;
                  const pnlPct =
                    nextPos.entryPrice > 0
                      ? ((isLong
                          ? partialPrice - nextPos.entryPrice
                          : nextPos.entryPrice - partialPrice) /
                          nextPos.entryPrice) *
                        100
                      : 0;
                  nextPos.quantity = Math.max(0, nextPos.quantity - partQty);
                  nextPos.partialTaken = true;
                  const bePrice = computeBreakEvenPrice(
                    nextPos.side,
                    nextPos.entryPrice,
                    commRate,
                    slipRate
                  );
                  if (isLong) {
                    if (nextPos.slPrice <= 0 || bePrice > nextPos.slPrice) {
                      nextPos.slPrice = bePrice;
                      nextPos.breakEvenActive = true;
                    }
                  } else if (nextPos.slPrice <= 0 || bePrice < nextPos.slPrice) {
                    nextPos.slPrice = bePrice;
                    nextPos.breakEvenActive = true;
                  }

                  const logs = await this.dispatchBotAction(bot, {
                    action: 'PARTIAL_TP',
                    side: nextPos.side,
                    price: partialPrice,
                    quantity: partQty,
                    tpPrice: hasTp ? nextPos.tpPrice : 0,
                    slPrice: nextPos.slPrice,
                    pnl,
                    pnlPct,
                    reason: 'partial_tp',
                    candleTime: closedBar.time,
                    executedAt: now,
                    isClose: true,
                  });
                  createdLogs.push(...logs);
                }
              }

              // Full TP check
              const tpHit =
                hasTp &&
                (isLong ? closedBar.high >= nextPos.tpPrice : closedBar.low <= nextPos.tpPrice);
              if (tpHit) {
                const exitPrice = nextPos.tpPrice;
                const pnl = isLong
                  ? (exitPrice - nextPos.entryPrice) * nextPos.quantity
                  : (nextPos.entryPrice - exitPrice) * nextPos.quantity;
                const pnlPct =
                  nextPos.entryPrice > 0
                    ? ((isLong ? exitPrice - nextPos.entryPrice : nextPos.entryPrice - exitPrice) /
                        nextPos.entryPrice) *
                      100
                    : 0;
                const logs = await this.dispatchBotAction(bot, {
                  action: 'CLOSE_TP',
                  side: nextPos.side,
                  price: exitPrice,
                  quantity: nextPos.quantity,
                  tpPrice: nextPos.tpPrice,
                  slPrice: nextPos.slPrice,
                  pnl,
                  pnlPct,
                  reason: 'take_profit',
                  candleTime: closedBar.time,
                  executedAt: now,
                  isClose: true,
                });
                createdLogs.push(...logs);
                nextPos = null;
              } else if (breakEvenTriggerPct > 0 && !nextPos.breakEvenActive) {
                // Arm Break-Even stop for subsequent bars
                const beTrigger = isLong
                  ? nextPos.entryPrice * (1 + breakEvenTriggerPct / 100 / effLev)
                  : Math.max(1e-9, nextPos.entryPrice * (1 - breakEvenTriggerPct / 100 / effLev));
                const reachedBe = isLong
                  ? closedBar.high >= beTrigger
                  : closedBar.low <= beTrigger;
                if (reachedBe) {
                  const bePrice = computeBreakEvenPrice(
                    nextPos.side,
                    nextPos.entryPrice,
                    commRate,
                    slipRate
                  );
                  if (isLong) {
                    if (nextPos.slPrice <= 0 || bePrice > nextPos.slPrice) {
                      nextPos.slPrice = bePrice;
                      nextPos.breakEvenActive = true;
                    }
                  } else if (nextPos.slPrice <= 0 || bePrice < nextPos.slPrice) {
                    nextPos.slPrice = bePrice;
                    nextPos.breakEvenActive = true;
                  }
                }
              }
            }
          }

          // 1b. Check optional custom exit signal (e.g. bearishDiv closes Long, bullishDiv closes Short)
          if (nextPos) {
            const isLong = nextPos.side === 'long';
            const customExitHit = isLong
              ? Boolean(evalRes.longExitSignals[closedIdx])
              : Boolean(evalRes.shortExitSignals[closedIdx]);
            if (customExitHit) {
              const onlyInProfit = bot.exitSignalOnlyInProfit ?? true;
              const inProfit = isLong
                ? execPrice > nextPos.entryPrice
                : execPrice < nextPos.entryPrice;
              if (!onlyInProfit || inProfit) {
                const pnl = isLong
                  ? (execPrice - nextPos.entryPrice) * nextPos.quantity
                  : (nextPos.entryPrice - execPrice) * nextPos.quantity;
                const pnlPct =
                  nextPos.entryPrice > 0
                    ? ((isLong ? execPrice - nextPos.entryPrice : nextPos.entryPrice - execPrice) /
                        nextPos.entryPrice) *
                      100
                    : 0;
                const hasTp = Number.isFinite(nextPos.tpPrice) && nextPos.tpPrice > 0;
                const logs = await this.dispatchBotAction(bot, {
                  action: 'CLOSE_SIGNAL',
                  side: nextPos.side,
                  price: execPrice,
                  quantity: nextPos.quantity,
                  tpPrice: hasTp ? nextPos.tpPrice : 0,
                  slPrice: nextPos.slPrice,
                  pnl,
                  pnlPct,
                  reason: isLong
                    ? bot.longExitSignalKey || 'signal_exit'
                    : bot.shortExitSignalKey || 'signal_exit',
                  candleTime: closedBar.time,
                  executedAt: now,
                  isClose: true,
                });
                createdLogs.push(...logs);
                nextPos = null;
              }
            }
          }

          // 2. Evaluate new signal entry or reversal
          if (desiredSide !== null) {
            const shouldOpen = nextPos === null;
            const shouldReverse =
              nextPos !== null &&
              bot.positionMode === 'reverse_on_opposite' &&
              nextPos.side !== desiredSide;

            if (shouldOpen || shouldReverse) {
              let reversePnl: number | undefined;
              let reversePnlPct: number | undefined;
              if (shouldReverse && nextPos) {
                const wasLong = nextPos.side === 'long';
                reversePnl = wasLong
                  ? (execPrice - nextPos.entryPrice) * nextPos.quantity
                  : (nextPos.entryPrice - execPrice) * nextPos.quantity;
                reversePnlPct =
                  nextPos.entryPrice > 0
                    ? ((wasLong ? execPrice - nextPos.entryPrice : nextPos.entryPrice - execPrice) /
                        nextPos.entryPrice) *
                      100
                    : 0;
              }

              const notional =
                (Math.max(1, bot.initialCapital) *
                  Math.max(1, Math.min(100, bot.positionSizePct))) /
                100 *
                Math.max(1, bot.leverage);
              const quantity = execPrice > 0 ? notional / execPrice : 0;
              const { tpPrice: rawTpPrice, slPrice: rawSlPrice } = computeTpSlPrices(
                desiredSide,
                execPrice,
                bot.takeProfitPct,
                bot.stopLossPct,
                bot.leverage,
                bot.tpSlMode
              );
              const tpPrice = Number.isFinite(rawTpPrice) && rawTpPrice > 0 ? rawTpPrice : 0;
              const slPrice = Number.isFinite(rawSlPrice) && rawSlPrice > 0 ? rawSlPrice : 0;

              const action: BotExecutionActionType = shouldReverse
                ? desiredSide === 'long'
                  ? 'REVERSE_TO_LONG'
                  : 'REVERSE_TO_SHORT'
                : desiredSide === 'long'
                  ? 'OPEN_LONG'
                  : 'OPEN_SHORT';

              const logs = await this.dispatchBotAction(bot, {
                action,
                side: desiredSide,
                price: execPrice,
                quantity,
                tpPrice,
                slPrice,
                pnl: reversePnl,
                pnlPct: reversePnlPct,
                reason: desiredSide === 'long' ? bot.longSignalKey : bot.shortSignalKey,
                candleTime: closedBar.time,
                executedAt: now,
                isClose: false,
              });
              createdLogs.push(...logs);

              nextPos = {
                side: desiredSide,
                entryTime: closedBar.time,
                entryPrice: execPrice,
                quantity,
                tpPrice,
                slPrice,
                highestSinceEntry: execPrice,
                lowestSinceEntry: execPrice,
                breakEvenActive: false,
                partialTaken: false,
              };
            }
          }

          this.store.upsertBot({
            ...bot,
            openPosition: nextPos,
            lastEvaluatedCandleTime: closedBar.time,
            updatedAt: Math.max(now, bot.updatedAt + 1),
          });
        }
      }

      return createdLogs;
    } finally {
      this.evaluating = false;
    }
  }

  public async dispatchBotAction(
    bot: BotStrategyConfig,
    ctx: {
      action: BotExecutionActionType;
      side: 'long' | 'short';
      price: number;
      quantity: number;
      tpPrice: number;
      slPrice: number;
      pnl?: number;
      pnlPct?: number;
      reason: string;
      candleTime: number;
      executedAt: number;
      isClose: boolean;
    }
  ): Promise<BotExecutionLog[]> {
    const logs: BotExecutionLog[] = [];
    const tsIso = new Date(ctx.executedAt).toISOString();

    const record = (log: BotExecutionLog) => {
      this.store.insertBotExecution(log);
      logs.push(log);
    };

    const tpLabel =
      Number.isFinite(ctx.tpPrice) && ctx.tpPrice > 0 ? ctx.tpPrice.toFixed(2) : 'Runner';
    const slLabel =
      Number.isFinite(ctx.slPrice) && ctx.slPrice > 0 ? ctx.slPrice.toFixed(2) : 'None';

    // 1. Paper ledger
    if (bot.paperEnabled) {
      const pnlPart =
        ctx.pnlPct !== undefined ? ` | PnL: ${ctx.pnlPct >= 0 ? '+' : ''}${ctx.pnlPct.toFixed(2)}%` : '';
      record({
        id: makeLogId(bot.id, 'paper', ctx.candleTime),
        botId: bot.id,
        botName: bot.name,
        symbol: bot.symbol,
        timeframe: bot.timeframe,
        action: ctx.action,
        side: ctx.side,
        price: ctx.price,
        quantity: ctx.quantity,
        ...(ctx.pnl !== undefined ? { pnl: ctx.pnl } : {}),
        ...(ctx.pnlPct !== undefined ? { pnlPct: ctx.pnlPct } : {}),
        channel: 'paper',
        status: 'ok',
        detail: `${ctx.action} ${bot.symbol} @ ${ctx.price.toFixed(2)} (TP ${tpLabel} / SL ${slLabel})${pnlPart}`,
        candleTime: ctx.candleTime,
        executedAt: ctx.executedAt,
      });
    }

    // 2. Alert notification (in-app alert event + optional Discord/Telegram webhook)
    if (bot.alertAction.enabled) {
      const msg = `[BOT ${bot.name}] ${ctx.action} ${bot.symbol} (${bot.timeframe}) @ ${ctx.price.toFixed(2)} | TP: ${tpLabel} | SL: ${slLabel}`;
      const alertEvent: AlertTriggerEvent = {
        id: `evt-bot-${bot.id}-${ctx.candleTime}-${ctx.action}`,
        alertId: bot.id,
        alertName: `Bot: ${bot.name}`,
        symbol: bot.symbol,
        timeframe: bot.timeframe,
        condition: ctx.side === 'long' ? 'ml_rsi_long' : 'ml_rsi_short',
        message: msg,
        price: ctx.price,
        candleTime: ctx.candleTime,
        triggeredAt: ctx.executedAt,
        acknowledged: false,
        updatedAt: ctx.executedAt,
        deletedAt: null,
      };
      this.store.upsertAlertEvent(alertEvent);

      let alertDetail = 'In-app alert event created';
      let alertStatus: 'ok' | 'error' = 'ok';
      if (isValidHttpUrl(bot.alertAction.webhookUrl)) {
        try {
          const res = await this.fetchImpl(bot.alertAction.webhookUrl.trim(), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              content: msg,
              text: msg,
              bot: bot.name,
              action: ctx.action,
              symbol: bot.symbol,
              price: ctx.price,
            }),
          });
          if (!res.ok) {
            alertStatus = 'error';
            alertDetail = `Alert saved; notification webhook returned HTTP ${res.status}`;
          } else {
            alertDetail = `Alert saved & notification webhook delivered (HTTP ${res.status})`;
          }
        } catch (err) {
          alertStatus = 'error';
          alertDetail = err instanceof Error ? err.message : 'Notification webhook failed';
        }
      }

      record({
        id: makeLogId(bot.id, 'alert', ctx.candleTime),
        botId: bot.id,
        botName: bot.name,
        symbol: bot.symbol,
        timeframe: bot.timeframe,
        action: ctx.action,
        side: ctx.side,
        price: ctx.price,
        quantity: ctx.quantity,
        channel: 'alert',
        status: alertStatus,
        detail: alertDetail,
        candleTime: ctx.candleTime,
        executedAt: ctx.executedAt,
      });
    }

    // 3. External Trading App Webhook (3Commas / WunderTrading / n8n / Custom)
    if (bot.webhookAction.enabled) {
      if (!isValidHttpUrl(bot.webhookAction.url)) {
        record({
          id: makeLogId(bot.id, 'webhook', ctx.candleTime),
          botId: bot.id,
          botName: bot.name,
          symbol: bot.symbol,
          timeframe: bot.timeframe,
          action: ctx.action,
          side: ctx.side,
          price: ctx.price,
          quantity: ctx.quantity,
          channel: 'webhook',
          status: 'error',
          detail: 'Webhook URL is empty or invalid (must start with http:// or https://)',
          candleTime: ctx.candleTime,
          executedAt: ctx.executedAt,
        });
      } else {
        const rendered = renderWebhookTemplate(bot.webhookAction.payloadTemplate, {
          botName: bot.name,
          action: ctx.action,
          side: ctx.side,
          symbol: bot.symbol,
          timeframe: bot.timeframe,
          price: ctx.price,
          tpPrice: ctx.tpPrice,
          slPrice: ctx.slPrice,
          quantity: ctx.quantity,
          reason: ctx.reason,
          timestamp: tsIso,
        });

        try {
          const res = await this.fetchImpl(bot.webhookAction.url.trim(), {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(bot.webhookAction.headers ?? {}),
            },
            body: rendered,
          });
          record({
            id: makeLogId(bot.id, 'webhook', ctx.candleTime),
            botId: bot.id,
            botName: bot.name,
            symbol: bot.symbol,
            timeframe: bot.timeframe,
            action: ctx.action,
            side: ctx.side,
            price: ctx.price,
            quantity: ctx.quantity,
            channel: 'webhook',
            status: res.ok ? 'ok' : 'error',
            detail: `POST ${bot.webhookAction.url} -> HTTP ${res.status}`,
            candleTime: ctx.candleTime,
            executedAt: ctx.executedAt,
          });
        } catch (err) {
          record({
            id: makeLogId(bot.id, 'webhook', ctx.candleTime),
            botId: bot.id,
            botName: bot.name,
            symbol: bot.symbol,
            timeframe: bot.timeframe,
            action: ctx.action,
            side: ctx.side,
            price: ctx.price,
            quantity: ctx.quantity,
            channel: 'webhook',
            status: 'error',
            detail: err instanceof Error ? err.message : 'Webhook request failed',
            candleTime: ctx.candleTime,
            executedAt: ctx.executedAt,
          });
        }
      }
    }

    // 4. Optional Direct Binance API Execution (Spot / Futures Testnet or Live)
    if (bot.binanceAction.enabled) {
      const creds = this.store.getBinanceCredentials();
      if (!creds) {
        record({
          id: makeLogId(bot.id, 'binance', ctx.candleTime),
          botId: bot.id,
          botName: bot.name,
          symbol: bot.symbol,
          timeframe: bot.timeframe,
          action: ctx.action,
          side: ctx.side,
          price: ctx.price,
          quantity: ctx.quantity,
          channel: 'binance',
          status: 'error',
          detail: 'Binance API credentials not configured locally',
          candleTime: ctx.candleTime,
          executedAt: ctx.executedAt,
        });
      } else {
        const orderSide: 'BUY' | 'SELL' = ctx.isClose
          ? ctx.side === 'long'
            ? 'SELL'
            : 'BUY'
          : ctx.side === 'long'
            ? 'BUY'
            : 'SELL';
        const res = await this.binanceExecutor.executeMarketOrder(
          { ...creds, testnet: bot.binanceAction.testnet },
          bot.binanceAction,
          {
            symbol: bot.upstreamSymbol || bot.symbol,
            side: orderSide,
            price: ctx.price,
            tpPrice: ctx.tpPrice,
            slPrice: ctx.slPrice,
            reduceOnly: ctx.isClose,
          }
        );
        record({
          id: makeLogId(bot.id, 'binance', ctx.candleTime),
          botId: bot.id,
          botName: bot.name,
          symbol: bot.symbol,
          timeframe: bot.timeframe,
          action: ctx.action,
          side: ctx.side,
          price: ctx.price,
          quantity: ctx.quantity,
          channel: 'binance',
          status: res.ok ? 'ok' : 'error',
          detail: res.orderId ? `${res.detail} (orderId=${res.orderId})` : res.detail,
          candleTime: ctx.candleTime,
          executedAt: ctx.executedAt,
        });
      }
    }

    return logs;
  }

  public async testWebhook(bot: BotStrategyConfig): Promise<BotExecutionLog> {
    const now = Date.now();
    const candleTime = Math.floor(now / 1000);
    const samplePrice = 65_000;
    const { tpPrice, slPrice } = computeTpSlPrices(
      'long',
      samplePrice,
      bot.takeProfitPct,
      bot.stopLossPct,
      bot.leverage,
      bot.tpSlMode
    );

    if (!isValidHttpUrl(bot.webhookAction.url)) {
      const log: BotExecutionLog = {
        id: makeLogId(bot.id, 'webhook-test', candleTime),
        botId: bot.id,
        botName: bot.name,
        symbol: bot.symbol,
        timeframe: bot.timeframe,
        action: 'WEBHOOK_TEST',
        side: 'long',
        price: samplePrice,
        quantity: 0.1,
        channel: 'webhook',
        status: 'error',
        detail: 'Webhook URL is empty or invalid (must start with http:// or https://)',
        candleTime,
        executedAt: now,
      };
      this.store.insertBotExecution(log);
      return log;
    }

    const rendered = renderWebhookTemplate(bot.webhookAction.payloadTemplate, {
      botName: bot.name,
      action: 'WEBHOOK_TEST',
      side: 'long',
      symbol: bot.symbol,
      timeframe: bot.timeframe,
      price: samplePrice,
      tpPrice,
      slPrice,
      quantity: 0.1,
      reason: 'manual_test',
      timestamp: new Date(now).toISOString(),
    });

    try {
      const res = await this.fetchImpl(bot.webhookAction.url.trim(), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(bot.webhookAction.headers ?? {}),
        },
        body: rendered,
      });
      const log: BotExecutionLog = {
        id: makeLogId(bot.id, 'webhook-test', candleTime),
        botId: bot.id,
        botName: bot.name,
        symbol: bot.symbol,
        timeframe: bot.timeframe,
        action: 'WEBHOOK_TEST',
        side: 'long',
        price: samplePrice,
        quantity: 0.1,
        channel: 'webhook',
        status: res.ok ? 'ok' : 'error',
        detail: `Webhook test -> HTTP ${res.status}`,
        candleTime,
        executedAt: now,
      };
      this.store.insertBotExecution(log);
      return log;
    } catch (err) {
      const log: BotExecutionLog = {
        id: makeLogId(bot.id, 'webhook-test', candleTime),
        botId: bot.id,
        botName: bot.name,
        symbol: bot.symbol,
        timeframe: bot.timeframe,
        action: 'WEBHOOK_TEST',
        side: 'long',
        price: samplePrice,
        quantity: 0.1,
        channel: 'webhook',
        status: 'error',
        detail: err instanceof Error ? err.message : 'Webhook test failed',
        candleTime,
        executedAt: now,
      };
      this.store.insertBotExecution(log);
      return log;
    }
  }

  public async testBinanceCredentials(
    marketType: 'spot' | 'futures',
    testnetOverride?: boolean
  ): Promise<BinanceTestConnectionResult> {
    const creds = this.store.getBinanceCredentials();
    if (!creds) {
      return {
        ok: false,
        endpoint: '',
        marketType,
        testnet: testnetOverride ?? true,
        message: 'No Binance API credentials saved locally',
      };
    }
    return this.binanceExecutor.testConnection(
      { ...creds, testnet: testnetOverride ?? creds.testnet },
      marketType
    );
  }
}
