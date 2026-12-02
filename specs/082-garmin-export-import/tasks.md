---
description: "Implementation tasks for Garmin account export import"
---

# Tasks: Garmin Export Import

**Input**: [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md), [data-model.md](data-model.md), [import contract](contracts/garmin-import.md), [quickstart.md](quickstart.md)

**Tests**: Required by the feature's acceptance criteria and project constitution. Write focused tests before implementation and verify the relevant suite after each implementation slice.

**Format**: `[P]` denotes independent tasks with disjoint edited files and satisfied prerequisites; `[US1]`, `[US2]`, `[US3]` identify story phases. Paths are repository-relative.

**Matching Rule**: The user approved a mutually unique, consistent match on start time, sport, duration and distance when no verified source reference exists. It is a heuristic with residual false-match risk. T026 writes focused tests before implementing the matcher; T027 and T028 add route and power extraction; T029 validates the complete flow and local coverage. Ambiguous or contradictory recordings are withheld and reported.

## Phase 1: Setup

**Purpose**: Establish privacy-safe reference evidence and regression baseline without changing existing provider semantics.

- [X] T001 Run and record the existing-only baseline root import, availability, calendar and navigation suites listed in `specs/082-garmin-export-import/quickstart.md`; do not run planned Garmin tests before they exist; record pre-existing failures without exposing personal data.
- [X] T002 Verify the observed Garmin summary field meanings and units using `specs/082-garmin-export-import/research.md` and the explicitly supplied local archive; record only aggregated evidence, distinguish confirmed fields from unavailable ones, and keep personal exports out of version control.
- [X] T003 Confirm the existing static script order, worker dependencies and dataset commit boundary in `index.html`, `src/dashboard-import.js`, `src/apple-health-worker.js`, and `src/zip-importer.js`; document any browser capability limitation in `specs/082-garmin-export-import/quickstart.md`.

## Phase 2: Foundational

**Purpose**: Build shared, bounded archive and worker foundations before story integration.

- [ ] T004 [P] Add synthetic ZIP safety tests in `__tests__/garmin-archive.test.js` for traversal, duplicate normalized paths, ZIP64, corrupt main archive, one nested ZIP only, and each inclusive resource ceiling one below, equal to and above its limit.
- [ ] T005 [P] Add synthetic worker protocol tests in `__tests__/garmin-worker.test.js` for `init -> ready -> start -> progress* -> complete | error`, version/generation validation, 30-second startup deadline, slow valid FIT processing, configurable 60-second possible-stall status without automatic termination, cancellation and safe error codes.
- [X] T006 Implement bounded archive inspection in `src/garmin-importer.js`: outer ZIP <= 4 GiB; outer plus one nested ZIP; <= 100,000 combined entries; <= 64 MiB combined directory metadata; <= 8 GiB actual expanded bytes; <= 1 GiB per nested ZIP; <= 64 MiB per mandatory JSON and <= 8 MiB per optional FIT; reject unsafe paths and dishonest limits.
- [X] T007 Implement structured summary canonicalization and privacy-safe counters in `src/garmin-utils.js`: sorted object keys, preserved array order and typed scalar values; distinguish absent, null and zero; reject duplicate JSON object keys; cap retained activities at 50,000 and route points at 5,000,000 without silent truncation.
- [X] T008 Implement the versioned cancellable worker in `src/garmin-worker.js` and an independently terminable FIT parse child in `src/garmin-fit-worker.js`; enforce initialization, show a configurable 60-second possible-stall status without terminating a silent parser automatically, and provide cancellation, cleanup and safe diagnostics without raw exception text.
- [X] T009 Run the focused synthetic archive and worker suites in `__tests__/garmin-archive.test.js` and `__tests__/garmin-worker.test.js`; resolve failures in this foundation before continuing.

## Phase 3: User Story 1 - Import Garmin Training History (Priority: P1)

**Goal**: Select the original Garmin ZIP, import reliable supported summaries, and report skipped or ambiguous items without losing the previous dashboard.

**Independent Test**: Select a synthetic original-format ZIP with Run, Bike, Swim, unsupported sports, duplicated summaries, nested recordings and malformed inputs; verify the normalized history, diagnostics, selection/retry flow and unchanged prior data on failure.

### Tests

