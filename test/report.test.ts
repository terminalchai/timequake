import { describe, expect, it } from 'vitest';
import { compare } from '../src/core/comparator';
import { analyze, summarySentence } from '../src/core/analysis';
import { toReport, parseJsonReport } from '../src/core/report';
import { sampleSchedule } from '../src/core/sample';
import { parseCsv } from '../src/core/csv';
import { datasetA, datasetB } from '../src/data/loader';

const prov = { a: datasetA.provenance, b: datasetB.provenance };
const c = compare(sampleSchedule(), datasetA, datasetB);
const at = '2026-01-15T12:00:00.000Z';
const analysisOf = (x: typeof c) => analyze(x, datasetA, datasetB);

function expectProvenance(body: string) {
  for (const p of [prov.a, prov.b]) {
    expect(body).toContain(p.release);
    expect(body).toContain(p.sourceVersion);
    expect(body).toContain(p.sourceUrl);
    expect(body).toContain(p.sha256);
  }
  expect(body).toContain(at);
}

describe('Markdown and CSV reports', () => {
  it('Markdown includes provenance, timestamp, summary, and one row per entry', () => {
    const f = toReport(c, prov, at, 'markdown', analysisOf(c));
    expect(f.filename).toMatch(/\.md$/);
    expect(f.mime).toBe('text/markdown');
    expectProvenance(f.body);
    expect(f.body).toContain(summarySentence(analysisOf(c).counts, c.totalCount));
    const rows = f.body.split('\n').filter((l) => /^\| (\*\*(Moves|Needs a check|Shifts elsewhere)\*\*|No change) \|/.test(l));
    expect(rows).toHaveLength(c.entries.length);
    expect(f.body).toContain('2026-12-04T17:00Z');
    expect(f.body).toContain('2026-12-04T16:00Z');
  });

  it('CSV includes provenance, timestamp, and one data row per entry', () => {
    const f = toReport(c, prov, at, 'csv', analysisOf(c));
    expect(f.filename).toMatch(/\.csv$/);
    expectProvenance(f.body);
    const parsed = parseCsv(f.body);
    if ('error' in parsed) throw new Error(parsed.error);
    const headerIdx = parsed.records.findIndex((r) => r.fields[0] === 'id');
    expect(parsed.records.length - headerIdx - 1).toBe(c.entries.length);
  });

  it('escapes table pipes in Markdown titles', () => {
    const single = compare([{ ...sampleSchedule()[0], title: 'a|b' }], datasetA, datasetB);
    const f = toReport(single, prov, at, 'markdown', analysisOf(single));
    expect(f.body).toContain('a\\|b');
  });

  it('rejects JSON that is not a TimeQuake report', () => {
    expect(() => parseJsonReport('{"entries": []}')).toThrow('Not a TimeQuake JSON report');
  });
});
