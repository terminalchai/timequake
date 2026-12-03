# Requirements: Flow and clarity

## Introduction

The story half of the page reads well. The tool half still reads like a form with dense technical rows. A first-time visitor should arrive, understand the problem in ten seconds, see the answer for the sample schedule as a few big numbers, click one appointment and understand it at a glance, swap in their own schedule without reading a format spec, and leave with the report. At every point the page says where the visitor is and what the next action is.

Every earlier capability stays: editing, validation, import with normalisation, the zone picker, the zone filter, paging, undo, three report formats, the table view, the live region, `#demo`, the skip links, "Pause motion", and static content under reduced motion. The visual system and motion rules stay.

## Requirements

### Requirement 1: Place and next action

1. THE nav SHALL mark the section on screen: exactly one link carries `aria-current="true"` and a visible marker. IT SHALL use an IntersectionObserver, not scroll listeners that read layout. WHEN nothing is observable, no link SHALL be marked.
2. THE end of "01 / The problem" and of "02 / What changed" SHALL each carry one clear next action in the existing arrow button style.
3. AFTER a successful import (once the user confirms it) and after "Reset sample", THE page SHALL scroll to the results summary, move focus to it, and the live region SHALL carry the new verdict.

### Requirement 2: The answer leads the tool

1. THE results area SHALL open with the verdict sentence and four stat tiles: Moves, Needs a check, Shifts elsewhere, No change. Each tile SHALL show a large count, its label and a one-line meaning, SHALL use the existing semantic colours and ALWAYS carry text, and SHALL be a toggle button with `aria-pressed` that filters the list to exactly those appointments. An "All" control SHALL stay.
2. A count that changes SHALL roll (not under reduced motion or when paused).
3. THE legend SHALL live inside the "How to read this" disclosure. THE zero-match messages and the zone filter SHALL stay.

### Requirement 3: Rows read at a glance

1. EACH row SHALL show: the title; the local date and time and zone in reading form; the outcome as a plain phrase at reading size taken from the explain functions (for example "Moves 1 hour earlier"); and before and after as times a person reads ("17:00 UTC then 16:00 UTC"), in monospace with tabular numerals, with the date shown on a side only when the two instants fall on different UTC dates.
2. THE full ISO instants SHALL remain in the table view, the reports and the explanation panel's detail section, and SHALL NOT be shown in the row.
3. THE mini timeline SHALL stay only if it earns its space; where it stays, the before and after markers and the gap between them SHALL be clearly visible.
4. EDIT and Remove SHALL be quiet icon-plus-label controls with accessible names, at least 44 px high on phones, reachable by keyboard.
5. THE selected row SHALL be unmistakable by more than a border colour. Rows that are not affected SHALL be quieter than affected rows.

### Requirement 4: The explanation panel does not scroll inside the page

1. THE panel SHALL have no inner scroll container. In its default state it SHALL fit in 900 px of height.
2. IT SHALL lead with one compact answer: the headline, then before and after as two large times side by side with their release labels and a shift label between them, then the one-sentence consequence.
3. "Why it moves" (open by default), "What other people see" and "Before and after in detail" SHALL be disclosures. WHEN the panel is taller than the viewport it SHALL stop being sticky and scroll with the page.
4. ON phones, where the panel sits under the selected row, "Back to this row" SHALL stay and opening a row SHALL bring the panel's headline into view.

### Requirement 5: Your schedule is an invitation

1. "Use my own schedule" SHALL open a guided panel: a drop zone that accepts a dropped or chosen `.json` or `.csv` file (keyboard operable; the native input stays as the accessible control) and "or paste" as the second option; the format explained by a small example table of two rows, with "Download CSV template" as the one helper action; "Export current schedule" as a quieter group.
2. AFTER parsing, THE panel SHALL show a preview, "N appointments found, M skipped", with the reasons, and Replace and Cancel. NOTHING SHALL change in the store until Replace. THE existing limits and messages SHALL stay.
3. THE schedule actions (count loaded, Use my own schedule, Add appointment, Reset sample) SHALL sit in the header of one workbench section that also holds the results, so the visitor reaches results without scrolling past a thin strip. THE anchors `#step-schedule` and `#step-moves` SHALL keep working and the sections SHALL be renumbered.

### Requirement 6: Small things

1. THE pager SHALL belong to the visual system and read "Page X of Y" with the range.
2. ON phones a compact version of the hero instrument SHALL appear between the headline and the paragraph, in the first screen at 390 px.
3. THE closing band SHALL be one statement and one action.

### Requirement 7: Constraints

1. NO new runtime dependency; untrusted text only through `textContent`; no hardcoded zone name, count or verdict; amber means moves and cyan means a check or elsewhere, always with text; only transform and opacity animate within the existing tokens; reveal rules from the last fix apply to every new armed element.
2. NO horizontal overflow at 1920, 1440, 1024, 768 and 390 px; touch targets of at least 44 px on phones; heading order valid; axe clean in the new states; gzipped JavaScript under 110 kB.
