// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { mount } from './helpers/mount';
import { appointmentArb, insideChange, mixedSchedule } from './helpers/arbitraries';
import { datasetA, datasetB, getZone } from '../src/data/loader';
import { compare } from '../src/core/comparator';
import { offsetAt } from '../src/core/model';
import { whyItMoves } from '../src/core/explain';
import { analyze, OUTCOME_LABEL, summarySentence } from '../src/core/analysis';
import { toReport } from '../src/core/report';
import { Store } from '../src/ui/store';

const prov = { a: datasetA.provenance, b: datasetB.provenance };

describe('accuracy-review properties', () => {
  // Feature: accuracy-review, Property 1: Counts agree
  it('Property 1: header, filter, badges and table agree with the per-kind counts and sum to the total', () => {
    const m = mount();
    fc.assert(
      fc.property(mixedSchedule, (schedule) => {
        m.store.replaceSchedule(schedule);
        const an = m.store.state.analysis!;
        const c = m.store.state.comparison!;
        expect(an.counts.moves + an.counts.recheck + an.counts.elsewhere + an.counts.same).toBe(c.totalCount);
        expect(c.totalCount).toBe(schedule.length);
        expect(m.$('#summary').textContent).toBe(summarySentence(an.counts, c.totalCount));
        expect(an.affected).toBe(an.counts.moves + an.counts.recheck);
        expect(an.affected + an.elsewhere + an.counts.same).toBe(c.totalCount);
        expect(m.$('#summary-elsewhere').hidden).toBe(an.elsewhere === 0);
        for (const kind of ['moves', 'recheck', 'elsewhere', 'same'] as const) {
          expect(m.$(`[data-filter="${kind}"] .tile__n`).textContent).toBe(String(an.counts[kind]));
        }
        const phrases = m.$$('.appt__select .appt__phrase').map((b) => b.getAttribute('data-kind'));
        for (const kind of ['moves', 'recheck', 'elsewhere', 'same'] as const) expect(phrases.filter((k) => k === kind).length).toBe(an.counts[kind]);
        const cells = m.$$('.data-table tbody tr').map((tr) => tr.lastElementChild!.textContent);
        for (const kind of ['moves', 'recheck', 'elsewhere', 'same'] as const) {
          expect(cells.filter((t) => t === OUTCOME_LABEL[kind]).length).toBe(an.counts[kind]);
        }
      }),
      { numRuns: 100 },
    );
  });

  // Feature: accuracy-review, Property 2: Rule description is consistent
  it('Property 2: the stated offset is the one in force (or the time is skipped) and the next change differs from it', () => {
    const arb = fc.oneof(appointmentArb, insideChange('gap'), insideChange('overlap'));
    fc.assert(
      fc.property(arb, (appt) => {
        const [e] = compare([appt], datasetA, datasetB).entries;
        const why = whyItMoves(datasetA, datasetB, e);
        for (const [rule, ds, p, line] of [[why.a!, datasetA, e.a, why.lines.a], [why.b!, datasetB, e.b, why.lines.b]] as const) {
          const inForce = offsetAt(getZone(ds, e.zoneId), p.utcSeconds!).offset;
          if (p.status === 'gap') {
            expect(rule.skipped).toBe(true);
            expect(line).toContain('skipped');
            if (rule.next) expect(offsetAt(getZone(ds, e.zoneId), rule.next.at - 1).offset).toBe(rule.offsetSeconds);
          } else {
            expect(rule.skipped).toBe(false);
            expect(rule.offsetSeconds).toBe(inForce);
          }
          if (rule.next) expect(rule.next.toOffsetSeconds).not.toBe(rule.offsetSeconds);
        }
        if (why.sentence && (why.a!.skipped || why.b!.skipped)) expect(why.sentence).toContain('skips this local time');
      }),
      { numRuns: 400 },
    );
  });

  // Feature: accuracy-review, Property 3: No change means nothing differs anywhere
  it('Property 3: "same" exactly when moment, status and every schedule-zone reading are identical', () => {
    fc.assert(
      fc.property(mixedSchedule, (schedule) => {
        const c = compare(schedule, datasetA, datasetB);
        const an = analyze(c, datasetA, datasetB);
        const zones = [...new Set(c.entries.map((e) => e.zoneId))];
        c.entries.forEach((e, i) => {
          const identical =
            e.a.utcSeconds === e.b.utcSeconds &&
            e.a.status === e.b.status &&
            zones.every((z) => offsetAt(getZone(datasetA, z), e.a.utcSeconds!).offset === offsetAt(getZone(datasetB, z), e.b.utcSeconds!).offset || z === e.zoneId);
          expect(an.entries[i].kind === 'same').toBe(identical);
          // The own zone never counts as "elsewhere".
          expect(an.entries[i].elsewhere).not.toContain(e.zoneId);
        });
      }),
      { numRuns: 200 },
    );
  });

  // Feature: accuracy-review, Property 4: Remove then undo is the identity
  it('Property 4: removing a row and undoing returns the same rows in the same order, with the selection', () => {
    fc.assert(
      fc.property(mixedSchedule, fc.nat(), fc.boolean(), (schedule, pick, selectIt) => {
        const store = new Store(datasetA, datasetB, schedule);
        store.runComparison();
        const row = store.state.rows[pick % store.state.rows.length];
        if (selectIt) store.select(row.fields.id);
        const before = JSON.stringify(store.state.rows.map((r) => r.fields));
        const selected = store.state.selectedId;
        store.removeRow(row.key);
        expect(store.state.rows).toHaveLength(schedule.length - 1);
        expect(store.state.undo).not.toBeNull();
        store.undoRemove();
        expect(JSON.stringify(store.state.rows.map((r) => r.fields))).toBe(before);
        expect(store.state.selectedId).toBe(selected);
        expect(store.state.undo).toBeNull();
        expect(store.validSchedule()).toEqual(schedule);
      }),
      { numRuns: 150 },
    );
  });

  // Feature: accuracy-review, Property 5: Report and page use the same outcome names
  it('Property 5: every report format carries the outcome name of every entry, with matching JSON analysis', () => {
    fc.assert(
      fc.property(mixedSchedule, (schedule) => {
        const c = compare(schedule, datasetA, datasetB);
        const an = analyze(c, datasetA, datasetB);
        const at = '2026-01-15T12:00:00.000Z';
        const md = toReport(c, prov, at, 'markdown', an).body;
        const csv = toReport(c, prov, at, 'csv', an).body;
        const json = JSON.parse(toReport(c, prov, at, 'json', an).body);
        const mdRows = md.split('\n').filter((l) => /^\| (\*\*[A-Za-z ]+\*\*|No change) \|/.test(l));
        expect(mdRows).toHaveLength(c.entries.length);
        an.entries.forEach((a, i) => {
          expect(mdRows[i].startsWith(a.kind === 'same' ? '| No change |' : `| **${a.label}** |`)).toBe(true);
          expect(json.analysis[i].outcome).toBe(a.kind);
          expect(json.analysis[i].outcomeLabel).toBe(a.label);
          expect(csv).toContain(a.label);
          if (a.kind !== 'same') expect(md).toContain(a.headline);
        });
        expect(json.summary.outcomes).toEqual(an.counts);
        expect(json.entries).toEqual(JSON.parse(JSON.stringify(c.entries)));
      }),
      { numRuns: 100 },
    );
  });
});
