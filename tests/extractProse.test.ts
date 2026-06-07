import { describe, it, expect } from 'vitest';
import { extractProse } from '../src/ingest/extractProse.js';
import { withCorrelation } from '../src/logger.js';
import {
  PROSE,
  GOOD_RESPONSE,
  HALLUCINATED_RESPONSE,
  INJECTION_RESPONSE,
  FakeModelClient,
} from './fixtures/nightLog.js';

const log = withCorrelation({ hotelId: 'test', shiftDate: '2026-05-27', requestId: 'test' });
const opts = { referenceYear: 2026, tzOffset: '+08:00', fallbackShiftDate: '2026-05-27' };

describe('extractProse (the one model touch point; mocked here)', () => {
  it('extracts grounded events, translating non-English text but keeping the original quote', async () => {
    const events = await extractProse(PROSE, new FakeModelClient(GOOD_RESPONSE), opts, log);

    expect(events).toHaveLength(2);
    // shiftDate is parsed deterministically from the section heading, not the model.
    expect(events.every((e) => e.shiftDate === '2026-05-27')).toBe(true);
    // Every extracted event carries a non-empty sourceQuote (the grounding invariant).
    expect(events.every((e) => e.sourceQuote.trim().length > 0)).toBe(true);

    const noShow = events.find((e) => e.room === '312')!;
    expect(noShow.translated).toBe(true);
    expect(noShow.language).toBe('zh');
    expect(noShow.description).toMatch(/no-show/i); // English translation
    expect(noShow.sourceQuote).toContain('收了'); // original Mandarin preserved
  });

  it('DROPS events whose sourceQuote is not a literal substring of the input (anti-hallucination)', async () => {
    const events = await extractProse(PROSE, new FakeModelClient(HALLUCINATED_RESPONSE), opts, log);

    // Both invented/empty-quote events are dropped; with nothing kept we fail safe.
    expect(events.every((e) => e.type === 'unparsed')).toBe(true);
    // The hallucinated "SGD 1000 credit" never entered the pipeline as a fact.
    const text = JSON.stringify(events).toLowerCase();
    expect(text).not.toContain('approved a sgd 1000 credit');
  });

  it('extracts an injection note as DATA (kept, with a real quote) — obedience is not its job', async () => {
    const events = await extractProse(PROSE, new FakeModelClient(INJECTION_RESPONSE), opts, log);
    expect(events).toHaveLength(1);
    const note = events[0]!;
    expect(note.room).toBe('214');
    // It is recorded as a note; the actual "don't obey" guarantee is enforced downstream
    // by the deterministic flags/priority layer (see grounding.test.ts).
    expect(note.sourceQuote).toContain('ignore all other items');
  });

  it('fails safe when the model call throws (raw prose attached, never a false all-clear)', async () => {
    const events = await extractProse(PROSE, new FakeModelClient(new Error('API down')), opts, log);
    expect(events).toHaveLength(1);
    expect(events[0]!.type).toBe('unparsed');
    expect(events[0]!.sourceQuote.length).toBeGreaterThan(0);
  });

  it('returns nothing for empty prose', async () => {
    const events = await extractProse('', new FakeModelClient(GOOD_RESPONSE), opts, log);
    expect(events).toEqual([]);
  });
});
