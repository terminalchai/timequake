# Requirements Document

## Introduction

The owner found the page still confusing and flat: it works, but it reads like a form. They asked for motion, scroll storytelling and a memorable visual identity, with an editorial landing page as the feel to aim for (not as a source of assets, text, logo or layout). The direction is **an instrument that tells a story**: editorial type over a precise measuring instrument. The story comes first and the tool is handed over after it.

Every earlier feature and behaviour stays. This spec replaces the earlier motion rule ("motion only on comparison-result changes, at most 300 ms") and the first-screen layout (header with a card in a side column). Where it changes anything the earlier specs said, this spec wins.

## Glossary

- **Story sections**: the hero, the marquee, "01 / The problem", "02 / What changed" and the closing band.
- **Tool sections**: "03 / Your schedule", "04 / What moves" and "05 / Take the report".
- **Reveal**: an element entering the view with an opacity and short translate.
- **Pending**: the hidden state of an element that will be revealed. It is applied by script only.
- **First moved appointment**: the first entry of the comparison whose outcome is Moves.
- **Lane strip**: for one differing zone, two lanes (old rules, new rules) over the window from before the first difference to a year after it.
- **Motion off**: the state of the page when the system asks for reduced motion or the user pressed "Pause motion".

## Requirements

### Requirement 1: Page structure

#### Acceptance Criteria

1. THE page SHALL be one page with these parts in order: a slim sticky nav; the hero; the marquee strip; "01 / The problem" on a paper-coloured section; "02 / What changed"; "03 / Your schedule"; "04 / What moves"; the closing band holding "05 / Take the report"; "How this was computed" and the footer.
2. THE nav SHALL show the mark, the name, links to the sections and one primary action "Check my schedule" that jumps to the tool. A progress bar SHALL sit on the nav's lower edge and fill as the page scrolls.
3. EACH section SHALL carry an eyebrow with its number and name ("01 / The problem").
4. THE heading order SHALL stay valid: one h1 (the hero headline), then h2 for each section.
5. THE hero SHALL have a visible "Skip the intro" link that moves the user to the tool, and the skip link at the top of the page SHALL still lead to the first appointment area. THE `#demo` link SHALL still focus the first moved row.

### Requirement 2: The hero

#### Acceptance Criteria

1. THE hero SHALL have a very large headline, one supporting sentence (the product sentence), the verdict sentences of the earlier specs, and two actions: "See what moves" and "Check my schedule".
2. THE hero SHALL contain an SVG instrument: a calm trace, a quake, a before marker (ring) and an after marker (diamond). THE after marker SHALL be displaced from the before marker by exactly the shift in minutes of the first moved appointment times the instrument's scale, and the shift and scale SHALL be exposed as attributes.
3. WHEN no appointment moves, THE markers SHALL coincide and the instrument SHALL say so.
4. THE instrument SHALL be drawn from the comparison and SHALL redraw when the schedule changes.

### Requirement 3: Marquee

#### Acceptance Criteria

1. THE marquee SHALL show facts computed from the data: zones compared, zones that differ, appointments affected out of the total, and the release pair.
2. THE facts SHALL update when the schedule changes.
3. THE marquee SHALL move slowly and SHALL pause while hovered, while it contains focus, and when motion is off. THE duplicated copy used for the loop SHALL be hidden from assistive technology.

### Requirement 4: The problem

#### Acceptance Criteria

1. THE section SHALL be on a warm paper background with ink text, one large sentence revealed word by word, later words in a dimmer tone, saying in plain words that stored local times become real moments through a rulebook that gets updated, and that an update can move the moment.
2. ALL colour pairs on the paper section SHALL pass the contrast test.

### Requirement 5: What changed

#### Acceptance Criteria

1. THE section SHALL show the count of differing zones against zones compared as a large number that counts up when it enters the view.
2. FOR each differing zone THE section SHALL show a lane strip: two lanes, the old rules and the new rules, that run together and then separate at the first difference, with dates and offsets labelled, built only from the release diff. THE lane strip SHALL have a text alternative that lists the same dates and offsets.
3. THE strip SHALL reveal as the user scrolls, driven by scroll position.
4. THE "Show my appointments in this zone" action, the "None of your appointments use this zone." text, and the added and removed names SHALL live in this section.
5. THE headline and the list SHALL be arranged with the headline sticky on the left and the zones scrolling on the right at 1024 px and wider, each zone separated by a line that draws itself.

### Requirement 6: Tool sections

