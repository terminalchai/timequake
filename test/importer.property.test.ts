import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { importCsv, importJson, MAX_APPOINTMENTS, MAX_IMPORT_BYTES } from '../src/core/importer';
import { toCsv, toJson } from '../src/core/serializer';
import type { Schedule } from '../src/core/types';
import { scheduleArb } from './helpers/arbitraries';

function bigSchedule(n: number): Schedule {
  return Array.from({ length: n }, (_, i) => ({
    id: `a${i}`,
    title: 'T',
    zoneId: 'Etc/UTC',
    local: { year: 2026, month: 1, day: 1, hour: 0, minute: 0 },
  }));
}

describe('Importer limits', () => {
  // Feature: timequake, Property 9: Oversized imports are rejected
  it('Property 9: imports over 1000 appointments or 1 MB are rejected with the limit', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: MAX_APPOINTMENTS + 1, max: MAX_APPOINTMENTS + 200 }),
        fc.integer({ min: 1, max: 4096 }),
        fc.constantFrom('json', 'csv'),
        (count, extraBytes, format) => {
          const current = bigSchedule(2);
          const snapshot = structuredClone(current);
          const imp = format === 'json' ? importJson : importCsv;
          const ser = format === 'json' ? toJson : toCsv;

          const tooMany = imp(ser(bigSchedule(count)));
          expect(tooMany.ok).toBe(false);
          if (!tooMany.ok) expect(tooMany.errors[0].message).toContain(`${MAX_APPOINTMENTS}-appointment limit`);

          const small = ser(bigSchedule(1));
          const padded = format === 'json'
            ? small + ' '.repeat(MAX_IMPORT_BYTES - small.length + extraBytes)
            : small + '\n'.repeat(MAX_IMPORT_BYTES - small.length + extraBytes);
          const tooBig = imp(padded);
          expect(tooBig.ok).toBe(false);
          if (!tooBig.ok) expect(tooBig.errors[0].message).toContain('1 MB limit');
          expect(current).toEqual(snapshot);
        },
      ),
      { numRuns: 100 },
    );
  });

  it('accepts exactly 1000 appointments', () => {
    expect(importJson(toJson(bigSchedule(MAX_APPOINTMENTS))).ok).toBe(true);
  });
});

const corruptions: [field: 'title' | 'date' | 'time' | 'zone' | 'id', value: string][] = [
  ['title', '   '],
  ['date', '2026-02-30'],
  ['date', '12/04/2026'],
  ['time', '24:00'],
  ['time', '9am'],
  ['zone', 'not a zone'],
  ['id', ''],
];

describe('Importer errors', () => {
  // Feature: timequake, Property 10: Malformed imports report every failure and preserve state
  it('Property 10: every corrupted row is reported, valid rows are not, nothing is mutated', () => {
    fc.assert(
      fc.property(
        scheduleArb(12).filter((s) => s.length > 0).chain((s) =>
          fc.tuple(
            fc.constant(s),
            fc.uniqueArray(fc.integer({ min: 0, max: s.length - 1 }), { minLength: 1, maxLength: s.length }),
            fc.constantFrom(...corruptions),
          ),
        ),
        fc.constantFrom('json', 'csv'),
        ([schedule, bad, [field, value]], format) => {
          const snapshot = structuredClone(schedule);
          const rows = JSON.parse(toJson(schedule)).appointments as Record<string, string>[];
          for (const i of bad) rows[i][field] = value;
          const text =
            format === 'json'
              ? JSON.stringify({ appointments: rows })
              : 'id,title,date,time,zone\n' +
                rows.map((r) => ['id', 'title', 'date', 'time', 'zone'].map((k) => `"${r[k].replace(/"/g, '""')}"`).join(',')).join('\n');
          const result = format === 'json' ? importJson(text) : importCsv(text);
          expect(result.ok).toBe(false);
          if (result.ok) return;
          const located = (i: number) =>
            result.errors.some((e) => (format === 'json' ? e.location.startsWith(`appointments[${i}].`) : e.location.startsWith(`row ${i + 1} `)));
          for (let i = 0; i < schedule.length; i++) expect(located(i)).toBe(bad.includes(i));
          expect(schedule).toEqual(snapshot);
        },
      ),
      { numRuns: 150 },
    );
  });

  it('reports malformed JSON and missing CSV columns', () => {
    expect(importJson('{"appointments": [').ok).toBe(false);
    const r = importCsv('id,title,date\n1,a,2026-01-01\n');
    expect(!r.ok && r.errors[0]).toMatchObject({ location: 'header' });
    expect(!r.ok && r.errors[0].message).toContain('time, zone');
  });
});
