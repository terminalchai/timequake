import type { Dataset, ZoneData } from './types';
import { getZone, ZoneAbsentError } from './zones';
import { offsetAt, typeChangeInstants, type LocalType, type ZoneModel } from './model';
import { horizonWords } from './explain';
import { formatOffset, formatUtc } from './format';
import { MAX_YEAR, MIN_YEAR } from './validate';

/** The span of time over which two releases are compared. */
export interface DiffWindow {
  fromYear: number;
  toYear: number;
  /** First instant of the window (unix seconds). */
  from: number;
  /** Last instant of the window (unix seconds). */
  to: number;
}

export function makeWindow(fromYear: number, toYear: number): DiffWindow {
  return {
    fromYear,
    toYear,
    from: Date.UTC(fromYear, 0, 1) / 1000,
    to: Date.UTC(toYear + 1, 0, 1) / 1000 - 1,
  };
}

/** The supported date range of the schedule editor. */
export const DEFAULT_WINDOW: DiffWindow = makeWindow(MIN_YEAR, MAX_YEAR);

export interface ZoneDiff {
  /** The zone (a canonical Name, or a Name that is not grouped under another). */
  zoneId: string;
  /** Links grouped under this zone: they behave identically to it in both releases. */
  aliases: string[];
  /** The earliest instant of the window at which the offset or abbreviation in force differs. */
  first: number;
  /** The first instant after the last difference at which the releases agree again, or null when they still differ at the end of the window. */
  until: number | null;
  /** Plain description, built with the explanation panel's rule description. */
  description: string;
}

export interface ReleaseDiff {
  releaseA: string;
  releaseB: string;
  window: DiffWindow;
  /** Number of zones compared: zones present in both releases that are not grouped under another. */
  compared: number;
  /** Number of Names (zones and links) present in both releases. */
  namesCompared: number;
  differing: ZoneDiff[];
  /** Names in the second release only. */
  added: string[];
  /** Names in the first release only. */
  removed: string[];
}

export interface Behaviour {
  first: number;
  until: number | null;
}

/**
 * Compare two compiled zones over the window. Both are constant between the
 * instants where either one changes type, so it is enough to compare at the
 * window start and at each of those instants.
 */
export function behaviourDifference(mA: ZoneModel, mB: ZoneModel, w: DiffWindow): Behaviour | null {
  const points = new Set<number>([w.from]);
  for (const m of [mA, mB]) for (const t of typeChangeInstants(m, w.from, w.to)) points.add(t);
  let first: number | null = null;
  let until: number | null = null;
  let differing = false;
  for (const t of [...points].sort((p, q) => p - q)) {
    const a = offsetAt(mA, t);
    const b = offsetAt(mB, t);
    const differs = a.offset !== b.offset || a.abbr !== b.abbr;
    if (differs) {
      if (first === null) first = t;
      until = null;
    } else if (differing && until === null) {
      until = t;
    }
    differing = differs;
  }
  return first === null ? null : { first, until };
}

function sameData(a: ZoneData, b: ZoneData): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}

const day = (u: number) => formatUtc(u).slice(0, 10);

/** How far after the first difference the description looks at each release's rules. */
export const DIFF_HORIZON_DAYS = 365;

/** The distinct (offset, abbreviation) pairs in force from `from` for `days` days, in order, and whether the offset changes. */
function rulesInForce(model: ZoneModel, from: number, days: number): { pairs: LocalType[]; changesOffset: boolean } {
  const all = [offsetAt(model, from)];
  for (const t of typeChangeInstants(model, from + 1, from + days * 86400)) all.push(offsetAt(model, t));
  const pairs = [...new Map(all.map((p) => [`${p.offset}|${p.abbr}`, p])).values()];
  return { pairs, changesOffset: new Set(all.map((p) => p.offset)).size > 1 };
}

