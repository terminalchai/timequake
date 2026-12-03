import type { Comparison, Dataset, Schedule } from '../core/types';
import { analyze, type Analysis, type AnalysisCache, type OutcomeKind } from '../core/analysis';
import { compare } from '../core/comparator';
import { allZoneIds, buildZoneIndex, resolveZone, type ZoneIndex, type ZoneResolution } from '../core/zones';
import { diffReleases, type ReleaseDiff } from '../core/diff';
import { toFields, validateFields, type AppointmentFields, type FieldErrors } from '../core/validate';

export interface Row {
  /** Stable key for DOM reuse; independent of the user-visible id. */
  key: string;
  fields: AppointmentFields;
  errors: FieldErrors;
}

/** All rows, or the rows of one outcome. */
export type ListFilter = 'all' | OutcomeKind;

/** Which outcome filter an outcome belongs to: each outcome is its own filter. */
export function filterOf(kind: OutcomeKind): ListFilter {
  return kind;
}

/** What to tell the user when filters were cleared for them. */
function clearedNotice(zone: boolean, outcome: boolean, subject: 'every appointment' | 'the new appointment'): string | null {
  if (zone && outcome) return `The zone filter was cleared and the outcome filter was reset to All so ${subject} is visible.`;
  if (zone) return `The zone filter was cleared so ${subject} is visible.`;
  if (outcome) return subject === 'every appointment' ? 'The outcome filter was reset to All.' : `The outcome filter was reset to All so ${subject} is visible.`;
  return null;
}

/** Where the current schedule came from, for the step 1 wording. */
export type ScheduleSource = 'sample' | 'imported' | 'edited' | 'empty';

/** The last removed row, so it can be put back. */
export interface UndoState {
  fields: AppointmentFields;
  index: number;
  wasSelected: boolean;
}

export interface State {
  rows: Row[];
  comparison: Comparison | null;
  analysis: Analysis | null;
  source: ScheduleSource;
  undo: UndoState | null;
  /** Increases on every schedule change. */
  revision: number;
  selectedId: string | null;
  filter: ListFilter;
  /** When set, the list shows only appointments in these zones (a zone and its aliases). */
  zoneFilter: { zoneId: string; zones: string[] } | null;
  /** Set when a filter was cleared automatically by the last schedule change, to be announced. */
  filterNotice: string | null;
  /** How many zone names the last schedule replacement rewrote to their canonical spelling. */
  normalised: number;
}

export type Change = 'rows' | 'fields' | 'comparison' | 'selection' | 'filter' | 'undo';
type Listener = (state: State, changes: Set<Change>) => void;

let keySeq = 0;
const newKey = () => `row-${++keySeq}`;

export class Store {
  state: State;
  /** Every zone name present in either release, the common zones first, then the rest sorted. */
  readonly zones: string[];
  readonly zoneSet: ReadonlySet<string>;
  /** What differs between the two releases, computed once from the two datasets. */
  readonly diff: ReleaseDiff;
  private readonly releases: readonly [string, string];
  private readonly zoneIndex: ZoneIndex;
  /** Classification results reused between runs, so an edit only recomputes what it can affect. */
  private readonly analysisCache: AnalysisCache = new Map();
  /** Validation of a fields object; an edit replaces the object, so unchanged rows are not validated again. */
  private readonly validated = new WeakMap<AppointmentFields, ReturnType<typeof validateFields>>();
  private listeners: Listener[] = [];

  constructor(
    readonly datasetA: Dataset,
    readonly datasetB: Dataset,
    initial: Schedule,
    opts: { common?: readonly string[] } = {},
  ) {
    const all = allZoneIds(datasetA, datasetB);
    this.zoneSet = new Set(all);
    const common = (opts.common ?? []).filter((z) => this.zoneSet.has(z));
    const first = new Set(common);
    this.zones = [...common, ...all.filter((z) => !first.has(z))];
    this.releases = [datasetA.provenance.release, datasetB.provenance.release];
    this.zoneIndex = buildZoneIndex(all);
    this.diff = diffReleases(datasetA, datasetB);
    this.state = { rows: [], comparison: null, analysis: null, source: 'sample', undo: null, revision: 0, selectedId: null, filter: 'all', zoneFilter: null, filterNotice: null, normalised: 0 };
    this.state.rows = this.rowsFrom(initial);
  }

  subscribe(fn: Listener): void {
    this.listeners.push(fn);
  }

  private emit(changes: Change[]): void {
    const set = new Set(changes);
    for (const fn of this.listeners) fn(this.state, set);
  }

  /** What typed text resolves to: a zone name (exact or normalised), several candidates, or nothing. */
  resolveZone(text: string): ZoneResolution {
    return resolveZone(text, this.zoneIndex);
  }