- [X] T010 [P] [US1] Add provider-normalization tests in `__tests__/garmin-import.test.js` for supported sport pairs, conflicting `running/open_water_swimming`, unknown sports, duplicate/conflicting IDs, unsupported content, missing versus zero, corrupt optional FIT and no-supported-workouts behavior.
- [X] T011 [P] [US1] Add landing/owner contract tests in `__tests__/garmin-dashboard-import.test.js` for enabled single-ZIP selection, progress, possible-stall status with explicit cancel and retry, retry only after cancelling the active operation, stale generations and preserving the previous committed history; add calendar tests in `__tests__/training-calendar-utils.test.js` for `0/false`, `0/true`, positive values and absent legacy flags in totals and tooltips.

### Implementation

- [X] T012 [US1] Implement Garmin sport and identity normalization in `src/garmin-utils.js`: "nonempty stable `activityId`"; exact case-normalized sport pairs from `specs/082-garmin-export-import/data-model.md`; "Reject inconsistent or unknown classifications"; collapse equal canonical copies and withhold/count every member of conflicting same-ID groups.
- [X] T013 [US1] Map dates and primary metrics in `src/garmin-utils.js`: "finite `startTimeGmt` and `startTimeLocal` as numeric epoch-millisecond carriers"; "integer offset within +/-14 hours"; valid source-local day/Monday; observed `distance / 100000` km and `duration / 1000` seconds; "Measured nonnegative zero => `0/true`; absent/invalid => legacy `0/false`"; never use elapsed duration as active duration. Update `src/training-calendar-utils.js` to honor false flags while preserving `0/true` and legacy absent flags, then immediately run `__tests__/training-calendar-utils.test.js`.
- [X] T014 [US1] Read supported fitness summaries and nested uploaded FIT archives in `src/garmin-importer.js`; reject duplicate object keys and invalid mandatory input, process files incrementally, recognize actual FIT activity/session content, retain valid summaries after isolated optional FIT failure, and report withheld ambiguous recordings without time-only association.
- [X] T015 [US1] Implement progress, elapsed-phase updates every two seconds, watchdog and safe completion/error transport in `src/garmin-worker.js`; emit real bounded counts only, honor a five-second foreground display-update maximum, and terminate readers and children on every terminal state.
- [X] T016 [US1] Add Garmin dataset creation, hydrated dates, source label, generation-aware worker ownership, retry and atomic commit through `applyImportedDataset` in `src/dashboard-import.js`; explicit cancel invalidates the generation and terminates the worker, retry starts only after cancellation, a new operation cancels either active provider worker, and stale messages must not replace history.
- [X] T017 [US1] Enable Garmin selection, accept one ZIP, remove the Garmin `Coming soon` status, connect feedback/retry/progress and preserve the export-guide link in `index.html`; expose explicit cancel and retry controls for possible stalls, preserving the previous dashboard until successful commit.
- [X] T018 [US1] Replace the obsolete unavailable claim and describe the original ZIP workflow in `docs/garmin-export-how-to.html`; preserve truthful local-processing and network wording.
- [ ] T019 [US1] Run `__tests__/garmin-import.test.js`, `__tests__/garmin-dashboard-import.test.js`, `__tests__/garmin-archive.test.js`, `__tests__/garmin-worker.test.js`, `__tests__/training-calendar-utils.test.js`, and `__tests__/index-script-syntax.test.js`; fix relevant failures and validate synthetic selection, retry and replacement in a real browser.

**Checkpoint**: Summary-based MVP is independently testable and correctly distinguishes missing calendar metrics from recorded zero. FIT routes and power are completed in US2 using the approved matching rule.

## Phase 4: User Story 2 - Explore Trustworthy Garmin Data (Priority: P1)

**Goal**: Preserve verified optional measurements and visualization availability, without invented data, unsafe associations or stale output.

**Independent Test**: Supply synthetic complete, sparse, invalid and ambiguous activity datasets with verified route/power ownership; compare each eligible visualization, its local export and filter behavior with known input values.

### Tests

