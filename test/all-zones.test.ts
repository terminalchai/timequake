// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { mount } from './helpers/mount';
import { commonZones, datasetA, datasetB, getZone } from '../src/data/loader';
import { mountApp } from '../src/ui/app';
import { Store } from '../src/ui/store';
import { compare } from '../src/core/comparator';
import { analyze } from '../src/core/analysis';
import { diffReleases, diffSentence } from '../src/core/diff';
import { formatUtc } from '../src/core/format';
import { parseJsonReport, toReport } from '../src/core/report';
import { parseCsv } from '../src/core/csv';
import { appointmentArb } from './helpers/arbitraries';
import type { Dataset, ZoneData } from '../src/core/types';

const visible = (m: ReturnType<typeof mount>) => m.$$('.appt').filter((li) => !li.hidden);

/** A copy of release B in which the first `n` zones that have a footer rule lose it, so each differs from release A. */
function mutatedB(n: number): Dataset {
  const zones: Record<string, ZoneData> = { ...datasetB.zones };
  const picked = Object.keys(zones).filter((z) => zones[z].footer.includes(',') && !(datasetB.links && z in datasetB.links)).slice(0, n);
  for (const z of picked) zones[z] = { ...zones[z], footer: '' };
  return { ...datasetB, zones };
}

