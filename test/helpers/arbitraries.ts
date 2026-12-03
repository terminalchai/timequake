import fc from 'fast-check';
import type { Appointment, LocalTime, Schedule } from '../../src/core/types';
import { datasetA, datasetB } from '../../src/data/loader';
import { sharedZoneIds, getZone } from '../../src/core/zones';
import { offsetChangesBetween, type OffsetChange } from '../../src/core/model';
import { daysFromCivil } from '../../src/core/posix';

export const zones = sharedZoneIds(datasetA, datasetB);

export const zoneArb = fc.oneof(
  { weight: 3, arbitrary: fc.constantFrom(...zones) },
  { weight: 1, arbitrary: fc.constant('America/Vancouver') },
);

export const localTimeArb = (minYear = 1970, maxYear = 2040): fc.Arbitrary<LocalTime> =>
  fc.record({
    year: fc.integer({ min: minYear, max: maxYear }),
    month: fc.integer({ min: 1, max: 12 }),
    day: fc.integer({ min: 1, max: 28 }),
    hour: fc.integer({ min: 0, max: 23 }),
    minute: fc.integer({ min: 0, max: 59 }),
  });

export const titleArb = fc
  .oneof(
    fc.string({ minLength: 1, maxLength: 40, unit: 'grapheme' }),
    fc.constantFrom('a,b', 'say "hi"', 'line\nbreak', 'cr\r\nlf', '<img src=x onerror=alert(1)>', ' padded ', 'x|y'),
  )
  .filter((s) => s.trim() !== '' && s.length <= 200);

export const appointmentArb: fc.Arbitrary<Appointment> = fc.record({
  id: fc.stringMatching(/^[A-Za-z0-9_-]{1,12}$/),
  title: titleArb,
  local: localTimeArb(1990, 2035),
  zoneId: zoneArb,
});

export const scheduleArb = (maxLength = 15): fc.Arbitrary<Schedule> =>
  fc.uniqueArray(appointmentArb, { selector: (a) => a.id, maxLength });

export const byId = <T extends { id?: string; appointmentId?: string }>(xs: T[]): T[] =>
  [...xs].sort((p, q) => ((p.id ?? p.appointmentId)! < (q.id ?? q.appointmentId)! ? -1 : 1));

/** Real offset changes (1970-2040) in the bundled zones, isolated from neighbours. */
function changes(kind: 'gap' | 'overlap'): { zoneId: string; change: OffsetChange; release: 'A' | 'B' }[] {
  const from = daysFromCivil(1970, 1, 1) * 86400;
  const to = daysFromCivil(2040, 12, 31) * 86400;
  const out: { zoneId: string; change: OffsetChange; release: 'A' | 'B' }[] = [];
  for (const [release, ds] of [['A', datasetA], ['B', datasetB]] as const) {
    for (const zoneId of zones) {
      const list = offsetChangesBetween(getZone(ds, zoneId), from, to);
      list.forEach((c, i) => {
        const delta = c.after.offset - c.before.offset;
        if ((kind === 'gap') !== delta > 0) return;
        if ((c.at + c.before.offset) % 60 !== 0 || (c.at + c.after.offset) % 60 !== 0) return;
        const prev = list[i - 1];
        const next = list[i + 1];
        if ((prev && c.at - prev.at < 3 * 86400) || (next && next.at - c.at < 3 * 86400)) return;
        out.push({ zoneId, change: c, release });
      });
    }
  }
  return out;
}

export const gapChanges = changes('gap');
export const overlapChanges = changes('overlap');

export function localFromSeconds(s: number): LocalTime {
  const d = new Date(s * 1000);
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    hour: d.getUTCHours(),
    minute: d.getUTCMinutes(),
  };
}

/** Appointments placed inside real gaps and overlaps of the bundled zones. */
export const insideChange = (kind: 'gap' | 'overlap'): fc.Arbitrary<Appointment> => {
  const pool = kind === 'gap' ? gapChanges : overlapChanges;
  return fc.record({ pick: fc.constantFrom(...pool), k: fc.integer({ min: 0, max: 29 }), n: fc.integer({ min: 0, max: 9999 }) }).map(({ pick, k, n }) => {
    const { change, zoneId } = pick;
    const base = kind === 'gap' ? change.at + change.before.offset : change.at + change.after.offset;
    return { id: `${kind}-${n}`, title: kind, zoneId, local: localFromSeconds(base + k * 60) };
  });
};

/** Overlaps in America/Vancouver from mid 2026, which tz 2026b no longer has. */
export const vancouverOverlap: fc.Arbitrary<Appointment> = fc
  .record({
    pick: fc.constantFrom(...overlapChanges.filter((c) => c.zoneId === 'America/Vancouver' && c.release === 'A' && c.change.at > Date.UTC(2026, 5, 1) / 1000)),
    k: fc.integer({ min: 0, max: 59 }),
    n: fc.integer({ min: 0, max: 9999 }),
  })
  .map(({ pick, k, n }) => ({
    id: `van-${n}`,
    title: 'Vancouver overlap',
    zoneId: 'America/Vancouver',
    local: localFromSeconds(pick.change.at + pick.change.after.offset + k * 60),
  }));

/** Schedules that mix random appointments with ones that land in real gaps and in tz 2026a-only overlaps. */
export const mixedSchedule = fc.uniqueArray(
  fc.oneof({ weight: 3, arbitrary: appointmentArb }, { weight: 2, arbitrary: vancouverOverlap }, { weight: 1, arbitrary: insideChange('gap') }),
  { selector: (a) => a.id, minLength: 1, maxLength: 10 },
);
