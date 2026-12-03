// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { mount } from './helpers/mount';

const css = readFileSync(resolve(__dirname, '../src/ui/styles.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** The text between the braces of every `@media (max-width: 767px)` block. */
function smallScreenBlocks(): string[] {
  const out: string[] = [];
  let from = 0;
  for (;;) {
    const at = css.indexOf('@media (max-width: 767px)', from);
    if (at < 0) return out;
    const open = css.indexOf('{', at);
    let depth = 1;
    let i = open + 1;
    for (; i < css.length && depth > 0; i++) depth += css[i] === '{' ? 1 : css[i] === '}' ? -1 : 0;
    out.push(css.slice(open + 1, i - 1));
    from = i;
  }
}

/** Selectors of rules inside those blocks that set a minimum height of at least 44 px. */
function tallSelectors(): string[] {
  const out: string[] = [];
  for (const block of smallScreenBlocks()) {
    for (const m of block.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const px = /min-height:\s*([\d.]+)(px|rem)/.exec(m[2]);
      if (!px) continue;
      const height = Number(px[1]) * (px[2] === 'rem' ? 16 : 1);
      if (height >= 44) out.push(...m[1].split(',').map((s) => s.trim()));
    }
  }
  return out;
}

const INTERACTIVE = 'button, a[href], input:not([type="hidden"]), select, textarea, summary';

describe('touch targets at 767 px and below', () => {
  it('has a minimum-height rule of at least 44 px for each control class', () => {
    const selectors = tallSelectors();
    for (const cls of ['.btn', '.btn--small', '.tile', '.appt__actions .btn', '.explain__back', '.suggest button', '.pager button', '.topnav__links a', '.brand--nav', '.hero__skip', '.marquee__pause', '.skip-link', '.input', '.dropzone', '.dropzone__input', '.tl-row', 'summary', '.kv a']) {
      expect(selectors, cls).toContain(cls);
    }
  });

  it('covers every interactive element of the app in each state', () => {
    const selectors = tallSelectors();
    const uncovered = new Set<string>();
    const check = (root: HTMLElement) => {
      for (const el of root.querySelectorAll<HTMLElement>(INTERACTIVE)) {
        if (!selectors.some((s) => el.matches(s))) uncovered.add(`${el.tagName.toLowerCase()}.${el.className}`);
      }
    };
    const m = mount();
    check(m.root);
    // Open the import panel and the first row, show the suggestions, the zone filter and the undo notice.
    m.button('Use my own schedule').click();
    const row = m.$$('.appt')[0];
    row.querySelector<HTMLButtonElement>('.appt__toggle')!.click();
    m.input(row.querySelector<HTMLInputElement>('[data-field="zone"]')!, 'Pacific');
    m.$<HTMLButtonElement>('.changes__item button').click();
    m.$$<HTMLButtonElement>('.appt .appt__actions button').filter((b) => b.textContent === 'Remove')[0].click();
    const rows = Array.from({ length: 60 }, (_, i) => `r${i},Row ${i},2026-12-04,09:00,Asia/Tokyo`).join('\n');
    m.$<HTMLTextAreaElement>('#import-text').value = `id,title,date,time,zone\n${rows}\n`;
    m.button('Check import').click();
    m.button('Replace my schedule').click();
    m.$<HTMLButtonElement>('.appt .appt__toggle').click();
    m.input(m.$$('.appt')[0].querySelector<HTMLInputElement>('[data-field="zone"]')!, 'Pacific');
    check(m.root);
    expect([...uncovered]).toEqual([]);
  });
});
