import type { Dataset } from '../core/types';
import { sampleSchedule } from '../core/sample';
import { elsewhereSentence, summarySentence } from '../core/analysis';
import { Store, type ScheduleSource } from './store';
import { h, prefersReducedMotion } from './dom';
import { mountAppointmentList } from './appointment-list';
import { mountDetailsPanel } from './details-panel';
import { mountChanges } from './changes';
import { Motion, detectEnv } from './motion';
import { mountInstrument } from './hero';
import { createMarquee, createNav, createProblem, watchSections } from './story';
import { mountSummary } from './summary';
import { browserDownload, createImportPanel, mountReportStep, mountProvenance, type Download } from './panels';

export interface AppOptions {
  datasetA: Dataset;
  datasetB: Dataset;
  download?: Download;
  now?: () => Date;
  reducedMotion?: () => boolean;
  /** Whether the viewport is 1024 px or wider. Defaults to a media query (wide when unavailable). */
  wide?: () => boolean;
  /** Reset the sample and focus the first shifted appointment (used by the #demo URL). */
  autoplay?: boolean;
  /** The short list of common zones for the zone picker. */
  common?: readonly string[];
}

/** The one-sentence description of the product, used by the header and mirrored in the page's meta description. */
export const PRODUCT_SENTENCE = (relA: string, relB: string): string =>
  `Upgrading the time zone database can silently move meetings. TimeQuake shows which of your appointments land at a different moment after the upgrade from tz ${relA} to tz ${relB}.`;

const SCHEDULE_LEDE: Record<ScheduleSource, string> = {
  sample: 'A sample schedule is loaded so you can see how this works. Use your own appointments instead, or add one. Edit any appointment from its row in What moves.',
  imported: 'Your imported schedule is loaded. Edit any appointment from its row in What moves, add one, or import a different file.',
  edited: 'You have changed the schedule. Edit any appointment from its row in What moves, add one, import your own, or reset to the sample.',
  empty: 'The schedule is empty. Use my own schedule to import JSON or CSV, add an appointment, or reset the sample.',
};

function step(id: string, n: number, title: string): { section: HTMLElement; heading: HTMLElement } {
  const heading = h('h2', { class: 'step__title', id: `${id}-heading`, tabindex: '-1' },
    h('span', { class: 'step__eyebrow', 'aria-hidden': 'true' },
      h('span', { class: 'eyebrow__n num' }, String(n).padStart(2, '0')),
      h('span', { class: 'eyebrow__sep' }, ' / '),
    ),
    title,
  );
  return { section: h('section', { class: 'step', id, 'aria-labelledby': `${id}-heading` }, heading), heading };
}

