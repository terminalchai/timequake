# Design Document

## Overview

TimeQuake is a static, browser-only application that shows how upgrading the IANA time zone database (tz database) from release `2026a` to `2026b` changes the UTC instants of scheduled appointments. The user edits a sample schedule or imports a structured one, then runs a comparison. For every appointment, TimeQuake resolves the wall-clock time to a UTC instant twice: once under each pinned dataset. It flags appointments whose instant (or resolution status) differs and presents a single before/after timeline, a details panel, and an exportable report.

The system has two halves stitched together, matching the Kiroween "Frankenstein" theme:

1. **Build-time Data_Builder (Node/TypeScript script).** Reads two pinned Python `tzdata` wheels (`2026.1` → tz release `2026a`, `2026.2` → tz release `2026b`), verifies each artifact's SHA-256 hash and the embedded tz release label, extracts the TZif binaries for the zones the app needs, compiles them into compact JSON dataset assets, and writes them into the app's bundle with Provenance metadata.
2. **Runtime browser app (Vite + TypeScript, no framework runtime server).** Loads the two JSON dataset assets, runs an in-repo TZif-model Resolver that computes UTC instants purely from the bundled transition data (never from the host `Intl`/`Date` zone database), compares across datasets, and renders the UI.

### Key design decisions

| Decision | Choice | Rationale |
| --- | --- | --- |
| Build tool | Vite + TypeScript | Zero-config static output, fast dev server, first-class TS. Minimal deps. |
| Test stack | Vitest + fast-check | Vitest integrates with Vite; fast-check is the standard TS property-testing library (Requirement 10.2). Never hand-roll PBT. |
| Dataset source | Python `tzdata` wheels, pinned versions | Real, versioned, hashable artifacts with an embedded release label; satisfies Requirement 1 provenance and verification. |
| Dataset format in bundle | Precompiled JSON per zone per dataset | Keeps the runtime resolver small and avoids shipping a TZif binary parser to the browser; the TZif parsing happens once at build time. |
| Resolver source of truth | In-repo transition model derived from TZif, including the POSIX TZ footer rule | The host browser's zone data is not pinned and would defeat the comparison (Requirement 1.7). Future-dated appointments (the 2026 demo) need the TZif footer's POSIX rule when they fall past the last explicit transition. |
| No hardcoded verdicts | All comparison output derives from Resolver output | Requirement 1.8. The demo values are asserted in tests against bundled data, not embedded in app logic. |

### Reference demo case

An appointment on 2026-12-04 at 09:00 in `America/Vancouver` must resolve to `2026-12-04T17:00Z` under Dataset_A (2026a) and `2026-12-04T16:00Z` under Dataset_B (2026b): a Shift of -60 minutes. These exact values are asserted by an automated test against the bundled dataset files (Requirements 2.6, 10.3). The design makes no independent claim about 2026b's contents beyond what the pinned data verifies at build time.

## Architecture

```mermaid
flowchart TB
  subgraph Build["Build time (Node)"]
    W1["tzdata-2026.1.whl<br/>(pinned, hashed)"]
    W2["tzdata-2026.2.whl<br/>(pinned, hashed)"]
    DB["Data_Builder<br/>verify hash + label,<br/>parse TZif, compile"]
    A1["dataset-2026a.json<br/>+ provenance"]
    A2["dataset-2026b.json<br/>+ provenance"]
    W1 --> DB
    W2 --> DB
    DB --> A1
    DB --> A2
  end

  subgraph Runtime["Runtime (browser, static)"]
    LD["Dataset loader"]
    RS["Resolver<br/>(TZif model + POSIX footer)"]
    CM["Comparator"]
    UI["UI: Schedule_Editor,<br/>Timeline, Details_Panel"]
    IO["Importer / Serializer /<br/>Report_Exporter"]
    A1 -. bundled .-> LD
    A2 -. bundled .-> LD
    LD --> RS
    RS --> CM
    CM --> UI
    IO <--> UI
    CM --> IO
  end
```

