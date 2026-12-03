import type { Comparison } from './types';
import type { Analysis } from './analysis';
import type { ReleaseDiff } from './diff';

export interface Fact {
  /** Stable key, used by tests and for the element id. */
  key: 'compared' | 'differ' | 'affected' | 'releases';
  label: string;
  value: string;
}

/** The facts shown in the marquee strip, read from the release diff and the analysis only. */
export function marqueeFacts(diff: Pick<ReleaseDiff, 'compared' | 'differing' | 'releaseA' | 'releaseB'>, analysis: Pick<Analysis, 'affected' | 'total'> | null): Fact[] {
  return [
    { key: 'compared', label: 'zones compared', value: String(diff.compared) },
    { key: 'differ', label: diff.differing.length === 1 ? 'zone that differs' : 'zones that differ', value: String(diff.differing.length) },
    { key: 'affected', label: 'of your appointments affected', value: analysis ? `${analysis.affected} of ${analysis.total}` : '0 of 0' },
    { key: 'releases', label: 'releases compared', value: `tz ${diff.releaseA} \u2192 tz ${diff.releaseB}` },
  ];
}

/** Pixels per minute of shift in the hero instrument, until the gap would exceed MAX_GAP_PX. */
export const SCALE_PX_PER_MIN = 2.4;
export const MAX_GAP_PX = 150;

export interface InstrumentModel {
  /** Shift of the first appointment that moves, in minutes; 0 when none moves. */
  shiftMinutes: number;
  /** Pixels per minute actually used. */
  scale: number;
  /** Horizontal distance from the "before" marker to the "after" marker: shiftMinutes * scale. */
  gapPx: number;
  appointmentId: string | null;
  title: string | null;
}

/** The hero instrument: the "after" marker slips from the "before" marker by the shift of the first moved appointment. */
export function instrumentModel(c: Comparison | null, a: Pick<Analysis, 'entries'> | null): InstrumentModel {
  const i = c && a ? a.entries.findIndex((e) => e.kind === 'moves') : -1;
  const e = i >= 0 ? c!.entries[i] : null;
  const shift = e?.shiftMinutes ?? 0;
  const scale = Math.abs(shift) * SCALE_PX_PER_MIN > MAX_GAP_PX ? MAX_GAP_PX / Math.abs(shift) : SCALE_PX_PER_MIN;
  return { shiftMinutes: shift, scale, gapPx: shift * scale, appointmentId: e?.appointmentId ?? null, title: e?.title ?? null };
}
