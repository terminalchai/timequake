// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import fc from 'fast-check';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { mount } from './helpers/mount';
import { scheduleArb } from './helpers/arbitraries';
import { rowPhrase } from '../src/ui/appointment-list';
import { readableTimes, readableLocal, formatUtc } from '../src/core/format';
import { toCsv } from '../src/core/serializer';
import { SPY_MARGIN } from '../src/ui/story';
import type { Schedule } from '../src/core/types';

const css = readFileSync(resolve(__dirname, '../src/ui/styles.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const blocks = (selector: string): string[] => {
  const out: string[] = [];
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) if (m[1].split(',').map((s) => s.trim()).includes(selector)) out.push(m[2]);
  return out;
};

class FakeIO {
  static all: FakeIO[] = [];
  static opts: IntersectionObserverInit[] = [];
  els = new Set<Element>();
  constructor(private cb: (e: { target: Element; isIntersecting: boolean }[]) => void, o: IntersectionObserverInit = {}) {
    FakeIO.all.push(this);
    FakeIO.opts.push(o);
  }
  observe(el: Element) { this.els.add(el); }
  unobserve(el: Element) { this.els.delete(el); }
  disconnect() { this.els.clear(); }
  /** Report the given targets as crossing (true) or not (false) to the observers that watch them. */
  static report(target: Element, isIntersecting: boolean) {
    for (const io of FakeIO.all) if (io.els.has(target)) io.cb([{ target, isIntersecting }]);
  }
}
afterEach(() => {
  vi.unstubAllGlobals();
  FakeIO.all = [];
  FakeIO.opts = [];
});

const hasDate = (s: string) => /(^|\s)\d{1,2} [A-Z][a-z]{2}( \d{4})? \d{2}:\d{2}/.test(s);

describe('results summary', () => {
  it('is the first thing in the results, with the verdict above four tiles that carry text', () => {
    const m = mount();
    const summary = m.$('#results-summary');
    expect(m.$('#step-moves').firstElementChild!.tagName).toBe('H3');
    expect(summary.querySelector('.results__verdict')!.textContent).toBe(m.$('#summary').textContent);
    const tiles = [...summary.querySelectorAll<HTMLButtonElement>('.tile')];
    expect(tiles.map((t) => t.dataset.filter)).toEqual(['moves', 'recheck', 'elsewhere', 'same']);
    expect(tiles.map((t) => t.querySelector('.tile__label')!.textContent)).toEqual(['Moves', 'Needs a check', 'Shifts elsewhere', 'No change']);
    for (const t of tiles) {
      expect(t.querySelector('.tile__meaning')!.textContent!.length).toBeGreaterThan(10);
      expect(t.hasAttribute('aria-pressed')).toBe(true);
    }
    expect(m.$('.tile--moves').classList.contains('tile--zero')).toBe(false);
  });

  it('rolls a count that changed and shows the value as text', () => {
    const m = mount();
    const before = m.$('[data-filter="moves"] .tile__n').textContent;
    m.store.replaceSchedule([{ id: 't', title: 'T', zoneId: 'Asia/Tokyo', local: { year: 2026, month: 12, day: 4, hour: 9, minute: 0 } }], 'edited');
    const n = m.$('[data-filter="moves"] .tile__n');
    expect(before).not.toBe('0');
    expect(n.textContent).toBe('0');
    expect(m.$('[data-filter="moves"]').classList.contains('tile--zero')).toBe(true);
    m.store.replaceSchedule(
      [{ id: 'v', title: 'V', zoneId: 'America/Vancouver', local: { year: 2026, month: 12, day: 4, hour: 9, minute: 0 } }],
      'edited',
    );
    expect(m.$('[data-filter="moves"] .tile__n').textContent).toBe('1');
    expect(m.$$('[data-filter="moves"] .tile__n .roll').length).toBeGreaterThan(0);
  });
});

