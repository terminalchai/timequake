import type { Appointment, LocalTime } from './types';

/** Flat, string-typed appointment fields as edited in the UI or imported. */
export interface AppointmentFields {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  zone: string;
}

export type FieldName = keyof AppointmentFields;
export type FieldErrors = Partial<Record<FieldName, string>>;

export const MIN_YEAR = 1900;
export const MAX_YEAR = 2199;
const ZONE_RE = /^[A-Za-z0-9_+-]+(\/[A-Za-z0-9_+-]+)*$/;

export function pad(n: number, width = 2): string {
  return String(n).padStart(width, '0');
}

export function formatDate(t: LocalTime): string {
  return `${pad(t.year, 4)}-${pad(t.month)}-${pad(t.day)}`;
}

export function formatTime(t: LocalTime): string {
  return `${pad(t.hour)}:${pad(t.minute)}`;
}

export function toFields(a: Appointment): AppointmentFields {
  return { id: a.id, title: a.title, date: formatDate(a.local), time: formatTime(a.local), zone: a.zoneId };
}

function daysInMonth(y: number, m: number): number {
  return [31, (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
}

export function parseDate(s: string): { year: number; month: number; day: number } | string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (s === '') return 'Enter a date (YYYY-MM-DD).';
  if (!m) return 'Use the date format YYYY-MM-DD.';
  const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (year < MIN_YEAR || year > MAX_YEAR) return `Year must be between ${MIN_YEAR} and ${MAX_YEAR}.`;
  if (month < 1 || month > 12) return 'Month must be between 01 and 12.';
  if (day < 1 || day > daysInMonth(year, month)) return `${s} is not a calendar date.`;
  return { year, month, day };
}

export function parseTime(s: string): { hour: number; minute: number } | string {
  const m = /^(\d{2}):(\d{2})$/.exec(s);
  if (s === '') return 'Enter a time (HH:MM, 24-hour).';
  if (!m) return 'Use the 24-hour time format HH:MM.';
  const [hour, minute] = [Number(m[1]), Number(m[2])];
  if (hour > 23 || minute > 59) return `${s} is not a valid time.`;
  return { hour, minute };
}

/**
 * Validate one appointment's fields. `knownZones`, when given, also rejects
 * zones missing from the bundled datasets.
 */
export function validateFields(
  f: AppointmentFields,
  knownZones?: ReadonlySet<string>,
  /** The two release labels, for the unknown-zone message. */
  releases?: readonly [string, string],
): { ok: true; appointment: Appointment } | { ok: false; errors: FieldErrors } {
  const errors: FieldErrors = {};
  if (typeof f.id !== 'string' || f.id.trim() === '') errors.id = 'ID is required.';
  else if (f.id.length > 100) errors.id = 'ID must be 100 characters or fewer.';
  if (typeof f.title !== 'string' || f.title.trim() === '') errors.title = 'Title is required.';
  else if (f.title.length > 200) errors.title = 'Title must be 200 characters or fewer.';
  const date = typeof f.date === 'string' ? parseDate(f.date) : 'Date is required.';
  if (typeof date === 'string') errors.date = date;
  const time = typeof f.time === 'string' ? parseTime(f.time) : 'Time is required.';
  if (typeof time === 'string') errors.time = time;
  if (typeof f.zone !== 'string' || f.zone === '') errors.zone = 'Zone is required.';
  else if (!ZONE_RE.test(f.zone)) errors.zone = `"${f.zone}" is not an IANA zone identifier.`;
  else if (knownZones && !knownZones.has(f.zone)) {
    errors.zone = releases ? `${f.zone} is not in tz ${releases[0]} or tz ${releases[1]}.` : `${f.zone} is not in the bundled zone list.`;
  }
  if (Object.keys(errors).length || typeof date === 'string' || typeof time === 'string') {
    return { ok: false, errors };
  }
  return {
    ok: true,
    appointment: { id: f.id, title: f.title, local: { ...date, ...time }, zoneId: f.zone },
  };
}
