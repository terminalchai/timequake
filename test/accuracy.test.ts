// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { mount } from './helpers/mount';
import { datasetA, datasetB, getZone } from '../src/data/loader';
import { compare } from '../src/core/comparator';
import { sampleSchedule } from '../src/core/sample';
import { analyze, elsewhereSentence, OUTCOME_LABEL, summarySentence } from '../src/core/analysis';
import { listZones, whyItMoves } from '../src/core/explain';
import { offsetAt, offsetChangesBetween } from '../src/core/model';
import { formatOffset, formatUtc } from '../src/core/format';
import type { Appointment } from '../src/core/types';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const select = (m: ReturnType<typeof mount>, id: string) => m.timelineButtons().find((b) => b.dataset.id === id)!.click();
const van = (id: string, y: number, mo: number, d: number, h: number, mi: number): Appointment => ({
  id, title: id, zoneId: 'America/Vancouver', local: { year: y, month: mo, day: d, hour: h, minute: mi },
});

describe('outcomes of the sample, read from the datasets', () => {
  const c = compare(sampleSchedule(), datasetA, datasetB);
  const an = analyze(c, datasetA, datasetB);
  const of = (id: string) => an.entries[c.entries.findIndex((e) => e.appointmentId === id)];

  it('classifies each appointment', () => {
    expect(of('van-standup').kind).toBe('moves');
    expect(of('van-q1').kind).toBe('moves');
    expect(of('van-fallback').kind).toBe('recheck');
    expect(of('van-summer').kind).toBe('same');
    for (const id of ['sea-review', 'yxy-planning', 'lon-sync', 'tyo-retro']) expect(of(id).kind).toBe('elsewhere');
    expect(an.counts).toEqual({ moves: 2, recheck: 1, elsewhere: 4, same: 1 });
    expect(an.affected).toBe(3);
    expect(an.elsewhere).toBe(4);
    expect(an.elsewhereZones).toEqual(['America/Vancouver']);
    expect(an.affected + an.elsewhere + an.counts.same).toBe(an.total);
  });

  it('names the zone whose clock differs, using offsets read from each dataset', () => {
    const tyo = c.entries.find((e) => e.appointmentId === 'tyo-retro')!;
    const u = tyo.a.utcSeconds!;
    expect(tyo.b.utcSeconds).toBe(u);
    expect(offsetAt(getZone(datasetA, 'America/Vancouver'), u).offset).not.toBe(offsetAt(getZone(datasetB, 'America/Vancouver'), u).offset);
    const a = of('tyo-retro');
    expect(a.elsewhere).toEqual(['America/Vancouver']);
    expect(a.headline).toBe('Same moment, but it shifts on clocks in America/Vancouver');
    expect(a.consequence).not.toContain('Nobody');
    expect(a.consequence).toContain('nothing changes in Asia/Tokyo');
    expect(a.consequence).toContain('America/Vancouver');
    expect(a.elsewhereWhy[0].why.sentence).toContain('disagree about America/Vancouver');
  });

  it('writes the header sentence from the counts', () => {
    expect(summarySentence(an.counts, an.total)).toBe('3 of 8 appointments are affected: 2 move, 1 needs a check.');
    expect(elsewhereSentence(an)).toBe('4 more keep their moment but show a different local time on clocks in America/Vancouver.');
  });

  it('lists zones in plain words', () => {
    expect(listZones(['A'])).toBe('A');
    expect(listZones(['A', 'B'])).toBe('A and B');
    expect(listZones(['A', 'B', 'C'])).toBe('A, B and C');
    expect(listZones(['A', 'B', 'C', 'D'])).toBe('A, B, C and 1 more zone');
    expect(listZones(['A', 'B', 'C', 'D', 'E'])).toBe('A, B, C and 2 more zones');
  });
});

