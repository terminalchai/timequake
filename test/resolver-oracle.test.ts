import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { commonZones, datasetA, getZone } from '../src/data/loader';
import { offsetAt } from '../src/core/model';

/**
 * Test-only oracle: the host ICU tz data is not pinned, so the app never uses
 * it. For long-stable zones and past years it must still agree with 2026a,
 * which cross-checks the TZif table and POSIX footer evaluation.
 */
const STABLE = [
  'America/New_York', 'America/Chicago', 'America/Los_Angeles', 'America/Halifax', 'America/St_Johns',
  'Europe/London', 'Europe/Berlin', 'Europe/Paris', 'Australia/Sydney', 'Australia/Lord_Howe',
  'Pacific/Auckland', 'Pacific/Chatham', 'Asia/Tokyo', 'Asia/Kolkata', 'Asia/Kathmandu', 'Pacific/Honolulu',
];

function hostOffsetSeconds(zone: string, u: number): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric',
    hour: 'numeric', minute: 'numeric', second: 'numeric',
  }).formatToParts(new Date(u * 1000));
  const get = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second')) / 1000;
  return asUtc - u;
}

describe('Resolver cross-check against host ICU (test oracle only)', () => {
  it('agrees with Intl on UT offsets for stable zones, 2000-2024', () => {
    const from = Date.UTC(2000, 0, 1) / 1000;
    const to = Date.UTC(2024, 11, 31) / 1000;
    fc.assert(
      fc.property(fc.constantFrom(...STABLE), fc.integer({ min: from, max: to }), (zone, u) => {
        expect(offsetAt(getZone(datasetA, zone), u).offset).toBe(hostOffsetSeconds(zone, u));
      }),
      { numRuns: 1000 },
    );
  });
});

describe('Resolver cross-check on zones that were not in the old curated list (test oracle only)', () => {
  const added = Object.keys(datasetA.zones).filter((z) => !commonZones.includes(z));
  const known = (zone: string) => {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: zone });
      return true;
    } catch {
      return false;
    }
  };

  it('agrees with Intl on UT offsets for a random sample of the added zones, 2000-2020', () => {
    expect(added.length).toBeGreaterThan(300);
    const from = Date.UTC(2000, 0, 1) / 1000;
    const to = Date.UTC(2020, 11, 31) / 1000;
    let checked = 0;
    fc.assert(
      fc.property(fc.constantFrom(...added), fc.integer({ min: from, max: to }), (zone, u) => {
        fc.pre(known(zone));
        checked += 1;
        expect(offsetAt(getZone(datasetA, zone), u).offset, `${zone} at ${u}`).toBe(hostOffsetSeconds(zone, u));
      }),
      { numRuns: 1500 },
    );
    expect(checked).toBeGreaterThan(500);
  });
});