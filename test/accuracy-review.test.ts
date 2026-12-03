// @vitest-environment jsdom
// Reproduction of the review findings. Written against the page as it was before the fixes,
// so each test states what is true and fails while the page says something else.
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { mount } from './helpers/mount';
import { appointmentArb, insideChange, mixedSchedule } from './helpers/arbitraries';
import { datasetA, datasetB, getZone } from '../src/data/loader';
import { compare } from '../src/core/comparator';
import { offsetAt } from '../src/core/model';
import { whyItMoves } from '../src/core/explain';

const select = (m: ReturnType<typeof mount>, id: string) => m.timelineButtons().find((b) => b.dataset.id === id)!.click();
const text = (el: Element | null | undefined) => el?.textContent ?? '';

/** The number of moving appointments the header claims. */
function claimedMoves(header: string): number {
  const m = /(\d+) of \d+ appointments? will move/.exec(header) ?? /(\d+) moves?\b/.exec(header);
  return m ? Number(m[1]) : 0;
}

describe('A1: a status-only change is not a move', () => {
  it('the sample header counts only appointments whose UTC moment differs', () => {
    const m = mount();
    const moving = m.store.state.comparison!.entries.filter((e) => e.shiftMinutes !== 0).length;
    expect(claimedMoves(text(m.$('#summary')))).toBe(moving);
  });

  // Feature: accuracy-review, Property 1: Counts agree (header part)
  it('Property 1: the header never claims more or fewer moves than there are', () => {
    const m = mount();
    fc.assert(
      fc.property(mixedSchedule, (schedule) => {
        m.store.replaceSchedule(schedule);
        const moving = m.store.state.comparison!.entries.filter((e) => e.shiftMinutes !== 0).length;
        expect(claimedMoves(text(m.$('#summary')))).toBe(moving);
      }),
      { numRuns: 150 },
    );
  });
});

describe('A2: the unchanged-moment case', () => {
  it('Tokyo: the panel does not say "No change" / "Nobody sees a difference" while listing a zone that differs', () => {
    const m = mount();
    select(m, 'tyo-retro');
    const badges = m.$$('#details .viewer .badge').map((b) => b.textContent);
    expect(badges.some((t) => t !== 'No change')).toBe(true);
    expect(text(m.$('#details .explain__headline'))).not.toBe('No change');
    expect(text(m.$('#details .explain__consequence'))).not.toContain('Nobody sees a difference');
  });
});

describe('A3: gaps', () => {
  const editVancouverToGap = () => {
    const m = mount();
    const van = m.$$('.appt')[0];
    m.input(van.querySelector<HTMLInputElement>('[data-field="date"]')!, '2027-03-14');
    m.input(van.querySelector<HTMLInputElement>('[data-field="time"]')!, '02:30');
    select(m, 'van-standup');
    return m;
  };

  it('does not switch to the offset it is already on, and says the time is skipped', () => {
    const m = editVancouverToGap();
    const why = text(m.$('#details .explain__why'));
    expect(why).not.toMatch(/is on (UTC\S+ \([^)]+\)) at this time and switches to \1/);
    expect(text(m.$('#details .explain__headline')) + text(m.$('#details .explain__consequence'))).toMatch(/does not exist|skipped/);
    expect(text(m.$('#details .explain__consequence'))).not.toContain('The local time stays 02:30');
  });

  // Feature: accuracy-review, Property 2: Rule description is consistent (next change)
  it('Property 2a: a stated next change always has a different offset from the stated current one', () => {
    const arb = fc.oneof(appointmentArb, insideChange('gap'), insideChange('overlap'));
    fc.assert(
      fc.property(arb, (appt) => {
        const [e] = compare([appt], datasetA, datasetB).entries;
        const why = whyItMoves(datasetA, datasetB, e);
        for (const rule of [why.a, why.b]) if (rule?.next) expect(rule.next.toOffsetSeconds).not.toBe(rule.offsetSeconds);
      }),
      { numRuns: 300 },
    );
  });

  // Feature: accuracy-review, Property 2: Rule description is consistent (current offset)
  it('Property 2b: the stated current offset is the offset in force at the resolved instant, unless the time is skipped', () => {
    const arb = fc.oneof(appointmentArb, insideChange('gap'), insideChange('overlap'));
    fc.assert(
      fc.property(arb, (appt) => {
        const [e] = compare([appt], datasetA, datasetB).entries;
        const why = whyItMoves(datasetA, datasetB, e);
        for (const [rule, ds, p] of [[why.a!, datasetA, e.a], [why.b!, datasetB, e.b]] as const) {
          const inForce = offsetAt(getZone(ds, e.zoneId), p.utcSeconds!).offset;
          expect(rule.offsetSeconds === inForce || (rule as { skipped?: boolean }).skipped === true).toBe(true);
        }
      }),
      { numRuns: 300 },
    );
  });
});

describe('A4: headings', () => {
  it('a status-only change is not headed "Why it moves"', () => {
    const m = mount();
    select(m, 'van-fallback');
    expect(text(m.$('#why-heading'))).not.toBe('Why it moves');
  });
});

