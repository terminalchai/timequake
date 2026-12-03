# TimeQuake

**Will your meetings move?** Upgrading the time zone database can silently move meetings. TimeQuake is a static browser tool that shows which of your appointments land at a different moment after the IANA tz database is upgraded from **tz 2026a** to **tz 2026b**, why, and what people in other zones see.

Each appointment's local time is resolved twice, once per pinned release, by an in-repo resolver that reads only the bundled transition data. The browser's own time zone data is never used.

What it tells you, in plain words:

- **Four outcomes.** Every appointment is *Moves* (its UTC moment differs), *Needs a check* (same moment, but its local time goes from happening twice to once, or the reverse), *Shifts elsewhere* (same moment, but a clock in another zone of your schedule reads differently) or *No change*. The header counts only the first two as affected and reports the third on its own line.
- **Every zone, compared.** All 341 zones (598 names with aliases) in both packages are bundled and compared over 1900 to 2199, and the page says from the data which ones behave differently (today: one).
- **A forgiving zone picker.** Type to filter; `africa/lagos`, `Lagos` or `los angeles` resolve to the canonical name, aliases such as `US/Pacific` work, and an ambiguous name like `Pacific` offers "Did you mean" buttons. Import applies the same rules and says how many names it normalised.
- **Made for the first screen.** At 1200 px and wider the "What changed" card sits beside the verdict; the list and the explanation are above the fold after "What moves". Long schedules are shown in pages of 50.

Reference demo, verified by tests against the bundled data:

| Appointment | tz 2026a | tz 2026b | Shift |
| --- | --- | --- | --- |
| 2026-12-04 09:00, America/Vancouver | 2026-12-04T17:00Z (PST, UTC−08:00) | 2026-12-04T16:00Z (MST, UTC−07:00) | −60 min |

In the pinned 2026b wheel, `America/Vancouver` stops observing DST after 2026-11-01 and stays on UTC−07:00 (its TZif footer is `MST7`; in 2026a it is `PST8PDT,M3.2.0,M11.1.0`). TimeQuake bundles every zone in both wheels (598 names per release: 341 zones plus aliases such as `US/Pacific` or `Asia/Calcutta`) and compares them all when it starts. Over 1900 to 2199 the data shows one zone that behaves differently, `America/Vancouver`, together with its alias `Canada/Pacific`. The page computes that from the data; nothing in the code names a zone.

## Quick start

Requires Node 22 or later.

```sh
npm install
npm run dev        # http://localhost:5173
```

Open `http://localhost:5173/#demo` to land with keyboard focus on the first moved appointment. Without `#demo` the page shows the same comparison and selection, but focus stays at the top of the page.

### The three steps

The hero says what the tool does and gives the result as a sentence, for example "3 of 8 appointments are affected: 2 move, 1 needs a check.", "Nothing moves." or "Nothing is affected." A second, quieter sentence reports the appointments that shift elsewhere separately. A sticky nav links to each section and marks the one on screen.

Every valid appointment gets one **outcome** (only Moves and Needs a check count as *affected*; Shifts elsewhere is shown separately because it assumes someone in the changed zone attends), computed from the two datasets: **Moves** (its UTC moment differs), **Needs a check** (same moment, but its local time goes from happening twice to once, or the reverse), **Shifts elsewhere** (same moment, but a clock in another zone of your schedule reads differently, so it is not safe to call it unchanged), or **No change**. Amber is used only for Moves; cyan marks the other two affected kinds. In the sample, four appointments (Seattle, Whitehorse, London, Tokyo) keep their moment but read differently on a Vancouver clock, and only the summer offsite is wholly unchanged.

