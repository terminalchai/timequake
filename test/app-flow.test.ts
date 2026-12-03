// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { mount } from './helpers/mount';
import { parseJsonReport } from '../src/core/report';

describe('Browser flow: sample -> compare -> inspect -> export', () => {
  it('runs the full Vancouver demo against the bundled datasets', () => {
    const { $, $$, input, timelineButtons, downloads, store } = mount();

    // Provenance is visible for both pinned releases.
    const prov = $('.panel--prov').textContent!;
    expect(prov).toContain('tz 2026a');
    expect(prov).toContain('tz 2026b');
    expect(prov).toContain('tzdata 2026.1');
    expect(prov).toContain('tzdata 2026.2');

    // The sample includes the Vancouver appointment on 2026-12-04 at 09:00.
    const first = $$('.appt')[0];
    expect(first.querySelector<HTMLSelectElement>('[data-field="zone"]')!.value).toBe('America/Vancouver');
    expect(first.querySelector<HTMLInputElement>('[data-field="date"]')!.value).toBe('2026-12-04');
    expect(first.querySelector<HTMLInputElement>('[data-field="time"]')!.value).toBe('09:00');

    // The comparison runs on launch; no extra step is needed to see it.
    expect($('.empty').hidden).toBe(true);
    const c = store.state.comparison!;
    expect($('#summary').textContent).toContain(`${store.state.analysis!.affected} of ${c.totalCount} appointments`);

    const van = timelineButtons().find((b) => b.dataset.id === 'van-standup')!;
    expect(van.textContent).toContain('Moves 1 hour earlier');
    expect(van.textContent).toContain('17:00 UTC');
    expect(van.textContent).toContain('16:00 UTC');
    expect(van.textContent).not.toContain('2026-12-04T17:00Z');
    const row = $$('.data-table tbody tr').find((tr) => tr.textContent!.includes('Vancouver team standup'))!;
    expect(row.textContent).toContain('2026-12-04T17:00Z');
    expect(row.textContent).toContain('2026-12-04T16:00Z');
    expect(row.textContent).toContain('Moves');

    // The readout already shows the first shifted appointment on launch.
    const firstShifted = c.entries.find((e) => e.shifted)!;
    expect(store.state.selectedId).toBe(firstShifted.appointmentId);
    expect($('#details').textContent).toContain(firstShifted.title);

    van.click();
    const details = $('#details').textContent!;
    expect(details).toContain('2026-12-04T17:00Z');
    expect(details).toContain('2026-12-04T16:00Z');
    expect(details).toContain('UTC\u221208:00 (PST)');
    expect(details).toContain('UTC\u221207:00 (MST)');
    expect(details).toContain('Moves 1 hour earlier');

    // Editing the appointment keeps the comparison live: 10:00 maps to 18:00Z / 17:00Z.
    input(first.querySelector<HTMLInputElement>('[data-field="time"]')!, '10:00');
    expect($('#details').textContent).toContain('2026-12-04T18:00Z');
    expect($('#details').textContent).toContain('2026-12-04T17:00Z');

    $<HTMLSelectElement>('#report-format').value = 'json';
    $<HTMLButtonElement>('#download-report').click();
    expect(downloads).toHaveLength(1);
    expect(downloads[0].filename).toMatch(/^timequake-report-2026a-vs-2026b-.*\.json$/);
    expect(parseJsonReport(downloads[0].body)).toEqual(store.state.comparison);
  });

  it('the #demo autoplay compares, selects, and focuses the first shifted appointment', () => {
    const { store, $ } = mount({ autoplay: true });
    expect(store.state.comparison).not.toBeNull();
    const firstShifted = store.state.comparison!.entries.find((e) => e.shifted)!;
    expect(store.state.selectedId).toBe(firstShifted.appointmentId);
    expect($('#details').textContent).toContain(firstShifted.title);
    expect((document.activeElement as HTMLElement).dataset.id).toBe(firstShifted.appointmentId);
  });

  it('selecting a row shows it in the details panel', () => {
    const { $$, $ } = mount();
    const lon = $$('.appt').find((el) => el.querySelector<HTMLInputElement>('[data-field="title"]')!.value === 'London partner sync')!;
    lon.querySelector<HTMLButtonElement>('.appt__select')!.click();
    expect($('#details').textContent).toContain('London partner sync');
    expect($('#details').textContent).toContain('No change');
    expect(lon.classList.contains('appt--selected')).toBe(true);
  });
});
