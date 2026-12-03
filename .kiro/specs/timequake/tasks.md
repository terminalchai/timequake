# Implementation Plan: TimeQuake

## Overview

TimeQuake is built in TypeScript (Vite + Vitest + fast-check), in the order the design layers depend on each other. First come pinned data and its verification (the Data_Builder, the TZif parser, and the generated datasets). Next come the pure core: the transition model and Resolver, then the Comparator, Importer/Serializer, and Report_Exporter. The DOM UI is built on that core and wired together in the app shell. The Kiro artifacts, README, Usage_Log, and production build verification come last.

The workspace root (`d:\Proj_Hackthon\kiroween_hackathon`) is the project root, which the design calls `timequake/`. All core tests are required. Property tests use fast-check with `{ numRuns: 100 }` or more. Each property test carries the tag `// Feature: timequake, Property {n}: {property text}`.

## Tasks

- [x] 1. Scaffold the project and shared types
  - Create `package.json` with scripts `dev`, `build` (`vite build`), `preview`, `test` (`vitest run`), `data:fetch` (`pip download tzdata==2026.1 tzdata==2026.2 --no-deps -d vendor/tzdata`), and `data:build` (runs `scripts/build-data.ts` via `tsx`)
  - Add dev dependencies: `typescript`, `vite`, `vitest`, `fast-check`, `jsdom`, `tsx`, `@types/node`, plus a small zip reader (for example `fflate`) for reading wheels at build time
  - Create `tsconfig.json`, `vite.config.ts` (static output to `dist/`), `vitest.config.ts` (node environment by default, jsdom opt-in per UI test file), `.gitignore` (`node_modules`, `dist`, optionally `vendor/tzdata`)
  - Create a minimal `index.html` and `src/main.ts` placeholder
  - Create `src/core/types.ts` with `LocalTime`, `Appointment`, `Schedule`, `Provenance`, `Transition`, `PosixTz`, `PosixRule`, `ZoneModel`, `Dataset`, `ResolutionStatus`, and `Resolution` as defined in the design
  - _Requirements: 10.1, 10.4, 11.6_

- [x] 2. Pin and verify the tz datasets
  - [x] 2.1 Implement the TZif parser in `src/core/tzif.ts`
    - Parse TZif v2/v3 binaries: skip the v1 block, read the 64-bit data block, and build the `transitions` list (`at`, `offsetMin`, `isDst`, `abbr`) and the initial offset
    - Extract the POSIX TZ footer string and parse it into `PosixTz`, supporting `Mm.w.d`, `Jn`, and `n` rule forms with optional `/time` (including negative and extended hours)
    - _Requirements: 1.1, 1.7_

  - [x] 2.2 Write unit tests for the TZif parser
    - `test/tzif.test.ts`: parse a small fixture TZif (and footer strings such as `PST8PDT,M3.2.0,M11.1.0` and `MST7`), then assert the transitions, the offsets, and the parsed footer
    - _Requirements: 1.1, 1.7_

  - [x] 2.3 Implement the Data_Builder in `scripts/build-data.ts`
    - Export a `buildDatasets(options)` function and a CLI entry that maps a `DataBuilderError` to a non-zero exit code
    - Read each wheel from `vendor/tzdata/`, compute its SHA-256, and compare it with `scripts/expected-hashes.json`. On a mismatch, fail with a message that names the artifact
    - Read the tz release label from the wheel (the `tzdata/zoneinfo/tzdata.zi` version line). Compare it with the expected label (`2026a` / `2026b`). On a mismatch, fail with a message that names both labels
    - Parse the TZif for each zone in a curated list in `scripts/zones.json` (it must include `America/Vancouver` and every zone used by the sample Schedule). Write `src/data/dataset-<label>.json` with `zones` and `provenance` (`release`, `sourcePackage`, `sourceVersion`, `sourceUrl`, `sha256`)
    - Write only inside the project directory
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 11.6_

  - [x] 2.4 Fetch the pinned wheels and generate the bundled datasets
    - Run `npm run data:fetch`. Record the real SHA-256 values and the expected labels in `scripts/expected-hashes.json`. Run `npm run data:build` to produce `src/data/dataset-2026a.json` and `src/data/dataset-2026b.json`
    - Confirm that the generated datasets report releases `2026a` and `2026b` respectively
    - _Requirements: 1.1, 1.4_

  - [x] 2.5 Write Data_Builder tests
    - `test/build-data.test.ts`: use fixture wheels (small zips created in the test temp dir inside the project) with a wrong hash and with a wrong label. Assert that `buildDatasets` fails with messages naming the artifact or naming both labels, and that the CLI exits non-zero
    - _Requirements: 1.2, 1.3, 1.5_

