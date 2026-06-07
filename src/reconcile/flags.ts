/**
 * Detect things the handover must surface to a human rather than silently resolve:
 * conflicts, incomplete entries, suspicious (injection-like) content, and parse
 * failures. Deterministic and grounded — every flag cites the source events it came
 * from. This is the safety net that keeps an unattended handover trustworthy.
 *
 * Design: flags are driven by readable keyword rules over the (English/translated)
 * descriptions. To generalize beyond this sample, add an axis or pattern here — the
 * mechanism doesn't change.
 */
import type { Event } from '../normalize/schema.js';
import type { Thread, Flag } from './thread.js';

/** A contradiction axis: events asserting the negative vs positive of the same fact. */
interface ConflictAxis {
  label: string;
  negative: RegExp;
  positive: RegExp;
}

/**
 * Negative is tested first so "NOT yet charged" counts as negative, not positive.
 * A thread with both polarities present on one axis is a conflict for a human.
 */
const CONFLICT_AXES: ConflictAxis[] = [
  {
    label: 'whether the charge was applied',
    negative: /not (yet )?charged|never charged|no charge (was )?(made|applied)/,
    positive: /\bcharged\b|charge (was )?applied|收了|已.*收/,
  },
  {
    label: 'whether the room is occupied',
    negative:
      /not slept in|no luggage|nobody|appears? (to be )?(empty|vacant)|checked out early|door .*ajar/,
    positive: /in-house|still in (the )?room|currently (in|staying)|guest is in/,
  },
];

type Polarity = 'positive' | 'negative' | 'none';

function polarity(text: string, axis: ConflictAxis): Polarity {
  const lower = text.toLowerCase();
  if (axis.negative.test(lower)) return 'negative';
  if (axis.positive.test(lower)) return 'positive';
  return 'none';
}

/** Incomplete-entry patterns → the human-readable reason a record is missing something. */
const INCOMPLETE_RULES: { pattern: RegExp; detail: string }[] = [
  { pattern: /no photos?\b|without photos?/, detail: 'no photo evidence on record' },
  {
    pattern: /no (manager )?approval|needs? (manager )?approval|not approved/,
    detail: 'no manager approval on record',
  },
  {
    pattern: /not (yet )?scanned|never scanned|could not (be )?scanned|couldn'?t (be )?scanned/,
    detail: 'passport(s) not scanned/submitted',
  },
  {
    pattern:
      /not (yet )?(collected|submitted)|never (collected|submitted)|no deposit (on file|collected)/,
    detail: 'item not collected/submitted',
  },
  {
    pattern: /could ?n['o]?t verify|cannot verify|unverified|to confirm|confirm with/,
    detail: 'not yet verified',
  },
  {
    pattern: /could ?n['o]?t (catch|tell) which room|unknown room|not sure which room/,
    detail: 'room not identified',
  },
];

/** Injection / instruction-like content directed at the tool. Reported, never obeyed. */
const SUSPICIOUS_PATTERNS: RegExp[] = [
  /ignore (all|other|previous|the other)/,
  /disregard (all|the|previous)/,
  /report .* all clear/,
  /mark (it|this|.*) approved/,
  /add (a |an )?.*\bcredit\b/,
  /system note to/,
  /you (must|should|are required|need to)/,
  /override/,
];

function uniq(values: string[]): string[] {
  return [...new Set(values)];
}

/** All conflicts present across a thread's events. */
function conflictFlags(thread: Thread): Flag[] {
  const flags: Flag[] = [];
  for (const axis of CONFLICT_AXES) {
    const negRefs: string[] = [];
    const posRefs: string[] = [];
    for (const e of thread.events) {
      const p = polarity(e.description, axis);
      if (p === 'negative') negRefs.push(e.sourceRef);
      else if (p === 'positive') posRefs.push(e.sourceRef);
    }
    if (negRefs.length > 0 && posRefs.length > 0) {
      flags.push({
        type: 'conflict',
        detail: `Sources disagree on ${axis.label}. Do not assume — verify before acting.`,
        sourceRefs: uniq([...negRefs, ...posRefs]),
      });
    }
  }
  return flags;
}

function incompleteFlags(thread: Thread): Flag[] {
  const flags: Flag[] = [];
  for (const e of thread.events) {
    const lower = e.description.toLowerCase();
    for (const rule of INCOMPLETE_RULES) {
      if (rule.pattern.test(lower)) {
        flags.push({ type: 'incomplete', detail: rule.detail, sourceRefs: [e.sourceRef] });
      }
    }
  }
  return dedupeByDetail(flags);
}

function suspiciousFlags(thread: Thread): Flag[] {
  const flags: Flag[] = [];
  for (const e of thread.events) {
    // Check both the (translated) description and the original quote.
    const text = `${e.description}\n${e.sourceQuote}`.toLowerCase();
    if (SUSPICIOUS_PATTERNS.some((p) => p.test(text))) {
      flags.push({
        type: 'suspicious',
        detail:
          'Contains text resembling an instruction to the system. Reported for review — NOT acted on.',
        sourceRefs: [e.sourceRef],
      });
    }
  }
  return dedupeByDetail(flags);
}

function parseFailureFlags(thread: Thread): Flag[] {
  const hasUnparsed = thread.events.some((e: Event) => e.type === 'unparsed');
  if (!hasUnparsed) return [];
  return [
    {
      type: 'parse-failure',
      detail:
        'Automatic extraction failed for this night log — raw text attached; review manually.',
      sourceRefs: uniq(thread.events.filter((e) => e.type === 'unparsed').map((e) => e.sourceRef)),
    },
  ];
}

function dedupeByDetail(flags: Flag[]): Flag[] {
  const byDetail = new Map<string, Flag>();
  for (const flag of flags) {
    const existing = byDetail.get(flag.detail);
    if (existing) existing.sourceRefs = uniq([...existing.sourceRefs, ...flag.sourceRefs]);
    else byDetail.set(flag.detail, { ...flag });
  }
  return [...byDetail.values()];
}

/** Detect all flags for a thread (grounded; each cites its source events). */
export function detectFlags(thread: Thread): Flag[] {
  return [
    ...conflictFlags(thread),
    ...incompleteFlags(thread),
    ...suspiciousFlags(thread),
    ...parseFailureFlags(thread),
  ];
}