describe('rows', () => {
  // Feature: flow-clarity, Property 2: the row phrase and times equal the data, with a date only when the UTC dates differ
  it('shows the explain phrase and the readable times for random schedules', () => {
    const m = mount();
    fc.assert(
      fc.property(scheduleArb(8), (schedule) => {
        m.store.replaceSchedule(schedule);
        const c = m.store.state.comparison!;
        const an = m.store.state.analysis!;
        for (const li of m.$$('.appt')) {
          const sel = li.querySelector<HTMLElement>('.appt__select')!;
          const i = c.entries.findIndex((e) => e.appointmentId === sel.dataset.id);
          const e = c.entries[i];
          expect(sel.querySelector('.appt__phrase')!.textContent).toBe(rowPhrase(an.entries[i]));
          expect(sel.querySelector('.tl-sub')!.textContent!.startsWith(readableLocal(e.local))).toBe(true);
          const t = readableTimes(e.a.utcSeconds, e.b.utcSeconds);
          const text = sel.querySelector('.tl-utc')!.textContent!;
          const same = e.a.utcSeconds !== null && e.a.utcSeconds === e.b.utcSeconds;
          if (same) expect(text).toContain(t.a);
          else {
            expect(text).toContain(t.a);
            expect(text).toContain(t.b);
          }
          // The date is in the row exactly when the two instants fall on different UTC dates.
          const differ = e.a.utcSeconds !== null && e.b.utcSeconds !== null && formatUtc(e.a.utcSeconds).slice(0, 10) !== formatUtc(e.b.utcSeconds).slice(0, 10);
          expect(hasDate(text)).toBe(differ);
          // Full ISO instants stay out of the row.
          expect(sel.textContent).not.toMatch(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/);
        }
      }),
      { numRuns: 100 },
    );
  });

  it('keeps the full ISO instants in the table view', () => {
    const m = mount();
    expect(m.$('.data-table').textContent).toContain('2026-12-04T17:00Z');
  });

  it('marks the selected row by more than colour and quiets rows that are not affected', () => {
    const m = mount();
    const selected = m.$('.tl-row--selected');
    expect(selected.getAttribute('aria-pressed')).toBe('true');
    expect(blocks('.tl-row--selected .tl-title::after').join('')).toMatch(/content:\s*'Selected'/);
    expect(m.$$('.appt__select').filter((b) => b.querySelector('[data-kind="same"]')).every((b) => b.classList.contains('tl-row--quiet'))).toBe(true);
    expect(m.$$('.appt__select').filter((b) => !b.querySelector('[data-kind="same"]')).every((b) => !b.classList.contains('tl-row--quiet'))).toBe(true);
  });

  it('has Edit and Remove with an icon, a visible word and an accessible name', () => {
    const m = mount();
    const li = m.$('.appt');
    for (const [cls, word] of [['.appt__toggle', 'Edit'], ['.appt__remove', 'Remove']] as const) {
      const b = li.querySelector<HTMLButtonElement>(cls)!;
      expect(b.textContent).toBe(word);
      expect(b.querySelector('svg')!.getAttribute('aria-hidden')).toBe('true');
      expect(b.getAttribute('aria-label')).toContain(li.querySelector('.tl-title')!.textContent!);
    }
  });

  it('shows "Page X of Y" in the pager', () => {
    const m = mount();
    const rows: Schedule = Array.from({ length: 120 }, (_, i) => ({ id: `r${i}`, title: `Row ${i}`, zoneId: 'Asia/Tokyo', local: { year: 2026, month: 12, day: 4, hour: 9, minute: 0 } }));
    m.store.replaceSchedule(rows);
    expect(m.$('.pager__page').textContent).toBe('Page 1 of 3');
    m.$<HTMLButtonElement>('.pager [data-page="next"]').click();
    expect(m.$('.pager__page').textContent).toBe('Page 2 of 3');
    expect(m.$('.pager__count').textContent).toBe('Showing 51 to 100 of 120');
  });
});