1. **Your schedule** (03): a sample is preloaded. **Use my own schedule** opens a guided panel: drop or choose a `.csv` or `.json` file, or paste it; a small example table shows the columns; **Check import** shows "N appointments found, M skipped" with the reasons, and **Replace my schedule** or **Cancel**. Nothing changes until Replace, then the page scrolls to the results and focus moves to the summary. **Download CSV template** is the one helper action; **Export current schedule** is a quieter group. **Add appointment** adds an open row. **Reset sample** restores the sample. The schedule actions and the results share one section, so the results sit right under the actions.
In section 02 ("What changed in tz 2026b"), a large count ("1 of 341 zones behave differently"), a lane strip per differing zone, a "Zones that differ" disclosure (the compared range, each differing zone with its first difference, a release-level description of what each release does in the year after it, and a "Show my appointments in this zone" action that filters the list), and a hand-off button to the results.
The results block ("What moves", inside 03) opens with a **results summary**: the verdict sentence and four tiles (Moves, Needs a check, Shifts elsewhere, No change) with large counts that roll when they change, a one-line meaning, and the existing colour rules (amber for moves, cyan for a check or elsewhere, always with text). The tiles are the filter (toggle buttons); **Show all** clears it. The legend is inside **How to read this**. Then one appointment list. Each row shows the title, the local date and time and zone in reading form ("Fri 4 Dec 2026, 09:00"), the outcome as a plain phrase ("Moves 1 hour earlier"), before and after as readable UTC times ("17:00 UTC", "16:00 UTC", with the date only when the two instants fall on different UTC dates) and a before/after marker track on a shared UTC axis (ring = tz 2026a, diamond = tz 2026b). Full ISO instants are in the table view, the reports and the panel's detail section. The selected row has a rail, a fill and a "Selected" tag; unaffected rows are quieter. Excluded rows say why. **Edit** and **Remove** are quiet icon-and-word buttons; Remove shows an inline "Removed <title>. Undo" notice. Selecting a row fills the explanation panel (sticky beside the list at 1024 px and wider, never with its own scrollbar; below that it opens directly under the selected row and its headline is brought into view, with a "Back to this row" button). The panel is:
   - a plain headline ("Moves 1 hour earlier", "No change", or a status sentence),
   - the answer: two large times side by side ("17:00 UTC" and "16:00 UTC") with their release labels and the shift between them ("Shifted −60 min"),
   - one sentence on what it means,
   - **Why** (open by default; the heading fits the outcome: "Why it moves", "Why the reading changes", "Why it shifts elsewhere", "What the data says"): the offsets in force and how the two releases differ, written from the two datasets. A skipped local time is described as skipped, with the jump date and both offsets,
   - **What other people see** (a disclosure): the same appointment on clocks in other zones from the schedule (zones that read differently come first),
   - **Before and after in detail** (a disclosure): Before and After cards with a dial, the full instant, the offset and how the local time reads.
   A table view of the comparison sits under the list.
3. **Take the report** (04): one statement and one action, **Download report**, with a format choice (Markdown, CSV, JSON). The report uses the same outcome names, with the affected count as its summary line and the elsewhere sentence on its own line, and adds the headline and the why-text for every affected or elsewhere appointment (a section per appointment in Markdown, "Shifts elsewhere" in its own section, `outcome`, `headline`, `why` columns in CSV, an `analysis` array in JSON; the earlier fields are kept). Disabled with a message when no valid appointment remains.

At the bottom, **How this was computed** (closed by default) lists package, source, SHA-256, and `tzdata.zi` header for each dataset.
## Commands

