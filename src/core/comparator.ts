import type { Appointment, Comparison, ComparisonEntry, Dataset, PerDataset, Schedule } from './types';
import { getZone, ZoneAbsentError } from './zones';
import { resolve } from './resolver';

export function resolveIn(dataset: Dataset, appt: Appointment): PerDataset {
  let model;
  try {
    model = getZone(dataset, appt.zoneId);
  } catch (err) {
    if (err instanceof ZoneAbsentError) {
      return { status: 'absent', utcSeconds: null, offsetSeconds: null, abbr: null };
    }
    throw err;
  }
  const r = resolve(model, appt.local);
  const out: PerDataset = {
    status: r.status,
    utcSeconds: r.utcSeconds,
    offsetSeconds: r.offsetSeconds,
    abbr: r.abbr,
  };
  if (r.altUtcSeconds !== undefined) {
    out.altUtcSeconds = r.altUtcSeconds;
    out.altOffsetSeconds = r.altOffsetSeconds;
    out.altAbbr = r.altAbbr;
  }
  return out;
}

/**
 * Resolve every appointment under both datasets. One entry per appointment,
 * in schedule order. Every verdict comes from Resolver output.
 */
export function compare(schedule: Schedule, dsA: Dataset, dsB: Dataset): Comparison {
  const entries: ComparisonEntry[] = schedule.map((appt) => {
    const a = resolveIn(dsA, appt);
    const b = resolveIn(dsB, appt);
    const shiftMinutes =
      a.utcSeconds !== null && b.utcSeconds !== null ? (b.utcSeconds - a.utcSeconds) / 60 : null;
    const shifted = (shiftMinutes !== null && shiftMinutes !== 0) || a.status !== b.status;
    return {
      appointmentId: appt.id,
      title: appt.title,
      local: { ...appt.local },
      zoneId: appt.zoneId,
      a,
      b,
      shiftMinutes,
      shifted,
    };
  });
  return {
    releaseA: dsA.provenance.release,
    releaseB: dsB.provenance.release,
    entries,
    shiftedCount: entries.filter((e) => e.shifted).length,
    totalCount: entries.length,
  };
}