### Layering

The runtime is split so transport (import/export), resolution logic, and UI are independent modules (Requirement 8 of the broader intent for maintainability; also keeps the Resolver pure and unit-testable):

- **Core (pure, no DOM):** `tzif-model`, `resolver`, `comparator`, `importer`, `serializer`, `report`. These are the property-tested units.
- **Data:** generated JSON assets + a thin typed loader.
- **UI (DOM):** `schedule-editor`, `timeline`, `details-panel`, `provenance`, `app` shell. Depends on Core; Core never depends on UI.

### Project structure

```
timequake/
  index.html
  package.json
  vite.config.ts
  vitest.config.ts
  tsconfig.json
  README.md
  scripts/
    build-data.ts          # Data_Builder entry
    expected-hashes.json   # pinned SHA-256 + expected labels
  vendor/tzdata/           # pinned wheels downloaded here (gitignored or committed)
  src/
    core/
      tzif.ts              # TZif binary parser (build-time use)
      model.ts             # runtime transition model + POSIX footer eval
      resolver.ts
      comparator.ts
      importer.ts
      serializer.ts
      report.ts
      types.ts
    data/
      dataset-2026a.json   # generated
      dataset-2026b.json   # generated
      loader.ts
    ui/
      app.ts
      schedule-editor.ts
      timeline.ts
      details-panel.ts
      provenance.ts
      styles.css
    main.ts
  test/
    *.property.test.ts
    *.test.ts
  .kiro/
    steering/{product,tech,tz-correctness}.md
    hooks/run-tests.kiro.hook
  USAGE_LOG.md
```

## Components and Interfaces

### Data_Builder (`scripts/build-data.ts`)

Runs under Node at build time. Steps:

1. Resolve the two pinned wheel files from `vendor/tzdata/` (downloaded via `pip download tzdata==2026.1 tzdata==2026.2 --no-deps -d vendor/tzdata`, documented in README; the script itself only reads local files and writes inside the project).
2. For each wheel, read bytes, compute SHA-256, compare to the pinned value in `expected-hashes.json`. On mismatch: exit non-zero naming the artifact (Req 1.3).
3. A wheel is a zip; read the embedded `tzdata/zoneinfo/tzdata.zi` or the version string that reports the tz release label. Compare to the expected label (`2026a` / `2026b`). On mismatch: exit non-zero naming both labels (Req 1.5).
4. For the needed zone set, read each `tzdata/zoneinfo/<Zone>` TZif v2/v3 binary and parse it (`tzif.ts`).
5. Emit `dataset-<label>.json` containing, per zone, the compiled transition table and the POSIX footer rule, plus a top-level `provenance` object (Req 1.4, 1.6).

Provenance recorded per dataset: `{ release, sourcePackage, sourceVersion, sourceUrl, sha256 }`.

### TZif parser (`src/core/tzif.ts`, build-time)

Parses a TZif v2+ binary into:

- `transitions: { at: number (unix seconds), offsetMin: number, isDst: boolean, abbr: string }[]`
- `footer: string` (the POSIX TZ string between the trailing newlines), parsed into a `PosixTz` rule.

### Runtime transition model (`src/core/model.ts`)

```ts
interface ZoneModel {
  id: string;
  transitions: Transition[];        // sorted ascending by `at`
  initialOffsetMin: number;         // offset before the first transition
  posix: PosixTz | null;            // footer rule for instants past the last transition
}
interface Transition { at: number; offsetMin: number; isDst: boolean; abbr: string; }
interface PosixTz { stdOffsetMin: number; dst?: { offsetMin: number; start: PosixRule; end: PosixRule }; }
```

`offsetForInstant(model, utcSeconds)` returns the offset applied at a UTC instant: binary-search the transition table; if the instant is at or past the last transition's time, evaluate the POSIX footer rule for that year. This is what makes the Dec 2026 demo correct, because the explicit transition table ends well before 2026.

