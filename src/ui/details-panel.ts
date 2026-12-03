import type { ComparisonEntry, LocalTime, PerDataset } from '../core/types';
import { rollText } from './motion';
import type { Store } from './store';
import { formatOffset, formatShift, formatUtc, readableLocal, readableUtcDate } from '../core/format';
import { MAX_VIEWERS, statusPlain, viewerViews, type ViewerView } from '../core/explain';
import type { EntryAnalysis, OutcomeKind } from '../core/analysis';
import { formatDate, formatTime } from '../core/validate';
import { append, clear, h, svg } from './dom';

const HOUR = 3600;
const DAY = 86400;
/** Dial geometry (viewBox 0 0 200 200). */
const C = 100;
const R_FACE = 92;

/** Angle of a UTC instant on a 24-hour dial, 00:00 at the top, clockwise. */
function dayAngle(utc: number): number {
  return ((((utc % DAY) + DAY) % DAY) / DAY) * 360;
}
function minuteAngle(utc: number): number {
  return ((((utc % HOUR) + HOUR) % HOUR) / HOUR) * 360;
}
/** Smallest signed rotation that takes `from` to `to`, in degrees. */
function shortest(from: number, to: number): number {
  return ((((to - from) % 360) + 540) % 360) - 180;
}
function polar(r: number, deg: number): [number, number] {
  const rad = ((deg - 90) * Math.PI) / 180;
  return [C + r * Math.cos(rad), C + r * Math.sin(rad)];
}
const fx = (n: number) => n.toFixed(2);

function arcPath(r: number, fromDeg: number, sweep: number): string {
  const [x0, y0] = polar(r, fromDeg);
  const [x1, y1] = polar(r, fromDeg + sweep);
  return `M${fx(x0)} ${fx(y0)}A${r} ${r} 0 ${Math.abs(sweep) > 180 ? 1 : 0} ${sweep >= 0 ? 1 : 0} ${fx(x1)} ${fx(y1)}`;
}

interface HandMotion {
  fromHour: number;
  fromMinute: number;
  /** The clock text before a result change, so changed digits can roll. Null when the appointment was just selected. */
  prevClock: string | null;
}

/** One rotating hand. Rotation is applied in CSS so a changed result can sweep. */
function hand(cls: string, len: number, angle: number, from: number | null): SVGElement {
  const g = svg('g', { class: `dial__hand ${cls}${from !== null ? ' is-moving' : ''}` });
  const to = from === null ? angle : from + shortest(from, angle);
  g.setAttribute('style', `transform:rotate(${fx(to)}deg)${from !== null ? `;--from:${fx(from)}deg;--to:${fx(to)}deg` : ''}`);
  g.appendChild(svg('line', { x1: C, y1: C + 12, x2: C, y2: C - len }));
  return g;
}

/** A small 24-hour UTC dial. The after dial also carries a ghost hand and arc for the before instant. */
function dial(kind: 'a' | 'b', utc: number | null, ghost: number | null, motion: HandMotion | null): SVGElement {
  const face = svg('svg', { class: `dial dial--${kind}`, viewBox: '0 0 200 200', 'aria-hidden': 'true', focusable: 'false' });
  face.appendChild(svg('circle', { class: 'dial__rim', cx: C, cy: C, r: R_FACE }));
  const ticks = svg('g', { class: 'dial__ticks' });
  for (let i = 0; i < 24; i++) {
    const quad = i % 6 === 0;
    const [x0, y0] = polar(R_FACE - 3, i * 15);
    const [x1, y1] = polar(R_FACE - (quad ? 15 : 9), i * 15);
    ticks.appendChild(svg('line', { class: quad ? 'is-quad' : 'is-major', x1: fx(x0), y1: fx(y0), x2: fx(x1), y2: fx(y1) }));
  }
  face.appendChild(ticks);
  if (utc === null) return face;
  if (ghost !== null && ghost !== utc) {
    const ga = dayAngle(ghost);
    face.appendChild(svg('path', { class: 'dial__arc', d: arcPath(R_FACE - 2, ga, shortest(ga, dayAngle(utc))) }));
    face.appendChild(hand('dial__hand--ghost', 58, ga, null));
  }
  face.appendChild(hand('dial__hand--min', 74, minuteAngle(utc), motion ? motion.fromMinute : null));
  face.appendChild(hand('dial__hand--hour', 56, dayAngle(utc), motion ? motion.fromHour : null));
  face.appendChild(svg('circle', { class: 'dial__pin', cx: C, cy: C, r: 3.5 }));
  return face;
}

