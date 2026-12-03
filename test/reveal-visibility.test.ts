// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fc from 'fast-check';
import { mount } from './helpers/mount';
import { Motion, REVEAL_PX } from '../src/ui/motion';
import type { Schedule } from '../src/core/types';

/** An observer that decides like a real one would for threshold 0 and a bottom rootMargin, from element rectangles. */
class FakeIO {
  static all: FakeIO[] = [];
  static options: IntersectionObserverInit[] = [];
  els = new Set<Element>();
  bottomMargin = 0;
  constructor(private cb: (e: { target: Element; isIntersecting: boolean }[]) => void, opts: IntersectionObserverInit = {}) {
    FakeIO.all.push(this);
    FakeIO.options.push(opts);
    const m = /(-?\d+)px\s*0px$/.exec(opts.rootMargin ?? '') ?? /0px\s+0px\s+(-?\d+)px/.exec(opts.rootMargin ?? '');
    this.bottomMargin = m ? Number(m[1]) : 0;
    if (opts.threshold !== undefined && opts.threshold !== 0) this.bottomMargin = NaN; // a ratio threshold is modelled below
    this.ratio = typeof opts.threshold === 'number' ? opts.threshold : 0;
  }
  ratio = 0;
  observe(el: Element) { this.els.add(el); }
  unobserve(el: Element) { this.els.delete(el); }
  disconnect() { this.els.clear(); }
  /** Report every observed element from its current rectangle. */
  static report(vh: number) {
    for (const io of FakeIO.all) {
      for (const el of [...io.els]) {
        const r = el.getBoundingClientRect();
        const margin = Number.isNaN(io.bottomMargin) ? 0 : io.bottomMargin;
        const rootBottom = vh + margin; // margin is negative: the root shrinks
        const visible = Math.min(r.bottom, rootBottom) - Math.max(r.top, 0);
        const ratioOk = r.height > 0 ? visible / r.height >= io.ratio : visible >= 0;
        if (visible >= 0 && r.bottom >= 0 && r.top <= rootBottom && ratioOk) io.cb([{ target: el, isIntersecting: true }]);
      }
    }
  }
}

const rect = (el: Element, top: number, height: number) => {
  el.getBoundingClientRect = () => ({ top, bottom: top + height, height, left: 0, right: 100, width: 100, x: 0, y: top, toJSON() {} }) as DOMRect;
};
const setViewport = (h: number) => Object.defineProperty(window, 'innerHeight', { value: h, configurable: true });

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('IntersectionObserver', FakeIO);
  setViewport(812);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  FakeIO.all = [];
  FakeIO.options = [];
  document.body.innerHTML = '';
});

const rows = (n: number): Schedule =>
  Array.from({ length: n }, (_, i) => ({ id: `r${i}`, title: `Row ${i}`, local: { year: 2026, month: 12, day: 4, hour: 9, minute: 0 }, zoneId: 'America/Vancouver' }));

describe('armed elements always appear once part of them is on screen', () => {
  it('observes with a fixed pixel margin and no ratio threshold', () => {
    const root = document.createElement('div');
    new Motion(root, { reduced: false, observer: true });
    expect(FakeIO.options[0].threshold).toBe(0);
    expect(FakeIO.options[0].rootMargin).toBe(`0px 0px -${REVEAL_PX}px 0px`);
  });

  // Feature: motion-story, Property 6: partly on screen always leads to reveal
  it('reveals an element of any height once min(40 px, its height) is inside the viewport', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 6000 }), fc.integer({ min: 300, max: 1400 }), fc.integer({ min: -6200, max: 1500 }), (h, vh, top) => {
        FakeIO.all = [];
        setViewport(vh);
        const root = document.createElement('div');
        const el = document.createElement('div');
        root.append(el);
        document.body.append(root);
        rect(el, top, h);
        const m = new Motion(root, { reduced: false, observer: true });
        m.reveal(el);
        expect(el.classList.contains('reveal--pending')).toBe(true);
        FakeIO.report(vh);
        vi.advanceTimersByTime(1000);
        const visible = Math.min(top + h, vh) - Math.max(top, 0);
        const pending = el.classList.contains('reveal--pending');
        if (visible >= Math.min(REVEAL_PX, h)) expect(pending, `h=${h} vh=${vh} top=${top}`).toBe(false);
        if (visible < 0) expect(pending, `off screen h=${h} vh=${vh} top=${top}`).toBe(true);
        m.dispose();
        root.remove();
      }),
      { numRuns: 200 },
    );
  });

  it('reveals a list taller than 6 viewports when 14% of it is on screen (the phone defect)', () => {
    const m = mount();
    const list = m.$('.tl-list');
    expect(list.classList.contains('tl-list--pending')).toBe(true);
    rect(list, 812 - 359, 2561); // 359 px of 2561 (14%) inside an 812 px viewport
    FakeIO.report(812);
    expect(list.classList.contains('tl-list--pending')).toBe(false);
    expect(list.classList.contains('tl-list--enter')).toBe(true);
  });

  it('reveals a 50-row page on a phone', () => {
    const m = mount();
    m.store.replaceSchedule(rows(120), 'imported');
    expect(m.$$('.appt').length).toBe(50);
    const list = m.$('.tl-list');
    rect(list, 100, 50 * 51);
    FakeIO.report(812);
    vi.advanceTimersByTime(1000);
    expect(list.classList.contains('tl-list--pending')).toBe(false);
  });

  it('does not reveal an element that is entirely off screen, even after the safety interval', () => {
    const m = mount();
    const list = m.$('.tl-list');
    rect(list, 5000, 2561);
    FakeIO.report(812);
    vi.advanceTimersByTime(3000);
    expect(list.classList.contains('tl-list--pending')).toBe(true);
  });

  it('safety net: reveals what is on screen even when the observer never reports it', () => {
    const m = mount();
    const list = m.$('.tl-list');
    rect(list, 300, 2561);
    vi.advanceTimersByTime(1000);
    expect(list.classList.contains('tl-list--pending')).toBe(false);
  });
});

describe('focus and deep links reveal at once', () => {
  it('focusing a row inside a pending list reveals the list', () => {
    const m = mount();
    const list = m.$('.tl-list');
    expect(list.classList.contains('tl-list--pending')).toBe(true);
    m.$<HTMLButtonElement>('.appt__select').focus();
    expect(list.classList.contains('tl-list--pending')).toBe(false);
  });

  it('opening #demo leaves the focused first moved row visible', () => {
    const m = mount({ autoplay: true });
    const first = m.store.state.analysis!.entries.find((e) => e.kind === 'moves')!;
    const row = m.$(`.appt__select[data-id="${first.appointmentId}"]`);
    expect(document.activeElement).toBe(row);
    expect(m.$('.tl-list').classList.contains('tl-list--pending')).toBe(false);
    expect(row.closest('.tl-list--pending')).toBeNull();
  });

  it('a link to an anchor reveals the armed elements inside it', () => {
    const m = mount();
    expect(m.$('.tl-list').classList.contains('tl-list--pending')).toBe(true);
    location.hash = '#step-moves';
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    expect(m.$('.tl-list').classList.contains('tl-list--pending')).toBe(false);
    location.hash = '';
  });

  it('the skip links focus the first moved row, which is then visible', () => {
    const m = mount();
    m.$<HTMLAnchorElement>('.hero__skip').click();
    expect(document.activeElement?.closest('.tl-list--pending')).toBeNull();
    expect(m.$('.tl-list').classList.contains('tl-list--pending')).toBe(false);
  });
});
