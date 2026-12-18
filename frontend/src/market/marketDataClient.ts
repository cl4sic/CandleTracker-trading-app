import {
  resolveAssetDescriptor,
  sanitizeCandles,
  type Asset,
  type Candle,
  type MarketCandlesResponse,
  type MarketWsClientMessage,
  type MarketWsServerMessage,
  type SymbolSearchResult,
  type Timeframe,
} from '@candletracker/shared';
import {
  BinanceWsClient,
  computeReconnectDelayMs,
  type WsLike,
} from './binanceWsClient.js';

export interface MarketDataClientOptions {
  apiBaseUrl?: string;
  wsBaseUrl?: string;
  fetchImpl?: typeof fetch;
  wsFactory?: (url: string) => WsLike & { send(data: string): void };
  yahooPollFallbackMs?: number;
  maxDirectBinanceWsFailures?: number;
}

export interface LiveCandleCallbackMeta {
  isClosed?: boolean;
  isBackfill?: boolean;
  source: 'binance-ws' | 'backend-ws' | 'polling';
}

export type LiveCandleHandler = (
  candle: Candle,
  meta: LiveCandleCallbackMeta
) => void;

export type FeedConnectionStatus =
  | 'connecting'
  | 'live'
  | 'polling'
  | 'reconnecting'
  | 'offline';

export interface SubscribeLiveOptions {
  seedWeeklyCandles?: readonly Candle[];
  onError?: (error: Error) => void;
  onStatusChange?: (status: FeedConnectionStatus) => void;
  pollIntervalMs?: number;
}

export interface SearchSymbolsOptions {
  limit?: number;
  signal?: AbortSignal;
  cancelPrevious?: boolean;
}

export class MarketRequestError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'MarketRequestError';
    this.status = status;
    this.code = code;
  }
}

