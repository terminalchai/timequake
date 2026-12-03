import type { Store } from './store';
import { marqueeFacts } from '../core/facts';
import { h, svg } from './dom';
import type { Motion } from './motion';

export function logo(): HTMLElement {
  const span = h('span', { class: 'brand__mark', 'aria-hidden': 'true' });
  span.appendChild(
    svg('svg', { viewBox: '0 0 32 32', width: 28, height: 28 },
      svg('rect', { x: 1, y: 1, width: 30, height: 30, rx: 8, fill: 'none', stroke: 'currentColor', 'stroke-opacity': '.35' }),
      svg('path', { d: 'M5 17h5l2.5-7 4 13 3-9 1.6 3H27', fill: 'none', stroke: 'currentColor', 'stroke-width': 2.2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }),
    ),
  );
  return span;
}

/** The slim sticky nav: mark, name, section links, one primary action, and a scroll progress bar on its lower edge. */
export function createNav(motion: Motion): HTMLElement {
  const link = (href: string, label: string) => h('li', {}, h('a', { href }, label));
  const bar = h('div', { class: 'topnav__bar' });
  const nav = h('nav', { class: 'topnav', 'aria-label': 'Sections' },
    h('div', { class: 'topnav__inner' },
      h('a', { class: 'brand brand--nav', href: '#top', 'aria-label': 'TimeQuake, back to the top' }, logo(), h('span', { class: 'brand__name' }, 'TimeQuake')),
      h('ul', { class: 'topnav__links' },
        link('#problem', 'The problem'),
        link('#changes', 'What changed'),
        link('#step-schedule', 'Your schedule'),
        link('#step-moves', 'What moves'),
        link('#step-report', 'Report'),
      ),
      h('a', { class: 'btn btn--primary btn--arrow topnav__cta', href: '#step-schedule' }, 'Check my schedule'),
    ),
    h('div', { class: 'topnav__progress', 'aria-hidden': 'true' }, bar),
  );
  motion.progress(bar);
  return nav;
}

/** The thin band across the middle of the viewport that decides which section is "in view". */
export const SPY_MARGIN = '-45% 0px -50% 0px';

/**
 * Scroll-spy: the nav link of the section crossing the middle of the viewport gets `aria-current="true"`; no other
 * link has it. One IntersectionObserver reports the sections; nothing reads layout on scroll. Without an observer no
 * link is marked. A nested section (the results inside the workbench) wins over its parent because it comes later in the nav.
 */
export function watchSections(nav: HTMLElement, scope: ParentNode): void {
  if (typeof IntersectionObserver !== 'function') return;
  const links = [...nav.querySelectorAll<HTMLAnchorElement>('.topnav__links a')];
  const targets = links.map((a) => scope.querySelector(a.getAttribute('href') ?? '#'));
  const crossing = new Set<Element>();
  const mark = () => {
    const current = [...targets].reverse().find((t): t is Element => t !== null && crossing.has(t)) ?? null;
    links.forEach((a, i) => (targets[i] !== null && targets[i] === current ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')));
  };
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) (e.isIntersecting ? crossing.add(e.target) : crossing.delete(e.target));
    mark();
  }, { rootMargin: SPY_MARGIN, threshold: 0 });
  for (const t of targets) if (t) io.observe(t);
}

export interface Marquee {
  root: HTMLElement;
  pause: HTMLButtonElement;
}

/** The facts strip. Pauses while hovered or focused, and from the pause control. All values come from the diff and the analysis. */
export function createMarquee(store: Store, motion: Motion, announce: (msg: string) => void): Marquee {
  const copies = [0, 1].map((i) => h('ul', { class: 'marquee__list', 'aria-hidden': i === 1 ? 'true' : null }));
  const cells: { v: HTMLElement; l: HTMLElement }[][] = copies.map(() => []);
  const keys = marqueeFacts(store.diff, null).map((f) => f.key);
  copies.forEach((ul, i) => {
    for (const k of keys) {
      const v = h('span', { class: 'marquee__v num' });
      const l = h('span', { class: 'marquee__l' });
      v.dataset.fact = k;
      cells[i].push({ v, l });
      ul.append(h('li', { class: 'marquee__item' }, v, l));
    }
  });
  const render = () => {
    const facts = marqueeFacts(store.diff, store.state.analysis);
    cells.forEach((row) => row.forEach((c, j) => {
      c.v.textContent = facts[j].value;
      c.l.textContent = facts[j].label;
    }));
  };
  store.subscribe(render);
  render();

  const reduced = motion.env.reduced;
  const pause = h('button', { type: 'button', class: 'marquee__pause', 'aria-pressed': 'false', disabled: reduced }, reduced ? 'Motion is off (system setting)' : 'Pause motion');
  const root = h('section', { class: 'marquee', 'aria-label': 'Facts about this comparison' },
    h('div', { class: 'marquee__viewport' }, h('div', { class: 'marquee__rail' }, ...copies)),
    pause,
  );

  // Hover and focus hold the strip still, so it can be read. Kept as an attribute so it can be tested and styled.
  const hold = (on: boolean) => (on ? root.setAttribute('data-hold', '') : root.removeAttribute('data-hold'));
  root.addEventListener('pointerenter', () => hold(true));
  root.addEventListener('pointerleave', () => hold(root.contains(document.activeElement)));
  root.addEventListener('focusin', () => hold(true));
  root.addEventListener('focusout', (e) => hold(!!(e.relatedTarget instanceof Node && root.contains(e.relatedTarget))));

  pause.addEventListener('click', () => {
    const next = !motion.isPaused;
    motion.setPaused(next);
    pause.setAttribute('aria-pressed', String(next));
    announce(next ? 'Motion paused.' : 'Motion resumed.');
  });
  return { root, pause };
}

/** "01 / The problem": one large sentence on paper, revealed word by word. */
export function createProblem(store: Store, motion: Motion): HTMLElement {
  const sentence = h('p', { class: 'problem__sentence' });
  motion.words(
    sentence,
    'A meeting booked for 9:00 stays 9:00 in its own zone. What changes is the rulebook that turns 9:00 into a moment in UTC, and when the rulebook is upgraded, the moment can move.',
  );
  const rule = h('div', { class: 'hairline hairline--paper', 'aria-hidden': 'true' });
  motion.draw(rule);
  const more = h('p', { class: 'problem__more' }, `TimeQuake keeps your local times, resolves them under tz ${store.diff.releaseA} and under tz ${store.diff.releaseB}, and shows every one that lands at a different moment.`);
  motion.reveal(more, 120);
  return h('section', { class: 'story story--paper', id: 'problem', 'aria-labelledby': 'problem-heading' },
    h('div', { class: 'story__inner' },
      h('h2', { class: 'eyebrow eyebrow--paper', id: 'problem-heading' }, h('span', { class: 'eyebrow__n num', 'aria-hidden': 'true' }, '01'), h('span', { 'aria-hidden': 'true' }, ' / '), 'The problem'),
      rule,
      sentence,
      more,
      h('a', { class: 'btn btn--primary btn--arrow story__next', href: '#changes' }, `See what changed in tz ${store.diff.releaseB}`),
    ),
  );
}
