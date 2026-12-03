# Design Document

## Overview

The rework changes `src/ui/` and adds two pure modules to `src/core/`. The Store, Comparator, Resolver, Importer, report code, datasets, and CSP stay. Requirement numbers refer to `requirements.md` in this folder.

## Architecture

### Layering

- `src/core/convert.ts` (new): `utcToLocal(model, utcSeconds)`. Uses `offsetAt` and `toWallClock`. No host zone data.
- `src/core/explain.ts` (new): `formatDuration`, `statusPlain`, `headline`, `consequence`, `verdictSentence`, `whyItMoves`, `viewerViews`. Pure; takes `Dataset` objects and `ComparisonEntry` values.
- `src/core/serializer.ts`: adds `csvTemplate()`.
- `src/ui/store.ts`: `onlyShifted` becomes `filter: 'all' | 'moves' | 'same'` with `setFilter`.
- `src/ui/appointment-list.ts` (new, replaces `timeline.ts` and `schedule-editor.ts`): the merged list, filter, table view.
- `src/ui/details-panel.ts`: rewritten as the Explanation_Panel.
- `src/ui/panels.ts`: import panel with CSV template, report step, "How this was computed".
- `src/ui/app.ts`: header, step indicator, three step sections, first-run note, focus helpers.

### Page structure

```
header  brand + release pair, h1, plain lede, verdict sentence, step indicator (nav)
main
  section#step-schedule   1 Your schedule: loaded-sample sentence, actions, import panel
  section#step-moves      2 What moves: how-to-read note, then
      .moves-grid  [ Appointment_List (filter, rows, table disclosure) | Explanation_Panel (sticky >= 1024px) ]
  section#step-report     3 Take the report
footer  one sentence + <details> "How this was computed"
```

### Row

`li.appt` (positioned) holds `.appt__line` with `button.appt__select` and `.appt__actions`, then the hidden `.appt__fields`. The select button's children are laid out with CSS grid areas (title, sub, badge, track, utc), so the same markup serves a three-column wide layout and a stacked layout under a 640 px container query. `.appt__actions` holds the compact "Edit" (`.appt__toggle`) and "Remove" buttons, absolutely placed at the top right of the row; at 767 px and below they are at least 40 px. The track code from the old timeline is reused. The axis is rebuilt from the rows that the filter shows.

### Explanation panel data flow

The panel (a size container: the cards are two columns above 21 rem) reads the selected, in the order headline, consequence, why, other zones, then the Before and After cards. It reads the selected `ComparisonEntry` from `store.state.comparison`, then calls `headline`, `consequence`, `statusPlain`, `whyItMoves(datasetA, datasetB, entry)`, and `viewerViews(datasetA, datasetB, entry, zoneIdsInSchedule)`. The panel contains no zone-specific strings.

### whyItMoves

For each release it takes the offset and abbreviation from the entry and looks up the first offset change within 730 days after the appointment instant (`offsetChangesBetween`). If the offsets, or the next change, differ between releases, it builds a sentence: a lead ("From D (UTC), tz A and tz B disagree about Z.", where D is the start of the run of disagreement found by walking back through the union of offset changes over three years; or a lead for "agree now, differ afterwards"), then one clause per release: "is on OFFSET (ABBR) at this time and switches to OFFSET (ABBR) on DATE" or "is on OFFSET (ABBR) and holds that single offset, with no offset change in the next 2 years". Otherwise `sentence` is null and the UI shows only the offsets.

### Focus management

`app.ts` places the single `#details` element: in `.moves-grid` when the viewport is 1024 px or wider (`matchMedia`, injectable as the `wide` option; wide when unavailable), otherwise appended to the selected Row's `li` (after its fields). It re-places on every store change and on the media query's `change` event, falls back to the grid when the selected Row is hidden, and calls `window.scrollBy` so the selected Row does not jump. The panel's "Back to this row" button focuses the selected Row's selection button and is `display: none` at 1024 px and wider. Selecting a Row never moves focus on its own, except `#demo` and "Add appointment" (focus goes to the new Row's title field).

### First-run note

A closure variable in `mountApp` holds the dismissed flag. No storage API is used.

## Correctness Properties

Each property is a fast-check test with at least 100 runs, tagged `// Feature: guided-flow, Property n: ...`.

### Property 1: UTC_To_Local inverts exact and overlap resolution

For any dataset, zone and local time, if `resolve` returns `exact` or `overlap`, `utcToLocal(model, utcSeconds).local` equals the input local time; for overlap the same holds for `altUtcSeconds`. _Validates: 6.4_ Test: `test/convert.property.test.ts`.

### Property 2: Every instant maps to a local time that resolves back to it

For any minute-aligned instant between 1970 and 2040 in a bundled zone, `resolve(model, utcToLocal(model, u).local)` is not a gap and its `utcSeconds` or `altUtcSeconds` equals `u`. _Validates: 6.4_ Test: `test/convert.property.test.ts`.

### Property 3: Durations round-trip

For any integer number of minutes from 1 to 5000, parsing the text from `formatDuration` back to minutes returns the same number. _Validates: 4.2_ Test: `test/explain.property.test.ts`.

### Property 4: Headline direction and size follow the shift

For any Comparison entry produced by `compare` over a random schedule: if the shift is non-zero, the headline starts with "Moves", contains "earlier" iff the shift is negative, and its duration equals the absolute shift; if the shift is zero and statuses are equal, the headline is "No change"; otherwise it starts with "Same moment". _Validates: 4.2_ Test: `test/explain.property.test.ts`.

### Property 5: Viewer views agree with the resolver

For any entry and candidate zone list, the result has at most three zones, none repeated, none equal to the appointment's zone; and for each view `resolve(modelA(zone), before.local)` has `utcSeconds` or `altUtcSeconds` equal to the entry's before instant, and likewise with Dataset_B for after. _Validates: 6.1, 6.2_ Test: `test/explain.property.test.ts`.

### Property 6: Why text is derived from the datasets

For any entry: the returned `a` and `b` offsets equal the entry's offsets; each `next` is a real offset change (`offsetAt` differs on either side of `at`) later than the instant and within 730 days; the sentence is null exactly when the offsets and next changes agree; and a non-null sentence contains the formatted offset of each release. _Validates: 5.1, 5.2, 5.3_ Test: `test/explain.property.test.ts`.

### Property 7: Filter and counts partition the list

For any schedule, the Moves count plus the No change count equals the number of valid Rows, and each filter shows exactly the Rows with the matching verdict (plus open or invalid Rows). _Validates: 3.5, 3.6_ Test: `test/list.property.test.ts` (jsdom).

## Error Handling

- A zone missing from one release: headline "Cannot compare", `whyItMoves` returns null sentence, `viewerViews` returns an empty list.
- Invalid rows stay in the list, excluded from the Comparison, with inline errors.
- A failed import leaves the schedule unchanged, as before.

## Testing Strategy

- Unit and property tests for the two core modules (above).
- DOM tests (`// @vitest-environment jsdom`, `test/helpers/mount.ts`): unified list and filter, selection, headline wording for earlier, later, no change, gap, overlap, why text compared with values read from the datasets, viewer conversions, report step, provenance disclosure, first-run note, step indicator, focus controls.
- Existing tests are updated where behaviour intentionally changed (verdict sentence, merged list, report controls, provenance location).
- `test/contrast.test.ts` gains the new colour pairs.
- Headless screenshots at 1440, 768 and 390 px when a local browser exists.
