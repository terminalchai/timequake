import type { Comparison, ComparisonEntry, Dataset } from './types';
import { consequence, headline, listZones, momentIn, statusNote, viewerViews, whyForZone, whyItMoves, type Why } from './explain';

/**
 * What an upgrade does to one appointment, in priority order:
 * - moves: the UTC moment differs between the releases;
 * - recheck: same moment, but the resolution status differs (or a zone is missing);
 * - elsewhere: same moment and status, but a clock in another schedule zone reads differently;
 * - same: nothing differs anywhere in the schedule.
 */
export type OutcomeKind = 'moves' | 'recheck' | 'elsewhere' | 'same';

export const OUTCOME_ORDER: readonly OutcomeKind[] = ['moves', 'recheck', 'elsewhere', 'same'];

export const OUTCOME_LABEL: Record<OutcomeKind, string> = {
  moves: 'Moves',
  recheck: 'Needs a check',
  elsewhere: 'Shifts elsewhere',
  same: 'No change',
};

export interface ZoneWhy {
  zoneId: string;
  why: Why;
}

export interface EntryAnalysis {
  appointmentId: string;
  kind: OutcomeKind;
  label: string;
  /** Other schedule zones whose clock reads differently for the same moment. */
  elsewhere: string[];
  headline: string;
  consequence: string;
  /** Neutral note for a skipped or repeated local time that is the same under both releases. */
  note: string | null;
  /** The rule description for the appointment's own zone. */
  why: Why;
  /** The rule description for each zone in `elsewhere`. */
  elsewhereWhy: ZoneWhy[];
}

export interface Analysis {
  entries: EntryAnalysis[];
  counts: Record<OutcomeKind, number>;
  total: number;
  /** Moves plus Needs a check. Shifts elsewhere is reported separately, because it assumes someone in the changed zone attends. */
  affected: number;
  /** Appointments that keep their moment but read differently on a clock elsewhere in the schedule. */
  elsewhere: number;
  /** The distinct zones whose clocks read differently, over all Shifts elsewhere appointments, in order of first appearance. */
  elsewhereZones: string[];
}

export function outcomeOf(e: ComparisonEntry, elsewhere: readonly string[]): OutcomeKind {
  if (e.a.status === 'absent' || e.b.status === 'absent') return 'recheck';
  if (e.shiftMinutes !== 0) return 'moves';
  if (e.a.status !== e.b.status) return 'recheck';
  return elsewhere.length ? 'elsewhere' : 'same';
}

/** Results of earlier runs, keyed by what an entry's text depends on. */
export type AnalysisCache = Map<string, EntryAnalysis>;

const sameData = (a: unknown, b: unknown): boolean => a === b || JSON.stringify(a) === JSON.stringify(b);

/**
 * Classify every entry and write its plain-language text, from the Comparison and the two Datasets only.
 *
 * Only a schedule zone whose compiled data differs between the releases can read differently for the
 * same moment, so only those zones are checked for "shifts elsewhere". With a cache, an entry whose
 * comparison data and watched zones are unchanged is not recomputed; the cache is pruned to the keys
 * used by this run.
 */
export function analyze(c: Comparison, dsA: Dataset, dsB: Dataset, cache?: AnalysisCache): Analysis {
  const zoneIds = [...new Set(c.entries.map((e) => e.zoneId))];
  const watched = zoneIds.filter((z) => z in dsA.zones && z in dsB.zones && !sameData(dsA.zones[z], dsB.zones[z]));
  const watchedKey = watched.join('|');
  const used = new Set<string>();
  const counts: Record<OutcomeKind, number> = { moves: 0, recheck: 0, elsewhere: 0, same: 0 };
  const entries = c.entries.map((e): EntryAnalysis => {
    const key = JSON.stringify([e.appointmentId, e.a, e.b, e.local, e.zoneId, e.shiftMinutes, c.releaseA, c.releaseB, watchedKey]);
    used.add(key);
    const hit = cache?.get(key);
    if (hit) {
      counts[hit.kind] += 1;
      return hit;
    }
    const sameMoment = e.shiftMinutes === 0 && e.a.utcSeconds !== null && e.b.utcSeconds !== null;
    const elsewhere = sameMoment
      ? viewerViews(dsA, dsB, e, watched, Infinity).filter((v) => v.differs).map((v) => v.zoneId)
      : [];
    const kind = outcomeOf(e, elsewhere);
    counts[kind] += 1;
    const opts = { elsewhere, releaseA: c.releaseA, releaseB: c.releaseB };
    const elsewhereWhy: ZoneWhy[] = [];
    if (kind === 'elsewhere') {
      for (const zoneId of elsewhere) {
        const a = momentIn(dsA, zoneId, e.a.utcSeconds!);
        const b = momentIn(dsB, zoneId, e.b.utcSeconds!);
        if (a && b) elsewhereWhy.push({ zoneId, why: whyForZone(dsA, dsB, zoneId, a, b) });
      }
    }
    const result: EntryAnalysis = {
      appointmentId: e.appointmentId,
      kind,
      label: OUTCOME_LABEL[kind],
      elsewhere,
      headline: headline(e, opts),
      consequence: consequence(e, opts),
      note: statusNote(e),
      why: whyItMoves(dsA, dsB, e),
      elsewhereWhy,
    };
    cache?.set(key, result);
    return result;
  });
  if (cache) for (const k of [...cache.keys()]) if (!used.has(k)) cache.delete(k);
  const total = c.entries.length;
  const elsewhereZones = [...new Set(entries.filter((a) => a.kind === 'elsewhere').flatMap((a) => a.elsewhere))];
  return { entries, counts, total, affected: counts.moves + counts.recheck, elsewhere: counts.elsewhere, elsewhereZones };
}

/** The header sentence: appointments that move or need a check. Shifts elsewhere is not part of it. */
export function summarySentence(counts: Record<OutcomeKind, number>, total: number): string {
  if (total === 0) return 'No valid appointments to compare.';
  const affected = counts.moves + counts.recheck;
  if (affected === 0) return counts.elsewhere > 0 ? 'Nothing moves.' : 'Nothing is affected.';
  const parts: string[] = [];
  if (counts.moves) parts.push(`${counts.moves} ${counts.moves === 1 ? 'moves' : 'move'}`);
  if (counts.recheck) parts.push(`${counts.recheck} ${counts.recheck === 1 ? 'needs' : 'need'} a check`);
  return `${affected} of ${total} appointment${total === 1 ? '' : 's'} ${affected === 1 ? 'is' : 'are'} affected: ${parts.join(', ')}.`;
}

/** The quieter second sentence, or null when no appointment shifts elsewhere. */
export function elsewhereSentence(a: Pick<Analysis, 'elsewhere' | 'elsewhereZones'>): string | null {
  if (a.elsewhere === 0) return null;
  const who = a.elsewhere === 1 ? '1 more keeps its moment but shows' : `${a.elsewhere} more keep their moment but show`;
  return `${who} a different local time on clocks in ${listZones(a.elsewhereZones)}.`;
}
/** The "why" sentence for a report or panel: the own-zone rule, or the other zones' rules for Shifts elsewhere. */
export function whyText(a: EntryAnalysis): string | null {
  if (a.kind === 'elsewhere') {
    const parts = a.elsewhereWhy.flatMap((z) => (z.why.sentence ? [z.why.sentence] : []));
    return parts.length ? parts.join(' ') : null;
  }
  return a.why.sentence;
}