- [ ] T020 [P] [US2] Add synthetic optional-field, date/DST, heart-rate provenance, route ownership, session boundary and timed-power cases in `__tests__/garmin-visualization.test.js`; include average-only power, missing units, overlapping sessions and ambiguous references.
- [ ] T021 [P] [US2] Add genuine source-title and verified gear association tests in `__tests__/garmin-names-equipment.test.js`, covering absent titles, display fallback exclusion from word clouds, missing/ambiguous gear and device IDs that must not become equipment.
- [ ] T022 [P] [US2] Add source-replacement and availability/export tests in `__tests__/visualization-availability.test.js` for sparse Garmin histories, hidden views, filters, stale route/media/export targets, unchanged tab IDs/order and navigation consistency.

### Implementation

- [ ] T023 [US2] Map only evidence-qualified optional source fields in `src/garmin-utils.js`: "`avgHr`, `minHr`, `maxHr` only when verified bpm and valid"; "Map `avgPower` only for Bike"; "sport-appropriate cadence only with verified unit and cadence semantics"; "explicit run steps only when supported"; "`elevationGain` only with verified meters"; missing optional metrics are `null` and device IDs are not equipment.
- [ ] T024 [US2] Map genuine source titles and only verified workout-to-gear associations in `src/garmin-utils.js`; missing or ambiguous gear remains empty, device IDs are not equipment, and generated display fallbacks do not populate word clouds; run `__tests__/garmin-names-equipment.test.js` immediately.
- [X] T025 [US2] Implement available-view recomputation and stale capture/route/media/filter cleanup on Garmin source replacement in `src/dashboard-import.js` using existing `src/visualization-availability.js`, `src/tab-navigation.js`, and export flows without changing tab IDs or order.
- [X] T026 [US2] First add focused failing tests for the approved mutually unique sport/start/duration/distance rule in `__tests__/garmin-visualization.test.js`, covering collisions, missing fields, contradictions, overlaps, one-to-one matching and verified reference precedence; then implement and validate the matcher in `src/garmin-importer.js` before route or power extraction.
- [X] T027 [US2] After T026, implement uniquely matched FIT route mapping with valid coordinates and disconnected segments in `src/garmin-importer.js`; withhold and report ambiguous, conflicting or incomplete candidates under `specs/082-garmin-export-import/contracts/garmin-import.md`.
- [X] T028 [US2] After T026, implement session-bounded Bike power best efforts and qualified heart-rate extrema using existing helpers in `src/garmin-importer.js`; average power alone must not create time-series efforts, and ambiguous or incomplete records stay unavailable.
- [ ] T029 [US2] After T027 and T028, run `__tests__/garmin-visualization.test.js`, `__tests__/garmin-names-equipment.test.js`, `__tests__/training-calendar-utils.test.js`, `__tests__/visualization-availability.test.js`, `__tests__/tab-navigation.test.js` and relevant export tests; validate matching against the supplied local archive and record only aggregated coverage and residual-risk evidence in `specs/082-garmin-export-import/research.md`; verify available charts, filters and local image export in a browser, marking any unexecuted acceptance unverified.

**Checkpoint**: Measured versus missing values and eligible existing views, including FIT routes and power under the approved rule, are independently testable; ambiguous recordings are reported.

## Phase 5: User Story 3 - Preserve Existing Imports And Privacy (Priority: P1)

**Goal**: Maintain provider contracts and ensure personal Garmin data stays local through success, failure and source replacement.

**Independent Test**: Run representative Strava, TrainingPeaks and Apple Health imports and source-switch cases; observe browser requests for synthetic Garmin data and verify no raw file, workout measurement or route is transmitted.

### Tests

- [ ] T030 [P] [US3] Add provider-replacement, counter-once, post-commit render-failure and stale worker regressions in `__tests__/dashboard-import.test.js`, including Garmin-to-existing-source and reverse transitions.
- [ ] T031 [P] [US3] Add Garmin privacy-safe status, diagnostic and network-payload tests in `__tests__/analysis-counter.test.js`, ensuring personal IDs, paths, measurements, routes and exception text are absent.
- [X] T032 [P] [US3] Add existing source compatibility and Garmin landing/guide assertions in `__tests__/index-script-syntax.test.js`, preserving existing file-selection and script-order contracts.

### Implementation

