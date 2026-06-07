/**
 * The unified Event type is the SINGLE SOURCE OF TRUTH for the whole pipeline.
 *
 * Both input formats — structured `events.json` and free-text `night-logs.md` —
 * are normalized into this one shape so there is exactly one reconciliation path,
 * not two. Every module downstream depends on this contract; do not bypass it.
 *
 * GROUNDING INVARIANT: every Event must carry a `sourceQuote` (the original text it
 * was derived from) and a `source` reference. An item with no source quote does not
 * enter the handover — that is what turns grounding from an intention into an
 * enforced rule (see ingest/extractProse.ts).
 */

/** Where an event came from. */
export type EventSource = 'json' | 'prose';

/**
 * Raw lifecycle status as asserted by the source — NOT a decision made by us.
 * The reconcile layer derives thread status from these; it never invents one.
 * - `resolved`   — the source says it is handled/closed.
 * - `open`       — needs action (maps from json "unresolved").
 * - `pending`    — logged, awaiting a decision/verification by the morning team.
 * - `unknown`    — source did not state a status.
 */
export type RawStatus = 'resolved' | 'open' | 'pending' | 'unknown';

/**
 * How precise the event timestamp is.
 * - `exact` — from a real system timestamp (json events).
 * - `shift` — prose events have no clock time; we only know which shift they fall in.
 *             A synthetic timestamp is used purely for ordering and is never displayed.
 */
export type TimePrecision = 'exact' | 'shift';

export interface Event {
  /** Stable id. JSON events keep their id (evt_0001); prose events get `prose_<shift>_<n>`. */
  id: string;

  /** ISO-8601 timestamp with offset. For prose (precision 'shift') this is synthetic. */
  timestamp: string;

  /** Precision of `timestamp`; controls whether a clock time is ever shown. */
  timePrecision: TimePrecision;

  /**
   * The night-shift this event belongs to (date the shift began in hotel-local time).
   * A shift runs ~23:00–07:00 and spans two calendar dates — see shift.ts. Reconciliation
   * groups by this, never by raw calendar date.
   */
  shiftDate: string;

  /** Source-provided category (e.g. "maintenance", "no_show"). Normalized into a topic later. */
  type: string;

  /** Room number if known, else null (e.g. corridor leak, hotel-wide compliance). */
  room: string | null;

  /** Guest name if known, else null. */
  guest: string | null;

  /** Human-readable description in ENGLISH. Non-English sources are translated here. */
  description: string;

  /** Status as asserted by the source (see RawStatus). */
  status: RawStatus;

  /** Which input format this came from. */
  source: EventSource;

  /**
   * Provenance pointer shown in the handover so every statement is auditable:
   * a JSON event id ("evt_0010") or a prose locator ("night-logs.md").
   */
  sourceRef: string;

  /**
   * The ORIGINAL text span this event was derived from (verbatim, untranslated).
   * REQUIRED. For prose this is enforced to be a literal substring of the input.
   */
  sourceQuote: string;

  /** True when `description` is a translation; `sourceQuote` keeps the original for audit. */
  translated?: boolean;

  /** BCP-47-ish language tag of the source text when detected (e.g. "zh", "en"). */
  language?: string;
}