| Command | What it does |
| --- | --- |
| `npm test` | Runs the whole Vitest suite once; exits non-zero on any failure |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run build` | Typecheck, then `vite build` into `dist/` (static HTML, CSS, JS) |
| `npm run preview` | Serves `dist/` locally |
| `npm run data:fetch` | Downloads the pinned wheels into `vendor/tzdata/` (needs `pip`) |
| `npm run data:build` | Verifies the wheels and regenerates `src/data/tzdata.json` |

`dist/` has no server-side code and uses relative asset paths, so it can be served from any static host or subfolder. The datasets are compiled into the JS bundle.

## Datasets and regeneration

| | Dataset A | Dataset B |
| --- | --- | --- |
| IANA release | 2026a | 2026b |
| Source | Python `tzdata` 2026.1 wheel | Python `tzdata` 2026.2 wheel |
| SHA-256 | `4b1d2be7ac37ceafd7327b961aa3a54e467efbdb563a23655fbfe0d39cfc42a9` | `bbe9af844f658da81a5f95019480da3a89415801f6cc966806612cc7169bffe7` |

The wheels are committed in `vendor/tzdata/`. To regenerate the datasets:

```sh
npm run data:fetch   # optional: re-download the wheels
npm run data:build
```

`scripts/build-data.ts` checks each step and stops with a non-zero exit if one fails:

1. It computes each wheel's SHA-256 and compares it with `scripts/expected-hashes.json`. A mismatch fails with an error naming the artifact.
2. It reads the release label from `tzdata/__init__.py` (`IANA_VERSION`) and checks the `tzdata/zoneinfo/tzdata.zi` header. A label mismatch fails with an error naming both labels.
3. It parses every TZif v2+ file under `tzdata/zoneinfo/` (canonical zones and links alike): the 64-bit transition table, local time types, and the POSIX TZ footer. It also reads the `L` (link) lines of `tzdata.zi`.
4. It writes one file, `src/data/tzdata.json`: each distinct compiled zone once, and for each release the provenance, the links and a map from every name to its compiled zone. It then logs which names differ between the releases. The file is about 300 kB raw; the whole built JavaScript is about 81 kB gzipped.

To pin a different wheel, update `scripts/expected-hashes.json` with its file name, label, version, hash, and URL. `scripts/zones.json` is now only the short "common zones" group shown first in the zone picker; each must exist in both releases. Then run `npm run data:build` and `npm test`. A test rebuilds the bundle from the wheels and checks that the output matches the committed JSON byte for byte.

The 2026.2 wheel's `tzdata.zi` header reads `# version 2026b-dirty`. TimeQuake records that header verbatim and takes the release label from `IANA_VERSION = "2026b"`.

## How resolution works

- `src/core/tzif.ts` parses TZif binaries at build time.
- `src/core/model.ts` finds the offset in effect at a UTC instant. It binary-searches the explicit transitions, and for instants after the last one it evaluates the POSIX footer (`src/core/posix.ts`). The wheels ship slim TZif files: under 2026a, Vancouver's explicit table ends in 2007, so the footer is what resolves 2026 dates.
- `src/core/resolver.ts` collects the candidate offsets within ±2 days of the wall-clock time and keeps those that reproduce it:
  - one match gives `exact`.
  - two matches give `overlap`. The earlier instant is primary and the later one is also returned.
  - no match gives `gap`. TimeQuake applies the offset in effect before the transition.
- `src/core/comparator.ts` computes `shift = (B − A) / 60` minutes. An appointment counts as shifted when the shift is non-zero or the status differs between releases. In the sample, the 2026-11-01 01:30 Vancouver appointment falls in an overlap under 2026a but resolves exactly under 2026b. It is flagged even though its primary instant does not move.

## Import formats

Limits: 1000 appointments and 1 MB (1,048,576 bytes). An import that fails lists every error with its location and leaves the current schedule unchanged. Titles are always rendered as plain text.

JSON (a bare array of appointments is also accepted):

```json
{
  "appointments": [
    { "id": "van-standup", "title": "Vancouver team standup", "date": "2026-12-04", "time": "09:00", "zone": "America/Vancouver" }
  ]
}
```

CSV (RFC 4180 quoting; columns may appear in any order):

```csv
id,title,date,time,zone
van-standup,Vancouver team standup,2026-12-04,09:00,America/Vancouver
```

Field rules: `id` must be non-empty and unique. `title` must be non-empty. `date` is a real calendar date in `YYYY-MM-DD` form, with the year between 1900 and 2199. `time` is a 24-hour `HH:MM` value. `zone` is a zone or alias in tz 2026a or tz 2026b (for example `US/Pacific`); a name that is in only one release is accepted and resolves as absent on the other side. **Use my own schedule** in step 1 also exports the current valid schedule in either format.

## Tests

`npm test` runs 37 test files in worker threads and finishes in about 10 to 15 seconds (the later additions are listed below):

- **Property tests** (fast-check, at least 100 runs each, tagged `Feature: timequake, Property n`):
  - exact-resolution round-trip.
  - gap and overlap resolution over every isolated real transition in the bundled zones from 1970 to 2040.
  - comparison identity, order independence, and the shifted-flag definition.
  - JSON and CSV schedule round-trip.
  - import size limits and reporting of every malformed row.
  - JSON report round-trip.
