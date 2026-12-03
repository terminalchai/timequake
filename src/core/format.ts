import type { LocalTime, PerDataset } from './types';
import { formatDate, formatTime, pad } from './validate';

const MINUS = '\u2212';

/** ISO-8601 UTC instant at minute precision, e.g. 2026-12-04T17:00Z. */
export function formatUtc(utcSeconds: number): string {
  const d = new Date(utcSeconds * 1000);
  const base = `${pad(d.getUTCFullYear(), 4)}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
  return d.getUTCSeconds() ? `${base}:${pad(d.getUTCSeconds())}Z` : `${base}Z`;
}

/** UT offset such as UTC−08:00 (seconds shown only for LMT-style offsets). */
export function formatOffset(offsetSeconds: number, ascii = false): string {
  const sign = offsetSeconds < 0 ? (ascii ? '-' : MINUS) : '+';
  const abs = Math.abs(offsetSeconds);
  const h = Math.floor(abs / 3600);
  const m = Math.floor((abs % 3600) / 60);
  const s = abs % 60;
  return `UTC${sign}${pad(h)}:${pad(m)}${s ? `:${pad(s)}` : ''}`;
}

export function formatShift(minutes: number | null, ascii = false): string {
  if (minutes === null) return 'n/a';
  if (minutes === 0) return '0 min';
  const sign = minutes < 0 ? (ascii ? '-' : MINUS) : '+';
  const abs = Math.abs(minutes);
  const value = Number.isInteger(abs) ? String(abs) : abs.toFixed(2);
  return `${sign}${value} min`;
}

export function formatLocal(t: LocalTime): string {
  return `${formatDate(t)} ${formatTime(t)}`;
}

export function describePer(p: PerDataset): string {
  if (p.status === 'absent' || p.utcSeconds === null || p.offsetSeconds === null) return 'zone absent';
  return `${formatUtc(p.utcSeconds)} (${p.abbr}, ${formatOffset(p.offsetSeconds, true)}, ${p.status})`;
}

/** Short verdict, e.g. "Shifted −60 min" or "Shifted: overlap → exact". */
export function verdictLabel(e: { shifted: boolean; shiftMinutes: number | null; a: PerDataset; b: PerDataset }): string {
  if (!e.shifted) return 'No change';
  if ((e.shiftMinutes === 0 || e.shiftMinutes === null) && e.a.status !== e.b.status) {
    return `Shifted: ${e.a.status} \u2192 ${e.b.status}`;
  }
  return `Shifted ${formatShift(e.shiftMinutes)}`;
}
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** A local date and time the way a person says it: "Fri 4 Dec 2026, 09:00". UTC arithmetic only. */
export function readableLocal(t: LocalTime): string {
  const d = new Date(0);
  d.setUTCFullYear(t.year, t.month - 1, t.day);
  return `${WEEKDAYS[d.getUTCDay()]} ${t.day} ${MONTHS[t.month - 1]} ${t.year}, ${formatTime(t)}`;
}

export interface ReadableTimes {
  /** "17:00 UTC", or "4 Dec 17:00 UTC" when the two instants fall on different UTC dates. */
  a: string;
  b: string;
  datesDiffer: boolean;
}

const utcParts = (u: number) => {
  const d = new Date(u * 1000);
  const clock = `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}${d.getUTCSeconds() ? `:${pad(d.getUTCSeconds())}` : ''}`;
  return { year: d.getUTCFullYear(), key: `${d.getUTCFullYear()}-${d.getUTCMonth()}-${d.getUTCDate()}`, day: `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`, clock };
};

/**
 * Before and after as times a person reads. The date is shown on a side only when the two instants fall on
 * different UTC dates (and the year only when the years differ). An absent side reads "zone absent".
 */
export function readableTimes(aUtc: number | null, bUtc: number | null): ReadableTimes {
  if (aUtc === null || bUtc === null) {
    const one = (u: number | null) => (u === null ? 'zone absent' : `${utcParts(u).clock} UTC`);
    return { a: one(aUtc), b: one(bUtc), datesDiffer: false };
  }
  const pa = utcParts(aUtc);
  const pb = utcParts(bUtc);
  const datesDiffer = pa.key !== pb.key;
  const show = (p: ReturnType<typeof utcParts>) => (datesDiffer ? `${p.day}${pa.year !== pb.year ? ` ${p.year}` : ''} ${p.clock} UTC` : `${p.clock} UTC`);
  return { a: show(pa), b: show(pb), datesDiffer };
}

/** The UTC date of an instant the way a person says it: "Fri 4 Dec 2026". */
export function readableUtcDate(u: number): string {
  const d = new Date(u * 1000);
  return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}