function resolveDefaultWsBaseUrl(apiBaseUrl: string): string {
  if (apiBaseUrl) {
    if (apiBaseUrl.startsWith('https://')) {
      return `wss://${apiBaseUrl.slice('https://'.length)}`;
    }
    if (apiBaseUrl.startsWith('http://')) {
      return `ws://${apiBaseUrl.slice('http://'.length)}`;
    }
  }

  if (typeof window !== 'undefined' && window.location?.host) {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}`;
  }

  return 'ws://127.0.0.1:3001';
}

function combineAbortSignals(
  a?: AbortSignal,
  b?: AbortSignal
): { signal: AbortSignal | undefined; cleanup: () => void } {
  if (!a && !b) return { signal: undefined, cleanup: () => undefined };
  if (a && !b) return { signal: a, cleanup: () => undefined };
  if (!a && b) return { signal: b, cleanup: () => undefined };

  const controller = new AbortController();
  const onAbort = () => controller.abort();

  if (a!.aborted || b!.aborted) {
    controller.abort();
    return { signal: controller.signal, cleanup: () => undefined };
  }

  a!.addEventListener('abort', onAbort, { once: true });
  b!.addEventListener('abort', onAbort, { once: true });

  return {
    signal: controller.signal,
    cleanup: () => {
      a!.removeEventListener('abort', onAbort);
      b!.removeEventListener('abort', onAbort);
    },
  };
}

export class MarketDataClient {
  private readonly apiBaseUrl: string;
  private readonly wsBaseUrl: string;
  private readonly fetchImpl: typeof fetch;
  private readonly wsFactory: (url: string) => WsLike & { send(data: string): void };
  private readonly yahooPollFallbackMs: number;
  private readonly maxDirectBinanceWsFailures: number;
  private searchAbortController: AbortController | null = null;

  constructor(options: MarketDataClientOptions = {}) {
    this.apiBaseUrl = (options.apiBaseUrl ?? '').replace(/\/$/, '');
    this.wsBaseUrl = (
      options.wsBaseUrl ?? resolveDefaultWsBaseUrl(this.apiBaseUrl)
    ).replace(/\/$/, '');
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.wsFactory =
      options.wsFactory ??
      ((url: string) =>
        new globalThis.WebSocket(url) as unknown as WsLike & { send(data: string): void });
    this.yahooPollFallbackMs = options.yahooPollFallbackMs ?? 15_000;
    this.maxDirectBinanceWsFailures = options.maxDirectBinanceWsFailures ?? 3;
  }

  async loadHistoricalCandles(
    assetOrSymbol: Asset | string,
    timeframe: Timeframe,
    limit = 3000,
    signal?: AbortSignal
  ): Promise<MarketCandlesResponse> {
    const asset =
      typeof assetOrSymbol === 'string'
        ? resolveAssetDescriptor(assetOrSymbol)
        : assetOrSymbol;

    const params = new URLSearchParams({
      symbol: asset.symbol,
      timeframe,
      limit: String(Math.max(1, Math.min(limit, 3000))),
      provider: asset.provider,
      upstreamSymbol: asset.upstreamSymbol,
    });

    const res = await this.fetchImpl(
      `${this.apiBaseUrl}/api/markets/candles?${params.toString()}`,
      {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal,
      }
    );

    if (!res.ok) {
      let message = `Failed to load candles (${res.status})`;
      let code: string | undefined;
      try {
        const body = (await res.json()) as { error?: string; code?: string };
        if (body.error) message = body.error;
        if (body.code) code = body.code;
      } catch {
        // Ignore parse failure
      }
      throw new MarketRequestError(message, res.status, code);
    }

    const payload = (await res.json()) as MarketCandlesResponse;
    return {
      ...payload,
      candles: sanitizeCandles(payload.candles ?? []),
    };
  }

  async searchSymbols(
    query: string,
    options: SearchSymbolsOptions = {}
  ): Promise<SymbolSearchResult[]> {
    const cancelPrevious = options.cancelPrevious ?? true;
    let internalController: AbortController | undefined;

    if (cancelPrevious) {
      if (this.searchAbortController) {
        this.searchAbortController.abort();
      }
      internalController = new AbortController();
      this.searchAbortController = internalController;
    }

    const { signal, cleanup } = combineAbortSignals(
      internalController?.signal,
      options.signal
    );

    try {
      const params = new URLSearchParams({ q: query });
      if (options.limit !== undefined) {
        params.set('limit', String(options.limit));
      }

      const res = await this.fetchImpl(
        `${this.apiBaseUrl}/api/markets/search?${params.toString()}`,
        {
          method: 'GET',
          headers: { Accept: 'application/json' },
          signal,
        }
      );

      if (!res.ok) {
        let message = `Symbol search failed (${res.status})`;
        let code: string | undefined;
        try {
          const body = (await res.json()) as { error?: string; code?: string };
          if (body.error) message = body.error;
          if (body.code) code = body.code;
        } catch {
          // Ignore parse failure
        }
        throw new MarketRequestError(message, res.status, code);
      }

      return (await res.json()) as SymbolSearchResult[];
    } finally {
      cleanup();
      if (internalController && this.searchAbortController === internalController) {
        this.searchAbortController = null;
      }
    }
  }

  subscribeLiveCandles(
    assetOrSymbol: Asset | string,
    timeframe: Timeframe,
    onCandle: LiveCandleHandler,
    options: SubscribeLiveOptions = {}
  ): () => void {
    const asset =
      typeof assetOrSymbol === 'string'
        ? resolveAssetDescriptor(assetOrSymbol)
        : assetOrSymbol;

    let closed = false;
    let activeCleanup: (() => void) | null = null;

    const startBackendStream = () => {
      if (closed) return;
      activeCleanup = this.subscribeViaBackendWs(asset, timeframe, onCandle, options);
    };

    if (asset.provider === 'binance') {
      options.onStatusChange?.('connecting');
      const binanceClient = new BinanceWsClient({
        symbol: asset.upstreamSymbol,
        timeframe,
        apiBaseUrl: this.apiBaseUrl,
        wsFactory: this.wsFactory,
        fetchImpl: this.fetchImpl,
        seedWeeklyCandles: options.seedWeeklyCandles,
        maxDirectFailuresBeforeFallback: this.maxDirectBinanceWsFailures,
        onCandle: (candle, meta) => {
          if (!closed) {
            onCandle(candle, { ...meta, source: 'binance-ws' });
          }
        },
        onStatusChange: (status) => {
          if (closed) return;
          if (status === 'connected') options.onStatusChange?.('live');
          else if (status === 'connecting') options.onStatusChange?.('connecting');
          else if (status === 'reconnecting') options.onStatusChange?.('reconnecting');
        },
        onError: options.onError,
        onFallbackRequested: () => {
          if (closed) return;
          binanceClient.close();
          startBackendStream();
        },
      });

      binanceClient.start();
      activeCleanup = () => binanceClient.close();
    } else {
      startBackendStream();
    }

    return () => {
      if (closed) return;
      closed = true;
      activeCleanup?.();
      activeCleanup = null;
    };
  }

  private subscribeViaBackendWs(
    asset: Asset,
    timeframe: Timeframe,
    onCandle: LiveCandleHandler,
    options: SubscribeLiveOptions
  ): () => void {
    let closed = false;
    let ws: (WsLike & { send(data: string): void }) | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    let pollAbort: AbortController | null = null;
    let attempts = 0;
    let lastPolledCandleKey = '';

    const stopPolling = () => {
      if (pollTimer !== null) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
      if (pollAbort) {
        pollAbort.abort();
        pollAbort = null;
      }
    };

    const pollOnce = async () => {
      if (closed) return;
      if (pollAbort) pollAbort.abort();
      pollAbort = new AbortController();
      try {
        const response = await this.loadHistoricalCandles(
          asset,
          timeframe,
          3,
          pollAbort.signal
        );
        const latest = response.candles[response.candles.length - 1];
        if (!latest || closed) return;
        const key = `${latest.time}:${latest.open}:${latest.high}:${latest.low}:${latest.close}:${latest.volume}`;
        if (key !== lastPolledCandleKey) {
          lastPolledCandleKey = key;
          onCandle(latest, { source: 'polling' });
        }
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        options.onError?.(
          err instanceof Error ? err : new Error('Backend market poll failed')
        );
      }
    };

    const startPollingFallback = () => {
      if (closed || pollTimer !== null) return;
      options.onStatusChange?.('polling');
      const intervalMs = options.pollIntervalMs ?? this.yahooPollFallbackMs;
      void pollOnce();
      pollTimer = setInterval(() => {
        void pollOnce();
      }, intervalMs);
    };

    const connectWs = () => {
      if (closed) return;
      options.onStatusChange?.(attempts > 0 ? 'reconnecting' : 'connecting');

      try {
        const socket = this.wsFactory(`${this.wsBaseUrl}/ws/markets`);
        ws = socket;
        let opened = false;
        let disconnected = false;

        socket.addEventListener('open', () => {
          if (closed || ws !== socket) return;
          opened = true;
          attempts = 0;
          stopPolling();
          options.onStatusChange?.('live');

          const subMsg: MarketWsClientMessage = {
            type: 'subscribe',
            symbol: asset.symbol,
            upstreamSymbol: asset.upstreamSymbol,
            provider: asset.provider,
            timeframe,
          };
          socket.send(JSON.stringify(subMsg));
        });

        socket.addEventListener('message', (event: unknown) => {
          if (closed || ws !== socket) return;
          try {
            const raw =
              event && typeof event === 'object' && 'data' in event
                ? String((event as { data: unknown }).data)
                : String(event);
            const msg = JSON.parse(raw) as MarketWsServerMessage;
            if (msg.type === 'candle') {
              const [clean] = sanitizeCandles([msg.candle]);
              if (clean) {
                onCandle(clean, {
                  isClosed: msg.isClosed,
                  source: 'backend-ws',
                });
              }
            } else if (msg.type === 'error') {
              options.onError?.(new Error(msg.message));
            }
          } catch {
            // Ignore invalid message
          }
        });

        const onDisconnect = () => {
          if (disconnected || closed || ws !== socket) return;
          disconnected = true;
          ws = null;
          attempts += 1;

          // Keep live updates flowing via REST polling while backend WS reconnects
          startPollingFallback();

          const delay = computeReconnectDelayMs(attempts, 1000, 30_000);
          reconnectTimer = setTimeout(() => {
            reconnectTimer = null;
            connectWs();
          }, opened ? 1000 : delay);
        };

        socket.addEventListener('error', () => {
          onDisconnect();
          try {
            socket.close();
          } catch {
            // Ignore
          }
        });

        socket.addEventListener('close', onDisconnect);
      } catch (err) {
        options.onError?.(
          err instanceof Error ? err : new Error('Failed to open backend WS')
        );
        startPollingFallback();
      }
    };

    connectWs();

    return () => {
      if (closed) return;
      closed = true;
      stopPolling();
      if (reconnectTimer !== null) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      if (ws) {
        try {
          if (ws.readyState === 1) {
            const unsubMsg: MarketWsClientMessage = {
              type: 'unsubscribe',
              symbol: asset.symbol,
              upstreamSymbol: asset.upstreamSymbol,
              provider: asset.provider,
              timeframe,
            };
            ws.send(JSON.stringify(unsubMsg));
          }
          ws.close(1000, 'Unsubscribed');
        } catch {
          // Ignore
        }
        ws = null;
      }
    };
  }
}

export function createDebouncedSymbolSearch(
  client: MarketDataClient,
  delayMs = 280
): {
  search: (query: string, limit?: number) => Promise<SymbolSearchResult[]>;
  cancel: () => void;
} {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pendingReject: ((reason?: unknown) => void) | null = null;

  const cancel = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    if (pendingReject) {
      const err = new Error('Debounced search cancelled');
      err.name = 'AbortError';
      pendingReject(err);
      pendingReject = null;
    }
  };

  const search = (query: string, limit = 20): Promise<SymbolSearchResult[]> => {
    cancel();
    return new Promise((resolve, reject) => {
      pendingReject = reject;
      timer = setTimeout(() => {
        timer = null;
        pendingReject = null;
        client
          .searchSymbols(query, { limit, cancelPrevious: true })
          .then(resolve, reject);
      }, delayMs);
    });
  };

  return { search, cancel };
}

export const defaultMarketDataClient = new MarketDataClient();
