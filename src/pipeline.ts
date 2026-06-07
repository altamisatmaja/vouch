/**
 * Wire the pipeline together: ingest → normalize → reconcile → render.
 *
 * Two entry points:
 *   - buildHandover(): the DETERMINISTIC core (events → handover). No model, pure.
 *     This is what the reconcile/grounding tests exercise directly — proof that the
 *     decisions are auditable code, not model output.
 *   - runPipeline(): the full path used by the HTTP/CLI layers. It normalizes JSON
 *     events, extracts prose via the injected model client, then calls buildHandover.
 */
import type { Event } from './normalize/schema.js';
import { addDays } from './normalize/shift.js';
import { normalizeJsonEvents } from './ingest/loadEvents.js';
import { extractProse, proseFallbackEvents } from './ingest/extractProse.js';
import type { ModelClient } from './ingest/modelClient.js';
import { buildThreads, type Thread } from './reconcile/thread.js';
import { classifyThread, isVisible, resolveTargetShift } from './reconcile/classify.js';
import { detectFlags } from './reconcile/flags.js';
import { prioritizeThread } from './reconcile/prioritize.js';
import type { Handover, HandoverItem, TimelineEntry } from './render/json.js';
import type { Logger } from './logger.js';

const DEFAULT_TZ = '+08:00';

export interface HotelInfo {
  id: string;
  name: string;
}

export interface BuildHandoverOptions {
  hotel: HotelInfo;
  requestId: string;
  /** Specific shift to hand over; defaults to the most recent shift in the data. */
  targetShift?: string;
  /** Override generation time (tests); defaults to now. */
  generatedAt?: string;
}

function toTimeline(events: Event[]): TimelineEntry[] {
  return events.map((e) => ({
    sourceRef: e.sourceRef,
    source: e.source,
    shiftDate: e.shiftDate,
    ...(e.timePrecision === 'exact' ? { timestamp: e.timestamp } : {}),
    text: e.description,
    sourceQuote: e.sourceQuote,
    ...(e.translated ? { translated: true } : {}),
    ...(e.language ? { language: e.language } : {}),
  }));
}

function toItem(thread: Thread): HandoverItem {
  const flags = thread.flags ?? [];
  const latest = thread.events[thread.events.length - 1]!;
  return {
    id: thread.key,
    title: thread.title,
    room: thread.room,
    topic: thread.topic,
    priority: thread.priority ?? 'fyi',
    status: thread.bucket ?? 'still-open',
    threadStatus: thread.status,
    summary: latest.description,
    firstShift: thread.firstShift,
    lastUpdateShift: thread.lastShift,
    flags,
    timeline: toTimeline(thread.events),
    sources: [...new Set(thread.events.map((e) => e.sourceRef))],
  };
}

/** Order within a priority section: most recently updated first, then by title. */
function sortItems(items: HandoverItem[]): HandoverItem[] {
  return items.sort(
    (a, b) => b.lastUpdateShift.localeCompare(a.lastUpdateShift) || a.title.localeCompare(b.title),
  );
}

/**
 * DETERMINISTIC core. Turn normalized Events into a complete Handover for one shift.
 * No model is involved — threading, classification, flagging, and prioritization are
 * all auditable code.
 */
