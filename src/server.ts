/**
 * Build the Express app (separate from listening, so it is testable).
 *
 * Centralized error handling lives here so route handlers stay focused and every
 * error response has the same shape ({ error, requestId }) and is logged with the
 * request's correlation id.
 */
import express, { type NextFunction, type Request, type Response } from 'express';
import { randomUUID } from 'node:crypto';
import { createHandoverRouter, BadRequestError } from './routes/handover.js';
import { InvalidEventError } from './ingest/loadEvents.js';
import type { ModelClient } from './ingest/modelClient.js';
import { logger } from './logger.js';

export function buildApp(client: ModelClient | null) {
  const app = express();
  app.use(express.json({ limit: '5mb' }));

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', model: client ? 'configured' : 'absent' });
  });

  app.use(createHandoverRouter(client));

  // 404 for anything unmatched.
  app.use((req, res) => {
    res.status(404).json({ error: `Not found: ${req.method} ${req.path}`, requestId: null });
  });

  // Centralized error handler — consistent shape + correct status, always logged.
  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    const requestId = (req.header('x-request-id') ?? randomUUID()).slice(0, 64);
    const isClientError = err instanceof BadRequestError || err instanceof InvalidEventError;
    const status = isClientError ? 400 : 500;
    const message = err instanceof Error ? err.message : 'Internal error';
    logger.error({ err, requestId, path: req.path, status }, 'request failed');
    res.status(status).json({ error: message, requestId });
  });

  return app;
}
