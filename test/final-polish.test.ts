// @vitest-environment jsdom
// Final polish: each test states what a finished product does. They were written before the fixes and failed against the code as it stood.
import { describe, expect, it, vi } from 'vitest';
import fc from 'fast-check';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { mount } from './helpers/mount';
import { appointmentArb } from './helpers/arbitraries';
import { commonZones, datasetA, datasetB, getZone } from '../src/data/loader';
import { Store } from '../src/ui/store';
import { typeChangeInstants, offsetAt } from '../src/core/model';
import { formatOffset } from '../src/core/format';
import type { Schedule } from '../src/core/types';

type M = ReturnType<typeof mount>;
const here = (p: string) => resolve(__dirname, p);
const read = (p: string) => readFileSync(here(p), 'utf8');
const visible = (m: M) => m.$$('.appt').filter((li) => !li.hidden);

describe('1. the answer is above the fold: structure', () => {
  it('puts the answer in the hero and "What changed" in its own section, not in the tool steps', () => {
    const m = mount();
    const side = m.$('#changes');
    expect(side.querySelector('.changes')).not.toBeNull();
    expect(m.$('.masthead__main').contains(m.$('#summary'))).toBe(true);
    expect(m.$('.masthead__main').contains(m.$('.hero__actions'))).toBe(true);
    expect(m.$('#step-moves').querySelector('.changes')).toBeNull();
    expect(side.querySelector('.changes__list')!.textContent).toContain('First difference');
  });

  it('opens the list by default when it is short, and keeps it a disclosure', () => {
    const d = mount().$<HTMLDetailsElement>('.changes__details');
    expect(d.open).toBe(true);
    expect(d.querySelector('summary')!.textContent).toBe('Zones that differ');
    d.open = false;
    expect(d.querySelector('.changes__list')).not.toBeNull();
  });

  it('puts the legend in the "How to read this" disclosure, under the result tiles and above the list', () => {
    const m = mount();
    expect(m.root.querySelector('.note')).toBeNull();
    const strip = m.$('.legend-strip');
    const tiles = m.$('.tiles');
    expect(tiles.compareDocumentPosition(strip) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(strip.compareDocumentPosition(m.$('.tl-list')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(m.root.querySelector('.legend-strip__items')).toBeNull();
    const text = strip.textContent!;
    expect(text).toContain('tz 2026a');
    expect(text).toContain('tz 2026b');
    expect(text).toContain('Moves');
    expect(text).toContain('Needs a check or shifts elsewhere');
    const howto = strip.querySelector<HTMLDetailsElement>('details.howto')!;
    expect(howto.open).toBe(false);
    expect(howto.querySelector('summary')!.textContent).toBe('How to read this');
    expect(howto.querySelectorAll('.plain-list:not([aria-label]) li')).toHaveLength(3);
    expect(howto.querySelectorAll('ul[aria-label="Legend"] li')).toHaveLength(4);
  });

  it('dismisses the disclosure for the session without touching storage and keeps the legend', () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const m = mount();
    m.button('Got it').click();
    expect(m.root.querySelector('.howto')).toBeNull();
    expect(m.root.querySelector('.legend-strip')).not.toBeNull();
    expect(setItem).not.toHaveBeenCalled();
    expect(mount().root.querySelector('.howto')).not.toBeNull();
    setItem.mockRestore();
  });
});

describe('3. the release-level description', () => {
  const diff = new Store(datasetA, datasetB, [], { common: commonZones }).diff;

  it('has no reference to an appointment and no literal horizon', () => {
    expect(diff.differing.length).toBeGreaterThan(0);
    for (const z of diff.differing) {
      expect(z.description).not.toMatch(/at this time|your appointment|this local time/);
      expect(z.description).not.toMatch(/\b2 years\b/);
    }
  });

  it('states, from the data, what each release does in the year after the first difference', () => {
    for (const z of diff.differing) {
      for (const [ds, rel] of [[datasetA, datasetA.provenance.release], [datasetB, datasetB.provenance.release]] as const) {
        const model = getZone(ds, z.zoneId);
        const end = z.first + 365 * 86400;
        const pairs = [offsetAt(model, z.first)];
        for (const t of typeChangeInstants(model, z.first + 1, end)) pairs.push(offsetAt(model, t));
        const offsets = [...new Set(pairs.map((p) => p.offset))];
        const label = (p: { offset: number; abbr: string }) => `${formatOffset(p.offset)} (${p.abbr})`;
        const distinct = [...new Map(pairs.map((p) => [`${p.offset}|${p.abbr}`, p])).values()];
        const expected = offsets.length > 1
          ? `tz ${rel} switches between ${distinct.map(label).join(' and ')}`
          : `tz ${rel} stays on ${label(pairs[0])} for the whole year`;
        expect(z.description, rel).toContain(expected);
      }
      expect(z.description).toContain(`the releases disagree about ${z.zoneId}`);
    }
  });

  it('derives the appointment panel horizon from its constant', () => {
    expect(read('../src/core/explain.ts')).not.toMatch(/next 2 years/);
  });
});

describe('5. the zone picker is forgiving', () => {
  const store = () => new Store(datasetA, datasetB, [], { common: commonZones });

  it('accepts any letter case and resolves a unique last segment', () => {
    const m = mount();
    const row = m.$$('.appt')[0];
    const zone = row.querySelector<HTMLInputElement>('[data-field="zone"]')!;
    m.input(zone, 'africa/lagos');
    expect(zone.getAttribute('aria-invalid')).toBeNull();
    expect(m.store.state.rows[0].fields.zone).toBe('Africa/Lagos');
    zone.dispatchEvent(new Event('change', { bubbles: true }));
    expect(zone.value).toBe('Africa/Lagos');
    m.input(zone, 'Lagos');
    expect(m.store.state.rows[0].fields.zone).toBe('Africa/Lagos');
    m.input(zone, 'los angeles');
    expect(m.store.state.rows[0].fields.zone).toBe('America/Los_Angeles');
  });

  it('shows "Did you mean" buttons when the last segment matches several zones', () => {
    const m = mount();
    const row = m.$$('.appt')[0];
    const zone = row.querySelector<HTMLInputElement>('[data-field="zone"]')!;
    m.input(zone, 'Pacific');
    expect(zone.getAttribute('aria-invalid')).toBe('true');
    const buttons = [...row.querySelectorAll<HTMLButtonElement>('.suggest button')];
    expect(buttons.map((b) => b.textContent)).toEqual(expect.arrayContaining(['Canada/Pacific', 'US/Pacific']));
    expect(row.querySelector('.suggest')!.textContent).toContain('Did you mean');
    buttons.find((b) => b.textContent === 'US/Pacific')!.click();
    expect(zone.value).toBe('US/Pacific');
    expect(m.store.state.rows[0].fields.zone).toBe('US/Pacific');
    expect(zone.getAttribute('aria-invalid')).toBeNull();
    expect(row.querySelector('.suggest')).toBeNull();
    void store;
  });

  it('normalises on import and says how many names were normalised', () => {
    const m = mount();
    m.button('Use my own schedule').click();
    m.$<HTMLTextAreaElement>('#import-text').value = 'id,title,date,time,zone\na,One,2026-12-04,09:00,africa/lagos\nb,Two,2026-12-04,09:00,Asia/Calcutta\nc,Three,2026-12-04,09:00,TOKYO\n';
    m.button('Check import').click();
    m.button('Replace my schedule').click();
    expect(m.store.state.rows.map((r) => r.fields.zone)).toEqual(['Africa/Lagos', 'Asia/Calcutta', 'Asia/Tokyo']);
    expect(m.$('.import-status').textContent).toBe('Imported 3 appointments. 2 zone names were normalised to their canonical spelling. The comparison is updated.');
  });
});

describe('6. speed on large schedules', () => {
  it('edits one row of 1000 in under 100 ms', () => {
    const sched: Schedule = fc.sample(appointmentArb, 1000).map((a, i) => ({ ...a, id: `p${i}` }));
    const store = new Store(datasetA, datasetB, sched, { common: commonZones });
    store.runComparison();
    const times: number[] = [];
    for (let i = 0; i < 9; i++) {
      const key = store.state.rows[500].key;
      const t = performance.now();
      store.updateField(key, 'time', `${String(i).padStart(2, '0')}:30`);
      times.push(performance.now() - t);
    }
    times.sort((a, b) => a - b);
    expect(times[4], `median ${times[4].toFixed(0)} ms`).toBeLessThan(100);
  });
});

describe('7. empty and edge states', () => {
  it('shows a message and a way back to All when a filter has no matches', () => {
    const m = mount();
    m.store.replaceSchedule(m.store.validSchedule().filter((a) => a.zoneId === 'Asia/Tokyo'));
    m.$<HTMLButtonElement>('[data-filter="moves"]').click();
    expect(visible(m)).toHaveLength(0);
    const none = m.$('.tl-none');
    expect(none.hidden).toBe(false);
    expect(none.textContent).toContain('Nothing here moves.');
    none.querySelector<HTMLButtonElement>('button')!.click();
    expect(m.store.state.filter).toBe('all');
    expect(visible(m)).toHaveLength(1);
  });

  it('says nothing could be compared when every row is excluded', () => {
    const m = mount();
    m.button('Use my own schedule').click();
    m.$<HTMLTextAreaElement>('#import-text').value = 'id,title,date,time,zone\na,One,2026-12-04,09:00,Mars/Base\nb,Two,2026-12-04,09:00,Mars/Moon\n';
    m.button('Check import').click();
    m.button('Replace my schedule').click();
    expect(m.$('#summary').textContent).toBe('No valid appointments to compare.');
    expect(m.$('.list-note').textContent).toContain('None of these appointments could be compared.');
  });

  it('selects a default appointment after an import', () => {
    const m = mount();
    m.button('Use my own schedule').click();
    m.$<HTMLTextAreaElement>('#import-text').value = 'id,title,date,time,zone\na,One,2026-12-04,09:00,Asia/Tokyo\nb,Two,2026-12-04,09:00,Asia/Tokyo\n';
    m.button('Check import').click();
    m.button('Replace my schedule').click();
    expect(m.store.state.selectedId).toBe('a');
    expect(m.$('#details .details__title').textContent).toBe('One');
  });

  it('shows a long list in pages of 50 with a visible count', () => {
    const m = mount();
    const rows = Array.from({ length: 1000 }, (_, i) => `r${i},Row ${i},2026-12-04,09:00,Asia/Tokyo`).join('\n');
    m.button('Use my own schedule').click();
    m.$<HTMLTextAreaElement>('#import-text').value = `id,title,date,time,zone\n${rows}\n`;
    m.button('Check import').click();
    m.button('Replace my schedule').click();
    expect(m.store.state.rows).toHaveLength(1000);
    expect(m.$$('.appt')).toHaveLength(50);
    expect(m.$('.pager__count').textContent).toBe('Showing 1 to 50 of 1000');
    m.$<HTMLButtonElement>('.pager [data-page="next"]').click();
    expect(m.$('.pager__count').textContent).toBe('Showing 51 to 100 of 1000');
    expect(m.$$('.appt')[0].querySelector('.tl-title')!.textContent).toBe('Row 50');
  });
});

describe('10. page metadata', () => {
  it('uses the product sentence for the title and the description', () => {
    const html = read('../index.html');
    const m = mount();
    const sentence = m.$('.masthead__lede').textContent!;
    expect(html).toContain(`<meta\n      name="description"\n      content="${sentence}"`);
    expect(html).toMatch(/<title>TimeQuake: will your meetings move\? tz 2026a to tz 2026b<\/title>/);
  });
});
