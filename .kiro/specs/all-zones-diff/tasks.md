# Implementation Plan: All zones and release diff

## Overview

Measure, then build the data, then the diff, then the UI, then the tests and docs. Property tests use fast-check with at least 100 runs and the tag `// Feature: all-zones-diff, Property {n}: {text}`. Run `npm test` after each batch.

## Tasks

- [x] 1. Spec and measurement
  - [x] 1.1 Write `requirements.md`, `design.md`, `tasks.md`
  - [x] 1.2 Measure raw and gzipped sizes of the three formats and of the built JavaScript; keep the legacy 34-zone datasets as test fixtures
- [x] 2. Data
  - [x] 2.1 `scripts/build-data.ts`: compile every TZif file, read links, write `src/data/tzdata.json` (shared shapes), keep hash and label checks _Requirements: 1.1 to 1.7_
  - [x] 2.2 `src/data/loader.ts`, `Dataset.links`, `allZoneIds` _Requirements: 1.5, 1.9_
  - [x] 2.3 Regenerate the data; record sizes
- [x] 3. Diff
  - [x] 3.1 `typeChangeInstants` in `model.ts`
  - [x] 3.2 `src/core/diff.ts` _Requirements: 2_
- [x] 4. Store and UI
  - [x] 4.1 Store: union of zones, Common first, zone message with release labels, `diff`, `zoneFilter` _Requirements: 3.4, 3.5, 5.3_
  - [x] 4.2 Zone picker: input with datalist _Requirements: 5_
  - [x] 4.3 "What changed" block and zone filter bar _Requirements: 3_
  - [x] 4.4 Report: Markdown section, CSV comment rows, JSON `releaseDiff` _Requirements: 4_
  - [x] 4.5 "How this was computed" counts _Requirements: 3.8_
  - [x] 4.6 Styles; no overflow at 1440, 1024, 768, 390
- [x] 5. Tests
  - [x] 5.1 Data_Builder tests (count, aliases, hashes, reproduction)
  - [x] 5.2 Properties 1 to 5
  - [x] 5.3 Host ICU cross-check on a random sample of the new zones
  - [x] 5.4 UI tests: block, filter action, picker, import of an alias, report, provenance
  - [x] 5.5 Performance bounds
  - [x] 5.6 Update existing tests for the new data and messages
- [x] 6. Verify and document
  - [x] 6.1 `npm test` and `npm run build` pass
  - [x] 6.2 Screenshots at 1440, 1024 and a 390 px iframe
  - [x] 6.3 Update `README.md` and `.kiro/steering/*.md`
  - [x] 6.4 Append a session entry to `USAGE_LOG.md` (sizes, option used, failures with counterexamples)

- [x] 7. Fix: filters hid freshly imported or added rows
  - [x] 7.1 Reproduce with failing DOM tests (zone filter on, then import; outcome filter on, then Reset sample or Add appointment) in `test/filter-clear.test.ts`
  - [x] 7.2 Replacing the schedule (import, Reset sample) clears the zone filter and resets the outcome filter to All; adding an appointment clears only the filter that would hide it
  - [x] 7.3 The zone filter bar's control reads "Show all zones" (keyboard reachable, named with the zone); the live region announces a filter cleared automatically
