// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { mount } from './helpers/mount';
import { commonZones } from '../src/data/loader';
import { formatUtc } from '../src/core/format';
import { summarySentence } from '../src/core/analysis';

describe('Row editing', () => {
  it('shows inline errors linked with aria-describedby and excludes the invalid appointment', () => {
    const { $$, input, store } = mount();
    const first = $$('.appt')[0];
    const title = first.querySelector<HTMLInputElement>('[data-field="title"]')!;
    const time = first.querySelector<HTMLInputElement>('[data-field="time"]')!;
    const date = first.querySelector<HTMLInputElement>('[data-field="date"]')!;
    input(title, '   ');
    input(time, '');
    input(date, '');
    for (const el of [title, time, date]) {
      expect(el.getAttribute('aria-invalid')).toBe('true');
      const err = document.getElementById(el.getAttribute('aria-describedby')!)!;
      expect(err.hidden).toBe(false);
      expect(err.textContent).not.toBe('');
    }
    // The comparison stays live and leaves the invalid appointment out.
    expect(store.state.comparison!.entries.map((e) => e.appointmentId)).not.toContain('van-standup');
    expect(store.state.comparison!.totalCount).toBe(store.state.rows.length - 1);
    expect(first.querySelector('.badge--error')!.textContent).toContain('Excluded');
    // An invalid row opens so its errors are visible.
    expect(first.querySelector<HTMLElement>('.appt__fields')!.hidden).toBe(false);
  });

  it('flags a zone that is in neither release', () => {
    const { store, $$ } = mount();
    store.updateField(store.state.rows[0].key, 'zone', 'Mars/Base');
    const zone = $$('.appt')[0].querySelector<HTMLInputElement>('[data-field="zone"]')!;
    expect(zone.getAttribute('aria-invalid')).toBe('true');
    expect(document.getElementById(zone.getAttribute('aria-describedby')!)!.textContent).toContain('Mars/Base is not in tz 2026a or tz 2026b.');
  });

  it('offers every zone name of either release in one list, common zones first', () => {
    const { $, $$, store } = mount();
    const zone = $<HTMLInputElement>('[data-field="zone"]');
    expect(zone.tagName).toBe('INPUT');
    const list = document.getElementById(zone.getAttribute('list')!)!;
    expect(list.tagName).toBe('DATALIST');
    expect($$('datalist')).toHaveLength(1);
    const options = [...list.querySelectorAll('option')].map((o) => o.value);
    expect(options).toEqual(store.zones);
    expect(options.slice(0, commonZones.length)).toEqual([...commonZones]);
    expect(options.length).toBeGreaterThan(500);
    expect(new Set(options).size).toBe(options.length);
    for (const z of ['America/Vancouver', 'US/Pacific', 'Asia/Calcutta', 'Africa/Lagos']) expect(options).toContain(z);
    for (const input of $$<HTMLInputElement>('[data-field="zone"]')) expect(input.getAttribute('list')).toBe(list.id);
  });

  it('labels the zone field and validates what is typed against the bundled names', () => {
    const { $$, input, store } = mount();
    const row = $$('.appt')[0];
    const zone = row.querySelector<HTMLInputElement>('[data-field="zone"]')!;
    expect(document.querySelector(`label[for="${zone.id}"]`)!.textContent).toBe('Time zone (type to search)');
    input(zone, 'US/Pacific');
    expect(zone.getAttribute('aria-invalid')).toBeNull();
    expect(store.state.rows[0].errors.zone).toBeUndefined();
    input(zone, 'US/Pacifi');
    expect(zone.getAttribute('aria-invalid')).toBe('true');
    expect(document.getElementById(zone.getAttribute('aria-describedby')!)!.textContent).toBe('US/Pacifi is not in tz 2026a or tz 2026b.');
    input(zone, 'Asia/Calcutta');
    expect(zone.getAttribute('aria-invalid')).toBeNull();
    expect(store.state.comparison!.entries.find((e) => e.appointmentId === 'van-standup')!.zoneId).toBe('Asia/Calcutta');
  });
  it('discloses its fields on demand', () => {
    const { $$ } = mount();
    const row = $$('.appt')[0];
    const toggle = row.querySelector<HTMLButtonElement>('.appt__toggle')!;
    const fields = row.querySelector<HTMLElement>('.appt__fields')!;
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(toggle.getAttribute('aria-controls')).toBe(fields.id);
    expect(fields.hidden).toBe(true);
    expect(toggle.getAttribute('aria-label')).toBe('Edit Vancouver team standup');
    expect(row.querySelector('.tl-sub')!.textContent).toContain('Fri 4 Dec 2026, 09:00');
    toggle.click();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(fields.hidden).toBe(false);
    toggle.click();
    expect(fields.hidden).toBe(true);
  });

  it('adds an open row with focus in its title, removes rows, and resets to the sample', () => {
    const { $$, button } = mount();
    const n = $$('.appt').length;
    button('Add appointment').click();
    expect($$('.appt')).toHaveLength(n + 1);
    const added = $$('.appt')[n];
    expect(added.querySelector<HTMLElement>('.appt__fields')!.hidden).toBe(false);
    expect(document.activeElement).toBe(added.querySelector('[data-field="title"]'));
    $$<HTMLButtonElement>('.appt button').filter((b) => b.textContent === 'Remove')[0].click();
    $$<HTMLButtonElement>('.appt button').filter((b) => b.textContent === 'Remove')[0].click();
    expect($$('.appt')).toHaveLength(n - 1);
    button('Reset sample').click();
    expect($$('.appt')).toHaveLength(n);
    expect($$<HTMLInputElement>('[data-field="title"]')[0].value).toBe('Vancouver team standup');
  });
});

