# Requirements Document

## Introduction

A hands-on review of the running app found places where the page says something that is not true, hides a real effect, or loses user data. This spec fixes them. It adds one new idea, the **outcome** of an appointment, and makes the header, row badge, filter, headline, consequence, why-text, table, live region and report all use it.

The `guided-flow` and `timequake` specs stay as written. Where this spec changes behaviour they specified (the header sentence, the filter, the panel headings and headline wording, the Remove button, the report wording), this spec wins.

Each fix is reproduced first by a test that fails against the code as it stood, then fixed.

## Glossary

- **Moment**: the UTC instant of an appointment under one release.
- **Outcome**: exactly one of four kinds per valid appointment, in this priority order:
  - **Moves**: the moment differs between the releases.
  - **Needs a check**: the moment is the same but the resolution status differs (for example overlap to exact), or a zone is missing from a release.
  - **Shifts elsewhere**: the moment and status are the same, but on a clock in at least one other zone of the schedule the same moment shows a different local time under the two releases.
  - **No change**: none of the above.
- **Affected**: Moves or Needs a check. Shifts elsewhere is **not** affected: it depends on the assumption that someone in the changed zone attends, so it is reported separately.
- **Elsewhere zones**: the distinct zones whose clocks read differently, over all Shifts elsewhere appointments, in order of first appearance.
- **Schedule zones**: the distinct zones of the valid appointments in the schedule.
- **Rule description**: the text, derived only from the two datasets, of which offset is in force and what the next offset change is.
- **Skipped**: the resolution status `gap`.

## Requirements

### Requirement 1: Honest outcome counts

#### Acceptance Criteria

1. THE app SHALL classify every valid appointment into exactly one Outcome from the Comparison and the two Datasets, with no hardcoded zone or release text.
2. THE header sentence SHALL read "N of M appointments are affected: A move, B need a check." where N = A + B, listing only non-zero kinds, with correct singular forms ("1 of 1 appointment is affected: 1 moves."). WHEN N = 0 and some appointment shifts elsewhere it SHALL read "Nothing moves."; WHEN N = 0 and none does it SHALL read "Nothing is affected."; WHEN M = 0 it SHALL read "No valid appointments to compare."
3. BELOW the header sentence, in a visually quieter style, THE page SHALL show a second sentence when at least one appointment shifts elsewhere: "C more keep their moment but show a different local time on clocks in <zones>." ("1 more keeps its moment but shows ..."), listing up to three Elsewhere zones and then "and K more zones". WHEN C = 0 the second sentence SHALL be absent.
4. THE counts in the header, the filter, the live region, the table view and the report SHALL come from the same classification. Affected + Shifts elsewhere + No change SHALL equal M.
5. THE filter SHALL offer All, Affected, Shifts elsewhere and No change, each with a count. Affected SHALL contain Moves and Needs a check only.
6. THE header SHALL be amber only when A > 0. Needs a check and Shifts elsewhere SHALL use the neutral cyan accent, never amber, and SHALL always carry their name as text.

### Requirement 2: Shifts elsewhere

#### Acceptance Criteria

1. FOR an appointment with equal moments and equal statuses, THE app SHALL compare its moment on the clock of every other Schedule zone under the matching Dataset. WHEN any zone shows a different local time, THE Outcome SHALL be Shifts elsewhere.
2. THE headline SHALL read "Same moment, but it shifts on clocks in <zones>", listing up to three zones and then "and N other zones".
3. THE consequence SHALL say that nothing changes in the appointment's own zone and that the same moment reads differently in the listed zones. It SHALL NOT say that nobody sees a difference.
4. THE panel's "What other people see" SHALL list every differing zone first (at least three zones are shown).
5. THE Why heading SHALL be "Why it shifts elsewhere" and SHALL describe, per differing zone, the rule difference from the Datasets.
6. THE row badge SHALL read "Shifts elsewhere".

### Requirement 3: Correct rule description

#### Acceptance Criteria

