# Quickstart: Garmin Import Validation

This guide defines acceptance checks. Only results explicitly recorded below are verified.

## Prerequisites

- Install the existing root dependencies with `npm install`; use a modern desktop browser with workers, streams and local secure HTTP support.
- Keep the explicitly supplied Garmin export under ignored `private-data/Garmin`. Do not commit raw exports, screenshots containing personal values, identifiers, coordinates or personal fixture data.
- Create synthetic Garmin JSON, nested ZIP and FIT fixtures in focused tests; the private export is an optional local integration input, never a test-suite prerequisite.
- Record browser/version, CPU, memory, selected limit configuration, export size/entry counts, observed peak memory and elapsed time for scale acceptance. Do not record user data.

## Focused Automated Checks

Before implementation, record a baseline using only existing suites:

```powershell
npm test -- --runInBand __tests__/dashboard-import.test.js __tests__/zip-importer.test.js __tests__/apple-health-import.test.js __tests__/parsing.test.js __tests__/training-calendar-utils.test.js __tests__/visualization-availability.test.js __tests__/tab-navigation.test.js
```

Baseline on 2026-12-01: 7 suites and 388 tests passed. The existing Apple Health worker checks secure-context cryptography and loads browser dependencies at runtime; Garmin worker compatibility, nested decompression, and the complete browser matrix remain to be verified. Dashboard data is prepared before the generation-guarded `applyImportedDataset` commit.

After the planned tests exist, run the focused commands using repository-root PowerShell:

```powershell
npm test -- --runInBand __tests__/garmin-import.test.js __tests__/dashboard-import.test.js __tests__/index-script-syntax.test.js
npm test -- --runInBand __tests__/zip-importer.test.js __tests__/apple-health-import.test.js __tests__/parsing.test.js __tests__/visualization-availability.test.js __tests__/tab-navigation.test.js
npm test -- --runInBand
```

The Garmin test filename is a planned target; adapt it to actual focused test locations. Expected: supported sports including conflicting subtype, local dates/DST, proven conversions, missing versus zero, summary/recording identity, non-workout FIT, ambiguous overlaps, duplicate/conflict cases, route ownership, power and heart-rate eligibility, corrupt optional FIT, unsafe nested ZIP and each documented resource boundary all pass. Include calendar aggregation/tooltip checks for `0/false`, `0/true` and legacy activities with no flags. Worker tests cover startup, possible-stall status without automatic termination, explicit cancel and retry, stale progress/completion, empty imports, exactly-once commit/counter, post-commit render failure and source switching. Existing providers retain their expected results.

## Source Evidence Gate

The 12-session sample supports converting summary milliseconds to seconds and centimeters to meters; all 1,778 sampled summaries have plausible minute-resolution UTC/local offsets. These observations do not prove recording identity or other optional-field units. The user approved the mutually unique multi-field FIT rule with its residual false-match risk. Document field semantics, validate matching coverage against the supplied archive without printing personal values, and test collisions, missing fields, multiple sessions and contradictions synthetically. If the required fields or units are unavailable, omit and report the affected association. See [research.md](research.md) and [contract](contracts/garmin-import.md).

## Browser Acceptance

Start the app from the repository root:

```powershell
python -m http.server 8000
```

Open `http://localhost:8000` and:

1. Choose Garmin; confirm one ZIP file can be selected, guidance is accurate and no Garmin "Coming soon" text appears on the landing page or guidance page.
2. Import a synthetic ZIP containing each supported sport, an unsupported sport, summaries, nested recordings, duplicates, routes and qualifying power. Compare counts, local dates, measurements, visibility, filtering and existing local image preview/download with the fixture's known expectations.
3. Start with a valid history; try invalid ZIP, empty archive, broken optional FIT, retry, cancellation of selection and a superseding import. Simulate a possible stall, cancel explicitly, then retry after the worker stops. Verify the prior data survives pre-commit failures and cancellation, and no stale worker result changes the new history.
4. Replace Garmin with representative Strava, TrainingPeaks and Apple Health imports and reverse the sequence; compare counts, values, controls, route/media cleanup and export targets. Verify existing tab IDs/order and keyboard navigation.
5. Inspect browser network requests to verify no raw archive, workout, route, personal identifier or derived measurement is sent by the import or analysis counter. Confirm ordinary external app/library requests remain accurately described.

## Scale And Usability Gates

- Import the explicitly supplied local archive, including 30,156 nested uploaded FIT files, on the recorded reference desktop without manual extraction. Measure UI progress timestamps during startup and all processing; maximum gap must be at most five seconds. Record elapsed time, memory evidence, imported/skipped/ambiguous counts and resource limits without retaining personal values. Verify route/power ownership and absence of duplicate activities against controlled representative evidence.
- Run a deliberately over-limit synthetic archive; an actionable resource error must preserve the previous dashboard. If browser instrumentation or reference hardware cannot measure progress, memory or ownership, mark the corresponding criterion **unverified**, not passed.
- With five participants, ask each to start a valid import and interpret a separate invalid-archive outcome without assistance. At least four must complete both tasks; record only aggregated results. This usability criterion remains unverified until the session occurs.

## Observed Validation

- The supplied 30,156-entry export was imported locally in the integrated VS Code browser (Electron 43.8.3, Chromium 150, Windows; browser reports 32 GB device memory and 28 logical processors). The measured run took 107 seconds with a maximum visible status-update gap of 1 second. It imported 1,565 supported workouts, 1,005 associated routes and 84 cycling power series; 213 unsupported workouts and 472 unavailable recordings were reported. Route simplification reduced retained geometry to 188,554 points. These are one-run results, not a cross-browser guarantee.
- A synthetic over-limit nested archive produced `RESOURCE_LIMIT` and preserved the prior 1,565-workout dashboard. A synthetic browser import showed no training marker in network request bodies; unrelated library and counter requests remained possible. The separate test port was not authorized by the existing counter service origin policy, so its counter request was blocked by CORS and is not evidence of counter success.
- The browser reported approximately 49.8 MB of main-page JavaScript heap at completion; this is neither a peak measurement nor a combined worker-memory measurement. The T039 peak-memory evidence therefore remains unverified. SC-006 remains unverified because the five-person usability session was not conducted. No real personal measurements, filenames or coordinates were recorded.
- The complete root Jest suite passed with 55 suites and 1,828 tests after the final retry regression. The complete browser matrix, interactive chart/filter/export checks and controlled real-recording ownership comparisons remain unverified. No source evidence was found for a workout-to-gear association or a comparable minimum-heart-rate FIT value; gear associations and the minimum-heart-rate source semantics remain unverified.