describe('Import panel', () => {
  it('opens from step 1 and closes with Escape', () => {
    const { $, button } = mount();
    const toggle = button('Use my own schedule');
    const panel = $('#import-panel');
    expect(toggle.getAttribute('aria-controls')).toBe('import-panel');
    expect(panel.hidden).toBe(true);
    toggle.click();
    expect(panel.hidden).toBe(false);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    $('#import-text').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(panel.hidden).toBe(true);
    expect(document.activeElement).toBe(toggle);
  });

  it('lists every error and keeps the schedule on a malformed import', () => {
    const { $, $$, button, store } = mount();
    const before = JSON.stringify(store.state.rows.map((r) => r.fields));
    $<HTMLTextAreaElement>('#import-text').value = 'id,title,date,time,zone\na,,2026-13-01,09:00,America/Vancouver\nb,ok,2026-01-01,25:00,Nope\n';
    button('Check import').click();
    expect($$('button').some((b) => b.textContent === 'Replace my schedule')).toBe(false);
    const items = $$('.error-list li').map((li) => li.textContent);
    expect(items.some((t) => t!.startsWith('row 1') && t!.includes('title'))).toBe(true);
    expect(items.some((t) => t!.startsWith('row 1') && t!.includes('date'))).toBe(true);
    expect(items.some((t) => t!.startsWith('row 2') && t!.includes('time'))).toBe(true);
    expect($('.import-status').textContent).toContain('Your schedule was not changed');
    expect(JSON.stringify(store.state.rows.map((r) => r.fields))).toBe(before);
  });

  it('renders imported titles as text, never as HTML', () => {
    const { $, $$, button, root } = mount();
    $<HTMLTextAreaElement>('#import-text').value = JSON.stringify({
      appointments: [{ id: 'x', title: '<img src=x onerror="alert(1)">', date: '2026-12-04', time: '09:00', zone: 'America/Vancouver' }],
    });
    button('Check import').click();
    button('Replace my schedule').click();
    expect(root.querySelector('img')).toBeNull();
    expect($$('.tl-title')[0].textContent).toBe('<img src=x onerror="alert(1)">');
    expect($$('.appt__name')[0].textContent).toBe('<img src=x onerror="alert(1)">');
    expect($$<HTMLInputElement>('[data-field="title"]')[0].value).toBe('<img src=x onerror="alert(1)">');
  });

  it('downloads the current schedule as JSON and CSV', () => {
    const { button, downloads } = mount();
    button('Export as JSON').click();
    button('Export as CSV').click();
    expect(downloads.map((d) => d.filename)).toEqual(['timequake-schedule.json', 'timequake-schedule.csv']);
    expect(downloads[1].body).toContain('van-standup');
  });
});