  private rowsFrom(schedule: Schedule): Row[] {
    let normalised = 0;
    const rows = schedule.map((a) => {
      const fields = toFields(a);
      const z = this.resolveZone(fields.zone);
      if (z.kind === 'normalised') {
        fields.zone = z.zone;
        normalised += 1;
      }
      return { key: newKey(), fields, errors: {} };
    });
    this.pendingNormalised = normalised;
    this.validate(rows);
    return rows;
  }
  private pendingNormalised = 0;

  private check(f: AppointmentFields): ReturnType<typeof validateFields> {
    let v = this.validated.get(f);
    if (!v) {
      v = validateFields(f, this.zoneSet, this.releases);
      this.validated.set(f, v);
    }
    return v;
  }

  /** Field-level validation, including zone membership and duplicate ids. */
  private validate(rows: Row[]): void {
    const counts = new Map<string, number>();
    for (const r of rows) counts.set(r.fields.id, (counts.get(r.fields.id) ?? 0) + 1);
    for (const r of rows) {
      const v = this.check(r.fields);
      r.errors = v.ok ? {} : { ...v.errors };
      if (r.errors.zone) {
        const z = this.resolveZone(r.fields.zone);
        if (z.kind === 'candidates') {
          const shown = z.candidates.slice(0, 4).join(', ');
          r.errors.zone = `${r.fields.zone} matches more than one zone: ${shown}${z.candidates.length > 4 ? ', ...' : ''}.`;
        }
      }
      if (!r.errors.id && (counts.get(r.fields.id) ?? 0) > 1) r.errors.id = `ID "${r.fields.id}" is used more than once.`;
    }
  }

  /** Appointments that pass validation, in schedule order. */
  validSchedule(): Schedule {
    const out: Schedule = [];
    for (const r of this.state.rows) {
      if (Object.keys(r.errors).length) continue;
      const v = this.check(r.fields);
      if (v.ok) out.push(v.appointment);
    }
    return out;
  }

  runComparison(): void {
    this.compute();
    const ids = new Set((this.state.comparison?.entries ?? []).map((e) => e.appointmentId));
    if (this.state.selectedId && !ids.has(this.state.selectedId)) this.state.selectedId = null;
    this.emit(['comparison', 'selection']);
  }

  /** Once a comparison exists, keep it current as the schedule changes. */
  private refresh(changes: Change[]): void {
    if (this.state.comparison) {
      this.runComparisonSilently();
      changes.push('comparison', 'selection');
    }
    this.emit(changes);
  }

  private runComparisonSilently(): void {
    this.compute();
  }

  private compute(): void {
    const c = compare(this.validSchedule(), this.datasetA, this.datasetB);
    this.state.comparison = c;
    this.state.analysis = analyze(c, this.datasetA, this.datasetB, this.analysisCache);
  }

  /** Record a schedule change: bump the revision, set the source, drop any undo. */
  private touch(source: ScheduleSource): void {
    this.state.revision += 1;
    this.state.source = source;
    this.state.undo = null;
    this.state.filterNotice = null;
    this.state.normalised = 0;
  }

  updateField(key: string, field: keyof AppointmentFields, value: string): void {
    const row = this.state.rows.find((r) => r.key === key);
    if (!row) return;
    const wasSelected = this.state.selectedId === row.fields.id;
    const typed = field === 'zone' ? this.resolveZone(value) : null;
    const stored = typed && (typed.kind === 'exact' || typed.kind === 'normalised') ? typed.zone : value;
    row.fields = { ...row.fields, [field]: stored };
    const hadUndo = this.state.undo !== null;
    this.touch('edited');
    if (wasSelected && field === 'id') this.state.selectedId = value;
    this.validate(this.state.rows);
    this.refresh(hadUndo ? ['fields', 'undo'] : ['fields']);
  }

