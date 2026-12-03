import type { LocalTime, Resolution } from './types';
import { daysFromCivil } from './posix';
import { offsetAt, offsetChangesBetween, type ZoneModel } from './model';

const DAY = 86400;

/** Wall-clock time read as if it were UTC, in seconds. */
export function localSeconds(t: LocalTime): number {
  return daysFromCivil(t.year, t.month, t.day) * DAY + t.hour * 3600 + t.minute * 60;
}

/** Wall-clock time at `utcSeconds` under a fixed UT offset (seconds). */
export function toWallClock(utcSeconds: number, offsetSeconds: number): LocalTime {
  const d = new Date((utcSeconds + offsetSeconds) * 1000);
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    hour: d.getUTCHours(),
    minute: d.getUTCMinutes(),
  };
}

/**
 * Resolve a wall-clock time in a zone to a UTC instant.
 * - exact: one instant has this wall-clock time.
 * - overlap: two instants do; the earlier is primary, the later is `alt*`.
 * - gap: none do; the offset in effect before the transition is applied.
 */
export function resolve(model: ZoneModel, local: LocalTime): Resolution {
  const L = localSeconds(local);
  // UT offsets stay within ±26 h, so ±2 days covers every relevant change.
  const changes = offsetChangesBetween(model, L - 2 * DAY, L + 2 * DAY);
  const offsets = new Set<number>([offsetAt(model, L).offset]);
  for (const c of changes) {
    offsets.add(c.before.offset);
    offsets.add(c.after.offset);
  }

  const valid = new Map<number, { u: number; offset: number; abbr: string }>();
  for (const o of offsets) {
    const u = L - o;
    const t = offsetAt(model, u);
    if (t.offset === o && !valid.has(u)) valid.set(u, { u, offset: o, abbr: t.abbr });
  }
  const hits = [...valid.values()].sort((p, q) => p.u - q.u);

  if (hits.length === 1) {
    const [h] = hits;
    return { utcSeconds: h.u, offsetSeconds: h.offset, status: 'exact', abbr: h.abbr };
  }
  if (hits.length >= 2) {
    const first = hits[0];
    const last = hits[hits.length - 1];
    return {
      utcSeconds: first.u,
      offsetSeconds: first.offset,
      status: 'overlap',
      abbr: first.abbr,
      altUtcSeconds: last.u,
      altOffsetSeconds: last.offset,
      altAbbr: last.abbr,
    };
  }
  const gap = changes.find(
    (c) => c.after.offset > c.before.offset && c.at + c.before.offset <= L && L < c.at + c.after.offset,
  );
  if (!gap) throw new Error(`Cannot resolve ${L} in ${model.id}`);
  return {
    utcSeconds: L - gap.before.offset,
    offsetSeconds: gap.before.offset,
    status: 'gap',
    abbr: gap.before.abbr,
  };
}
