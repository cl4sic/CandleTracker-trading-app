import type { FastifyInstance } from 'fastify';
import {
  createDefaultBotStrategy,
  type BotBinanceMarketType,
  type BotStrategyConfig,
} from '@candletracker/shared';
import type { SqliteStore } from '../storage/sqliteStore.js';
import type { BotEngine } from '../bots/botEngine.js';

export function registerBotsRoutes(
  app: FastifyInstance,
  store: SqliteStore,
  botEngine: BotEngine
): void {
  app.get('/api/bots', async (_request, reply) => {
    return reply.code(200).send(store.listBots(false));
  });

  app.post<{ Body: Partial<BotStrategyConfig> }>(
    '/api/bots',
    async (request, reply) => {
      const strategy = createDefaultBotStrategy(request.body ?? {});
      const saved = store.upsertBot(strategy);
      return reply.code(201).send(saved);
    }
  );

  app.put<{ Params: { id: string }; Body: BotStrategyConfig }>(
    '/api/bots/:id',
    async (request, reply) => {
      const saved = store.upsertBot({
        ...request.body,
        id: request.params.id,
      });
      return reply.code(200).send(saved);
    }
  );

  app.delete<{ Params: { id: string } }>(
    '/api/bots/:id',
    async (request, reply) => {
      const removed = store.softDeleteBot(request.params.id);
      if (!removed) {
        return reply.code(404).send({ error: 'Bot strategy not found' });
      }
      return reply.code(200).send({ ok: true, id: request.params.id });
    }
  );

  app.get<{ Querystring: { botId?: string; limit?: string } }>(
    '/api/bots/executions',
    async (request, reply) => {
      const limit = Math.max(1, Math.min(500, Number(request.query.limit ?? 150) || 150));
      return reply
        .code(200)
        .send(store.listBotExecutions(request.query.botId, limit));
    }
  );

  app.post<{ Params: { id: string }; Body?: Partial<BotStrategyConfig> }>(
    '/api/bots/:id/test-webhook',
    async (request, reply) => {
      const stored = store.getBot(request.params.id);
      const target = stored
        ? {
            ...stored,
            ...(request.body ?? {}),
            webhookAction: {
              ...stored.webhookAction,
              ...(request.body?.webhookAction ?? {}),
            },
          }
        : createDefaultBotStrategy({ ...(request.body ?? {}), id: request.params.id });
      const log = await botEngine.testWebhook(target);
      return reply.code(200).send(log);
    }
  );

  app.get('/api/bots/credentials/binance', async (_request, reply) => {
    return reply.code(200).send(store.getBinanceCredentialsStatus());
  });

  app.put<{
    Body: { apiKey?: string; apiSecret?: string; testnet?: boolean };
  }>('/api/bots/credentials/binance', async (request, reply) => {
    const apiKey = request.body?.apiKey?.trim() ?? '';
    const apiSecret = request.body?.apiSecret?.trim() ?? '';
    if (!apiKey || !apiSecret) {
      return reply
        .code(400)
        .send({ error: 'Both apiKey and apiSecret are required' });
    }
    const status = store.saveBinanceCredentials({
      apiKey,
      apiSecret,
      testnet: request.body?.testnet ?? true,
    });
    return reply.code(200).send(status);
  });

  app.delete('/api/bots/credentials/binance', async (_request, reply) => {
    store.deleteBinanceCredentials();
    return reply.code(200).send({ ok: true });
  });

  app.post<{ Body?: { marketType?: BotBinanceMarketType; testnet?: boolean } }>(
    '/api/bots/credentials/binance/test',
    async (request, reply) => {
      const marketType = request.body?.marketType === 'futures' ? 'futures' : 'spot';
      const result = await botEngine.testBinanceCredentials(
        marketType,
        request.body?.testnet
      );
      return reply.code(200).send(result);
    }
  );
}