  addRow(): Row {
    const ids = new Set(this.state.rows.map((r) => r.fields.id));
    let n = this.state.rows.length + 1;
    while (ids.has(`appt-${n}`)) n++;
    const last = this.state.rows[this.state.rows.length - 1]?.fields;
    const row: Row = {
      key: newKey(),
      fields: {
        id: `appt-${n}`,
        title: 'New appointment',
        date: last?.date ?? '2026-12-04',
        time: '09:00',
        zone: last && this.zoneSet.has(last.zone) ? last.zone : (this.zones[0] ?? ''),
      },
      errors: {},
    };
    this.state.rows = [...this.state.rows, row];
    this.touch('edited');
    this.validate(this.state.rows);
    const changes: Change[] = ['rows', 'undo'];
    if (this.state.comparison) {
      this.compute();
      changes.push('comparison', 'selection');
    }
    const zf = this.state.zoneFilter;
    const zoneHides = zf !== null && !zf.zones.includes(row.fields.zone);
    const entry = this.state.comparison?.entries.findIndex((e) => e.appointmentId === row.fields.id) ?? -1;
    const kind = entry >= 0 ? this.state.analysis?.entries[entry]?.kind : undefined;
    const outcomeHides = this.state.filter !== 'all' && kind !== undefined && filterOf(kind) !== this.state.filter;
    if (zoneHides || outcomeHides) {
      if (zoneHides) this.state.zoneFilter = null;
      if (outcomeHides) this.state.filter = 'all';
      this.state.filterNotice = clearedNotice(zoneHides, outcomeHides, 'the new appointment');
      changes.push('filter');
    }
    this.emit(changes);
    return row;
  }

  removeRow(key: string): void {
    const index = this.state.rows.findIndex((r) => r.key === key);
    if (index < 0) return;
    const row = this.state.rows[index];
    const wasSelected = row.fields.id === this.state.selectedId;
    this.state.rows = this.state.rows.filter((r) => r.key !== key);
    if (wasSelected) this.state.selectedId = null;
    this.touch(this.state.rows.length ? 'edited' : 'empty');
    this.state.undo = { fields: { ...row.fields }, index, wasSelected };
    this.validate(this.state.rows);
    this.refresh(['rows', 'selection', 'undo']);
  }

  /** Put the last removed row back at its position (and its selection). */
  undoRemove(): Row | null {
    const u = this.state.undo;
    if (!u) return null;
    const row: Row = { key: newKey(), fields: { ...u.fields }, errors: {} };
    const rows = [...this.state.rows];
    rows.splice(Math.min(u.index, rows.length), 0, row);
    this.state.rows = rows;
    this.touch('edited');
    if (u.wasSelected) this.state.selectedId = row.fields.id;
    this.validate(this.state.rows);
    this.refresh(['rows', 'selection', 'undo']);
    return row;
  }

  /** What importing a schedule would produce, without changing anything: how many rows, which would be skipped, and why. */
  previewSchedule(schedule: Schedule): { found: number; skipped: { title: string; reason: string }[]; normalised: number } {
    const before = this.pendingNormalised;
    const rows = this.rowsFrom(schedule);
    const normalised = this.pendingNormalised;
    this.pendingNormalised = before;
    const skipped = rows
      .filter((r) => Object.keys(r.errors).length)
      .map((r) => ({ title: r.fields.title.trim() || r.fields.id || 'Untitled appointment', reason: String(Object.values(r.errors)[0]) }));
    return { found: rows.length, skipped, normalised };
  }

  replaceSchedule(schedule: Schedule, source: ScheduleSource = 'edited'): void {
    this.state.rows = this.rowsFrom(schedule);
    this.state.selectedId = null;
    this.touch(schedule.length ? source : 'empty');
    this.state.normalised = this.pendingNormalised;
    const changes: Change[] = ['rows', 'selection', 'undo'];
    const zone = this.state.zoneFilter !== null;
    const outcome = this.state.filter !== 'all';
    if (zone || outcome) {
      this.state.zoneFilter = null;
      this.state.filter = 'all';
      this.state.filterNotice = clearedNotice(zone, outcome, 'every appointment');
      changes.push('filter');
    }
    if (this.state.comparison) {
      this.compute();
      changes.push('comparison', 'selection');
      this.state.selectedId = this.defaultSelection();
    }
    this.emit(changes);
  }

  /** The appointment to explain first: the first that moves, else the first affected, else the first. */
  private defaultSelection(): string | null {
    const c = this.state.comparison;
    const an = this.state.analysis;
    if (!c || !an || !c.entries.length) return null;
    let i = an.entries.findIndex((e) => e.kind === 'moves');
    if (i < 0) i = an.entries.findIndex((e) => e.kind === 'recheck' || e.kind === 'elsewhere');
    return c.entries[i >= 0 ? i : 0].appointmentId;
  }
  select(id: string | null): void {
    if (this.state.selectedId === id) return;
    this.state.selectedId = id;
    this.emit(['selection']);
  }

  setFilter(v: ListFilter): void {
    if (this.state.filter === v) return;
    this.state.filter = v;
    this.emit(['filter']);
  }

  /** Show only appointments in a zone and its aliases, or all of them again (null). */
  setZoneFilter(zoneId: string | null, zones: string[] = []): void {
    this.state.zoneFilter = zoneId === null ? null : { zoneId, zones: [zoneId, ...zones] };
    this.emit(['filter']);
  }
}