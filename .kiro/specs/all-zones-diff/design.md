# Design Document

Requirement numbers refer to `requirements.md` in this folder.

## Measurement first

Before choosing a format, all 598 TZif files of each wheel were compiled with the existing parser and written three ways:

| Format | Raw | Gzipped |
| --- | --- | --- |
| Before: 34 zones, one JSON per release | 84,906 B (42,197 + 42,709) | 24,049 B |
| Every zone, one JSON per release, nothing shared | 900,628 B | 155,622 B |
| Every zone, distinct compiled zones stored once, names mapped per release | 285,945 B | 53,881 B |

The file actually shipped (`src/data/tzdata.json`, which also carries provenance, links and name maps) is 304,614 B raw and 56,410 B gzipped.

Built JavaScript: before 147,173 B raw and 45,324 B gzipped; after 373,535 B raw and 80,765 B gzipped. Every format fits the 400 kB budget, so no transition trimming and no fetched file are needed (the option used is: share identical zone data, the first step of the ladder). The shared form is used because it is the first step of the ladder in the brief, it is 3 times smaller than the unshared form, and a zone's compiled object is the same object in every Name and in both releases that use it, which makes "unchanged zone" a reference comparison.

## Data

- `scripts/build-data.ts` unzips each wheel, lists every file under `tzdata/zoneinfo/` that starts with the TZif magic, parses each with the existing `parseTzif`, and reads the `L` lines of `tzdata.zi`.
- It writes one file, `src/data/tzdata.json`:

```
{ "format": 1,
  "common": [...],                       // scripts/zones.json, validated
  "shapes": [ZoneData, ...],             // distinct compiled zones
  "releases": [ { "provenance": {...}, "links": {alias: target}, "names": {name: shapeIndex} }, ... ] }
```

- Names are sorted, shapes are ordered by first use, so output is deterministic and `test/build-data.test.ts` can still check byte-for-byte reproduction.
- `src/data/loader.ts` expands the bundle into the existing `Dataset` shape (`provenance`, `zones`, and a new optional `links`). Zones that share a shape share one object. `commonZones` is exported. `src/core/` still imports no JSON.
- The 34 old datasets are kept as `test/fixtures/legacy34-dataset-<release>.json` (copied before regeneration) so the unchanged-results property compares against the previously committed data.

## Core

- `src/core/model.ts`: `typeChangeInstants(model, from, to)` returns the instants where the (offset, abbreviation) pair in force changes, from the explicit table and the POSIX footer. `offsetChangesBetween` is unchanged.
- `src/core/diff.ts` (new): `diffReleases(dsA, dsB, window?)`.
  1. Names in both releases whose shape objects are identical are skipped.
  2. For the others, the candidate instants are the window start plus the type-change instants of both models inside the window. Between candidates both models are constant, so the first difference is the first candidate where the pairs differ, and the end of the difference is the next candidate after the last differing one (or none when it differs at the end).
  3. Differing Names are grouped under their link target when both releases link them to the same target and their compiled data equals the target's.
  4. The description is `whyForZone` at the first difference, or an abbreviation sentence when only abbreviations differ.
- `src/core/zones.ts`: `allZoneIds` (union of names) next to `sharedZoneIds`.
- `src/core/validate.ts`: the zone message takes the two release labels.

## UI

- `src/ui/changes.ts` (new): the "What changed" block.
- `src/ui/store.ts`: `zones` is the union of names with Common zones first; `diff` is computed once; `zoneFilter` and `setZoneFilter`.
- `src/ui/appointment-list.ts`: the zone field is an `<input list>`; one `<datalist>` for the page; zone filter bar.
- `src/ui/panels.ts`: "How this was computed" gets the counts. The report call passes the diff.

## Correctness properties

Each is a fast-check test with at least 100 runs, tagged `// Feature: all-zones-diff, Property n: ...`.

### Property 1: Differs if and only if behaviour differs
For any Name present in both releases, `diffReleases` reports it as differing if and only if, over a sample made of every transition of both models (explicit table and footer events) at offset -1, 0 and +1 seconds, the window ends, and random instants, the (offset, abbreviation) pair differs at some sampled instant. _Validates: 2.2, 2.4_

### Property 2: The first difference is the earliest
For any differing zone, the pair differs at the reported first difference, is equal at the instant before it (unless it is the window start), and is equal at every sampled instant before it. _Validates: 2.3_

### Property 3: Zones reported as not differing compare identically
For any appointment in a zone that is not reported as differing, the Comparator reports an identical UTC moment and status under both releases (for local times in the window). _Validates: 2.2_

### Property 4: The new data format does not change resolver results
For the 34 previously bundled zones and random local times, `resolve` under the new datasets equals `resolve` under the legacy fixtures, and compiled zone data is deep-equal. _Validates: 1.8_

### Property 5: Aliases share data
For every Link in each release's `tzdata.zi`, the alias and its target have deep-equal compiled data. _Validates: 1.3_

## Other tests

- Data_Builder: the number of Names equals the number of TZif files read from the wheel in the test; hash and label failures unchanged; byte-for-byte reproduction of `tzdata.json`.
- Host ICU cross-check extended to a random sample of zones that were not in the old list (test oracle only).
- UI: the "What changed" block (counts, collapsed state, alias grouping, filter action, "none of your appointments"), the picker (datalist options, Common first, validation, aliases), import of `US/Pacific`, the report section, "How this was computed", and performance bounds (full diff, 1000-appointment comparison).
- Timing is measured in the test and the bound is stated in the test.
