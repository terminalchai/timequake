# Design Document

Requirement numbers refer to `requirements.md` in this folder.

## Critique and commitment

The Impeccable brand register was read (not its network script). Its checks applied here:

- **Slop test.** Three words for the product as a physical object: *calibrated, inked, mechanical* (a seismograph chart, a gauge plate). Fonts: Space Grotesk, Inter, Fraunces and the rest of the reflex-reject list are not used. Display is **Bricolage Grotesque** (ink-trap quirks, an inked and slightly mechanical voice), body is **Hanken Grotesk** (calm, wide-open, readable at small sizes). Both are SIL OFL 1.1 variable fonts from `@fontsource-variable`, latin subset, weight axis only: 41,344 B and 34,704 B (76,048 B together).
- **Lane.** The editorial-typographic lane (display type, small labels, ruled separators) is a saturated default. It is used here because the owner asked for it and because the subject is a measuring instrument; the difference is that the page's one memorable thing is the instrument itself (the hero trace and the lane strips), drawn from the data, not an image or a decoration.
- **Motion budget.** One rehearsed entrance (the hero trace and the quake), scroll-linked lanes where the scroll position carries meaning, word reveals only on the four statements that carry the story. Rows and panels use short transitions that explain a state change. No fade-on-scroll of whole sections.

## Modules

- `src/ui/motion.ts` (new): `createMotion(root, env)` returns `{ ready, reveal, words, countUp, draw, progress, lane, pause }`.
  - `env` is `{ reduced: boolean, observer: boolean }` read from `matchMedia` and `window.IntersectionObserver`; tests inject it.
  - `ready` is true only when the observer exists, motion is not reduced and the user has not paused. It adds `motion-ready` to the root. Elements are marked pending (`reveal--pending`) only after that, so nothing is hidden when script fails or the observer is missing.
  - `reveal(el, {stagger})` sets `--i` and observes; on first entry it removes pending and adds `is-in`.
  - `words(el)` wraps each word in `<span class="word" style="--i:n">`, marking the later part dim (`word--dim`), keeping the text identical.
  - `countUp(el, to)` writes the final text at once; when ready it restarts from 0 on entry with `requestAnimationFrame` and always ends on the final text. `update(el, to)` changes the end value.
  - `draw(path)` sets `stroke-dasharray` and `stroke-dashoffset` to the path length, and clears them on entry.
  - `progress(bar)` sets `--progress` from scroll position, or leaves it to CSS where `animation-timeline: scroll()` is supported.
  - `lane(el)` sets `--p` from the element's position in the viewport, or leaves it to CSS where `animation-timeline: view()` is supported.
  - `pause` is a toggle that sets `data-motion="paused"` on the root; CSS stops looping animations under it. Under reduced motion the control is shown disabled with "Motion is off (system setting)".
- `src/ui/hero.ts` (new): `mountHero(root, store, motion)`. Builds the SVG instrument from `store.state.comparison`. `instrumentModel(comparison)` is pure and returns `{ shiftMinutes, scale, beforeX, afterX, label }`, with `afterX - beforeX = shiftMinutes * scale`. Scale: pixels per minute, fixed (2.4) up to a 150 px displacement and compressed (150 / |shift|) beyond it; it is exposed as `data-scale`.
- `src/core/facts.ts` (new, pure): `marqueeFacts(diff, analysis, releaseA, releaseB)` returns the list of fact strings; tested against the diff and analysis.
- `src/core/diff.ts`: `zoneTimeline(dsA, dsB, zoneId, first, daysBefore, daysAfter)` returns per release the contiguous segments `{ from, to, offset, abbr }` over the window `[first - before, first + after]` (pure, tested: segments are contiguous, cover the window, and agree with `offsetAt` at sample points; the two releases agree before the first difference).
- `src/ui/changes.ts`: becomes section 02: the count-up, the sticky headline, and one lane strip per differing zone with the existing action.
- `src/ui/app.ts`: builds the nav, hero, marquee, sections and closing band, and wires motion.
- `src/ui/appointment-list.ts` and `details-panel.ts`: stagger on first render of a page, a transition on selection change, and digit roll (`rollText`) on changed times.
- `src/ui/styles.css`: tokens (`--dur-fast`, `--dur-in`, `--dur-slow`, `--ease-in`, `--ease-out`, paper colours), the grid, the nav, hero, marquee, paper section, lane strip, buttons with arrows, and the reduced-motion and paused overrides.

## Progressive enhancement

CSS never hides content on its own. `.motion-ready .reveal--pending { opacity: 0; transform: translateY(...) }` applies only after the module adds `motion-ready` and the element is marked pending. Under `prefers-reduced-motion: reduce`, and when `data-motion="paused"` is set for looping, the stylesheet forces `opacity: 1; transform: none` and removes animations and transitions.

## Correctness properties

Each is a fast-check test with at least 100 runs, tagged `// Feature: motion-story, Property n: ...`.

### Property 1: The hero shift is the first moved appointment's shift
For any schedule, the instrument's `data-shift-minutes` equals the shift of the first entry whose outcome is Moves (0 when none), and the distance between the markers equals `shift * scale`. _Validates: 2.2, 2.3_

### Property 2: The marquee facts equal the data
For any schedule, the marquee shows the diff's zones compared and zones that differ, the analysis's affected count and total, and the release pair. _Validates: 3.1, 3.2_

### Property 3: Count-up ends on the data
For any value and any environment (reduced motion, no observer, motion ready after the observer fires), the element's text ends equal to the value. _Validates: 5.1, 8.4, 8.5_

### Property 4: Lane segments describe the rules
For any differing zone built from real and mutated data, each release's segments are contiguous over the window, and the offset of a segment equals `offsetAt` at its start and just before its end; before the first difference the two releases have equal segments. _Validates: 5.2_

### Property 5: Word reveal keeps the text
For any text, splitting into words leaves `textContent` unchanged and marks only the later words dim. _Validates: 4.1_

## Other tests

Static state under reduced motion and without an observer; the hero and lane strip redraw after `replaceSchedule`; the marquee pauses on focus and via the control, which is a keyboard-reachable button announcing its state; paper contrast pairs; axe on the story state; touch targets over the new controls; the removed header card and nav structure; the tool's existing tests with their selectors updated where the structure moved.

## Follow-up: reveal visibility

The observer uses `threshold: 0` and a `rootMargin` of `0 0 -40px 0`, so an element is reported once 40 px of it is above the bottom edge, whatever its height. A one-second safety interval (400 ms) runs only while something is armed: it reveals any armed element for which `onScreenEnough` holds (at least `min(40, height)` px inside the viewport, height above 0). `focusin` on the root, and `hashchange`, call `revealAround(node)`, which reveals each armed element that contains the node or is inside it. The "02" disclosure summary becomes the label "Zones that differ" (a count in brackets is not repeated); with no differing zone there is no disclosure and the sentence stays.

### Property 6: Partly on screen always leads to reveal
For any element height, top position and viewport height, when at least `min(40, height)` px of the element is inside the viewport, an armed element is not pending after the observer reports and one second passes. An element completely outside the viewport stays pending. _Validates: 11.1, 11.3_
