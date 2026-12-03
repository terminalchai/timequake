import type { ComparisonEntry, Dataset, LocalTime, PerDataset, ResolutionStatus } from './types';
import { getZone, ZoneAbsentError } from './zones';
import { offsetAt, offsetChangesBetween, type ZoneModel } from './model';
import { utcToLocal } from './convert';
import { formatDate, formatTime } from './validate';
import { formatOffset, formatUtc } from './format';

const DAY = 86400;
/** How far ahead (and back) the "why" text looks for offset changes. */
export const WHY_HORIZON_DAYS = 730;
const LOOKBACK_DAYS = 3 * 365;
/** At most this many other zones are shown under "What other people see" (more when they differ). */
export const MAX_VIEWERS = 3;

/** A span of days in words: 365 is "year", 730 is "2 years", anything else "N days". */
export function horizonWords(days: number): string {
  if (days % 365 !== 0) return `${days} days`;
  const years = days / 365;
  return years === 1 ? 'year' : `${years} years`;
}

/** "1 hour", "30 minutes", "1 hour 30 minutes". Minutes may be fractional (seconds are then shown). */
export function formatDuration(minutes: number): string {
  const totalSeconds = Math.round(Math.abs(minutes) * 60);
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  const parts: string[] = [];
  if (h) parts.push(`${h} ${h === 1 ? 'hour' : 'hours'}`);
  if (m) parts.push(`${m} ${m === 1 ? 'minute' : 'minutes'}`);
  if (s) parts.push(`${s} ${s === 1 ? 'second' : 'seconds'}`);
  return parts.length ? parts.join(' ') : '0 minutes';
}

/** Plain-language reading of a resolution status, with the technical term kept separate. */
export function statusPlain(status: ResolutionStatus | 'absent'): { plain: string; term: string } {
  switch (status) {
    case 'exact':
      return { plain: 'This local time happens once that day.', term: 'Exact' };
    case 'gap':
      return { plain: 'This local time does not exist that day (clocks jump forward).', term: 'Gap' };
    case 'overlap':
      return { plain: 'This local time happens twice that day (clocks go back).', term: 'Overlap' };
    default:
      return { plain: 'This zone is not in this release.', term: 'Zone absent' };
  }
}

/** "A", "A and B", "A, B and C", "A, B, C and 2 more zones". */
export function listZones(zones: readonly string[]): string {
  if (zones.length <= 1) return zones.join('');
  if (zones.length <= 3) return `${zones.slice(0, -1).join(', ')} and ${zones[zones.length - 1]}`;
  const rest = zones.length - 3;
  return `${zones.slice(0, 3).join(', ')} and ${rest} more ${rest === 1 ? 'zone' : 'zones'}`;
}
export interface DescribeOptions {
  /** Other schedule zones whose clock reads differently for the same moment. */
  elsewhere?: readonly string[];
  releaseA?: string;
  releaseB?: string;
}

const tzA = (o: DescribeOptions) => (o.releaseA ? `tz ${o.releaseA}` : 'the old release');
const tzB = (o: DescribeOptions) => (o.releaseB ? `tz ${o.releaseB}` : 'the new release');

function absentSide(e: ComparisonEntry): boolean {
  return e.a.status === 'absent' || e.b.status === 'absent';
}

function statusWord(s: ResolutionStatus | 'absent'): string {
  return s === 'gap' ? 'skipped' : s === 'overlap' ? 'happening twice' : s === 'exact' ? 'happening once' : 'absent';
}

/** "does not exist" or "happens twice", for a non-exact status. */
function statusVerb(s: ResolutionStatus | 'absent'): string {
  return s === 'gap' ? 'does not exist' : 'happens twice';
}

/** Plain description of what a skipped or repeated local time means for the instant. */
function statusSentences(e: ComparisonEntry, o: DescribeOptions): string[] {
  const one = (s: ResolutionStatus | 'absent', which: string): string =>
    s === 'gap'
      ? `Under ${which} this local time does not exist (clocks jump forward), so the offset from before the jump is applied.`
      : `Under ${which} this local time happens twice (clocks go back), so the earlier moment is used.`;
  const nonExact = (s: ResolutionStatus | 'absent') => s === 'gap' || s === 'overlap';
  if (nonExact(e.a.status) && e.a.status === e.b.status) return [one(e.a.status, 'both releases')];
  const out: string[] = [];
  if (nonExact(e.a.status)) out.push(one(e.a.status, tzA(o)));
  if (nonExact(e.b.status)) out.push(one(e.b.status, tzB(o)));
  return out;
}