/** One release as a supporting card: small dial, UTC time, offset, and how the local time reads. */
function card(label: string, release: string, p: PerDataset, kind: 'a' | 'b', ghost: number | null, motion: HandMotion | null, moved: boolean): HTMLElement {
  const iso = p.utcSeconds === null ? null : formatUtc(p.utcSeconds);
  const clock = iso === null ? null : iso.slice(11, -1);
  const status = statusPlain(p.status);
  const rows: [string, string][] = [];
  if (p.utcSeconds !== null && p.offsetSeconds !== null) rows.push(['Offset', `${formatOffset(p.offsetSeconds)} (${p.abbr})`]);
  if (p.altUtcSeconds !== undefined && p.altOffsetSeconds !== undefined) {
    rows.push(['Other moment', `${formatUtc(p.altUtcSeconds)} (${formatOffset(p.altOffsetSeconds)} ${p.altAbbr ?? ''})`.trim()]);
  }
  return h('section', { class: `ds ds--${kind}${moved && kind === 'b' ? ' ds--shift' : ''}`, 'aria-label': `${label}, tz ${release}` },
    h('div', { class: 'ds__head' },
      h('span', { class: `mk mk--${kind}`, 'aria-hidden': 'true' }),
      h('h4', { class: 'ds__label' }, label),
      h('span', { class: 'ds__rel num' }, `tz ${release}`),
    ),
    h('div', { class: 'ds__face' },
      dial(kind, p.utcSeconds, ghost, motion),
      h('div', { class: `ds__read${motion ? ' is-moving' : ''}` },
        h('p', { class: 'ds__clock num' },
          h('span', { class: 'sr-only' }, 'UTC time '),
          clock === null ? 'Absent' : motion?.prevClock && motion.prevClock !== clock ? rollText(motion.prevClock, clock) : clock,
          clock ? h('span', { class: 'ds__unit' }, ' UTC') : null,
        ),
        iso ? h('p', { class: 'ds__instant num' }, iso) : null,
      ),
    ),
    h('dl', { class: 'kv ds__kv' }, rows.flatMap(([k, v]) => [h('dt', {}, k), h('dd', { class: 'num' }, v)])),
    h('p', { class: 'ds__status' }, status.plain, ' ', h('span', { class: 'muted' }, `(${status.term})`)),
  );
}

const WHY_HEADING: Record<OutcomeKind, string> = {
  moves: 'Why it moves',
  recheck: 'Why the reading changes',
  elsewhere: 'Why it shifts elsewhere',
  same: 'What the data says',
};

type SectionKey = 'why' | 'viewers' | 'detail';

/** A disclosure with its heading inside the summary. Open or closed is remembered across re-renders. */
function disclosure(key: SectionKey, title: string, open: boolean, remember: (k: SectionKey, open: boolean) => void, ...children: Node[]): HTMLDetailsElement {
  const d = h('details', { class: 'explain__sec explain__disc', 'data-section': key, open }, h('summary', {}, h('h3', { class: 'explain__h' }, title)), h('div', { class: 'explain__body' }, ...children));
  d.addEventListener('toggle', () => remember(key, d.open));
  return d;
}

function whyBody(a: EntryAnalysis): Node[] {
  const sentences = a.kind === 'elsewhere' ? a.elsewhereWhy.flatMap((z) => (z.why.sentence ? [z.why.sentence] : [])) : a.why.sentence ? [a.why.sentence] : [];
  return [h('ul', { class: 'plain-list' }, h('li', {}, a.why.lines.a), h('li', {}, a.why.lines.b)), ...sentences.map((s) => h('p', { class: 'explain__why' }, s))];
}

