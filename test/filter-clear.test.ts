// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { mount } from './helpers/mount';

type M = ReturnType<typeof mount>;
const visible = (m: M) => m.$$('.appt').filter((li) => !li.hidden);
const zoneOf = (li: HTMLElement) => li.querySelector<HTMLInputElement>('[data-field="zone"]')!.value;
const showMyAppointments = (m: M) => m.$<HTMLButtonElement>('.changes__item button').click();
const importCsv = (m: M, csv: string) => {
  m.button('Use my own schedule').click();
  m.$<HTMLTextAreaElement>('#import-text').value = csv;
  m.button('Check import').click();
  m.button('Replace my schedule').click();
};
const FOUR = 'id,title,date,time,zone\nl,Lagos,2026-12-04,09:00,Africa/Lagos\np,Pacific,2026-12-04,09:00,Canada/Pacific\nc,Calcutta,2026-12-04,09:00,Asia/Calcutta\nu,Unknown,2026-12-04,09:00,Mars/Base\n';

describe('filters are cleared when they would hide what the user just put in', () => {
  it('shows every imported row even when the zone filter was on (the reported bug)', () => {
    const m = mount();
    showMyAppointments(m);
    expect(m.store.state.zoneFilter).not.toBeNull();
    importCsv(m, FOUR);
    expect(m.$('.import-status').textContent).toContain('Imported 4 appointments');
    expect(m.store.state.zoneFilter).toBeNull();
    expect(m.$('.zonefilter').hidden).toBe(true);
    expect(visible(m).map(zoneOf)).toEqual(['Africa/Lagos', 'Canada/Pacific', 'Asia/Calcutta', 'Mars/Base']);
  });

  it('clears the zone filter and the outcome filter on Reset sample', () => {
    const m = mount();
    showMyAppointments(m);
    m.$<HTMLButtonElement>('[data-filter="moves"]').click();
    expect(visible(m).length).toBeLessThan(m.store.state.rows.length);
    m.button('Reset sample').click();
    expect(m.store.state.zoneFilter).toBeNull();
    expect(m.store.state.filter).toBe('all');
    expect(m.$('[data-filter="all"]').getAttribute('aria-pressed')).toBe('true');
    expect(visible(m)).toHaveLength(m.store.state.rows.length);
  });

  it('resets the outcome filter to All when a schedule is imported', () => {
    const m = mount();
    m.$<HTMLButtonElement>('[data-filter="same"]').click();
    importCsv(m, FOUR);
    expect(m.store.state.filter).toBe('all');
    expect(visible(m)).toHaveLength(4);
  });

  it('clears a zone filter that would hide a newly added appointment', () => {
    const m = mount();
    showMyAppointments(m);
    // The new row copies the zone of the last row (Tokyo), which the Vancouver filter hides.
    m.button('Add appointment').click();
    expect(m.store.state.zoneFilter).toBeNull();
    const added = m.$$('.appt')[m.$$('.appt').length - 1];
    expect(added.hidden).toBe(false);
    expect(m.$('.zonefilter').hidden).toBe(true);
  });

  it('clears an outcome filter that would hide a newly added appointment', () => {
    const m = mount();
    m.$<HTMLButtonElement>('[data-filter="moves"]').click();
    m.button('Add appointment').click();
    const entry = m.store.state.analysis!.entries[m.store.state.analysis!.entries.length - 1];
    expect(entry.kind === 'moves' || entry.kind === 'recheck').toBe(false);
    expect(m.store.state.filter).toBe('all');
    expect(m.$$('.appt')[m.$$('.appt').length - 1].hidden).toBe(false);
  });

  it('keeps a filter that does not hide the new appointment', () => {
    const m = mount();
    m.store.replaceSchedule([{ id: 'v', title: 'V', zoneId: 'America/Vancouver', local: { year: 2026, month: 12, day: 4, hour: 9, minute: 0 } }]);
    m.store.setZoneFilter('America/Vancouver', ['Canada/Pacific']);
    m.$<HTMLButtonElement>('[data-filter="moves"]').click();
    m.button('Add appointment').click();
    // The new row is a second Vancouver appointment on the same day, which moves, so both filters still show it.
    expect(m.store.state.zoneFilter).not.toBeNull();
    expect(m.store.state.filter).toBe('moves');
    expect(visible(m)).toHaveLength(2);
  });

  it('has a visible, keyboard-reachable "Show all zones" control that clears the zone filter', () => {
    const m = mount();
    showMyAppointments(m);
    const bar = m.$('.zonefilter');
    const btn = bar.querySelector<HTMLButtonElement>('button')!;
    expect(bar.hidden).toBe(false);
    expect(btn.textContent).toBe('Show all zones');
    expect(btn.getAttribute('aria-label')).toBe('Show all zones, not only America/Vancouver');
    expect(btn.disabled).toBe(false);
    expect(btn.tabIndex).toBeGreaterThanOrEqual(0);
    expect(btn.hidden).toBe(false);
    expect(document.activeElement).toBe(btn);
    btn.click();
    expect(m.store.state.zoneFilter).toBeNull();
    expect(m.$('.zonefilter').hidden).toBe(true);
  });

  it('announces in the live region when a filter is cleared automatically', () => {
    const m = mount();
    showMyAppointments(m);
    importCsv(m, FOUR);
    const live = m.$('#live-region').textContent!;
    expect(live).toContain('The zone filter was cleared so every appointment is visible.');

    const n = mount();
    n.$<HTMLButtonElement>('[data-filter="same"]').click();
    n.button('Reset sample').click();
    expect(n.$('#live-region').textContent).toContain('The outcome filter was reset to All.');

    const o = mount();
    showMyAppointments(o);
    o.$<HTMLButtonElement>('[data-filter="moves"]').click();
    o.button('Reset sample').click();
    expect(o.$('#live-region').textContent).toContain('The zone filter was cleared and the outcome filter was reset to All so every appointment is visible.');
  });

  it('says nothing about filters when none were active', () => {
    const m = mount();
    importCsv(m, FOUR);
    expect(m.$('#live-region').textContent).not.toMatch(/filter/);
  });
});