/** The tail added to a "Moves ..." headline when a side is skipped or repeated. */
function statusTail(e: ComparisonEntry, o: DescribeOptions): string {
  const nonExact = (s: ResolutionStatus | 'absent') => s === 'gap' || s === 'overlap';
  if (nonExact(e.a.status) && e.a.status === e.b.status) return `, and this local time ${statusVerb(e.a.status)} under both releases`;
  const parts: string[] = [];
  if (nonExact(e.a.status)) parts.push(`${statusVerb(e.a.status)} under ${tzA(o)}`);
  if (nonExact(e.b.status)) parts.push(`${statusVerb(e.b.status)} under ${tzB(o)}`);
  return parts.length ? `, and this local time ${parts.join(' and ')}` : '';
}

/** Plain headline for one comparison entry. */
export function headline(e: ComparisonEntry, o: DescribeOptions = {}): string {
  if (absentSide(e)) return 'Cannot compare: zone missing from one release';
  if (e.shiftMinutes !== null && e.shiftMinutes !== 0) {
    return `Moves ${formatDuration(e.shiftMinutes)} ${e.shiftMinutes < 0 ? 'earlier' : 'later'}${statusTail(e, o)}`;
  }
  if (e.a.status !== e.b.status) {
    const a = e.a.status;
    const b = e.b.status;
    if (a === 'overlap' && b === 'exact') return 'Same moment, but this local time no longer happens twice';
    if (a === 'gap' && b === 'exact') return 'Same moment, but this local time is no longer skipped';
    if (a === 'exact' && b === 'overlap') return 'Same moment, but this local time now happens twice';
    if (a === 'exact' && b === 'gap') return 'Same moment, but this local time is now skipped';
    return `Same moment, but this local time goes from ${statusWord(a)} to ${statusWord(b)}`;
  }
  if (o.elsewhere && o.elsewhere.length) return `Same moment, but it shifts on clocks in ${listZones(o.elsewhere)}`;
  return 'No change';
}

/** Neutral note for a skipped or repeated local time that is the same under both releases. */
export function statusNote(e: ComparisonEntry): string | null {
  if (absentSide(e) || e.a.status !== e.b.status) return null;
  if (e.a.status === 'gap') return 'This local time does not exist that day under both releases.';
  if (e.a.status === 'overlap') return 'This local time happens twice that day under both releases.';
  return null;
}

/** One or two sentences on what the comparison means for people. */
export function consequence(e: ComparisonEntry, o: DescribeOptions = {}): string {
  if (absentSide(e) || e.a.utcSeconds === null || e.b.utcSeconds === null) {
    return `${e.zoneId} is not in both releases, so there is nothing to compare.`;
  }
  const time = formatTime(e.local);
  const from = formatUtc(e.a.utcSeconds);
  const to = formatUtc(e.b.utcSeconds);
  const statuses = statusSentences(e, o);
  const exact = statuses.length === 0;
  const stored = exact ? `The local time stays ${time} in ${e.zoneId}` : `The stored local time is ${time} in ${e.zoneId}`;
  const elsewhere = o.elsewhere && o.elsewhere.length ? o.elsewhere : [];

  if (e.shiftMinutes !== 0) {
    const lead = exact ? `${stored}, but the moment it happens changes.` : `${stored}. ${statuses.join(' ')}`;
    return `${lead} In UTC it goes from ${from} to ${to}, so everyone outside ${e.zoneId} sees it move.`;
  }
  if (e.a.status !== e.b.status) {
    const tail = elsewhere.length ? ` It also shifts on clocks in ${listZones(elsewhere)}.` : '';
    return `${stored} and the UTC moment stays ${from}. ${statuses.join(' ')} Only how that local time is read changes, so check anything that depends on which of the two moments is meant.${tail}`;
  }
  if (elsewhere.length) {
    return `${stored} and the UTC moment stays ${from}, so nothing changes in ${e.zoneId}. On clocks in ${listZones(elsewhere)} the same moment shows a different local time after the upgrade.`;
  }
  return `${stored} and the UTC moment stays ${from}. No clock in the zones of your schedule shows a difference.`;
}

export interface NextChange {
  at: number;
  toOffsetSeconds: number;
  toAbbr: string;
}

