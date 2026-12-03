import { describe, expect, it } from 'vitest';
import { compare } from '../src/core/comparator';
import { sampleSchedule } from '../src/core/sample';
import { datasetA, datasetB, getZone } from '../src/data/loader';
import { offsetAt, offsetChangesBetween } from '../src/core/model';
import { consequence, headline, statusPlain, viewerViews, whyItMoves } from '../src/core/explain';
import { elsewhereSentence, summarySentence } from '../src/core/analysis';
import { formatOffset, formatUtc } from '../src/core/format';
import { csvTemplate } from '../src/core/serializer';
import { importAuto } from '../src/core/importer';
import type { ComparisonEntry, PerDataset, ResolutionStatus } from '../src/core/types';

const per = (status: ResolutionStatus, utc = 0): PerDataset => ({ status, utcSeconds: utc, offsetSeconds: 0, abbr: 'X' });
function entry(shiftMinutes: number, a: ResolutionStatus = 'exact', b: ResolutionStatus = 'exact'): ComparisonEntry {
  return {
    appointmentId: 'x', title: 'x', local: { year: 2026, month: 1, day: 1, hour: 9, minute: 0 }, zoneId: 'Z',
    a: per(a, 0), b: per(b, shiftMinutes * 60), shiftMinutes, shifted: shiftMinutes !== 0 || a !== b,
  };
}

describe('headline wording', () => {
  it('says earlier, later, and no change in plain words', () => {
    expect(headline(entry(-60))).toBe('Moves 1 hour earlier');
    expect(headline(entry(30))).toBe('Moves 30 minutes later');
    expect(headline(entry(-90))).toBe('Moves 1 hour 30 minutes earlier');
    expect(headline(entry(120))).toBe('Moves 2 hours later');
    expect(headline(entry(0))).toBe('No change');
  });

  it('describes status-only changes in plain words', () => {
    expect(headline(entry(0, 'overlap', 'exact'))).toBe('Same moment, but this local time no longer happens twice');
    expect(headline(entry(0, 'gap', 'exact'))).toBe('Same moment, but this local time is no longer skipped');
    expect(headline(entry(0, 'exact', 'overlap'))).toBe('Same moment, but this local time now happens twice');
    expect(headline(entry(0, 'exact', 'gap'))).toBe('Same moment, but this local time is now skipped');
  });

  it('words gap and overlap with the technical term kept separate', () => {
    expect(statusPlain('gap')).toEqual({ plain: 'This local time does not exist that day (clocks jump forward).', term: 'Gap' });
    expect(statusPlain('overlap')).toEqual({ plain: 'This local time happens twice that day (clocks go back).', term: 'Overlap' });
  });

  it('writes the verdict sentence', () => {
    const k = (moves: number, recheck: number, elsewhere: number, same: number) => ({ moves, recheck, elsewhere, same });
    expect(summarySentence(k(2, 1, 0, 5), 8)).toBe('3 of 8 appointments are affected: 2 move, 1 needs a check.');
    expect(summarySentence(k(1, 0, 0, 0), 1)).toBe('1 of 1 appointment is affected: 1 moves.');
    expect(summarySentence(k(0, 2, 1, 1), 4)).toBe('2 of 4 appointments are affected: 2 need a check.');
    expect(summarySentence(k(2, 0, 4, 2), 8)).toBe('2 of 8 appointments are affected: 2 move.');
    expect(summarySentence(k(0, 0, 4, 4), 8)).toBe('Nothing moves.');
    expect(summarySentence(k(0, 0, 0, 8), 8)).toBe('Nothing is affected.');
    const more = (n: number, zones: string[]) => elsewhereSentence({ elsewhere: n, elsewhereZones: zones });
    expect(more(0, [])).toBeNull();
    expect(more(4, ['America/Vancouver'])).toBe('4 more keep their moment but show a different local time on clocks in America/Vancouver.');
    expect(more(1, ['A', 'B'])).toBe('1 more keeps its moment but shows a different local time on clocks in A and B.');
    expect(more(2, ['A', 'B', 'C', 'D', 'E'])).toBe('2 more keep their moment but show a different local time on clocks in A, B, C and 2 more zones.');
    expect(summarySentence(k(0, 0, 0, 0), 0)).toBe('No valid appointments to compare.');
  });

  it('reads real sample entries from the bundled datasets', () => {
    const c = compare(sampleSchedule(), datasetA, datasetB);
    const van = c.entries.find((e) => e.appointmentId === 'van-standup')!;
    const fall = c.entries.find((e) => e.appointmentId === 'van-fallback')!;
    const lon = c.entries.find((e) => e.appointmentId === 'lon-sync')!;
    expect(headline(van)).toBe('Moves 1 hour earlier');
    expect(consequence(van)).toContain(`from ${formatUtc(van.a.utcSeconds!)} to ${formatUtc(van.b.utcSeconds!)}`);
    expect(fall.a.status).toBe('overlap');
    expect(headline(fall)).toBe('Same moment, but this local time no longer happens twice');
    expect(headline(lon)).toBe('No change');
  });

  it('finds a real gap that moves (clocks jump forward under 2026a only)', () => {
    const [e] = compare(
      [{ id: 'g', title: 'Gap', local: { year: 2027, month: 3, day: 14, hour: 2, minute: 30 }, zoneId: 'America/Vancouver' }],
      datasetA,
      datasetB,
    ).entries;
    expect(e.a.status).toBe('gap');
    expect(statusPlain(e.a.status).plain).toContain('does not exist');
    expect(headline(e)).toMatch(/^Moves/);
  });
});