- [x] 3. Implement the transition model and Resolver
  - [x] 3.1 Implement the runtime transition model in `src/core/model.ts`
    - `offsetForInstant(model, utcSeconds)`: binary-search the transitions. Before the first transition, use `initialOffsetMin`. At or past the last transition, evaluate the POSIX footer rule for that year
    - Export helpers for listing the transition instants (explicit and footer-derived) near a given time, which the Resolver uses to find candidate offsets
    - Never use `Intl` or the host `Date` zone data. Use only UTC arithmetic (`Date.UTC` is allowed)
    - _Requirements: 1.7_

  - [x] 3.2 Implement the dataset loader in `src/data/loader.ts`
    - Import both generated JSON datasets as typed `Dataset` values and export `datasetA` and `datasetB`
    - Export `ZoneAbsentError(zoneId, datasetLabel)`, a `getZone(dataset, zoneId)` function that throws it, and `sharedZoneIds(a, b)`, which returns the sorted intersection of zone ids
    - _Requirements: 2.4, 3.3_

  - [x] 3.3 Implement the Resolver in `src/core/resolver.ts`
    - `resolve(model, local)`: compute the pseudo-UTC seconds and the candidate offsets around that point, then classify the result as `exact`, `gap` (use the offset before the transition), or `overlap` (the earlier instant is primary, `altUtcSeconds` is the later one)
    - Export `toWallClock(utcSeconds, offsetMin)`, which returns a `LocalTime`, for display and for the round-trip property
    - _Requirements: 2.1, 2.2, 2.3, 1.7_

  - [x] 3.4 Write the property test for exact-resolution round-trip
    - `test/resolver-exact.property.test.ts`, using zones and LocalTimes generated from the bundled datasets
    - **Property 1: Exact-resolution round-trip**
    - **Validates: Requirements 2.1, 2.5**

  - [x] 3.5 Write the property test for gap resolution
    - `test/resolver-gap.property.test.ts`, which generates LocalTimes inside real forward transitions of the bundled zones
    - **Property 2: Gap resolution uses the pre-transition offset**
    - **Validates: Requirements 2.2**

  - [x] 3.6 Write the property test for overlap resolution
    - `test/resolver-overlap.property.test.ts`, which generates LocalTimes inside real backward transitions of the bundled zones
    - **Property 3: Overlap resolution returns the earlier instant as primary**
    - **Validates: Requirements 2.3**

  - [x] 3.7 Write the demo and zone-absent Resolver tests
    - `test/resolver.test.ts`: resolve 2026-12-04 09:00 `America/Vancouver` against the bundled datasets. Assert `2026-12-04T17:00Z` under Dataset_A and `2026-12-04T16:00Z` under Dataset_B
    - Assert that `getZone` with an unknown zone throws `ZoneAbsentError` carrying the zone id and the release label
    - _Requirements: 2.4, 2.6_

- [x] 4. Checkpoint: data and Resolver
  - Ensure all tests pass, ask the user if questions arise.

