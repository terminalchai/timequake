---
inclusion: always
---

# Product: TimeQuake

TimeQuake is a static browser tool that shows which scheduled appointments move in UTC when the IANA tz database is upgraded from release 2026a to 2026b. It is a Kiroween "Frankenstein" entry: versioned tz data extracted at build time, stitched to a browser-side resolver and a product-grade UI.

## Audience

Scheduling and platform engineers who need to know, before rollout, which stored appointments will land at a different instant after a tzdata upgrade. The page must also make sense to someone who has never seen it, such as a judge watching a three-minute video.

## MVP scope

- One page, read top to bottom: 01 The problem, 02 What changed, 03 Your schedule (the workbench: schedule actions on top, then the results block "What moves"), 04 Take the report. A sticky nav marks the section on screen with `aria-current`, and each story section ends with one next action. After a confirmed import or "Reset sample" the page scrolls to the results summary and moves focus to it.
  1. **Your schedule**: a sample is preloaded. Actions: "Use my own schedule" (a guided panel: drop or choose a .csv or .json file, or paste; an example table; "Check import" shows "N appointments found, M skipped" with the reasons and Replace or Cancel, and nothing changes before Replace), "Add appointment", "Reset sample". "Export current schedule" is a quiet group inside the panel.
  2. **What moves**: the answer. A results summary leads: the verdict sentence and four tiles (Moves, Needs a check, Shifts elsewhere, No change) with large counts, a one-line meaning each, amber for moves and cyan for a check or elsewhere, always with text. The tiles are the filter (`aria-pressed`), with "Show all". Then one appointment list: each row reads title, local date and time and zone, the outcome as a plain phrase ("Moves 1 hour earlier"), and before and after as readable UTC times (the date only when the two instants fall on different UTC dates), with a before/after track beside it. ISO instants stay in the table view, the reports and the panel. The panel leads with the answer (headline, two large times with the shift between them, one sentence), then disclosures (Why it moves open; What other people see; Before and after in detail). It never scrolls inside the page: it stops being sticky when it is taller than the viewport.
  3. **Take the report** (04): one statement and one action, "Download report", with a format choice (Markdown, CSV, JSON).
- Two pinned releases only: tz 2026a (Python `tzdata` 2026.1) and tz 2026b (`tzdata` 2026.2).
- Every zone and alias in the two packages is bundled and compared; `scripts/zones.json` is only the short "common zones" group shown first in the zone picker. The page says, from the data, which zones behave differently between the releases (offset or abbreviation, over 1900 to 2199, the editor's date range) and never names a zone in code.
- No server, no accounts, no network calls at runtime.

Out of scope unless the user asks: more releases, recurring events, calendar sync, a framework rewrite.

## Reference demo

2026-12-04 09:00 in `America/Vancouver` resolves to `2026-12-04T17:00Z` under 2026a and `2026-12-04T16:00Z` under 2026b (shift -60 min). The sample schedule must keep this appointment. Tests assert these values against the bundled data; app code never hardcodes them.

## UX rules

- Cool ink palette with a pale mint accent for selection, focus, and primary actions. Amber is reserved for appointments whose UTC moment moves and is always paired with text ("Moves -60 min"). Cyan marks the two other kinds of effect and is also always paired with text.
- Every valid appointment has exactly one outcome (Shifts elsewhere is not counted as affected): **Moves** (the UTC moment differs), **Needs a check** (same moment, but the local time goes from, say, twice to once, or the reverse), **Shifts elsewhere** (same moment, but a clock in another zone of the schedule reads differently), or **No change**. Counts, header, filter, badges, panel text, table, live region and report all use these names and the same classification.
- The comparison runs on launch and stays live. The header states the result as a sentence that counts only appointments that move or need a check ("3 of 8 appointments are affected: 2 move, 1 needs a check." / "Nothing moves." / "Nothing is affected."), amber only when something moves. A second, quieter sentence reports Shifts elsewhere separately ("4 more keep their moment but show a different local time on clocks in America/Vancouver."), because it assumes someone in the changed zone attends; it is absent when there are none.
- Rule descriptions and other-zone times come from the datasets and must be true: a stated offset is the one in force (or the text says the local time is skipped), and a stated next change always goes to a different offset. A skipped or repeated local time is named in the headline and consequence.
- Removing an appointment shows an inline "Removed <title>. Undo" notice. An excluded row says why on the row itself. Step 1 wording follows the schedule's source (sample, imported, edited, empty).
- The explanation panel reads in this order: plain headline, one consequence sentence, why (heading fits the outcome), what other people see, then the before and after cards as detail. Why-text and other-zone times are derived from the two bundled datasets, never written per zone.
- "What changed in tz 2026b" is a card in the header, beside the verdict at 1200 px and wider, and under it (collapsed to one line, expandable) on narrower screens: one line ("N of M zones behave differently between tz 2026a and tz 2026b"), the compared range, then each differing zone with its first difference and description. Its description is release-level (what each release does in the year after the first difference) and never refers to an appointment. It is open by default only at 1200 px and wider and only when three or fewer zones differ. Each zone has "Show my appointments in this zone" (filters the list) or "None of your appointments use this zone." Aliases are grouped under their zone and not counted separately.
- The zone field is a type-to-filter picker (native input with a datalist). Text is matched case-insensitively and by last path segment; one match is rewritten to the canonical name, several become "Did you mean" buttons, none reads "<zone> is not in tz 2026a or tz 2026b."
- Plain language: say "local time", not "wall clock"; say "moves", not "shifted", in headlines; explain gap as "this local time does not exist that day (clocks jump forward)" and overlap as "this local time happens twice that day (clocks go back)", with the technical term as secondary text.
- Provenance sits in a closed "How this was computed" disclosure at the bottom, under one visible sentence that says the browser's own time zone data is never used.
- A compact legend strip above the list names the ring, the diamond, amber and cyan; a small "How to read this" disclosure holds the full sentences and can be dismissed. Dismissal lives in memory only.
- The page is centred in a container of at most 1280 px. Under "What moves" at 1440 x 900 and 1024 x 768, the verdict, the four tiles, the first appointment row and the explanation headline must be visible without scrolling.
- At 767 px and below every interactive control is at least 44 px tall.
- Lists of more than 50 rows are shown in pages of 50 with a visible count; a filter with no matches says so and offers a way back to All.
- Times, offsets, and shifts use tabular numerals.
- Motion tells the story and is the product's identity: the hero instrument draws and the "after" marker slips by the shift of the first moved appointment; sections reveal on scroll; "What changed" counts up and draws a lane strip per differing zone; rows, the panel, changed digits and dial hands animate in the tool. Entrances last 400 to 700 ms with one entrance easing; hover and press about 200 ms. Only transform, opacity and stroke-dashoffset are animated; scrolling stays native. No animation library.
- Content is visible by default. The hidden "pending" state is applied by script only after IntersectionObserver is confirmed and reduced motion is off. Under `prefers-reduced-motion` everything is static and visible. A "Pause motion" control works without an OS setting, and the marquee also pauses on hover and focus.
- Story sections contain no hardcoded zone names, counts or shifts: they read from the release diff and the comparison.
- Type: Bricolage Grotesque (display) and Hanken Grotesk (body), bundled latin subsets under the OFL; monospace with tabular numerals for data. The paper section ("01 / The problem") is warm off-white with ink text and has its own contrast pairs in the contrast test.
- Every control is keyboard-operable with a visible focus ring and a programmatic label.
- Untrusted text (titles, imports) is rendered with `textContent`, never `innerHTML`.
