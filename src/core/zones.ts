import type { Dataset } from './types';
import { compileZone, type ZoneModel } from './model';

export class ZoneAbsentError extends Error {
  override name = 'ZoneAbsentError';
  constructor(
    readonly zoneId: string,
    readonly release: string,
  ) {
    super(`Zone ${zoneId} is not in tz dataset ${release}`);
  }
}

const cache = new WeakMap<Dataset, Map<string, ZoneModel>>();

export function getZone(dataset: Dataset, zoneId: string): ZoneModel {
  let models = cache.get(dataset);
  if (!models) cache.set(dataset, (models = new Map()));
  const hit = models.get(zoneId);
  if (hit) return hit;
  const data = Object.prototype.hasOwnProperty.call(dataset.zones, zoneId) ? dataset.zones[zoneId] : undefined;
  if (!data) throw new ZoneAbsentError(zoneId, dataset.provenance.release);
  const model = compileZone(zoneId, data);
  models.set(zoneId, model);
  return model;
}

/** Sorted zone ids present in both datasets. */
export function sharedZoneIds(a: Dataset, b: Dataset): string[] {
  return Object.keys(a.zones)
    .filter((z) => Object.prototype.hasOwnProperty.call(b.zones, z))
    .sort();
}

/** Sorted names present in either release. A name in only one release resolves as absent on the other side. */
export function allZoneIds(a: Dataset, b: Dataset): string[] {
  return [...new Set([...Object.keys(a.zones), ...Object.keys(b.zones)])].sort();
}

/** Lookup tables for resolving what a person typed to a zone name. */
export interface ZoneIndex {
  names: ReadonlySet<string>;
  /** Normalised full name to the names that have it. */
  byFull: ReadonlyMap<string, string[]>;
  /** Normalised last path segment to the names that end with it. */
  byLast: ReadonlyMap<string, string[]>;
}

export type ZoneResolution =
  | { kind: 'exact'; zone: string }
  | { kind: 'normalised'; zone: string }
  | { kind: 'candidates'; candidates: string[] }
  | { kind: 'unknown' };

/** Lower case, with runs of spaces and underscores as one underscore. */
const norm = (s: string): string => s.trim().toLowerCase().replace(/[\s_]+/g, '_');

export function buildZoneIndex(names: readonly string[]): ZoneIndex {
  const byFull = new Map<string, string[]>();
  const byLast = new Map<string, string[]>();
  const push = (m: Map<string, string[]>, k: string, v: string) => m.set(k, [...(m.get(k) ?? []), v]);
  for (const n of names) {
    push(byFull, norm(n), n);
    push(byLast, norm(n.slice(n.lastIndexOf('/') + 1)), n);
  }
  return { names: new Set(names), byFull, byLast };
}

/**
 * Resolve typed text to a zone name: exact; the same name in another letter case or with spaces for
 * underscores; or, when the text is not a zone, the one zone whose last path segment it is.
 * Several matches are returned as candidates.
 */
export function resolveZone(text: string, index: ZoneIndex): ZoneResolution {
  if (index.names.has(text)) return { kind: 'exact', zone: text };
  const key = norm(text);
  if (key === '') return { kind: 'unknown' };
  for (const table of [index.byFull, index.byLast]) {
    const hits = table.get(key);
    if (hits && hits.length === 1) return { kind: 'normalised', zone: hits[0] };
    if (hits && hits.length > 1) return { kind: 'candidates', candidates: [...hits].sort() };
  }
  return { kind: 'unknown' };
}
