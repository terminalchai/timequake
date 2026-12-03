---
inclusion: always
---

# Tech stack and conventions

- TypeScript (strict), Vite 7 for the static build, Vitest 5 + fast-check for tests, jsdom for DOM tests, tsx to run the Node data script, fflate to read wheels.
- No UI framework. DOM is built with the `h()` helper in `src/ui/dom.ts`, which turns string children into text nodes.
- Node 22+.

## Layering

- `src/core/`: pure logic with no DOM and no JSON imports (TZif parser, POSIX footer, transition model, resolver, comparator, release diff, validation, CSV, importer, serializer, report, formatting). Core never imports from `src/ui/`.
- `src/data/`: the generated `tzdata.json` (every compiled zone stored once, plus per-release names, links and provenance) and `loader.ts`, which expands it into one `Dataset` per release. Do not hand-edit the JSON; regenerate it with `npm run data:build`. The data is bundled into the JavaScript; there are no runtime fetches.
- `src/ui/`: DOM components and the `Store`. UI reads results only from the Comparator.
- `scripts/build-data.ts`: build-time Data_Builder. It reads `vendor/tzdata/*.whl`, `scripts/expected-hashes.json`, and `scripts/zones.json` (the common-zones group for the picker), compiles every TZif file in each wheel, and writes only inside the project.

## Commands

- `npm test`: single run of the whole suite; exits non-zero on any failure.
- `npm run typecheck`, `npm run build` (typecheck + `vite build` into `dist/`), `npm run preview`.
- `npm run data:fetch` then `npm run data:build` to refresh datasets.

## Testing conventions

- Property tests use fast-check with at least 100 runs and carry the tag `// Feature: timequake, Property {n}: {text}`.
- DOM tests start with `// @vitest-environment jsdom` and mount through `test/helpers/mount.ts`.
- Temporary test files go under `.test-tmp/` inside the project and are deleted in `afterAll`.
