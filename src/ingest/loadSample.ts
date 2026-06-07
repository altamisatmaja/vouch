/**
 * Load the bundled sample dataset (data/events.json + data/night-logs.md) as a
 * PipelineInput. Used by the GET /handover/sample convenience route and the CLI's
 * `sample` mode so the deployed demo is trivially curl-able with no payload.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { PipelineInput } from '../pipeline.js';

export function loadSampleInput(dataDir = resolve(process.cwd(), 'data')): PipelineInput {
  const dataset = JSON.parse(readFileSync(resolve(dataDir, 'events.json'), 'utf8')) as {
    hotel?: { id?: string; name?: string; timezone?: string };
    events?: unknown;
  };
  const nightLogs = readFileSync(resolve(dataDir, 'night-logs.md'), 'utf8');
  return {
    hotel: dataset.hotel,
    events: dataset.events,
    nightLogs,
  };
}