describe('Appointment list', () => {
  it('is populated on launch and is the only list of appointments', () => {
    const { timelineButtons, $, $$, store } = mount();
    expect(store.state.comparison).not.toBeNull();
    expect(timelineButtons()).toHaveLength(store.state.rows.length);
    expect($('.empty').hidden).toBe(true);
    expect($$('ol.appt-list')).toHaveLength(1);
    expect($$('.tl-list, .appt-list')).toHaveLength(1);
  });

  it('marks moved rows with the amber class and a "Moves" text label', () => {
    const { timelineButtons } = mount();
    const van = timelineButtons().find((b) => b.dataset.id === 'van-standup')!;
    expect(van.classList.contains('tl-row--shifted')).toBe(true);
    expect(van.querySelector('.appt__phrase--moves')!.textContent).toContain('Moves');
    const lon = timelineButtons().find((b) => b.dataset.id === 'lon-sync')!;
    expect(lon.classList.contains('tl-row--shifted')).toBe(false);
    expect(lon.querySelector('.appt__phrase--elsewhere')!.textContent).toContain('Shifts elsewhere');
    const summer = timelineButtons().find((b) => b.dataset.id === 'van-summer')!;
    expect(summer.textContent).toContain('No change');
  });

  it('gives each row an accessible name with the title, local time, plain result, and both instants', () => {
    const { timelineButtons } = mount();
    const label = timelineButtons().find((b) => b.dataset.id === 'van-standup')!.getAttribute('aria-label')!;
    expect(label).toContain('Vancouver team standup');
    expect(label).toContain('Fri 4 Dec 2026, 09:00');
    expect(label).toContain('America/Vancouver');
    expect(label).toContain('Moves 1 hour earlier');
    expect(label).toContain('17:00 UTC');
    expect(label).toContain('16:00 UTC');
    for (const b of timelineButtons()) expect(b.tagName).toBe('BUTTON');
  });

  it('draws axis ticks on every track', () => {
    const { $$, timelineButtons } = mount();
    const ticks = $$('.tl-axis .tl-tick').length;
    expect(ticks).toBeGreaterThan(1);
    for (const b of timelineButtons()) expect(b.querySelectorAll('.tl-grid')).toHaveLength(ticks);
  });

  it('shows an empty state that teaches the next step when there are no appointments', () => {
    const { $, $$, timelineButtons } = mount();
    while ($$('.appt').length) $$<HTMLButtonElement>('.appt button').find((b) => b.textContent === 'Remove')!.click();
    expect(timelineButtons()).toHaveLength(0);
    expect($('.empty').hidden).toBe(false);
    expect($('.empty').textContent).toContain('import a schedule');
    expect($('#summary').textContent).toBe('No valid appointments to compare.');
  });

  it('animates only rows whose result changed, and nothing under reduced motion', () => {
    const a = mount();
    expect(a.$('.tl-list').classList.contains('tl-list--animate')).toBe(true);
    const van = a.$$('.appt')[0];
    a.input(van.querySelector<HTMLInputElement>('[data-field="time"]')!, '10:00');
    const changed = a.$$('.tl-list > li.is-changed button[data-id]').map((b) => b.dataset.id);
    expect(changed).toEqual(['van-standup']);
    expect(a.$('.tl-list').classList.contains('tl-list--animate')).toBe(true);
    // Renaming does not move anything, so it does not replay motion.
    a.input(van.querySelector<HTMLInputElement>('[data-field="title"]')!, 'Renamed standup');
    expect(a.$('.tl-list').classList.contains('tl-list--animate')).toBe(false);

    const b = mount({ reducedMotion: true });
    expect(b.$('.tl-list').classList.contains('tl-list--animate')).toBe(false);
    b.input(b.$$('.appt')[0].querySelector<HTMLInputElement>('[data-field="time"]')!, '10:00');
    expect(b.$('.tl-list').classList.contains('tl-list--animate')).toBe(false);
  });
});