describe('the "What changed" block', () => {
  it('states the counts from the release diff and the compared range', () => {
    const m = mount();
    const d = m.store.diff;
    const block = m.$('.changes');
    expect(block.querySelector('#changes-heading')!.textContent).toBe('What changed in tz 2026b');
    // The large count makes the statement once; the disclosure is a short label for the list.
    expect(block.querySelector('summary')!.textContent).toBe('Zones that differ');
    expect(block.querySelector('.bigcount')!.textContent).toBe(`${d.differing.length} of ${d.compared} ${d.differing.length === 1 ? 'zone behaves' : 'zones behave'} differently`);
    expect((block.textContent!.match(new RegExp(`${d.differing.length} of ${d.compared}`, 'g')) ?? []).length).toBe(1);
    expect(block.textContent).toContain('Compared over 1900 to 2199 (UTC)');
    expect(m.$('#changes').contains(block)).toBe(true);
    // Above the list.
    expect(block.compareDocumentPosition(m.$('.list-pane')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('lists each differing zone with its first difference, description and aliases, all taken from the diff', () => {
    const m = mount();
    const d = m.store.diff;
    const items = m.$$('.changes__item');
    expect(items).toHaveLength(d.differing.length);
    d.differing.forEach((z, i) => {
      const text = items[i].textContent!;
      expect(text).toContain(z.zoneId);
      for (const a of z.aliases) expect(text).toContain(a);
      expect(text).toContain(`First difference ${formatUtc(z.first).slice(0, 10)} (UTC)`);
      expect(items[i].querySelector('.changes__desc')!.textContent).toBe(z.description);
    });
  });

  it('is open when the list is short', () => {
    const m = mount();
    expect(m.store.diff.differing.length).toBeLessThanOrEqual(3);
    expect(m.$<HTMLDetailsElement>('.changes__details').open).toBe(true);
  });

  it('is collapsed to its one line when more than three zones differ', () => {
    document.body.innerHTML = '<div id="app"></div>';
    const b = mutatedB(5);
    const store = mountApp(document.getElementById('app')!, { datasetA, datasetB: b, download: () => {}, common: commonZones });
    expect(store.diff.differing.length).toBeGreaterThanOrEqual(5);
    const details = document.querySelector<HTMLDetailsElement>('.changes__details')!;
    expect(details.open).toBe(false);
    expect(details.querySelector('summary')!.textContent).toBe('Zones that differ');
    expect(document.querySelector('.bigcount')!.textContent).toBe(`${store.diff.differing.length} of ${store.diff.compared} zones behave differently`);
    expect(document.querySelector('.changes')!.textContent).toContain('Compared over 1900 to 2199 (UTC)');
  });

  it('says so when no zone differs, with no list', () => {
    document.body.innerHTML = '<div id="app"></div>';
    const same: Dataset = { ...datasetB, provenance: { ...datasetB.provenance, release: '2026b' }, zones: datasetA.zones, links: datasetA.links };
    const store = mountApp(document.getElementById('app')!, { datasetA, datasetB: same, download: () => {}, common: commonZones });
    expect(store.diff.differing).toEqual([]);
    expect(document.querySelector('.changes')!.textContent).toContain(`No zone behaves differently between tz 2026a and tz 2026b (${store.diff.compared} zones compared)`);
    expect(document.querySelector('.changes__list')).toBeNull();
    expect(document.querySelector('.bigcount')!.textContent).toBe(`0 of ${store.diff.compared} zones behave differently`);
  });

  it('filters the appointment list to a zone and its aliases, then back', () => {
    const m = mount();
    const z = m.store.diff.differing[0];
    const zones = [z.zoneId, ...z.aliases];
    // Put one appointment in an alias of the zone.
    if (z.aliases.length) m.input(m.$$('.appt')[3].querySelector<HTMLInputElement>('[data-field="zone"]')!, z.aliases[0]);
    const expected = m.store.state.rows.filter((r) => zones.includes(r.fields.zone)).length;
    expect(expected).toBeGreaterThan(0);
    const btn = m.$('.changes__item').querySelector<HTMLButtonElement>('button')!;
    expect(btn.textContent).toBe('Show my appointments in this zone');
    expect(btn.getAttribute('aria-label')).toBe(`Show my appointments in this zone: ${z.zoneId}`);
    expect(m.$('.changes__item').textContent).toContain(`${expected} of your appointments use this zone.`);
    btn.click();
    expect(visible(m)).toHaveLength(expected);
    for (const li of visible(m)) expect(zones).toContain(li.querySelector<HTMLInputElement>('[data-field="zone"]')!.value);
    const bar = m.$('.zonefilter');
    expect(bar.hidden).toBe(false);
    expect(bar.textContent).toContain(`Showing appointments in ${z.zoneId}`);
    expect(document.activeElement).toBe(bar.querySelector('button'));
    (document.activeElement as HTMLButtonElement).click();
    expect(m.$('.zonefilter').hidden).toBe(true);
    expect(visible(m)).toHaveLength(m.store.state.rows.length);
  });

  it('says none of your appointments use a zone, with no action, when that is so', () => {
    const m = mount();
    m.store.replaceSchedule(m.store.validSchedule().filter((a) => a.zoneId === 'Asia/Tokyo'));
    const item = m.$('.changes__item');
    expect(item.textContent).toContain('None of your appointments use this zone.');
    expect(item.querySelector('button')).toBeNull();
  });
});

describe('the zone picker and import with every zone', () => {
  it('accepts aliases typed into the picker and imported from a file', () => {
    const m = mount();
    m.button('Use my own schedule').click();
    const csv = 'id,title,date,time,zone\na,Pacific,2026-12-04,09:00,US/Pacific\nb,Kolkata,2026-12-04,09:00,Asia/Calcutta\nc,Lagos,2026-12-04,09:00,Africa/Lagos\n';
    m.$<HTMLTextAreaElement>('#import-text').value = csv;
    m.button('Check import').click();
    m.button('Replace my schedule').click();
    expect(m.store.state.rows.every((r) => Object.keys(r.errors).length === 0)).toBe(true);
    expect(m.$('.import-status').textContent).toBe('Imported 3 appointments. The comparison is updated.');
    expect(m.store.state.comparison!.totalCount).toBe(3);
    const e = m.store.state.comparison!.entries;
    expect(e[0].a.utcSeconds).toBe(e[0].b.utcSeconds);
    // US/Pacific has the same rules as its target, and Africa/Lagos is just another zone.
    expect(e[0].a.offsetSeconds).toBe(getZone(datasetA, 'America/Los_Angeles').data.types.find((t) => t[2] === 'PST')![0]);
  });

  it('keeps a zone that exists in only one release, with the other side absent', () => {
    const only: Dataset = { ...datasetB, zones: { ...datasetB.zones, 'Test/OnlyInB': datasetB.zones['Europe/London'] } };
    const store = new Store(datasetA, only, [{ id: 'x', title: 'x', zoneId: 'Test/OnlyInB', local: { year: 2026, month: 1, day: 1, hour: 9, minute: 0 } }], { common: commonZones });
    store.runComparison();
    expect(store.zoneSet.has('Test/OnlyInB')).toBe(true);
    expect(store.diff.added).toEqual(['Test/OnlyInB']);
    const entry = store.state.comparison!.entries[0];
    expect(entry.a.status).toBe('absent');
    expect(entry.b.status).toBe('exact');
    expect(store.state.analysis!.entries[0].kind).toBe('recheck');
  });
});

describe('report and provenance', () => {
  it('adds the zones that differ to Markdown, CSV and JSON', () => {
    const m = mount();
    const d = m.store.diff;
    const get = (fmt: string) => {
      m.$<HTMLSelectElement>('#report-format').value = fmt;
      m.$<HTMLButtonElement>('#download-report').click();
      return m.downloads[m.downloads.length - 1].body;
    };
    const md = get('markdown');
    expect(md).toContain('## Zones that differ between the releases');
    expect(md).toContain(`${diffSentence(d)}. Compared over 1900 to 2199 (UTC).`);
    for (const z of d.differing) expect(md).toContain(`- **${z.zoneId}**`);

    const csv = get('csv');
    const parsed = parseCsv(csv);
    if ('error' in parsed) throw new Error(parsed.error);
    const rows = parsed.records.map((r) => r.fields);
    const header = rows.findIndex((r) => r[0] === 'id');
    const before = rows.slice(0, header);
    expect(before.find((r) => r[0] === '# zones compared')!.slice(0, 6)).toEqual(['# zones compared', String(d.compared), 'differ', String(d.differing.length), 'window', '1900-2199']);
    expect(before.filter((r) => r[0] === '# zone differs').map((r) => r[1])).toEqual(d.differing.map((z) => z.zoneId));
    expect(rows.length - header - 1).toBe(m.store.state.comparison!.entries.length);

    const json = JSON.parse(get('json'));
    expect(json.releaseDiff.zonesCompared).toBe(d.compared);
    expect(json.releaseDiff.differing.map((z: { zoneId: string }) => z.zoneId)).toEqual(d.differing.map((z) => z.zoneId));
    expect(json.releaseDiff.differing[0].firstDifference).toBe(formatUtc(d.differing[0].first));
    expect(parseJsonReport(JSON.stringify(json))).toEqual(m.store.state.comparison);
  });

  it('leaves the report as before when no diff is given', () => {
    const c = compare([], datasetA, datasetB);
    const md = toReport(c, { a: datasetA.provenance, b: datasetB.provenance }, '2026-01-01T00:00:00.000Z', 'markdown', analyze(c, datasetA, datasetB)).body;
    expect(md).not.toContain('Zones that differ');
  });

  it('states in "How this was computed" how many zones were compared', () => {
    const m = mount();
    const d = m.store.diff;
    const text = m.$('#how-compared').textContent!;
    expect(text).toContain(`${d.compared} zones (${d.namesCompared} names, counting aliases)`);
    expect(text).toContain('1900 to 2199 (UTC)');
    expect(text).toContain(diffSentence(d));
    expect(m.$('.panel--prov details').contains(m.$('#how-compared'))).toBe(true);
  });
});

describe('performance', () => {
  it('compares 1000 appointments across every zone, with analysis, in under 5 seconds', () => {
    const schedule = fc.sample(appointmentArb, 1000).map((a, i) => ({ ...a, id: `p${i}` }));
    const t = performance.now();
    const c = compare(schedule, datasetA, datasetB);
    const an = analyze(c, datasetA, datasetB);
    const ms = performance.now() - t;
    expect(an.total).toBe(1000);
    expect(ms).toBeLessThan(5000);
  });

  it('starts the store with the full diff in under 2 seconds', () => {
    const t = performance.now();
    const store = new Store(datasetA, datasetB, [], { common: commonZones });
    expect(performance.now() - t).toBeLessThan(2000);
    expect(store.diff.compared).toBeGreaterThan(300);
  });

  it('computes the same diff every time (nothing is cached from a bundled result)', () => {
    expect(diffReleases(datasetA, datasetB)).toEqual(new Store(datasetA, datasetB, []).diff);
  });
});
