// @vitest-environment node
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { readableLocal, readableTimes, formatUtc } from '../src/core/format';

describe('readableLocal', () => {
  it('reads a local time the way a person says it', () => {
    expect(readableLocal({ year: 2026, month: 12, day: 4, hour: 9, minute: 0 })).toBe('Fri 4 Dec 2026, 09:00');
    expect(readableLocal({ year: 2027, month: 3, day: 14, hour: 2, minute: 30 })).toBe('Sun 14 Mar 2027, 02:30');
  });
});

describe('readableTimes', () => {
  it('shows no date when the instants share a UTC date', () => {
    const a = Date.UTC(2026, 11, 4, 17, 0) / 1000;
    expect(readableTimes(a, a - 3600)).toEqual({ a: '17:00 UTC', b: '16:00 UTC', datesDiffer: false });
  });
  it('shows the date on both sides when the UTC dates differ', () => {
    const a = Date.UTC(2026, 11, 4, 0, 30) / 1000;
    expect(readableTimes(a, a - 3600)).toEqual({ a: '4 Dec 00:30 UTC', b: '3 Dec 23:30 UTC', datesDiffer: true });
  });
  it('says so when a side is absent', () => {
    expect(readableTimes(null, 0).a).toBe('zone absent');
  });

  // Feature: flow-clarity, Property 2 (helper): a date appears exactly when the UTC dates differ
  it('includes a date exactly when the two instants fall on different UTC dates', () => {
    fc.assert(
      fc.property(fc.integer({ min: -2_000_000_000, max: 7_000_000_000 }), fc.integer({ min: -200_000, max: 200_000 }), (a, delta) => {
        const b = a + delta;
        const r = readableTimes(a, b);
        const differ = formatUtc(a).slice(0, 10) !== formatUtc(b).slice(0, 10);
        expect(r.datesDiffer).toBe(differ);
        const hasDate = (s: string) => /^\d{1,2} [A-Z][a-z]{2}/.test(s);
        expect(hasDate(r.a)).toBe(differ);
        expect(hasDate(r.b)).toBe(differ);
        expect(r.a).toMatch(/\d{2}:\d{2}(:\d{2})? UTC$/);
      }),
      { numRuns: 200 },
    );
  });
});