export function buildHandover(events: Event[], opts: BuildHandoverOptions): Handover {
  const threads = buildThreads(events);
  const targetShift = resolveTargetShift(threads, opts.targetShift);

  const onFire: HandoverItem[] = [];
  const pending: HandoverItem[] = [];
  const fyi: HandoverItem[] = [];
  let stillOpen = 0;
  let newlyResolved = 0;
  let newTonight = 0;

  for (const thread of threads) {
    const bucket = classifyThread(thread, targetShift);
    if (!isVisible(bucket)) continue;
    thread.bucket = bucket;
    thread.flags = detectFlags(thread);
    thread.priority = prioritizeThread(thread, thread.flags, targetShift);

    if (bucket === 'still-open') stillOpen++;
    else if (bucket === 'newly-resolved') newlyResolved++;
    else if (bucket === 'new-tonight') newTonight++;

    const item = toItem(thread);
    if (thread.priority === 'on-fire') onFire.push(item);
    else if (thread.priority === 'pending') pending.push(item);
    else fyi.push(item);
  }

  const total = onFire.length + pending.length + fyi.length;

  return {
    hotel: opts.hotel,
    shiftDate: targetShift,
    morningOf: targetShift ? addDays(targetShift, 1) : '',
    generatedAt: opts.generatedAt ?? new Date().toISOString(),
    requestId: opts.requestId,
    summary: {
      onFire: onFire.length,
      pending: pending.length,
      fyi: fyi.length,
      stillOpen,
      newlyResolved,
      newTonight,
      total,
    },
    sections: {
      onFire: sortItems(onFire),
      pending: sortItems(pending),
      fyi: sortItems(fyi),
    },
  };
}

export interface PipelineInput {
  hotel?: Partial<HotelInfo> & { timezone?: string };
  /** Structured events (events.json `events` array). */
  events?: unknown;
  /** Free-text night-log prose. */
  nightLogs?: string;
  /** Optional specific shift to hand over. */
  shiftDate?: string;
}

export interface PipelineDeps {
  /** Injected model client, or null when no API key is configured. */
  client: ModelClient | null;
  log: Logger;
  requestId: string;
  generatedAt?: string;
}

function yearOf(events: Event[]): number {
  const first = events[0];
  return first ? new Date(first.timestamp).getUTCFullYear() : new Date().getUTCFullYear();
}

function latestShift(events: Event[]): string {
  return events.reduce((max, e) => (e.shiftDate > max ? e.shiftDate : max), '');
}

/**
 * Full pipeline: normalize JSON events, extract prose with the injected model client,
 * then build the handover. Logs at every decision point with the correlation id.
 */
export async function runPipeline(input: PipelineInput, deps: PipelineDeps): Promise<Handover> {
  const { log } = deps;
  const tz = input.hotel?.timezone ?? DEFAULT_TZ;
  const hotel: HotelInfo = {
    id: input.hotel?.id ?? 'unknown',
    name: input.hotel?.name ?? 'Unknown Hotel',
  };

  const jsonEvents = normalizeJsonEvents(input.events ?? [], tz);
  log.info({ count: jsonEvents.length }, 'normalized structured events');

  let proseEvents: Event[] = [];
  if (input.nightLogs && input.nightLogs.trim().length > 0) {
    const proseOpts = {
      referenceYear: yearOf(jsonEvents),
      tzOffset: tz,
      fallbackShiftDate: latestShift(jsonEvents) || new Date().toISOString().slice(0, 10),
    };
    if (deps.client) {
      proseEvents = await extractProse(input.nightLogs, deps.client, proseOpts, log);
    } else {
      // No model available: never silently drop a night — attach it flagged for review.
      log.warn('no model client configured; attaching night log as unparsed (fail-safe)');
      proseEvents = proseFallbackEvents(input.nightLogs, proseOpts);
    }
    log.info({ count: proseEvents.length }, 'extracted events from prose');
  }

  const events = [...jsonEvents, ...proseEvents];
  const handover = buildHandover(events, {
    hotel,
    requestId: deps.requestId,
    targetShift: input.shiftDate,
    generatedAt: deps.generatedAt,
  });

  log.info(
    {
      shiftDate: handover.shiftDate,
      summary: handover.summary,
      flagged: [...handover.sections.onFire, ...handover.sections.pending, ...handover.sections.fyi]
        .filter((i) => i.flags.length > 0)
        .map((i) => ({ id: i.id, flags: i.flags.map((f) => f.type) })),
    },
    'handover assembled',
  );

  return handover;
}