/** Before and after as two large times side by side, with the release labels and the shift between them. */
function answerBlock(e: ComparisonEntry, releaseA: string, releaseB: string, kind: OutcomeKind, hands: { a: HandMotion | null; b: HandMotion | null }): HTMLElement {
  const side = (which: 'a' | 'b', rel: string, p: PerDataset, motion: HandMotion | null) => {
    const clock = p.utcSeconds === null ? null : formatUtc(p.utcSeconds).slice(11, -1);
    return h('div', { class: `answer__side answer__side--${which}${which === 'b' && kind === 'moves' ? ' answer__side--shift' : ''}` },
      h('p', { class: 'answer__rel' }, h('span', { class: `mk mk--${which}`, 'aria-hidden': 'true' }), which === 'a' ? 'Before' : 'After', ' ', h('span', { class: 'num' }, `tz ${rel}`)),
      h('p', { class: 'answer__time num' },
        clock === null ? 'Absent' : motion?.prevClock && motion.prevClock !== clock ? rollText(motion.prevClock, clock) : clock,
        clock === null ? null : h('span', { class: 'answer__unit' }, ' UTC'),
      ),
      p.utcSeconds === null ? null : h('p', { class: 'answer__date num' }, readableUtcDate(p.utcSeconds)),
    );
  };
  const shift =
    e.shiftMinutes === null
      ? h('p', { class: 'answer__shift' }, 'Cannot compare')
      : e.shiftMinutes === 0
        ? h('p', { class: 'answer__shift answer__shift--none' }, 'Same moment')
        : h('p', { class: 'answer__shift answer__shift--moves num' }, `Shifted ${formatShift(e.shiftMinutes)}`);
  return h('div', { class: 'answer', role: 'group', 'aria-label': `Before and after, tz ${releaseA} and tz ${releaseB}` },
    side('a', releaseA, e.a, hands.a),
    h('div', { class: 'answer__between' }, shift, h('span', { class: 'answer__arrow', 'aria-hidden': 'true' }, '\u2192')),
    side('b', releaseB, e.b, hands.b),
  );
}

function fmtLocal(t: LocalTime): string {
  return `${formatDate(t)} ${formatTime(t)}`;
}

function viewerLine(v: ViewerView, moves: boolean): HTMLElement {
  const sameDay = formatDate(v.before.local) === formatDate(v.after.local);
  const after = sameDay ? formatTime(v.after.local) : fmtLocal(v.after.local);
  const badge = !v.differs
    ? h('span', { class: 'badge badge--same' }, 'No change')
    : moves
      ? h('span', { class: 'badge badge--shift' }, 'Moves')
      : h('span', { class: 'badge badge--check' }, 'Shifts');
  return h('li', { class: 'viewer' },
    h('span', { class: 'viewer__zone' }, v.zoneId.replace(/_/g, ' ')),
    h('span', { class: 'viewer__times num' }, `${fmtLocal(v.before.local)} (${v.before.abbr}) \u2192 ${after} (${v.after.abbr})`),
    badge,
  );
}

function viewersBody(store: Store, e: ComparisonEntry, a: EntryAnalysis, zoneIds: string[]): Node[] {
  const all = viewerViews(store.datasetA, store.datasetB, e, zoneIds, Infinity);
  // Zones that read differently come first; at least three zones are shown, and every differing zone for Shifts elsewhere.
  const differing = all.filter((v) => v.differs);
  const ordered = [...differing, ...all.filter((v) => !v.differs)];
  const views = ordered.slice(0, a.kind === 'elsewhere' ? Math.max(MAX_VIEWERS, differing.length) : MAX_VIEWERS);
  return [
    views.length
      ? h('p', { class: 'muted small' }, `The same appointment on clocks in other zones from your schedule, under tz ${store.datasetA.provenance.release} \u2192 tz ${store.datasetB.provenance.release}.`)
      : h('p', { class: 'muted' }, 'No other zone in your schedule to compare. Add an appointment in another zone to see how it looks from there.'),
    views.length ? h('ul', { class: 'plain-list viewers' }, views.map((v) => viewerLine(v, a.kind === 'moves'))) : null,
  ].filter((x) => x !== null) as Node[];
}

export interface DetailsOptions {
  reducedMotion?: () => boolean;
  /** Return focus to the selected row's select button (the panel sits under that row below 1024 px). */
  onBackToList?: () => void;
}

