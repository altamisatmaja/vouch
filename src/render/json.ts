/**
 * The JSON response shape — the stable contract a frontend (or another service)
 * consumes. The handover is organized action-first into priority sections, and every
 * item carries its cross-night status, its source refs, and any flags, so the payload
 * is self-evidently grounded.
 */
import type { Bucket, Priority, FlagType } from '../reconcile/thread.js';

export interface TimelineEntry {
  sourceRef: string;
  source: 'json' | 'prose';
  shiftDate: string;
  /** Clock time, only present for exact (system) timestamps; omitted for prose. */
  timestamp?: string;
  /** English text (translated if the source was not English). */
  text: string;
  /** Verbatim original span this entry is grounded in. */
  sourceQuote: string;
  translated?: boolean;
  language?: string;
}

export interface HandoverFlag {
  type: FlagType;
  detail: string;
  sourceRefs: string[];
}

export interface HandoverItem {
  /** Stable thread key (room::topic or topic). */
  id: string;
  title: string;
  room: string | null;
  topic: string;
  priority: Priority;
  /** Cross-night bucket: still-open / newly-resolved / new-tonight. */
  status: Bucket;
  /** Whether the underlying issue is currently open or resolved. */
  threadStatus: 'open' | 'resolved';
  /** Grounded one-liner: the latest event's description (no synthesis). */
  summary: string;
  firstShift: string;
  lastUpdateShift: string;
  flags: HandoverFlag[];
  /** Full chronological history, each entry grounded in a source. */
  timeline: TimelineEntry[];
  /** Distinct source refs backing this item. */
  sources: string[];
}

export interface HandoverSummary {
  onFire: number;
  pending: number;
  fyi: number;
  stillOpen: number;
  newlyResolved: number;
  newTonight: number;
  total: number;
}

export interface Handover {
  hotel: { id: string; name: string };
  /** The night-shift being handed over (the "night of" date). */
  shiftDate: string;
  /** The morning this handover is for (shiftDate + 1). */
  morningOf: string;
  generatedAt: string;
  requestId: string;
  summary: HandoverSummary;
  sections: {
    onFire: HandoverItem[];
    pending: HandoverItem[];
    fyi: HandoverItem[];
  };
}

/** Produce the JSON response body. The Handover is already a plain, public-safe shape. */
export function renderJson(handover: Handover): Handover {
  return handover;
}
