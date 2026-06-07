/**
 * Turn free-text / multilingual night-log prose into structured Events using the
 * model — the ONE and only point in the pipeline where a model is used.
 *
 * Grounding is enforced here, not merely requested of the model:
 *   1. The response is schema-constrained and every event must carry a sourceQuote.
 *   2. We DROP any event whose sourceQuote is not a literal substring of the input —
 *      that is the hard guard against the model inventing a quote (and thus a fact).
 *   3. Status/priority decisions are NOT taken from the model; the deterministic
 *      reconcile layer makes those.
 *   4. Fail safe: if extraction throws or returns nothing, we attach the raw prose as
 *      a flagged "could not parse automatically" event rather than emit a false all-clear.
 *
 * The {@link ModelClient} is injected so tests run a fake client (no real API calls).
 */
import type { Event, RawStatus } from '../normalize/schema.js';
import type { Logger } from '../logger.js';
import type { ModelClient } from './modelClient.js';
import {
  SYSTEM_INSTRUCTION,
  EXTRACTION_SCHEMA,
  buildExtractionPrompt,
  type ExtractionResult,
  type RawExtractedEvent,
} from './prompt.js';

export interface ExtractProseOptions {
  /** Year to attach to dates parsed from section headers ("27 May" → that year). */
  referenceYear: number;
  /** Hotel timezone offset for synthetic timestamps, e.g. "+08:00". */
  tzOffset: string;
  /** Fallback shiftDate if a section header has no parseable date. */
  fallbackShiftDate: string;
}

const SOURCE_REF = 'night-logs.md';

const MONTHS: Record<string, string> = {
  jan: '01',
  feb: '02',
  mar: '03',
  apr: '04',
  may: '05',
  jun: '06',
  jul: '07',
  aug: '08',
  sep: '09',
  oct: '10',
  nov: '11',
  dec: '12',
};

