import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { datasetA, datasetB, getZone } from '../src/data/loader';
import { resolve } from '../src/core/resolver';
import { utcToLocal } from '../src/core/convert';
import { localTimeArb, zoneArb } from './helpers/arbitraries';

describe('utcToLocal properties', () => {
  // Feature: guided-flow, Property 1: UTC_To_Local inverts exact and overlap resolution
  it('Property 1: exact and overlap resolutions convert back to the original local time', () => {
    fc.assert(
      fc.property(fc.constantFrom(datasetA, datasetB), zoneArb, localTimeArb(), (ds, zone, local) => {
        const model = getZone(ds, zone);
        const r = resolve(model, local);
        if (r.status === 'gap') return;
        expect(utcToLocal(model, r.utcSeconds).local).toEqual(local);
        if (r.status === 'overlap') expect(utcToLocal(model, r.altUtcSeconds!).local).toEqual(local);
      }),
      { numRuns: 500 },
    );
  });

  // Feature: guided-flow, Property 2: Every instant maps to a local time that resolves back to it
  it('Property 2: resolving the converted local time never gives a gap and includes the instant', () => {
    const minute = fc.integer({ min: 0, max: Math.floor(Date.UTC(2040, 11, 31) / 60000) });
    fc.assert(
      fc.property(fc.constantFrom(datasetA, datasetB), zoneArb, minute, (ds, zone, m) => {
        const model = getZone(ds, zone);
        const u = m * 60;
        const view = utcToLocal(model, u);
        fc.pre(view.offsetSeconds % 60 === 0);
        const r = resolve(model, view.local);
        expect(r.status).not.toBe('gap');
        expect([r.utcSeconds, r.altUtcSeconds]).toContain(u);
      }),
      { numRuns: 500 },
    );
  });

  it('reads the offset and abbreviation of the zone at that instant', () => {
    const u = Date.UTC(2026, 11, 4, 17, 0) / 1000;
    const a = utcToLocal(getZone(datasetA, 'America/Vancouver'), u);
    const b = utcToLocal(getZone(datasetB, 'America/Vancouver'), u);
    expect(a.local.hour).toBe(9);
    expect(b.local.hour).toBe(10);
    expect(a.abbr).not.toBe(b.abbr);
  });
});
