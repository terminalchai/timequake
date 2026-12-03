import { h } from './dom';

/**
 * The motion system: one small module, no animation library.
 *
 * Content is visible by default. The hidden "pending" state is applied by
 * script only when `ready` is true: IntersectionObserver exists, the system
 * does not ask for reduced motion, and the user has not paused motion.
 * Only transform, opacity and stroke-dashoffset are animated (in CSS).
 */
export interface MotionEnv {
  reduced: boolean;
  observer: boolean;
}

export function detectEnv(reduced: () => boolean): MotionEnv {
  return { reduced: reduced(), observer: typeof IntersectionObserver === 'function' };
}

/**
 * How much of an armed element must be inside the viewport before it is revealed, in CSS pixels. A fixed
 * amount, not a ratio: a ratio can never be reached by an element taller than the viewport allows.
 */
export const REVEAL_PX = 40;
/** How often armed elements that are on screen are re-checked, in case the observer did not report them. */
export const SAFETY_MS = 400;

/** Whether at least REVEAL_PX of the element (or all of it, when shorter) is inside the viewport. */
export function onScreenEnough(el: Element, viewportHeight: number): boolean {
  const r = el.getBoundingClientRect();
  if (r.height <= 0) return false;
  const visible = Math.min(r.bottom, viewportHeight) - Math.max(r.top, 0);
  return visible >= Math.min(REVEAL_PX, r.height);
}

/** Count-up duration in ms (an entrance: within the 400 to 700 ms budget, plus a short tail). */
export const COUNT_MS = 700;

export interface Counter {
  /** Set a new final value. Shows it at once, with no animation. */
  update(value: number): void;
}

export class Motion {
  private io: IntersectionObserver | null = null;
  private readonly pending = new Map<Element, () => void>();
  private paused = false;
  private readonly laneEls = new Set<HTMLElement>();
  private frame = 0;

  constructor(
    readonly root: HTMLElement,
    readonly env: MotionEnv,
  ) {
    root.dataset.motion = env.reduced ? 'reduced' : env.observer ? 'on' : 'static';
    if (this.env.observer && !this.env.reduced) {
      this.io = new IntersectionObserver((entries) => {
        for (const e of entries) if (e.isIntersecting) this.enter(e.target);
      }, { threshold: 0, rootMargin: `0px 0px -${REVEAL_PX}px 0px` });
      // Focus, or a link to an anchor, reveals what it lands in at once: nobody should land on an invisible control.
      root.addEventListener('focusin', this.onFocus);
      window.addEventListener('hashchange', this.onHash);
    }
  }

  private readonly onFocus = (e: Event): void => {
    if (e.target instanceof Node) this.revealAround(e.target);
  };

  private readonly onHash = (): void => {
    const id = decodeURIComponent(location.hash.slice(1));
    const target = id ? document.getElementById(id) : null;
    if (target) this.revealAround(target);
  };

  /** Reveal every armed element that contains `node`, or is inside it. */
  revealAround(node: Node): void {
    for (const el of [...this.pending.keys()]) if (el.contains(node) || node.contains(el)) this.enter(el);
  }

  private sweepTimer: ReturnType<typeof setInterval> | null = null;

  /** Safety net: reveal anything armed that is on screen, whatever the observer reported. */
  private sweep = (): void => {
    if (typeof window === 'undefined') {
      // The page is gone (a test environment was torn down): stop checking.
      if (this.sweepTimer !== null) clearInterval(this.sweepTimer);
      this.sweepTimer = null;
      return;
    }
    const vh = window.innerHeight || document.documentElement.clientHeight;
    for (const el of [...this.pending.keys()]) if (onScreenEnough(el, vh)) this.enter(el);
    if (this.pending.size === 0 && this.sweepTimer !== null) {
      clearInterval(this.sweepTimer);
      this.sweepTimer = null;
    }
  };

  /** True when entrance animations may be armed. */
  get ready(): boolean {
    return this.io !== null && !this.env.reduced && !this.paused;
  }

  get isPaused(): boolean {
    return this.paused;
  }

  private enter(el: Element): void {
    const fn = this.pending.get(el);
    this.pending.delete(el);
    this.io?.unobserve(el);
    fn?.();
  }

  /** Run `onEnter` when the element scrolls into view; run it at once when motion is not ready. */
  private arm(el: HTMLElement, onEnter: () => void): void {
    if (!this.ready) return;
    this.pending.set(el, onEnter);
    this.io!.observe(el);
    this.sweepTimer ??= setInterval(this.sweep, SAFETY_MS);
  }

  /** Run `onEnter` when the element scrolls into view. Does nothing when motion is not ready (the caller then shows the final state). */
  enterView(el: HTMLElement, onEnter: () => void): void {
    this.arm(el, onEnter);
  }

  /** Fade and rise on entering the viewport. `delay` (ms) staggers siblings. */
  reveal(el: HTMLElement, delay = 0): void {
    el.setAttribute('data-reveal', '');
    if (delay) el.style.setProperty('--delay', `${delay}ms`);
    if (!this.ready) return;
    el.classList.add('reveal--pending');
    this.arm(el, () => {
      el.classList.remove('reveal--pending');
      el.classList.add('reveal--in');
    });
  }

