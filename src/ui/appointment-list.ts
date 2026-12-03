import type { Comparison, ComparisonEntry } from '../core/types';
import type { Motion } from './motion';
import { filterOf, type Change, type ListFilter, type Row, type Store } from './store';
import { parseDate, parseTime, type AppointmentFields, type FieldName } from '../core/validate';
import { formatLocal, formatShift, formatUtc, readableLocal, readableTimes } from '../core/format';
import type { Analysis, EntryAnalysis } from '../core/analysis';
import { append, clear, h, nextId, svg } from './dom';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const HOUR = 3600;
const DAY = 86400;
const STEPS = [HOUR, 3 * HOUR, 6 * HOUR, 12 * HOUR, DAY, 2 * DAY, 7 * DAY, 14 * DAY, 30 * DAY, 61 * DAY, 91 * DAY, 182 * DAY, 365 * DAY];

export interface Axis {
  min: number;
  max: number;
  ticks: { at: number; label: string }[];
}

function tickLabel(u: number, step: number): string {
  const d = new Date(u * 1000);
  const md = `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
  if (step >= 365 * DAY) return String(d.getUTCFullYear());
  if (step >= 30 * DAY) return `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  if (step >= DAY) return md;
  return `${md} ${String(d.getUTCHours()).padStart(2, '0')}:00Z`;
}

/** A shared UTC axis over the given instants, with readable tick marks. */
export function buildAxis(instants: number[], targetTicks = 5): Axis {
  let lo = Math.min(...instants);
  let hi = Math.max(...instants);
  if (!Number.isFinite(lo)) lo = hi = 0;
  const span = Math.max(hi - lo, 2 * HOUR);
  const pad = span * 0.06;
  const min = lo - pad;
  const max = hi + pad;
  const step = STEPS.find((s) => (max - min) / s <= targetTicks) ?? STEPS[STEPS.length - 1];
  const ticks: Axis['ticks'] = [];
  if (step >= 30 * DAY) {
    // Calendar-aligned month ticks (every k months), starting after `min`.
    const k = Math.min(12, Math.round(step / (30 * DAY)));
    const d = new Date(min * 1000);
    let monthIndex = d.getUTCFullYear() * 12 + d.getUTCMonth() + 1;
    while (monthIndex % k) monthIndex++;
    for (; ticks.length < 24; monthIndex += k) {
      const t = Date.UTC(Math.floor(monthIndex / 12), monthIndex % 12, 1) / 1000;
      if (t > max) break;
      ticks.push({ at: t, label: tickLabel(t, step) });
    }
  } else {
    for (let t = Math.ceil(min / step) * step; t <= max && ticks.length < 24; t += step) {
      ticks.push({ at: t, label: tickLabel(t, step) });
    }
  }
  return { min, max, ticks };
}

export function pct(axis: Axis, u: number): number {
  return ((u - axis.min) / (axis.max - axis.min)) * 100;
}

function utcText(u: number | null): string {
  return u === null ? 'zone absent' : formatUtc(u);
}

/** Accessible name of a row's select button: title, local time, outcome and plain headline (said once), both instants. */
export function entryLabel(e: ComparisonEntry, c: Comparison, a: EntryAnalysis): string {
  const note = a.note ? ` ${a.note}` : '';
  const t = readableTimes(e.a.utcSeconds, e.b.utcSeconds);
  const times = e.a.utcSeconds !== null && e.a.utcSeconds === e.b.utcSeconds ? `${t.a} under both releases` : `tz ${c.releaseA}: ${t.a}. tz ${c.releaseB}: ${t.b}`;
  return `${e.title}. ${readableLocal(e.local)} in ${e.zoneId}. ${rowPhrase(a)}.${note} ${times}.`;
}

/** The outcome as one plain phrase: the headline, led by the outcome label when the headline does not say it. */
export function rowPhrase(a: Pick<EntryAnalysis, 'label' | 'headline'>): string {
  return a.headline.startsWith(a.label) ? a.headline : `${a.label}: ${a.headline}`;
}