/** What one release says about the zone at the appointment's moment. */
export interface ReleaseRule {
  /** The offset in force at the resolved instant, or for a skipped time the offset from before the jump. */
  offsetSeconds: number;
  abbr: string;
  /** True when the local time is skipped (a gap): `offsetSeconds` is then the offset applied, and `next` is the jump itself. */
  skipped: boolean;
  /** The offset change that matters: the jump for a skipped time, otherwise the first change after the instant within the horizon. */
  next: NextChange | null;
}

export interface Why {
  a: ReleaseRule | null;
  b: ReleaseRule | null;
  /** One line per release, worded for the rule (skipped times are described as skipped). */
  lines: { a: string; b: string };
  /** Describes how the releases differ; null when they do not, or cannot be compared. */
  sentence: string | null;
}

function modelOf(ds: Dataset, zoneId: string): ZoneModel | null {
  try {
    return getZone(ds, zoneId);
  } catch (err) {
    if (err instanceof ZoneAbsentError) return null;
    throw err;
  }
}

function ruleFor(model: ZoneModel, p: PerDataset): ReleaseRule | null {
  if (p.utcSeconds === null || p.offsetSeconds === null || p.abbr === null) return null;
  if (p.status === 'gap') {
    // The resolver applied the offset from before the jump; the jump is the last such change at or before the resolved instant.
    const jumps = offsetChangesBetween(model, p.utcSeconds - 2 * DAY, p.utcSeconds).filter(
      (c) => c.before.offset === p.offsetSeconds && c.after.offset > c.before.offset,
    );
    const jump = jumps[jumps.length - 1];
    return {
      offsetSeconds: p.offsetSeconds,
      abbr: p.abbr,
      skipped: true,
      next: jump ? { at: jump.at, toOffsetSeconds: jump.after.offset, toAbbr: jump.after.abbr } : null,
    };
  }
  const c = offsetChangesBetween(model, p.utcSeconds + 1, p.utcSeconds + WHY_HORIZON_DAYS * DAY)[0];
  return {
    offsetSeconds: p.offsetSeconds,
    abbr: p.abbr,
    skipped: false,
    next: c ? { at: c.at, toOffsetSeconds: c.after.offset, toAbbr: c.after.abbr } : null,
  };
}

const off = (o: number, abbr: string) => `${formatOffset(o)} (${abbr})`;
const day = (u: number) => formatUtc(u).slice(0, 10);

function clause(r: ReleaseRule): string {
  if (r.skipped) {
    const jump = r.next
      ? `on ${day(r.next.at)} the clocks jump from ${off(r.offsetSeconds, r.abbr)} to ${off(r.next.toOffsetSeconds, r.next.toAbbr)}`
      : 'the clocks jump forward';
    return `skips this local time: ${jump}, so the offset from before the jump, ${off(r.offsetSeconds, r.abbr)}, is applied`;
  }
  return r.next
    ? `is on ${off(r.offsetSeconds, r.abbr)} at this time and switches to ${off(r.next.toOffsetSeconds, r.next.toAbbr)} on ${day(r.next.at)}`
    : `is on ${off(r.offsetSeconds, r.abbr)} and holds that single offset, with no offset change in the next ${horizonWords(WHY_HORIZON_DAYS)}`;
}

function lineFor(rule: ReleaseRule | null, release: string): string {
  if (!rule) return `tz ${release}: this zone is not in the release.`;
  if (rule.skipped) return `tz ${release}: this local time is skipped; ${off(rule.offsetSeconds, rule.abbr)}, the offset from before the jump, is applied.`;
  return `tz ${release}: ${off(rule.offsetSeconds, rule.abbr)} applies at this local time.`;
}

/**
 * Start of the run of time, ending at `u`, during which the two zone models
 * disagree about the UT offset. null when it reaches the start of the window.
 * Only meaningful when the models disagree at `u`.
 */
function divergenceStart(mA: ZoneModel, mB: ZoneModel, u: number): number | null {
  const from = u - LOOKBACK_DAYS * DAY;
  const points = new Set<number>();
  for (const m of [mA, mB]) for (const c of offsetChangesBetween(m, from, u)) points.add(c.at);
  const sorted = [...points].sort((p, q) => q - p);
  for (const p of sorted) {
    if (offsetAt(mA, p - 1).offset === offsetAt(mB, p - 1).offset) return p;
  }
  return null;
}

/**
 * Why a result differs between the releases for a zone, read only from the two
 * datasets: the offset in force, the next offset change under each release (or
 * the jump that skips the local time), and where the releases start to disagree.
 */
