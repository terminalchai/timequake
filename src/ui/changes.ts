import type { Store } from './store';
import { diffSentence, zoneTimeline, type ZoneDiff } from '../core/diff';
import { formatUtc } from '../core/format';
import { clear, h } from './dom';
import { laneStrip } from './lanes';
import type { Motion } from './motion';

/** The disclosure's label: the count is stated once, by the large figure above it. */
export const DETAILS_LABEL = 'Zones that differ';

/** Open the list by default only when it is short. */
export const OPEN_UP_TO = 3;

const day = (u: number) => formatUtc(u).slice(0, 10);

export interface ChangesOptions {
  /** Called after the appointment list has been filtered to a zone. */
  onFiltered: () => void;
  /** The motion system, for the count-up, the hairline and the lane strips. */
  motion: Motion;
}

/** The "02 / What changed" section: the count, then one lane strip per differing zone, read from the release diff. */
export function mountChanges(root: HTMLElement, store: Store, opts: ChangesOptions): void {
  const { motion } = opts;
  const d = store.diff;
  const w = d.window;
  const windowText = `Compared over ${w.fromYear} to ${w.toYear} (UTC), the dates the schedule editor accepts.`;
  const relA = d.releaseA;
  const relB = d.releaseB;

  const sentence = diffSentence(d);
  const list = h('ul', { class: 'changes__list' });
  const heading = h('h2', { class: 'changes__title', id: 'changes-heading' }, `What changed in tz ${relB}`);
  const notes: HTMLElement[] = [h('p', { class: 'muted small' }, windowText)];
  if (d.added.length || d.removed.length) {
    const part = (names: string[], rel: string) => `${names.length} name${names.length === 1 ? '' : 's'} only in tz ${rel} (${names.slice(0, 5).join(', ')}${names.length > 5 ? ', \u2026' : ''})`;
    const parts = [d.added.length ? part(d.added, relB) : null, d.removed.length ? part(d.removed, relA) : null].filter((x): x is string => x !== null);
    notes.push(h('p', { class: 'muted small' }, `${parts.join('; ')}.`));
  }

  // The big count is the one statement of the number; the disclosure below only labels the list it opens.
  const countEl = h('span', { class: 'bigcount__n num' });
  const big = h('p', { class: 'bigcount', id: 'changes-count' },
    countEl,
    h('span', { class: 'bigcount__of num' }, ` of ${d.compared} `),
    h('span', { class: 'bigcount__what' }, d.differing.length === 1 ? 'zone behaves differently' : 'zones behave differently'),
  );
  motion.countUp(countEl, d.differing.length);
  const rule = h('div', { class: 'hairline', 'aria-hidden': 'true' });
  motion.draw(rule);

  const body = h('div', { class: 'changes__body' });
  const block = h('section', { class: 'changes', 'aria-labelledby': 'changes-heading' },
    h('div', { class: 'changes__head' },
      h('p', { class: 'eyebrow', 'aria-hidden': 'true' }, h('span', { class: 'eyebrow__n num' }, '02'), ' / What changed'),
      heading,
      big,
      rule,
    ),
    body,
  );
  if (d.differing.length === 0) {
    body.append(h('p', { class: 'changes__sentence' }, `${sentence}.`), ...notes);
  } else {
    const details = h('details', { class: 'changes__details' }, h('summary', {}, DETAILS_LABEL), ...notes, list);
    details.open = d.differing.length <= OPEN_UP_TO;
    body.append(details);
  }
  block.append(h('a', { class: 'btn btn--primary btn--arrow changes__next', href: '#step-moves', 'data-goto-moves': '' }, 'See which of your appointments move'));
  root.append(block);

  const countFor = (z: ZoneDiff): number => {
    const zones = new Set([z.zoneId, ...z.aliases]);
    return store.state.rows.filter((r) => zones.has(r.fields.zone)).length;
  };

  // Each zone's item (and its lane strip) is built once; only the "your appointments" line changes with the schedule.
  const lines = d.differing.map((z) => {
    const line = h('p', { class: 'changes__yours small' });
    const tl = zoneTimeline(store.datasetA, store.datasetB, z.zoneId, z.first);
    const item = h('li', { class: 'changes__item' },
      h('p', { class: 'changes__zone' },
        h('strong', {}, z.zoneId),
        z.aliases.length ? h('span', { class: 'muted' }, ` (also: ${z.aliases.join(', ')})`) : null,
      ),
      h('p', { class: 'muted small num' }, `First difference ${day(z.first)} (UTC)`),
      tl ? laneStrip(tl, relA, relB, z.first, motion) : null,
      h('p', { class: 'changes__desc' }, z.description),
      line,
    );
    motion.reveal(item);
    list.appendChild(item);
    return line;
  });

  let last = '';
  function render(): void {
    const counts = d.differing.map(countFor);
    const sig = counts.join(',');
    if (sig === last) return;
    last = sig;
    d.differing.forEach((z, i) => {
      const n = counts[i];
      clear(lines[i]);
      if (n === 0) {
        lines[i].className = 'changes__yours muted small';
        lines[i].append('None of your appointments use this zone.');
        return;
      }
      lines[i].className = 'changes__yours small';
      const action = h('button', { type: 'button', class: 'btn btn--small', 'aria-label': `Show my appointments in this zone: ${z.zoneId}` }, 'Show my appointments in this zone');
      action.addEventListener('click', () => {
        store.setZoneFilter(z.zoneId, z.aliases);
        opts.onFiltered();
      });
      lines[i].append(`${n === 1 ? '1 of your appointments uses' : `${n} of your appointments use`} this zone. `, action);
    });
  }
  store.subscribe(render);
  render();
}
