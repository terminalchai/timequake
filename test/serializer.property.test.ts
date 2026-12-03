import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { importCsv, importJson } from '../src/core/importer';
import { toCsv, toJson } from '../src/core/serializer';
import { scheduleArb } from './helpers/arbitraries';

describe('Schedule serialization', () => {
  // Feature: timequake, Property 4: Schedule serialization round-trips (JSON and CSV)
  it('Property 4: JSON and CSV round-trip to an equivalent schedule', () => {
    fc.assert(
      fc.property(scheduleArb(20), (schedule) => {
        const j = importJson(toJson(schedule));
        expect(j).toEqual({ ok: true, schedule });
        const c = importCsv(toCsv(schedule));
        expect(c).toEqual({ ok: true, schedule });
      }),
      { numRuns: 200 },
    );
  });

  it('parses CSV with quoted commas, quotes, and newlines', () => {
    const csv = 'id,title,date,time,zone\r\n1,"Hello, ""world""\nsecond line",2026-12-04,09:00,America/Vancouver\r\n';
    const r = importCsv(csv);
    expect(r.ok && r.schedule[0].title).toBe('Hello, "world"\nsecond line');
  });

  it('accepts columns in any order and a bare JSON array', () => {
    const r = importCsv('zone,time,date,title,id\nEurope/London,17:00,2026-12-04,Sync,a\n');
    expect(r.ok && r.schedule[0]).toEqual({ id: 'a', title: 'Sync', zoneId: 'Europe/London', local: { year: 2026, month: 12, day: 4, hour: 17, minute: 0 } });
    const j = importJson('[{"id":"a","title":"T","date":"2026-01-02","time":"03:04","zone":"Etc/UTC"}]');
    expect(j.ok).toBe(true);
  });
});
