# Requirements Document

## Introduction

TimeQuake is a static browser tool that shows how upgrading the IANA time zone database (tz database) changes the UTC instants of scheduled appointments. A user edits a sample schedule or imports a structured schedule, and TimeQuake resolves every appointment's local wall-clock time to a UTC instant under two pinned, real, versioned datasets: tzdata 2026a (packaged as the Python `tzdata` wheel 2026.1) and tzdata 2026b (packaged as the Python `tzdata` wheel 2026.2). TimeQuake flags appointments whose UTC instant differs between the datasets and presents the result in one focused, accessible before/after timeline with a details view and an exportable report.

TimeQuake is a Kiroween "Frankenstein" entry. It stitches together versioned tz data extracted at build time with a browser-side resolver and a product-grade UI. The scope is a minimal viable product (MVP).

Reference demo case: an appointment on 2026-12-04 at 09:00 in America/Vancouver must resolve to 2026-12-04T17:00Z under tzdata 2026a and to 2026-12-04T16:00Z under tzdata 2026b. These expected values must be confirmed against the pinned dataset contents during implementation. The requirements make no claim about the contents of the 2026b release beyond what the pinned data verifies.

## Glossary

- **TimeQuake**: The static browser application described in this document.
- **Dataset**: One pinned, versioned copy of tz database rules, identified by a tz release label (for example `2026a`) and including Provenance.
- **Dataset_A**: The Dataset derived from tz release 2026a, sourced from the Python `tzdata` wheel version 2026.1.
- **Dataset_B**: The Dataset derived from tz release 2026b, sourced from the Python `tzdata` wheel version 2026.2.
- **Provenance**: Metadata for a Dataset: tz release label, source package name and version, source URL, and SHA-256 hash of the source artifact.
- **Data_Builder**: The build-time tool that extracts zone transition data from the pinned source artifacts, verifies the artifact SHA-256 hashes, and writes Dataset files bundled into the static app.
- **Resolver**: The TimeQuake module that converts a Local_Time and IANA zone identifier into a UTC instant using the transition data of one specified Dataset.
- **Local_Time**: A wall-clock date and time (year, month, day, hour, minute) without an offset.
- **Appointment**: A schedule entry with an identifier, a title, a Local_Time, and an IANA zone identifier.
- **Schedule**: An ordered list of Appointments.
- **Schedule_Editor**: The TimeQuake UI component for adding, editing, and removing Appointments.
- **Importer**: The TimeQuake module that parses JSON or CSV text into a Schedule.
- **Schedule_Serializer**: The TimeQuake module that formats a Schedule as JSON or CSV text accepted by the Importer.
- **Comparator**: The TimeQuake module that resolves every Appointment under Dataset_A and Dataset_B and produces a Comparison.
- **Comparison**: The per-Appointment result containing the UTC instant, UTC offset, and Resolution_Status under each Dataset, plus the Shift.
- **Shift**: The signed difference in minutes between the UTC instant under Dataset_B and the UTC instant under Dataset_A for one Appointment.
- **Shifted_Appointment**: An Appointment whose Shift is not zero, or whose Resolution_Status differs between Dataset_A and Dataset_B.
- **Resolution_Status**: One of `exact` (the Local_Time maps to one instant), `gap` (the Local_Time falls in a skipped interval), or `overlap` (the Local_Time maps to two instants).
- **Timeline**: The single TimeQuake visualization showing each Appointment's UTC instant under Dataset_A and Dataset_B on a shared UTC axis.
- **Details_Panel**: The TimeQuake UI region that shows full Comparison data for one selected Appointment.
- **Report_Exporter**: The TimeQuake module that produces a downloadable report of a Comparison in JSON, Markdown, or CSV.
- **Test_Hook**: A Kiro hook in `.kiro/hooks` that runs the TimeQuake automated test suite on a defined trigger.
- **Steering_Files**: Markdown files in `.kiro/steering` that give Kiro project-specific guidance.
- **Usage_Log**: A Markdown file in the project that records, factually, how Kiro features were used to build TimeQuake.

## Requirements

### Requirement 1: Pinned, Verified Versioned Datasets

**User Story:** As a scheduling engineer, I want TimeQuake to use two real, pinned tz releases with verifiable provenance, so that I can trust the comparison reflects actual tz database data.

#### Acceptance Criteria

1. THE Data_Builder SHALL produce Dataset_A from the Python `tzdata` wheel version 2026.1 and Dataset_B from the Python `tzdata` wheel version 2026.2.
2. WHEN the Data_Builder reads a source artifact, THE Data_Builder SHALL compute the SHA-256 hash of the artifact and compare the hash to the pinned expected value.
3. IF a computed source artifact hash differs from the pinned expected value, THEN THE Data_Builder SHALL stop with a non-zero exit code and an error message naming the artifact.
4. THE Data_Builder SHALL record in each Dataset the tz release label reported by the source artifact.
5. IF the tz release label reported by a source artifact differs from the expected label (`2026a` for Dataset_A, `2026b` for Dataset_B), THEN THE Data_Builder SHALL stop with a non-zero exit code and an error message naming both labels.
6. THE TimeQuake SHALL display the Provenance of Dataset_A and Dataset_B in the user interface.
7. THE Resolver SHALL compute UTC instants exclusively from the transition data of the specified Dataset, independent of the host browser's built-in time zone data.
8. THE TimeQuake SHALL derive every Comparison result from Resolver output, with no precomputed or hardcoded comparison verdicts in application code.

