import type { Store } from './store';
import { instrumentModel, type InstrumentModel } from '../core/facts';
import { formatShift } from '../core/format';
import { clear, h, svg } from './dom';
import type { Motion } from './motion';

const W = 560;
const H = 330;
/** x of the "before" marker. */
export const X0 = 280;
const RULER_Y = 246;
const MIN_TICK_PX = 12;
const TICK_STEPS = [5, 15, 30, 60, 120, 360, 720, 1440];

/** The smallest tick spacing (minutes) that keeps ticks at least MIN_TICK_PX apart at this scale. */
export function tickMinutes(scale: number): number {
  return TICK_STEPS.find((m) => m * scale >= MIN_TICK_PX) ?? TICK_STEPS[TICK_STEPS.length - 1];
}

/** A seismograph trace: calm, a burst around the markers, calm again. Deterministic, so it is the same on every load. */
export function tracePath(from: number, to: number, mid: number, quake: boolean): string {
  const pts: string[] = [];
  const base = 150;
  for (let x = from; x <= to; x += 3) {
    const calm = 2.4 * Math.sin(x / 7) + 1.6 * Math.sin(x / 3.1 + 1);
    const d = (x - mid) / 46;
    const burst = quake ? 62 * Math.exp(-d * d) * Math.sin(x / 2.3) * (0.6 + 0.4 * Math.sin(x / 9)) : 0;
    pts.push(`${pts.length ? 'L' : 'M'}${x} ${(base + calm + burst).toFixed(1)}`);
  }
  return pts.join('');
}

const text = (attrs: Record<string, string | number>, s: string): SVGElement => {
  const el = svg('text', attrs);
  el.textContent = s;
  return el;
};

function marker(kind: 'before' | 'after', rel: string, labelY: number): SVGElement {
  const shape =
    kind === 'before'
      ? svg('circle', { cx: 0, cy: RULER_Y, r: 9, class: 'inst__ring' })
      : svg('path', { d: `M0 ${RULER_Y - 11}L11 ${RULER_Y}L0 ${RULER_Y + 11}L-11 ${RULER_Y}Z`, class: 'inst__diamond' });
  return svg('g', { class: `inst__marker inst__${kind}` },
    svg('line', { x1: 0, x2: 0, y1: 96, y2: RULER_Y, class: 'inst__stem' }),
    shape,
    text({ x: 0, y: labelY, 'text-anchor': 'middle', class: 'inst__label' }, `${kind === 'before' ? 'Before' : 'After'} \u00B7 tz ${rel}`),
  );
}

export interface Instrument {
  /** Redraw from the store's current comparison. */
  update(): void;
}

/**
 * The hero instrument: a trace, a ruler and two markers. The "after" marker sits away from the "before"
 * marker by exactly the shift of the first appointment that moves, drawn from the comparison. It is decorative;
 * the verdict paragraph carries the same fact as text.
 */
export function mountInstrument(host: HTMLElement, store: Store, motion: Motion): Instrument {
  const relA = store.datasetA.provenance.release;
  const relB = store.datasetB.provenance.release;
  const calm = svg('path', { d: tracePath(16, X0 - 70, X0, false), class: 'inst__trace', pathLength: 1 });
  const quake = svg('path', { d: tracePath(X0 - 70, X0 + 70, X0, true), class: 'inst__trace inst__trace--quake', pathLength: 1 });
  const after = svg('path', { d: tracePath(X0 + 70, W - 16, X0, false), class: 'inst__trace', pathLength: 1 });
  const ticks = svg('g', { class: 'inst__ticks' });
  const gapLine = svg('line', { y1: 214, y2: 214, class: 'inst__gap' });
  const gapLabel = text({ y: 206, 'text-anchor': 'middle', class: 'inst__gaplabel num' }, '');
  const beforeM = marker('before', relA, 84);
  const afterM = marker('after', relB, 290);
  const slip = svg('g', { class: 'inst__slip' }, gapLine, gapLabel);
  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'inst', 'aria-hidden': 'true', focusable: 'false' },
    svg('line', { x1: 16, x2: W - 16, y1: RULER_Y, y2: RULER_Y, class: 'inst__axis' }),
    ticks,
    calm, quake, after,
    slip,
    svg('g', { transform: `translate(${X0} 0)` }, beforeM, afterM),
  );
  const verdict = h('p', { class: 'inst__verdict', id: 'inst-verdict' });
  const scaleNote = h('p', { class: 'inst__scale num muted small' });
  const frame = h('figure', { class: 'instrument' }, h('div', { class: 'instrument__plate' }), verdict, scaleNote);
  frame.firstElementChild!.append(root as unknown as Node);
  host.append(frame);

  // Draw the trace in, then let the "after" marker slip. Content is already in its final state without motion.
  for (const p of [calm, quake, after]) p.setAttribute('data-draw', '');
  frame.setAttribute('data-instrument', '');
  if (motion.ready) {
    frame.classList.add('inst--pending');
    motion.enterView(frame, () => {
      frame.classList.remove('inst--pending');
      frame.classList.add('inst--in');
    });
  }

  let last = '';
  const draw = (m: InstrumentModel): void => {
    root.style.setProperty('--gap', `${m.gapPx.toFixed(2)}px`);
    frame.dataset.shiftMinutes = String(m.shiftMinutes);
    frame.dataset.scale = String(m.scale);
    const step = tickMinutes(m.scale);
    clear(ticks);
    for (let i = -Math.floor((X0 - 24) / (step * m.scale)); i <= Math.floor((W - 24 - X0) / (step * m.scale)); i++) {
      const x = X0 + i * step * m.scale;
      ticks.append(svg('line', { x1: x, x2: x, y1: RULER_Y, y2: RULER_Y + (i % 4 === 0 ? 14 : 8), class: 'inst__tick' }));
    }
    const lo = Math.min(0, m.gapPx);
    const hi = Math.max(0, m.gapPx);
    gapLine.setAttribute('x1', String(X0 + lo));
    gapLine.setAttribute('x2', String(X0 + hi));
    gapLabel.setAttribute('x', String(X0 + (lo + hi) / 2));
    gapLabel.textContent = m.shiftMinutes === 0 ? '' : `Shifted ${formatShift(m.shiftMinutes)}`;
    verdict.textContent = m.appointmentId
      ? `The first appointment that moves is \u201C${m.title}\u201D: tz ${relB} puts it ${formatShift(m.shiftMinutes)} from where tz ${relA} did.`
      : `Nothing in this schedule moves, so the two markers sit together.`;
    scaleNote.textContent = `One tick is ${step === 1440 ? '1 day' : step % 60 === 0 ? `${step / 60} h` : `${step} min`}.`;
  };

  return {
    update() {
      const m = instrumentModel(store.state.comparison, store.state.analysis);
      const sig = `${m.shiftMinutes}|${m.appointmentId}|${m.title}`;
      if (sig === last) return;
      last = sig;
      draw(m);
    },
  };
}
