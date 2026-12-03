import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { datasetA, datasetB, getZone } from '../src/data/loader';
import { resolve, toWallClock } from '../src/core/resolver';
import { localTimeArb, zoneArb } from './helpers/arbitraries';

describe('Resolver properties', () => {
  // Feature: timequake, Property 1: Exact-resolution round-trip
  it('Property 1: exact resolutions round-trip to the original wall-clock time', () => {
    fc.assert(
      fc.property(fc.constantFrom(datasetA, datasetB), zoneArb, localTimeArb(), (ds, zone, local) => {
        const r = resolve(getZone(ds, zone), local);
        if (r.status === 'exact') expect(toWallClock(r.utcSeconds, r.offsetSeconds)).toEqual(local);
        if (r.status === 'overlap') {
          expect(toWallClock(r.utcSeconds, r.offsetSeconds)).toEqual(local);
          expect(toWallClock(r.altUtcSeconds!, r.altOffsetSeconds!)).toEqual(local);
        }
      }),
      { numRuns: 500 },
    );
  });
});
