/**
 * Load and normalize the real sample dataset for deterministic tests, optionally
 * merged with the prose-derived fixture events. No model involved.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { normalizeJsonEvents } from '../../src/ingest/loadEvents.js';
import type { Event } from '../../src/normalize/schema.js';
import { proseEvents } from './proseEvents.js';

const TZ = '+08:00';

export function loadJsonEvents(): Event[] {
  const dataset = JSON.parse(readFileSync(resolve(process.cwd(), 'data/events.json'), 'utf8')) as {
    events: unknown;
  };
  return normalizeJsonEvents(dataset.events, TZ);
}

/** Full history as the pipeline sees it: structured events + extracted prose events. */
export function loadAllEvents(): Event[] {
  return [...loadJsonEvents(), ...proseEvents];
}
