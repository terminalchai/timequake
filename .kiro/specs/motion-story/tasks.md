# Implementation Plan: Motion and story

## Overview

Small steps: after each task run the affected test file, tick the task, move on. Run the full `npm test` at checkpoints (after the page structure, after the tool motion, at the end). Property tests use fast-check with at least 100 runs and the tag `// Feature: motion-story, Property {n}: {text}`.

## Tasks

- [x] 1. Spec and fonts
  - [x] 1.1 Read the Impeccable brand and animate references; write `requirements.md`, `design.md`, `tasks.md`
  - [x] 1.2 Install the two font packages; copy the latin weight files and licences into `src/assets/fonts/`; `@font-face` with `font-display: swap`; record sizes
- [x] 2. Motion module
  - [x] 2.1 `src/ui/motion.ts`: environment, ready state, reveal, words, count-up, draw, progress, lane, pause
  - [x] 2.2 Tests: reduced motion, no observer, pending applied only when ready, count-up final value, words keep text (Properties 3 and 5), pause toggle
- [x] 3. Pure data for the story
  - [x] 3.1 `zoneTimeline` in `diff.ts` with tests and Property 4
  - [x] 3.2 `marqueeFacts` in `src/core/facts.ts` with tests
  - [x] 3.3 `instrumentModel` for the hero with tests (Property 1, model part)
- [x] 4. Story sections
  - [x] 4.1 Hero: headline, sentence, actions, verdict, "Skip the intro", the SVG instrument; redraw on schedule change
  - [x] 4.2 Sticky nav with progress bar and the marquee strip with the pause control
  - [x] 4.3 "01 / The problem" on paper with the word reveal
  - [x] 4.4 "02 / What changed": count-up, sticky headline, lane strips, existing action and notes
  - [x] 4.5 Closing band with the report step, "How this was computed", footer
  - [x] 4.6 Update existing tests for the moved structure; checkpoint: full `npm test`
- [x] 5. Tool motion
  - [x] 5.1 Row stagger on a page's first render; panel transition on selection change
  - [x] 5.2 Digit roll for changed times; hands animate to position
  - [x] 5.3 Buttons with arrows; hairlines that draw in
  - [x] 5.4 Checkpoint: full `npm test`
- [x] 6. Visual system
  - [x] 6.1 Tokens, 12-column grid, paper section colours, section rhythm
  - [x] 6.2 Contrast test: paper pairs; motion rule update in `contrast.test.ts`; touch-target rules for the new controls
  - [x] 6.3 axe in the story state
- [x] 7. Verify and document
  - [x] 7.1 Probe: overflow at 1920, 1440, 1024, 768, 390; control heights at 375
  - [x] 7.2 Screenshots at 1440 x 900 (hero, problem, what changed, tool, closing), 1024 x 768 and a 390 px iframe; fix what looks wrong
  - [x] 7.3 Sizes: gzipped JS under 110 kB, fonts under 120 kB
  - [x] 7.4 Update `.kiro/steering/product.md` and `README.md` (including the font licences); `npm test` and `npm run build`; append to `USAGE_LOG.md`

- [x] 8. Follow-up: reveal visibility and wording
  - [x] 8.1 Spec: requirement 11, property 6, this task list
  - [x] 8.2 Reproduce first: tests for a tall armed element, focus inside a pending list, `#demo`, a 50-row page (fail against the old threshold)
  - [x] 8.3 `motion.ts`: fixed-pixel reveal, focus and anchor reveal, safety sweep
  - [x] 8.4 "What changed" disclosure summary as a short label; tests for 0, 1 and several zones
  - [x] 8.5 Appointment explanation horizon: test that the wording derives from the constant
  - [x] 8.6 Screenshots at 390 px with the sample and a 120-row import; `npm test`, `npm run build`, `USAGE_LOG.md`