- **Demo tests**: Vancouver resolves to 17:00Z under 2026a and 16:00Z under 2026b, and the sample comparison shows it shifted by −60 min.
- **Data_Builder tests**:
  - a hash mismatch fails with an error naming the artifact.
  - a label mismatch fails with an error naming both labels.
  - writes outside the project are refused.
  - the CLI exits non-zero on failure.
  - the datasets regenerate byte for byte.
- **Oracle cross-check**: for long-stable zones, and for a random sample of the other zones, from 2000 to 2024 (2020 for the sample), the 2026a offsets match host ICU. The host data is used only inside this test.
- **All-zones tests** (spec `.kiro/specs/all-zones-diff/`): the builder compiles every TZif file and keeps aliases equal to their targets; properties for the release diff (a zone differs if and only if its offset or abbreviation differs at some sampled instant, the first difference is the earliest, zones not reported compare identically), for the 34 earlier zones resolving as before (against a fixture of the old data), and for aliases; UI tests for the "what changed" block, the zone filter, the zone picker, alias import, the report section and the provenance counts; and time bounds for the full diff and for 1000 appointments.
- **UI tests in jsdom**:
  - inline errors are linked with `aria-describedby`.
  - imported titles render as text and never as HTML.
  - shifted rows get the amber class and a text label.
  - each timeline button's accessible name includes the title, both instants, and the shift.
  - the comparison is visible on launch, and export is disabled when no valid appointment remains.
  - schedule rows disclose their fields on demand, and the import panel opens from the toolbar and closes with Escape.
  - the live region announces the shifted count.
  - only changed rows animate, and reduced motion turns off the animation.
  - the full flow (sample, compare, inspect, edit, export JSON, parse it back) works end to end.
