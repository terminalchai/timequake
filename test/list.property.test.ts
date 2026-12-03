// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { mount } from './helpers/mount';
import { scheduleArb } from './helpers/arbitraries';

describe('Appointment list filter properties', () => {
  // Feature: guided-flow, Property 7: Filter and counts partition the list
  // Feature: flow-clarity, Property 1: tile counts equal the comparison counts, and pressing a tile shows exactly those rows
  it('Property 7: the four tiles partition the valid rows, and each tile shows the matching rows', () => {
    const m = mount();
    fc.assert(
      fc.property(scheduleArb(10), (schedule) => {
        m.store.replaceSchedule(schedule);
        const entries = m.store.state.comparison!.entries;
        const kinds = m.store.state.analysis!.entries.map((a) => a.kind);
        const ids = (k: string) => entries.filter((_, i) => kinds[i] === k).map((e) => e.appointmentId);
        const shown = () => m.$$('.appt').filter((li) => !li.hidden).map((li) => li.querySelector<HTMLElement>('.appt__select')!.dataset.id);
        const all = ['moves', 'recheck', 'elsewhere', 'same'] as const;
        for (const k of all) expect(m.$(`[data-filter="${k}"] .tile__n`).textContent).toBe(String(ids(k).length));
        expect(all.reduce((n, k) => n + ids(k).length, 0)).toBe(schedule.length);
        for (const k of all) {
          m.$<HTMLButtonElement>(`[data-filter="${k}"]`).click();
          expect(m.$(`[data-filter="${k}"]`).getAttribute('aria-pressed')).toBe('true');
          expect(shown().sort()).toEqual([...ids(k)].sort());
        }
        m.$<HTMLButtonElement>('[data-filter="all"]').click();
        expect(shown()).toHaveLength(schedule.length);
      }),
      { numRuns: 100 },
    );
  });
});
