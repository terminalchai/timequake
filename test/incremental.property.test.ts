import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { commonZones, datasetA, datasetB } from '../src/data/loader';
import { Store } from '../src/ui/store';
import { compare } from '../src/core/comparator';
import { analyze } from '../src/core/analysis';
import { mixedSchedule } from './helpers/arbitraries';
import type { Schedule } from '../src/core/types';

const ZONES = ['America/Vancouver', 'Canada/Pacific', 'Asia/Tokyo', 'Europe/London', 'US/pacific', 'australia/sydney', 'Africa/Lagos'];

type Op =
  | { t: 'time'; i: number; v: string }
  | { t: 'date'; i: number; v: string }
  | { t: 'zone'; i: number; v: string }
  | { t: 'title'; i: number; v: string }
  | { t: 'add' }
  | { t: 'remove'; i: number }
  | { t: 'undo' }
  | { t: 'replace'; s: Schedule };

const hhmm = fc.tuple(fc.integer({ min: 0, max: 23 }), fc.integer({ min: 0, max: 59 })).map(([h, m]) => `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`);
const date = fc.constantFrom('2026-03-08', '2026-07-15', '2026-11-01', '2026-12-04', '2027-03-14', '2027-11-07', '2030-06-01');
const op: fc.Arbitrary<Op> = fc.oneof(
  { weight: 4, arbitrary: fc.record({ t: fc.constant('time' as const), i: fc.nat(50), v: hhmm }) },
  { weight: 3, arbitrary: fc.record({ t: fc.constant('date' as const), i: fc.nat(50), v: date }) },
  { weight: 4, arbitrary: fc.record({ t: fc.constant('zone' as const), i: fc.nat(50), v: fc.constantFrom(...ZONES, 'Mars/Base', 'Pacific') }) },
  { weight: 1, arbitrary: fc.record({ t: fc.constant('title' as const), i: fc.nat(50), v: fc.string({ minLength: 1, maxLength: 12 }) }) },
  { weight: 2, arbitrary: fc.constant({ t: 'add' as const }) },
  { weight: 2, arbitrary: fc.record({ t: fc.constant('remove' as const), i: fc.nat(50) }) },
  { weight: 1, arbitrary: fc.constant({ t: 'undo' as const }) },
  { weight: 1, arbitrary: fc.record({ t: fc.constant('replace' as const), s: mixedSchedule }) },
);

function apply(store: Store, o: Op): void {
  const rows = store.state.rows;
  const row = rows.length ? rows[('i' in o ? o.i : 0) % rows.length] : undefined;
  switch (o.t) {
    case 'time': if (row) store.updateField(row.key, 'time', o.v); break;
    case 'date': if (row) store.updateField(row.key, 'date', o.v); break;
    case 'zone': if (row) store.updateField(row.key, 'zone', o.v); break;
    case 'title': if (row) store.updateField(row.key, 'title', o.v); break;
    case 'add': store.addRow(); break;
    case 'remove': if (row) store.removeRow(row.key); break;
    case 'undo': store.undoRemove(); break;
    case 'replace': store.replaceSchedule(o.s); break;
  }
}

describe('incremental classification', () => {
  // Feature: final-polish, Property 2: Incremental and full classification agree
  it('Property 2: after any sequence of edits the store equals a fresh comparison and classification', () => {
    fc.assert(
      fc.property(mixedSchedule, fc.array(op, { minLength: 1, maxLength: 25 }), (initial, ops) => {
        const store = new Store(datasetA, datasetB, initial, { common: commonZones });
        store.runComparison();
        for (const o of ops) {
          apply(store, o);
          const fresh = compare(store.validSchedule(), datasetA, datasetB);
          expect(store.state.comparison).toEqual(fresh);
          expect(store.state.analysis).toEqual(analyze(fresh, datasetA, datasetB));
        }
      }),
      { numRuns: 150 },
    );
  });

  it('prunes the cache to what the latest run used', () => {
    const store = new Store(datasetA, datasetB, [], { common: commonZones });
    store.runComparison();
    store.replaceSchedule(fc.sample(mixedSchedule, 1)[0]);
    const size = (store as unknown as { analysisCache: Map<string, unknown> }).analysisCache.size;
    expect(size).toBe(store.state.analysis!.entries.length);
  });
});
