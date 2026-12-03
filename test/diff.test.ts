import { describe, expect, it } from 'vitest';
import { datasetA, datasetB, getZone } from '../src/data/loader';
import { behaviourDifference, DEFAULT_WINDOW, diffReleases, diffSentence, makeWindow } from '../src/core/diff';
import { compileZone, offsetAt } from '../src/core/model';
import { formatOffset, formatUtc } from '../src/core/format';
import { MAX_YEAR, MIN_YEAR } from '../src/core/validate';
import type { Dataset, ZoneData } from '../src/core/types';

const clone = (z: ZoneData): ZoneData => JSON.parse(JSON.stringify(z));
const same = (u: number, a: Dataset, b: Dataset, name: string) => {
  const x = offsetAt(getZone(a, name), u);
  const y = offsetAt(getZone(b, name), u);
  return x.offset === y.offset && x.abbr === y.abbr;
};

describe('release diff of the pinned datasets', () => {
  const d = diffReleases(datasetA, datasetB);
  const namesA = Object.keys(datasetA.zones);
  const namesB = Object.keys(datasetB.zones);
  const both = namesA.filter((n) => n in datasetB.zones);

  it('compares over the supported date range and says so', () => {
    expect(d.window.fromYear).toBe(MIN_YEAR);
    expect(d.window.toYear).toBe(MAX_YEAR);
    expect(d.window).toEqual(DEFAULT_WINDOW);
    expect(formatUtc(d.window.from)).toBe(`${MIN_YEAR}-01-01T00:00Z`);
    expect(d.releaseA).toBe(datasetA.provenance.release);
    expect(d.releaseB).toBe(datasetB.provenance.release);
  });

  it('counts zones and names from the datasets, with grouped aliases left out of the zone count', () => {
    expect(d.namesCompared).toBe(both.length);
    const grouped = both.filter((n) => {
      const t = datasetA.links?.[n];
      return t !== undefined && t === datasetB.links?.[n] && datasetA.zones[n] === datasetA.zones[t] && datasetB.zones[n] === datasetB.zones[t];
    });
    expect(grouped.length).toBeGreaterThan(100);
    expect(d.compared).toBe(both.length - grouped.length);
    expect(d.added).toEqual(namesB.filter((n) => !(n in datasetA.zones)).sort());
    expect(d.removed).toEqual(namesA.filter((n) => !(n in datasetB.zones)).sort());
  });

  it('reports exactly the zones whose behaviour differs, found here by scanning the data', () => {
    // Candidates: names whose compiled data differ. Each is checked by sampling twice a day over the window.
    const candidates = both.filter((n) => datasetA.zones[n] !== datasetB.zones[n]);
    expect(candidates.length).toBeGreaterThan(0);
    const differs = (n: string): number | null => {
      let prev: number | null = null;
      for (let u = d.window.from; u <= d.window.to; u += 43200) {
        if (!same(u, datasetA, datasetB, n)) {
          // Refine to the first differing second between the previous sample and this one.
          let lo = prev ?? u;
          let hi = u;
          while (hi - lo > 1) {
            const mid = Math.floor((lo + hi) / 2);
            if (same(mid, datasetA, datasetB, n)) lo = mid;
            else hi = mid;
          }
          return same(lo, datasetA, datasetB, n) ? hi : lo;
        }
        prev = u;
      }
      return null;
    };
    const expected = new Map(candidates.flatMap((n) => { const f = differs(n); return f === null ? [] : [[n, f] as const]; }));
    const listed = new Map(d.differing.flatMap((z) => [[z.zoneId, z.first] as const, ...z.aliases.map((a) => [a, z.first] as const)]));
    expect([...listed.keys()].sort()).toEqual([...expected.keys()].sort());
    for (const z of d.differing) expect(z.first).toBe(expected.get(z.zoneId));
  });

  it('groups aliases under the zone they point to and does not count them separately', () => {
    for (const z of d.differing) {
      for (const alias of z.aliases) {
        expect(datasetA.links![alias]).toBe(z.zoneId);
        expect(datasetB.links![alias]).toBe(z.zoneId);
        expect(d.differing.map((x) => x.zoneId)).not.toContain(alias);
        expect(datasetA.zones[alias]).toBe(datasetA.zones[z.zoneId]);
      }
    }
    const names = d.differing.reduce((n, z) => n + 1 + z.aliases.length, 0);
    expect(names).toBeGreaterThanOrEqual(d.differing.length);
  });

  it('describes each difference with offsets read from the datasets and no zone-specific text of its own', () => {
    for (const z of d.differing) {
      const a = offsetAt(getZone(datasetA, z.zoneId), z.first);
      const b = offsetAt(getZone(datasetB, z.zoneId), z.first);
      expect(z.description).toContain(z.zoneId);
      expect(z.description).toContain(`${formatOffset(a.offset)} (${a.abbr})`);
      expect(z.description).toContain(`${formatOffset(b.offset)} (${b.abbr})`);
      expect(z.description).toContain(formatUtc(z.first).slice(0, 10));
      expect(z.description).toContain(z.until === null ? 'continues to the end of the compared range' : 'agree again');
    }
  });

  it('writes the one-line summary from the counts', () => {
    const n = d.differing.length;
    expect(diffSentence(d)).toBe(
      n === 0
        ? `No zone behaves differently between tz ${d.releaseA} and tz ${d.releaseB} (${d.compared} zones compared)`
        : `${n} of ${d.compared} zones ${n === 1 ? 'behaves' : 'behave'} differently between tz ${d.releaseA} and tz ${d.releaseB}`,
    );
  });

  it('completes the full diff in well under 2 seconds', () => {
    const t = performance.now();
    diffReleases(datasetA, datasetB);
    expect(performance.now() - t).toBeLessThan(2000);
  });
});

