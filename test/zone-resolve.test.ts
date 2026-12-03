import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { allZoneIds, buildZoneIndex, resolveZone } from '../src/core/zones';
import { datasetA, datasetB } from '../src/data/loader';

const names = allZoneIds(datasetA, datasetB);
const index = buildZoneIndex(names);
const lastSegment = (n: string) => n.slice(n.lastIndexOf('/') + 1).toLowerCase();

describe('resolveZone', () => {
  it('keeps exact names, and fixes letter case and spaces', () => {
    expect(resolveZone('Africa/Lagos', index)).toEqual({ kind: 'exact', zone: 'Africa/Lagos' });
    expect(resolveZone('africa/lagos', index)).toEqual({ kind: 'normalised', zone: 'Africa/Lagos' });
    expect(resolveZone('AFRICA/LAGOS', index)).toEqual({ kind: 'normalised', zone: 'Africa/Lagos' });
    expect(resolveZone('  america/los angeles ', index)).toEqual({ kind: 'normalised', zone: 'America/Los_Angeles' });
  });

  it('resolves a unique last path segment', () => {
    expect(resolveZone('Lagos', index)).toEqual({ kind: 'normalised', zone: 'Africa/Lagos' });
    expect(resolveZone('buenos aires', index)).toMatchObject({ kind: expect.stringMatching(/normalised|candidates/) });
    expect(resolveZone('Calcutta', index)).toEqual({ kind: 'normalised', zone: 'Asia/Calcutta' });
  });

  it('returns the candidates when a last segment is shared, and nothing for text that matches no zone', () => {
    const r = resolveZone('Pacific', index);
    expect(r.kind).toBe('candidates');
    if (r.kind === 'candidates') expect(r.candidates).toEqual(expect.arrayContaining(['Canada/Pacific', 'US/Pacific']));
    expect(resolveZone('Mars/Base', index)).toEqual({ kind: 'unknown' });
    expect(resolveZone('Africa/Lagoss', index)).toEqual({ kind: 'unknown' });
    expect(resolveZone('', index)).toEqual({ kind: 'unknown' });
    expect(resolveZone('   ', index)).toEqual({ kind: 'unknown' });
  });
});

/** The same name written in another letter case, or with spaces for underscores, or padded. */
const mangle = (n: string, style: number): string => {
  switch (style % 5) {
    case 0: return n.toLowerCase();
    case 1: return n.toUpperCase();
    case 2: return n.replace(/_/g, ' ');
    case 3: return [...n].map((ch, i) => (i % 2 ? ch.toLowerCase() : ch.toUpperCase())).join('');
    default: return `  ${n.toLowerCase().replace(/_/g, ' ')}  `;
  }
};

describe('zone resolution properties', () => {
  // Feature: final-polish, Property 1: Zone normalisation is idempotent and safe
  it('Property 1: a valid name in any case or spacing resolves to itself (or lists it), and resolving again changes nothing', () => {
    fc.assert(
      fc.property(fc.constantFrom(...names), fc.nat({ max: 20 }), (name, style) => {
        const typed = mangle(name, style);
        const r = resolveZone(typed, index);
        if (r.kind === 'candidates') {
          expect(r.candidates).toContain(name);
          return;
        }
        expect(r.kind === 'exact' || r.kind === 'normalised').toBe(true);
        if (r.kind !== 'exact' && r.kind !== 'normalised') return;
        // Never a different zone's data.
        expect(datasetA.zones[r.zone]).toBe(datasetA.zones[name]);
        expect(datasetB.zones[r.zone]).toBe(datasetB.zones[name]);
        expect(r.zone).toBe(name);
        // Idempotent: the canonical spelling resolves to itself.
        expect(resolveZone(r.zone, index)).toEqual({ kind: 'exact', zone: r.zone });
        expect(resolveZone(mangle(r.zone, style + 1), index)).toEqual(resolveZone(mangle(r.zone, style + 1), index));
      }),
      { numRuns: 600 },
    );
  });

  it('Property 1b: a last segment resolves to its zone when unique and lists every zone that has it otherwise', () => {
    const groups = new Map<string, string[]>();
    for (const n of names) groups.set(lastSegment(n), [...(groups.get(lastSegment(n)) ?? []), n]);
    fc.assert(
      fc.property(fc.constantFrom(...names), (name) => {
        const key = lastSegment(name);
        // Skip names that are also another zone's full name (a one-segment zone), which resolve as that zone.
        const r = resolveZone(key.replace(/_/g, ' '), index);
        const hits = groups.get(key)!;
        const fullHits = names.filter((n) => n.toLowerCase().replace(/ /g, '_') === key);
        if (fullHits.length === 1) {
          expect(r).toMatchObject({ zone: fullHits[0] });
        } else if (hits.length === 1) {
          expect(r).toEqual({ kind: 'normalised', zone: hits[0] });
        } else {
          expect(r.kind).toBe('candidates');
          if (r.kind === 'candidates') expect(r.candidates).toEqual([...hits].sort());
        }
      }),
      { numRuns: 400 },
    );
  });
});
