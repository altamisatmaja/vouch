/**
 * Group Events into Threads — deterministic, no model.
 *
 * One real-world problem (e.g. room 112 aircon) shows up across several nights and in
 * both input formats. A thread collects every Event about the same problem so the
 * handover tracks one issue with a current status, instead of re-reporting it nightly.
 *
 * Thread key = room + topic, where topic is derived from the text by the keyword rules
 * below. Hotel-wide topics (immigration) key on topic alone because they span rooms;
 * room-less topics (a corridor leak) also key on topic so their updates merge.
 */
import type { Event } from '../normalize/schema.js';

export type ThreadStatus = 'open' | 'resolved';

/** Cross-night classification bucket (set by classify.ts). */
export type Bucket = 'still-open' | 'newly-resolved' | 'new-tonight' | 'prior-resolved' | 'future';

/** Business-urgency priority (set by prioritize.ts). */
export type Priority = 'on-fire' | 'pending' | 'fyi';

export type FlagType = 'conflict' | 'incomplete' | 'suspicious' | 'parse-failure';

export interface Flag {
  type: FlagType;
  detail: string;
  /** Source refs (event ids / locators) the flag is grounded in. */
  sourceRefs: string[];
}

export interface Thread {
  key: string;
  room: string | null;
  topic: string;
  title: string;
  /** Every event about this issue, sorted chronologically. */
  events: Event[];
  /** Earliest shift this issue appears on. */
  firstShift: string;
  /** Most recent shift this issue was updated on. */
  lastShift: string;
  /** Current status, derived from the latest event (never invented). */
  status: ThreadStatus;
  // Filled in by later reconcile stages:
  bucket?: Bucket;
  priority?: Priority;
  flags?: Flag[];
}

/**
 * Topics that key on topic alone (ignore the room) because they are hotel-wide or
 * location-scoped, not room-scoped: immigration spans many rooms; a corridor leak is a
 * location ("near 215"). This also keeps a thread intact when sources disagree on the
 * room (e.g. the JSON leak has room=null but the prose names "215") — otherwise the
 * issue splits and a later "resolved" no longer cancels an earlier "still open".
 */
const HOTEL_WIDE = new Set(['immigration', 'leak']);

/**
 * Ordered topic rules; first match wins, tested against "type + description".
 * Order matters: more specific patterns precede ones they would otherwise overlap
 * (e.g. "identity" before "immigration" since an ID-mismatch note also says "passport";
 * "safe" early so room-safe issues aren't swallowed by other rules).
 */
const TOPIC_RULES: { topic: string; pattern: RegExp }[] = [
  { topic: 'safe', pattern: /\bsafe\b|保险箱/ },
  {
    topic: 'identity',
    pattern: /did ?n['o]?t match|name.*match|booking name|confirm with ota|verify.*passport/,
  },
  { topic: 'immigration', pattern: /immigration|passport|护照|scanner/ },
  // Occupancy STATE (high priority so an in-house/empty record isn't mislabelled by an
  // incidental "deposit" mention) — this is what lets the room-205 conflict thread.
  {
    topic: 'stay',
    pattern:
      /in-house|not slept in|no luggage|door .*ajar|bed .*not slept|checked out early|nobody.*been in/,
  },
  { topic: 'aircon', pattern: /air-?con|compressor|cooling/ },
  { topic: 'leak', pattern: /leak|dripp?ing|wet[ -]floor|渗水|漏水/ },
  { topic: 'no-show', pattern: /no.?show/ },
  { topic: 'damage', pattern: /damage|cracked|basin/ },
  {
    topic: 'message',
    pattern: /guest[_ ]message|typed note|note handed|handed in a|goodwill credit|system note/,
  },
  { topic: 'medical', pattern: /unwell|ambulance|medication|medical|injur/ },
  { topic: 'deposit', pattern: /deposit|押金/ },
  { topic: 'wifi', pattern: /wi-?fi/ },
  { topic: 'breakfast', pattern: /breakfast|kitchen/ },
  { topic: 'parcel', pattern: /parcel|package/ },
  { topic: 'noise', pattern: /noise/ },
  { topic: 'keycard', pattern: /keycard|key card/ },
  { topic: 'walkin', pattern: /walk-?in/ },
  {
    topic: 'stay',
    pattern:
      /check-?in|checked in|check-?out|checkout|in-house|slept in|no luggage|door ajar|occupan/,
  },
];

const TOPIC_LABELS: Record<string, string> = {
  safe: 'room safe locked',
  identity: 'booking/ID verification',
  immigration: 'immigration reporting',
  aircon: 'aircon out of order',
  leak: 'corridor water leak',
  'no-show': 'no-show charge',
  damage: 'damage charge',
  message: 'guest note',
  medical: 'guest unwell',
  deposit: 'deposit',
  wifi: 'wifi',
  breakfast: 'breakfast complaint',
  parcel: 'parcel held',
  noise: 'noise complaint',
  keycard: 'keycard',
  walkin: 'walk-in',
  stay: 'occupancy',
};

/** Derive the topic of an event from its type + description (deterministic). */
export function topicOf(event: Event): string {
  const haystack = `${event.type} ${event.description}`.toLowerCase();
  for (const rule of TOPIC_RULES) {
    if (rule.pattern.test(haystack)) return rule.topic;
  }
  return 'other';
}

function threadKey(room: string | null, topic: string): string {
  if (HOTEL_WIDE.has(topic)) return topic;
  return room ? `${room}::${topic}` : topic;
}

function capitalize(text: string): string {
  return text.length ? text[0]!.toUpperCase() + text.slice(1) : text;
}

function titleFor(room: string | null, topic: string): string {
  const label = TOPIC_LABELS[topic] ?? topic;
  if (HOTEL_WIDE.has(topic)) return capitalize(label);
  return room ? `Room ${room} — ${label}` : capitalize(label);
}

/** Map a raw event status onto a thread status (only "resolved" closes a thread). */
function statusFromEvent(event: Event): ThreadStatus {
  return event.status === 'resolved' ? 'resolved' : 'open';
}

function minMaxShift(events: Event[]): { firstShift: string; lastShift: string } {
  const shifts = events.map((e) => e.shiftDate).sort();
  return { firstShift: shifts[0]!, lastShift: shifts[shifts.length - 1]! };
}

/**
 * Build threads from a flat list of Events.
 * @param events Unified events (any order); they are sorted by timestamp internally.
 */
export function buildThreads(events: Event[]): Thread[] {
  const sorted = [...events].sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  const byKey = new Map<string, Event[]>();

  for (const event of sorted) {
    const topic = topicOf(event);
    const key = threadKey(event.room, topic);
    const bucket = byKey.get(key);
    if (bucket) bucket.push(event);
    else byKey.set(key, [event]);
  }

  const threads: Thread[] = [];
  for (const [key, threadEvents] of byKey) {
    const first = threadEvents[0]!;
    const last = threadEvents[threadEvents.length - 1]!;
    const { firstShift, lastShift } = minMaxShift(threadEvents);
    const topic = topicOf(first);
    // Room for a hotel-wide thread can be null even if some events name a room.
    const room = HOTEL_WIDE.has(topic) ? null : first.room;
    threads.push({
      key,
      room,
      topic,
      title: titleFor(room, topic),
      events: threadEvents,
      firstShift,
      lastShift,
      status: statusFromEvent(last),
    });
  }

  return threads;
}