### Resolver (`src/core/resolver.ts`)

```ts
type ResolutionStatus = 'exact' | 'gap' | 'overlap';
interface Resolution {
  utcSeconds: number;       // primary instant
  offsetMin: number;
  status: ResolutionStatus;
  altUtcSeconds?: number;   // present for 'overlap' (the later instant)
}
function resolve(model: ZoneModel, local: LocalTime): Resolution;   // throws ZoneAbsentError upstream
```

Algorithm: convert the Local_Time to a naive "pseudo-UTC" second count, find candidate offsets around that point, and determine mapping:

- Exactly one offset yields a wall-clock time equal to the input → `exact`.
- No offset yields the input (the local time was skipped by a forward transition) → `gap`; return the instant using the offset in effect *before* the transition (Req 2.2).
- Two offsets yield the input (a backward transition repeated the interval) → `overlap`; return the earlier instant as primary and the later as `altUtcSeconds` (Req 2.3).

Zone absence is detected by the loader/comparator before `resolve` is called and raised as `ZoneAbsentError(zoneId, datasetLabel)` (Req 2.4).

### Comparator (`src/core/comparator.ts`)

```ts
interface PerDataset { utcSeconds: number | null; offsetMin: number | null; status: ResolutionStatus | 'absent'; }
interface ComparisonEntry {
  appointmentId: string;
  a: PerDataset;            // Dataset_A
  b: PerDataset;            // Dataset_B
  shiftMinutes: number | null;   // (b.utc - a.utc)/60; null if either absent
  shifted: boolean;
}
interface Comparison { entries: ComparisonEntry[]; shiftedCount: number; totalCount: number; }
function compare(schedule: Schedule, dsA: Dataset, dsB: Dataset): Comparison;
```

Produces exactly one entry per valid appointment in Schedule order (Req 5.4). `shifted` is true when `shiftMinutes !== 0` or statuses differ between datasets (Req 5.3). For identity and order-independence properties, entries are compared after sorting by `appointmentId`.

### Importer (`src/core/importer.ts`) and Schedule_Serializer (`src/core/serializer.ts`)

```ts
type ImportResult = { ok: true; schedule: Schedule } | { ok: false; errors: ImportError[] };
interface ImportError { location: string; message: string; }   // row index or JSON path
function importJson(text: string): ImportResult;
function importCsv(text: string): ImportResult;
function toJson(schedule: Schedule): string;
function toCsv(schedule: Schedule): string;   // header: id,title,date,time,zone
```

Limits enforced before parsing bodies: reject if byte length > 1 MB or appointment count > 1000 (Req 4.4). On any row/field error, return all errors and leave the current schedule untouched (Req 4.3). Titles are always treated as data and rendered as text content, never HTML (Req 4.7).

### Report_Exporter (`src/core/report.ts`)

```ts
function toReport(comparison: Comparison, provenance: {a: Provenance; b: Provenance}, generatedAt: string, format: 'json'|'markdown'|'csv'): { filename: string; mime: string; body: string };
function parseJsonReport(text: string): Comparison;   // for round-trip property
```

Every report embeds both datasets' Provenance, the generation timestamp, and every comparison entry (Req 7.2). The JSON report round-trips back to an equal Comparison (Req 7.4). UI disables export while no Comparison exists (Req 7.3).

### UI components

- **Schedule_Editor:** table/list of appointments with add/edit/remove and a reset-to-sample control; a zone `<select>` or combobox populated from the intersection of zones in both datasets (Req 3.3); inline field-level validation with `aria-describedby` error text (Req 3.4). Invalid appointments are excluded from comparison.
- **Timeline:** one shared horizontal UTC axis; each appointment drawn with an A marker and a B marker. Shifted appointments use the amber accent plus a text/icon label (Req 6.2). Each appointment is a keyboard-focusable control whose accessible name includes title, both instants, and the shift (Req 6.3). An ARIA live region announces the shifted count on update (Req 6.6). A tabular text alternative mirrors the data (Req 6.5).
- **Details_Panel:** full per-dataset data for the selected appointment (Req 6.4).
- **Provenance panel:** shows both datasets' release, package/version, URL, and SHA-256 (Req 1.6).