describe('a skipped local time', () => {
  const c = compare([van('g', 2027, 3, 14, 2, 30)], datasetA, datasetB);
  const [e] = c.entries;
  const an = analyze(c, datasetA, datasetB).entries[0];
  const mA = getZone(datasetA, 'America/Vancouver');

  it('is described from the jump in the data, not as a switch to the offset it is on', () => {
    expect(e.a.status).toBe('gap');
    expect(e.b.status).toBe('exact');
    const jump = offsetChangesBetween(mA, e.a.utcSeconds! - 2 * 86400, e.a.utcSeconds!).filter((x) => x.after.offset > x.before.offset).pop()!;
    const why = whyItMoves(datasetA, datasetB, e);
    expect(why.a!.skipped).toBe(true);
    expect(why.a!.offsetSeconds).toBe(jump.before.offset);
    expect(why.a!.next).toEqual({ at: jump.at, toOffsetSeconds: jump.after.offset, toAbbr: jump.after.abbr });
    expect(why.sentence).toContain(`on ${formatUtc(jump.at).slice(0, 10)} the clocks jump from ${formatOffset(jump.before.offset)} (${jump.before.abbr}) to ${formatOffset(jump.after.offset)} (${jump.after.abbr})`);
    expect(why.sentence).toContain('skips this local time');
    expect(why.lines.a).toContain('skipped');
    expect(why.b!.skipped).toBe(false);
    expect(why.b!.offsetSeconds).toBe(offsetAt(getZone(datasetB, 'America/Vancouver'), e.b.utcSeconds!).offset);
  });

  it('says in the headline and consequence that the local time does not exist, and never "stays"', () => {
    expect(an.headline).toBe('Moves 1 hour earlier, and this local time does not exist under tz 2026a');
    expect(an.consequence).toContain('The stored local time is 02:30 in America/Vancouver.');
    expect(an.consequence).toContain('Under tz 2026a this local time does not exist (clocks jump forward)');
    expect(an.consequence).not.toContain('stays');
  });

  it('does not use the "From <date>" lead when the models agree at the resolved instant', () => {
    const why = whyItMoves(datasetA, datasetB, e);
    expect(why.sentence).not.toMatch(/^From /);
  });
});

describe('headings and notes by outcome', () => {
  const heading = (m: ReturnType<typeof mount>) => m.$('#details [data-section="why"] .explain__h').textContent;

  it('fits the heading to the outcome', () => {
    const m = mount();
    select(m, 'van-standup');
    expect(heading(m)).toBe('Why it moves');
    select(m, 'van-fallback');
    expect(heading(m)).toBe('Why the reading changes');
    select(m, 'tyo-retro');
    expect(heading(m)).toBe('Why it shifts elsewhere');
    select(m, 'van-summer');
    expect(heading(m)).toBe('What the data says');
  });

  it('shows the zone that differs first and describes it, for Shifts elsewhere', () => {
    const m = mount();
    select(m, 'tyo-retro');
    const first = m.$('#details .viewer');
    expect(first.textContent).toContain('America/Vancouver');
    expect(first.querySelector('.badge')!.textContent).toBe('Shifts');
    expect(m.$('#details .explain__why').textContent).toContain('disagree about America/Vancouver');
  });

  it('shows a neutral note for a gap that is the same under both releases and keeps the outcome', () => {
    const m = mount();
    m.store.replaceSchedule([{ id: 's', title: 'Sydney', zoneId: 'Australia/Sydney', local: { year: 2026, month: 10, day: 4, hour: 2, minute: 30 } }]);
    select(m, 's');
    const an = m.store.state.analysis!.entries[0];
    expect(an.kind).toBe('same');
    expect(m.$('.appt__select').textContent).toContain('This local time does not exist that day under both releases.');
    expect(m.$('#details .explain__note').textContent).toBe('This local time does not exist that day under both releases.');
    expect(m.$('.appt__select .appt__phrase').textContent).toBe('No change');
    expect(m.$('#details .explain__headline').textContent).toBe('No change');
    expect(m.$('.appt__select').getAttribute('aria-label')).toContain('does not exist that day');
  });
});

