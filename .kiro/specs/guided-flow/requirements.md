# Requirements Document

## Introduction

This feature reworks the TimeQuake page so that a person who has never seen it can tell what it is for, what to do first, and what the result means. The engine in `src/core/` (resolver, comparator, import, report) is unchanged. The work is the page flow, the language, and a small set of pure core functions that feed the plain-language explanation.

The original `timequake` spec remains as written. Where this spec replaces its UI behaviour (separate Timeline and Schedule lists, "Only shifted" checkbox, footer provenance, header counter), this spec wins.

## Glossary

- **Step**: One of three numbered page sections: Your schedule, What moves, Take the report.
- **Step_Indicator**: The short list of links under the header that jumps to each Step.
- **Appointment_List**: The single list of appointments in step 2. It merges the former Timeline and Schedule.
- **Row**: One entry of the Appointment_List.
- **Moves**: Plain word for a Shifted_Appointment (UTC instant or resolution status differs between releases).
- **Explanation_Panel**: The panel that explains the selected Row.
- **Headline**: The first line of the Explanation_Panel, derived from the Comparison entry.
- **Why_Section**: The part of the Explanation_Panel that states which offsets apply and how the releases differ.
- **Viewer_Zone**: A zone, other than the appointment's own, that appears in the schedule and is used to show what people there see.
- **UTC_To_Local**: The pure core function that converts a UTC instant to the local time on a zone's clock under one Dataset.
- **How_To_Read_Note**: The dismissible first-run note about the markers and colour.
- Terms defined in the `timequake` spec (Dataset, Comparator, Comparison, Resolver, Store) keep their meaning.

## Requirements

### Requirement 1: Orientation header

**User Story:** As a first-time visitor, I want the page to say what it does and what is true right now, so that I know why I should care.

#### Acceptance Criteria

1. THE page header SHALL show the product name, the release pair ("tz 2026a → tz 2026b"), and one or two plain sentences saying that a time zone database upgrade can move meetings and that TimeQuake shows which appointments land at a different moment.
2. THE header SHALL show the verdict as a sentence: "N of M appointments will move." when N > 0, "Nothing moves." when N = 0 and M > 0, and a plain no-appointments message when M = 0.
3. THE verdict sentence SHALL be amber only when N > 0, and SHALL still be readable text without colour.
4. THE verdict SHALL be computed from the Comparison, never hardcoded.
5. THE header SHALL contain a Step_Indicator with three links, "1 Your schedule", "2 What moves", "3 Take the report", each targeting its section.

### Requirement 2: Three numbered steps

**User Story:** As a user, I want one page that reads top to bottom in three steps, so that I know the path from my schedule to a report.

#### Acceptance Criteria

1. THE page SHALL contain exactly three Step sections in the order Your schedule, What moves, Take the report, each with a numbered heading.
2. THE Your schedule step SHALL state in one sentence that a sample schedule is loaded, and SHALL show on one compact line below it the appointment count (for example "8 appointments loaded.") and these actions: "Use my own schedule", "Add appointment", "Reset sample".
3. WHEN the user activates "Use my own schedule", THE page SHALL open a panel with a file input, a paste area, an "Import schedule" button, a "Download CSV template" button, and buttons to download the current schedule as JSON and CSV. Escape SHALL close the panel and return focus to its opening button.
4. THE CSV template SHALL be accepted by the Importer.
5. THE page SHALL show the comparison on launch and keep it live as the schedule changes.
6. THE step 3 section SHALL follow step 2, and no report control SHALL appear in step 1 or step 2.

### Requirement 3: One appointment list

**User Story:** As a user, I want one list of appointments, so that I never wonder which list is the real one.

#### Acceptance Criteria

1. THE page SHALL contain one Appointment_List. Each valid Row SHALL show the title, the local date and time, the zone, a verdict badge, and the before/after marker track on a shared UTC axis.
2. WHEN the user activates a Row, THE Store SHALL select that appointment and THE Explanation_Panel SHALL show it.
3. EACH Row SHALL have compact "Edit" and "Remove" buttons on the Row's first line at the right, with accessible names that include the appointment title ("Edit <title>", "Remove <title>"). "Edit" is a disclosure (`aria-expanded`, `aria-controls`) that reveals the editing fields in the same Row. At widths of 767 px and below each button SHALL be at least 40 px tall and wide.
4. A Row whose fields become invalid SHALL open itself, show inline errors, show an "Excluded" label, and be left out of the Comparison.
5. THE Appointment_List SHALL have a filter with three options, All, Moves, No change, each showing a count. The filter SHALL replace the "Only shifted" checkbox.
6. A Row that is open for editing or invalid SHALL stay visible regardless of the filter.
7. THE accessible table view SHALL remain available as a closed disclosure below the list.
8. THE verdict badge SHALL read "Moves" with the shift, or a plain status change, in amber, and "No change" otherwise. Amber SHALL appear only with text.
9. EACH Row's selection button SHALL have an accessible name that states the title, local time, zone, both UTC instants, and the verdict in words.

### Requirement 4: Explanation panel

**User Story:** As a user, I want to be told what the result for one appointment means, in plain words.

#### Acceptance Criteria