describe('release diff of constructed datasets', () => {
  const base = getZone(datasetA, 'America/Los_Angeles').data;
  const prov = datasetA.provenance;
  const ds = (zones: Record<string, ZoneData>, links: Record<string, string> = {}, release = '2099a'): Dataset => ({
    provenance: { ...prov, release },
    zones,
    links,
  });

  it('reports nothing for identical data in different objects', () => {
    const d = diffReleases(ds({ X: base }), ds({ X: clone(base) }, {}, '2099b'));
    expect(d.differing).toEqual([]);
    expect(d.compared).toBe(1);
  });

  it('lists names added and removed, and still compares the rest', () => {
    const d = diffReleases(ds({ X: base, Old: base }), ds({ X: base, New: base, Newer: base }, {}, '2099b'));
    expect(d.added).toEqual(['New', 'Newer']);
    expect(d.removed).toEqual(['Old']);
    expect(d.compared).toBe(1);
  });

  it('says so when only the abbreviation differs, and gives the first instant', () => {
    const b = clone(base);
    b.types = b.types.map(([o, dst, abbr]) => [o, dst, abbr === 'PST' ? 'XST' : abbr]);
    const d = diffReleases(ds({ X: base }), ds({ X: b }, {}, '2099b'));
    expect(d.differing).toHaveLength(1);
    expect(d.differing[0].description).toContain('the same offset but different abbreviations');
    expect(d.differing[0].description).toContain('(XST)');
    expect(d.differing[0].description).not.toContain('at this time');
    const t = d.differing[0].first;
    expect(offsetAt(compileZone('x', base), t).abbr).not.toBe(offsetAt(compileZone('x', b), t).abbr);
  });

  it('ignores a difference that lies outside the window', () => {
    const b = clone(base);
    b.types = b.types.map(([o, dst, abbr], i) => (i === b.initial ? [o + 60, dst, abbr] : [o, dst, abbr]));
    const wide = diffReleases(ds({ X: base }), ds({ X: b }, {}, '2099b'), makeWindow(1800, 2199));
    expect(wide.differing).toHaveLength(1);
    const narrow = diffReleases(ds({ X: base }), ds({ X: b }, {}, '2099b'), makeWindow(1990, 2000));
    expect(narrow.differing).toHaveLength(0);
  });

  it('records when a difference ends', () => {
    const a = compileZone('a', base);
    const b = clone(base);
    // Drop the footer rule's effect after the explicit table by emptying the footer, which differs for as long as the rule applies.
    b.footer = '';
    const d = behaviourDifference(a, compileZone('b', b), makeWindow(2020, 2030));
    expect(d).not.toBeNull();
    expect(d!.until === null || d!.until > d!.first).toBe(true);
  });

  it('groups a link under its target only when both releases link it to the same target with equal data', () => {
    const A = ds({ T: base, L: base }, { L: 'T' });
    const B = ds({ T: clone(base), L: clone(base) }, { L: 'T' }, '2099b');
    expect(diffReleases(A, B).compared).toBe(1);
    const C = ds({ T: base, L: base }, { L: 'T' });
    const D = ds({ T: base, L: base }, { L: 'Elsewhere' }, '2099b');
    expect(diffReleases(C, D).compared).toBe(2);
  });
});