const icon = (...paths: string[]) =>
  svg('svg', { viewBox: '0 0 16 16', width: 14, height: 14, 'aria-hidden': 'true', focusable: 'false', class: 'btn__icon' },
    ...paths.map((d) => svg('path', { d, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })));
const ICON_EDIT = ['M2.5 13.5l.7-3L11 2.7a1.4 1.4 0 012 2L5.5 12.8z', 'M9.5 4.2l2 2'];
const ICON_REMOVE = ['M3 4.5h10', 'M6.5 4.5V3h3v1.5', 'M4.5 4.5l.6 8.5h5.8l.6-8.5'];

/** What a row shows on the axis; titles are excluded so renaming does not replay motion. */
function resultSignature(e: ComparisonEntry): string {
  return JSON.stringify([e.a, e.b, e.local, e.zoneId]);
}

const ZONE_LIST_ID = 'zone-options';

const FIELDS: { name: FieldName; label: string; type: string }[] = [
  { name: 'title', label: 'Title', type: 'text' },
  { name: 'date', label: 'Date', type: 'date' },
  { name: 'time', label: 'Time (24-hour)', type: 'time' },
  { name: 'zone', label: 'Time zone (type to search)', type: 'zone' },
  { name: 'id', label: 'ID', type: 'text' },
];

interface RowView {
  el: HTMLLIElement;
  inputs: Record<FieldName, HTMLInputElement>;
  errors: Record<FieldName, HTMLElement>;
  select: HTMLButtonElement;
  title: HTMLElement;
  sub: HTMLElement;
  trackSlot: HTMLElement;
  badgeSlot: HTMLElement;
  utcSlot: HTMLElement;
  toggle: HTMLButtonElement;
  remove: HTMLButtonElement;
  fields: HTMLElement;
  group: HTMLElement;
  /** Where "Did you mean" buttons for an ambiguous zone are shown. */
  suggest: HTMLElement;
  invalid: boolean;
  /** First error message of an excluded row. */
  reason: string;
}

export interface ListOptions {
  reducedMotion: () => boolean;
  /** Focus the tile of an outcome filter (used when a row leaves the list). */
  focusFilter: (filter: ListFilter) => void;
  /** Called when the last row is removed, to give focus somewhere useful. */
  onEmpty: () => void;
  /** Say something in the live region. */
  announce: (message: string) => void;
  /** When given, the first page of rows enters with a short stagger as it scrolls into view. */
  motion?: Motion;
}

export interface ListHandle {
  /** Add a row, open it, and focus its title field. */
  addAppointment: () => void;
  /** The visible list item for an appointment id, or null when it is hidden or absent. */
  rowElement: (id: string) => HTMLElement | null;
  /** Focus the "Show all appointments" button of the zone filter bar. */
  focusZoneFilter: () => void;
  /** Focus a row's select button. */
  focusSelect: (id: string) => boolean;
}


