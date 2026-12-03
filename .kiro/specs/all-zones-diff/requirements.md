# Requirements Document

## Introduction

TimeQuake bundled 34 hand-picked zones, so a schedule with any other zone was excluded and the user had to trust that the list happened to include everything that changed. This feature bundles every zone in the two pinned tzdata packages, computes from the data which zones behave differently between tz 2026a and tz 2026b, and shows that result.

The `timequake`, `guided-flow` and `accuracy-review` specs stay as written. Where this spec changes behaviour they specified (the curated zone list, the `select` zone field, the unknown-zone message), this spec wins.

## Glossary

- **Name**: any zone identifier present as a TZif file in a wheel: canonical zones and links (aliases such as `US/Pacific`).
- **Link**: a Name that the `tzdata.zi` file of a release declares as an alias (`L <target> <alias>`).
- **Zone entity**: a Name that is not grouped under another. A Link is grouped under its target when both releases link it to the same target and the Link's compiled data equals the target's in both releases. Every other Name is its own Zone entity.
- **Window**: the supported date range, from 1900-01-01T00:00Z to 2199-12-31T23:59Z (the years the schedule editor accepts).
- **Differs**: a Zone entity differs when there is an instant in the Window at which the UT offset or the abbreviation in force is not the same under the two releases.
- **First difference**: the earliest such instant.
- **Release diff**: the result of comparing the two Datasets over the Window: the differing Zone entities, the Names added and the Names removed.
- **Common zones**: the short list in `scripts/zones.json`, shown first in the zone picker.
- Terms defined in earlier specs (Dataset, Comparator, Store, Resolver, Outcome) keep their meaning.

## Requirements

### Requirement 1: Every zone is bundled

#### Acceptance Criteria

1. THE Data_Builder SHALL compile every TZif file under `tzdata/zoneinfo/` of each wheel, canonical zones and links alike, and SHALL NOT use a curated list to decide which zones to compile.
2. THE number of compiled Names per release SHALL equal the number of TZif files in that wheel.
3. A Link's compiled data SHALL equal its target's compiled data, for every `L` line in the release's `tzdata.zi`.
4. THE Data_Builder SHALL keep the SHA-256 check and both release-label checks exactly as before.
5. THE bundle SHALL store each distinct compiled zone once and map each Name of each release to it.
6. THE page's total gzipped JavaScript SHALL stay under 400 kB. THE build SHALL record raw and gzipped sizes of the data and the built JavaScript.
7. THE Data_Builder SHALL record, per release, the Link declarations of `tzdata.zi`, and SHALL record `scripts/zones.json` as the Common zones, failing when a Common zone is not in both releases.
8. THE resolver results for the 34 previously bundled zones SHALL be unchanged.
9. A Name present in only one release SHALL remain supported, with the other side `absent`.

### Requirement 2: Release diff from the data

#### Acceptance Criteria

1. THE core SHALL provide a pure function that compares two Datasets over the Window and returns, for every differing Zone entity: the Name, its grouped aliases, the First difference, whether the difference continues to the end of the Window or ends (and when), and a plain description.
2. A Zone entity SHALL be reported as differing if and only if the UT offset or abbreviation in force differs at some instant of the Window.
3. THE First difference SHALL be the earliest instant of the Window at which they differ.
4. A Name whose compiled data differs but whose behaviour does not differ in the Window SHALL NOT be reported.
5. THE description SHALL be built with the same rule-description code as the explanation panel, with no zone-specific or release-specific text. WHEN only the abbreviation differs, THE description SHALL say so.
6. THE result SHALL list the Names added and the Names removed between the releases, and the number of Zone entities compared.
7. Links grouped under a differing Zone entity SHALL be listed under it and SHALL NOT be counted separately.
8. THE function SHALL NOT depend on which zones the schedule uses or on any expected answer.

### Requirement 3: Where the diff appears

#### Acceptance Criteria

1. NEAR the top of step 2, THE page SHALL show a "What changed in tz 2026b" block with one line: "N of M zones behave differently between tz 2026a and tz 2026b", where N and M count Zone entities, and the Window.
2. THE block SHALL list each differing Zone entity with its First difference date, its description and its aliases. THE list SHALL be collapsed behind the one line when it has more than three entries, and open otherwise.
3. WHEN N = 0 THE block SHALL say that no zone differs and show no list.
4. EACH listed zone SHALL have a "Show my appointments in this zone" action that filters the appointment list to appointments whose zone is that zone or one of its aliases, WHEN there is at least one such appointment. OTHERWISE THE entry SHALL read "None of your appointments use this zone." and have no action.
5. WHEN the zone filter is active THE list SHALL show which zone it is filtered to and offer "Show all appointments". Open and excluded rows stay visible, as with the outcome filter.
6. THE header sentences and the outcome analysis SHALL keep their meaning and SHALL still be computed against the zones of the schedule.
7. THE Names added and removed SHALL be mentioned when there are any.
8. "How this was computed" SHALL state how many Zone entities and how many Names were compared, and the Window.

### Requirement 4: Report

#### Acceptance Criteria

1. THE Markdown report SHALL have a "Zones that differ between the releases" section with the same lines as the page.
2. THE CSV report SHALL add comment rows before the table header with the number of Zone entities compared, the number that differ, the Window, and one row per differing zone. The table itself SHALL be unchanged.
3. THE JSON report SHALL add a `releaseDiff` object. Existing fields SHALL be unchanged and `parseJsonReport` SHALL still return an equal Comparison.

### Requirement 5: Zone picker

#### Acceptance Criteria

1. THE zone field SHALL be a native text input with a `datalist`, so that typing filters the options and the field is fully keyboard operable, labelled "Time zone", and described by its error when invalid.
2. THE options SHALL list the Common zones first, then every other Name, once for the whole page.
3. THE entered value SHALL be validated against the bundled Names. AN unknown value SHALL give the message "<zone> is not in tz 2026a or tz 2026b." and exclude the row.
4. Aliases such as `US/Pacific` and `Asia/Calcutta` SHALL be accepted by the picker and by import.

### Requirement 6: Performance

#### Acceptance Criteria

1. THE full Release diff SHALL complete in under 2 seconds in the test environment. IF it cannot, THEN it SHALL be computed at build time and bundled, with a test that the bundled result equals a fresh computation.
2. THE initial comparison of 1000 appointments across random zones SHALL complete in under 5 seconds in the test environment.

### Requirement 7: Constraints

#### Acceptance Criteria

1. THE app SHALL add no runtime dependency.
2. THE app SHALL make no network call at runtime unless the data had to move to a same-origin static file; the steering text SHALL say which is true.
3. UNTRUSTED text SHALL be rendered with `textContent` only.
4. THE palette, reduced-motion and overflow rules of the earlier specs SHALL hold at 1440, 1024, 768 and 390 px.

### Requirement 8: Filters never hide what was just put in

#### Acceptance Criteria

1. WHEN the schedule is replaced (import or Reset sample), THE zone filter SHALL be cleared and the outcome filter SHALL be reset to All.
2. WHEN an appointment is added and the zone filter or the outcome filter would hide it, THE filter that would hide it SHALL be cleared. A filter that does not hide it SHALL stay.
3. THE zone filter bar SHALL have a visible, keyboard-reachable "Show all zones" control.
4. WHEN a filter is cleared automatically, THE live region SHALL say which filter was cleared.