- [x] 5. Implement the Comparator, import, and export
  - [x] 5.1 Implement the Comparator in `src/core/comparator.ts`
    - `compare(schedule, dsA, dsB)`: return one entry per appointment in Schedule order. Report a missing zone as `absent` for that dataset (never drop the appointment). Compute `shiftMinutes = (b.utc - a.utc) / 60` (null if either side is absent). Set `shifted` when the shift is non-zero or the statuses differ. Compute `shiftedCount` and `totalCount`
    - Every result must come from Resolver output, with no hardcoded verdicts
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 1.8, 2.4_

  - [x] 5.2 Write the property test for comparison self-identity
    - `test/comparator-identity.property.test.ts`
    - **Property 5: Comparison self-identity produces no shifts**
    - **Validates: Requirements 5.1, 5.2, 5.5**

  - [x] 5.3 Write the property test for order independence
    - `test/comparator-order.property.test.ts`
    - **Property 6: Comparison is order-independent**
    - **Validates: Requirements 5.4, 5.6**

  - [x] 5.4 Write the property test for the shifted flag
    - `test/comparator-shifted.property.test.ts`
    - **Property 7: Shifted flag matches the shift-or-status definition**
    - **Validates: Requirements 5.3**

  - [x] 5.5 Create the sample Schedule and the demo comparison test
    - `src/core/sample.ts`: the sample Schedule, including the Vancouver appointment on 2026-12-04 at 09:00 and a few appointments in other zones
    - `test/demo.test.ts`: run the Comparator on the sample Schedule with the bundled datasets and assert that the Vancouver appointment is shifted with `shiftMinutes === -60`
    - _Requirements: 3.1, 10.3, 1.8_

  - [x] 5.6 Implement the Importer and Schedule_Serializer
    - `src/core/importer.ts`: `importJson` and `importCsv`. Check the 1 MB byte limit and the 1000-appointment limit first. Validate each row/field (id, non-empty title, `YYYY-MM-DD` date that is a real calendar date, `HH:MM` time, zone string) and collect every error with its row or JSON-path location. Return `{ ok: false, errors }` without mutating the input
    - Parse CSV with RFC 4180 quoting (commas, quotes, and newlines inside titles)
    - `src/core/serializer.ts`: `toJson` and `toCsv` (header `id,title,date,time,zone`, with fields quoted where needed)
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.7_

  - [x] 5.7 Write the property test for the serialization round-trip
    - `test/serializer.property.test.ts`, covering both JSON and CSV, with titles that contain commas, quotes, newlines, and HTML-like text
    - **Property 4: Schedule serialization round-trips (JSON and CSV)**
    - **Validates: Requirements 4.1, 4.2, 4.5, 4.6**

  - [x] 5.8 Write the property test for oversized imports
    - `test/importer-limits.property.test.ts`
    - **Property 9: Oversized imports are rejected**
    - **Validates: Requirements 4.4**

  - [x] 5.9 Write the property test for malformed imports
    - `test/importer-errors.property.test.ts`
    - **Property 10: Malformed imports report every failure and preserve state**
    - **Validates: Requirements 4.3**

  - [x] 5.10 Implement the Report_Exporter in `src/core/report.ts`
    - `toReport(comparison, provenance, generatedAt, format)` for `json`, `markdown`, and `csv`. Every format includes both Provenance records, the timestamp, and every entry. Return `{ filename, mime, body }`
    - `parseJsonReport(text)`, which returns a `Comparison`
    - _Requirements: 7.1, 7.2, 7.4_

  - [x] 5.11 Write the property test for the JSON report round-trip
    - `test/report.property.test.ts`
    - **Property 8: JSON report round-trips to an equal Comparison**
    - **Validates: Requirements 7.1, 7.2, 7.4**

  - [x] 5.12 Write unit tests for the Markdown and CSV reports
    - `test/report.test.ts`: assert that each format contains both Provenance records (release, package/version, URL, SHA-256), the timestamp, and one row per entry
    - _Requirements: 7.1, 7.2_

- [x] 6. Checkpoint: core logic
  - Ensure all tests pass, ask the user if questions arise.

