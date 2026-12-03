# Requirements Document

## Introduction

A final pass over the running app at 375, 1024 and 1440 px found ten things between the product and a finished one: the answer sits below the fold, wide screens look unfinished, the release-level text borrows wording from the appointment panel, touch targets are small, the zone picker is too strict, large schedules are slow, some states are bare, accessibility was never checked with a rule engine, the test suite is slow and noisy, and the page metadata is stale.

Each item is reproduced first (a failing test, a measured number, or a tool report) and then fixed. The earlier specs stay as written. Where this spec changes what they specified (the first-run note, the placement of the "What changed" card, the zone field's strictness), this spec wins.

## Glossary

- **Probe**: a page served from the built app that loads the app in an iframe of a given size, scrolls it, and reports element positions, sizes and overflow. It is read with a headless browser and is not part of the shipped app.
- **Legend strip**: the single line above the list that names the markers and colours.
- **Release-level description**: text about a zone's rules in each release, with no reference to an appointment.
- **Canonical name**: the spelling of a zone as it appears in the packages.
- **Page**: a window of at most 50 rows of the appointment list.

## Requirements

### Requirement 1: The answer is above the fold

#### Acceptance Criteria

1. AT 1200 px and wider, THE header SHALL have two columns: the left holds the title, the one-sentence description, the verdict sentences and the step links; the right holds the "What changed in tz 2026b" card, showing its count line and its zone list.
2. BELOW 1200 px, THE card SHALL sit under the verdict and step links, collapsed to its one-line summary by default and expandable.
3. THE large "How to read this" note SHALL be replaced by a legend strip directly above the filter: ring is tz 2026a, diamond is tz 2026b, amber is moves, cyan is needs a check or shifts elsewhere. Each colour SHALL be paired with its words.
4. THE legend strip SHALL have a "How to read this" disclosure with the full sentences and a "Got it" button that removes the disclosure for the rest of the session, kept in memory only.
5. AT 1440 x 900 after following the "What moves" link, and at 1024 x 768, THE filter, the first two rows and the explanation headline SHALL be visible without scrolling. THIS SHALL be checked with the Probe.

### Requirement 2: Wide screens

#### Acceptance Criteria

1. THE page content SHALL sit in a container of at most 1280 px, centred, at 1440 and 1920 px.
2. THE hero and the steps SHALL use that width.
3. THERE SHALL be no horizontal overflow at 1920, 1440, 1024, 768 and 390 px.

### Requirement 3: Release-level wording

#### Acceptance Criteria

1. THE description of a differing zone SHALL NOT use "at this time" or any other reference to an appointment.
2. IT SHALL state the first difference date, and for each release the offsets and abbreviations in force during the year (the horizon constant) that follows it, and whether that release changes offset at all in that year ("switches between X and Y" or "stays on Z for the whole year").
3. ANY stated horizon SHALL be derived from a constant. THE literal "2 years" SHALL NOT appear in the source; the appointment panel's text SHALL derive its horizon from `WHY_HORIZON_DAYS`.
4. THE description SHALL contain no zone-specific text.

### Requirement 4: Touch targets

#### Acceptance Criteria

1. AT 767 px and below, EVERY interactive control SHALL be at least 44 px tall: step links, all buttons, filter buttons, text inputs, selects, textareas, file inputs and disclosure summaries.
2. THE stylesheet SHALL contain a rule inside the 767 px media query that sets a minimum height of 44 px for each control class.
3. A TEST SHALL assert that every interactive element of the mounted app matches at least one such rule.
4. THE Probe SHALL confirm the heights at 375 px.

### Requirement 5: Forgiving zone picker

#### Acceptance Criteria

1. A name typed in any letter case, with spaces or underscores, SHALL resolve to its canonical name when it matches exactly one zone. THE field SHALL show the canonical name once the user leaves it or picks a suggestion.
2. WHEN the text is not a zone but matches exactly one zone by its last path segment (case-insensitive, spaces or underscores), IT SHALL resolve to that zone.
3. WHEN it matches several, THE field SHALL show the candidates as "Did you mean" buttons under the field, and the row SHALL be excluded until one is chosen.
4. IMPORT SHALL apply the same normalisation, and the import message SHALL say how many names were normalised.
5. NORMALISATION SHALL be idempotent and SHALL never map a valid name to a zone with different data.

### Requirement 6: Speed

#### Acceptance Criteria

1. A single edit in a schedule of 1000 appointments SHALL take under 100 ms in the test environment, including validation, comparison and classification.
2. THE results SHALL be identical to a full recomputation after any sequence of edits.
3. THE classification SHALL only evaluate zones whose data differs between the releases, and SHALL reuse the result of appointments that the edit cannot affect.

### Requirement 7: Empty and edge states

#### Acceptance Criteria

1. A FILTER with no matches SHALL show a short message for that filter and a button back to All.
2. A SCHEDULE where nothing is affected SHALL say so and still show an explanation for one appointment.
3. A SCHEDULE of only excluded rows SHALL say that nothing could be compared and what to do.
4. AFTER an import or Reset sample, THE first moving appointment (else the first affected, else the first) SHALL be selected.
5. A LIST of more than 50 rows SHALL be shown in Pages of 50 with a visible count ("Showing 1 to 50 of 1000") and Previous and Next buttons. THE selected row's Page SHALL be shown when the selection changes. THE table view SHALL be built only while open when there are more than 100 rows.

### Requirement 8: Accessibility rule engine

#### Acceptance Criteria

1. `axe-core` SHALL be a dev dependency.
2. A jsdom test SHALL run it against the mounted app in three states (sample loaded; a row being edited with an error; the import panel open) and assert no violations among the rules jsdom can evaluate.
3. Rules that need layout or painted colour SHALL be listed as disabled in the test, with the reason. IF axe cannot run, THE log SHALL say so and no skipped test SHALL remain.

### Requirement 9: Test suite health

#### Acceptance Criteria

1. `npm test` SHALL finish without "Timeout terminating forks worker" or any other warning.
2. THE cause and the before and after durations SHALL be recorded in the log.

### Requirement 10: Metadata and README

#### Acceptance Criteria

1. THE document title and meta description SHALL match the product sentence; a test SHALL compare them to the text in the page.
2. THE README opening and feature list SHALL describe the four outcomes, the zones compared and the picker's behaviour.
