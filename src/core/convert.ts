import type { LocalTime } from './types';
import { offsetAt, type ZoneModel } from './model';
import { toWallClock } from './resolver';

export interface LocalView {
  local: LocalTime;
  offsetSeconds: number;
  abbr: string;
}

/**
 * The local time shown on a clock in a zone at a UTC instant (unix seconds),
 * using only that zone's compiled transition data. This is the inverse of
 * `resolve()` for exact and overlap results.
 */
export function utcToLocal(model: ZoneModel, utcSeconds: number): LocalView {
  const t = offsetAt(model, utcSeconds);
  return { local: toWallClock(utcSeconds, t.offset), offsetSeconds: t.offset, abbr: t.abbr };
}
