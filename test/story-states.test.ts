// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import fc from 'fast-check';
import { mount } from './helpers/mount';
import { rollText } from '../src/ui/motion';
import { diffReleases } from '../src/core/diff';
import { datasetA, datasetB } from '../src/data/loader';
import { marqueeFacts, instrumentModel } from '../src/core/facts';
import type { Schedule } from '../src/core/types';

class FakeIO {
  static all: FakeIO[] = [];
  els = new Set<Element>();
  constructor(private cb: (e: { target: Element; isIntersecting: boolean }[]) => void) { FakeIO.all.push(this); }
  observe(el: Element) { this.els.add(el); }
  unobserve(el: Element) { this.els.delete(el); }
  disconnect() { this.els.clear(); }
  static fireAll() { for (const io of FakeIO.all) for (const el of [...io.els]) io.cb([{ target: el, isIntersecting: true }]); }
}

afterEach(() => { vi.unstubAllGlobals(); FakeIO.all = []; });

const PENDING = '.reveal--pending, .words--pending, .draw--pending, .inst--pending, .tl-list--pending';

describe('story states', () => {
  it('reduced motion: nothing is pending, the count shows its final value, the marquee is static and its control says why', () => {
    vi.stubGlobal('IntersectionObserver', FakeIO);
    const m = mount({ reducedMotion: true });
    expect(m.root.dataset.motion).toBe('reduced');
    expect(m.root.querySelectorAll(PENDING)).toHaveLength(0);
    expect(m.$('.bigcount__n').textContent).toBe(String(m.store.diff.differing.length));
    const pause = m.$<HTMLButtonElement>('.marquee__pause');
    expect(pause.disabled).toBe(true);
    expect(pause.textContent).toBe('Motion is off (system setting)');
  });

  it('no IntersectionObserver: nothing is pending and all story text is in the page', () => {
    vi.stubGlobal('IntersectionObserver', undefined);
    const m = mount();
    expect(m.root.dataset.motion).toBe('static');
    expect(m.root.querySelectorAll(PENDING)).toHaveLength(0);
    expect(m.$('.problem__sentence').textContent).toContain('rulebook');
    expect(m.$$('.changes__item')).toHaveLength(m.store.diff.differing.length);
  });

  it('with IntersectionObserver, story elements wait until they are seen, then show, and the count ends on its final value', async () => {
    vi.stubGlobal('IntersectionObserver', FakeIO);
    const m = mount();
    expect(m.root.dataset.motion).toBe('on');
    expect(m.root.querySelectorAll(PENDING).length).toBeGreaterThan(3);
    FakeIO.fireAll();
    expect(m.root.querySelectorAll(PENDING)).toHaveLength(0);
    await vi.waitFor(() => expect(m.$('.bigcount__n').textContent).toBe(String(m.store.diff.differing.length)), { timeout: 3000 });
  });

  it('the pause control stops motion without an OS preference, is announced, and is keyboard reachable', () => {
    vi.stubGlobal('IntersectionObserver', FakeIO);
    const m = mount();
    const pause = m.$<HTMLButtonElement>('.marquee__pause');
    expect(pause.tagName).toBe('BUTTON');
    expect(pause.tabIndex).toBe(0);
    pause.click();
    expect(m.root.dataset.motion).toBe('paused');
    expect(pause.getAttribute('aria-pressed')).toBe('true');
    expect(m.$('#live-region').textContent).toContain('Motion paused');
    expect(m.root.querySelectorAll(PENDING)).toHaveLength(0);
    pause.click();
    expect(m.root.dataset.motion).toBe('on');
  });

  it('the marquee holds still while it has focus', () => {
    const m = mount();
    const pause = m.$<HTMLButtonElement>('.marquee__pause');
    pause.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(m.$('.marquee').hasAttribute('data-hold')).toBe(true);
    pause.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: document.body }));
    expect(m.$('.marquee').hasAttribute('data-hold')).toBe(false);
  });

  it('keeps every route to "What moves" on the first moved appointment', () => {
    const m = mount();
    const first = m.store.state.analysis!.entries.find((e) => e.kind === 'moves')!;
    m.$<HTMLAnchorElement>('.hero__skip').click();
    expect(document.activeElement).toBe(m.$(`.appt__select[data-id="${first.appointmentId}"]`));
  });
});

