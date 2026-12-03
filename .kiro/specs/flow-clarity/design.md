# Design: Flow and clarity

## The merge decision

"03 / Your schedule" and "04 / What moves" become one workbench. Reasons: the schedule strip was a thin row of buttons between the answer and the visitor; the visitor's actions on the schedule (import, add, reset) all change the results below, so they belong in the results' header; and results should be reachable with one scroll. The anchors stay: `#step-schedule` is the workbench section, `#step-moves` is the results block inside it, and both stay in the nav. Sections are now 01 The problem, 02 What changed, 03 Your schedule and what moves (h2), 04 Take the report. The results block is an h3 "What moves" under the workbench h2. The skip links, `#demo` and the hand-off buttons still focus the first moved appointment.

The mini timeline stays in rows. It is the product's before/after view; at each width it earns its space: a track beside the text from 640 px of list width, a full-width line below the text under that. Its markers are larger and the amber gap between them is thicker.

## Structure

```
section#step-schedule.step.workbench   h2 "03 / Your schedule"
  toolbar: count loaded | Use my own schedule | Add appointment | Reset sample
  guided import panel (drop zone, paste, example table, preview, export group)
  div#step-moves.results                h3 "What moves"
    div#results-summary (tabindex -1)   verdict sentence + 4 tiles + "All"
    div.moves-grid: list pane | panel
section#step-report.step.closing        h2 "04 / <statement>", one action
```

## Pure helpers (src/core/format.ts)

- `readableLocal(local)`: "Fri 4 Dec 2026, 09:00", computed with UTC arithmetic only.
- `readableTimes(aUtc, bUtc)`: `{ a, b, datesDiffer }`, "17:00 UTC" and "16:00 UTC", each with "4 Dec" in front when and only when the two instants fall on different UTC dates; null instants read "zone absent".
- `rowPhrase(analysis)`: the analysis headline.

## Filter model

`ListFilter` is `all | moves | recheck | elsewhere | same`, equal to the outcome kinds. The combined "affected" filter is gone from the UI and the store. `filterOf(kind)` is the identity.

## Results summary (src/ui/summary.ts)

A tile is a `button[data-filter][aria-pressed]` holding a rolling count (`rollText`), a label and a meaning. Counts come from `analysis.counts`. The verdict is `summarySentence`. Colour: Moves amber, Needs a check and Shifts elsewhere cyan, No change muted; a zero tile is quieter. The legend moves into the disclosure.

## Panel

Sticky only while `panel height + top offset <= viewport height`; a class `explain--tall` switches to static. Measured after render and on disclosure toggle. The CSS has no `overflow-y` on `.explain`. The answer block is not a disclosure; the three sections are `details` with a heading inside the summary.

## Import

`Store.previewSchedule(schedule)` builds rows without touching state and returns the found, valid and skipped counts, the reasons and the normalised count. The panel parses (`importAuto`), then shows the preview; Replace calls `replaceSchedule`; Cancel clears the preview. A structural parse error is shown as before and nothing is previewed. A dropped or chosen file fills the paste box and parses.

## Nav scroll-spy

One IntersectionObserver with `rootMargin: -45% 0 -50% 0` over the five anchored sections. A section crossing that thin band is current, which works for any height. The link for the last current section in document order gets `aria-current="true"`; all others lose it.

## Correctness properties

Each is a fast-check test with at least 100 runs, tagged `// Feature: flow-clarity, Property n: ...`.

### Property 1: Tile counts and filtering
For any schedule, each tile's count equals the comparison's count for that outcome, and pressing a tile leaves exactly the rows with that outcome. _Validates: 2.1_

### Property 2: Row text equals the data
For any appointment, the row phrase equals the analysis headline and the before and after times equal `readableTimes` of the comparator's instants; the date appears in the row exactly when the two instants fall on different UTC dates. _Validates: 3.1_

### Property 3: Preview is inert
For any import text, the store state is unchanged until Replace; Cancel leaves it identical; the preview's counts equal the rows `replaceSchedule` would produce (found, skipped). _Validates: 5.2_

### Property 4: Scroll-spy marks one
For any set of sections reported as crossing the band, exactly one nav link is current when the set is not empty, and none when it is empty. _Validates: 1.1_
