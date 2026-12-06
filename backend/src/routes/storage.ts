import type { FastifyInstance } from 'fastify';
import type {
  AlertRule,
  AlertTriggerEvent,
  ChartPreferences,
  DrawingObject,
  SyncRequest,
  UserScript,
  WatchlistItem,
} from '@candletracker/shared';
import type { SqliteStore } from '../storage/sqliteStore.js';

function parseBoolFlag(value: string | undefined): boolean {
  return value === '1' || value === 'true';
}

export function registerStorageRoutes(
  app: FastifyInstance,
  store: SqliteStore
): void {
  // Snapshot & LWW Sync
  app.get<{ Querystring: { includeDeleted?: string } }>(
    '/api/storage/snapshot',
    async (request, reply) => {
      const includeDeleted = parseBoolFlag(request.query.includeDeleted);
      return reply.code(200).send(store.getSnapshot(includeDeleted));
    }
  );

  app.post<{ Body: SyncRequest }>(
    '/api/storage/sync',
    async (request, reply) => {
      const payload = request.body ?? {};
      const result = store.sync(payload);
      return reply.code(200).send(result);
    }
  );

  // Drawings CRUD
  app.get<{ Querystring: { symbol?: string; includeDeleted?: string } }>(
    '/api/storage/drawings',
    async (request, reply) => {
      const includeDeleted = parseBoolFlag(request.query.includeDeleted);
      return reply
        .code(200)
        .send(store.listDrawings(request.query.symbol, includeDeleted));
    }
  );

  app.post<{ Body: DrawingObject }>(
    '/api/storage/drawings',
    async (request, reply) => {
      const saved = store.upsertDrawing(request.body);
      return reply.code(200).send(saved);
    }
  );

  app.put<{ Params: { id: string }; Body: DrawingObject }>(
    '/api/storage/drawings/:id',
    async (request, reply) => {
      const saved = store.upsertDrawing({
        ...request.body,
        id: request.params.id,
      });
      return reply.code(200).send(saved);
    }
  );

  app.delete<{ Params: { id: string } }>(
    '/api/storage/drawings/:id',
    async (request, reply) => {
      const deleted = store.softDeleteDrawing(request.params.id);
      if (!deleted) {
        return reply.code(404).send({ error: 'Drawing not found' });
      }
      return reply.code(200).send({ ok: true, id: request.params.id });
    }
  );

  // Watchlist CRUD
  app.get<{ Querystring: { includeDeleted?: string } }>(
    '/api/storage/watchlist',
    async (request, reply) => {
      const includeDeleted = parseBoolFlag(request.query.includeDeleted);
      return reply.code(200).send(store.listWatchlist(includeDeleted));
    }
  );

  app.post<{ Body: WatchlistItem }>(
    '/api/storage/watchlist',
    async (request, reply) => {
      const saved = store.upsertWatchlistItem(request.body);
      return reply.code(200).send(saved);
    }
  );

  app.put<{ Params: { id: string }; Body: WatchlistItem }>(
    '/api/storage/watchlist/:id',
    async (request, reply) => {
      const saved = store.upsertWatchlistItem({
        ...request.body,
        id: request.params.id,
      });
      return reply.code(200).send(saved);
    }
  );

  app.delete<{ Params: { id: string } }>(
    '/api/storage/watchlist/:id',
    async (request, reply) => {
      const deleted = store.softDeleteWatchlistItem(request.params.id);
      if (!deleted) {
        return reply.code(404).send({ error: 'Watchlist item not found' });
      }
      return reply.code(200).send({ ok: true, id: request.params.id });
    }
  );

  // Alerts CRUD
  app.get<{ Querystring: { includeDeleted?: string } }>(
    '/api/storage/alerts',
    async (request, reply) => {
      const includeDeleted = parseBoolFlag(request.query.includeDeleted);
      return reply.code(200).send(store.listAlerts(includeDeleted));
    }
  );

  app.post<{ Body: AlertRule }>(
    '/api/storage/alerts',
    async (request, reply) => {
      const saved = store.upsertAlert(request.body);
      return reply.code(200).send(saved);
    }
  );

  app.put<{ Params: { id: string }; Body: AlertRule }>(
    '/api/storage/alerts/:id',
    async (request, reply) => {
      const saved = store.upsertAlert({
        ...request.body,
        id: request.params.id,
      });
      return reply.code(200).send(saved);
    }
  );

  app.delete<{ Params: { id: string } }>(
    '/api/storage/alerts/:id',
    async (request, reply) => {
      const deleted = store.softDeleteAlert(request.params.id);
      if (!deleted) {
        return reply.code(404).send({ error: 'Alert not found' });
      }
      return reply.code(200).send({ ok: true, id: request.params.id });
    }
  );

  // Alert Events
  app.get<{ Querystring: { includeDeleted?: string } }>(
    '/api/storage/alert-events',
    async (request, reply) => {
      const includeDeleted = parseBoolFlag(request.query.includeDeleted);
      return reply.code(200).send(store.listAlertEvents(includeDeleted));
    }
  );

  app.post<{ Body: AlertTriggerEvent }>(
    '/api/storage/alert-events',
    async (request, reply) => {
      const saved = store.upsertAlertEvent(request.body);
      return reply.code(200).send(saved);
    }
  );

  app.put<{ Params: { id: string }; Body: AlertTriggerEvent }>(
    '/api/storage/alert-events/:id',
    async (request, reply) => {
      const saved = store.upsertAlertEvent({
        ...request.body,
        id: request.params.id,
      });
      return reply.code(200).send(saved);
    }
  );

  // User Scripts CRUD
  app.get<{ Querystring: { includeDeleted?: string } }>(
    '/api/storage/user-scripts',
    async (request, reply) => {
      const includeDeleted = parseBoolFlag(request.query.includeDeleted);
      return reply.code(200).send(store.listUserScripts(includeDeleted));
    }
  );

  app.post<{ Body: UserScript }>(
    '/api/storage/user-scripts',
    async (request, reply) => {
      const saved = store.upsertUserScript(request.body);
      return reply.code(200).send(saved);
    }
  );

  app.put<{ Params: { id: string }; Body: UserScript }>(
    '/api/storage/user-scripts/:id',
    async (request, reply) => {
      const saved = store.upsertUserScript({
        ...request.body,
        id: request.params.id,
      });
      return reply.code(200).send(saved);
    }
  );

  app.delete<{ Params: { id: string } }>(
    '/api/storage/user-scripts/:id',
    async (request, reply) => {
      const deleted = store.softDeleteUserScript(request.params.id);
      if (!deleted) {
        return reply.code(404).send({ error: 'User script not found' });
      }
      return reply.code(200).send({ ok: true, id: request.params.id });
    }
  );

  // Preferences
  app.get('/api/storage/preferences', async (_request, reply) => {
    return reply.code(200).send(store.getPreferences());
  });

  app.put<{ Body: ChartPreferences }>(
    '/api/storage/preferences',
    async (request, reply) => {
      const saved = store.upsertPreferences({
        ...request.body,
        id: request.body.id || 'default',
      });
      return reply.code(200).send(saved);
    }
  );
}