  /** Replace the element's text with one span per word. The text content is unchanged. */
  words(el: HTMLElement, text: string, dimFrom = 0.6): string[] {
    const words = text.split(/\s+/).filter(Boolean);
    el.textContent = '';
    words.forEach((w, i) => {
      const span = h('span', { class: i >= words.length * dimFrom ? 'w w--dim' : 'w' });
      span.style.setProperty('--i', String(i));
      span.textContent = w;
      el.appendChild(span);
      if (i < words.length - 1) el.appendChild(document.createTextNode(' '));
    });
    el.setAttribute('data-words', '');
    if (this.ready) {
      el.classList.add('words--pending');
      this.arm(el, () => {
        el.classList.remove('words--pending');
        el.classList.add('words--in');
      });
    }
    return words;
  }

  /** Draw an SVG path or hairline in with stroke-dashoffset when it enters the viewport. */
  draw(el: SVGElement | HTMLElement): void {
    el.setAttribute('data-draw', '');
    if (!this.ready) return;
    el.classList.add('draw--pending');
    this.arm(el as HTMLElement, () => {
      el.classList.remove('draw--pending');
      el.classList.add('draw--in');
    });
  }

  /** Show `format(value)` in the element, counting up from 0 the first time it enters the viewport. */
  countUp(el: HTMLElement, value: number, format: (n: number) => string = String): Counter {
    let target = value;
    let started = false;
    let raf = 0;
    el.textContent = format(target);
    const show = (n: number) => {
      el.textContent = format(n);
    };
    if (this.ready) {
      this.arm(el, () => {
        started = true;
        const t0 = performance.now();
        const step = () => {
          const k = Math.min(1, Math.max(0, (performance.now() - t0) / COUNT_MS));
          const eased = 1 - (1 - k) ** 3;
          show(k >= 1 ? target : Math.round(target * eased));
          if (k < 1) raf = requestAnimationFrame(step);
        };
        show(0);
        raf = requestAnimationFrame(step);
      });
    }
    return {
      update: (v) => {
        target = v;
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        show(v);
        void started;
      },
    };
  }

  /** Keep the bar's scaleX in step with how far the page has scrolled. */
  progress(bar: HTMLElement, scroller: () => { y: number; max: number } = pageScroll): () => void {
    const set = () => {
      const { y, max } = scroller();
      bar.style.setProperty('--progress', String(max > 0 ? Math.min(1, Math.max(0, y / max)) : 0));
    };
    window.addEventListener('scroll', set, { passive: true });
    window.addEventListener('resize', set);
    set();
    return set;
  }

  /**
   * Drive `--p` (0 to 1) on an element from its position in the viewport. With CSS scroll-driven animations
   * the stylesheet does this itself; otherwise a passive scroll listener sets it. Without motion `--p` stays 1.
   */
  lane(el: HTMLElement): void {
    el.setAttribute('data-lane', '');
    if (!this.ready || nativeTimeline()) return;
    this.laneEls.add(el);
    this.attachScroll();
    this.updateLanes();
  }

  private attachScroll(): void {
    if (this.frame === -1) return;
    this.frame = -1;
    const on = () => {
      if (this.frame > 0) return;
      this.frame = requestAnimationFrame(() => {
        this.frame = -1;
        this.updateLanes();
      });
    };
    window.addEventListener('scroll', on, { passive: true });
    window.addEventListener('resize', on);
  }

  private updateLanes(): void {
    const vh = window.innerHeight || 800;
    for (const el of this.laneEls) {
      if (!el.isConnected) {
        this.laneEls.delete(el);
        continue;
      }
      const r = el.getBoundingClientRect();
      const p = (vh * 0.9 - r.top) / (vh * 0.6 + Math.min(r.height, vh * 0.3));
      el.style.setProperty('--p', String(Math.min(1, Math.max(0, p))));
    }
  }

  /** Stop or resume motion. Pending items are shown at once when pausing. */
  setPaused(paused: boolean): void {
    if (this.env.reduced) return;
    this.paused = paused;
    this.root.dataset.motion = paused ? 'paused' : 'on';
    if (paused) for (const el of [...this.pending.keys()]) this.enter(el);
  }

  dispose(): void {
    this.io?.disconnect();
    this.root.removeEventListener('focusin', this.onFocus);
    window.removeEventListener('hashchange', this.onHash);
    if (this.sweepTimer !== null) clearInterval(this.sweepTimer);
    this.sweepTimer = null;
    this.pending.clear();
  }
}

/**
 * The characters of `to`, as spans. Characters that differ from `from` at the same position carry the class
 * "roll" so CSS can slide them in. The text content equals `to`.
 */
export function rollText(from: string, to: string): HTMLElement[] {
  return [...to].map((ch, i) => {
    const span = document.createElement('span');
    span.className = from[i] !== ch ? 'roll' : 'roll-still';
    span.textContent = ch;
    return span;
  });
}

export function pageScroll(): { y: number; max: number } {
  const de = document.documentElement;
  return { y: window.scrollY || de.scrollTop, max: de.scrollHeight - (window.innerHeight || de.clientHeight) };
}

export function nativeTimeline(): boolean {
  return typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports('animation-timeline: view()');
}