export function mountAppointmentList(root: HTMLElement, store: Store, opts: ListOptions): ListHandle {
  const views = new Map<string, RowView>();
  // One list of zone names for every zone field on the page: common zones first, then all the others.
  const zoneList = h('datalist', { id: ZONE_LIST_ID }, store.zones.map((z) => h('option', { value: z })));

  const axisTicks = h('div', { class: 'tl-axis__ticks' });
  const axisEl = h('div', { class: 'tl-axis', 'aria-hidden': 'true' },
    h('span', { class: 'tl-axis__cap' }, 'UTC'), axisTicks, h('span', {}),
  );
  let entered = false;
  const list = h('ol', { class: 'appt-list tl-list', 'aria-label': 'Appointments' });
  const none = h('p', { class: 'muted tl-none', hidden: true }, 'No appointments in this view. Choose another filter.');
  const empty = h('div', { class: 'empty' },
    h('p', { class: 'empty__title' }, 'No appointments yet'),
    h('p', { class: 'muted' }, 'Add an appointment, import a schedule, or reset the sample in Your schedule. Only valid appointments are compared.'),
  );
  const body = h('div', { class: 'tl' }, axisEl, list, none);
  const tableWrap = h('details', { class: 'table-alt' });
  const undoText = h('span', { class: 'undo__text' });
  const undoBtn = h('button', { type: 'button', class: 'btn btn--small' }, 'Undo');
  const undoBar = h('div', { class: 'undo', role: 'group', 'aria-label': 'Undo remove', hidden: true }, undoText, undoBtn);
  const zoneBarText = h('span', { class: 'zonefilter__text' });
  const zoneBarClear = h('button', { type: 'button', class: 'btn btn--small' }, 'Show all zones');
  zoneBarClear.addEventListener('click', () => store.setZoneFilter(null));
  const zoneBar = h('div', { class: 'zonefilter', role: 'group', 'aria-label': 'Zone filter', hidden: true }, zoneBarText, zoneBarClear);
  root.append(zoneList, undoBar, zoneBar, empty, body, tableWrap);

  function renderUndo(): void {
    const u = store.state.undo;
    undoBar.hidden = u === null;
    if (u) {
      const title = u.fields.title.trim() || 'Untitled appointment';
      undoText.textContent = `Removed ${title}.`;
      undoBtn.setAttribute('aria-label', `Undo removing ${title}`);
    }
  }
  undoBtn.addEventListener('click', () => {
    const row = store.undoRemove();
    if (!row) return;
    opts.announce(`Restored ${row.fields.title.trim() || 'Untitled appointment'}.`);
    goToRow(row.key);
    const view = views.get(row.key);
    if (!view) return;
    (view.select.disabled ? view.toggle : view.select).focus();
  });

  function setExpanded(view: RowView, open: boolean): void {
    view.fields.hidden = !open;
    view.toggle.setAttribute('aria-expanded', String(open));
    view.el.classList.toggle('appt--open', open);
  }
  const isOpen = (v: RowView) => !v.fields.hidden;

  function setValue(view: RowView, f: AppointmentFields): void {
    for (const { name } of FIELDS) view.inputs[name].value = f[name];
  }

  const currentRow = (key: string): Row | undefined => store.state.rows.find((x) => x.key === key);

  function buildView(row: Row): RowView {
    const inputs = {} as RowView['inputs'];
    const errors = {} as RowView['errors'];
    const fieldsId = nextId('appt-fields');
    const suggest = h('div', { class: 'suggest-host' });
    const fields = h('div', { class: 'appt__fields', id: fieldsId, role: 'group', hidden: true });
    for (const { name, label, type } of FIELDS) {
      const id = nextId(`f-${name}`);
      const input = h('input', {
        id,
        class: 'input',
        type: type === 'zone' ? 'text' : type,
        'data-field': name,
        autocomplete: 'off',
        spellcheck: name === 'title' ? 'true' : 'false',
        list: type === 'zone' ? ZONE_LIST_ID : undefined,
        placeholder: type === 'zone' ? 'e.g. America/Vancouver' : undefined,
        step: type === 'time' ? 60 : undefined,
        min: type === 'date' ? '1900-01-01' : undefined,
        max: type === 'date' ? '2199-12-31' : undefined,
        required: true,
      });
      const err = h('p', { id: `${id}-err`, class: 'field-error', hidden: true });
      input.addEventListener('input', () => store.updateField(row.key, name, input.value));
      if (type === 'zone') {
        // Show the canonical spelling once the user leaves the field or picks a suggestion.
        input.addEventListener('change', () => {
          const r = currentRow(row.key);
          if (r && store.zoneSet.has(r.fields.zone)) input.value = r.fields.zone;
        });
      }
      inputs[name] = input;
      errors[name] = err;
      fields.appendChild(h('div', { class: `field field--${name}` }, h('label', { for: id, class: 'field__label' }, label), input, err, type === 'zone' ? suggest : null));
    }

    const title = h('span', { class: 'tl-title appt__name' });
    const sub = h('span', { class: 'tl-sub num' });
    const trackSlot = h('span', { class: 'tl-slot', 'aria-hidden': 'true' });
    const badgeSlot = h('span', { class: 'tl-badge' });
    const utcSlot = h('span', { class: 'tl-utc num' });
    const select = h('button', { type: 'button', class: 'tl-row appt__select', 'aria-pressed': 'false' },
      title, sub, badgeSlot, trackSlot, utcSlot,
    );
    const toggle = h('button', { type: 'button', class: 'btn btn--small btn--quiet appt__toggle', 'aria-expanded': 'false', 'aria-controls': fieldsId }, icon(...ICON_EDIT), 'Edit');
    const remove = h('button', { type: 'button', class: 'btn btn--small btn--quiet appt__remove' }, icon(...ICON_REMOVE), 'Remove');
    const el = h('li', { class: 'appt', 'data-key': row.key },
      h('div', { class: 'appt__line' }, select, h('div', { class: 'appt__actions' }, toggle, remove)),
      fields,
    );
    const view: RowView = { el, inputs, errors, select, title, sub, trackSlot, badgeSlot, utcSlot, toggle, remove, fields, group: fields, suggest, invalid: false, reason: '' };

    select.addEventListener('click', () => {
      const r = currentRow(row.key);
      if (r) store.select(r.fields.id);
    });
    toggle.addEventListener('click', () => {
      setExpanded(view, !isOpen(view));
      const r = currentRow(row.key);
      if (r && !Object.keys(r.errors).length) store.select(r.fields.id);
      render(new Set(['fields']));
      // A row that no longer matches the filters leaves the list; keep focus somewhere visible.
      if (!view.el.isConnected) opts.focusFilter(store.state.filter);
    });
    remove.addEventListener('click', () => {
      const idx = store.state.rows.findIndex((x) => x.key === row.key);
      const removedTitle = row.fields.title.trim() || 'Untitled appointment';
      store.removeRow(row.key);
      opts.announce(`Removed ${removedTitle}. Undo is available above the list.`);
      const next = store.state.rows[Math.min(idx, store.state.rows.length - 1)];
      const nextView = next ? views.get(next.key) : undefined;
      if (nextView && nextView.el.isConnected) nextView.toggle.focus();
      else if (next) opts.focusFilter(store.state.filter);
      else opts.onEmpty();
    });
    // Editing a row's fields keeps the explanation on that row.
    fields.addEventListener('focusin', () => {
      const r = currentRow(row.key);
      if (r && !Object.keys(r.errors).length) store.select(r.fields.id);
    });
    setValue(view, row.fields);
    return view;
  }

  function renderFields(view: RowView, row: Row): void {
    for (const { name } of FIELDS) {
      const msg = row.errors[name];
      const input = view.inputs[name];
      const err = view.errors[name];
      err.textContent = msg ?? '';
      err.hidden = !msg;
      if (msg) {
        input.setAttribute('aria-invalid', 'true');
        input.setAttribute('aria-describedby', err.id);
      } else {
        input.removeAttribute('aria-invalid');
        input.removeAttribute('aria-describedby');
      }
    }
    const invalid = Object.keys(row.errors).length > 0;
    // Open a row when it becomes invalid so its inline errors are visible.
    if (invalid && !view.invalid) setExpanded(view, true);
    view.invalid = invalid;
    view.reason = Object.values(row.errors)[0] ?? '';
    clear(view.suggest);
    if (row.errors.zone) {
      const z = store.resolveZone(row.fields.zone);
      if (z.kind === 'candidates') {
        const group = h('div', { class: 'suggest', role: 'group', 'aria-label': 'Did you mean' }, h('span', { class: 'suggest__label' }, 'Did you mean:'));
        for (const candidate of z.candidates.slice(0, 6)) {
          const b = h('button', { type: 'button', class: 'btn btn--small' }, candidate);
          b.addEventListener('click', () => {
            store.updateField(row.key, 'zone', candidate);
            view.inputs.zone.value = candidate;
            view.inputs.zone.focus();
          });
          group.appendChild(b);
        }
        view.suggest.appendChild(group);
      }
    }
    view.el.classList.toggle('appt--invalid', invalid);
    const f = row.fields;
    const title = f.title.trim() || 'Untitled appointment';
    const d = parseDate(f.date);
    const tm = parseTime(f.time);
    const when = typeof d !== 'string' && typeof tm !== 'string' ? readableLocal({ ...d, ...tm }) : `${f.date || 'no date'} ${f.time || 'no time'}`;
    const zone = f.zone || 'no zone';
    view.title.textContent = title;
    view.sub.textContent = `${when} \u00B7 ${zone.replace(/_/g, ' ')}`;
    view.toggle.setAttribute('aria-label', `Edit ${title}`);
    view.remove.setAttribute('aria-label', `Remove ${title}`);
    view.group.setAttribute('aria-label', `Edit fields for ${title}`);
  }

  function renderTrack(e: ComparisonEntry, axis: Axis): HTMLElement {
    const pa = e.a.utcSeconds === null ? null : pct(axis, e.a.utcSeconds);
    const pb = e.b.utcSeconds === null ? null : pct(axis, e.b.utcSeconds);
    const track = h('span', { class: 'tl-track' }, axis.ticks.map((t) => h('span', { class: 'tl-grid', style: `left:${pct(axis, t.at).toFixed(3)}%` })));
    if (pa !== null && pb !== null && pa !== pb) {
      track.appendChild(h('span', {
        class: `tl-link${pb < pa ? ' tl-link--back' : ''}`,
        style: `left:${Math.min(pa, pb)}%;width:${Math.abs(pb - pa)}%`,
      }));
    }
    if (pa !== null) track.appendChild(h('span', { class: 'mk mk--a tl-mk', style: `left:${pa}%` }));
    if (pb !== null) track.appendChild(h('span', { class: 'mk mk--b tl-mk tl-mk--b', style: `left:${pb}%;--from:${pa ?? pb}%;--to:${pb}%` }));
    return track;
  }

  function renderResult(view: RowView, e: ComparisonEntry | undefined, a: EntryAnalysis | undefined): void {
    clear(view.badgeSlot);
    clear(view.utcSlot);
    if (!e || !a) {
      append(view.badgeSlot, [
        h('span', { class: 'badge badge--error' }, 'Excluded'),
        view.reason ? h('span', { class: 'tl-note' }, view.reason) : null,
      ]);
      return;
    }
    append(view.badgeSlot, [
      h('span', { class: `appt__phrase appt__phrase--${a.kind}`, 'data-kind': a.kind }, rowPhrase(a)),
      a.note ? h('span', { class: 'tl-note' }, a.note) : null,
    ]);
    // Before and after as times a person reads. When both sides are the same instant, say it once.
    const t = readableTimes(e.a.utcSeconds, e.b.utcSeconds);
    const mark = (kind: 'a' | 'b') => h('span', { class: `mk mk--${kind} mk--tiny`, 'aria-hidden': 'true' });
    if (e.a.utcSeconds !== null && e.a.utcSeconds === e.b.utcSeconds) {
      view.utcSlot.append(h('span', { class: 'tl-time tl-time--same' }, mark('a'), mark('b'), t.a), h('span', { class: 'tl-time__cap' }, 'under both releases'));
    } else {
      view.utcSlot.append(
        h('span', { class: 'tl-time tl-time--a' }, mark('a'), t.a),
        h('span', { class: 'sr-only' }, ' then '),
        h('span', { class: 'tl-time tl-time--b' }, mark('b'), t.b),
      );
    }
  }
  const lastResult = new Map<string, string>();

  const TABLE_ALWAYS_UP_TO = 100;
  let tableData: { c: Comparison; an: Analysis } | null = null;
  const tableSummary = h('summary', {}, 'Table view of the comparison');
  const tableHost = h('div', { class: 'table-host' });
  tableWrap.append(tableSummary, tableHost);

  function renderTable(c: Comparison, an: Analysis): void {
    clear(tableHost);
    const head = ['Title', 'Local time', 'Zone', `UTC (tz ${c.releaseA})`, `Status (${c.releaseA})`, `UTC (tz ${c.releaseB})`, `Status (${c.releaseB})`, 'Shift', 'Result'];
    tableHost.append(
      h('div', { class: 'table-scroll', tabindex: '0', role: 'region', 'aria-label': 'Comparison table' },
        h('table', { class: 'data-table' },
          h('caption', { class: 'sr-only' }, `Comparison of tz ${c.releaseA} and tz ${c.releaseB}`),
          h('thead', {}, h('tr', {}, head.map((x) => h('th', { scope: 'col' }, x)))),
          h('tbody', {},
            c.entries.map((e, i) =>
              h('tr', { class: an.entries[i].kind === 'moves' ? 'row--shift' : '' },
                h('th', { scope: 'row' }, e.title),
                h('td', { class: 'num' }, formatLocal(e.local)),
                h('td', {}, e.zoneId),
                h('td', { class: 'num' }, utcText(e.a.utcSeconds)),
                h('td', {}, e.a.status),
                h('td', { class: 'num' }, utcText(e.b.utcSeconds)),
                h('td', {}, e.b.status),
                h('td', { class: 'num' }, formatShift(e.shiftMinutes)),
                h('td', {}, an.entries[i].label),
              ),
            ),
          ),
        ),
      ),
    );
  }
  // A long table is built only while it is open.
  tableWrap.addEventListener('toggle', () => {
    if (tableWrap.open && tableData) renderTable(tableData.c, tableData.an);
  });

  // Paging: only one page of rows has DOM at a time.
  const PAGE_SIZE = 50;
  let page = 0;
  let lastSelected: string | null = null;
  let filterSig = '';
  let lastKeys = '';
  const pagerCount = h('span', { class: 'pager__count' });
  const pagerPage = h('span', { class: 'pager__page num' });
  const prevBtn = h('button', { type: 'button', class: 'btn btn--small', 'data-page': 'prev' }, 'Previous page');
  const nextBtn = h('button', { type: 'button', class: 'btn btn--small', 'data-page': 'next' }, 'Next page');
  const pager = h('nav', { class: 'pager', 'aria-label': 'Pages of appointments', hidden: true }, prevBtn, h('span', { class: 'pager__info' }, pagerPage, pagerCount), nextBtn);
  prevBtn.addEventListener('click', () => {
    page -= 1;
    render(new Set(['rows']));
  });
  nextBtn.addEventListener('click', () => {
    page += 1;
    render(new Set(['rows']));
  });
  body.append(pager);
  const listNote = h('p', { class: 'list-note', hidden: true }, 'None of these appointments could be compared. Fix the errors shown on each row, or import a different file.');
  body.insertBefore(listNote, axisEl);
  const noneText = h('span', {});
  const noneBtn = h('button', { type: 'button', class: 'btn btn--small' }, 'Show all');
  none.textContent = '';
  none.append(noneText, ' ', noneBtn);
  noneBtn.addEventListener('click', () => {
    if (store.state.filter !== 'all') store.setFilter('all');
    else store.setZoneFilter(null);
  });
  const NONE_TEXT: Record<ListFilter, string> = {
    all: 'No appointments match the zone filter.',
    moves: 'Nothing here moves.',
    recheck: 'Nothing here needs a check.',
    elsewhere: 'Nothing here shifts on another clock.',
    same: 'Every appointment here is affected in some way.',
  };

  const isInvalid = (row: Row) => Object.keys(row.errors).length > 0;

  function render(changes: Set<Change>): void {
    const rows = store.state.rows;
    const c = store.state.comparison;
    const an = store.state.analysis;
    // Forget the views of rows that no longer exist.
    if (changes.has('rows')) {
      const keep = new Set(rows.map((r) => r.key));
      for (const [key, view] of views) {
        if (!keep.has(key)) {
          view.el.remove();
          views.delete(key);
        }
      }
    }
    empty.hidden = rows.length > 0;
    body.hidden = rows.length === 0;
    tableWrap.hidden = !c || c.entries.length === 0;
    renderUndo();
    const zf = store.state.zoneFilter;
    zoneBar.hidden = zf === null;
    if (zf) {
      zoneBarText.textContent = zf.zones.length > 1 ? `Showing appointments in ${zf.zoneId} and its aliases (${zf.zones.slice(1).join(', ')}).` : `Showing appointments in ${zf.zoneId}.`;
      zoneBarClear.setAttribute('aria-label', `Show all zones, not only ${zf.zoneId}`);
    }
    if (!c || !an) return;

    const byId = new Map(c.entries.map((e, i) => [e.appointmentId, { entry: e, a: an.entries[i] }]));
    listNote.hidden = !(c.totalCount === 0 && rows.length > 0);

    // The rows to show: the filter match, plus anything open or excluded.
    const filter = store.state.filter;
    const visibleRows = rows.filter((row) => {
      if (isInvalid(row)) return true;
      const v = views.get(row.key);
      if (v && isOpen(v)) return true;
      const hit = byId.get(row.fields.id);
      const match = filter === 'all' || (hit !== undefined && filterOf(hit.a.kind) === filter);
      return match && (!zf || zf.zones.includes(row.fields.zone));
    });

    // Page: back to the first when a filter changes; to the selected row's page when the selection changes.
    const sig = `${filter}|${zf?.zoneId ?? ''}`;
    if (sig !== filterSig) {
      filterSig = sig;
      page = 0;
    }
    const selectedId = store.state.selectedId;
    if (selectedId !== lastSelected) {
      lastSelected = selectedId;
      const at = visibleRows.findIndex((r) => r.fields.id === selectedId && !isInvalid(r));
      if (at >= 0) page = Math.floor(at / PAGE_SIZE);
    }
    const pages = Math.max(1, Math.ceil(visibleRows.length / PAGE_SIZE));
    page = Math.min(Math.max(page, 0), pages - 1);
    const slice = visibleRows.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);

    pager.hidden = pages <= 1;
    // Keep the buttons in step with the page even while the pager is hidden, so a stale button never looks usable.
    prevBtn.disabled = page === 0;
    nextBtn.disabled = page >= pages - 1;
    if (pages > 1) pagerPage.textContent = `Page ${page + 1} of ${pages}`;
    if (pages > 1) pagerCount.textContent = `Showing ${page * PAGE_SIZE + 1} to ${page * PAGE_SIZE + slice.length} of ${visibleRows.length}`;
    none.hidden = visibleRows.length > 0 || rows.length === 0;
    if (!none.hidden) {
      noneText.textContent = NONE_TEXT[filter];
      noneBtn.textContent = filter !== 'all' ? `Show all (${rows.length})` : 'Show all zones';
    }

    // Build a row's DOM when it first appears on a page.
    for (const row of slice) {
      let view = views.get(row.key);
      if (!view) {
        view = buildView(row);
        views.set(row.key, view);
      }
      renderFields(view, row);
    }
    // Only touch the list when its rows change, so typing in a row never loses focus.
    const keys = slice.map((r) => r.key).join(',');
    if (keys !== lastKeys || list.childElementCount !== slice.length) {
      lastKeys = keys;
      const frag = document.createDocumentFragment();
      for (const row of slice) frag.appendChild(views.get(row.key)!.el);
      clear(list);
      list.appendChild(frag);
      if (!entered && slice.length && opts.motion?.ready) {
        entered = true;
        slice.forEach((r, i) => views.get(r.key)!.el.style.setProperty('--row', String(Math.min(i, 10))));
        list.classList.add('tl-list--pending');
        opts.motion.enterView(list, () => {
          list.classList.remove('tl-list--pending');
          list.classList.add('tl-list--enter');
          setTimeout(() => list.classList.remove('tl-list--enter'), 1600);
        });
      }
    }

    const changed = new Set<string>();
    if (changes.has('comparison')) {
      const seen = new Set<string>();
      for (const e of c.entries) {
        const sig2 = resultSignature(e);
        if (lastResult.get(e.appointmentId) !== sig2) changed.add(e.appointmentId);
        lastResult.set(e.appointmentId, sig2);
        seen.add(e.appointmentId);
      }
      for (const id of [...lastResult.keys()]) if (!seen.has(id)) lastResult.delete(id);
    }

    const visibleEntries = visibleRows.flatMap((r) => {
      const hit = isInvalid(r) ? undefined : byId.get(r.fields.id);
      return hit ? [hit.entry] : [];
    });
    const instants = (visibleEntries.length ? visibleEntries : c.entries).flatMap((e) => [e.a.utcSeconds, e.b.utcSeconds].filter((v): v is number => v !== null));
    const axis = buildAxis(instants);
    clear(axisTicks);
    for (const tk of axis.ticks) axisTicks.appendChild(h('span', { class: 'tl-tick', style: `left:${pct(axis, tk.at).toFixed(3)}%` }, tk.label));

    for (const row of slice) {
      const view = views.get(row.key)!;
      const hit = view.invalid ? undefined : byId.get(row.fields.id);
      const entry = hit?.entry;
      clear(view.trackSlot);
      if (entry) view.trackSlot.appendChild(renderTrack(entry, axis));
      renderResult(view, entry, hit?.a);
      view.el.classList.toggle('is-changed', entry !== undefined && changed.has(entry.appointmentId));
      view.select.dataset.id = row.fields.id;
      view.select.disabled = entry === undefined;
      view.select.classList.toggle('tl-row--shifted', hit?.a.kind === 'moves');
      view.select.classList.toggle('tl-row--check', hit?.a.kind === 'recheck' || hit?.a.kind === 'elsewhere');
      view.select.classList.toggle('tl-row--quiet', hit?.a.kind === 'same');
      view.select.setAttribute(
        'aria-label',
        entry && hit ? entryLabel(entry, c, hit.a) : `${view.title.textContent}. Excluded: ${view.reason || 'fix its errors'}`,
      );
      const selected = entry !== undefined && row.fields.id === selectedId;
      view.select.classList.toggle('tl-row--selected', selected);
      view.select.setAttribute('aria-pressed', String(selected));
      view.el.classList.toggle('appt--selected', selected);
    }

    if (changes.has('comparison') || changes.has('filter') || changes.has('rows')) {
      // Motion only for rows whose result changed, never under reduced motion.
      list.classList.remove('tl-list--animate');
      if (changed.size && !opts.reducedMotion()) {
        void list.offsetWidth; // restart the CSS animation
        list.classList.add('tl-list--animate');
      }
      tableData = { c, an };
      if (c.entries.length <= TABLE_ALWAYS_UP_TO || tableWrap.open) renderTable(c, an);
      else clear(tableHost);
    }
  }

  /** Show the page that holds a row. */
  function goToRow(key: string): void {
    const rows = store.state.rows;
    const idx = rows.findIndex((r) => r.key === key);
    if (idx < 0) return;
    // Rows are listed in schedule order, so the filtered position is what the page uses.
    page = Math.floor(Math.max(0, visibleIndexOf(key)) / PAGE_SIZE);
    lastKeys = '';
    render(new Set(['rows']));
  }
  function visibleIndexOf(key: string): number {
    const c = store.state.comparison;
    const an = store.state.analysis;
    if (!c || !an) return 0;
    const byId = new Map(c.entries.map((e, i) => [e.appointmentId, an.entries[i]]));
    const filter = store.state.filter;
    const zf = store.state.zoneFilter;
    let n = 0;
    for (const row of store.state.rows) {
      const v = views.get(row.key);
      const hit = isInvalid(row) ? undefined : byId.get(row.fields.id);
      const show = isInvalid(row) || (v && isOpen(v)) || ((filter === 'all' || (hit !== undefined && filterOf(hit.kind) === filter)) && (!zf || zf.zones.includes(row.fields.zone)));
      if (row.key === key) return n;
      if (show) n += 1;
    }
    return n;
  }

  store.subscribe((_s, changes) => render(changes));
  render(new Set(['rows', 'comparison']));

  return {
    addAppointment() {
      const row = store.addRow();
      goToRow(row.key);
      const view = views.get(row.key);
      if (!view) return;
      setExpanded(view, true);
      render(new Set(['fields']));
      view.inputs.title.focus();
    },
    rowElement(id) {
      const view = [...views.values()].find((v) => v.select.dataset.id === id);
      return view && view.el.isConnected ? view.el : null;
    },
    focusZoneFilter() {
      zoneBarClear.focus();
    },
    focusSelect(id) {
      const view = [...views.values()].find((v) => v.select.dataset.id === id && v.el.isConnected);
      if (!view || view.select.disabled) return false;
      view.select.focus();
      return true;
    },
  };
}