describe('header', () => {
  it('is amber only when something moves', () => {
    const m = mount();
    expect(m.$('#summary').classList.contains('summary--shift')).toBe(true);
    m.store.replaceSchedule([van('f', 2026, 11, 1, 1, 30)]);
    expect(m.$('#summary').textContent).toBe('1 of 1 appointment is affected: 1 needs a check.');
    expect(m.$('#summary').classList.contains('summary--shift')).toBe(false);
    expect(m.$('.appt__select .appt__phrase').getAttribute('data-kind')).toBe('recheck');
  });

  it('names the three kinds of outcome in the live region, the table and the badge', () => {
    const m = mount();
    const an = m.store.state.analysis!;
    expect(m.$('#live-region').textContent).toContain(summarySentence(an.counts, an.total));
    const tyo = m.$$('.data-table tbody tr').find((tr) => tr.textContent!.includes('Tokyo sprint retro'))!;
    expect(tyo.lastElementChild!.textContent).toBe(OUTCOME_LABEL.elsewhere);
  });
});

describe('step 1 copy follows the schedule', () => {
  it('says sample, edited, imported and empty correctly', () => {
    const m = mount();
    const lede = () => m.$('#schedule-lede').textContent!;
    expect(lede()).toContain('A sample schedule is loaded');
    expect(m.$('#schedule-count').textContent).toBe('8 appointments loaded.');
    m.input(m.$$('.appt')[0].querySelector<HTMLInputElement>('[data-field="title"]')!, 'Renamed');
    expect(lede()).toContain('You have changed the schedule');
    expect(lede()).not.toContain('sample schedule is loaded');
    m.button('Use my own schedule').click();
    m.$<HTMLTextAreaElement>('#import-text').value = 'id,title,date,time,zone\na,One,2026-12-04,09:00,Asia/Tokyo\n';
    m.button('Check import').click();
    m.button('Replace my schedule').click();
    expect(lede()).toContain('Your imported schedule is loaded');
    m.button('Reset sample').click();
    expect(lede()).toContain('A sample schedule is loaded');
    while (m.$$('.appt').length) m.$$<HTMLButtonElement>('.appt button').find((b) => b.textContent === 'Remove')!.click();
    expect(lede()).toContain('The schedule is empty');
    expect(m.$('#schedule-count').textContent).toBe('The schedule is empty.');
  });
});

describe('remove and undo', () => {
  it('offers a keyboard-reachable Undo, announces it, restores in place with selection and focus, then goes away', () => {
    const m = mount();
    const ids = () => m.$$('.appt__select').map((b) => b.dataset.id);
    const before = ids();
    select(m, 'sea-review');
    const remove = m.$$<HTMLButtonElement>('.appt .appt__actions button').filter((b) => b.textContent === 'Remove')[3];
    expect(remove.getAttribute('aria-label')).toBe('Remove Seattle design review');
    remove.click();
    const bar = m.$('.undo');
    expect(bar.hidden).toBe(false);
    expect(bar.querySelector('.undo__text')!.textContent).toBe('Removed Seattle design review.');
    expect(bar.querySelector('button')!.tagName).toBe('BUTTON');
    expect(m.$('#live-region').textContent).toContain('Removed Seattle design review.');
    expect(ids()).not.toContain('sea-review');
    bar.querySelector('button')!.click();
    expect(ids()).toEqual(before);
    expect(m.store.state.selectedId).toBe('sea-review');
    expect((document.activeElement as HTMLElement).dataset.id).toBe('sea-review');
    expect(m.$('.undo').hidden).toBe(true);
    expect(m.$('#live-region').textContent).toContain('Restored Seattle design review.');
  });

  it('is replaced by the next removal and cleared by any other schedule change', () => {
    const m = mount();
    const removes = () => m.$$<HTMLButtonElement>('.appt .appt__actions button').filter((b) => b.textContent === 'Remove');
    removes()[0].click();
    expect(m.$('.undo__text').textContent).toBe('Removed Vancouver team standup.');
    removes()[0].click();
    expect(m.$('.undo__text').textContent).toBe('Removed Night batch job (fall-back hour).');
    m.button('Add appointment').click();
    expect(m.$('.undo').hidden).toBe(true);
    expect(m.store.state.undo).toBeNull();
  });
});

