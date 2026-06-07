/**
 * Shift boundary logic. A night shift runs ~23:00–07:00 in hotel-local time, so it
 * spans TWO calendar dates. Everything downstream groups by *shift*, never by raw
 * calendar date — get this wrong and every "new tonight" vs "still open"
 * classification is wrong too. This is the foundation the reconciliation rests on.
 *
 * Convention: a shift is labelled by the date its *evening* began (the "night of").
 * An event at 2026-05-26T00:20 belongs to the shift that started the evening of
 * 2026-05-25 — i.e. shiftDate "2026-05-25".
 */

/**
 * Local wall-clock hour at/after which an event belongs to the date it shows, and
 * before which it belongs to the *previous* date's night. Noon is the natural split
 * for a 23:00–07:00 shift: it keeps all early-morning hours with the prior evening
 * while staying robust to occasional daytime entries. Generalizes beyond this sample.
 */
const SHIFT_SPLIT_HOUR = 12;

const MS_PER_DAY = 86_400_000;

/** Parse a "+08:00" / "-05:30" / "Z" offset into milliseconds. */
function offsetToMs(offset: string): number {
  if (offset === 'Z' || offset === 'z') return 0;
  const match = /^([+-])(\d{2}):?(\d{2})$/.exec(offset);
  if (!match) {
    throw new Error(`Unrecognized timezone offset: "${offset}"`);
  }
  const [, sign, hh, mm] = match;
  const magnitude = Number(hh) * 60 + Number(mm);
  return (sign === '-' ? -magnitude : magnitude) * 60_000;
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function toDateString(d: Date): string {
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/**
 * Return the hotel-local calendar date and hour for an ISO timestamp, evaluated in
 * the given timezone offset (so the result does not depend on the host's timezone).
 */
export function toLocalParts(iso: string, tzOffset: string): { date: string; hour: number } {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) {
    throw new Error(`Invalid timestamp: "${iso}"`);
  }
  const local = new Date(ms + offsetToMs(tzOffset));
  return { date: toDateString(local), hour: local.getUTCHours() };
}

/** Add (or subtract) whole days to a "YYYY-MM-DD" string. */
export function addDays(date: string, days: number): string {
  const ms = Date.parse(`${date}T00:00:00Z`);
  return toDateString(new Date(ms + days * MS_PER_DAY));
}

/**
 * Compute the shiftDate ("night of") for a timestamp.
 * @param iso       ISO-8601 timestamp with offset.
 * @param tzOffset  Hotel timezone offset, e.g. "+08:00".
 * @returns         "YYYY-MM-DD" of the evening the shift began.
 */
export function computeShiftDate(iso: string, tzOffset: string): string {
  const { date, hour } = toLocalParts(iso, tzOffset);
  return hour < SHIFT_SPLIT_HOUR ? addDays(date, -1) : date;
}
