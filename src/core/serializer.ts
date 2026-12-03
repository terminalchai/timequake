import type { Schedule } from './types';
import { toCsvText } from './csv';
import { CSV_COLUMNS } from './importer';
import { toFields } from './validate';

export function toJson(schedule: Schedule): string {
  return JSON.stringify({ appointments: schedule.map(toFields) }, null, 2) + '\n';
}

export function toCsv(schedule: Schedule): string {
  const rows = schedule.map((a) => {
    const f = toFields(a);
    return CSV_COLUMNS.map((c) => f[c]);
  });
  return toCsvText([[...CSV_COLUMNS], ...rows]);
}

/** A CSV file with the header and one example row, for people starting their own schedule. */
export function csvTemplate(): string {
  return toCsv([
    { id: 'example-1', title: 'Example appointment', local: { year: 2026, month: 12, day: 4, hour: 9, minute: 0 }, zoneId: 'America/Vancouver' },
  ]);
}
