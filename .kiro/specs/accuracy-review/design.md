# Design Document

Requirement numbers refer to `requirements.md` in this folder.

## Core changes

- `src/core/analysis.ts` (new): `OutcomeKind`, `OUTCOME_LABEL`, `analyze(comparison, dsA, dsB): Analysis`, `summarySentence(counts, total)` (counts Moves and Needs a check only) and `elsewhereSentence(analysis)` (the second sentence, or null). `Analysis` has `affected` (moves + checks), `elsewhere` and `elsewhereZones`. For each entry it computes the Outcome, the elsewhere zones, the headline, the consequence, a neutral status note, the why description (own zone) and the why descriptions for the elsewhere zones. Counts per kind and the total are derived once.
- `src/core/explain.ts`: `headline` and `consequence` take the elsewhere zones and release labels; `ReleaseRule` gains `skipped`; `whyItMoves` is built on `whyForZone(dsA, dsB, zoneId, a, b)` so other zones can be described with the same code; `Why` gains per-release `lines`; `statusNote`; `listZones`.
- The rule for a skipped time: the resolver applies the offset from before the jump, which is not the offset in force at the resolved instant. `ruleFor` finds the jump (the last offset change at or before that instant whose old offset is the applied one and whose new offset is larger) and uses it as the "next change". The text says the time is skipped.
- Divergence date: computed only when `offsetAt` differs between the two models at the first release's resolved instant, and neither side is skipped.
- `src/core/validate.ts`: the zone message becomes "<zone> is not in the bundled zone list."
- `src/core/report.ts`: `toReport(comparison, provenance, generatedAt, format, analysis)`; the summary line counts only affected appointments, the elsewhere sentence follows on its own line, and Shifts elsewhere has its own Markdown section. JSON keeps `entries` (so `parseJsonReport` still round-trips) and adds `analysis` and `summary.outcomes`. CSV appends `outcome`, `headline`, `why`. Markdown uses outcome names and adds an "Affected appointments" section.

## Store changes

- `State` gains `analysis`, `source` (`sample | imported | edited | empty`), `undo`, `revision`, and `filter` becomes `all | affected | same`.
- `replaceSchedule(schedule, source)`, `removeRow` (records the removed fields and index), `undoRemove()`. Every mutation other than a removal clears `undo`. `revision` increases on every mutation so the import panel can clear its stale message.

## UI changes

- `appointment-list.ts`: filter All / Affected / Shifts elsewhere / No change from the analysis (`filterOf` maps kinds to filters), badge from the outcome (amber only for Moves), a muted note slot (status note, or the first error of an excluded row), the undo notice above the list.
- `details-panel.ts`: headline, consequence, optional neutral note, Why with the heading for the outcome, per-release lines, per-zone sentences for Shifts elsewhere, viewers with differing zones first.
- `app.ts`: header sentence from `summarySentence` and the quieter `#summary-elsewhere` from `elsewhereSentence`, step 1 copy by `source`, live region announcements for removal and undo.
- `panels.ts`: import result message with the excluded count and cleared on the next revision; the report call passes the analysis.

## Correctness properties

Each is a fast-check test with at least 100 runs, tagged `// Feature: accuracy-review, Property n: ...`.

### Property 1: Counts agree
For any schedule, the header counts, the filter counts, the row badges and the table cells equal the per-kind counts of `analyze`; `affected` = moves + checks; and affected + elsewhere + no change = number of valid appointments. The second header sentence is visible exactly when `elsewhere` > 0. _Validates: 1.3_ (`test/accuracy.property.test.ts`, DOM)

### Property 2: Rule description is consistent
For any appointment (including ones placed inside real gaps and overlaps): if a release rule has a next change, its new offset differs from the stated current offset; the stated current offset equals `offsetAt` at the resolved instant unless the status is gap, in which case the rule is `skipped` and the text contains "skips this local time". _Validates: 3.1, 3.2, 3.3_ (`test/accuracy.property.test.ts`)

### Property 3: No change means nothing differs anywhere
For any schedule, an entry has the outcome No change if and only if its moments are equal, its statuses are equal, and for every other Schedule zone the offset in force at that moment is equal under the two releases. _Validates: 1.1, 2.1_

### Property 4: Remove then undo is the identity
For any schedule and any row, removing the row and undoing returns the same rows, fields and order. _Validates: 6.4_

### Property 5: Report and page use the same outcome names
For any schedule, every report format contains the outcome label of every entry, and the JSON `analysis` array has one item per entry whose `outcome` equals the analysis kind. _Validates: 8.1, 8.2_

## Testing strategy

- Reproduction first: `test/accuracy-review.test.ts` contains one failing-before-fix test per item, written against the page text and the then-current core API, and run before any fix.
- Unit tests assert against values read from the datasets, as the demo test does.
- Existing tests are updated only where behaviour changed on purpose (header sentence, filter names, badge words, report words, zone message).
- Headless screenshots at 1440, 1024 x 768 and a 390 px iframe.
