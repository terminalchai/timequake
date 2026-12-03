import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { compare } from '../src/core/comparator';
import { analyze } from '../src/core/analysis';
import { parseJsonReport, toReport } from '../src/core/report';
import { datasetA, datasetB } from '../src/data/loader';
import { scheduleArb } from './helpers/arbitraries';

const prov = { a: datasetA.provenance, b: datasetB.provenance };

describe('Report_Exporter', () => {
  // Feature: timequake, Property 8: JSON report round-trips to an equal Comparison
  it('Property 8: the JSON report parses back to an equal comparison', () => {
    fc.assert(
      fc.property(scheduleArb(), fc.date({ min: new Date('2020-01-01'), max: new Date('2030-01-01'), noInvalidDate: true }), (schedule, when) => {
        const c = compare(schedule, datasetA, datasetB);
        const file = toReport(c, prov, when.toISOString(), 'json', analyze(c, datasetA, datasetB));
        expect(parseJsonReport(file.body)).toEqual(c);
        const raw = JSON.parse(file.body);
        expect(raw.generatedAt).toBe(when.toISOString());
        expect(raw.provenance).toEqual(prov);
      }),
      { numRuns: 100 },
    );
  });
});