describe('why it moves, read from the datasets', () => {
  const c = compare(sampleSchedule(), datasetA, datasetB);
  const find = (id: string) => c.entries.find((e) => e.appointmentId === id)!;

  it('reports the offsets in force and the next change under each release', () => {
    const e = find('van-standup');
    const why = whyItMoves(datasetA, datasetB, e);
    const mA = getZone(datasetA, e.zoneId);
    const mB = getZone(datasetB, e.zoneId);
    const tA = offsetAt(mA, e.a.utcSeconds!);
    const tB = offsetAt(mB, e.b.utcSeconds!);
    expect(why.a).toMatchObject({ offsetSeconds: tA.offset, abbr: tA.abbr });
    expect(why.b).toMatchObject({ offsetSeconds: tB.offset, abbr: tB.abbr });

    const horizon = 730 * 86400;
    const nextA = offsetChangesBetween(mA, e.a.utcSeconds! + 1, e.a.utcSeconds! + horizon)[0];
    const nextB = offsetChangesBetween(mB, e.b.utcSeconds! + 1, e.b.utcSeconds! + horizon)[0];
    const s = why.sentence!;
    expect(s).toContain(`${formatOffset(tA.offset)} (${tA.abbr})`);
    expect(s).toContain(`${formatOffset(tB.offset)} (${tB.abbr})`);
    if (nextA) expect(s).toContain(formatUtc(nextA.at).slice(0, 10));
    if (!nextB) expect(s).toContain('no offset change in the next 2 years');

    // Where the releases start to disagree, found by scanning the data hour by hour.
    let u = e.a.utcSeconds!;
    while (offsetAt(mA, u - 3600).offset !== offsetAt(mB, u - 3600).offset) u -= 3600;
    expect(s).toContain(`From ${formatUtc(u).slice(0, 10)} (UTC)`);
  });

  it('describes a status-only difference from the data', () => {
    const e = find('van-fallback');
    const why = whyItMoves(datasetA, datasetB, e);
    expect(why.sentence).not.toBeNull();
    expect(why.a!.next).not.toBeNull();
    expect(why.b!.next).toBeNull();
    expect(why.sentence).toContain(formatUtc(why.a!.next!.at).slice(0, 10));
  });

  it('says nothing about a difference when the releases agree', () => {
    const e = find('tyo-retro');
    const why = whyItMoves(datasetA, datasetB, e);
    expect(why.sentence).toBeNull();
    expect(why.a!.offsetSeconds).toBe(e.a.offsetSeconds);
  });
});

describe('viewer zones', () => {
  it('converts the appointment to other zones from the schedule with the matching dataset', () => {
    const c = compare(sampleSchedule(), datasetA, datasetB);
    const van = c.entries.find((e) => e.appointmentId === 'van-standup')!;
    const views = viewerViews(datasetA, datasetB, van, c.entries.map((e) => e.zoneId));
    expect(views.map((v) => v.zoneId)).toEqual(['America/Los_Angeles', 'America/Whitehorse', 'Europe/London']);
    const la = views[0];
    const wantBefore = offsetAt(getZone(datasetA, la.zoneId), van.a.utcSeconds!);
    const wantAfter = offsetAt(getZone(datasetB, la.zoneId), van.b.utcSeconds!);
    expect(la.before.offsetSeconds).toBe(wantBefore.offset);
    expect(la.after.offsetSeconds).toBe(wantAfter.offset);
    expect(la.before.local.hour).toBe(9);
    expect(la.after.local.hour).toBe(8);
    expect(la.differs).toBe(true);
  });

  it('returns nothing when no other zone qualifies', () => {
    const c = compare(sampleSchedule(), datasetA, datasetB);
    const van = c.entries[0];
    expect(viewerViews(datasetA, datasetB, van, [van.zoneId, 'Mars/Base'])).toEqual([]);
  });
});

describe('CSV template', () => {
  it('is accepted by the importer', () => {
    const r = importAuto(csvTemplate(), 'timequake-template.csv');
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.schedule).toHaveLength(1);
  });
});
