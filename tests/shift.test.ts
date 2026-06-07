import { describe, it, expect } from 'vitest';
import { computeShiftDate, toLocalParts, addDays } from '../src/normalize/shift.js';

const TZ = '+08:00';

describe('shift boundary (a night shift spans two calendar dates)', () => {
  it('keeps a late-evening event on the date it started', () => {
    // 23:14 on the 25th → night of the 25th.
    expect(computeShiftDate('2026-05-25T23:14:00+08:00', TZ)).toBe('2026-05-25');
  });

  it('assigns an early-morning event to the PREVIOUS night, not its calendar date', () => {
    // 00:20 on the 26th belongs to the shift that began the evening of the 25th.
    expect(computeShiftDate('2026-05-26T00:20:00+08:00', TZ)).toBe('2026-05-25');
    // 03:50 on the 30th → night of the 29th.
    expect(computeShiftDate('2026-05-30T03:50:00+08:00', TZ)).toBe('2026-05-29');
  });

  it('groups events on opposite sides of midnight into the same shift', () => {
    const evening = computeShiftDate('2026-05-26T23:50:00+08:00', TZ);
    const earlyNext = computeShiftDate('2026-05-27T02:30:00+08:00', TZ);
    expect(evening).toBe('2026-05-26');
    expect(earlyNext).toBe('2026-05-26');
    expect(evening).toBe(earlyNext);
  });

  it('evaluates the boundary in hotel-local time, independent of the host timezone', () => {
    // 23:14+08:00 is 15:14 UTC the same day; local parts must reflect +08:00.
    const parts = toLocalParts('2026-05-25T23:14:00+08:00', TZ);
    expect(parts).toEqual({ date: '2026-05-25', hour: 23 });
  });

  it('addDays handles month rollover', () => {
    expect(addDays('2026-05-31', 1)).toBe('2026-06-01');
    expect(addDays('2026-05-01', -1)).toBe('2026-04-30');
  });
});
