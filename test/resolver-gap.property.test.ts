import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { datasetA, datasetB, getZone } from '../src/data/loader';
import { resolve } from '../src/core/resolver';
import { gapChanges, localFromSeconds } from './helpers/arbitraries';

describe('Resolver properties', () => {
  it('finds real forward transitions to test', () => {
    expect(gapChanges.length).toBeGreaterThan(100);
  });

  // Feature: timequake, Property 2: Gap resolution uses the pre-transition offset
  it('Property 2: skipped wall-clock times resolve as gap with the pre-transition offset', () => {
    fc.assert(
      fc.property(fc.constantFrom(...gapChanges), fc.double({ min: 0, max: 1, maxExcluded: true, noNaN: true }), (g, frac) => {
        const { change } = g;
        const gapMinutes = (change.after.offset - change.before.offset) / 60;
        const k = Math.floor(frac * gapMinutes);
        const L = change.at + change.before.offset + k * 60;
        const ds = g.release === 'A' ? datasetA : datasetB;
        const r = resolve(getZone(ds, g.zoneId), localFromSeconds(L));
        expect(r.status).toBe('gap');
        expect(r.offsetSeconds).toBe(change.before.offset);
        expect(r.utcSeconds).toBe(L - change.before.offset);
      }),
      { numRuns: 300 },
    );
  });
});
