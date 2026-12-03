import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { datasetA, datasetB, getZone } from '../src/data/loader';
import { resolve } from '../src/core/resolver';
import { localFromSeconds, overlapChanges } from './helpers/arbitraries';

describe('Resolver properties', () => {
  it('finds real backward transitions to test', () => {
    expect(overlapChanges.length).toBeGreaterThan(100);
  });

  // Feature: timequake, Property 3: Overlap resolution returns the earlier instant as primary
  it('Property 3: repeated wall-clock times resolve as overlap, earlier instant first', () => {
    fc.assert(
      fc.property(fc.constantFrom(...overlapChanges), fc.double({ min: 0, max: 1, maxExcluded: true, noNaN: true }), (o, frac) => {
        const { change } = o;
        const minutes = (change.before.offset - change.after.offset) / 60;
        const k = Math.floor(frac * minutes);
        const L = change.at + change.after.offset + k * 60;
        const ds = o.release === 'A' ? datasetA : datasetB;
        const r = resolve(getZone(ds, o.zoneId), localFromSeconds(L));
        expect(r.status).toBe('overlap');
        expect(r.utcSeconds).toBe(L - change.before.offset);
        expect(r.altUtcSeconds).toBe(L - change.after.offset);
        expect(r.utcSeconds).toBeLessThan(r.altUtcSeconds!);
      }),
      { numRuns: 300 },
    );
  });
});
