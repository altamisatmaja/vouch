import { describe, it, expect } from 'vitest';
import { buildThreads, type Thread } from '../src/reconcile/thread.js';
import { classifyThread, resolveTargetShift } from '../src/reconcile/classify.js';
import { loadAllEvents } from './fixtures/loadData.js';

function find(threads: Thread[], predicate: (t: Thread) => boolean): Thread {
  const match = threads.find(predicate);
  if (!match) throw new Error('expected thread not found');
  return match;
}

describe('cross-night reconciliation', () => {
  const events = loadAllEvents();
  const threads = buildThreads(events);
  const target = resolveTargetShift(threads); // most recent shift = 2026-05-29

  it('targets the most recent shift', () => {
    expect(target).toBe('2026-05-29');
  });

  it('threads room 112 aircon across multiple nights and both input formats', () => {
    const aircon = find(threads, (t) => t.room === '112' && t.topic === 'aircon');
    const shifts = new Set(aircon.events.map((e) => e.shiftDate));
    // Opened 05-25 (json), updated 05-27 (prose), updated 05-29 (json).
    expect(shifts.size).toBeGreaterThanOrEqual(3);
    expect(aircon.firstShift).toBe('2026-05-25');
    expect(aircon.lastShift).toBe('2026-05-29');
    expect(aircon.events.some((e) => e.source === 'prose')).toBe(true);
    expect(aircon.status).toBe('open');
    expect(classifyThread(aircon, target)).toBe('still-open');
  });

  it('collapses hotel-wide immigration events into ONE thread (room-agnostic)', () => {
    const immigration = threads.filter((t) => t.topic === 'immigration');
    expect(immigration).toHaveLength(1);
    expect(immigration[0]!.events.length).toBeGreaterThanOrEqual(3);
  });

  it('classifies a carried-over, still-unresolved issue as still-open', () => {
    const deposit309 = find(threads, (t) => t.room === '309' && t.topic === 'deposit');
    expect(deposit309.firstShift < target).toBe(true);
    expect(classifyThread(deposit309, target)).toBe('still-open');
  });

  it('classifies an issue first seen tonight as new-tonight', () => {
    const damage = find(threads, (t) => t.room === '226' && t.topic === 'damage');
    expect(damage.firstShift).toBe(target);
    expect(classifyThread(damage, target)).toBe('new-tonight');
  });

  it('excludes an issue that was resolved on an earlier shift (already handed over)', () => {
    // The 2nd-floor corridor leak was resolved on the night of 28 May, before the
    // target shift — it must not reappear on the 29th handover.
    const leak = find(threads, (t) => t.topic === 'leak');
    expect(leak.status).toBe('resolved');
    expect(leak.lastShift < target).toBe(true);
    expect(classifyThread(leak, target)).toBe('prior-resolved');
  });
});
