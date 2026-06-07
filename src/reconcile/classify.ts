/**
 * Classify each thread into a cross-night bucket relative to the target shift T
 * (the night being handed over). Deterministic; depends only on each thread's
 * firstShift / lastShift / status.
 *
 *   new-tonight     — first appeared on T (whatever its end state).
 *   newly-resolved  — opened before T and became resolved on T.
 *   still-open      — opened before T and still not resolved.
 *   prior-resolved  — resolved on an earlier shift (already handed over; excluded).
 *   future          — only appears after T (excluded; for historical handovers).
 *
 * "Group by shift, not calendar date" is already baked into firstShift/lastShift.
 */
import type { Thread, Bucket } from './thread.js';

export function classifyThread(thread: Thread, targetShift: string): Bucket {
  if (thread.firstShift > targetShift) return 'future';
  if (thread.firstShift === targetShift) return 'new-tonight';

  // Opened before the target shift:
  if (thread.status === 'resolved') {
    return thread.lastShift === targetShift ? 'newly-resolved' : 'prior-resolved';
  }
  return 'still-open';
}

/** Buckets that belong on the handover for shift T (others are excluded). */
export function isVisible(bucket: Bucket): boolean {
  return bucket === 'new-tonight' || bucket === 'newly-resolved' || bucket === 'still-open';
}

/**
 * Determine the target shift to hand over: the most recent shift present in the data,
 * unless one is explicitly requested.
 */
export function resolveTargetShift(threads: Thread[], requested?: string): string {
  if (requested) return requested;
  let latest = '';
  for (const t of threads) {
    if (t.lastShift > latest) latest = t.lastShift;
  }
  return latest;
}
