import { describe, expect, it } from 'vitest';
import { datasetA, datasetB, getZone, ZoneAbsentError } from '../src/data/loader';
import { resolve } from '../src/core/resolver';
import { formatUtc } from '../src/core/format';
import { offsetAt } from '../src/core/model';
import { localSeconds } from '../src/core/resolver';

const van = { year: 2026, month: 12, day: 4, hour: 9, minute: 0 };

describe('Resolver: reference demo against the bundled datasets', () => {
  it('resolves 2026-12-04 09:00 America/Vancouver to 17:00Z under 2026a', () => {
    expect(datasetA.provenance.release).toBe('2026a');
    const r = resolve(getZone(datasetA, 'America/Vancouver'), van);
    expect(formatUtc(r.utcSeconds)).toBe('2026-12-04T17:00Z');
    expect(r).toMatchObject({ status: 'exact', offsetSeconds: -8 * 3600, abbr: 'PST' });
  });

  it('resolves 2026-12-04 09:00 America/Vancouver to 16:00Z under 2026b', () => {
    expect(datasetB.provenance.release).toBe('2026b');
    const r = resolve(getZone(datasetB, 'America/Vancouver'), van);
    expect(formatUtc(r.utcSeconds)).toBe('2026-12-04T16:00Z');
    expect(r).toMatchObject({ status: 'exact', offsetSeconds: -7 * 3600, abbr: 'MST' });
  });
});

describe('Resolver: DST edge cases', () => {
  const la = () => getZone(datasetA, 'America/Los_Angeles');

  it('reports a gap for 2026-03-08 02:30 in Los Angeles and applies the pre-transition offset', () => {
    const r = resolve(la(), { year: 2026, month: 3, day: 8, hour: 2, minute: 30 });
    expect(r.status).toBe('gap');
    expect(r.offsetSeconds).toBe(-8 * 3600);
    expect(formatUtc(r.utcSeconds)).toBe('2026-03-08T10:30Z');
  });

  it('reports an overlap for 2026-11-01 01:30 in Los Angeles with the earlier instant first', () => {
    const r = resolve(la(), { year: 2026, month: 11, day: 1, hour: 1, minute: 30 });
    expect(r.status).toBe('overlap');
    expect(formatUtc(r.utcSeconds)).toBe('2026-11-01T08:30Z');
    expect(formatUtc(r.altUtcSeconds!)).toBe('2026-11-01T09:30Z');
  });

  it('handles southern-hemisphere footer rules (Sydney, January is DST)', () => {
    const r = resolve(getZone(datasetA, 'Australia/Sydney'), { year: 2031, month: 1, day: 10, hour: 12, minute: 0 });
    expect(r).toMatchObject({ status: 'exact', offsetSeconds: 11 * 3600, abbr: 'AEDT' });
  });

  it('handles 30-minute DST in Lord Howe and fractional offsets in Kathmandu', () => {
    const lh = resolve(getZone(datasetA, 'Australia/Lord_Howe'), { year: 2030, month: 7, day: 1, hour: 12, minute: 0 });
    expect(lh.offsetSeconds).toBe(10.5 * 3600);
    const ktm = resolve(getZone(datasetA, 'Asia/Kathmandu'), { year: 2026, month: 6, day: 1, hour: 12, minute: 0 });
    expect(ktm.offsetSeconds).toBe(5.75 * 3600);
  });

  it('resolves the 2011 skipped day in Pacific/Apia as a gap', () => {
    const r = resolve(getZone(datasetA, 'Pacific/Apia'), { year: 2011, month: 12, day: 30, hour: 12, minute: 0 });
    expect(r.status).toBe('gap');
  });

  it('uses explicit transitions before the footer takes over', () => {
    const z = getZone(datasetA, 'America/Vancouver');
    // 2006: old US/Canada rules (first Sunday in April), not the footer's March rule.
    const t = localSeconds({ year: 2006, month: 3, day: 20, hour: 12, minute: 0 }) + 8 * 3600;
    expect(offsetAt(z, t).abbr).toBe('PST');
  });
});

describe('Zone lookup', () => {
  it('throws ZoneAbsentError carrying the zone id and release label', () => {
    let err: unknown;
    try {
      getZone(datasetB, 'Mars/Olympus_Mons');
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(ZoneAbsentError);
    expect(err).toMatchObject({ zoneId: 'Mars/Olympus_Mons', release: '2026b' });
    expect((err as Error).message).toContain('Mars/Olympus_Mons');
    expect((err as Error).message).toContain('2026b');
  });

  it('does not treat Object.prototype keys as zones', () => {
    expect(() => getZone(datasetA, 'constructor')).toThrow(ZoneAbsentError);
  });
});
