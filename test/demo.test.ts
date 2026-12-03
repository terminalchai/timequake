import { describe, expect, it } from 'vitest';
import { compare } from '../src/core/comparator';
import { sampleSchedule } from '../src/core/sample';
import { datasetA, datasetB } from '../src/data/loader';
import { formatUtc } from '../src/core/format';

describe('Sample schedule comparison (bundled 2026a vs 2026b)', () => {
  const c = compare(sampleSchedule(), datasetA, datasetB);
  const find = (pred: (e: (typeof c.entries)[number]) => boolean) => c.entries.find(pred)!;

  it('flags the Vancouver 2026-12-04 09:00 appointment with a -60 minute shift', () => {
    const e = find((x) => x.zoneId === 'America/Vancouver' && x.local.month === 12 && x.local.day === 4 && x.local.hour === 9);
    expect(e.shifted).toBe(true);
    expect(e.shiftMinutes).toBe(-60);
    expect(formatUtc(e.a.utcSeconds!)).toBe('2026-12-04T17:00Z');
    expect(formatUtc(e.b.utcSeconds!)).toBe('2026-12-04T16:00Z');
  });

  it('leaves the Los Angeles appointment at the same wall-clock time unchanged', () => {
    const e = find((x) => x.zoneId === 'America/Los_Angeles');
    expect(e.shifted).toBe(false);
    expect(formatUtc(e.b.utcSeconds!)).toBe('2026-12-04T17:00Z');
  });

  it('marks the 2026-11-01 01:30 Vancouver appointment shifted by status (overlap -> exact)', () => {
    const e = find((x) => x.zoneId === 'America/Vancouver' && x.local.month === 11);
    expect(e.a.status).toBe('overlap');
    expect(e.b.status).toBe('exact');
    expect(e.shiftMinutes).toBe(0);
    expect(e.shifted).toBe(true);
  });

  it('counts shifted and total appointments', () => {
    expect(c.totalCount).toBe(sampleSchedule().length);
    expect(c.shiftedCount).toBe(c.entries.filter((e) => e.shifted).length);
    expect(c.shiftedCount).toBe(3);
  });
});
