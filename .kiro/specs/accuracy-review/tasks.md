# Implementation Plan: Accuracy review

## Overview

Reproduce first, then fix. Property tests use fast-check with at least 100 runs and the tag `// Feature: accuracy-review, Property {n}: {text}`. Run `npm test` after each batch.

## Tasks

- [x] 1. Spec
  - [x] 1.1 Write `requirements.md`, `design.md`, `tasks.md`
- [x] 2. Reproduce
  - [x] 2.1 Write `test/accuracy-review.test.ts` against the current surface (one test per review item, plus the count, rule and no-change properties) and run it before any fix
  - [x] 2.2 Save the failures and the shrunk counterexamples for `USAGE_LOG.md`
- [x] 3. Core
  - [x] 3.1 `explain.ts`: skipped-time rules, `whyForZone`, per-release lines, headline and consequence with status and elsewhere zones, `statusNote`, `listZones` _Requirements: 2, 3, 4_
  - [x] 3.2 `analysis.ts`: outcomes, counts, summary sentence, per-entry text _Requirements: 1, 2_
  - [x] 3.3 `validate.ts` zone message _Requirements: 7.1_
  - [x] 3.4 `report.ts`: outcome names, headline and why, new columns and fields _Requirements: 8_
- [x] 4. Store
  - [x] 4.1 `filter`, `analysis`, `source`, `revision`, `undo`, `undoRemove` _Requirements: 1.4, 5, 6_
- [x] 5. UI
  - [x] 5.1 List: filter, badges, notes, excluded reasons, undo notice _Requirements: 1, 4.2, 6, 7_
  - [x] 5.2 Panel: headings, headline and consequence, notes, per-zone why, viewers order _Requirements: 2, 3, 4_
  - [x] 5.3 App and panels: header sentence, step 1 copy, live region, import message, report call _Requirements: 1, 5, 7, 8_
  - [x] 5.4 Styles for the new states; no overflow at 1440, 1024, 768, 390
- [x] 6. Tests
  - [x] 6.1 Turn the reproduction tests into regression tests (expectations that changed on purpose are updated)
  - [x] 6.2 `accuracy.property.test.ts`: Properties 1 to 5
  - [x] 6.3 Update existing tests for intentional changes
- [x] 7. Verify and document
  - [x] 7.1 `npm test` and `npm run build` pass
  - [x] 7.2 Screenshots reviewed
  - [x] 7.3 Update `README.md` and `.kiro/steering/product.md`
  - [x] 7.4 Append a session entry to `USAGE_LOG.md`

- [x] 8. Shifts elsewhere reported separately
  - [x] 8.1 `analysis.ts`: `affected` = moves + checks, `elsewhere`, `elsewhereZones`, `summarySentence`, `elsewhereSentence`; `listZones` uses "and N more zones" _Requirements: 1.2, 1.3_
  - [x] 8.2 Store and list: filter All / Affected / Shifts elsewhere / No change _Requirements: 1.5_
  - [x] 8.3 Header second sentence, live region, table, report (summary line, own Markdown section, CSV `# summary`, JSON fields) _Requirements: 1.3, 1.4, 8.2_
  - [x] 8.4 Row name says the outcome once; "Needs a check" badge stays on one line _Requirements: 10_
  - [x] 8.5 Update the tests and Property 1; update `product.md`, `README.md`, `USAGE_LOG.md`; screenshots at 1024 px and a 390 px iframe
