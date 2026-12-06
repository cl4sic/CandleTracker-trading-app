import type { FastifyInstance } from 'fastify';
import {
  isSupportedTimeframe,
  resolveAssetDescriptor,
  type MarketProvider,
  type MarketWsClientMessage,
  type MarketWsServerMessage,
} from '@candletracker/shared';
import { MarketUpstreamError } from '../market/errors.js';
import type { MarketService } from '../market/marketService.js';

interface CandlesQuerystring {
  symbol?: string;
  timeframe?: string;
  limit?: string;
  provider?: string;
  upstreamSymbol?: string;
}

interface SearchQuerystring {
  q?: string;
  limit?: string;
}

function sendWsJson(socket: { send(data: string): void; readyState: number }, msg: MarketWsServerMessage): void {
  if (socket.readyState === 1) {
    socket.send(JSON.stringify(msg));
  }
}

export function registerMarketsRoutes(
  app: FastifyInstance,
  marketService: MarketService
): void {
  app.get<{ Querystring: CandlesQuerystring }>(
    '/api/markets/candles',
    async (request, reply) => {
      const { symbol, timeframe = '4h', limit: rawLimit, provider, upstreamSymbol } =
        request.query;

      if (!symbol || !symbol.trim()) {
        return reply.code(400).send({
          error: 'Query parameter "symbol" is required',
          code: 'INVALID_REQUEST',
        });
      }

      if (!isSupportedTimeframe(timeframe)) {
        return reply.code(400).send({
          error: `Unsupported timeframe "${timeframe}". Expected one of: 15m, 1h, 4h, 1D, 1W, 2W, 1M`,
          code: 'INVALID_REQUEST',
        });
      }

      let resolvedProvider: MarketProvider | undefined;
      if (provider !== undefined && provider !== '') {
        if (provider !== 'binance' && provider !== 'yahoo') {
          return reply.code(400).send({
            error: `Unsupported provider "${provider}". Expected "binance" or "yahoo"`,
            code: 'INVALID_REQUEST',
          });
        }
        resolvedProvider = provider;
      }

      let limit = 3000;
      if (rawLimit !== undefined && rawLimit !== '') {
        const parsed = Number(rawLimit);
        if (!Number.isInteger(parsed) || parsed <= 0) {
          return reply.code(400).send({
            error: 'Query parameter "limit" must be a positive integer',
            code: 'INVALID_REQUEST',
          });
        }
        limit = Math.min(parsed, 10_000);
      }

      try {
        const response = await marketService.getCandles({
          symbol: symbol.trim(),
          timeframe,
          limit,
          provider: resolvedProvider,
          upstreamSymbol: upstreamSymbol?.trim() || undefined,
        });
        return reply.code(200).send(response);
      } catch (err) {
        if (err instanceof MarketUpstreamError) {
          return reply.code(err.statusCode).send({
            error: err.message,
            code: err.code,
            ...(err.provider ? { provider: err.provider } : {}),
          });
        }
        request.log.error({ err }, 'Unhandled error in /api/markets/candles');
        return reply.code(502).send({
          error: 'Failed to fetch market candles from upstream provider',
          code: 'UPSTREAM_UNAVAILABLE',
        });
      }
    }
  );

  app.get<{ Querystring: SearchQuerystring }>(
    '/api/markets/search',
    async (request, reply) => {
      const query = request.query.q ?? '';
      const rawLimit = request.query.limit;
      let limit = 20;

      if (rawLimit !== undefined && rawLimit !== '') {
        const parsed = Number(rawLimit);
        if (!Number.isInteger(parsed) || parsed <= 0) {
          return reply.code(400).send({
            error: 'Query parameter "limit" must be a positive integer',
            code: 'INVALID_REQUEST',
          });
        }
        limit = Math.min(parsed, 50);
      }

      try {
        const { results, degradedProviders } =
          await marketService.searchSymbolsWithMeta(query, limit);
        if (degradedProviders.length > 0) {
          reply.header('X-CandleTracker-Degraded-Providers', degradedProviders.join(','));
        }
        return reply.code(200).send(results);
      } catch (err) {
        if (err instanceof MarketUpstreamError) {
          return reply.code(err.statusCode).send({
            error: err.message,
            code: err.code,
            ...(err.provider ? { provider: err.provider } : {}),
          });
        }
        request.log.error({ err }, 'Unhandled error in /api/markets/search');
        return reply.code(503).send({
          error: 'Market search unavailable',
          code: 'UPSTREAM_UNAVAILABLE',
        });
      }
    }
  );

  app.get('/ws/markets', { websocket: true }, (socket) => {
    const subscriptions = new Map<string, () => void>();

    const cleanupAll = () => {
      for (const unsub of subscriptions.values()) {
        unsub();
      }
      subscriptions.clear();
    };

    socket.on('message', (rawMessage: unknown) => {
      let msg: MarketWsClientMessage;
      try {
        const text = Buffer.isBuffer(rawMessage)
          ? rawMessage.toString('utf8')
          : Array.isArray(rawMessage)
            ? Buffer.concat(rawMessage as Buffer[]).toString('utf8')
            : String(rawMessage);
        msg = JSON.parse(text) as MarketWsClientMessage;
      } catch {
        sendWsJson(socket, {
          type: 'error',
          code: 'INVALID_REQUEST',
          message: 'Invalid JSON payload',
        });
        return;
      }

      if (!msg || typeof msg !== 'object' || !('type' in msg)) {
        sendWsJson(socket, {
          type: 'error',
          code: 'INVALID_REQUEST',
          message: 'Message must contain a valid "type"',
        });
        return;
      }

      if (msg.type === 'ping') {
        sendWsJson(socket, { type: 'pong', timestamp: Date.now() });
        return;
      }

      if (msg.type === 'subscribe') {
        if (!msg.symbol || !msg.symbol.trim() || !isSupportedTimeframe(msg.timeframe)) {
          sendWsJson(socket, {
            type: 'error',
            code: 'INVALID_REQUEST',
            message: 'Subscribe requires valid "symbol" and "timeframe"',
          });
          return;
        }

        const subHandle = marketService.subscribeLive(
          {
            symbol: msg.symbol.trim(),
            timeframe: msg.timeframe,
            provider: msg.provider,
            upstreamSymbol: msg.upstreamSymbol,
          },
          (event) => {
            sendWsJson(socket, event);
          }
        );

        const existingUnsub = subscriptions.get(subHandle.channel);
        if (existingUnsub) {
          existingUnsub();
        }
        subscriptions.set(subHandle.channel, subHandle.unsubscribe);

        sendWsJson(socket, {
          type: 'subscribed',
          channel: subHandle.channel,
          symbol: subHandle.symbol,
          upstreamSymbol: subHandle.upstreamSymbol,
          provider: subHandle.provider,
          timeframe: subHandle.timeframe,
        });
        return;
      }

      if (msg.type === 'unsubscribe') {
        if (!msg.symbol || !isSupportedTimeframe(msg.timeframe)) {
          sendWsJson(socket, {
            type: 'error',
            code: 'INVALID_REQUEST',
            message: 'Unsubscribe requires valid "symbol" and "timeframe"',
          });
          return;
        }
        const asset = resolveAssetDescriptor(
          msg.symbol,
          msg.provider,
          msg.upstreamSymbol
        );
        const channel = marketService.getChannelId(
          asset.provider,
          asset.upstreamSymbol,
          msg.timeframe
        );
        const unsub = subscriptions.get(channel);
        if (unsub) {
          unsub();
          subscriptions.delete(channel);
        }
        sendWsJson(socket, { type: 'unsubscribed', channel });
      }
    });

    socket.on('close', cleanupAll);
    socket.on('error', cleanupAll);
  });
}