export function mountApp(root: HTMLElement, opts: AppOptions): Store {
  const { datasetA, datasetB } = opts;
  const download = opts.download ?? browserDownload;
  const now = opts.now ?? (() => new Date());
  const reducedMotion = opts.reducedMotion ?? prefersReducedMotion;
  const motion = new Motion(root, detectEnv(reducedMotion));
  const store = new Store(datasetA, datasetB, sampleSchedule(), { common: opts.common });
  const relA = datasetA.provenance.release;
  const relB = datasetB.provenance.release;

  let announce: (msg: string) => void = () => {};
  const live = h('div', { class: 'sr-only', role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true', id: 'live-region' });
  const summary = h('p', { class: 'summary', id: 'summary' });
  const summaryMore = h('p', { class: 'summary-more', id: 'summary-elsewhere', hidden: true });

  const s1 = step('step-schedule', 3, 'Your schedule');
  // "What moves" is the results block inside the workbench: one section, so results sit right under the schedule actions.
  const resultsHeading = h('h3', { class: 'results__title', id: 'step-moves-heading', tabindex: '-1' }, 'What moves');
  const s2 = {
    heading: resultsHeading,
    section: h('div', { class: 'results', id: 'step-moves', role: 'group', 'aria-labelledby': 'step-moves-heading' }, resultsHeading),
  };
  const s3 = step('step-report', 4, 'Know which meetings move before the upgrade does.');
  const scheduleLede = h('p', { class: 'step__lede', id: 'schedule-lede' });
  const scheduleCount = h('span', { class: 'muted small', id: 'schedule-count' });
  const listPane = h('div', { class: 'list-pane' });
  const changesHost = h('section', { class: 'story story--changes', id: 'changes' });
  const details = h('section', { class: 'explain', 'aria-labelledby': 'details-heading', id: 'details', tabindex: '0' });
  const provenance = h('footer', { class: 'panel--prov', 'aria-label': 'How this was computed' });

  // Legend strip above the list, with the full sentences in a small disclosure.
  // Dismissing the disclosure is held in memory for this page session only.
  const gotIt = h('button', { type: 'button', class: 'btn btn--small' }, 'Got it');
  const howto = h('details', { class: 'howto' },
    h('summary', {}, 'How to read this'),
    h('ul', { class: 'plain-list', 'aria-label': 'Legend' },
      h('li', {}, h('span', { class: 'mk mk--a', 'aria-hidden': 'true' }), `Ring: tz ${relA}`),
      h('li', {}, h('span', { class: 'mk mk--b', 'aria-hidden': 'true' }), `Diamond: tz ${relB}`),
      h('li', {}, h('span', { class: 'swatch swatch--amber', 'aria-hidden': 'true' }), 'Moves'),
      h('li', {}, h('span', { class: 'swatch swatch--cyan', 'aria-hidden': 'true' }), 'Needs a check or shifts elsewhere'),
    ),
    h('ul', { class: 'plain-list' },
      h('li', {}, h('span', { class: 'mk mk--a mk--tiny', 'aria-hidden': 'true' }), `The ring marks when the appointment happens under tz ${relA}.`),
      h('li', {}, h('span', { class: 'mk mk--b mk--tiny', 'aria-hidden': 'true' }), `The diamond marks when it happens under tz ${relB}. A diamond away from its ring means the meeting moves.`),
      h('li', {}, 'Amber is used only for appointments that move, and always comes with the word \u201CMoves\u201D. Cyan marks appointments that need a check or shift on other clocks.'),
    ),
    gotIt,
  );
  const legend = h('div', { class: 'legend-strip' }, howto);
  gotIt.addEventListener('click', () => {
    howto.remove();
    s2.heading.focus();
  });

  const instrumentHost = h('div', { class: 'masthead__side' });
  const toMoves = [
    h('a', { class: 'skip-link', href: '#step-moves', 'data-goto-moves': '' }, 'Skip to what moves'),
    h('a', { class: 'btn btn--primary btn--arrow', href: '#step-moves', 'data-goto-moves': '' }, 'See what moves'),
    h('a', { class: 'hero__skip', href: '#step-moves', 'data-goto-moves': '' }, 'Skip the intro'),
  ];
  const marquee = createMarquee(store, motion, (m) => announce(m));
  const problem = createProblem(store, motion);

  const nav = createNav(motion);
  root.append(
    toMoves[0],
    nav,
    h('header', { class: 'masthead', id: 'top' },
      h('div', { class: 'masthead__main' },
        h('p', { class: 'hero__eyebrow' }, h('span', { class: 'brand__rel num' }, `tz ${relA} \u2192 tz ${relB}`)),
        h('h1', { class: 'masthead__title' }, 'Same clock. Different moment.'),
        h('p', { class: 'masthead__lede' }, PRODUCT_SENTENCE(relA, relB)),
        summary,
        summaryMore,
        h('div', { class: 'hero__actions' },
          toMoves[1],
          h('a', { class: 'btn btn--arrow', href: '#step-schedule' }, 'Check my schedule'),
          toMoves[2],
        ),
      ),
      instrumentHost,
    ),
    marquee.root,
    h('main', { class: 'layout', id: 'main' },
      problem,
      changesHost,
      h('div', { class: 'tool' }, s1.section, s3.section),
    ),
    provenance,
    live,
  );
  const instrument = mountInstrument(instrumentHost, store, motion);

  const imports = createImportPanel(store, download, { onReplaced: () => showResults() });
  imports.toggle.classList.add('btn--primary');
  const addBtn = h('button', { type: 'button', class: 'btn' }, 'Add appointment');
  const resetBtn = h('button', { type: 'button', class: 'btn btn--quiet' }, 'Reset sample');
  s1.section.append(
    scheduleLede,
    h('div', { class: 'toolbar toolbar--step' }, scheduleCount, imports.toggle, addBtn, resetBtn),
    imports.panel,
    s2.section,
  );
  const resultsSummary = mountSummary(s2.section, store);
  s2.section.append(
    h('p', { class: 'step__lede' }, 'Each row is one appointment. Select a row to see what changes for it, why, and how it looks from other zones.'),
    h('div', { class: 'moves-grid' }, listPane, details),
  );

  /** After the schedule was replaced: bring the visitor to the new verdict. */
  const showResults = () => {
    resultsSummary.root.scrollIntoView?.({ behavior: 'auto', block: 'start' });
    resultsSummary.root.focus();
  };

  /** The first appointment that moves, else the first affected one, if any. */
  const firstAffected = () => {
    const c = store.state.comparison;
    const an = store.state.analysis;
    if (!c || !an) return undefined;
    const i = an.entries.findIndex((x) => x.kind === 'moves');
    const j = i >= 0 ? i : an.entries.findIndex((x) => x.kind !== 'same');
    return j >= 0 ? c.entries[j] : undefined;
  };

  listPane.append(legend);
  const list = mountAppointmentList(listPane, store, {
    reducedMotion,
    motion,
    focusFilter: (f) => resultsSummary.focusTile(f),
    onEmpty: () => addBtn.focus(),
    announce: (msg) => announce(msg),
  });
  mountDetailsPanel(details, store, {
    reducedMotion,
    onBackToList: () => {
      const id = store.state.selectedId;
      if (id) list.focusSelect(id);
    },
  });
  // Wide screens: the panel sits beside the list. Narrow screens: directly under the selected row.
  const mq = typeof window.matchMedia === 'function' ? window.matchMedia('(min-width: 1024px)') : null;
  const isWide = opts.wide ?? (() => (mq ? mq.matches : true));
  const grid = s2.section.querySelector<HTMLElement>('.moves-grid')!;
  const place = () => {
    const id = store.state.selectedId;
    const row = !isWide() && id ? list.rowElement(id) : null;
    const target = row ?? grid;
    if (details.parentElement === target) return;
    // Keep the selected row where the user's eyes are when the panel leaves the space above it.
    const before = row?.getBoundingClientRect().top ?? 0;
    target.appendChild(details);
    const shift = row ? row.getBoundingClientRect().top - before : 0;
    if (shift) window.scrollBy(0, shift);
  };
  store.subscribe(place);
  mq?.addEventListener?.('change', place);
  // Below 1024 px the panel opens under the row: bring its headline into view.
  listPane.addEventListener('click', (e) => {
    if (isWide() || !(e.target instanceof Element) || !e.target.closest('.appt__select')) return;
    details.querySelector('.explain__headline')?.scrollIntoView?.({ block: 'nearest' });
  });
  mountReportStep(s3.section, store, download, now);
  mountChanges(changesHost, store, { onFiltered: () => list.focusZoneFilter(), motion });
  mountProvenance(provenance, datasetA.provenance, datasetB.provenance, store.diff);

  addBtn.addEventListener('click', () => list.addAppointment());
  resetBtn.addEventListener('click', () => {
    store.replaceSchedule(sampleSchedule(), 'sample');
    const first = firstAffected();
    if (first) store.select(first.appointmentId);
    showResults();
  });

  let lastAnnounced = '';
  announce = (msg: string) => {
    // Re-set identical text so repeated updates are still announced.
    live.textContent = msg === lastAnnounced ? `${msg}\u00A0` : msg;
    lastAnnounced = live.textContent;
  };
  store.subscribe((state, changes) => {
    const c = state.comparison;
    const an = state.analysis;
    const rows = state.rows;
    const invalid = rows.filter((r) => Object.keys(r.errors).length).length;
    scheduleCount.textContent = rows.length
      ? `${rows.length} appointment${rows.length === 1 ? '' : 's'} loaded${invalid ? `, ${invalid} excluded until fixed` : ''}.`
      : 'The schedule is empty.';
    scheduleLede.textContent = SCHEDULE_LEDE[state.source];
    if (!c || !an) return;
    instrument.update();
    summary.textContent = summarySentence(an.counts, an.total);
    summary.className = `summary ${an.total === 0 ? '' : an.counts.moves > 0 ? 'summary--shift' : 'summary--same'}`;
    const more = elsewhereSentence(an);
    summaryMore.textContent = more ?? '';
    summaryMore.hidden = more === null;
    if (changes.has('comparison')) {
      announce(`${summarySentence(an.counts, an.total)}${more ? ` ${more}` : ''} Comparing tz ${c.releaseA} with tz ${c.releaseB}.${state.filterNotice ? ` ${state.filterNotice}` : ''}`);
    }
  });

  // Every route to "what moves" ends on the first moved appointment, so a keyboard user lands on the answer.
  for (const a of root.querySelectorAll<HTMLAnchorElement>('a[data-goto-moves]')) {
    a.addEventListener('click', (e) => {
      const target = firstAffected();
      if (!target) return;
      e.preventDefault();
      s2.section.scrollIntoView?.({ behavior: 'auto', block: 'start' });
      list.focusSelect(target.appointmentId);
    });
  }

  // The comparison is the point of the page: run it on launch and keep it live.
  store.runComparison();
  place();
  const first = firstAffected();
  if (first) {
    store.select(first.appointmentId);
    if (opts.autoplay) list.focusSelect(first.appointmentId);
  }
  // Last, so every section the nav points at exists.
  watchSections(nav, root);
  return store;
}
