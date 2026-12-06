import crypto from 'node:crypto';
import type { BotBinanceActionConfig, BotBinanceMarketType } from '@candletracker/shared';

export interface BinanceStoredCredentials {
  apiKey: string;
  apiSecret: string;
  testnet: boolean;
  updatedAt: number;
}

export interface BinanceTestConnectionResult {
  ok: boolean;
  endpoint: string;
  marketType: BotBinanceMarketType;
  testnet: boolean;
  message: string;
  balances?: Array<{ asset: string; free: string }>;
}

export interface BinanceOrderExecutionResult {
  ok: boolean;
  endpoint: string;
  orderId?: string;
  status?: string;
  detail: string;
}

export function resolveBinanceBaseUrl(
  marketType: BotBinanceMarketType,
  testnet: boolean
): string {
  if (marketType === 'futures') {
    return testnet ? 'https://testnet.binancefuture.com' : 'https://fapi.binance.com';
  }
  return testnet ? 'https://testnet.binance.vision' : 'https://api.binance.com';
}

export function signBinanceQuery(query: string, apiSecret: string): string {
  return crypto.createHmac('sha256', apiSecret).update(query).digest('hex');
}

export class BinanceExecutor {
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;

  constructor(options?: { fetchImpl?: typeof fetch; timeoutMs?: number }) {
    this.fetchImpl = options?.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.timeoutMs = options?.timeoutMs ?? 10_000;
  }

