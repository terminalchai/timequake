import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { compare } from '../src/core/comparator';
import { datasetA, datasetB } from '../src/data/loader';
import { scheduleArb } from './helpers/arbitraries';

const sortEntries = <T extends { appointmentId: string }>(xs: T[]) =>
  [...xs].sort((p, q) => (p.appointmentId < q.appointmentId ? -1 : 1));

describe('Comparator properties', () => {
  // Feature: timequake, Property 5: Comparison self-identity produces no shifts
  it('Property 5: comparing a dataset with itself yields no shifts', () => {
    fc.assert(
      fc.property(scheduleArb(), fc.constantFrom(datasetA, datasetB), (schedule, ds) => {
        const c = compare(schedule, ds, ds);
        expect(c.shiftedCount).toBe(0);
        expect(c.totalCount).toBe(schedule.length);
        for (const e of c.entries) expect(e.shiftMinutes).toBe(0);
      }),
      { numRuns: 100 },
    );
  });

  // Feature: timequake, Property 6: Comparison is order-independent
  it('Property 6: permuting the schedule does not change the comparison', () => {
    fc.assert(
      fc.property(
        scheduleArb().chain((s) => fc.tuple(fc.constant(s), fc.shuffledSubarray(s, { minLength: s.length, maxLength: s.length }))),
        ([schedule, permuted]) => {
          const a = compare(schedule, datasetA, datasetB);
          const b = compare(permuted, datasetA, datasetB);
          expect(sortEntries(b.entries)).toEqual(sortEntries(a.entries));
          expect(b.shiftedCount).toBe(a.shiftedCount);
          expect(b.entries.map((e) => e.appointmentId)).toEqual(permuted.map((p) => p.id));
        },
      ),
      { numRuns: 100 },
    );
  });

  // Feature: timequake, Property 7: Shifted flag matches the shift-or-status definition
  it('Property 7: shifted is true exactly when the shift is non-zero or statuses differ', () => {
    fc.assert(
      fc.property(scheduleArb(), (schedule) => {
        const c = compare(schedule, datasetA, datasetB);
        for (const e of c.entries) {
          expect(e.shifted).toBe((e.shiftMinutes !== null && e.shiftMinutes !== 0) || e.a.status !== e.b.status);
          if (e.a.utcSeconds !== null && e.b.utcSeconds !== null) {
            expect(e.shiftMinutes).toBe((e.b.utcSeconds - e.a.utcSeconds) / 60);
          }
        }
        expect(c.shiftedCount).toBe(c.entries.filter((e) => e.shifted).length);
      }),
      { numRuns: 100 },
    );
  });
});

describe('Comparator', () => {
  it('reports a zone missing from a dataset as absent rather than dropping it', () => {
    const c = compare(
      [{ id: 'x', title: 'Nowhere', zoneId: 'Mars/Base', local: { year: 2026, month: 1, day: 1, hour: 0, minute: 0 } }],
      datasetA,
      datasetB,
    );
    expect(c.entries).toHaveLength(1);
    expect(c.entries[0]).toMatchObject({ shiftMinutes: null, shifted: false, a: { status: 'absent' }, b: { status: 'absent' } });
  });
});
