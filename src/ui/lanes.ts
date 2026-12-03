import type { TimelineSegment, ZoneTimeline } from '../core/diff';
import { formatOffset, formatUtc } from '../core/format';
import type { Motion } from './motion';
import { h } from './dom';

const day = (u: number) => formatUtc(u).slice(0, 10);
const same = (a: TimelineSegment, b: TimelineSegment) => a.offset === b.offset && a.abbr === b.abbr;
const segLabel = (s: TimelineSegment) => `${formatOffset(s.offset)} ${s.abbr}`;

/** The time ranges inside the window where the two lanes disagree. */
export function disagreements(t: ZoneTimeline): { from: number; to: number }[] {
  const cuts = [...new Set([t.from, t.to, ...t.a.flatMap((s) => [s.from, s.to]), ...t.b.flatMap((s) => [s.from, s.to])])].sort((p, q) => p - q);
  const out: { from: number; to: number }[] = [];
  for (let i = 0; i < cuts.length - 1; i++) {
    const at = cuts[i];
    const a = t.a.find((s) => s.from <= at && at < s.to);
    const b = t.b.find((s) => s.from <= at && at < s.to);
    if (!a || !b || same(a, b)) continue;
    const last = out[out.length - 1];
    if (last && last.to === cuts[i]) last.to = cuts[i + 1];
    else out.push({ from: cuts[i], to: cuts[i + 1] });
  }
  return out;
}

/**
 * Two lanes, one per release, over the year after the zone's first difference. The lanes are drawn from the
 * release diff only. They are decorative (aria-hidden); the same facts are in a visually hidden list.
 */
export function laneStrip(t: ZoneTimeline, relA: string, relB: string, first: number, motion: Motion): HTMLElement {
  const span = t.to - t.from;
  const pct = (u: number) => `${(((u - t.from) / span) * 100).toFixed(3)}%`;
  const width = (a: number, b: number) => `${(((b - a) / span) * 100).toFixed(3)}%`;
  const bands = disagreements(t);

  const lane = (rel: string, segs: TimelineSegment[], which: 'a' | 'b') => {
    const track = h('div', { class: `lane__track lane__track--${which}` });
    segs.forEach((s, i) => {
      const el = h('div', { class: `lane__seg lane__seg--${i % 2}` });
      el.style.left = pct(s.from);
      el.style.width = width(s.from, s.to);
      if ((s.to - s.from) / span >= 0.12) el.append(h('span', { class: 'lane__label num' }, segLabel(s)));
      track.append(el);
    });
    for (const b of bands) {
      const band = h('div', { class: 'lane__band' });
      band.style.left = pct(b.from);
      band.style.width = width(b.from, b.to);
      track.append(band);
    }
    return h('div', { class: 'lane' }, h('span', { class: 'lane__name' }, `${which === 'a' ? 'Old rules' : 'New rules'}, tz ${rel}`), track);
  };

  const mark = h('div', { class: 'lanes__first', 'aria-hidden': 'true' });
  mark.style.left = pct(first);

  const curtain = h('div', { class: 'lanes__curtain' });
  const stage = h('div', { class: 'lanes__stage', 'aria-hidden': 'true' },
    lane(relA, t.a, 'a'),
    lane(relB, t.b, 'b'),
    mark,
    curtain,
  );
  const axis = h('div', { class: 'lanes__axis num', 'aria-hidden': 'true' },
    h('span', {}, day(t.from)),
    h('span', { class: 'lanes__axis-first' }, `First difference ${day(first)}`),
    h('span', {}, day(t.to)),
  );
  const alt = h('ul', { class: 'sr-only' });
  for (const [rel, segs] of [[relA, t.a], [relB, t.b]] as const) {
    for (const s of segs) alt.append(h('li', {}, `tz ${rel}: ${segLabel(s)} from ${day(s.from)} to ${day(s.to)} (UTC).`));
  }
  const legend = h('p', { class: 'lanes__legend small' },
    h('span', { class: 'swatch swatch--amber', 'aria-hidden': 'true' }),
    'Shifted: the two releases disagree in the marked stretch.',
  );
  const root = h('figure', { class: 'lanes' }, stage, axis, legend, alt);
  motion.lane(stage);
  return root;
}
