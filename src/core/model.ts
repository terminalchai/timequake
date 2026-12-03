import type { ZoneData } from './types';
import { evalPosix, parsePosixTz, posixEventsForYear, utcYear, type PosixTz } from './posix';

/**
 * Runtime transition model built from compiled TZif data.
 * Never consults Intl or the host Date zone database.
 */
export interface ZoneModel {
  id: string;
  data: ZoneData;
  posix: PosixTz | null;
}

export interface LocalType {
  offset: number;
  isDst: 0 | 1;
  abbr: string;
}

export interface OffsetChange {
  at: number;
  before: LocalType;
  after: LocalType;
}

export function compileZone(id: string, data: ZoneData): ZoneModel {
  return { id, data, posix: data.footer ? parsePosixTz(data.footer) : null };
}

function typeAt(data: ZoneData, i: number): LocalType {
  const [offset, isDst, abbr] = data.types[i];
  return { offset, isDst, abbr };
}

/** Index of the last transition at or before `u`, or -1. */
function lastIndexAtOrBefore(at: number[], u: number): number {
  let lo = 0;
  let hi = at.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (at[mid] <= u) {
      found = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return found;
}

/** The local time type in effect at a UTC instant (unix seconds). */
export function offsetAt(model: ZoneModel, u: number): LocalType {
  const { data, posix } = model;
  const n = data.at.length;
  if (n === 0) return posix ? evalPosix(posix, u) : typeAt(data, data.initial);
  const i = lastIndexAtOrBefore(data.at, u);
  if (i < 0) return typeAt(data, data.initial);
  if (i === n - 1 && posix) return evalPosix(posix, u);
  return typeAt(data, data.idx[i]);
}

/** Instants in [from, to] where the explicit table or the POSIX footer rule may change the type in force. */
function candidateInstants(model: ZoneModel, from: number, to: number): Set<number> {
  const { data, posix } = model;
  const candidates = new Set<number>();
  let i = Math.max(0, lastIndexAtOrBefore(data.at, from));
  for (; i < data.at.length && data.at[i] <= to; i++) {
    if (data.at[i] >= from) candidates.add(data.at[i]);
  }
  const last = data.at.length ? data.at[data.at.length - 1] : -Infinity;
  if (posix?.dst && to > last) {
    const y0 = utcYear(Math.max(from, Number.isFinite(last) ? last : from)) - 1;
    const y1 = utcYear(to) + 1;
    for (let y = y0; y <= y1; y++) {
      for (const e of posixEventsForYear(posix, y)) {
        if (e.at > last && e.at >= from && e.at <= to) candidates.add(e.at);
      }
    }
  }
  return candidates;
}

/**
 * Every instant in [from, to] where the UT offset changes, from the explicit
 * table and from the POSIX footer rule past the last explicit transition.
 */
export function offsetChangesBetween(model: ZoneModel, from: number, to: number): OffsetChange[] {
  const out: OffsetChange[] = [];
  for (const at of [...candidateInstants(model, from, to)].sort((p, q) => p - q)) {
    const before = offsetAt(model, at - 1);
    const after = offsetAt(model, at);
    if (before.offset !== after.offset) out.push({ at, before, after });
  }
  return out;
}

/**
 * Every instant in [from, to] where the pair (UT offset, abbreviation) in
 * force changes. Between two such instants the pair is constant.
 */
export function typeChangeInstants(model: ZoneModel, from: number, to: number): number[] {
  const out: number[] = [];
  for (const at of [...candidateInstants(model, from, to)].sort((p, q) => p - q)) {
    const before = offsetAt(model, at - 1);
    const after = offsetAt(model, at);
    if (before.offset !== after.offset || before.abbr !== after.abbr) out.push(at);
  }
  return out;
}