  private async signedRequest<T>(
    creds: BinanceStoredCredentials,
    baseUrl: string,
    method: 'GET' | 'POST',
    endpointPath: string,
    params: Record<string, string | number | boolean>
  ): Promise<{ ok: boolean; status: number; data: T | null; rawText: string }> {
    const search = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      search.set(k, String(v));
    }
    search.set('recvWindow', '5000');
    search.set('timestamp', String(Date.now()));
    const queryStr = search.toString();
    const signature = signBinanceQuery(queryStr, creds.apiSecret);
    const fullUrl = `${baseUrl}${endpointPath}?${queryStr}&signature=${signature}`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await this.fetchImpl(fullUrl, {
        method,
        headers: {
          'X-MBX-APIKEY': creds.apiKey,
          Accept: 'application/json',
        },
        signal: controller.signal,
      });
      const rawText = await res.text();
      let data: T | null = null;
      try {
        data = JSON.parse(rawText) as T;
      } catch {
        data = null;
      }
      return { ok: res.ok, status: res.status, data, rawText };
    } finally {
      clearTimeout(timer);
    }
  }

  public async testConnection(
    creds: BinanceStoredCredentials,
    marketType: BotBinanceMarketType
  ): Promise<BinanceTestConnectionResult> {
    const baseUrl = resolveBinanceBaseUrl(marketType, creds.testnet);
    const endpoint = marketType === 'futures' ? '/fapi/v2/account' : '/api/v3/account';

    try {
      const res = await this.signedRequest<{
        balances?: Array<{ asset: string; free: string }>;
        assets?: Array<{ asset: string; availableBalance: string }>;
        msg?: string;
      }>(creds, baseUrl, 'GET', endpoint, {});

      if (!res.ok) {
        return {
          ok: false,
          endpoint: `${baseUrl}${endpoint}`,
          marketType,
          testnet: creds.testnet,
          message: res.data?.msg
            ? `Binance HTTP ${res.status}: ${res.data.msg}`
            : `Binance HTTP ${res.status}: ${res.rawText.slice(0, 180)}`,
        };
      }

      const balances =
        marketType === 'futures'
          ? (res.data?.assets ?? [])
              .filter((a) => Number(a.availableBalance) > 0)
              .slice(0, 6)
              .map((a) => ({ asset: a.asset, free: a.availableBalance }))
          : (res.data?.balances ?? [])
              .filter((b) => Number(b.free) > 0)
              .slice(0, 6)
              .map((b) => ({ asset: b.asset, free: b.free }));

      return {
        ok: true,
        endpoint: `${baseUrl}${endpoint}`,
        marketType,
        testnet: creds.testnet,
        message: `Connected to Binance ${marketType.toUpperCase()} (${creds.testnet ? 'Testnet' : 'LIVE'})`,
        balances,
      };
    } catch (err) {
      return {
        ok: false,
        endpoint: `${baseUrl}${endpoint}`,
        marketType,
        testnet: creds.testnet,
        message: err instanceof Error ? err.message : 'Binance connection error',
      };
    }
  }

  public async executeMarketOrder(
    creds: BinanceStoredCredentials,
    config: BotBinanceActionConfig,
    params: {
      symbol: string;
      side: 'BUY' | 'SELL';
      price: number;
      tpPrice?: number;
      slPrice?: number;
      reduceOnly?: boolean;
    }
  ): Promise<BinanceOrderExecutionResult> {
    const baseUrl = resolveBinanceBaseUrl(config.marketType, config.testnet);
    const cleanSymbol = params.symbol.trim().toUpperCase();

    try {
      if (config.marketType === 'futures') {
        if (config.leverage && config.leverage > 1 && !params.reduceOnly) {
          await this.signedRequest(creds, baseUrl, 'POST', '/fapi/v1/leverage', {
            symbol: cleanSymbol,
            leverage: Math.max(1, Math.min(125, Math.round(config.leverage))),
          });
        }

        const qty =
          config.quantityMode === 'fixed_base'
            ? config.orderAmount
            : params.price > 0
              ? config.orderAmount / params.price
              : 0;
        const formattedQty = Number(qty.toFixed(6));
        if (formattedQty <= 0) {
          return {
            ok: false,
            endpoint: `${baseUrl}/fapi/v1/order`,
            detail: 'Computed order quantity is 0',
          };
        }

        const orderParams: Record<string, string | number | boolean> = {
          symbol: cleanSymbol,
          side: params.side,
          type: 'MARKET',
          quantity: formattedQty,
        };
        if (params.reduceOnly) {
          orderParams.reduceOnly = 'true';
        }

        const res = await this.signedRequest<{
          orderId?: number;
          status?: string;
          msg?: string;
        }>(creds, baseUrl, 'POST', '/fapi/v1/order', orderParams);

        if (!res.ok) {
          return {
            ok: false,
            endpoint: `${baseUrl}/fapi/v1/order`,
            detail: res.data?.msg ?? `HTTP ${res.status}: ${res.rawText.slice(0, 160)}`,
          };
        }

        // Attach TP/SL stop orders on Futures when requested for opening orders
        if (config.attachTpSlOrders && !params.reduceOnly) {
          const exitSide = params.side === 'BUY' ? 'SELL' : 'BUY';
          if (params.tpPrice && Number.isFinite(params.tpPrice) && params.tpPrice > 0) {
            await this.signedRequest(creds, baseUrl, 'POST', '/fapi/v1/order', {
              symbol: cleanSymbol,
              side: exitSide,
              type: 'TAKE_PROFIT_MARKET',
              stopPrice: Number(params.tpPrice.toFixed(2)),
              closePosition: 'true',
            }).catch(() => undefined);
          }
          if (params.slPrice && Number.isFinite(params.slPrice) && params.slPrice > 0) {
            await this.signedRequest(creds, baseUrl, 'POST', '/fapi/v1/order', {
              symbol: cleanSymbol,
              side: exitSide,
              type: 'STOP_MARKET',
              stopPrice: Number(params.slPrice.toFixed(2)),
              closePosition: 'true',
            }).catch(() => undefined);
          }
        }

        return {
          ok: true,
          endpoint: `${baseUrl}/fapi/v1/order`,
          orderId: res.data?.orderId !== undefined ? String(res.data.orderId) : undefined,
          status: res.data?.status ?? 'FILLED',
          detail: `Futures ${params.side} ${formattedQty} ${cleanSymbol} (${config.testnet ? 'Testnet' : 'LIVE'})`,
        };
      }

      // Spot market order
      const spotParams: Record<string, string | number | boolean> = {
        symbol: cleanSymbol,
        side: params.side,
        type: 'MARKET',
      };
      if (config.quantityMode === 'quote_usdt') {
        spotParams.quoteOrderQty = Number(config.orderAmount.toFixed(2));
      } else {
        spotParams.quantity = Number(config.orderAmount.toFixed(6));
      }

      const res = await this.signedRequest<{
        orderId?: number;
        status?: string;
        msg?: string;
      }>(creds, baseUrl, 'POST', '/api/v3/order', spotParams);

      if (!res.ok) {
        return {
          ok: false,
          endpoint: `${baseUrl}/api/v3/order`,
          detail: res.data?.msg ?? `HTTP ${res.status}: ${res.rawText.slice(0, 160)}`,
        };
      }

      return {
        ok: true,
        endpoint: `${baseUrl}/api/v3/order`,
        orderId: res.data?.orderId !== undefined ? String(res.data.orderId) : undefined,
        status: res.data?.status ?? 'FILLED',
        detail: `Spot ${params.side} ${cleanSymbol} (${config.testnet ? 'Testnet' : 'LIVE'})`,
      };
    } catch (err) {
      return {
        ok: false,
        endpoint: baseUrl,
        detail: err instanceof Error ? err.message : 'Binance execution error',
      };
    }
  }
}
