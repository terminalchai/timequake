import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { datasetA, datasetB, getZone } from '../src/data/loader';
import { behaviourDifference, DEFAULT_WINDOW, diffReleases, makeWindow, type DiffWindow } from '../src/core/diff';
import { compileZone, offsetAt, type ZoneModel } from '../src/core/model';
import { posixEventsForYear } from '../src/core/posix';
import { compare } from '../src/core/comparator';
import { resolve } from '../src/core/resolver';
import type { Dataset, ZoneData } from '../src/core/types';
import legacyA from './fixtures/legacy34-dataset-2026a.json';
import legacyB from './fixtures/legacy34-dataset-2026b.json';
import { localTimeArb } from './helpers/arbitraries';

const namesA = Object.keys(datasetA.zones);
const namesBoth = namesA.filter((n) => n in datasetB.zones);
const clone = (z: ZoneData): ZoneData => JSON.parse(JSON.stringify(z));

type Kind = 'none' | 'abbr' | 'offset' | 'footer' | 'noFooter' | 'drop' | 'shift';
const mutation = fc.record({
  name: fc.constantFrom(...namesBoth),
  other: fc.constantFrom(...namesBoth),
  kind: fc.constantFrom<Kind>('none', 'abbr', 'offset', 'footer', 'noFooter', 'drop', 'shift'),
  k: fc.nat({ max: 10000 }),
  window: fc.constantFrom<DiffWindow>(DEFAULT_WINDOW, makeWindow(1970, 2040), makeWindow(2020, 2030)),
});

function mutate(base: ZoneData, kind: Kind, k: number, otherFooter: string): ZoneData {
  const z = clone(base);
  const i = k % Math.max(1, z.types.length);
  switch (kind) {
    case 'abbr': z.types[i][2] = `${z.types[i][2]}x`; break;
    case 'offset': z.types[i][0] += 900; break;
    case 'footer': z.footer = otherFooter; break;
    case 'noFooter': z.footer = ''; break;
    case 'drop': {
      const n = Math.min(z.at.length, 1 + (k % 6));
      z.at = z.at.slice(0, z.at.length - n);
      z.idx = z.idx.slice(0, z.idx.length - n);
      break;
    }
    case 'shift': {
      if (z.at.length) {
        const j = k % z.at.length;
        if (j === z.at.length - 1 || z.at[j] + 1 < z.at[j + 1]) z.at[j] += 1;
      }
      break;
    }
    default:
  }
  return z;
}

/** Every instant worth looking at: each transition of either zone at -1, 0 and +1 second, and the ends of the window. */
function samples(a: ZoneModel, b: ZoneModel, w: DiffWindow): number[] {
  const s = new Set<number>([w.from, w.to]);
  const add = (t: number) => {
    for (const dt of [-1, 0, 1]) if (t + dt >= w.from && t + dt <= w.to) s.add(t + dt);
  };
  for (const m of [a, b]) {
    for (const t of m.data.at) add(t);
    if (m.posix?.dst) {
      for (let y = w.fromYear - 1; y <= w.toYear + 1; y++) for (const e of posixEventsForYear(m.posix, y)) add(e.at);
    }
  }
  return [...s].sort((p, q) => p - q);
}

const pair = (m: ZoneModel, u: number) => {
  const t = offsetAt(m, u);
  return `${t.offset}|${t.abbr}`;
};