- [X] T033 [US3] Preserve existing source-specific parsing, failed-import semantics and metadata-only exactly-once personal analysis counter in `src/dashboard-import.js` and `src/analysis-counter.js`; make only changes needed to integrate Garmin without altering other providers.
- [X] T034 [US3] Add documented Garmin local-import scope, resource/ambiguity outcomes, unchanged provider behavior and accurate unrelated network requests to `docs/IMPORT_FEATURE.md`.
- [X] T035 [US3] Update Garmin source availability and accurate privacy language in `README.md`; ensure no personal filenames, coordinates or raw data are added.
- [X] T036 [US3] Run `__tests__/dashboard-import.test.js`, `__tests__/analysis-counter.test.js`, `__tests__/zip-importer.test.js`, `__tests__/apple-health-import.test.js`, `__tests__/parsing.test.js`, and `__tests__/index-script-syntax.test.js`; compare all existing provider results with T001 baseline.
- [ ] T037 [US3] Inspect browser network requests for the synthetic Garmin flow and existing counter using `specs/082-garmin-export-import/quickstart.md`; verify zero raw files, IDs, measurements or routes transmitted, and record only privacy-safe results.

**Checkpoint**: Existing personal import behavior and local-file privacy are independently verified; unrelated application network requests remain accurately described.

## Phase 6: Polish & Cross-Cutting Concerns

- [X] T038 Run the complete root Jest suite specified in `specs/082-garmin-export-import/quickstart.md` and resolve only feature-related regressions; record unrelated failures separately.
- [ ] T039 Run the supplied local export acceptance in `specs/082-garmin-export-import/quickstart.md`: at least 30,000 nested files, reference desktop/browser, peak memory, no crash, actual foreground progress gaps <= five seconds, safe over-limit failure and preserved prior history; record aggregate results only.
- [X] T040 Perform the five-person valid/invalid-import usability check in `specs/082-garmin-export-import/quickstart.md`; require at least four participants to complete both without assistance, or explicitly mark SC-006 unverified.
- [ ] T041 Review `specs/082-garmin-export-import/spec.md`, `specs/082-garmin-export-import/contracts/garmin-import.md`, and `docs/IMPORT_FEATURE.md` against actual results; document heuristic residual risk and mark unexecuted matching, browser, scale or usability checks unverified rather than claiming completion.

## Dependencies & Execution Order

### Phase Dependencies

- Phase 1 precedes Phase 2; Phase 2 blocks all implementation stories.
- US1 depends on Phase 2. US2 may prepare tests T020-T022 using synthetic datasets independently, but Garmin visualization and T023-T029 depend on the US1 dataset/worker contract. US3 regression/privacy tests may be prepared independently, but end-to-end source-switch checks depend on US1.
- T026 tests and implements the user-approved matcher and its collision handling; T027 and T028 depend on T026, not on discovery of a separate source identifier. T029 performs the real-export validation after both. Ambiguous results remain withheld and reported.
- Phase 6 follows the relevant stories; T039 and T040 are real acceptance activities, and unavailable hardware, measurement or participants leave their criteria unverified.

### Within Each Story

- Prepare the story's focused tests first, observe the relevant missing behavior, then implement the associated slice and run its narrowest test before broadening.
- Shared files are edited sequentially: `src/garmin-utils.js` T007 -> T012 -> T013 -> T023 -> T024; `src/garmin-importer.js` T006 -> T014 -> T026 -> T027 -> T028; `src/dashboard-import.js` T016 -> T025 -> T033.
- Worker startup and timeout tests precede worker implementation; all provider-specific regressions must pass before final suite execution.

## Parallel Examples

- Foundation wave: T004 and T005 write separate test files; T006-T009 follow their test prerequisites.
- US1 test wave: T010 and T011 write separate test files; implementation T012-T019 follows in dependency order.
- US2 test wave: T020, T021 and T022 write separate test files; T023-T029 follow after their prerequisites and T026 validates FIT matching.
- US3 test wave: T030, T031 and T032 write separate test files; T033-T037 follow after their prerequisites.

## Implementation Strategy

1. Complete setup and foundations; build the US1 summary-based MVP and validate it independently.
2. Add US2 verified visualization behavior and US3 source/privacy regressions, preserving existing source contracts.
3. Implement and validate the user-approved mutually unique FIT association; disclose residual heuristic risk and omit ambiguous recordings.
4. Run scale, browser, privacy and usability acceptance; only checked and evidenced criteria count as passed.