export function whyForZone(dsA: Dataset, dsB: Dataset, zoneId: string, a: PerDataset, b: PerDataset): Why {
  const mA = modelOf(dsA, zoneId);
  const mB = modelOf(dsB, zoneId);
  const ruleA = mA ? ruleFor(mA, a) : null;
  const ruleB = mB ? ruleFor(mB, b) : null;
  const lines = { a: lineFor(ruleA, dsA.provenance.release), b: lineFor(ruleB, dsB.provenance.release) };
  if (!mA || !mB || !ruleA || !ruleB || a.utcSeconds === null) return { a: ruleA, b: ruleB, lines, sentence: null };

  const sameOffset = ruleA.offsetSeconds === ruleB.offsetSeconds;
  const sameNext =
    (ruleA.next === null && ruleB.next === null) ||
    (ruleA.next !== null && ruleB.next !== null && ruleA.next.at === ruleB.next.at && ruleA.next.toOffsetSeconds === ruleB.next.toOffsetSeconds);
  if (sameOffset && sameNext && ruleA.skipped === ruleB.skipped) return { a: ruleA, b: ruleB, lines, sentence: null };

  const relA = `tz ${dsA.provenance.release}`;
  const relB = `tz ${dsB.provenance.release}`;
  let lead: string;
  const skipped = ruleA.skipped || ruleB.skipped;
  if (sameOffset && !skipped) {
    lead = `${relA} and ${relB} agree on the offset at this time but differ afterwards in ${zoneId}.`;
  } else if (skipped || offsetAt(mA, a.utcSeconds).offset === offsetAt(mB, a.utcSeconds).offset) {
    lead = `${relA} and ${relB} treat ${zoneId} differently around this local time.`;
  } else {
    const start = divergenceStart(mA, mB, a.utcSeconds);
    lead =
      start === null
        ? `${relA} and ${relB} disagree about ${zoneId} for the whole period checked.`
        : `From ${day(start)} (UTC), ${relA} and ${relB} disagree about ${zoneId}.`;
  }
  const first = `Under ${relA} the zone ${clause(ruleA)}.`;
  const second = ruleB.skipped ? `Under ${relB} the zone ${clause(ruleB)}.` : `Under ${relB} it ${clause(ruleB)}.`;
  return { a: ruleA, b: ruleB, lines, sentence: `${lead} ${first} ${second}` };
}

/** Why for the appointment's own zone. */
export function whyItMoves(dsA: Dataset, dsB: Dataset, e: ComparisonEntry): Why {
  return whyForZone(dsA, dsB, e.zoneId, e.a, e.b);
}

/** The moment `u` as a resolved reading in another zone (always exact: it is the real offset at `u`). */
export function momentIn(ds: Dataset, zoneId: string, u: number): PerDataset | null {
  const m = modelOf(ds, zoneId);
  if (!m) return null;
  const t = offsetAt(m, u);
  return { status: 'exact', utcSeconds: u, offsetSeconds: t.offset, abbr: t.abbr };
}

export interface ViewerView {
  zoneId: string;
  before: { local: LocalTime; offsetSeconds: number; abbr: string };
  after: { local: LocalTime; offsetSeconds: number; abbr: string };
  /** True when the local time, or its date, differs between releases. */
  differs: boolean;
}

const sameLocal = (p: LocalTime, q: LocalTime) => formatDate(p) === formatDate(q) && formatTime(p) === formatTime(q);

/**
 * The appointment as seen on clocks in up to `max` other zones: the local time
 * under the old release (before) and under the new release (after), each
 * computed from the matching dataset. Zones missing from either release and
 * the appointment's own zone are skipped.
 */
export function viewerViews(
  dsA: Dataset,
  dsB: Dataset,
  e: ComparisonEntry,
  candidateZoneIds: readonly string[],
  max = MAX_VIEWERS,
): ViewerView[] {
  if (e.a.utcSeconds === null || e.b.utcSeconds === null) return [];
  const out: ViewerView[] = [];
  const seen = new Set<string>([e.zoneId]);
  for (const zoneId of candidateZoneIds) {
    if (out.length >= max) break;
    if (seen.has(zoneId)) continue;
    seen.add(zoneId);
    const mA = modelOf(dsA, zoneId);
    const mB = modelOf(dsB, zoneId);
    if (!mA || !mB) continue;
    const before = utcToLocal(mA, e.a.utcSeconds);
    const after = utcToLocal(mB, e.b.utcSeconds);
    out.push({ zoneId, before, after, differs: !sameLocal(before.local, after.local) });
  }
  return out;
}