function joinAnd(items: string[]): string {
  return items.length <= 2 ? items.join(' and ') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

const label = (p: LocalType) => `${formatOffset(p.offset)} (${p.abbr})`;

/**
 * A release-level description of a differing zone: when the releases first disagree, and what each
 * release does over the following DIFF_HORIZON_DAYS. It says nothing about any appointment.
 */
function describe(dsA: Dataset, dsB: Dataset, zoneId: string, b: Behaviour, w: DiffWindow): string {
  const mA = modelOf(dsA, zoneId);
  const mB = modelOf(dsB, zoneId);
  const relA = `tz ${dsA.provenance.release}`;
  const relB = `tz ${dsB.provenance.release}`;
  if (!mA || !mB) return `${relA} and ${relB} differ for ${zoneId}.`;
  const sameOffset = offsetAt(mA, b.first).offset === offsetAt(mB, b.first).offset;
  const lead = sameOffset
    ? `From ${day(b.first)} (UTC), the releases give ${zoneId} the same offset but different abbreviations.`
    : `From ${day(b.first)} (UTC), the releases disagree about ${zoneId}.`;
  const span = horizonWords(DIFF_HORIZON_DAYS);
  const each = (rel: string, m: ZoneModel) => {
    const { pairs, changesOffset } = rulesInForce(m, b.first, DIFF_HORIZON_DAYS);
    return changesOffset
      ? `${rel} switches between ${joinAnd(pairs.map(label))}`
      : pairs.length === 1
        ? `${rel} stays on ${label(pairs[0])} for the whole ${span}`
        : `${rel} stays on ${formatOffset(pairs[0].offset)} for the whole ${span}, named ${joinAnd(pairs.map((p) => p.abbr))}`;
  };
  const end = b.until === null ? `The difference continues to the end of the compared range (${w.toYear}).` : `The releases agree again from ${day(b.until)} (UTC).`;
  return `${lead} In the ${span} that follows, ${each(relA, mA)}; ${each(relB, mB)}. ${end}`;
}

function modelOf(ds: Dataset, zoneId: string): ZoneModel | null {
  try {
    return getZone(ds, zoneId);
  } catch (err) {
    if (err instanceof ZoneAbsentError) return null;
    throw err;
  }
}

/** One stretch of a zone's timeline during which a single offset and abbreviation are in force. */
export interface TimelineSegment {
  /** First instant of the stretch (unix seconds). */
  from: number;
  /** First instant after the stretch (unix seconds). */
  to: number;
  offset: number;
  abbr: string;
}

export interface ZoneTimeline {
  zoneId: string;
  /** Start and end of the drawn window (unix seconds). */
  from: number;
  to: number;
  a: TimelineSegment[];
  b: TimelineSegment[];
}

function segmentsOf(m: ZoneModel, from: number, to: number): TimelineSegment[] {
  const points = [from, ...typeChangeInstants(m, from + 1, to - 1).filter((t) => t > from && t < to), to];
  const out: TimelineSegment[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const t = offsetAt(m, points[i]);
    const last = out[out.length - 1];
    if (last && last.offset === t.offset && last.abbr === t.abbr) last.to = points[i + 1];
    else out.push({ from: points[i], to: points[i + 1], offset: t.offset, abbr: t.abbr });
  }
  return out;
}

/**
 * The offsets in force for one zone under each release, from `daysBefore` days before `first` to
 * `daysAfter` days after it. Used to draw the "old rules / new rules" lanes. Null when a release lacks the zone.
 */
export function zoneTimeline(dsA: Dataset, dsB: Dataset, zoneId: string, first: number, daysBefore = 30, daysAfter = DIFF_HORIZON_DAYS): ZoneTimeline | null {
  const mA = modelOf(dsA, zoneId);
  const mB = modelOf(dsB, zoneId);
  if (!mA || !mB) return null;
  const from = first - daysBefore * 86400;
  const to = first + daysAfter * 86400;
  return { zoneId, from, to, a: segmentsOf(mA, from, to), b: segmentsOf(mB, from, to) };
}
/**
 * Compare every zone of two datasets: which zones behave differently within
 * the window, from when, and which Names were added or removed. The result
 * depends only on the two datasets.
 */
export function diffReleases(dsA: Dataset, dsB: Dataset, w: DiffWindow = DEFAULT_WINDOW): ReleaseDiff {
  const namesA = Object.keys(dsA.zones);
  const namesB = Object.keys(dsB.zones);
  const inB = new Set(namesB);
  const inA = new Set(namesA);
  const both = namesA.filter((n) => inB.has(n)).sort();
  const added = namesB.filter((n) => !inA.has(n)).sort();
  const removed = namesA.filter((n) => !inB.has(n)).sort();

  // A link is grouped under its target when both releases link it to the same target and its data equals the target's in both.
  const groupedUnder = (name: string): string | null => {
    const tA = dsA.links?.[name];
    const tB = dsB.links?.[name];
    if (!tA || tA !== tB || !(tA in dsA.zones) || !(tA in dsB.zones)) return null;
    return sameData(dsA.zones[name], dsA.zones[tA]) && sameData(dsB.zones[name], dsB.zones[tA]) ? tA : null;
  };
  const rootOf = (name: string): string => {
    let cur = name;
    for (let guard = 0; guard < 8; guard++) {
      const up = groupedUnder(cur);
      if (!up) return cur;
      cur = up;
    }
    return cur;
  };

  const aliases = new Map<string, string[]>();
  const entities: string[] = [];
  for (const n of both) {
    const root = rootOf(n);
    if (root === n) entities.push(n);
    else aliases.set(root, [...(aliases.get(root) ?? []), n]);
  }

  const differing: ZoneDiff[] = [];
  for (const zoneId of entities) {
    // Identical compiled data cannot behave differently; only the rest is evaluated.
    if (dsA.zones[zoneId] === dsB.zones[zoneId]) continue;
    const mA = modelOf(dsA, zoneId);
    const mB = modelOf(dsB, zoneId);
    if (!mA || !mB) continue;
    const b = behaviourDifference(mA, mB, w);
    if (!b) continue;
    differing.push({
      zoneId,
      aliases: (aliases.get(zoneId) ?? []).sort(),
      first: b.first,
      until: b.until,
      description: describe(dsA, dsB, zoneId, b, w),
    });
  }
  differing.sort((p, q) => p.first - q.first || (p.zoneId < q.zoneId ? -1 : 1));
  return {
    releaseA: dsA.provenance.release,
    releaseB: dsB.provenance.release,
    window: w,
    compared: entities.length,
    namesCompared: both.length,
    differing,
    added,
    removed,
  };
}

/** One-line summary of a release diff, e.g. "1 of 341 zones behaves differently between tz 2026a and tz 2026b". */
export function diffSentence(d: Pick<ReleaseDiff, 'differing' | 'compared' | 'releaseA' | 'releaseB'>): string {
  const n = d.differing.length;
  if (n === 0) return `No zone behaves differently between tz ${d.releaseA} and tz ${d.releaseB} (${d.compared} zones compared)`;
  return `${n} of ${d.compared} zones ${n === 1 ? 'behaves' : 'behave'} differently between tz ${d.releaseA} and tz ${d.releaseB}`;
}