#### Acceptance Criteria

1. THE three steps SHALL keep every earlier feature and shall be restyled to the same system.
2. ROWS SHALL enter with a short stagger. SELECTING a row SHALL transition the explanation panel instead of swapping it instantly. WHEN a time in a row or in the panel changes, THE digits that changed SHALL roll to the new value. THE explanation panel's clocks SHALL animate their hands to position.

### Requirement 7: Closing band

#### Acceptance Criteria

1. THE closing band SHALL have one large line and the report action (the format choice, the description and "Download report" of the earlier spec), followed by the "How this was computed" disclosure and a footer.

### Requirement 8: Motion system

#### Acceptance Criteria

1. THE motion code SHALL be one small module with: reveal on enter (opacity and translate, optional stagger); word-by-word headline reveal; count-up; SVG line draw; scroll progress; marquee control; and scroll-linked progress for the lane strip. IT SHALL use CSS scroll-driven animations (`animation-timeline`) where supported, behind `@supports`, and an observer or animation-frame fallback otherwise. NO animation library SHALL be used.
2. ONLY transform and opacity (and stroke-dashoffset for SVG) SHALL be animated. THERE SHALL be no scroll hijacking.
3. TIMING SHALL come from custom properties: about 200 ms for hover and press, 400 to 700 ms for entrances, one easing curve for entrances and one for exits.
4. CONTENT SHALL be visible by default. THE Pending state SHALL be applied by script only after it has confirmed it can observe. WHEN `IntersectionObserver` is missing, ALL content SHALL be visible and static.
5. WITH reduced motion (system setting), EVERYTHING SHALL be static and fully visible: no marquee movement, no count-up (the final number is shown), no draws, no digit roll.
6. A visible "Pause motion" control SHALL stop the marquee and any looping animation, SHALL be keyboard reachable, SHALL announce its state, and SHALL work when the user has no system preference. NOTHING SHALL flash, and nothing SHALL loop forever except the marquee.

### Requirement 9: Visual system

#### Acceptance Criteria

1. THE page SHALL use one bundled display typeface and one body typeface, self-hosted from npm packages with an open licence, latin subset, `font-display: swap`, with the licence files in the repository and the licences listed in the README. NO font CDN SHALL be used. THE monospace stack SHALL stay for instants and offsets, with tabular numerals.
2. THE semantic colours stay: amber means moves and comes with text; cyan means needs a check or shifts elsewhere; mint is the brand accent.
3. THE layout SHALL use a 12-column grid in the 1280 px container, generous vertical spacing, eyebrows with section numbers, and hairlines that draw in.
4. BUTTONS SHALL be filled (primary) or outlined (secondary), each with an arrow that moves a few pixels on hover and focus.

### Requirement 10: Constraints

#### Acceptance Criteria

1. EVERY earlier feature SHALL keep working: editing, validation, import, picker, filters, paging, undo, reports, table view, live region, deep link.
2. THE page SHALL use no new runtime JavaScript dependency. Gzipped JavaScript SHALL stay under 110 kB and fonts under 120 kB.
3. THERE SHALL be no horizontal overflow at 1920, 1440, 1024, 768 and 390 px, touch targets SHALL stay at least 44 px on phones, and axe SHALL be clean including the new sections.
4. UNTRUSTED text SHALL go through `textContent` only. NO zone name, count or shift SHALL be written in the story sections; all of them come from the datasets and the loaded schedule and update when it changes.

## Follow-up: reveal must never hide content that is on screen

Found in a real browser at 375 x 812 after the first build.

### Requirement 11: Armed elements always appear

#### Acceptance Criteria

1. AN armed element (one in a pending state) SHALL be revealed as soon as a small fixed amount of it, about 40 px, or all of it when it is shorter, is inside the viewport, whatever its height. A ratio threshold SHALL NOT be used, because an element taller than the viewport can never reach it.
2. WHEN focus enters an armed element, or an element inside it, or a deep link (`#demo`), the skip link or a nav link targets it or something inside it, IT SHALL be revealed at once, without waiting for the observer.
3. NOTHING that is on screen SHALL stay pending for more than about a second, even when the observer does not report it.
4. THE "02 / What changed" disclosure summary SHALL be a short label for the list it opens, not a second statement of the count that the large count already makes. IT SHALL stay data-driven and correct for no zone, one zone and several.
5. THE appointment explanation SHALL derive its look-ahead wording from its horizon constant, with no literal span in the copy.