describe('Filter', () => {
  const filterBtn = (m: ReturnType<typeof mount>, f: string) => m.$<HTMLButtonElement>(`[data-filter="${f}"]`);

  it('shows four result tiles and All, with counts that sum to the valid total', () => {
    const m = mount();
    const an = m.store.state.analysis!;
    expect(filterBtn(m, 'all').textContent).toBe(`Show all (${m.store.state.rows.length})`);
    const n = (k: string) => m.$(`[data-filter="${k}"] .tile__n`).textContent;
    expect(n('moves')).toBe(String(an.counts.moves));
    expect(n('recheck')).toBe(String(an.counts.recheck));
    expect(n('elsewhere')).toBe(String(an.counts.elsewhere));
    expect(n('same')).toBe(String(an.counts.same));
    expect(an.counts.moves + an.counts.recheck + an.counts.elsewhere + an.counts.same).toBe(an.total);
    expect(m.root.querySelector('#only-shifted')).toBeNull();

    const visibleIds = () => m.$$('.appt').filter((li) => !li.hidden).map((li) => li.querySelector<HTMLElement>('.appt__select')!.dataset.id);
    const kindOf = (id: string | undefined) => an.entries[m.store.state.comparison!.entries.findIndex((e) => e.appointmentId === id)].kind;
    filterBtn(m, 'moves').click();
    expect(filterBtn(m, 'moves').getAttribute('aria-pressed')).toBe('true');
    expect(visibleIds().map(kindOf)).toEqual(['moves', 'moves']);
    filterBtn(m, 'recheck').click();
    expect(visibleIds().map(kindOf)).toEqual(['recheck']);
    filterBtn(m, 'elsewhere').click();
    expect(visibleIds().map(kindOf)).toEqual(['elsewhere', 'elsewhere', 'elsewhere', 'elsewhere']);
    filterBtn(m, 'same').click();
    expect(visibleIds().map(kindOf)).toEqual(['same']);
    // A pressed tile pressed again goes back to All.
    filterBtn(m, 'same').click();
    expect(m.store.state.filter).toBe('all');
    filterBtn(m, 'all').click();
    expect(visibleIds()).toHaveLength(m.store.state.rows.length);
  });
  it('keeps a row visible while it is open for editing, even when its verdict stops matching', () => {
    const m = mount();
    filterBtn(m, 'moves').click();
    const van = m.$$('.appt')[0];
    van.querySelector<HTMLButtonElement>('.appt__toggle')!.click();
    m.input(van.querySelector<HTMLInputElement>('[data-field="date"]')!, '2026-07-15');
    expect(m.store.state.comparison!.entries.find((e) => e.appointmentId === 'van-standup')!.shifted).toBe(false);
    expect(van.isConnected).toBe(true);
    // Closing it applies the filter again, and focus moves to the filter instead of a hidden control.
    van.querySelector<HTMLButtonElement>('.appt__toggle')!.click();
    expect(van.isConnected).toBe(false);
    expect(document.activeElement).toBe(filterBtn(m, 'moves'));
  });
});
describe('Explanation panel', () => {
  it('shows the headline, consequence, cards, and one dial per card for the selected appointment', () => {
    const { $, $$, store } = mount();
    store.select('van-standup');
    const e = store.state.comparison!.entries.find((x) => x.appointmentId === 'van-standup')!;
    const clocks = $$('#details .ds__clock').map((el) => el.textContent);
    expect(clocks[0]).toContain(formatUtc(e.a.utcSeconds!).slice(11, -1));
    expect(clocks[1]).toContain(formatUtc(e.b.utcSeconds!).slice(11, -1));
    expect($$('#details svg.dial')).toHaveLength(2);
    expect($('#details .explain__headline').textContent).toBe('Moves 1 hour earlier');
    expect($('#details .explain__consequence').textContent).toContain('The local time stays 09:00 in America/Vancouver');
    expect($('#details').textContent).not.toContain('wall clock');
  });

  it('sweeps the dial hands only when the selected result changes, never under reduced motion', () => {
    const a = mount();
    // A newly selected appointment: the hands sweep from 12 o'clock to their positions.
    expect(a.$$('#details .dial__hand.is-moving').length).toBeGreaterThan(0);
    const van = a.$$('.appt')[0];
    a.input(van.querySelector<HTMLInputElement>('[data-field="title"]')!, 'Renamed');
    expect(a.$$('#details .is-moving')).toHaveLength(0);
    a.input(van.querySelector<HTMLInputElement>('[data-field="time"]')!, '10:00');
    expect(a.$$('#details .dial__hand.is-moving').length).toBeGreaterThan(0);
    expect(a.$$('#details .ds--b .roll').length).toBeGreaterThan(0);

    const b = mount({ reducedMotion: true });
    expect(b.$$('#details .is-moving')).toHaveLength(0);
    b.input(b.$$('.appt')[0].querySelector<HTMLInputElement>('[data-field="time"]')!, '10:00');
    expect(b.$$('#details .is-moving')).toHaveLength(0);
  });
});

describe('Report step and live region', () => {
  it('enables the report button once there is something to export', () => {
    const { $, $$ } = mount();
    const btn = $<HTMLButtonElement>('#download-report');
    expect(btn.disabled).toBe(false);
    expect($('#export-hint').hidden).toBe(true);
    while ($$('.appt').length) $$<HTMLButtonElement>('.appt button').find((b) => b.textContent === 'Remove')!.click();
    expect(btn.disabled).toBe(true);
    expect($('#export-hint').hidden).toBe(false);
    expect(btn.getAttribute('aria-describedby')).toContain('export-hint');
  });

  it('announces the verdict in a polite live region', () => {
    const { $, store, input, $$ } = mount();
    const live = $('#live-region');
    expect(live.getAttribute('aria-live')).toBe('polite');
    const c = store.state.comparison!;
    expect(live.textContent).toContain(summarySentence(store.state.analysis!.counts, c.totalCount));
    input($$('.appt')[0].querySelector<HTMLInputElement>('[data-field="date"]')!, '2026-07-01');
    const next = store.state.comparison!;
    expect(live.textContent).toContain(summarySentence(store.state.analysis!.counts, next.totalCount));
  });

  it('labels every form control', () => {
    const { $$ } = mount();
    for (const el of $$<HTMLInputElement>('input, select, textarea')) {
      const id = el.id;
      const labelled = (id && document.querySelector(`label[for="${id}"]`)) || el.closest('label') || el.getAttribute('aria-label');
      expect(labelled, `control ${id || el.outerHTML} has no label`).toBeTruthy();
    }
  });
});