describe('explanation panel', () => {
  it('has no inner scroll container in its default state', () => {
    for (const sel of ['.explain', '.explain--tall', '.explain__body', '.details__body']) {
      for (const body of blocks(sel)) expect(body, sel).not.toMatch(/overflow(-y)?:\s*(auto|scroll)/);
    }
    expect(blocks('.explain').join('')).not.toMatch(/max-height/);
    const m = mount();
    expect(m.$('#details').classList.contains('explain--tall')).toBe(false);
  });

  it('stops being sticky and scrolls with the page when it is taller than the viewport', () => {
    const m = mount();
    const panel = m.$('#details');
    expect(blocks('.explain--tall').join('')).toMatch(/position:\s*static/);
    Object.defineProperty(panel, 'offsetHeight', { configurable: true, get: () => 5000 });
    m.$<HTMLDetailsElement>('#details [data-section="detail"]').dispatchEvent(new Event('toggle'));
    expect(panel.classList.contains('explain--tall')).toBe(true);
    Object.defineProperty(panel, 'offsetHeight', { configurable: true, get: () => 300 });
    m.$<HTMLDetailsElement>('#details [data-section="detail"]').dispatchEvent(new Event('toggle'));
    expect(panel.classList.contains('explain--tall')).toBe(false);
  });

  it('remembers which sections the user opened when the panel is drawn again', () => {
    const m = mount();
    const viewers = m.$<HTMLDetailsElement>('#details [data-section="viewers"]');
    viewers.open = true;
    viewers.dispatchEvent(new Event('toggle'));
    m.store.select('van-fallback');
    expect(m.$<HTMLDetailsElement>('#details [data-section="viewers"]').open).toBe(true);
  });

  it('on a phone, selecting a row brings the panel headline into view', () => {
    const m = mount({ wide: false });
    const spy = vi.fn();
    window.HTMLElement.prototype.scrollIntoView = spy;
    m.$$<HTMLButtonElement>('.appt__select')[2].click();
    expect(spy).toHaveBeenCalled();
    expect(m.$('#details').parentElement!.classList.contains('appt')).toBe(true);
    expect(m.$('#details .explain__headline')).not.toBeNull();
    expect(m.$('#details .explain__back')).not.toBeNull();
  });
});