## Data Models

```ts
interface LocalTime { year: number; month: number; day: number; hour: number; minute: number; } // no offset
interface Appointment { id: string; title: string; local: LocalTime; zoneId: string; }
type Schedule = Appointment[];                       // ordered (Req: Schedule is an ordered list)

interface Provenance { release: string; sourcePackage: string; sourceVersion: string; sourceUrl: string; sha256: string; }
interface Dataset { provenance: Provenance; zones: Record<string, ZoneModel>; }
```

Serialized CSV row shape: `id,title,date,time,zone` where `date` is `YYYY-MM-DD`, `time` is `HH:MM`, `zone` is an IANA id. JSON schedule shape mirrors `Appointment` with `local` split into `date`/`time` fields for symmetry with CSV, so both formats round-trip to an equivalent Schedule.

**Equivalence for round-trip/identity/permutation properties:** two Schedules are equivalent when, after sorting by `id`, every appointment matches on `id`, `title`, `zoneId`, and all `LocalTime` fields. Two Comparisons are equivalent when, after sorting entries by `appointmentId`, every entry matches on both `PerDataset` records, `shiftMinutes`, and `shifted`.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system, essentially a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Exact-resolution round-trip

*For all* Local_Times and zones that resolve with status `exact`, converting the returned UTC instant back to wall-clock time using the returned offset produces the original Local_Time.

**Validates: Requirements 2.1, 2.5**

### Property 2: Gap resolution uses the pre-transition offset

*For all* Local_Times that fall in a skipped interval of a zone, the Resolver returns status `gap` and the instant equals the Local_Time interpreted with the UTC offset in effect immediately before the transition.

**Validates: Requirements 2.2**

### Property 3: Overlap resolution returns the earlier instant as primary

*For all* Local_Times that fall in a repeated interval of a zone, the Resolver returns status `overlap`, the primary instant is the earlier of the two valid instants, and the later instant is also returned.

**Validates: Requirements 2.3**

### Property 4: Schedule serialization round-trips (JSON and CSV)

*For all* valid Schedules, serializing with the Schedule_Serializer and then parsing with the Importer yields an equivalent Schedule, for both JSON and CSV.

**Validates: Requirements 4.1, 4.2, 4.5, 4.6**

### Property 5: Comparison self-identity produces no shifts

*For all* Schedules, comparing the Schedule against the same dataset on both sides produces zero Shifted_Appointments and a zero Shift for every entry.

**Validates: Requirements 5.1, 5.2, 5.5**

### Property 6: Comparison is order-independent

*For all* Schedules and all permutations of that Schedule, the Comparison of the permutation equals the Comparison of the original after reordering entries by appointment identifier.

**Validates: Requirements 5.4, 5.6**

### Property 7: Shifted flag matches the shift-or-status definition

*For all* Comparison entries, the entry is marked shifted exactly when the Shift is non-zero or the Resolution_Status differs between the two datasets.

**Validates: Requirements 5.3**

### Property 8: JSON report round-trips to an equal Comparison

*For all* Comparisons, generating the JSON report and parsing it back yields Comparison entries equal to the source Comparison.

**Validates: Requirements 7.1, 7.2, 7.4**

### Property 9: Oversized imports are rejected

*For all* import texts whose byte length exceeds 1 MB or whose appointment count exceeds 1000, the Importer rejects the import with an error stating the limit and leaves the current Schedule unchanged.

**Validates: Requirements 4.4**

### Property 10: Malformed imports report every failure and preserve state

