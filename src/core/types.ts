export interface LocalTime {
  year: number;
  month: number; // 1-12
  day: number;
  hour: number;
  minute: number;
}

export interface Appointment {
  id: string;
  title: string;
  local: LocalTime;
  zoneId: string;
}

export type Schedule = Appointment[];

export interface Provenance {
  release: string;
  sourcePackage: string;
  sourceVersion: string;
  sourceUrl: string;
  sha256: string;
  /** First line of tzdata.zi inside the artifact, recorded verbatim. */
  ziHeader: string;
}

/** [utOffsetSeconds, isDst (0|1), abbreviation] */
export type LocalTimeType = [number, 0 | 1, string];

export interface ZoneData {
  /** Local time types referenced by index. */
  types: LocalTimeType[];
  /** Transition instants (unix seconds), ascending. */
  at: number[];
  /** Index into `types` that applies from the matching `at` instant. */
  idx: number[];
  /** Type that applies before the first transition. */
  initial: number;
  /** POSIX TZ footer string, or "" when absent. */
  footer: string;
}

export interface Dataset {
  provenance: Provenance;
  /** Every Name (canonical zone or link) present in the release. Names that share data share one object. */
  zones: Record<string, ZoneData>;
  /** Link declarations of the release's tzdata.zi: alias to target. */
  links?: Record<string, string>;
}

/** The generated data file: distinct compiled zones stored once, with each release's names mapped to them. */
export interface Bundle {
  format: 1;
  /** The short list of common zones shown first in the zone picker. */
  common: string[];
  shapes: ZoneData[];
  releases: { provenance: Provenance; links: Record<string, string>; names: Record<string, number> }[];
}

export type ResolutionStatus = 'exact' | 'gap' | 'overlap';

export interface Resolution {
  utcSeconds: number;
  offsetSeconds: number;
  status: ResolutionStatus;
  abbr: string;
  /** Later instant for an overlap. */
  altUtcSeconds?: number;
  altOffsetSeconds?: number;
  altAbbr?: string;
}

/** Resolution under one dataset, or `absent` when the zone is missing. */
export interface PerDataset {
  status: ResolutionStatus | 'absent';
  utcSeconds: number | null;
  offsetSeconds: number | null;
  abbr: string | null;
  altUtcSeconds?: number;
  altOffsetSeconds?: number;
  altAbbr?: string;
}

export interface ComparisonEntry {
  appointmentId: string;
  title: string;
  local: LocalTime;
  zoneId: string;
  a: PerDataset;
  b: PerDataset;
  /** (b.utc - a.utc) / 60, or null when either side is absent. */
  shiftMinutes: number | null;
  shifted: boolean;
}

export interface Comparison {
  releaseA: string;
  releaseB: string;
  entries: ComparisonEntry[];
  shiftedCount: number;
  totalCount: number;
}