describe('excluded rows and import messages', () => {
  it('shows the reason on the row, in its name, and counts exclusions in the import message', () => {
    const m = mount();
    m.button('Use my own schedule').click();
    m.$<HTMLTextAreaElement>('#import-text').value = 'id,title,date,time,zone\na,Mars call,2026-12-04,09:00,Mars/Base\nb,Tokyo,2026-12-04,09:00,Asia/Tokyo\n';
    m.button('Check import').click();
    m.button('Replace my schedule').click();
    const sel = m.$$<HTMLButtonElement>('.appt__select')[0];
    expect(sel.disabled).toBe(true);
    expect(sel.textContent).toContain('Mars/Base is not in tz 2026a or tz 2026b.');
    expect(sel.getAttribute('aria-label')).toBe('Mars call. Excluded: Mars/Base is not in tz 2026a or tz 2026b.');
    expect(m.$('.import-status').textContent).toBe('Imported 2 appointments. 1 excluded: Mars/Base is not in tz 2026a or tz 2026b. Fix or remove it in What moves.');
    expect(m.$('#schedule-count').textContent).toBe('2 appointments loaded, 1 excluded until fixed.');
    expect(m.$('#summary').textContent).toBe('Nothing is affected.');
  });
});

describe('report agrees with the page', () => {
  it('uses the outcome names, with headline and why for every affected appointment, and keeps the old fields', () => {
    const m = mount();
    const an = m.store.state.analysis!;
    const fetch = (fmt: string) => {
      m.$<HTMLSelectElement>('#report-format').value = fmt;
      m.$<HTMLButtonElement>('#download-report').click();
      return m.downloads[m.downloads.length - 1].body;
    };
    const md = fetch('markdown');
    expect(md).toContain(`**${summarySentence(an.counts, an.total)}**`);
    expect(md).toContain(elsewhereSentence(an)!);
    expect(md).toContain('## Affected appointments');
    expect(md).toContain('## Shifts elsewhere');
    expect(md.match(/^### /gm)).toHaveLength(an.affected + an.elsewhere);
    expect(md.indexOf('## Affected appointments')).toBeLessThan(md.indexOf('### Vancouver team standup'));
    expect(md.indexOf('## Shifts elsewhere')).toBeLessThan(md.indexOf('### Tokyo sprint retro'));
    expect(md).toContain('| **Moves** | Vancouver team standup |');
    expect(md).toContain('| **Needs a check** | Night batch job (fall-back hour) |');
    expect(md).toContain('| **Shifts elsewhere** | Tokyo sprint retro |');
    expect(md).toContain('| No change | Summer offsite kickoff |');
    expect(md).not.toMatch(/Shifted|Unchanged/);
    const csv = fetch('csv');
    expect(csv).toContain('shift_minutes,shifted,outcome,headline,why');
    expect(csv).toContain('# summary');
    expect(csv).toContain(elsewhereSentence(an)!);
    expect(csv).toContain('Same moment, but it shifts on clocks in America/Vancouver');
    const json = JSON.parse(fetch('json'));
    expect(json.summary.shiftedCount).toBe(m.store.state.comparison!.shiftedCount);
    expect(json.summary.outcomes).toEqual(an.counts);
    expect(json.summary.affectedCount).toBe(3);
    expect(json.summary.elsewhereCount).toBe(4);
    expect(json.summary.outcomeSummary).toBe(summarySentence(an.counts, an.total));
    expect(json.summary.elsewhereSummary).toBe(elsewhereSentence(an));
    expect(json.entries[0].shifted).toBe(true);
    const i = json.entries.findIndex((e: { appointmentId: string }) => e.appointmentId === 'van-standup');
    expect(json.analysis[i]).toMatchObject({ outcome: 'moves', outcomeLabel: 'Moves', headline: 'Moves 1 hour earlier' });
    expect(json.analysis[i].why).toContain('disagree about America/Vancouver');
  });
});

describe('shifts elsewhere is reported separately', () => {
  it('keeps it out of the headline total and adds a quieter second sentence', () => {
    const m = mount();
    const an = m.store.state.analysis!;
    expect(m.$('#summary').textContent).toBe('3 of 8 appointments are affected: 2 move, 1 needs a check.');
    expect(m.$('#summary').classList.contains('summary--shift')).toBe(true);
    const more = m.$('#summary-elsewhere');
    expect(more.hidden).toBe(false);
    expect(more.textContent).toBe(elsewhereSentence(an));
    expect(more.textContent).toBe('4 more keep their moment but show a different local time on clocks in America/Vancouver.');
    expect(more.classList.contains('summary--shift')).toBe(false);
    expect(m.$('#live-region').textContent).toContain(more.textContent!);
  });

  it('has no second sentence when nothing shifts elsewhere', () => {
    const m = mount();
    m.store.replaceSchedule([van('f', 2026, 11, 1, 1, 30)]);
    expect(m.$('#summary-elsewhere').hidden).toBe(true);
    expect(m.$('#summary-elsewhere').textContent).toBe('');
  });

  it('says "Nothing moves." when only elsewhere effects remain, and still shows the second sentence', () => {
    const m = mount();
    m.store.replaceSchedule([
      van('summer', 2026, 7, 15, 10, 0),
      { id: 'tyo', title: 'Tokyo', zoneId: 'Asia/Tokyo', local: { year: 2026, month: 12, day: 5, hour: 10, minute: 0 } },
    ]);
    expect(m.store.state.analysis!.counts).toEqual({ moves: 0, recheck: 0, elsewhere: 1, same: 1 });
    expect(m.$('#summary').textContent).toBe('Nothing moves.');
    expect(m.$('#summary').classList.contains('summary--shift')).toBe(false);
    expect(m.$('#summary-elsewhere').textContent).toBe('1 more keeps its moment but shows a different local time on clocks in America/Vancouver.');
  });

  it('defines affected as moves plus checks', () => {
    const m = mount();
    const an = m.store.state.analysis!;
    expect(an.affected).toBe(an.counts.moves + an.counts.recheck);
    expect(an.affected + an.elsewhere + an.counts.same).toBe(an.total);
  });
});

describe('row name and badge', () => {
  it('says the outcome once in the accessible name', () => {
    const m = mount();
    const label = m.timelineButtons().find((b) => b.dataset.id === 'van-standup')!.getAttribute('aria-label')!;
    expect(label).toContain('Moves 1 hour earlier');
    expect(label).not.toContain('Moves: Moves');
    expect(label.match(/Moves/g)).toHaveLength(1);
    const lon = m.timelineButtons().find((b) => b.dataset.id === 'lon-sync')!.getAttribute('aria-label')!;
    expect(lon).toContain('Shifts elsewhere: Same moment, but it shifts on clocks in America/Vancouver');
  });

  it('says what changed in plain words on a "Needs a check" row, and keeps the times on one line', () => {
    const m = mount();
    const sel = m.timelineButtons().find((b) => b.dataset.id === 'van-fallback')!;
    expect(sel.querySelector('.appt__phrase')!.textContent).toBe('Needs a check: Same moment, but this local time no longer happens twice');
    expect(sel.querySelector('.tl-utc')!.textContent).toContain('08:30 UTC');
    const css = readFileSync(resolve(__dirname, '../src/ui/styles.css'), 'utf8');
    expect(css).toMatch(/\.tl-time \{[^}]*white-space: nowrap;/);
  });
});
