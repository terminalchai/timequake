# Implementation Plan: Guided flow

## Overview

Core functions first, then the Store, then the UI pieces, then tests, docs and verification. Property tests use fast-check with at least 100 runs and the tag `// Feature: guided-flow, Property {n}: {text}`. Run `npm test` after each batch.

## Tasks

- [x] 1. Spec and steering
  - [x] 1.1 Write `requirements.md`, `design.md`, `tasks.md` in `.kiro/specs/guided-flow/`
  - [x] 1.2 Update `.kiro/steering/product.md` for the three-step flow and plain-language rules

- [x] 2. Core
  - [x] 2.1 `src/core/convert.ts` with `utcToLocal` _Requirements: 6.4_
  - [x] 2.2 `src/core/explain.ts`: durations, status wording, headline, consequence, verdict sentence, `whyItMoves`, `viewerViews` _Requirements: 1.2, 4.2, 4.3, 4.5, 5, 6_
  - [x] 2.3 `csvTemplate()` in `src/core/serializer.ts` _Requirements: 2.4_
  - [x] 2.4 Tests: `convert.property.test.ts` (Properties 1, 2), `explain.property.test.ts` (Properties 3 to 6), `explain.test.ts` (wording for earlier, later, no change, gap, overlap, status-only; values read from the datasets), template import test

- [x] 3. Store
  - [x] 3.1 Replace `onlyShifted` with `filter` and `setFilter` _Requirements: 3.5_

- [x] 4. UI
  - [x] 4.1 `appointment-list.ts`: merged list, filter, rows with edit disclosure and remove, table view _Requirements: 3_
  - [x] 4.2 `details-panel.ts`: Explanation_Panel with headline, consequence, cards, why, viewers, focus controls _Requirements: 4 to 7_
  - [x] 4.3 `panels.ts`: import panel with CSV template, report step, "How this was computed" _Requirements: 2.3, 8, 9_
  - [x] 4.4 `app.ts`: header, verdict, step indicator, three steps, first-run note, `#demo` _Requirements: 1, 2, 10_
  - [x] 4.5 `styles.css`: new layout, sticky panel at 1024 px, reduced hero decoration, no overflow at 390 px _Requirements: 7, 11_
  - [x] 4.6 Remove `timeline.ts` and `schedule-editor.ts` after their code is moved; update `index.html` description if needed

- [x] 5. Tests for the UI
  - [x] 5.1 Update `ui-components.test.ts`, `app-flow.test.ts`, `helpers/mount.ts`, `contrast.test.ts`
  - [x] 5.2 New `guided-flow.test.ts`: unified list and filter, headline wording in the DOM, why text from datasets, viewers, report step, provenance disclosure, first-run note, step indicator, focus controls
  - [x] 5.3 `list.property.test.ts` (Property 7)

- [x] 6. Verify and document
  - [x] 6.1 `npm test` and `npm run build` pass
  - [x] 6.2 Headless screenshots at 1440, 768, 390 px; review and fix
  - [x] 6.3 Update `README.md`
  - [x] 6.4 Append a session entry to `USAGE_LOG.md`

- [x] 7. Polish after review at 1024 px and 375 px
  - [x] 7.1 Reorder the panel: headline, consequence, Why it moves, What other people see, then Before/After cards side by side as detail _Requirements: 4.1_
  - [x] 7.2 Move Edit and Remove onto the row's first line as compact buttons with the title in their names; 40 px targets on touch widths; flatten the row grid (title, sub, badge, track, utc) _Requirements: 3.3_
  - [x] 7.3 Place the explanation under the selected row below 1024 px (re-placed on selection, filter and viewport change, scroll-anchored); drop "Read the explanation"; rename the back control "Back to this row" _Requirements: 7.2_
  - [x] 7.4 Put the count and the three actions on one line in step 1 _Requirements: 2.2_
  - [x] 7.5 Tests: panel order, row action labels and position, placement (wide, narrow, filter, viewport change, back focus), step 1 line
  - [x] 7.6 `npm test`, `npm run build`, screenshots at 1024 x 768 and a 390 px iframe; update `README.md` and `USAGE_LOG.md`
