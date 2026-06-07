/**
 * Assign business-urgency priority to a thread: on-fire / pending / fyi. Deterministic
 * and explainable — priority follows the content and status, never a model's opinion,
 * so a wrong handover can always be traced to a rule here.
 *
 * Rules (first match wins):
 *   - Resolved threads are FYI (shown with a "resolved" chip, no action needed).
 *   - ON FIRE: open + safety/security, a compliance deadline, locked-away belongings,
 *     or a guest departing THIS morning (a departure noted on the target shift — a
 *     stale "was leaving two nights ago" note must not stay on fire forever).
 *   - FYI: open but pure awareness (parcel, walk-in, resolved-ish noise, vague wifi).
 *   - PENDING: everything else still open (financial decisions, disputes, verification,
 *     operational issues being tracked) — incl. anything flagged conflict/suspicious.
 */
import type { Thread, Priority, Flag } from './thread.js';

function threadText(thread: Thread): string {
  return thread.events
    .map((e) => e.description)
    .join('\n')
    .toLowerCase();
}

const SAFETY = /\b(fire|smoke|injur|theft|stolen|break-?in|intruder|assault|emergency|gas leak)\b/;
const BELONGINGS = /passport|cash|belongings|valuables|护照|现金/;
const DEADLINE = /\b48\b|deadline|within \d+ ?h|hours? from/;
// Tight: a real departure context, not loose words like "leaving for the morning team".
const DEPARTING =
  /\b(departing|catch(es|ing)? (a |the )?(flight|plane)|checks? out (this )?(morning|tomorrow)|leaves? (this|early) morning|leaving (at |by |early |this morning|tomorrow))\b|赶飞机/;

/** Open topics that need no action — awareness only. */
const AWARENESS_TOPICS = new Set(['parcel', 'walkin', 'noise', 'wifi', 'breakfast']);

export function prioritizeThread(thread: Thread, flags: Flag[], targetShift: string): Priority {
  if (thread.status === 'resolved') return 'fyi';

  const text = threadText(thread);

  // ON FIRE — genuine urgency for a 7am manager.
  if (SAFETY.test(text)) return 'on-fire';
  if (thread.topic === 'immigration' && DEADLINE.test(text)) return 'on-fire';
  if (thread.topic === 'safe' && BELONGINGS.test(text)) return 'on-fire';
  // A departure is only "on fire" if it was noted on the shift we're handing over.
  if (DEPARTING.test(text) && thread.lastShift === targetShift) return 'on-fire';

  // Conflicts and suspicious notes always need a human decision.
  if (flags.some((f) => f.type === 'conflict' || f.type === 'suspicious')) return 'pending';

  // Pure awareness items stay FYI even while technically open.
  if (AWARENESS_TOPICS.has(thread.topic)) return 'fyi';

  // Everything else still open is pending (tracked, awaiting a decision/fix).
  return 'pending';
}
