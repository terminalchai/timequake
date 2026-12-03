# Implementation Plan: Flow and clarity

Small steps; run the affected test file after each task and tick it. Full `npm test` at checkpoints.

- [x] 1. Spec (requirements, design with the merge decision, tasks)
- [x] 2. Filter model: five filters equal to the outcome kinds; store and list; update tests that used "affected"
- [x] 3. Pure helpers: `readableLocal`, `readableTimes`; tests (Property 2 part)
- [x] 4. Results summary: verdict and four tiles (rolling counts); legend into the disclosure; Property 1
- [x] 5. Rows: reading-form text, phrase, readable times, quieter actions, selected and unaffected states, pager; Property 2
- [x] 6. Panel: answer block, disclosures, no inner scroll, tall-panel class, phone scroll to headline
- [x] 7. Import: `Store.previewSchedule`, guided panel with drop zone, example table, preview, Replace and Cancel; Property 3
- [x] 8. Workbench merge, renumbering, focus and scroll to results after Replace and Reset; live region
- [x] 9. Nav scroll-spy (Property 4), hand-off buttons, closing band, hero instrument on phones
- [x] 10. Styles, touch targets, contrast, axe in new states; checkpoint: full `npm test`
- [x] 11. Probe and screenshots (1440 x 900, 1024 x 768, 390); fix what looks wrong
- [x] 12. Update steering, README, `USAGE_LOG.md`; `npm test` and `npm run build`