describe('A5: stale copy', () => {
  it('does not call an emptied schedule a loaded sample', () => {
    const m = mount();
    while (m.$$('.appt').length) m.$$<HTMLButtonElement>('.appt button').find((b) => b.textContent === 'Remove')!.click();
    expect(text(m.$('#step-schedule'))).not.toContain('sample schedule is loaded');
  });

  it('clears the import message after the schedule changes', () => {
    const m = mount();
    m.button('Use my own schedule').click();
    m.$<HTMLTextAreaElement>('#import-text').value = 'id,title,date,time,zone\na,One,2026-12-04,09:00,Asia/Tokyo\n';
    m.button('Check import').click();
    m.button('Replace my schedule').click();
    expect(text(m.$('.import-status'))).toContain('Imported 1 appointment');
    m.button('Add appointment').click();
    expect(text(m.$('.import-status'))).not.toContain('Imported');
  });
});

describe('A6: remove', () => {
  it('offers Undo that restores the row at its position', () => {
    const m = mount();
    const before = JSON.stringify(m.store.state.rows.map((r) => r.fields));
    m.$$<HTMLButtonElement>('.appt button').filter((b) => b.textContent === 'Remove')[2].click();
    expect(m.store.state.rows).toHaveLength(7);
    m.button('Undo').click();
    expect(JSON.stringify(m.store.state.rows.map((r) => r.fields))).toBe(before);
  });
});

describe('A7: unknown zone on import', () => {
  it('says why a row is excluded without opening it, and counts exclusions in the result', () => {
    const m = mount();
    m.button('Use my own schedule').click();
    m.$<HTMLTextAreaElement>('#import-text').value = 'id,title,date,time,zone\na,Mars call,2026-12-04,09:00,Mars/Base\nb,Ok,2026-12-04,09:00,Asia/Tokyo\n';
    m.button('Check import').click();
    m.button('Replace my schedule').click();
    const row = m.$$('.appt')[0];
    expect(text(row.querySelector('.appt__select'))).toContain('Mars/Base is not in tz 2026a or tz 2026b');
    expect(text(m.$('.import-status'))).toContain('1 excluded');
  });
});

describe('A8: report words', () => {
  it('uses the page outcome names and adds the headline and why per affected appointment', () => {
    const m = mount();
    m.$<HTMLButtonElement>('#download-report').click();
    const md = m.downloads[0].body;
    expect(md).not.toContain('**Shifted**');
    expect(md).toContain('Moves 1 hour earlier');
    expect(md).toContain('disagree about America/Vancouver');
    m.$<HTMLSelectElement>('#report-format').value = 'csv';
    m.$<HTMLButtonElement>('#download-report').click();
    expect(m.downloads[1].body).toContain('outcome');
    m.$<HTMLSelectElement>('#report-format').value = 'json';
    m.$<HTMLButtonElement>('#download-report').click();
    expect(JSON.parse(m.downloads[2].body).analysis).toHaveLength(8);
  });
});

describe('A9: a gap in an unchanged zone', () => {
  it('keeps "No change" but shows a neutral note on the row and in the panel', () => {
    const m = mount();
    const row = m.$$('.appt')[0];
    m.input(row.querySelector<HTMLInputElement>('[data-field="zone"]')!, 'Australia/Sydney');
    m.input(row.querySelector<HTMLInputElement>('[data-field="date"]')!, '2026-10-04');
    m.input(row.querySelector<HTMLInputElement>('[data-field="time"]')!, '02:30');
    select(m, 'van-standup');
    const e = m.store.state.comparison!.entries.find((x) => x.appointmentId === 'van-standup')!;
    expect(e.a.status).toBe('gap');
    expect(e.b.status).toBe('gap');
    expect(e.shifted).toBe(false);
    expect(text(row.querySelector('.appt__select'))).toContain('does not exist that day');
    expect(text(m.$('#details'))).toContain('does not exist that day under both releases');
  });
});

describe('C: no change means nothing differs anywhere', () => {
  // Feature: accuracy-review, Property 3: No change means nothing differs anywhere
  it('Property 3: a "No change" badge implies equal moment, equal status and equal readings in every schedule zone', () => {
    const m = mount();
    fc.assert(
      fc.property(mixedSchedule, (schedule) => {
        m.store.replaceSchedule(schedule);
        const entries = m.store.state.comparison!.entries;
        const zones = [...new Set(entries.map((e) => e.zoneId))];
        for (const li of m.$$('.appt')) {
          const sel = li.querySelector<HTMLElement>('.appt__select')!;
          if (!sel.querySelector('.appt__phrase--same')) continue;
          const e = entries.find((x) => x.appointmentId === sel.dataset.id)!;
          expect(e.a.utcSeconds).toBe(e.b.utcSeconds);
          expect(e.a.status).toBe(e.b.status);
          for (const z of zones) {
            expect(offsetAt(getZone(datasetA, z), e.a.utcSeconds!).offset).toBe(offsetAt(getZone(datasetB, z), e.b.utcSeconds!).offset);
          }
        }
      }),
      { numRuns: 200 },
    );
  });
});
