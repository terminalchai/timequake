// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { mount } from './helpers/mount';
import { mountApp } from '../src/ui/app';
import { whyItMoves, viewerViews } from '../src/core/explain';
import { summarySentence } from '../src/core/analysis';
import { datasetA, datasetB } from '../src/data/loader';
import { formatOffset } from '../src/core/format';
import { offsetAt } from '../src/core/model';
import { getZone } from '../src/core/zones';

const select = (m: ReturnType<typeof mount>, id: string) => m.timelineButtons().find((b) => b.dataset.id === id)!.click();

describe('Orientation and steps', () => {
  it('says what the tool does and states the verdict as a sentence', () => {
    const { $, store } = mount();
    expect($('.masthead__lede').textContent).toContain('Upgrading the time zone database can silently move meetings');
    expect($('.masthead__lede').textContent).toContain('tz 2026a to tz 2026b');
    const c = store.state.comparison!;
    expect($('#summary').textContent).toBe(summarySentence(store.state.analysis!.counts, c.totalCount));
    expect($('#summary').classList.contains('summary--shift')).toBe(true);
  });

  it('says "Nothing moves." without amber when nothing moves', () => {
    const m = mount();
    m.store.replaceSchedule(m.store.validSchedule().filter((a) => a.zoneId === 'Asia/Tokyo'));
    expect(m.$('#summary').textContent).toBe('Nothing is affected.');
    expect(m.$('#summary').classList.contains('summary--shift')).toBe(false);
  });

  it('has three numbered steps in order and a step indicator linking to each', () => {
    const { $, $$, root } = mount();
    const steps = $$('.tool > section.step');
    expect(steps.map((s) => s.id)).toEqual(['step-schedule', 'step-report']);
    // "What moves" is the results block inside the workbench; its anchor still works.
    expect($('#step-schedule').contains($('#step-moves'))).toBe(true);
    expect($('#step-moves h3')!.textContent).toBe('What moves');
    expect(steps.map((s) => s.querySelector('h2')!.textContent)).toEqual(['03 / Your schedule', '04 / Know which meetings move before the upgrade does.']);
    const links = $$<HTMLAnchorElement>('nav.topnav .topnav__links a');
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['#problem', '#changes', '#step-schedule', '#step-moves', '#step-report']);
    expect(links.map((a) => a.textContent)).toEqual(['The problem', 'What changed', 'Your schedule', 'What moves', 'Report']);
    for (const a of links) expect(root.querySelector(a.getAttribute('href')!)).not.toBeNull();
  });

  it('shows the schedule actions in step 1 and the report only in step 3', () => {
    const { $, $$, button } = mount();
    const step1 = $('#step-schedule');
    for (const label of ['Use my own schedule', 'Add appointment', 'Reset sample']) expect(step1.contains(button(label))).toBe(true);
    expect($('#step-schedule').textContent).toContain('sample schedule is loaded');
    // The count and the three actions share one compact line.
    const bar = $('#step-schedule .toolbar--step');
    expect(bar.querySelector('#schedule-count')!.textContent).toBe('8 appointments loaded.');
    expect([...bar.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Use my own schedule', 'Add appointment', 'Reset sample']);
    expect($('#step-report').contains($('#download-report'))).toBe(true);
    expect($$('#download-report')).toHaveLength(1);
    expect($('#step-moves').querySelector('#download-report')).toBeNull();
  });

  it('offers a CSV template that the importer accepts', () => {
    const { $, button, downloads, store } = mount();
    button('Use my own schedule').click();
    button('Download CSV template').click();
    expect(downloads[0].filename).toBe('timequake-template.csv');
    $<HTMLTextAreaElement>('#import-text').value = downloads[0].body;
    button('Check import').click();
    button('Replace my schedule').click();
    expect(store.state.rows).toHaveLength(1);
    expect(store.state.rows[0].fields.id).toBe('example-1');
  });
});

describe('Explanation panel content', () => {
  it('orders headline, consequence, why, other zones, then the cards as detail', () => {
    const { $, $$ } = mount();
    const body = $('#details .details__body');
    const order = [...body.children].map((c) => c.className.split(' ')[0]);
    expect(order).toEqual(['appt-id', 'explain__headline', 'answer', 'explain__consequence', 'explain__sec', 'explain__sec', 'explain__sec']);
    expect($('#details .answer').textContent).toContain('17:00');
    expect($('#details .answer').textContent).toContain('16:00');
    expect($('#details .answer').textContent).toContain('Shifted');
    expect($('#details [data-section="why"]').hasAttribute('open')).toBe(true);
    expect($('#details [data-section="viewers"]').hasAttribute('open')).toBe(false);
    expect($('#details [data-section="detail"]').hasAttribute('open')).toBe(false);
    expect($$('#details .explain__h').map((x) => x.textContent)).toEqual(['Why it moves', 'What other people see', 'Before and after in detail']);
    expect(body.children[6].querySelectorAll('.ds')).toHaveLength(2);
    expect(body.children[6].querySelector('.cards')).not.toBeNull();
  });
  it('shows the why text from the datasets', () => {
    const m = mount();
    select(m, 'van-standup');
    const e = m.store.state.comparison!.entries.find((x) => x.appointmentId === 'van-standup')!;
    const text = m.$('#details .explain__why').textContent!;
    expect(text).toBe(whyItMoves(datasetA, datasetB, e).sentence);
    const tA = offsetAt(getZone(datasetA, e.zoneId), e.a.utcSeconds!);
    const tB = offsetAt(getZone(datasetB, e.zoneId), e.b.utcSeconds!);
    expect(text).toContain(`${formatOffset(tA.offset)} (${tA.abbr})`);
    expect(text).toContain(`${formatOffset(tB.offset)} (${tB.abbr})`);
    const items = m.$$('#details [data-section="why"] ul li').map((li) => li.textContent);
    expect(items[0]).toContain(`${formatOffset(tA.offset)} (${tA.abbr})`);
    expect(items[1]).toContain(`${formatOffset(tB.offset)} (${tB.abbr})`);
  });

  it('states only the offsets when the releases agree', () => {
    const m = mount();
    m.store.replaceSchedule(m.store.validSchedule().filter((a) => a.zoneId === 'Asia/Tokyo'));
    select(m, 'tyo-retro');
    expect(m.$('#details .explain__headline').textContent).toBe('No change');
    expect(m.$('#details .explain__why')).toBeNull();
    expect(m.$('#details [data-section="why"] .explain__h').textContent).toBe('What the data says');
  });

  it('lists other zones from the schedule with before and after local times', () => {
    const m = mount();
    select(m, 'van-standup');
    const e = m.store.state.comparison!.entries.find((x) => x.appointmentId === 'van-standup')!;
    const expected = viewerViews(datasetA, datasetB, e, m.store.state.comparison!.entries.map((x) => x.zoneId));
    const lines = m.$$('#details .viewer');
    expect(lines).toHaveLength(expected.length);
    expect(lines).toHaveLength(3);
    for (const [i, v] of expected.entries()) {
      expect(lines[i].textContent).toContain(v.zoneId.replace(/_/g, ' '));
      expect(lines[i].textContent).toContain(String(v.before.local.hour).padStart(2, '0') + ':');
      expect(lines[i].textContent).toContain('\u2192');
    }
  });

  it('explains an overlap in plain words with the technical term as secondary text', () => {
    const m = mount();
    select(m, 'van-fallback');
    const d = m.$('#details').textContent!;
    expect(m.$('#details .explain__headline').textContent).toBe('Same moment, but this local time no longer happens twice');
    expect(d).toContain('This local time happens twice that day (clocks go back).');
    expect(d).toContain('(Overlap)');
    expect(d).toContain('(Exact)');
  });

  it('explains a gap in plain words', () => {
    const m = mount();
    const van = m.$$('.appt')[0];
    m.input(van.querySelector<HTMLInputElement>('[data-field="date"]')!, '2027-03-14');
    m.input(van.querySelector<HTMLInputElement>('[data-field="time"]')!, '02:30');
    select(m, 'van-standup');
    const d = m.$('#details').textContent!;
    expect(d).toContain('This local time does not exist that day (clocks jump forward).');
    expect(d).toContain('(Gap)');
    expect(d).not.toContain('wall clock');
    expect(m.root.textContent).not.toContain('wall clock');
  });
});

describe('Row actions', () => {
  it('puts Edit and Remove on the row line with the title in their names', () => {
    const { $$ } = mount();
    for (const li of $$('.appt')) {
      const title = li.querySelector('.tl-title')!.textContent!;
      const line = li.querySelector('.appt__line')!;
      const actions = line.querySelector(':scope > .appt__actions')!;
      expect(actions).not.toBeNull();
      expect([...actions.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Edit', 'Remove']);
      expect(actions.querySelector('.appt__toggle')!.getAttribute('aria-label')).toBe(`Edit ${title}`);
      expect(actions.querySelectorAll('button')[1].getAttribute('aria-label')).toBe(`Remove ${title}`);
      expect(line.querySelector('.appt__select')).not.toBeNull();
    }
    expect($$('.appt__read')).toHaveLength(0);
  });
});

describe('Explanation placement', () => {
  it('sits beside the list on wide screens', () => {
    const m = mount({ wide: true });
    select(m, 'lon-sync');
    expect(m.$('#details').parentElement!.classList.contains('moves-grid')).toBe(true);
  });

  it('sits directly under the selected row on narrow screens and follows the selection', () => {
    const m = mount({ wide: false });
    const li = (id: string) => m.timelineButtons().find((b) => b.dataset.id === id)!.closest('li')!;
    const first = m.store.state.selectedId!;
    expect(m.$('#details').parentElement).toBe(li(first));
    select(m, 'lon-sync');
    expect(m.$('#details').parentElement).toBe(li('lon-sync'));
    expect(li(first).querySelector('#details')).toBeNull();
    expect(m.$('#details').previousElementSibling!.classList.contains('appt__fields')).toBe(true);
    expect(m.$$('#details')).toHaveLength(1);
    expect(m.$('#details .details__title').textContent).toBe('London partner sync');
  });

  it('returns to the grid when the selected row is hidden by the filter', () => {
    const m = mount({ wide: false });
    select(m, 'van-summer');
    m.$<HTMLButtonElement>('[data-filter="moves"]').click();
    expect(m.$('#details').parentElement!.classList.contains('moves-grid')).toBe(true);
    m.$<HTMLButtonElement>('[data-filter="all"]').click();
    expect(m.$('#details').parentElement!.tagName).toBe('LI');
  });

  it('moves when the viewport crosses 1024 px', () => {
    let wide = false;
    const listeners: (() => void)[] = [];
    const original = window.matchMedia;
    window.matchMedia = ((q: string) => ({
      get matches() {
        return q.includes('min-width') ? wide : false;
      },
      media: q,
      addEventListener: (_: string, fn: () => void) => listeners.push(fn),
      removeEventListener: () => {},
    })) as unknown as typeof window.matchMedia;
    try {
      document.body.innerHTML = '<div id="app"></div>';
      const store = mountApp(document.getElementById('app')!, { datasetA, datasetB, download: () => {}, reducedMotion: () => false });
      const details = document.getElementById('details')!;
      expect(details.parentElement!.tagName).toBe('LI');
      wide = true;
      for (const fn of listeners) fn();
      expect(details.parentElement!.classList.contains('moves-grid')).toBe(true);
      expect(store.state.selectedId).not.toBeNull();
    } finally {
      window.matchMedia = original;
    }
  });

  it('"Back to this row" returns focus to the selected row button', () => {
    const m = mount({ wide: false });
    select(m, 'lon-sync');
    m.$<HTMLButtonElement>('.explain__back').click();
    expect((document.activeElement as HTMLElement).dataset.id).toBe('lon-sync');
  });
});
describe('Report step', () => {
  it('has one primary button, a format choice, and a description', () => {
    const { $, $$, downloads } = mount();
    const btn = $<HTMLButtonElement>('#download-report');
    expect(btn.textContent).toBe('Download report');
    expect(btn.classList.contains('btn--primary')).toBe(true);
    expect($$<HTMLOptionElement>('#report-format option').map((o) => o.textContent)).toEqual(['Markdown', 'CSV', 'JSON']);
    expect($('#report-desc').textContent).toContain('UTC time under both releases');
    btn.click();
    expect(downloads[0].filename).toMatch(/\.md$/);
    $<HTMLSelectElement>('#report-format').value = 'csv';
    btn.click();
    expect(downloads[1].filename).toMatch(/\.csv$/);
  });

  it('is disabled with a visible explanation when nothing is valid', () => {
    const { $, $$ } = mount();
    while ($$('.appt').length) $$<HTMLButtonElement>('.appt button').find((b) => b.textContent === 'Remove')!.click();
    const btn = $<HTMLButtonElement>('#download-report');
    expect(btn.disabled).toBe(true);
    expect($('#export-hint').hidden).toBe(false);
    expect($('#export-hint').textContent).toContain('no valid appointments');
    expect(btn.getAttribute('aria-describedby')).toContain($('#export-hint').id);
  });
});

describe('How this was computed', () => {
  it('keeps a sentence visible and the details closed by default', () => {
    const { $ } = mount();
    const foot = $('.panel--prov');
    const details = foot.querySelector('details')!;
    expect(details.open).toBe(false);
    expect(details.querySelector('summary')!.textContent).toBe('How this was computed');
    const note = foot.querySelector('.prov-note')!;
    expect(details.contains(note)).toBe(false);
    expect(note.textContent).toContain('two pinned tzdata packages');
    expect(note.textContent).toContain('never used');
    expect(details.textContent).toContain(datasetA.provenance.sha256);
    expect(details.textContent).toContain(datasetB.provenance.sha256);
  });
});

describe('How to read this', () => {
  it('has three full sentences in a disclosure above the list, can be dismissed, and never touches storage', () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const m = mount();
    const note = m.$('.howto');
    expect(note.querySelectorAll('.plain-list:not([aria-label]) li')).toHaveLength(3);
    expect(note.textContent).toContain('ring');
    expect(note.textContent).toContain('diamond');
    expect(note.textContent).toContain('Amber');
    expect(m.$('#step-moves').contains(note)).toBe(true);
    m.button('Got it').click();
    expect(m.root.querySelector('.howto')).toBeNull();
    expect(setItem).not.toHaveBeenCalled();
    // Memory only: a fresh page load shows it again.
    expect(mount().$('.howto')).not.toBeNull();
    setItem.mockRestore();
  });
});