describe('release diff properties', () => {
  // Feature: all-zones-diff, Property 1: Differs if and only if behaviour differs
  it('Property 1: a zone is reported as differing exactly when the offset or abbreviation differs at some sampled instant', () => {
    fc.assert(
      fc.property(mutation, ({ name, other, kind, k, window }) => {
        const base = getZone(datasetA, name).data;
        const mutated = mutate(base, kind, k, getZone(datasetA, other).data.footer);
        const a = compileZone(name, base);
        const b = compileZone(name, mutated);
        const differingSamples = samples(a, b, window).filter((u) => pair(a, u) !== pair(b, u));
        expect(behaviourDifference(a, b, window) !== null).toBe(differingSamples.length > 0);
      }),
      { numRuns: 400 },
    );
  });

  // Feature: all-zones-diff, Property 2: The first difference is the earliest
  it('Property 2: the first difference is the earliest differing instant, and the end of the difference is where they agree again', () => {
    fc.assert(
      fc.property(mutation, ({ name, other, kind, k, window }) => {
        const base = getZone(datasetA, name).data;
        const mutated = mutate(base, kind, k, getZone(datasetA, other).data.footer);
        const a = compileZone(name, base);
        const b = compileZone(name, mutated);
        const all = samples(a, b, window);
        const differs = (u: number) => pair(a, u) !== pair(b, u);
        const r = behaviourDifference(a, b, window);
        const firstSample = all.find(differs);
        if (firstSample === undefined) {
          expect(r).toBeNull();
          return;
        }
        expect(r).not.toBeNull();
        expect(r!.first).toBe(firstSample);
        expect(differs(r!.first)).toBe(true);
        if (r!.first > window.from) expect(differs(r!.first - 1)).toBe(false);
        if (r!.until === null) expect(differs(window.to)).toBe(true);
        else {
          expect(r!.until).toBeGreaterThan(r!.first);
          expect(differs(r!.until)).toBe(false);
          expect(all.filter((u) => u >= r!.until!).some(differs)).toBe(false);
        }
      }),
      { numRuns: 400 },
    );
  });

  // Feature: all-zones-diff, Property 3: Zones reported as not differing compare identically
  it('Property 3: appointments in a zone that is not reported as differing have the same moment and status under both releases', () => {
    const diff = diffReleases(datasetA, datasetB);
    const differing = new Set(diff.differing.flatMap((z) => [z.zoneId, ...z.aliases]));
    const quiet = namesBoth.filter((n) => !differing.has(n));
    expect(quiet.length).toBeGreaterThan(500);
    fc.assert(
      fc.property(fc.constantFrom(...quiet), localTimeArb(MIN, MAX), (zoneId, local) => {
        const [e] = compare([{ id: 'x', title: 'x', zoneId, local }], datasetA, datasetB).entries;
        expect(e.a.utcSeconds).toBe(e.b.utcSeconds);
        expect(e.a.status).toBe(e.b.status);
        expect(e.shifted).toBe(false);
      }),
      { numRuns: 500 },
    );
  });

  it('is symmetric about what differs: swapping the releases reports the same zones', () => {
    const forward = diffReleases(datasetA, datasetB);
    const backward = diffReleases(datasetB, datasetA);
    expect(backward.differing.map((z) => z.zoneId)).toEqual(forward.differing.map((z) => z.zoneId));
    expect(backward.differing.map((z) => z.first)).toEqual(forward.differing.map((z) => z.first));
    expect(backward.compared).toBe(forward.compared);
  });
});

const MIN = 1900;
const MAX = 2199;

describe('data format properties', () => {
  const legacy: [Dataset, Dataset][] = [[legacyA as unknown as Dataset, datasetA], [legacyB as unknown as Dataset, datasetB]];
  const legacyNames = Object.keys((legacyA as unknown as Dataset).zones);

  it('keeps the 34 previously bundled zones', () => {
    expect(legacyNames).toHaveLength(34);
    for (const [old, now] of legacy) {
      expect(Object.keys(old.zones).every((n) => n in now.zones)).toBe(true);
    }
  });

  // Feature: all-zones-diff, Property 4: The new data format does not change resolver results
  it('Property 4: resolver results and compiled data for the 34 previously bundled zones are unchanged', () => {
    for (const [old, now] of legacy) for (const n of legacyNames) expect(now.zones[n]).toEqual(old.zones[n]);
    fc.assert(
      fc.property(fc.constantFrom(0, 1), fc.constantFrom(...legacyNames), localTimeArb(1900, 2199), (which, name, local) => {
        const [old, now] = legacy[which];
        expect(resolve(getZone(now, name), local)).toEqual(resolve(getZone(old, name), local));
      }),
      { numRuns: 500 },
    );
  });

  // Feature: all-zones-diff, Property 5: Aliases share data
  it('Property 5: every link of each release has the same compiled data as its target', () => {
    for (const ds of [datasetA, datasetB]) {
      const links = Object.entries(ds.links!);
      expect(links.length).toBeGreaterThan(100);
      fc.assert(
        fc.property(fc.constantFrom(...links), ([alias, target]) => {
          expect(ds.zones[alias]).toBeDefined();
          expect(ds.zones[alias]).toEqual(ds.zones[target]);
        }),
        { numRuns: 200 },
      );
    }
  });
});
