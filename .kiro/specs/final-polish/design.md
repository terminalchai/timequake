# Design Document

Requirement numbers refer to `requirements.md` in this folder.

## Layout (1, 2)

- `.masthead` becomes a two-column grid at 1200 px and wider (`main` column and `aside` column); the "What changed" card is mounted into the aside, not into step 2. Below 1200 px the aside follows the main column. The card's `<details>` is open by default only at 1200 px and wider (and only when 3 or fewer zones differ); a media-query listener applies the default until the user toggles it.
- `--page` becomes 1280 px, and the header and steps share that container.
- The legend strip is one flex row above the filter bar: the existing ring and diamond items plus an amber swatch with "Moves" and a cyan swatch with "Needs a check or shifts elsewhere". The full sentences move into a `<details class="howto">` with a "Got it" button.
- A Probe page (`dist/probe.html`, written by hand into the built output only while measuring, never shipped or committed) loads the app in an iframe of a given size, scrolls to `#step-moves`, and writes element rectangles into the DOM, which is read with `--dump-dom`. It measures: filter, first two rows and headline against the viewport; control heights at 375 px; container left and width at 1440 and 1920 px; overflow at every width.

## Release-level text (3)

`describeZone` in `src/core/diff.ts` builds the text from `typeChangeInstants` over `[first, first + DIFF_HORIZON_DAYS * 86400]` for each release: the distinct (offset, abbreviation) pairs in force, in order, and whether the offset changes. Text: "From D (UTC), the releases disagree about Z. In the year that follows, tz A switches between X and Y; tz B stays on W for the whole year." `horizonWords(days)` turns the constant into "year", "2 years" or "N days"; `WHY_HORIZON_DAYS` in `explain.ts` uses the same helper.

## Touch targets (4)

One block at the end of `styles.css`, inside `@media (max-width: 767px)`, sets `min-height: 44px` for `.btn`, `.btn--small`, `.seg .btn`, `.steps a`, `.input`, `.file`, `summary`, `.appt__actions .btn`, `.explain__back`, and so on. The test parses that block and checks every control of the mounted app against it.

## Zone resolution (5)

`resolveZone(text, names)` in `src/core/zones.ts` returns `{ kind: 'exact' | 'normalised' | 'candidates' | 'unknown', zone?, candidates? }`. Steps: exact; case- and space-insensitive full match; unique last-segment match; several last-segment matches become candidates. The store applies it when a zone field changes and when a schedule is replaced (counting normalised names). The list rewrites the input to the canonical name on `change`, and shows "Did you mean" buttons for candidates.

## Speed (6)

`analyze` takes an optional cache. The elsewhere check only looks at schedule zones whose compiled data differs between the releases. An entry's result is cached under a key made of its comparison data and the ordered list of such zones, so an edit recomputes the edited entry (and every entry only if the list of such zones changed). The store keeps the cache and prunes it to the keys used by the latest run.

## Edge states and paging (7)

The list computes the set of rows to show, then renders only the current Page, creating each row's DOM when it first appears. The table is built only while open above 100 rows. A zero-match message has a button back to All. `replaceSchedule` selects a default row.

## Test health (9)

The suite ran in a forks pool, one child process per test file. Starting and stopping node processes took 0.6 to 12 s on this machine, so workers exceeded the teardown timeout. The pool is now `threads`.

## Correctness properties

Each is a fast-check test with at least 100 runs, tagged `// Feature: final-polish, Property n: ...`.

### Property 1: Zone normalisation is idempotent and safe
For any valid name and any case or space mangling of it, `resolveZone` returns that name (or a candidates list that includes it); `resolveZone` of a resolved zone is exact; a resolved zone never has different data from a name it was typed from. _Validates: 5.1, 5.2, 5.5_

### Property 2: Incremental and full classification agree
After any random sequence of edits, additions, removals, undo and replacements, the store's analysis equals a fresh analysis of the same schedule. _Validates: 6.2_

### Property 3: Paging shows every row once
For any number of rows and any page, the Pages together show each visible row exactly once, and the count text matches. _Validates: 7.5_

### Property 4: Release descriptions never mention an appointment
For random pairs of a real zone and a mutated copy, any description contains none of "at this time", "your appointment", or the horizon literal, and names both releases. _Validates: 3.1, 3.3_

## Other tests

Layout structure (header columns, card location, legend strip, "How to read this"), touch-target CSS, the picker (case, last segment, candidates, import message), edge states, axe in three states, metadata against the page text, timing of a 1000-row edit, and a configuration check for the pool.