describe('import: a guided panel with a preview', () => {
  const csv = (rows: string[]) => `id,title,date,time,zone\n${rows.join('\n')}\n`;
  const open = (m: ReturnType<typeof mount>, text: string) => {
    m.button('Use my own schedule').click();
    m.$<HTMLTextAreaElement>('#import-text').value = text;
  };

  it('offers a drop zone with a native file input, an example table and one template action', () => {
    const m = mount();
    m.button('Use my own schedule').click();
    const input = m.$<HTMLInputElement>('#import-file');
    expect(input.type).toBe('file');
    expect(input.closest('label.dropzone')).not.toBeNull();
    expect(m.$('.dropzone').textContent).toContain('Drop a .csv or .json file here');
    expect([...m.$$('.example thead th')].map((th) => th.textContent)).toEqual(['id', 'title', 'date', 'time', 'zone']);
    expect(m.$$('.example tbody tr')).toHaveLength(1);
    expect(m.button('Download CSV template')).toBeDefined();
    expect(m.$('.import__export').textContent).toContain('Export current schedule');
    expect(m.root.textContent).not.toContain('{"appointments":[{"id","title","date","time","zone"}]} or CSV with the header');
  });

  it('previews what was found and skipped, and changes nothing until Replace', () => {
    const m = mount();
    const before = JSON.stringify(m.store.state.rows);
    open(m, csv(['a,One,2026-12-04,09:00,Asia/Tokyo', 'b,Mars call,2026-12-04,09:00,Mars/Base', 'c,Three,2026-12-05,10:00,America/Vancouver']));
    m.button('Check import').click();
    const preview = m.$('.import-preview');
    expect(preview.hidden).toBe(false);
    expect(preview.textContent).toContain('3 appointments found, 1 skipped.');
    expect(preview.textContent).toContain('Mars call');
    expect(preview.textContent).toContain('Mars/Base');
    expect(preview.textContent).toContain('Nothing has changed yet.');
    expect(JSON.stringify(m.store.state.rows)).toBe(before);
    m.button('Cancel').click();
    expect(m.$('.import-preview').hidden).toBe(true);
    expect(JSON.stringify(m.store.state.rows)).toBe(before);
  });

  // Feature: flow-clarity, Property 3: the preview is inert and its counts equal what Replace produces
  it('leaves the store identical until Replace, and the counts equal the result', () => {
    const m = mount();
    m.button('Use my own schedule').click();
    fc.assert(
      fc.property(scheduleArb(10), fc.array(fc.boolean(), { maxLength: 10 }), (schedule, bad) => {
        const mixed = schedule.map((a, i) => (bad[i] ? { ...a, zoneId: 'Mars/Base' } : a));
        const before = JSON.stringify([m.store.state.rows, m.store.state.selectedId, m.store.state.filter]);
        m.$<HTMLTextAreaElement>('#import-text').value = toCsv(mixed);
        m.$<HTMLTextAreaElement>('#import-text').dispatchEvent(new Event('input', { bubbles: true }));
        m.button('Check import').click();
        if (mixed.length === 0) return;
        expect(JSON.stringify([m.store.state.rows, m.store.state.selectedId, m.store.state.filter])).toBe(before);
        const text = m.$('.import-preview').textContent!;
        const skipped = mixed.filter((_, i) => bad[i]).length;
        expect(text).toContain(`${mixed.length} appointment${mixed.length === 1 ? '' : 's'} found${skipped ? `, ${skipped} skipped` : ''}.`);
        // Cancel changes nothing.
        m.button('Cancel').click();
        expect(JSON.stringify([m.store.state.rows, m.store.state.selectedId, m.store.state.filter])).toBe(before);
        // Replace: the rows excluded equal the preview's skipped count.
        m.$<HTMLTextAreaElement>('#import-text').dispatchEvent(new Event('input', { bubbles: true }));
        m.button('Check import').click();
        m.button('Replace my schedule').click();
        expect(m.store.state.rows).toHaveLength(mixed.length);
        expect(m.store.state.rows.filter((r) => Object.keys(r.errors).length)).toHaveLength(skipped);
      }),
      { numRuns: 60 },
    );
  });

  it('does not preview a malformed file and says the schedule was not changed', () => {
    const m = mount();
    const before = JSON.stringify(m.store.state.rows);
    open(m, 'id,title,date,time,zone\na,,2026-13-01,09:00,America/Vancouver\n');
    m.button('Check import').click();
    expect(m.$('.import-preview').hidden).toBe(true);
    expect(m.$('.import-status').textContent).toContain('Your schedule was not changed');
    expect(JSON.stringify(m.store.state.rows)).toBe(before);
  });

  it('drops a file onto the zone and previews it', async () => {
    const m = mount();
    m.button('Use my own schedule').click();
    const file = new File([csv(['a,One,2026-12-04,09:00,Asia/Tokyo'])], 'mine.csv', { type: 'text/csv' });
    const ev = new Event('drop', { bubbles: true, cancelable: true }) as Event & { dataTransfer: unknown };
    ev.dataTransfer = { files: [file] };
    m.$('.dropzone').dispatchEvent(ev);
    await vi.waitFor(() => expect(m.$('.import-preview').hidden).toBe(false));
    expect(m.$('.import-preview').textContent).toContain('1 appointment found.');
  });

  it('after Replace the focus is on the results summary and the live region carries the verdict', () => {
    const m = mount();
    open(m, csv(['a,One,2026-12-04,09:00,America/Vancouver']));
    m.button('Check import').click();
    m.button('Replace my schedule').click();
    expect(document.activeElement).toBe(m.$('#results-summary'));
    expect(m.$('#live-region').textContent).toContain(m.$('.results__verdict').textContent!);
    expect(m.$('.import-status').textContent).toContain('Imported 1 appointment');
  });

  it('after Reset sample the focus is on the results summary and the live region carries the verdict', () => {
    const m = mount();
    m.store.replaceSchedule([{ id: 't', title: 'T', zoneId: 'Asia/Tokyo', local: { year: 2026, month: 12, day: 4, hour: 9, minute: 0 } }], 'edited');
    m.$<HTMLElement>('.tl-row').focus();
    m.button('Reset sample').click();
    expect(document.activeElement).toBe(m.$('#results-summary'));
    expect(m.$('#live-region').textContent).toContain(m.$('.results__verdict').textContent!);
  });
});