1. THE stated current offset SHALL equal the offset the Datasets give at the resolved instant, except for a Skipped time, where the stated offset is the offset from before the jump and the text SHALL say that the local time is skipped.
2. THE stated next change SHALL be an offset change whose new offset differs from the stated current offset.
3. FOR a Skipped time, THE description SHALL name the date of the jump and both offsets, and SHALL say which offset is applied.
4. THE date after "From" SHALL be given only when the two releases' offsets differ at the first release's resolved instant. Otherwise a neutral lead is used.
5. WHEN either release's status is not exact, THE headline SHALL end with the status (for example "Moves 1 hour earlier, and this local time does not exist under tz 2026a"), and THE consequence SHALL state it in plain words and SHALL NOT say "the local time stays" for a skipped time.
6. THE panel SHALL show the two per-release offset lines using the same wording rules (skipped times are described as skipped).

### Requirement 4: Headings and notes that fit the outcome

#### Acceptance Criteria

1. THE Why heading SHALL be "Why it moves" for Moves, "Why the reading changes" for Needs a check, "Why it shifts elsewhere" for Shifts elsewhere, and "What the data says" for No change.
2. WHEN both releases give the same non-exact status and nothing else changes, THE row and the panel SHALL show a neutral note: "This local time does not exist that day under both releases." or "This local time happens twice that day under both releases." The Outcome stays No change.

### Requirement 5: State-dependent copy

#### Acceptance Criteria

1. THE step 1 sentence SHALL depend on the schedule source: sample, imported, edited, or empty, and SHALL not call an empty or edited schedule a loaded sample.
2. THE count line SHALL read "The schedule is empty." when there are no rows.
3. AN import result message SHALL disappear on the next schedule change.

### Requirement 6: Undo remove

#### Acceptance Criteria

1. WHEN a Row is removed, THE app SHALL show an inline notice "Removed <title>." with an "Undo" button, reachable by keyboard, and SHALL announce the removal in the live region.
2. "Undo" SHALL restore the appointment's fields at its former position and, when it was selected, the selection. After undo, focus SHALL go to the restored Row.
3. THE notice SHALL disappear on the next schedule change (add, edit, import, reset, another removal) or after undo.
4. REMOVING and then undoing SHALL return the same schedule.

### Requirement 7: Excluded rows say why

#### Acceptance Criteria

1. A zone missing from the bundled datasets SHALL produce the message "<zone> is not in the bundled zone list."
2. AN excluded Row SHALL show its first error message in the Row without being opened, and its accessible name SHALL include it.
3. THE import result message SHALL state how many appointments were excluded.

### Requirement 8: Report agrees with the page

#### Acceptance Criteria

1. ALL three report formats SHALL use the Outcome names of the page: Moves, Needs a check, Shifts elsewhere, No change.
2. THE report SHALL add the headline and the why-text for every appointment that is affected or shifts elsewhere. Markdown SHALL have the summary line (affected count), the elsewhere sentence on its own line, a section "Affected appointments" (Moves, Needs a check) and a separate section "Shifts elsewhere". CSV SHALL have extra columns at the end and a `# summary` row with both sentences. JSON SHALL have an `analysis` array and, in `summary`, `outcomes`, `affectedCount`, `elsewhereCount`, `outcomeSummary` and `elsewhereSummary`.
3. EXISTING CSV columns and JSON fields SHALL be kept, and `parseJsonReport` SHALL still return an equal Comparison.

### Requirement 9: Tests

#### Acceptance Criteria

1. EACH fix SHALL have a test that failed before the fix.
2. THE suite SHALL contain properties for: header counts equal per-kind row counts and sum to the total; the rule description; No change only when moment, status and every Schedule-zone reading are identical; remove followed by undo returns the same schedule.
3. THE usage log SHALL record only the failures actually observed before the fix, with the counterexample printed.

### Requirement 10: Row name and badge

#### Acceptance Criteria

1. A Row's accessible name SHALL state its outcome once: the headline alone when it already starts with the outcome name ("Moves 1 hour earlier"), otherwise "<Outcome>: <headline>".
2. THE "Needs a check" badge SHALL read exactly that, with the status change (for example "overlap -> exact") as separate text beside it. Badges SHALL NOT wrap, at 1024 px and 390 px.