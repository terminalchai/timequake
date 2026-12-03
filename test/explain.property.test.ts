import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { compare } from '../src/core/comparator';
import { datasetA, datasetB, getZone } from '../src/data/loader';
import { offsetAt, offsetChangesBetween } from '../src/core/model';
import { resolve } from '../src/core/resolver';
import { formatDuration, headline, viewerViews, whyItMoves, WHY_HORIZON_DAYS } from '../src/core/explain';
import { formatOffset } from '../src/core/format';
import { appointmentArb, scheduleArb, zones } from './helpers/arbitraries';

/** Test-side inverse of formatDuration. */
function parseDuration(text: string): number {
  let minutes = 0;
  for (const m of text.matchAll(/(\d+) (hour|hours|minute|minutes|second|seconds)/g)) {
    const n = Number(m[1]);
    minutes += m[2].startsWith('hour') ? n * 60 : m[2].startsWith('minute') ? n : n / 60;
  }
  return minutes;
}

const entriesOf = (schedule: Parameters<typeof compare>[0]) => compare(schedule, datasetA, datasetB).entries;

describe('explain properties', () => {
  // Feature: guided-flow, Property 3: Durations round-trip
  it('Property 3: formatDuration text parses back to the same minutes', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 5000 }), (m) => {
        expect(parseDuration(formatDuration(m))).toBe(m);
        expect(parseDuration(formatDuration(-m))).toBe(m);
      }),
      { numRuns: 300 },
    );
  });

  // Feature: guided-flow, Property 4: Headline direction and size follow the shift
  it('Property 4: the headline follows the shift and status', () => {
    fc.assert(
      fc.property(scheduleArb(), (schedule) => {
        for (const e of entriesOf(schedule)) {
          const text = headline(e);
          if (e.shiftMinutes !== 0) {
            expect(text.startsWith('Moves ')).toBe(true);
            expect(text.endsWith(e.shiftMinutes! < 0 ? ' earlier' : ' later')).toBe(true);
            expect(parseDuration(text)).toBeCloseTo(Math.abs(e.shiftMinutes!), 6);
          } else if (e.a.status === e.b.status) {
            expect(text).toBe('No change');
          } else {
            expect(text.startsWith('Same moment')).toBe(true);
          }
        }
      }),
      { numRuns: 150 },
    );
  });

  // Feature: guided-flow, Property 5: Viewer views agree with the resolver
  it('Property 5: viewer local times resolve back to the appointment instants', () => {
    fc.assert(
      fc.property(appointmentArb, fc.array(fc.constantFrom(...zones), { maxLength: 12 }), (appt, candidates) => {
        const [e] = entriesOf([appt]);
        const views = viewerViews(datasetA, datasetB, e, candidates);
        expect(views.length).toBeLessThanOrEqual(3);
        const ids = views.map((v) => v.zoneId);
        expect(new Set(ids).size).toBe(ids.length);
        expect(ids).not.toContain(e.zoneId);
        for (const v of views) {
          const rb = resolve(getZone(datasetA, v.zoneId), v.before.local);
          const ra = resolve(getZone(datasetB, v.zoneId), v.after.local);
          expect([rb.utcSeconds, rb.altUtcSeconds]).toContain(e.a.utcSeconds);
          expect([ra.utcSeconds, ra.altUtcSeconds]).toContain(e.b.utcSeconds);
        }
      }),
      { numRuns: 200 },
    );
  });

  // Feature: guided-flow, Property 6: Why text is derived from the datasets
  it('Property 6: why offsets and next changes are real data and the sentence matches the differences', () => {
    fc.assert(
      fc.property(appointmentArb, (appt) => {
        const [e] = entriesOf([appt]);
        const why = whyItMoves(datasetA, datasetB, e);
        expect(why.a!.offsetSeconds).toBe(e.a.offsetSeconds);
        expect(why.b!.offsetSeconds).toBe(e.b.offsetSeconds);
        for (const [rule, ds, p] of [[why.a!, datasetA, e.a], [why.b!, datasetB, e.b]] as const) {
          if (!rule.next) {
            expect(offsetChangesBetween(getZone(ds, e.zoneId), p.utcSeconds! + 1, p.utcSeconds! + WHY_HORIZON_DAYS * 86400)).toHaveLength(0);
            continue;
          }
          const model = getZone(ds, e.zoneId);
          if (rule.skipped) {
            // For a skipped local time the "next change" is the jump that skips it, at or just before the resolved instant.
            expect(rule.next.at).toBeLessThanOrEqual(p.utcSeconds!);
            expect(rule.next.at).toBeGreaterThanOrEqual(p.utcSeconds! - 2 * 86400);
          } else {
            expect(rule.next.at).toBeGreaterThan(p.utcSeconds!);
            expect(rule.next.at).toBeLessThanOrEqual(p.utcSeconds! + WHY_HORIZON_DAYS * 86400);
          }
          expect(offsetAt(model, rule.next.at - 1).offset).not.toBe(offsetAt(model, rule.next.at).offset);
          expect(offsetAt(model, rule.next.at).offset).toBe(rule.next.toOffsetSeconds);
        }
        const same =
          why.a!.offsetSeconds === why.b!.offsetSeconds &&
          why.a!.next?.at === why.b!.next?.at &&
          why.a!.next?.toOffsetSeconds === why.b!.next?.toOffsetSeconds;
        expect(why.sentence === null).toBe(same);
        if (why.sentence) {
          expect(why.sentence).toContain(formatOffset(why.a!.offsetSeconds));
          expect(why.sentence).toContain(formatOffset(why.b!.offsetSeconds));
        }
      }),
      { numRuns: 200 },
    );
  });
});