- [x] 7. Build the UI
  - [x] 7.1 Create the visual system in `src/ui/styles.css`
    - Dark ink background, restrained violet accents, and amber reserved for shifted indicators. Use color tokens checked against WCAG 2.2 AA (4.5:1 body text, 3:1 large text and indicators)
    - `font-variant-numeric: tabular-nums` for times, offsets, and shifts. A visible `:focus-visible` ring
    - A single-column layout below 768px with no horizontal page scroll
    - Timeline transitions of 300ms or less, applied only to comparison-result changes, and disabled under `prefers-reduced-motion: reduce`
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 9.1, 9.2_

  - [x] 7.2 Create the app shell and the Provenance panel
    - `index.html` and `src/main.ts`: semantic layout regions (editor, import, compare and summary, timeline, table, details, export, provenance) and an ARIA live region
    - `src/ui/app.ts`: an app state store (schedule, validation state, comparison, selected id) with subscribe/update
    - `src/ui/provenance.ts`: renders the release, package/version, URL, and SHA-256 for both datasets using `textContent`
    - _Requirements: 1.6, 9.3_

  - [x] 7.3 Implement the Schedule_Editor in `src/ui/schedule-editor.ts`
    - Render the sample Schedule on load. Support add, edit, and remove, plus a reset-to-sample control. Use labelled native inputs and a zone `<select>` populated from `sharedZoneIds`
    - Inline validation (invalid date or time, empty title, zone absent from either dataset), with the error text linked via `aria-describedby` and `aria-invalid`. Mark invalid appointments so the comparison excludes them
    - Render titles with `textContent` only. Selecting a row sets the selected appointment
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 4.7, 6.4, 9.2, 9.3_

  - [x] 7.4 Implement the import panel in `src/ui/import-panel.ts`
    - File input and paste textarea for JSON or CSV. Call the Importer. On success, replace the schedule. On failure, list every error with its location and leave the schedule unchanged
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.7_

  - [x] 7.5 Implement the Timeline and the table alternative in `src/ui/timeline.ts`
    - One shared UTC axis scaled to the min/max instants. Each appointment gets an A marker and a B marker
    - Shifted appointments get the amber class plus a visible "Shifted" text label
    - Each appointment is a focusable `<button>` whose accessible name contains the title, both UTC instants, and the shift. Activating it selects the appointment
    - A `<table>` alternative with the same data
    - Update the live region with "N of M appointments shifted" when the comparison changes
    - _Requirements: 6.1, 6.2, 6.3, 6.5, 6.6, 8.4, 8.5, 8.6, 9.2_

  - [x] 7.6 Implement the Details_Panel in `src/ui/details-panel.ts`
    - For the selected appointment, show the Local_Time, the zone, and for each dataset the UTC instant, offset, and status (including the alternate overlap instant, or `absent`), plus the shift
    - _Requirements: 6.4_

  - [x] 7.7 Implement the export controls in `src/ui/export-controls.ts`
    - JSON, Markdown, and CSV buttons that are disabled while no comparison exists. On activation, call `toReport` with the current timestamp and trigger a Blob download
    - _Requirements: 7.1, 7.3_

  - [x] 7.8 Wire everything together in `src/ui/app.ts` and `src/main.ts`
    - Mount all components. The compare control runs `compare` on the valid appointments against `datasetA` and `datasetB`, stores the result, and shows the shifted count and the total count
    - Re-render the timeline, table, details, and export state on store updates. Selection is shared by the editor and the timeline
    - _Requirements: 5.1, 5.7, 1.8, 3.4_

  - [x] 7.9 Write UI component tests (jsdom)
    - `test/ui-components.test.ts`
    - Editor: an invalid date, time, title, or zone shows inline errors linked via `aria-describedby`, and that appointment is excluded from the comparison. Reset restores the sample
    - Import: a malformed import lists errors and keeps the schedule. A title containing `<img onerror>` renders as text with no element created
    - Timeline: a shifted row has the amber class and the "Shifted" label. Each button's accessible name contains the title, both instants, and the shift
    - Export buttons are disabled before a comparison exists. The live region announces the count. With reduced motion stubbed, no transition class is applied
    - _Requirements: 3.4, 3.5, 4.3, 4.7, 6.2, 6.3, 6.6, 7.3, 8.5_

  - [x] 7.10 Write the browser-flow integration test (jsdom)
    - `test/app-flow.test.ts`: mount the full app, then assert that the sample includes Vancouver. Activate compare and assert that the summary count, the timeline, and the table show Vancouver shifted by -60 minutes. Select Vancouver and assert that the Details_Panel shows `17:00Z` / `16:00Z`. Activate JSON export (with the Blob/URL stubbed) and assert that `parseJsonReport` of the body equals the stored comparison. Assert that the Provenance panel shows `2026a` and `2026b`
    - _Requirements: 1.6, 3.1, 5.1, 5.7, 6.1, 6.4, 6.5, 7.1, 7.2_

