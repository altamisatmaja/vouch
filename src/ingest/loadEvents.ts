/**
 * Ingest the structured `events.json` format into unified Events.
 *
 * This is pure normalization — no model, no decisions. It validates each raw record,
 * maps the source status onto our RawStatus, computes the shiftDate, and records
 * provenance. Malformed input is rejected loudly (we never emit a misleading
 * "all clear" from bad data).
 */
import type { Event, RawStatus } from '../normalize/schema.js';
import { computeShiftDate } from '../normalize/shift.js';

/** Raw structured event as it appears in events.json. */
export interface RawJsonEvent {
  id: string;
  timestamp: string;
  type: string;
  room?: string | null;
  guest?: string | null;
  description: string;
  status?: string;
}

export class InvalidEventError extends Error {}

/** Map the source's status vocabulary onto our RawStatus. */
function normalizeStatus(status: string | undefined): RawStatus {
  switch (status) {
    case 'resolved':
      return 'resolved';
    case 'unresolved':
      return 'open';
    case 'pending':
      return 'pending';
    default:
      return 'unknown';
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** Validate and normalize one raw record; throws InvalidEventError on bad input. */
function normalizeOne(raw: unknown, index: number, tzOffset: string): Event {
  if (!isObject(raw)) {
    throw new InvalidEventError(`events[${index}] is not an object`);
  }
  const { id, timestamp, type, description } = raw;
  if (typeof id !== 'string' || id.length === 0) {
    throw new InvalidEventError(`events[${index}] missing string "id"`);
  }
  if (typeof timestamp !== 'string' || Number.isNaN(Date.parse(timestamp))) {
    throw new InvalidEventError(`event ${id} has missing/invalid "timestamp"`);
  }
  if (typeof type !== 'string' || type.length === 0) {
    throw new InvalidEventError(`event ${id} missing string "type"`);
  }
  if (typeof description !== 'string' || description.length === 0) {
    throw new InvalidEventError(`event ${id} missing string "description"`);
  }

  const room = typeof raw.room === 'string' ? raw.room : null;
  const guest = typeof raw.guest === 'string' ? raw.guest : null;

  return {
    id,
    timestamp,
    timePrecision: 'exact',
    shiftDate: computeShiftDate(timestamp, tzOffset),
    type,
    room,
    guest,
    description,
    status: normalizeStatus(typeof raw.status === 'string' ? raw.status : undefined),
    source: 'json',
    sourceRef: id,
    // For JSON, the description IS the original source text — it grounds the item.
    sourceQuote: description,
  };
}

/**
 * Normalize the structured events array into unified Events, sorted by timestamp.
 * The input array is NOT assumed to be in time order (the sample isn't).
 */
export function normalizeJsonEvents(rawEvents: unknown, tzOffset: string): Event[] {
  if (!Array.isArray(rawEvents)) {
    throw new InvalidEventError('"events" must be an array');
  }
  const events = rawEvents.map((raw, i) => normalizeOne(raw, i, tzOffset));
  return events.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
}
