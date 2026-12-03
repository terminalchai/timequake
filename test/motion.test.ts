// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import fc from 'fast-check';
import { Motion } from '../src/ui/motion';

/** A controllable IntersectionObserver: tests call `fire(el)` to scroll an element into view. */
class FakeIO {
  static all: FakeIO[] = [];
  els = new Set<Element>();
  constructor(private cb: (e: { target: Element; isIntersecting: boolean }[]) => void) {
    FakeIO.all.push(this);
  }
  observe(el: Element) { this.els.add(el); }
  unobserve(el: Element) { this.els.delete(el); }
  disconnect() { this.els.clear(); }
  static fire(el: Element) {
    for (const io of FakeIO.all) if (io.els.has(el)) io.cb([{ target: el, isIntersecting: true }]);
  }
}

const make = (env: { reduced: boolean; observer: boolean }) => {
  const root = document.createElement('div');
  document.body.appendChild(root);
  return { root, m: new Motion(root, env) };
};

afterEach(() => {
  vi.unstubAllGlobals();
  FakeIO.all = [];
  document.body.innerHTML = '';
});

describe('Motion readiness', () => {
  it('is not ready without IntersectionObserver: content stays visible', () => {
    const { root, m } = make({ reduced: false, observer: false });
    const el = document.createElement('p');
    root.append(el);
    m.reveal(el);
    expect(m.ready).toBe(false);
    expect(el.classList.contains('reveal--pending')).toBe(false);
  });

  it('is not ready under reduced motion, even with IntersectionObserver', () => {
    vi.stubGlobal('IntersectionObserver', FakeIO);
    const { root, m } = make({ reduced: true, observer: true });
    const el = document.createElement('p');
    root.append(el);
    m.reveal(el);
    m.words(el, 'one two three');
    expect(m.ready).toBe(false);
    expect(el.classList.contains('reveal--pending')).toBe(false);
    expect(el.classList.contains('words--pending')).toBe(false);
    expect(root.dataset.motion).toBe('reduced');
    m.setPaused(true);
    expect(root.dataset.motion).toBe('reduced');
  });

  it('arms the pending state only when ready, and clears it on entering the viewport', () => {
    vi.stubGlobal('IntersectionObserver', FakeIO);
    const { root, m } = make({ reduced: false, observer: true });
    const el = document.createElement('p');
    root.append(el);
    m.reveal(el, 80);
    expect(el.classList.contains('reveal--pending')).toBe(true);
    expect(el.style.getPropertyValue('--delay')).toBe('80ms');
    FakeIO.fire(el);
    expect(el.classList.contains('reveal--pending')).toBe(false);
    expect(el.classList.contains('reveal--in')).toBe(true);
  });

  it('pausing shows pending items at once and toggles the root state', () => {
    vi.stubGlobal('IntersectionObserver', FakeIO);
    const { root, m } = make({ reduced: false, observer: true });
    const el = document.createElement('p');
    root.append(el);
    m.reveal(el);
    m.setPaused(true);
    expect(root.dataset.motion).toBe('paused');
    expect(el.classList.contains('reveal--pending')).toBe(false);
    const later = document.createElement('p');
    m.reveal(later);
    expect(later.classList.contains('reveal--pending')).toBe(false);
    m.setPaused(false);
    expect(root.dataset.motion).toBe('on');
  });
});

describe('words', () => {
  // Feature: motion-story, Property 5: splitting a sentence into words keeps its text
  it('keeps the text content of the sentence', () => {
    fc.assert(
      fc.property(fc.array(fc.stringMatching(/^[A-Za-z0-9<>&"'.,]{1,9}$/), { minLength: 1, maxLength: 30 }), (ws) => {
        const { root, m } = make({ reduced: false, observer: false });
        const el = document.createElement('p');
        root.append(el);
        const text = ws.join(' ');
        m.words(el, text);
        expect(el.textContent).toBe(text);
        expect(el.querySelectorAll('.w').length).toBe(ws.length);
        expect(el.querySelector('*:not(.w)')).toBeNull();
        root.remove();
      }),
      { numRuns: 100 },
    );
  });

  it('dims the later words', () => {
    const { root, m } = make({ reduced: false, observer: false });
    const el = document.createElement('p');
    root.append(el);
    m.words(el, 'a b c d e f g h i j');
    const dim = [...el.querySelectorAll('.w')].map((w) => w.classList.contains('w--dim'));
    expect(dim.slice(0, 6).every((d) => !d)).toBe(true);
    expect(dim.slice(6).every(Boolean)).toBe(true);
  });
});

describe('countUp', () => {
  // Feature: motion-story, Property 3: the count shows its final value after the animation and when static
  it('ends on the final value, animated or not', async () => {
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 0, max: 5000 }), fc.integer({ min: 0, max: 5000 }), async (a, b) => {
        // Static
        const s = make({ reduced: true, observer: true });
        const sEl = document.createElement('span');
        s.root.append(sEl);
        const c1 = s.m.countUp(sEl, a);
        expect(sEl.textContent).toBe(String(a));
        c1.update(b);
        expect(sEl.textContent).toBe(String(b));
        s.root.remove();
      }),
      { numRuns: 100 },
    );
  });

  it('animates from 0 and lands on the final value', () => {
    vi.stubGlobal('IntersectionObserver', FakeIO);
    let t = 0;
    const cbs: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => (cbs.push(cb), cbs.length));
    vi.stubGlobal('cancelAnimationFrame', () => {});
    vi.spyOn(performance, 'now').mockImplementation(() => t);
    const { root, m } = make({ reduced: false, observer: true });
    const el = document.createElement('span');
    root.append(el);
    m.countUp(el, 341);
    expect(el.textContent).toBe('341');
    FakeIO.fire(el);
    expect(el.textContent).toBe('0');
    t = 350;
    cbs.shift()!(t);
    expect(Number(el.textContent)).toBeGreaterThan(0);
    expect(Number(el.textContent)).toBeLessThan(341);
    t = 5000;
    cbs.shift()!(t);
    expect(el.textContent).toBe('341');
  });

  it('update replaces the value without waiting', () => {
    const { root, m } = make({ reduced: false, observer: false });
    const el = document.createElement('span');
    root.append(el);
    const c = m.countUp(el, 1);
    c.update(7);
    expect(el.textContent).toBe('7');
  });
});

describe('draw and lane', () => {
  it('leave content drawn when motion is not ready', () => {
    const { root, m } = make({ reduced: false, observer: false });
    const p = document.createElement('div');
    root.append(p);
    m.draw(p);
    m.lane(p);
    expect(p.classList.contains('draw--pending')).toBe(false);
    expect(p.hasAttribute('data-lane')).toBe(true);
    expect(p.style.getPropertyValue('--p')).toBe('');
  });
});