export function mountDetailsPanel(root: HTMLElement, store: Store, opts: DetailsOptions = {}): void {
  const reducedMotion = opts.reducedMotion ?? (() => false);
  const body = h('div', { class: 'details__body' });
  const back = h('button', { type: 'button', class: 'btn btn--small explain__back' }, 'Back to this row');
  back.addEventListener('click', () => opts.onBackToList?.());
  root.append(h('h2', { class: 'explain__eyebrow', id: 'details-heading' }, 'About the selected appointment'), body, back);

  /** Last rendered instants per appointment, used to animate only real result changes. */
  let last: { id: string; a: number | null; b: number | null } | null = null;
  let shownId: string | null = null;
  const openState: Record<SectionKey, boolean> = { why: true, viewers: false, detail: false };
  /** A panel taller than the viewport stops being sticky and scrolls with the page, so it never needs its own scrollbar. */
  const fit = () => root.classList.toggle('explain--tall', root.offsetHeight > (window.innerHeight || 800) - 32);
  const remember = (k: SectionKey, open: boolean) => {
    openState[k] = open;
    fit();
  };
  window.addEventListener('resize', fit);

  function render(): void {
    clear(body);
    const c = store.state.comparison;
    const idx = c ? c.entries.findIndex((x) => x.appointmentId === store.state.selectedId) : -1;
    const e = c && idx >= 0 ? c.entries[idx] : undefined;
    const an = idx >= 0 ? store.state.analysis?.entries[idx] : undefined;
    back.hidden = !e;
    if (!c || !e || !an) {
      last = null;
      body.appendChild(
        h('p', { class: 'muted details__empty' },
          c && c.entries.length
            ? 'Select an appointment in the list to see what changes for it and why.'
            : 'Nothing to explain yet. Add or import a valid appointment.'),
      );
      return;
    }
    const prev = last && last.id === e.appointmentId ? last : null;
    const move = (before: number | null | undefined, now: number | null): HandMotion | null =>
      !reducedMotion() && before != null && now !== null && before !== now
        ? { fromHour: dayAngle(before), fromMinute: minuteAngle(before), prevClock: formatUtc(before).slice(11, -1) }
        : null;
    const motionA = prev ? move(prev.a, e.a.utcSeconds) : null;
    const motionB = prev ? move(prev.b, e.b.utcSeconds) : null;
    // A newly selected appointment: the panel eases in and the hands sweep from 12 o'clock to their positions.
    const selected = shownId !== e.appointmentId;
    shownId = e.appointmentId;
    const fresh = (now: number | null): HandMotion | null =>
      selected && !reducedMotion() && now !== null ? { fromHour: 0, fromMinute: 0, prevClock: null } : null;
    const handsA = motionA ?? fresh(e.a.utcSeconds);
    const handsB = motionB ?? fresh(e.b.utcSeconds);
    body.classList.remove('explain--swap');
    if (selected && !reducedMotion()) {
      void body.offsetWidth;
      body.classList.add('explain--swap');
    }
    last = { id: e.appointmentId, a: e.a.utcSeconds, b: e.b.utcSeconds };

    const zoneIds = [...new Set(c.entries.map((x) => x.zoneId))];
    append(body, [
      h('div', { class: 'appt-id' },
        h('p', { class: 'details__title' }, e.title),
        h('p', { class: 'details__local num' }, `${readableLocal(e.local)} local time \u00B7 ${e.zoneId}`),
      ),
      h('p', { class: `explain__headline${an.kind === 'moves' ? ' explain__headline--shift' : ''}${motionA || motionB ? ' is-moving' : ''}` }, an.headline),
      answerBlock(e, c.releaseA, c.releaseB, an.kind, { a: motionA, b: motionB }),
      h('p', { class: 'explain__consequence' }, an.consequence),
      an.note ? h('p', { class: 'explain__note' }, an.note) : null,
      disclosure('why', WHY_HEADING[an.kind], openState.why, remember, ...whyBody(an)),
      disclosure('viewers', 'What other people see', openState.viewers, remember, ...viewersBody(store, e, an, zoneIds)),
      disclosure('detail', 'Before and after in detail', openState.detail, remember,
        h('div', { class: 'cards' },
          card('Before', c.releaseA, e.a, 'a', null, handsA, an.kind === 'moves'),
          card('After', c.releaseB, e.b, 'b', e.a.utcSeconds, handsB, an.kind === 'moves'),
        ),
      ),
    ]);
    fit();
  }

  store.subscribe(() => render());
  render();
}
