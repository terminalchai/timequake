---
inclusion: fileMatch
fileMatchPattern: ["src/core/**", "src/data/**", "scripts/**", "test/**"]
---

# tz data correctness rules

1. **Never use host zone data in app code.** No `Intl.DateTimeFormat({ timeZone })`, no `Date#getHours()`/`getTimezoneOffset()`, and no `toLocale*String` for resolution. UTC-only arithmetic (`Date.UTC`, `getUTC*`) is fine. Host ICU may appear only as a test oracle (`test/resolver-oracle.test.ts`), limited to long-stable zones and past years.
2. **Pinned datasets only.** Data comes from the wheels whose SHA-256 and IANA release label are pinned in `scripts/expected-hashes.json`. The builder must fail with a non-zero exit when a hash or a label differs. Never weaken that check to make a build pass.
3. **No hardcoded verdicts.** Shifts, statuses, and counts come from `resolve()` and `compare()`. Expected demo values (17:00Z, 16:00Z, -60) belong in tests only.
4. **Implement the TZif footer.** The wheels ship slim TZif files: Vancouver's explicit table ends in 2007 under 2026a. Instants after the last explicit transition are evaluated with the POSIX TZ footer (`src/core/posix.ts`).
5. **Gap/overlap semantics:**
   - gap (skipped wall time): apply the offset in effect *before* the transition; status `gap`.
   - overlap (repeated wall time): primary is the *earlier* instant; the later one is `altUtcSeconds`; status `overlap`.
   - A status change between releases counts as a shift even when the primary instant is the same.
6. **Offsets are seconds.** LMT offsets are not whole minutes (Vancouver LMT is -29548 s). Keep seconds internally and format for display.
7. **Verify against the bundled data.** If a regenerated dataset changes the Vancouver demo result, stop and report it. Do not edit the expectations to match.
8. After regenerating data, `test/build-data.test.ts` must still reproduce the committed JSON byte for byte.
