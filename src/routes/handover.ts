/**
 * POST /handover         — accepts { hotel?, events?, nightLogs?, shiftDate? }, returns
 *                          the handover (JSON by default; HTML via ?format=html or
 *                          an `Accept: text/html` header).
 * GET  /handover/sample  — runs the pipeline on the bundled sample data (convenience
 *                          for a curl-able / browsable demo).
 *
 * Input is validated here; the rest of the pipeline trusts the normalized shape.
 * Errors are thrown and handled centrally (see server.ts) so this stays focused.
 */
import { randomUUID } from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { runPipeline, type PipelineInput } from '../pipeline.js';
import type { ModelClient } from '../ingest/modelClient.js';
import { loadSampleInput } from '../ingest/loadSample.js';
import { renderJson } from '../render/json.js';
import { renderHtml } from '../render/html.js';
import { withCorrelation } from '../logger.js';

/** Error with an HTTP status, mapped to a 4xx/5xx response by the error middleware. */
export class BadRequestError extends Error {
  status = 400;
}

// Caps to bound work and the model's input surface (resource-exhaustion defense; the
// body is already limited to 5mb in server.ts).
const MAX_EVENTS = 5000;
const MAX_NIGHTLOGS_CHARS = 200_000;
const SHIFT_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function parseInput(body: unknown): PipelineInput {
  if (typeof body !== 'object' || body === null) {
    throw new BadRequestError('Request body must be a JSON object.');
  }
  const { hotel, events, nightLogs, shiftDate } = body as Record<string, unknown>;
  if (events === undefined && nightLogs === undefined) {
    throw new BadRequestError('Provide "events" (array) and/or "nightLogs" (string).');
  }
  if (events !== undefined && !Array.isArray(events)) {
    throw new BadRequestError('"events" must be an array.');
  }
  if (Array.isArray(events) && events.length > MAX_EVENTS) {
    throw new BadRequestError(`"events" exceeds the limit of ${MAX_EVENTS}.`);
  }
  if (nightLogs !== undefined && typeof nightLogs !== 'string') {
    throw new BadRequestError('"nightLogs" must be a string.');
  }
  if (typeof nightLogs === 'string' && nightLogs.length > MAX_NIGHTLOGS_CHARS) {
    throw new BadRequestError(
      `"nightLogs" exceeds the limit of ${MAX_NIGHTLOGS_CHARS} characters.`,
    );
  }
  if (shiftDate !== undefined && typeof shiftDate !== 'string') {
    throw new BadRequestError('"shiftDate" must be a string (YYYY-MM-DD).');
  }
  if (typeof shiftDate === 'string' && !SHIFT_DATE_RE.test(shiftDate)) {
    throw new BadRequestError('"shiftDate" must be formatted YYYY-MM-DD.');
  }
  return {
    hotel: hotel as PipelineInput['hotel'],
    events,
    nightLogs: nightLogs as string | undefined,
    shiftDate: shiftDate as string | undefined,
  };
}

function wantsHtml(req: Request): boolean {
  if (req.query.format === 'html') return true;
  if (req.query.format === 'json') return false;
  return req.accepts(['json', 'html']) === 'html';
}

export function createHandoverRouter(client: ModelClient | null): Router {
  const router = Router();

  async function handle(input: PipelineInput, req: Request, res: Response): Promise<void> {
    const requestId = (req.header('x-request-id') ?? randomUUID()).slice(0, 64);
    const log = withCorrelation({
      hotelId: input.hotel?.id ?? 'unknown',
      shiftDate: input.shiftDate ?? 'auto',
      requestId,
    });
    log.info(
      { hasEvents: input.events !== undefined, hasProse: !!input.nightLogs },
      'handover requested',
    );

    const handover = await runPipeline(input, { client, log, requestId });

    if (wantsHtml(req)) {
      res.type('html').send(renderHtml(handover));
    } else {
      res.json(renderJson(handover));
    }
  }

  router.post('/handover', async (req, res) => {
    await handle(parseInput(req.body), req, res);
  });

  router.get('/handover/sample', async (req, res) => {
    await handle(loadSampleInput(), req, res);
  });

  return router;
}
