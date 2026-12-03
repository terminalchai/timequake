import type { Schedule } from './types';
import { parseCsv } from './csv';
import { validateFields, type AppointmentFields } from './validate';

export const MAX_IMPORT_BYTES = 1024 * 1024;
export const MAX_APPOINTMENTS = 1000;
export const CSV_COLUMNS = ['id', 'title', 'date', 'time', 'zone'] as const;

export interface ImportError {
  /** "row 3", "appointments[2].date", "header", or "file". */
  location: string;
  message: string;
}

export type ImportResult = { ok: true; schedule: Schedule } | { ok: false; errors: ImportError[] };

const BYTES_MSG = `Import exceeds the 1 MB limit (1,048,576 bytes).`;
const COUNT_MSG = `Import exceeds the ${MAX_APPOINTMENTS}-appointment limit.`;

function byteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

/** Validate rows and collect every error; the caller's schedule is never touched. */
function buildSchedule(rows: { location: string; fields: AppointmentFields }[]): ImportResult {
  const errors: ImportError[] = [];
  const schedule: Schedule = [];
  const seen = new Set<string>();
  for (const row of rows) {
    const v = validateFields(row.fields);
    if (!v.ok) {
      for (const [field, message] of Object.entries(v.errors)) {
        errors.push({ location: `${row.location}.${field}`, message });
      }
      continue;
    }
    if (seen.has(v.appointment.id)) {
      errors.push({ location: `${row.location}.id`, message: `Duplicate id "${v.appointment.id}".` });
      continue;
    }
    seen.add(v.appointment.id);
    schedule.push(v.appointment);
  }
  return errors.length ? { ok: false, errors } : { ok: true, schedule };
}

/**
 * JSON format: `{ "appointments": [{ "id", "title", "date", "time", "zone" }] }`
 * (a bare array of appointments is also accepted).
 */
export function importJson(text: string): ImportResult {
  if (byteLength(text) > MAX_IMPORT_BYTES) return { ok: false, errors: [{ location: 'file', message: BYTES_MSG }] };
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (err) {
    return { ok: false, errors: [{ location: 'file', message: `Invalid JSON: ${(err as Error).message}` }] };
  }
  const list = Array.isArray(data)
    ? data
    : data && typeof data === 'object' && Array.isArray((data as { appointments?: unknown }).appointments)
      ? (data as { appointments: unknown[] }).appointments
      : null;
  if (!list) {
    return { ok: false, errors: [{ location: 'file', message: 'Expected an object with an "appointments" array.' }] };
  }
  if (list.length > MAX_APPOINTMENTS) return { ok: false, errors: [{ location: 'file', message: COUNT_MSG }] };
  const errors: ImportError[] = [];
  const rows: { location: string; fields: AppointmentFields }[] = [];
  list.forEach((item, i) => {
    const location = `appointments[${i}]`;
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      errors.push({ location, message: 'Expected an object.' });
      return;
    }
    const o = item as Record<string, unknown>;
    const str = (k: string) => (typeof o[k] === 'string' ? (o[k] as string) : (undefined as unknown as string));
    rows.push({ location, fields: { id: str('id'), title: str('title'), date: str('date'), time: str('time'), zone: str('zone') } });
  });
  const result = buildSchedule(rows);
  if (errors.length) return { ok: false, errors: [...errors, ...(result.ok ? [] : result.errors)] };
  return result;
}

/** CSV format: header `id,title,date,time,zone` (any column order), RFC 4180 quoting. */
export function importCsv(text: string): ImportResult {
  if (byteLength(text) > MAX_IMPORT_BYTES) return { ok: false, errors: [{ location: 'file', message: BYTES_MSG }] };
  const parsed = parseCsv(text);
  if ('error' in parsed) return { ok: false, errors: [{ location: 'file', message: `Invalid CSV: ${parsed.error}` }] };
  const [header, ...body] = parsed.records;
  if (!header) return { ok: false, errors: [{ location: 'header', message: 'The CSV is empty.' }] };
  const names = header.fields.map((h) => h.trim().toLowerCase());
  const missing = CSV_COLUMNS.filter((c) => !names.includes(c));
  if (missing.length) {
    return { ok: false, errors: [{ location: 'header', message: `Missing column(s): ${missing.join(', ')}.` }] };
  }
  if (body.length > MAX_APPOINTMENTS) return { ok: false, errors: [{ location: 'file', message: COUNT_MSG }] };
  const col = Object.fromEntries(CSV_COLUMNS.map((c) => [c, names.indexOf(c)])) as Record<(typeof CSV_COLUMNS)[number], number>;
  const errors: ImportError[] = [];
  const rows = body.map((rec, i) => {
    const location = `row ${i + 1} (line ${rec.line})`;
    if (rec.fields.length !== names.length) {
      errors.push({ location, message: `Expected ${names.length} fields, found ${rec.fields.length}.` });
    }
    const get = (c: (typeof CSV_COLUMNS)[number]) => rec.fields[col[c]] ?? '';
    return { location, fields: { id: get('id'), title: get('title'), date: get('date').trim(), time: get('time').trim(), zone: get('zone').trim() } };
  });
  const result = buildSchedule(rows);
  if (errors.length) return { ok: false, errors: [...errors, ...(result.ok ? [] : result.errors)] };
  return result;
}

/** Pick the importer from a file name or the text's first character. */
export function importAuto(text: string, fileName = ''): ImportResult {
  if (/\.json$/i.test(fileName)) return importJson(text);
  if (/\.csv$/i.test(fileName)) return importCsv(text);
  return /^\s*[[{]/.test(text) ? importJson(text) : importCsv(text);
}