### Requirement 2: Local Time Resolution

**User Story:** As a scheduling engineer, I want each appointment's wall-clock time resolved correctly under a given dataset, including daylight-saving edge cases, so that the shift analysis is accurate.

#### Acceptance Criteria

1. WHEN the Resolver receives a Local_Time and an IANA zone identifier present in the specified Dataset, THE Resolver SHALL return the UTC instant, the UTC offset in minutes, and the Resolution_Status.
2. WHEN the Local_Time falls in a skipped interval of the zone, THE Resolver SHALL return Resolution_Status `gap` and the UTC instant obtained by applying the UTC offset in effect before the transition.
3. WHEN the Local_Time falls in a repeated interval of the zone, THE Resolver SHALL return Resolution_Status `overlap` and the earlier of the two UTC instants as the primary instant, together with the later instant.
4. IF the IANA zone identifier is absent from the specified Dataset, THEN THE Resolver SHALL return an error identifying the zone identifier and the Dataset release label.
5. FOR ALL Local_Times with Resolution_Status `exact`, converting the returned UTC instant back to wall-clock time with the returned offset SHALL produce the original Local_Time (round-trip property).
6. WHEN the Resolver resolves 2026-12-04 09:00 in America/Vancouver, THE Resolver SHALL return 2026-12-04T17:00Z under Dataset_A and 2026-12-04T16:00Z under Dataset_B, and an automated test SHALL assert both values against the bundled Dataset files.

### Requirement 3: Editable Sample Schedule

**User Story:** As a user evaluating TimeQuake, I want a ready-made sample schedule that I can edit, so that I can explore the tool without preparing data.

#### Acceptance Criteria

1. WHEN TimeQuake loads, THE Schedule_Editor SHALL display a sample Schedule that includes the Vancouver demo Appointment on 2026-12-04 at 09:00.
2. WHEN the user adds, edits, or removes an Appointment, THE Schedule_Editor SHALL update the Schedule.
3. THE Schedule_Editor SHALL offer zone identifiers drawn from the zones present in both Dataset_A and Dataset_B.
4. IF the user enters an invalid date, an invalid time, an empty title, or a zone identifier absent from either Dataset, THEN THE Schedule_Editor SHALL display an inline error message associated with the invalid field and exclude the invalid Appointment from the Comparison.
5. WHEN the user activates the reset control, THE Schedule_Editor SHALL restore the sample Schedule.

### Requirement 4: Structured Import

**User Story:** As a scheduling engineer, I want to import my schedule as JSON or CSV, so that I can analyze real appointments.

#### Acceptance Criteria

1. WHEN the user provides JSON text conforming to the documented Schedule format, THE Importer SHALL parse the text into a Schedule.
2. WHEN the user provides CSV text with the header columns `id`, `title`, `date`, `time`, and `zone`, THE Importer SHALL parse the text into a Schedule.
3. IF the import text is malformed or contains rows with missing or invalid fields, THEN THE Importer SHALL return error messages that identify each failing row or location and leave the current Schedule unchanged.
4. IF the import text exceeds 1000 Appointments or 1 MB, THEN THE Importer SHALL reject the import with an error message stating the limit.
5. THE Schedule_Serializer SHALL format a Schedule as JSON text and as CSV text that the Importer accepts.
6. FOR ALL valid Schedules, serializing with the Schedule_Serializer and then parsing with the Importer SHALL produce an equivalent Schedule, for both JSON and CSV (round-trip property).
7. THE Importer SHALL treat imported text as data and render imported titles as plain text in the user interface.

### Requirement 5: Comparison

**User Story:** As a scheduling engineer, I want every appointment compared between the two datasets, so that I can see which appointments move after the upgrade.

#### Acceptance Criteria

1. WHEN the user activates the compare control, THE Comparator SHALL resolve every valid Appointment under Dataset_A and Dataset_B and produce a Comparison.
2. THE Comparator SHALL compute the Shift of each Appointment as the UTC instant under Dataset_B minus the UTC instant under Dataset_A, in minutes.
3. THE Comparator SHALL mark an Appointment as a Shifted_Appointment when the Shift is not zero or when the Resolution_Status differs between Dataset_A and Dataset_B.
4. THE Comparator SHALL produce exactly one Comparison entry per valid Appointment, in Schedule order.
5. FOR ALL Schedules, comparing the Schedule with Dataset_A against itself SHALL produce zero Shifted_Appointments (identity property).
6. FOR ALL Schedules, the Comparison of a Schedule SHALL equal the Comparison of any permutation of that Schedule after reordering entries by Appointment identifier (order-independence property).
7. WHEN the Comparison completes, THE TimeQuake SHALL display the count of Shifted_Appointments and the total count of compared Appointments.