- [x] 8. Checkpoint: UI
  - Ensure all tests pass, ask the user if questions arise.

- [x] 9. Add the Kiro artifacts, docs, and build verification
  - [x] 9.1 Write the steering files
    - `.kiro/steering/product.md` (product intent, MVP scope, demo case), `.kiro/steering/tech.md` (stack, layering rules, commands), `.kiro/steering/tz-correctness.md` (never use host `Intl`/`Date` zone data, pinned datasets only, no hardcoded verdicts, gap/overlap rules, verify the demo against bundled data)
    - _Requirements: 11.2_

  - [x] 9.2 Create the Test_Hook in `.kiro/hooks/run-tests.kiro.hook`
    - Trigger on saves of source or test files (`src/**/*.ts`, `test/**/*.ts`, `scripts/**/*.ts`) and run `npm run test`
    - _Requirements: 10.5, 11.3_

  - [x] 9.3 Write `README.md`
    - Setup (`npm install`), dataset regeneration (`npm run data:fetch`, `npm run data:build`, updating `expected-hashes.json`), test (`npm run test`), build (`npm run build`), and preview
    - The documented Schedule JSON and CSV formats and the import limits
    - Known limitations (curated zone subset, minute precision, only two pinned releases, the demo depends on the verified bundled data), and a statement that scripts write only inside the project apart from package-manager caches
    - _Requirements: 11.5, 11.6, 4.1, 4.2_

  - [x] 9.4 Write `USAGE_LOG.md`
    - Record factually how specs, steering, hooks, and agent sessions were used to build TimeQuake
    - _Requirements: 11.4_

  - [x] 9.5 Write the production build smoke test
    - `test/build.test.ts`: run `vite build` programmatically into `dist/`. Assert that the output contains `index.html` plus CSS and JS assets, that the bundled dataset data for both releases is present, and that there are no server entry points
    - _Requirements: 10.1_

- [x] 10. Final checkpoint: full verification
  - Run `npm run test` (single run, exits non-zero on failure) and `npm run build`. Confirm that `.kiro/specs/timequake/` contains requirements, design, and tasks.
  - Ensure all tests pass, ask the user if questions arise.
  - _Requirements: 10.1, 10.2, 10.4, 11.1_

## Notes

- All tasks are required by the user's request, including property tests. No task is marked optional.
- Each property test lives in its own file so that tests in the same wave can run in parallel without conflicts.
- The demo values (17:00Z / 16:00Z, a shift of -60) are asserted only in tests against the generated dataset JSON. App code never embeds them.
- The browser-flow verification is an automated jsdom integration test (7.10) plus the build smoke test (9.5). Neither depends on a manual run.
- If the pinned 2026b data does not produce the expected Vancouver shift, stop at checkpoint 4 and ask the user instead of adjusting the expectations.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2.1", "3.1"] },
    { "id": 2, "tasks": ["2.2", "2.3"] },
    { "id": 3, "tasks": ["2.4", "2.5"] },
    { "id": 4, "tasks": ["3.2"] },
    { "id": 5, "tasks": ["3.3"] },
    { "id": 6, "tasks": ["3.4", "3.5", "3.6", "3.7"] },
    { "id": 7, "tasks": ["4"] },
    { "id": 8, "tasks": ["5.1", "5.6"] },
    { "id": 9, "tasks": ["5.2", "5.3", "5.4", "5.5", "5.7", "5.8", "5.9", "5.10"] },
    { "id": 10, "tasks": ["5.11", "5.12"] },
    { "id": 11, "tasks": ["6"] },
    { "id": 12, "tasks": ["7.1", "7.2"] },
    { "id": 13, "tasks": ["7.3", "7.4", "7.5", "7.6", "7.7"] },
    { "id": 14, "tasks": ["7.8"] },
    { "id": 15, "tasks": ["7.9", "7.10"] },
    { "id": 16, "tasks": ["8"] },
    { "id": 17, "tasks": ["9.1", "9.2", "9.3", "9.4", "9.5"] },
    { "id": 18, "tasks": ["10"] }
  ]
}
```
