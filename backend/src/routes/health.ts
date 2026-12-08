import type { FastifyInstance } from 'fastify';
import type { HealthResponse } from '@candletracker/shared';
import type { SqliteStore } from '../storage/sqliteStore.js';

export function registerHealthRoutes(
  app: FastifyInstance,
  store: SqliteStore
): void {
  app.get('/api/health', async (_request, reply) => {
    const body: HealthResponse = {
      status: 'ok',
      service: 'candletracker-backend',
      version: '2.0.0',
      timestamp: Date.now(),
      uptimeSeconds: Math.round(process.uptime() * 100) / 100,
      storage: {
        driver: 'sqlite',
        ready: store.isReady(),
      },
    };
    return reply.code(200).send(body);
  });
}
