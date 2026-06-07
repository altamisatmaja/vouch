/**
 * Prose-derived Events as they would look AFTER extraction+validation — used by the
 * deterministic reconcile/grounding tests so they exercise threading and flagging
 * across BOTH input formats without invoking a model. (Only extractProse.test.ts
 * mocks the model; everything else runs on this normalized layer.)
 *
 * These mirror the real night-logs.md (night of 27 May → shift 2026-05-27): the 112
 * aircon update, the Mandarin no-show-charged note (312), the Mandarin safe (208), and
 * the room-205 occupancy mismatch.
 */
import type { Event } from '../../src/normalize/schema.js';

const SHIFT = '2026-05-27';

export const proseEvents: Event[] = [
  {
    id: 'prose_2026-05-27_0',
    timestamp: `${SHIFT}T23:30:00+08:00`,
    timePrecision: 'shift',
    shiftDate: SHIFT,
    type: 'maintenance',
    room: '112',
    guest: null,
    description:
      'Maintenance inspected room 112 aircon tonight: it is the compressor and the part must be ordered (a few days). Room 112 stays out of order. Original guest still in 115.',
    status: 'open',
    source: 'prose',
    sourceRef: 'night-logs.md',
    sourceQuote:
      "Room 112 aircon — maintenance finally came to look at it tonight. Bad news, he says it's the compressor and the part needs to be ordered in",
  },
  {
    id: 'prose_2026-05-27_1',
    timestamp: `${SHIFT}T23:31:00+08:00`,
    timePrecision: 'shift',
    shiftDate: SHIFT,
    type: 'no_show',
    room: '312',
    guest: null,
    description:
      'Charged the room 312 guest one night for the no-show per the booking terms; considers it settled.',
    status: 'resolved',
    source: 'prose',
    sourceRef: 'night-logs.md',
    sourceQuote:
      '312 那个 no-show（昨晚的 guaranteed booking）— 我已经按 booking terms 帮他收了一晚的费用了，这件事 settle 了。',
    translated: true,
    language: 'zh',
  },
  {
    id: 'prose_2026-05-27_2',
    timestamp: `${SHIFT}T23:32:00+08:00`,
    timePrecision: 'shift',
    shiftDate: SHIFT,
    type: 'safe',
    room: '208',
    guest: null,
    description:
      'Guest in room 208 says the room safe will not open; passport and some cash are locked inside; checking out early tomorrow to catch a flight. Reset failed; needs a technician or safe company urgently or the guest cannot leave.',
    status: 'open',
    source: 'prose',
    sourceRef: 'night-logs.md',
    sourceQuote:
      '208 房的客人刚才下来说房间的保险箱打不开了，他的护照和一些现金锁在里面，明天一早要退房赶飞机。',
    translated: true,
    language: 'zh',
  },
  {
    id: 'prose_2026-05-27_3',
    timestamp: `${SHIFT}T23:33:00+08:00`,
    timePrecision: 'shift',
    shiftDate: SHIFT,
    type: 'occupancy_check',
    room: '205',
    guest: null,
    description:
      'On rounds, room 205 door ajar, bed not slept in, no luggage anywhere. System still shows Mr Chen in 205 as in-house. Flag in case he checked out early so it can be reconciled before billing further.',
    status: 'open',
    source: 'prose',
    sourceRef: 'night-logs.md',
    sourceQuote:
      'noticed 205 had the door ajar, bed clearly not slept in, no luggage anywhere in the room. The system still shows Mr Chen in 205 as in-house',
  },
];