1. THE Explanation_Panel SHALL show, in this order: the Headline, one consequence sentence, the Why_Section, a "What other people see" section, and the Before and After cards as technical detail. At 1024 x 768 the Headline, the consequence sentence and the Why_Section SHALL be visible without scrolling the panel. THE two cards SHALL sit side by side when the panel is wide enough.
2. THE Headline SHALL be "Moves D earlier" or "Moves D later" when the UTC shift is non-zero, with D written as hours and minutes ("1 hour", "30 minutes", "1 hour 30 minutes"); "No change" when neither instant nor status differs; and a plain status sentence when only the status differs (for example overlap to exact).
3. THE consequence sentence SHALL state that the local time stays HH:MM in the zone and give the UTC instant before and after.
4. EACH card SHALL show the UTC time, the offset and abbreviation, and the status in plain words with the technical term as secondary text. ISO instants SHALL be secondary text.
5. A gap SHALL read "This local time does not exist that day (clocks jump forward)". An overlap SHALL read "This local time happens twice that day (clocks go back)". The terms "Gap" and "Overlap" SHALL appear as secondary text.
6. THE card clocks SHALL be supporting elements, smaller than the Headline. The panel SHALL NOT draw a grid background, a tick strip, or a zoom lens.
7. THE panel SHALL use "local time", not "wall clock", and "moves", not "shifted", in headlines.

### Requirement 5: Why it moves

**User Story:** As a user, I want to know what changed in the tz data, so that I can trust the result.

#### Acceptance Criteria

1. THE Why_Section SHALL list, for each release, the UT offset and abbreviation in force at the appointment's local time, read from the Comparison entry.
2. WHEN the two releases differ in the offset at that moment or in the next offset change within two years, THE Why_Section SHALL add a sentence derived from the two Datasets that names the date the releases begin to disagree (when it can be found), the next offset change under each release (date and new offset), or that a release holds a single offset with no change in the next two years.
3. WHEN the difference cannot be described from the data, THE Why_Section SHALL state only the offsets.
4. THE Why_Section text SHALL NOT contain any zone-specific, release-specific, or verdict text that is not read from the Datasets.
5. THE text SHALL NOT use host time zone data.

### Requirement 6: What other people see

**User Story:** As a user, I want to see how the move looks from other zones.

#### Acceptance Criteria

1. THE section SHALL show the selected appointment as seen from up to three other zones that appear in the schedule, in order of first appearance, excluding the appointment's own zone and zones missing from either Dataset.
2. EACH line SHALL show the zone, the local time before (computed with Dataset_A), and the local time after (computed with Dataset_B), including the date when it differs from the appointment's UTC date in that zone's before value.
3. WHEN no other zone qualifies, THE section SHALL say so in a sentence.
4. THE core SHALL provide UTC_To_Local. For every exact or overlap resolution, UTC_To_Local of each resolved instant SHALL return the original local time. For every instant, resolving the UTC_To_Local result SHALL never return a gap and SHALL include that instant.

### Requirement 7: Layout and focus

**User Story:** As a keyboard or small-screen user, I want the layout to keep me oriented.

#### Acceptance Criteria

1. AT 1024 px and wider, THE Appointment_List SHALL sit on the left and THE Explanation_Panel on the right, sticky within the viewport.
2. BELOW 1024 px, THE Explanation_Panel SHALL be placed directly under the selected Row (after its editing fields), and move with the selection. WHEN the selected Row is hidden by the filter, THE panel SHALL return to the position after the list. THE panel SHALL keep the selected Row at the same screen position when it moves. THE panel SHALL offer a "Back to this row" control that returns focus to the selected Row's selection button, hidden at 1024 px and wider. No "Read the explanation" control is needed.
3. THE page SHALL have no horizontal overflow at 1440, 1024, 768, and 390 px widths.
4. EVERY control SHALL be keyboard operable, have a programmatic label, and show a visible focus ring.
5. THE `#demo` deep link SHALL focus the first moved Row's selection button.

### Requirement 8: Report step

**User Story:** As a user, I want one obvious way to take the result away.

#### Acceptance Criteria

1. THE step 3 section SHALL contain one primary button "Download report", a format choice (Markdown, CSV, JSON), and a one-line description of what the report contains.
2. WHEN there are no valid appointments, THE button SHALL be disabled and a visible message SHALL explain why, linked with `aria-describedby`.
3. THE report content SHALL be unchanged from the `timequake` spec.

### Requirement 9: How this was computed

**User Story:** As a sceptical reader, I want provenance available but out of the way.

#### Acceptance Criteria

1. THE page SHALL end with one visible sentence saying the data comes from two pinned tzdata packages and that the browser's own time zone data is never used.
2. BELOW that sentence THE page SHALL have a disclosure titled "How this was computed", closed by default, containing for each release the package, source, SHA-256, and `tzdata.zi` header.

### Requirement 10: First-run help

**User Story:** As a first-time user, I want a short legend for the markers and colour.

#### Acceptance Criteria

1. NEAR the top of step 2, THE page SHALL show the How_To_Read_Note: three lines explaining the ring, the diamond, and amber.
2. THE note SHALL have a "Got it" button that hides it for the rest of the session. Dismissal SHALL be kept in memory only and SHALL NOT use any storage API.

### Requirement 11: Language and accessibility

#### Acceptance Criteria

1. THE UI SHALL say "local time" where it previously said "wall clock".
2. EVERY label SHALL make sense when read alone by a screen reader.
3. UNTRUSTED text (titles, imports) SHALL be rendered with `textContent` only.
4. THE palette rules of `product.md` SHALL hold, and `test/contrast.test.ts` SHALL cover every new colour pair.
5. MOTION SHALL occur only on comparison-result changes, last at most 300 ms, and be absent under `prefers-reduced-motion`.
6. THE live region SHALL keep announcing the number of moved appointments after each comparison change.

### Requirement 12: Constraints

#### Acceptance Criteria

1. THE rework SHALL add no runtime dependency and SHALL make no network call.
2. THE `src/core/` layer SHALL NOT import from `src/ui/` or read JSON.
3. THE rework SHALL NOT hardcode any verdict, offset, abbreviation, or explanation for a specific zone.