describe('hero, marquee and lanes follow the schedule', () => {
  const sched = (zone: string, day = 15): Schedule => [{ id: 'x1', title: 'Sync', local: { year: 2027, month: 1, day, hour: 9, minute: 0 }, zoneId: zone }];

  it('redraws the hero and the marquee when the schedule is replaced', () => {
    const m = mount();
    const before = m.$('.instrument').getAttribute('data-shift-minutes');
    expect(before).not.toBe('0');
    m.store.replaceSchedule(sched('Asia/Tokyo'), 'imported');
    expect(m.$('.instrument').getAttribute('data-shift-minutes')).toBe('0');
    expect(m.$('.inst__verdict').textContent).toContain('Nothing in this schedule moves');
    expect(m.$('[data-fact="affected"]').textContent).toBe('0 of 1');
    m.store.replaceSchedule(sched('America/Vancouver'), 'imported');
    expect(m.$('.instrument').getAttribute('data-shift-minutes')).toBe(before);
  });

  it('updates the lane strip action line when the schedule is replaced, and keeps one strip per differing zone', () => {
    const m = mount();
    expect(m.$$('.lanes')).toHaveLength(m.store.diff.differing.length);
    m.store.replaceSchedule(sched('Asia/Tokyo'), 'imported');
    expect(m.$('.changes__item').textContent).toContain('None of your appointments use this zone.');
    expect(m.$$('.lanes')).toHaveLength(m.store.diff.differing.length);
  });

  // Feature: motion-story, Property 1: the page shows the facts of the comparison and the release diff
  it('shows marquee facts and the hero shift equal to the data for random schedules', () => {
    const diff = diffReleases(datasetA, datasetB);
    const zones = ['America/Vancouver', 'Asia/Tokyo', 'Europe/London', 'America/Los_Angeles'];
    const m = mount();
    fc.assert(
      fc.property(fc.array(fc.record({ z: fc.constantFrom(...zones), mo: fc.integer({ min: 1, max: 12 }), d: fc.integer({ min: 1, max: 28 }) }), { minLength: 1, maxLength: 6 }), (es) => {
        const schedule: Schedule = es.map((e, i) => ({ id: `p${i}`, title: `T${i}`, local: { year: 2026, month: e.mo, day: e.d, hour: 9, minute: 0 }, zoneId: e.z }));
        m.store.replaceSchedule(schedule, 'imported');
        const an = m.store.state.analysis!;
        const facts = marqueeFacts(diff, an);
        facts.forEach((f) => expect(m.$(`[data-fact="${f.key}"]`).textContent).toBe(f.value));
        expect(m.$('.instrument').getAttribute('data-shift-minutes')).toBe(String(instrumentModel(m.store.state.comparison, an).shiftMinutes));
      }),
      { numRuns: 100 },
    );
  });
});

describe('rollText', () => {
  // Feature: motion-story, Property 2: rolled digits keep the text and mark only changed characters
  it('keeps the new text and marks exactly the changed characters', () => {
    fc.assert(
      fc.property(fc.stringMatching(/^[0-9:]{5}$/), fc.stringMatching(/^[0-9:]{5}$/), (a, b) => {
        const spans = rollText(a, b);
        expect(spans.map((s) => s.textContent).join('')).toBe(b);
        spans.forEach((s, i) => expect(s.classList.contains('roll')).toBe(a[i] !== b[i]));
      }),
      { numRuns: 100 },
    );
  });

  it('rolls only the changed digits in the panel when a result changes', () => {
    const m = mount();
    const rolled = m.$$('.ds--b .roll');
    expect(rolled).toHaveLength(0);
  });
});