*For all* import texts containing one or more rows with missing or invalid fields, the Importer returns an error for each failing row or location and leaves the current Schedule unchanged.

**Validates: Requirements 4.3**

## Error Handling

| Condition | Handling |
| --- | --- |
| Source artifact hash mismatch (build) | Data_Builder exits non-zero, message names the artifact (Req 1.3). |
| Release label mismatch (build) | Data_Builder exits non-zero, message names expected and actual labels (Req 1.5). |
| Zone absent from a dataset (runtime) | `ZoneAbsentError(zoneId, label)`; the appointment is reported as `absent` for that dataset and never silently dropped (Req 2.4). |
| Invalid appointment field in editor | Inline error bound to the field via `aria-describedby`; appointment excluded from comparison (Req 3.4). |
| Malformed/invalid import | All per-row/location errors returned; current Schedule unchanged (Req 4.3). |
| Oversized import | Rejected with a limit message (Req 4.4). |
| Export with no comparison | Export controls rendered disabled (Req 7.3). |
| Untrusted import content | Titles rendered via `textContent`, never `innerHTML` (Req 4.7). |

The Resolver and Comparator are pure and total over valid inputs; invalid inputs are filtered by the editor/importer before reaching them, so error paths stay at the boundaries.

## Testing Strategy

Property-based testing applies here: the core (resolver, comparator, importer, serializer, report) consists of pure functions over large input spaces with clear round-trip, identity, and invariant properties. UI rendering and the build script are covered by example/integration tests instead.

### Property tests (Vitest + fast-check, minimum 100 iterations each)

Each property in the Correctness Properties section maps to exactly one property-based test, tagged:

`// Feature: timequake, Property {n}: {property text}`

- Generators produce valid Schedules, LocalTimes, and zones drawn from the bundled datasets. Gap/overlap generators target known DST transition windows in the bundled zones so Properties 2 and 3 exercise real skipped/repeated intervals.
- fast-check configured with `{ numRuns: 100 }` (or higher) per property.

### Example and integration tests

- **Demo assertion (Req 2.6, 10.3):** resolve 2026-12-04 09:00 `America/Vancouver` against the bundled datasets, assert `2026-12-04T17:00Z` (A) and `2026-12-04T16:00Z` (B); run the Comparator on the sample Schedule and assert the Vancouver appointment is shifted by -60 minutes. These read the generated JSON, with no hardcoded verdicts in app code (Req 1.8).
- **Data_Builder tests:** feed a fixture artifact with a wrong hash and a wrong label; assert non-zero exit and the expected message (Req 1.3, 1.5).
- **Resolver zone-absent:** asserts `ZoneAbsentError` carries the zone id and dataset label (Req 2.4).
- **UI behavior (example-based, jsdom):** editor validation shows inline errors and excludes invalid appointments; timeline marks shifted rows with amber plus a text indicator; export disabled with no comparison; live region announces the count; reduced-motion disables transitions.
- **Build output smoke test:** `vite build` produces static HTML/CSS/JS plus dataset JSON with no server dependency (Req 10.1).

### Test execution and hook

- The suite runs in single-execution mode (`vitest run`) and exits non-zero on any failure (Req 10.4).
- A Kiro Test_Hook in `.kiro/hooks/run-tests.kiro.hook` triggers the suite on source/test file save (Req 10.5), invoking `npm run test` (which maps to `vitest run`).

### Kiro project artifacts (Req 11)

- `.kiro/specs/timequake/{requirements,design,tasks}.md`.
- `.kiro/steering/product.md`, `tech.md`, `tz-correctness.md` (product intent, stack, and tz-data correctness rules).
- `.kiro/hooks/run-tests.kiro.hook`.
- `USAGE_LOG.md` recording how specs, steering, hooks, and agent sessions were used.
- `README.md` with setup, test, build, dataset regeneration steps, and known limitations; all scripts write only inside the project directory apart from package-manager caches (Req 11.6).