describe('scroll-spy and hand-offs', () => {
  const sections = ['#problem', '#changes', '#step-schedule', '#step-moves', '#step-report'];

  it('observes the five sections through a thin band of the viewport', () => {
    vi.stubGlobal('IntersectionObserver', FakeIO);
    const m = mount();
    const spy = FakeIO.all.find((io) => io.els.size === 5)!;
    expect(spy).toBeDefined();
    expect(FakeIO.opts[FakeIO.all.indexOf(spy)].rootMargin).toBe(SPY_MARGIN);
    expect([...spy.els].map((el) => '#' + el.id)).toEqual(sections);
    expect(m.$$('.topnav__links a[aria-current]')).toHaveLength(0);
  });

  // Feature: flow-clarity, Property 4: exactly one nav link is current when something crosses the band, none otherwise
  it('marks exactly one link, the last crossing section, and none when nothing crosses', () => {
    vi.stubGlobal('IntersectionObserver', FakeIO);
    const m = mount();
    const targets = sections.map((s) => m.$(s));
    fc.assert(
      fc.property(fc.array(fc.tuple(fc.integer({ min: 0, max: 4 }), fc.boolean()), { minLength: 1, maxLength: 20 }), (events) => {
        const crossing = new Set<number>();
        for (const [i, on] of events) {
          FakeIO.report(targets[i], on);
          if (on) crossing.add(i);
          else crossing.delete(i);
          const current = m.$$('.topnav__links a[aria-current="true"]');
          if (crossing.size === 0) expect(current).toHaveLength(0);
          else {
            expect(current).toHaveLength(1);
            expect(current[0].getAttribute('href')).toBe(sections[Math.max(...crossing)]);
          }
        }
        for (const i of crossing) FakeIO.report(targets[i], false);
      }),
      { numRuns: 100 },
    );
  });

  it('marks no link when the page cannot observe', () => {
    vi.stubGlobal('IntersectionObserver', undefined);
    const m = mount();
    expect(m.$$('.topnav__links a[aria-current]')).toHaveLength(0);
  });

  it('ends the problem and what-changed sections with one clear next action', () => {
    const m = mount();
    const next = m.$<HTMLAnchorElement>('#problem .story__next');
    expect(next.getAttribute('href')).toBe('#changes');
    expect(next.textContent).toBe('See what changed in tz 2026b');
    const moves = m.$<HTMLAnchorElement>('#changes .changes__next');
    expect(moves.getAttribute('href')).toBe('#step-moves');
    expect(moves.textContent).toBe('See which of your appointments move');
    moves.click();
    expect(document.activeElement?.closest('.appt')).not.toBeNull();
  });

  it('closes with one statement and one action', () => {
    const m = mount();
    const band = m.$('#step-report');
    expect(band.querySelectorAll('h2')).toHaveLength(1);
    expect(band.querySelector('h2')!.textContent).toBe('04 / Know which meetings move before the upgrade does.');
    expect(band.querySelector('.closing__line')).toBeNull();
    expect(band.querySelectorAll('.btn--primary')).toHaveLength(1);
  });

  it('puts a compact instrument between the headline and the paragraph on small screens (CSS order)', () => {
    const media = css.slice(css.indexOf('@media (max-width: 1023px)'));
    const rule = (sel: string) => {
      const i = media.indexOf(`${sel} {`);
      return i < 0 ? '' : media.slice(i, media.indexOf('}', i));
    };
    expect(rule('.masthead__main')).toMatch(/display:\s*contents/);
    expect(rule('.masthead__main > .masthead__title')).toMatch(/order:\s*2/);
    expect(rule('.masthead__side')).toMatch(/order:\s*3/);
    expect(rule('.masthead__main > *')).toMatch(/order:\s*5/);
  });
});