/** Collapse all runs of whitespace to single spaces for tolerant substring matching. */
function normalizeWhitespace(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/** Parse a "27 May" style date from a section heading into "YYYY-MM-DD"; null if none. */
function parseHeadingDate(heading: string, year: number): string | null {
  const match = /(\d{1,2})\s+([A-Za-z]{3,})/.exec(heading);
  if (!match || !match[1] || !match[2]) return null;
  const day = match[1].padStart(2, '0');
  const month = MONTHS[match[2].slice(0, 3).toLowerCase()];
  if (!month) return null;
  return `${year}-${month}-${day}`;
}

interface Section {
  shiftDate: string;
  text: string;
}

/**
 * Split the prose by markdown "##" headings, each carrying its own shiftDate.
 * Content before the first heading is ignored as front-matter. If there are no
 * headings at all, the whole text is one section on the fallback shift.
 */
function splitIntoSections(prose: string, opts: ExtractProseOptions): Section[] {
  const lines = prose.split('\n');
  const sections: Section[] = [];
  let current: Section | null = null;

  for (const line of lines) {
    const heading = /^#{2,}\s+(.*)$/.exec(line);
    if (heading) {
      const shiftDate =
        parseHeadingDate(heading[1] ?? '', opts.referenceYear) ?? opts.fallbackShiftDate;
      current = { shiftDate, text: '' };
      sections.push(current);
    } else if (current) {
      current.text += line + '\n';
    }
  }

  if (sections.length === 0) {
    return [{ shiftDate: opts.fallbackShiftDate, text: prose }];
  }
  return sections.filter((s) => s.text.trim().length > 0);
}

function toRawStatus(status: string | undefined): RawStatus {
  return status === 'resolved' || status === 'open' || status === 'pending' ? status : 'unknown';
}

/** Build a fail-safe event that surfaces unparsed prose instead of dropping it silently. */
function unparsedEvent(section: Section, index: number, opts: ExtractProseOptions): Event {
  return {
    id: `prose_${section.shiftDate}_unparsed_${index}`,
    timestamp: `${section.shiftDate}T23:30:00${opts.tzOffset}`,
    timePrecision: 'shift',
    shiftDate: section.shiftDate,
    type: 'unparsed',
    room: null,
    guest: null,
    description:
      'Automatic extraction failed for this night log — raw text attached for manual review.',
    status: 'unknown',
    source: 'prose',
    sourceRef: SOURCE_REF,
    sourceQuote: section.text.trim(),
  };
}

/**
 * Build fail-safe unparsed events for every section WITHOUT calling a model — used when
 * no API key is configured, so a night log is never silently dropped.
 */
export function proseFallbackEvents(prose: string, opts: ExtractProseOptions): Event[] {
  if (!prose || prose.trim().length === 0) return [];
  return splitIntoSections(prose, opts).map((section, i) => unparsedEvent(section, i, opts));
}

/** Validate one model-extracted event and convert it to a grounded Event, or null to drop it. */
function toEvent(
  raw: RawExtractedEvent,
  section: Section,
  index: number,
  opts: ExtractProseOptions,
  log: Logger,
): Event | null {
  const quote = typeof raw.sourceQuote === 'string' ? raw.sourceQuote.trim() : '';
  if (quote.length === 0) {
    log.warn({ extracted: raw }, 'dropping extracted event: missing sourceQuote');
    return null;
  }
  // Anti-hallucination guard: the quote must literally exist in the source text.
  if (!normalizeWhitespace(section.text).includes(normalizeWhitespace(quote))) {
    log.warn({ sourceQuote: quote }, 'dropping extracted event: sourceQuote not found in source');
    return null;
  }
  if (typeof raw.description !== 'string' || raw.description.trim().length === 0) {
    log.warn({ sourceQuote: quote }, 'dropping extracted event: missing description');
    return null;
  }

  return {
    id: `prose_${section.shiftDate}_${index}`,
    // Synthetic timestamp: prose has no clock time. Placed in-shift purely so events
    // sort sensibly across shifts; never displayed (timePrecision 'shift').
    timestamp: `${section.shiftDate}T23:${String(30 + index).padStart(2, '0')}:00${opts.tzOffset}`,
    timePrecision: 'shift',
    shiftDate: section.shiftDate,
    type: typeof raw.type === 'string' && raw.type ? raw.type : 'note',
    room: typeof raw.room === 'string' && raw.room.trim() ? raw.room.trim() : null,
    guest: typeof raw.guest === 'string' && raw.guest.trim() ? raw.guest.trim() : null,
    description: raw.description.trim(),
    status: toRawStatus(raw.status),
    source: 'prose',
    sourceRef: SOURCE_REF,
    sourceQuote: quote,
    translated: raw.translated === true,
    language: typeof raw.language === 'string' ? raw.language : undefined,
  };
}

/** Strip ```json fences / surrounding prose so a slightly chatty model still parses. */
function unwrapJson(text: string): string {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  const candidate = (fenced ? fenced[1]! : text).trim();
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  return start !== -1 && end > start ? candidate.slice(start, end + 1) : candidate;
}

/** Parse the model's JSON output defensively; returns [] (not throw) on bad JSON. */
function parseExtraction(jsonText: string, log: Logger): RawExtractedEvent[] {
  try {
    const parsed = JSON.parse(unwrapJson(jsonText)) as ExtractionResult;
    return Array.isArray(parsed.events) ? parsed.events : [];
  } catch {
    log.warn('model returned non-JSON output; treating section as unparsed');
    return [];
  }
}

/**
 * Extract Events from night-log prose.
 * @returns grounded Events (with sourceQuote) for every parseable item, plus a
 *          flagged fail-safe event for any section the model could not parse.
 */
export async function extractProse(
  prose: string,
  client: ModelClient,
  opts: ExtractProseOptions,
  log: Logger,
): Promise<Event[]> {
  if (!prose || prose.trim().length === 0) return [];

  const sections = splitIntoSections(prose, opts);
  const events: Event[] = [];

  for (const section of sections) {
    let jsonText: string;
    try {
      jsonText = await client.generateJson({
        systemInstruction: SYSTEM_INSTRUCTION,
        prompt: buildExtractionPrompt(section.text),
        schema: EXTRACTION_SCHEMA,
      });
    } catch (err) {
      // Fail safe: never drop a night silently or emit a false all-clear.
      log.error({ err, shiftDate: section.shiftDate }, 'prose extraction call failed');
      events.push(unparsedEvent(section, events.length, opts));
      continue;
    }

    const raw = parseExtraction(jsonText, log);
    const before = events.length;
    raw.forEach((item, i) => {
      const event = toEvent(item, section, i, opts, log);
      if (event) events.push(event);
    });

    const kept = events.length - before;
    if (kept === 0) {
      events.push(unparsedEvent(section, events.length, opts));
    }
    log.info(
      { shiftDate: section.shiftDate, extracted: raw.length, kept },
      'extracted events from prose section',
    );
  }

  return events;
}
