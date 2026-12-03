// @vitest-environment node
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { datasetA, datasetB } from '../src/data/loader';
import { diffReleases, zoneTimeline } from '../src/core/diff';
import { instrumentModel, marqueeFacts } from '../src/core/facts';
import { analyze } from '../src/core/analysis';
import { compare } from '../src/core/comparator';
import { sampleSchedule } from '../src/core/sample';
import { commonZones } from '../src/data/loader';

const diff = diffReleases(datasetA, datasetB);

describe('zoneTimeline', () => {
  it('has contiguous segments covering the window, for every differing zone', () => {
    expect(diff.differing.length).toBeGreaterThan(0);
    for (const z of diff.differing) {
      const t = zoneTimeline(datasetA, datasetB, z.zoneId, z.first)!;
      for (const segs of [t.a, t.b]) {
        expect(segs[0].from).toBe(t.from);
        expect(segs[segs.length - 1].to).toBe(t.to);
        for (let i = 1; i < segs.length; i++) expect(segs[i].from).toBe(segs[i - 1].to);
      }
    }
  });

  // Feature: motion-story, Property 4: before the first difference the lanes agree; at it they differ
  it('the two lanes agree before the first difference and differ at it', () => {
    const z = diff.differing[0];
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 30 }), fc.integer({ min: 30, max: 365 }), (before, after) => {
        const t = zoneTimeline(datasetA, datasetB, z.zoneId, z.first, before, after)!;
        const at = (segs: typeof t.a, u: number) => segs.find((s) => s.from <= u && u < s.to)!;
        const pre = z.first - 1;
        expect(at(t.a, pre).offset).toBe(at(t.b, pre).offset);
        expect(at(t.a, pre).abbr).toBe(at(t.b, pre).abbr);
        const x = at(t.a, z.first);
        const y = at(t.b, z.first);
        expect(x.offset !== y.offset || x.abbr !== y.abbr).toBe(true);
      }),
      { numRuns: 100 },
    );
  });

  it('is null for an unknown zone', () => {
    expect(zoneTimeline(datasetA, datasetB, 'Nowhere/Land', 0)).toBeNull();
  });
});

describe('marqueeFacts and instrumentModel', () => {
  const zones = commonZones.length ? [...commonZones] : ['America/Vancouver'];
  const entry = fc.record({
    zone: fc.constantFrom(...zones),
    y: fc.integer({ min: 2026, max: 2028 }),
    mo: fc.integer({ min: 1, max: 12 }),
    d: fc.integer({ min: 1, max: 28 }),
    h: fc.integer({ min: 0, max: 23 }),
  });

  // Feature: motion-story, Property 1: the hero shift and the marquee facts equal the comparison and release-diff values
  it('equal the comparison and release diff for random schedules', () => {
    fc.assert(
      fc.property(fc.array(entry, { maxLength: 12 }), (es) => {
        const sched = es.map((e, i) => ({
          id: `r${i}`,
          title: `t${i}`,
          local: { year: e.y, month: e.mo, day: e.d, hour: e.h, minute: 0 },
          zoneId: e.zone,
        }));
        const c = compare(sched as never, datasetA, datasetB);
        const a = analyze(c, datasetA, datasetB);
        const facts = Object.fromEntries(marqueeFacts(diff, a).map((f) => [f.key, f.value]));
        expect(facts.compared).toBe(String(diff.compared));
        expect(facts.differ).toBe(String(diff.differing.length));
        expect(facts.affected).toBe(`${a.affected} of ${a.total}`);
        const m = instrumentModel(c, a);
        const firstMoved = a.entries.findIndex((x) => x.kind === 'moves');
        expect(m.shiftMinutes).toBe(firstMoved >= 0 ? c.entries[firstMoved].shiftMinutes : 0);
        expect(Math.abs(m.gapPx - m.shiftMinutes * m.scale)).toBeLessThan(1e-9);
        expect(Math.abs(m.gapPx)).toBeLessThanOrEqual(150 + 1e-9);
      }),
      { numRuns: 100 },
    );
  });

  it('shows the sample demo shift as the data gives it', () => {
    const c = compare(sampleSchedule(), datasetA, datasetB);
    const a = analyze(c, datasetA, datasetB);
    const m = instrumentModel(c, a);
    const van = c.entries.find((e) => e.zoneId === 'America/Vancouver' && e.shiftMinutes)!;
    expect(m.shiftMinutes).toBe(c.entries[a.entries.findIndex((x) => x.kind === 'moves')].shiftMinutes);
    expect(van.shiftMinutes).toBe(-60);
  });
});