- **Final-polish tests** (spec `.kiro/specs/final-polish/`): header and legend structure, release-level wording, 44 px touch-target rules checked against every control of the mounted app, zone resolution properties (idempotent, never another zone's data), incremental versus full classification after random edit sequences, paging properties, empty states, metadata against the page text, and axe-core on the mounted app in seven states.
- **Accuracy-review tests** (spec `.kiro/specs/accuracy-review/`): reproductions of each review finding, plus properties for outcome counts, rule descriptions (including gaps and overlaps), `No change` only when nothing differs in any schedule zone, remove-then-undo, and report wording.
- **Guided-flow tests** (spec `.kiro/specs/guided-flow/`): property tests for `utcToLocal` and the explanation functions, wording tests for headlines (earlier, later, no change, gap, overlap, status-only), why-text checked against values read from the datasets, viewer-zone conversion, the unified list and filter, the report step, the provenance disclosure, and the first-run note.
- **Flow-clarity tests** (spec `.kiro/specs/flow-clarity/`): tile counts and tile filtering for random schedules, row phrase and readable times equal to the explain and comparator output (a date only when the UTC dates differ), the import preview leaving the store identical until Replace and its counts equal to the result, focus and live-region verdict after Replace and Reset sample, scroll-spy marking exactly one link, the panel having no inner scroll container, and axe-core with the tiles pressed, the preview shown and every panel section open.
- **Design checks**:
  - the CSS color tokens meet WCAG 2.2 AA contrast.
  - animations last 300 ms or less, and only animations exist (no transitions).
- **Build smoke test**: `vite build` emits static HTML, CSS, and JS that contain both datasets.

A Kiro hook (`.kiro/hooks/run-tests.kiro.hook`) runs `npm run test` when source, script, data, or test files are saved.

## Accessibility and design

- Cool ink surfaces with a pale mint accent for selection, focus, and primary actions. Amber appears only on shifted indicators and always comes with text. Headings use a system serif stack; data uses monospace.
- Times, offsets, and shifts use tabular numerals in monospace.
- Every input and select uses a native control with a `<label>` and a visible focus ring. The page includes a skip link and a polite live region that announces results.
- The before and after markers differ in shape (ring vs. diamond) as well as color, and forced-colors mode is supported.
- The page is a short story: a sticky nav with a scroll progress bar; a hero whose SVG instrument draws a calm trace and a quake, with the "after" marker slipping from the "before" marker by the shift of the first moved appointment (redrawn when the schedule changes); a facts marquee; "01 / The problem" on paper with a word-by-word reveal; "02 / What changed" with a count-up and a lane strip per differing zone (old rules and new rules over the year after the first difference, scroll-driven with CSS `animation-timeline` where supported and a scroll listener otherwise); then the tool (03 your schedule and what moves, 04 take the report). Every number and name in the story comes from the release diff and the comparison.
- Motion rules: entrances last 400 to 700 ms, hover and press about 200 ms; only transform, opacity and stroke-dashoffset animate; scrolling is native; there is no animation library (`src/ui/motion.ts` is about 250 lines). Content is visible by default, and the hidden start state is applied by script only when IntersectionObserver exists and reduced motion is off. Under `prefers-reduced-motion` everything is static and visible. "Pause motion" (next to the marquee) stops all motion without an OS setting, and the marquee also pauses on hover and focus.
- Fonts: Bricolage Grotesque (display) and Hanken Grotesk (body), latin subsets, `font-display: swap`, self-hosted from `@fontsource-variable` 5.3.0 (76 kB together). See Fonts below.
- The page sits in a centred container of at most 1280 px. At 1024 px and wider, the appointment list and the sticky explanation panel sit side by side.
- At 767 px and below every interactive control is at least 44 px tall. Below that the panel follows the list. On narrow screens rows stack and every other axis label is hidden.

## Fonts

The page bundles two variable fonts from the Fontsource packages (dev dependencies; only the latin weight files are copied into `src/assets/fonts/`):

| Font | Role | Licence | Notice |
| --- | --- | --- | --- |
| Bricolage Grotesque 5.3.0 | headings and large numbers | SIL Open Font License 1.1 | `src/assets/fonts/LICENSE-bricolage-grotesque.txt` |
| Hanken Grotesk 5.3.0 | body text | SIL Open Font License 1.1 | `src/assets/fonts/LICENSE-hanken-grotesk.txt` |

## Known limitations

- The "what changed" comparison covers 1900 to 2199, the dates the editor accepts. Differences before 1900 (for example local mean time) are not reported.
- Only two releases are pinned, 2026a and 2026b. Comparing other releases means editing the pinned config and the loader.
- Precision is one minute for input. Resolution is exact to the second, which matters only for pre-1900 LMT offsets, and those are outside the accepted 1900–2199 year range.
- No recurring events. Each appointment is a single wall-clock time.
- The demo result depends on the bundled 2026b data. Tests check it against the generated JSON; the app does not hardcode it.
- Layout was measured with a probe page in headless Edge (positions, container, overflow and control heights at 1920, 1440, 1024, 768, 390 and 375 px) and reviewed in screenshots; earlier checks used 1440, 768, and 390 px (390 px through an iframe, because headless Edge enforces a minimum window width). No screen-reader session was recorded.

## Project layout

```
index.html                 app shell
src/core/                  pure logic: tzif, convert, explain, analysis, posix, model, resolver, comparator, validate, csv, importer, serializer, report, format, zones, diff, bundle
src/data/                  generated datasets + loader
src/ui/                    store, appointment-list, details-panel, panels, app, styles.css, motion, hero, lanes, story, changes
src/assets/fonts/          bundled fonts and their licences
scripts/build-data.ts      Data_Builder (+ expected-hashes.json, zones.json = common zones)
vendor/tzdata/             pinned wheels
test/                      Vitest + fast-check + jsdom
.kiro/                     specs, steering, hooks
```

Build and setup scripts write only inside the project directory, apart from npm and pip caches.

## License

The TimeQuake code is MIT licensed (see `LICENSE`). The bundled fonts are under the SIL OFL 1.1 (see Fonts). The time zone data comes from the IANA tz database, which is in the public domain, as redistributed by the Python `tzdata` package (Apache-2.0). See `LICENSE` for details.
