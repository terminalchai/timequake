// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { mount } from './helpers/mount';

describe('paging', () => {
  // Feature: final-polish, Property 3: Paging shows every row once
  it('Property 3: the pages together show every row exactly once, with a count that matches', () => {
    const m = mount();
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 160 }), (n) => {
        m.store.replaceSchedule(Array.from({ length: n }, (_, i) => ({ id: `r${i}`, title: `Row ${i}`, zoneId: 'Asia/Tokyo', local: { year: 2026, month: 12, day: 4, hour: 9, minute: 0 } })));
        // Back to the first page.
        for (let guard = 0; guard < 10 && !m.$('.pager').hidden && !m.$<HTMLButtonElement>('.pager [data-page="prev"]').disabled; guard++) m.$<HTMLButtonElement>('.pager [data-page="prev"]').click();
        const seen: string[] = [];
        for (let guard = 0; guard < 10; guard++) {
          const shown = m.$$('.appt .tl-title').map((t) => t.textContent!);
          expect(shown.length).toBeLessThanOrEqual(50);
          seen.push(...shown);
          const pager = m.$('.pager');
          if (n > 50) {
            const first = seen.length - shown.length + 1;
            expect(m.$('.pager__count').textContent).toBe(`Showing ${first} to ${seen.length} of ${n}`);
          } else expect(pager.hidden).toBe(true);
          const next = m.root.querySelector<HTMLButtonElement>('.pager [data-page="next"]');
          if (!next || next.disabled || pager.hidden) break;
          next.click();
        }
        expect(seen).toEqual(Array.from({ length: n }, (_, i) => `Row ${i}`));
      }),
      { numRuns: 100 },
    );
  });

  it('follows the selection to its page, and returns to the first page when a filter changes', () => {
    const m = mount();
    m.store.replaceSchedule(Array.from({ length: 120 }, (_, i) => ({ id: `r${i}`, title: `Row ${i}`, zoneId: 'Asia/Tokyo', local: { year: 2026, month: 12, day: 4, hour: 9, minute: 0 } })));
    m.store.select('r110');
    expect(m.$('.pager__count').textContent).toBe('Showing 101 to 120 of 120');
    expect(m.$$('.appt .tl-title')[0].textContent).toBe('Row 100');
    m.$<HTMLButtonElement>('[data-filter="same"]').click();
    m.$<HTMLButtonElement>('[data-filter="all"]').click();
    expect(m.$('.pager__count').textContent).toBe('Showing 1 to 50 of 120');
  });

  it('builds a long table only while it is open', () => {
    const m = mount();
    m.store.replaceSchedule(Array.from({ length: 150 }, (_, i) => ({ id: `r${i}`, title: `Row ${i}`, zoneId: 'Asia/Tokyo', local: { year: 2026, month: 12, day: 4, hour: 9, minute: 0 } })));
    expect(m.root.querySelector('.data-table')).toBeNull();
    const details = m.$<HTMLDetailsElement>('.table-alt');
    details.open = true;
    details.dispatchEvent(new Event('toggle'));
    expect(m.$$('.data-table tbody tr')).toHaveLength(150);
  });
});
