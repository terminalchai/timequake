// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from 'vitest';
import axe from 'axe-core';
import { mount } from './helpers/mount';

type M = ReturnType<typeof mount>;

/**
 * Rules that need real layout or painted colour, which jsdom cannot provide. Colour pairs are covered by
 * contrast.test.ts, and control sizes by touch-targets.test.ts and the layout probe.
 */
const NEEDS_LAYOUT = ['color-contrast', 'color-contrast-enhanced', 'scrollable-region-focusable', 'target-size', 'link-in-text-block'];

async function violations(root: HTMLElement) {
  const result = await axe.run(root, {
    rules: Object.fromEntries(NEEDS_LAYOUT.map((id) => [id, { enabled: false }])),
    resultTypes: ['violations'],
  });
  return result.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.map((n) => `${n.target.join(' ')} :: ${n.html.slice(0, 140)}`) }));
}

describe('axe-core on the mounted app (rules that jsdom can evaluate)', () => {
  it('actually evaluates rules: a planted problem is reported', async () => {
    const m = mount();
    const bad = document.createElement('div');
    bad.innerHTML = '<img src="x.png"><button></button>';
    m.root.appendChild(bad);
    const ids = (await violations(m.root)).map((v) => v.id);
    expect(ids).toEqual(expect.arrayContaining(['image-alt', 'button-name']));
  });

  it('sample loaded', async () => {
    expect(await violations(mount().root)).toEqual([]);
  });

  it('a row being edited with an error', async () => {
    const m: M = mount();
    const row = m.$$('.appt')[0];
    row.querySelector<HTMLButtonElement>('.appt__toggle')!.click();
    m.input(row.querySelector<HTMLInputElement>('[data-field="zone"]')!, 'Mars/Base');
    m.input(row.querySelector<HTMLInputElement>('[data-field="time"]')!, '');
    expect(row.querySelector('[aria-invalid="true"]')).not.toBeNull();
    expect(await violations(m.root)).toEqual([]);
  });

  it('a zone with several matches shows "Did you mean" buttons', async () => {
    const m = mount();
    const row = m.$$('.appt')[0];
    m.input(row.querySelector<HTMLInputElement>('[data-field="zone"]')!, 'Pacific');
    expect(row.querySelector('.suggest')).not.toBeNull();
    expect(await violations(m.root)).toEqual([]);
  });

  it('import panel open', async () => {
    const m = mount();
    m.button('Use my own schedule').click();
    expect(await violations(m.root)).toEqual([]);
  });

  it('zone filter on, with the undo notice showing', async () => {
    const m = mount();
    m.$<HTMLButtonElement>('.changes__item button').click();
    m.$$<HTMLButtonElement>('.appt .appt__actions button').filter((b) => b.textContent === 'Remove')[0].click();
    expect(m.root.querySelector('.zonefilter')!.hasAttribute('hidden')).toBe(false);
    expect(m.root.querySelector('.undo')!.hasAttribute('hidden')).toBe(false);
    expect(await violations(m.root)).toEqual([]);
  });

  it('a long list shown in pages', async () => {
    const m = mount();
    const rows = Array.from({ length: 120 }, (_, i) => `r${i},Row ${i},2026-12-04,09:00,Asia/Tokyo`).join('\n');
    m.button('Use my own schedule').click();
    m.$<HTMLTextAreaElement>('#import-text').value = `id,title,date,time,zone\n${rows}\n`;
    m.button('Check import').click();
    m.button('Replace my schedule').click();
    expect(m.root.querySelector('.pager')!.hasAttribute('hidden')).toBe(false);
    expect(await violations(m.root)).toEqual([]);
  });

  it('collapsed header card, narrow layout', async () => {
    expect(await violations(mount({ wide: false }).root)).toEqual([]);
  });
});

describe('axe-core in the story states', () => {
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

  it('before anything has entered the viewport (pending states armed)', async () => {
    vi.stubGlobal('IntersectionObserver', FakeIO);
    const m = mount();
    expect(m.root.querySelectorAll('.reveal--pending, .words--pending').length).toBeGreaterThan(0);
    expect(await violations(m.root)).toEqual([]);
  });

  it('after everything has been revealed, and when paused', async () => {
    vi.stubGlobal('IntersectionObserver', FakeIO);
    const m = mount();
    FakeIO.fireAll();
    expect(await violations(m.root)).toEqual([]);
    m.$<HTMLButtonElement>('.marquee__pause').click();
    expect(await violations(m.root)).toEqual([]);
  });

  it('flow states: result tiles pressed, import preview shown, every panel section open', async () => {
    const m = mount();
    m.$<HTMLButtonElement>('[data-filter="moves"]').click();
    expect(await violations(m.root)).toEqual([]);
    m.button('Use my own schedule').click();
    m.$<HTMLTextAreaElement>('#import-text').value = 'id,title,date,time,zone\na,One,2026-12-04,09:00,Asia/Tokyo\nb,Mars,2026-12-04,09:00,Mars/Base\n';
    m.button('Check import').click();
    expect(m.$('.import-preview').hidden).toBe(false);
    expect(await violations(m.root)).toEqual([]);
    m.button('Cancel').click();
    m.$<HTMLButtonElement>('[data-filter="all"]').click();
    m.$$<HTMLDetailsElement>('#details details').forEach((d) => (d.open = true));
    expect(await violations(m.root)).toEqual([]);
  });

  it('keeps the heading order valid with the workbench: h1, h2 sections, h3 under them', () => {
    const m = mount();
    const heads = m.$$('h1, h2, h3, h4').map((x) => `${x.tagName}:${x.textContent}`);
    expect(heads.filter((h) => h.startsWith('H1'))).toHaveLength(1);
    const levels = heads.map((h) => Number(h[1]));
    levels.forEach((l, i) => i > 0 && expect(l - levels[i - 1]).toBeLessThanOrEqual(1));
    expect(heads).toContain('H3:What moves');
  });
  it('keeps heading levels in order: one h1, then h2 sections, then h3', () => {
    const m = mount();
    const levels = m.$$('h1, h2, h3, h4').map((h) => Number(h.tagName[1]));
    expect(levels.filter((l) => l === 1)).toHaveLength(1);
    expect(levels[0]).toBe(1);
    levels.forEach((l, i) => i > 0 && expect(l - levels[i - 1]).toBeLessThanOrEqual(1));
  });

  it('under reduced motion', async () => {
    expect(await violations(mount({ reducedMotion: true }).root)).toEqual([]);
  });
});