### Requirement 6: Timeline and Details

**User Story:** As a user, I want one focused before/after timeline and a details view, so that I can see at a glance and in depth how appointments shift.

#### Acceptance Criteria

1. WHEN a Comparison exists, THE Timeline SHALL display, for each compared Appointment, the UTC instant under Dataset_A and the UTC instant under Dataset_B on one shared UTC axis.
2. THE Timeline SHALL render Shifted_Appointments with the amber shift color plus a non-color indicator (text label or icon with text alternative).
3. THE Timeline SHALL expose each Appointment as a keyboard-focusable control with an accessible name containing the title, the UTC instant under each Dataset, and the Shift.
4. WHEN the user selects an Appointment in the Timeline or the Schedule, THE Details_Panel SHALL display the Local_Time, zone identifier, UTC instant, UTC offset, and Resolution_Status under each Dataset, and the Shift.
5. THE TimeQuake SHALL provide a tabular text alternative of the Comparison containing the same data as the Timeline.
6. WHEN a Comparison result updates, THE TimeQuake SHALL announce the Shifted_Appointment count through an ARIA live region.

### Requirement 7: Report Export

**User Story:** As a scheduling engineer, I want to export the comparison, so that I can share the impact with my team.

#### Acceptance Criteria

1. WHEN a Comparison exists and the user activates an export control, THE Report_Exporter SHALL generate a downloadable report in the selected format: JSON, Markdown, or CSV.
2. THE Report_Exporter SHALL include in every report the Provenance of both Datasets, the generation timestamp, and every Comparison entry.
3. WHILE no Comparison exists, THE TimeQuake SHALL present the export controls in a disabled state.
4. FOR ALL Comparisons, parsing the JSON report SHALL yield Comparison entries equal to the source Comparison (round-trip property).

### Requirement 8: Visual Design and Motion

**User Story:** As a user, I want a polished, legible product interface, so that the tool feels trustworthy and is comfortable to use.

#### Acceptance Criteria

1. THE TimeQuake SHALL use a dark ink background palette with restrained violet accents and reserve amber for Shifted_Appointment indicators.
2. THE TimeQuake SHALL render times, offsets, and Shift values with tabular numerals.
3. THE TimeQuake SHALL meet WCAG 2.2 AA contrast ratios: 4.5:1 for body text and 3:1 for large text and non-text indicators.
4. WHEN a Comparison result appears or updates, THE Timeline SHALL animate the transition with a duration of 300 ms or less.
5. WHILE the user's system requests reduced motion, THE TimeQuake SHALL display Comparison updates without animated transitions.
6. THE TimeQuake SHALL limit animated transitions to Comparison result changes.

### Requirement 9: Responsive Layout and Keyboard Access

**User Story:** As a user on any device, I want the tool to work on mobile and with a keyboard, so that I can use it in any context.

#### Acceptance Criteria

1. WHILE the viewport width is below 768 CSS pixels, THE TimeQuake SHALL present the Schedule_Editor, Timeline, and Details_Panel in a single column without horizontal page scrolling.
2. THE TimeQuake SHALL make every interactive control operable with the keyboard and display a visible focus indicator.
3. THE TimeQuake SHALL use native form controls or ARIA-compliant equivalents with programmatic labels for all inputs.

### Requirement 10: Static Build and Automated Verification

**User Story:** As a developer, I want a static production build and an automated test suite, so that TimeQuake can be served from any static host and its correctness is verified.

#### Acceptance Criteria

1. WHEN the production build command runs, THE TimeQuake build SHALL output static HTML, CSS, JavaScript, and Dataset files that run in a browser with no server-side code.
2. THE TimeQuake test suite SHALL include property-based tests for the round-trip, identity, and order-independence properties in Requirements 2, 4, 5, and 7.
3. THE TimeQuake test suite SHALL include a test that runs the Comparator on the sample Schedule and asserts that the Vancouver demo Appointment is a Shifted_Appointment with a Shift of -60 minutes.
4. THE TimeQuake test suite SHALL run in single-execution mode and exit with a non-zero code on any failure.
5. THE Test_Hook SHALL run the TimeQuake test suite when a source or test file is saved.

### Requirement 11: Kiro Project Artifacts and Documentation

**User Story:** As a hackathon judge, I want genuine Kiro artifacts and clear documentation, so that I can see how Kiro was used and how to run the project.

#### Acceptance Criteria

1. THE TimeQuake project SHALL include requirements, design, and tasks documents under `.kiro/specs/timequake`.
2. THE TimeQuake project SHALL include Steering_Files covering product intent, technical stack, and tz data correctness rules.
3. THE TimeQuake project SHALL include the Test_Hook definition under `.kiro/hooks`.
4. THE Usage_Log SHALL record each Kiro feature used (specs, steering, hooks, and agent sessions) with a factual description of how each was used.
5. THE TimeQuake project SHALL include a README with setup commands, test commands, build commands, Dataset regeneration steps, and known limitations.
6. THE TimeQuake build and setup scripts SHALL write files only inside the project directory, apart from package manager caches.
