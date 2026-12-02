# Tasks: Clean Garmin Import Feedback

**Input**: Design documents from `/specs/083-clean-garmin-import/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/import-progress.md](contracts/import-progress.md), [quickstart.md](quickstart.md)

**Tests**: Focused Jest tests cover the visible progress contract and removal of heart-rate coverage text. Tests are implementation prerequisites for both user stories.

**Format**: `[P]` denotes independent tasks with disjoint files. `[US1]` and `[US2]` identify story phases.

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Establish the focused baseline and confirm the active Garmin/UI ownership before editing.

- [X] T001 Record the focused pre-change baseline by running `npm test -- --runInBand __tests__/garmin-dashboard-import.test.js __tests__/garmin-worker.test.js __tests__/dashboard-import.test.js __tests__/index-script-syntax.test.js`
- [X] T002 Verify the Garmin progress fields and `heartRateImportNote` call path in `src/dashboard-import.js`, `src/garmin-worker.js`, `src/garmin-importer.js`, `index.html`, and `__tests__/dashboard-import.test.js`

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Define the bounded progress contract that both implementation stories use.

- [X] T003 Document the active-generation, monotonic percentage and phase-progress rules in `specs/083-clean-garmin-import/contracts/import-progress.md` and keep phase names aligned with `src/dashboard-import.js` and `src/garmin-worker.js`

**Checkpoint**: Progress contract and existing generation guards are confirmed before story-specific changes.

## Phase 3: User Story 1 - Follow Garmin Import Progress (Priority: P1) 🎯 MVP

**Goal**: Show a meaningful, advancing Garmin import status instead of remaining at 0 percent.

**Independent Test**: Run synthetic Garmin worker progress and dashboard tests containing loading, summaries, recordings, routes and stale/completion states; verify that active progress changes and stale progress is ignored.

### Tests for User Story 1

- [X] T004 [P] [US1] Add failing worker-progress assertions for loading plus `reading-summaries`, `reading-recordings`, and `reading-routes` phases in `__tests__/garmin-dashboard-import.test.js`
- [X] T005 [P] [US1] Add monotonic and stale-generation progress assertions in `__tests__/garmin-worker.test.js`

### Implementation for User Story 1

- [X] T006 [US1] Add bounded monotonic phase percentages and a nonzero loading state to the Garmin progress mapping in `src/dashboard-import.js`
- [X] T007 [US1] Preserve meaningful `stage` updates and bounded `processed/total` metadata in `src/garmin-worker.js` progress messages
- [X] T008 [US1] Ensure every Garmin processing boundary reports progress in `src/garmin-importer.js` without exposing personal filenames or workout values
- [X] T009 [US1] Update `runGarminFileImport()` in `src/dashboard-import.js` so completion, cancellation, retry and stalled states do not leave a nonterminal import at misleading 0 percent
- [X] T010 [US1] Run `npm test -- --runInBand __tests__/garmin-dashboard-import.test.js __tests__/garmin-worker.test.js __tests__/garmin-import.test.js`

**Checkpoint**: US1 independently demonstrates visible, generation-safe Garmin progress through completion or interruption.

## Phase 4: User Story 2 - Remove Irrelevant Heart-Rate Diagnostics (Priority: P1)

**Goal**: Remove technical heart-rate extrema coverage counts from every user-facing view while retaining existing chart values.

**Independent Test**: Apply mixed Garmin and existing datasets in the dashboard renderer and verify `heartRateImportNote` is always empty/hidden and no direct, recorded, missing, invalid or unqualified sentence is rendered.

### Tests for User Story 2

- [X] T011 [P] [US2] Replace the dashboard test expectations for technical heart-rate coverage with hidden/empty-note assertions in `__tests__/dashboard-import.test.js`
- [X] T012 [P] [US2] Add a regression assertion that source datasets containing heart-rate coverage counts render no technical note in `__tests__/garmin-dashboard-import.test.js`
- [X] T013 [P] [US2] Add markup assertions that no visible heart-rate coverage notice contract is exposed in `__tests__/index-script-syntax.test.js`

### Implementation for User Story 2

- [X] T014 [US2] Remove technical coverage-text generation from `renderHeartRateImportNote()` in `src/dashboard-import.js` and keep aggregate coverage data internal for existing diagnostics
- [X] T015 [US2] Hide or remove the visible `heartRateImportNote` presentation in `index.html` without changing existing heart-rate chart or tab markup
- [X] T016 [US2] Update the dataset application call path in `src/dashboard-import.js` so every provider, including Garmin, leaves technical coverage text empty
- [X] T017 [US2] Run `npm test -- --runInBand __tests__/dashboard-import.test.js __tests__/garmin-dashboard-import.test.js __tests__/index-script-syntax.test.js`

**Checkpoint**: US2 independently demonstrates no technical heart-rate coverage text while existing chart data remains available.

## Phase 5: Polish & Cross-Cutting Concerns

**Purpose**: Complete browser-facing and regression validation without changing data semantics.

- [X] T018 [P] Run `npm test -- --runInBand __tests__/garmin-worker.test.js __tests__/garmin-import.test.js __tests__/garmin-dashboard-import.test.js __tests__/dashboard-import.test.js __tests__/index-script-syntax.test.js`
- [X] T019 Run the full root Jest suite with `npm test -- --runInBand` and record any unrelated failures separately
- [X] T020 Recheck `specs/083-clean-garmin-import/quickstart.md` against the implemented behavior and mark each browser/automated acceptance result accurately
- [X] T021 Inspect the touched files for no raw archive or workout values in progress text and no remaining technical heart-rate coverage sentence in `src/dashboard-import.js` or `index.html`

## Dependencies & Execution Order

### Phase Dependencies

- Phase 1 setup precedes all implementation work.
- Phase 2 foundational contract work precedes both user stories.
- US1 and US2 may proceed independently after Phase 2.
- Phase 5 depends on both user stories being complete.

### User Story Dependencies

- US1: No dependency on US2; it owns only progress state and Garmin worker/UI updates.
- US2: No dependency on US1; it can remove the diagnostic notice independently. Existing Garmin progress is not required for hiding the notice.

### Within Each User Story

- Write or update failing tests before implementation.
- Map worker phases before changing the controller status text.
- Apply generation guards before monotonic UI updates.
- Preserve cancellation, retry and previous-dashboard behavior.

## Parallel Execution Examples

### User Story 1

```text
T004 and T005 update separate Garmin test files.
T006, T007 and T008 can be implemented only after their tests are present, with T006/T007 in `dashboard-import.js`/`garmin-worker.js` and T008 in `garmin-importer.js` remaining coordination-sensitive.
```

### User Story 2

```text
T011, T012 and T013 update separate test files in parallel.
T014, T015 and T016 coordinate the same presentation behavior across dashboard JS and HTML.
```

## Implementation Strategy

### MVP Scope

Deliver US1 first for the independently testable import progress fix. Then complete US2 to remove the technical heart-rate coverage notice. US1 is the smallest useful MVP because it directly removes the reported 0-percent behavior.

### Incremental Delivery

1. Complete setup and the progress contract.
2. Add US1 tests and implement monotonic progress.
3. Stop and validate US1 independently.
4. Add US2 tests and remove the heart-rate diagnostic notice.
5. Run focused and full regression suites.
