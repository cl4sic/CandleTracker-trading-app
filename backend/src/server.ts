import { pathToFileURL } from 'node:url';
import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import websocket from '@fastify/websocket';
import { SqliteStore } from './storage/sqliteStore.js';
import { MarketService } from './market/marketService.js';
import { AlertEngine } from './alerts/alertEngine.js';
import { registerHealthRoutes } from './routes/health.js';
import { registerMarketsRoutes } from './routes/markets.js';
import { registerStorageRoutes } from './routes/storage.js';

export interface BuildServerOptions {
  dbPath?: string;
  logger?: boolean;
  seedDefaults?: boolean;
  marketService?: MarketService;
  startAlertEngine?: boolean;
  alertPollIntervalMs?: number;
}

export type AriesServerInstance = FastifyInstance & {
  store: SqliteStore;
  marketService: MarketService;
  alertEngine: AlertEngine;
};

export async function buildServer(
  options: BuildServerOptions = {}
): Promise<AriesServerInstance> {
  const app = Fastify({
    logger: options.logger ?? false,
  }) as unknown as AriesServerInstance;

  const store = new SqliteStore({
    dbPath: options.dbPath,
    seedDefaults: options.seedDefaults,
  });
  const marketService = options.marketService ?? new MarketService();
  const alertEngine = new AlertEngine({
    store,
    marketService,
    pollIntervalMs: options.alertPollIntervalMs,
    logger: app.log,
  });

  app.store = store;
  app.marketService = marketService;
  app.alertEngine = alertEngine;

  await app.register(cors, {
    origin: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  });
  await app.register(websocket);

  registerHealthRoutes(app, store);
  registerStorageRoutes(app, store);
  registerMarketsRoutes(app, marketService);

  if (options.startAlertEngine === true) {
    alertEngine.start();
  }

  app.addHook('onClose', async () => {
    alertEngine.stop();
    marketService.close();
    store.close();
  });

  return app;
}

const isMainModule =
  typeof process.argv[1] === 'string' &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMainModule) {
  const port = Number(process.env.PORT ?? 3001);
  const host = process.env.HOST ?? '0.0.0.0';

  const app = await buildServer({ logger: true, startAlertEngine: true });

  const shutdown = async (signal: string) => {
    app.log.info({ signal }, 'Shutting down Aries backend');
    await app.close();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));

  try {
    await app.listen({ port, host });
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
}
