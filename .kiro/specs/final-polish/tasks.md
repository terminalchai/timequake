# Implementation Plan: Final polish

## Overview

Each item is reproduced first (failing test, probe measurement or tool report), then fixed. Property tests use fast-check with at least 100 runs and the tag `// Feature: final-polish, Property {n}: {text}`. Run `npm test` after each batch.

## Tasks

- [x] 1. Spec and reproduction
  - [x] 1.1 Write `requirements.md`, `design.md`, `tasks.md`
  - [x] 1.2 Build a Probe page and record the "before" measurements (fold, container, touch targets, overflow)
  - [x] 1.3 Write the failing tests for items 1, 3, 4, 5, 6, 7, 10 and run them
  - [x] 1.4 Run axe-core against the three states and keep its report
- [x] 2. Test suite health (9)
  - [x] 2.1 Find the cause; switch the pool; record before and after
- [x] 3. Layout (1, 2)
  - [x] 3.1 Two-column header with the card in the aside; default open state by width
  - [x] 3.2 Legend strip and "How to read this" disclosure; remove the large note
  - [x] 3.3 1280 px centred container; check 1920, 1440, 1024, 768, 390
- [x] 4. Release-level text (3)
  - [x] 4.1 `describeZone`, horizon helper, `WHY_HORIZON_DAYS` wording
- [x] 5. Touch targets (4)
  - [x] 5.1 Media-query block and the CSS and DOM test
- [x] 6. Zone picker (5)
  - [x] 6.1 `resolveZone`, store integration, "Did you mean" buttons, import message
- [x] 7. Speed (6)
  - [x] 7.1 Cache and zone shortcut in `analyze`; store keeps the cache
  - [x] 7.2 Timing test and the incremental-equals-full property
- [x] 8. Edge states and paging (7)
  - [x] 8.1 Zero-match messages, nothing affected, only excluded rows, default selection
  - [x] 8.2 Pages of 50 and lazy table
- [x] 9. Accessibility (8)
  - [x] 9.1 axe test in three states; fix what it reports
- [x] 10. Metadata (10)
  - [x] 10.1 Title, description, README, steering
- [x] 11. Verify and document
  - [x] 11.1 `npm test` and `npm run build` pass without warnings
  - [x] 11.2 Probe and screenshots at 1440 x 900, 1024 x 768, 1920 and a 390 px iframe
  - [x] 11.3 Update `README.md`, `.kiro/steering/product.md`; append to `USAGE_LOG.md`
