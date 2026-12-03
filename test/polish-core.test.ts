import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { datasetA, getZone } from '../src/data/loader';
import { diffReleases, DIFF_HORIZON_DAYS } from '../src/core/diff';
import { horizonWords } from '../src/core/explain';
import type { Dataset, ZoneData } from '../src/core/types';
import config from '../vitest.config';

const names = Object.keys(datasetA.zones);
const clone = (z: ZoneData): ZoneData => JSON.parse(JSON.stringify(z));

describe('release-level descriptions', () => {
  // Feature: final-polish, Property 4: Release descriptions never mention an appointment
  it('Property 4: for mutated copies of real zones, the description names both releases and no appointment', () => {
    fc.assert(
      fc.property(fc.constantFrom(...names), fc.constantFrom('abbr', 'offset', 'noFooter', 'drop'), fc.nat({ max: 5000 }), (name, kind, k) => {
        const base = getZone(datasetA, name).data;
        const z = clone(base);
        const i = k % Math.max(1, z.types.length);
        if (kind === 'abbr') z.types[i][2] += 'x';
        if (kind === 'offset') z.types[i][0] += 900;
        if (kind === 'noFooter') z.footer = '';
        if (kind === 'drop') {
          const n = Math.min(z.at.length, 1 + (k % 6));
          z.at = z.at.slice(0, z.at.length - n);
          z.idx = z.idx.slice(0, z.idx.length - n);
        }
        const a: Dataset = { provenance: { ...datasetA.provenance, release: '2099a' }, zones: { [name]: base } };
        const b: Dataset = { provenance: { ...datasetA.provenance, release: '2099b' }, zones: { [name]: z } };
        for (const d of diffReleases(a, b).differing) {
          expect(d.description).toContain('tz 2099a');
          expect(d.description).toContain('tz 2099b');
          expect(d.description).toContain(name);
          expect(d.description).not.toMatch(/at this time|appointment|this local time|next 2 years/);
          expect(d.description).toContain(`In the ${horizonWords(DIFF_HORIZON_DAYS)} that follows`);
        }
      }),
      { numRuns: 300 },
    );
  });

  it('turns a number of days into words', () => {
    expect(horizonWords(365)).toBe('year');
    expect(horizonWords(730)).toBe('2 years');
    expect(horizonWords(100)).toBe('100 days');
  });
});

describe('test configuration', () => {
  it('runs in worker threads, not one child process per file', () => {
    expect(config.test?.pool).toBe('threads');
  });
});
