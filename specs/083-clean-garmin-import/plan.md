# Implementation Plan: Clean Garmin Import Feedback

**Branch**: `083-clean-garmin-import` | **Date**: 2026-12-02 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/083-clean-garmin-import/spec.md`

## Summary

Improve the visible Garmin import lifecycle by replacing null/zero-only progress updates with monotonic, phase-based progress and meaningful status text. Remove the technical heart-rate coverage notice while preserving the internal extrema data, provenance and existing chart behavior.

## Technical Context

**Language/Version**: JavaScript, ES2022-compatible browser and Node/Jest

**Primary Dependencies**: Existing classic browser scripts, Garmin worker, `@zip.js/zip.js` 2.8.11, FIT parser 1.10.0

**Storage**: In-memory only; personal Garmin ZIP and normalized activities remain local to the browser session

**Testing**: Root Jest suite in Node mode, plus focused Garmin dashboard and index syntax tests

**Target Platform**: Modern desktop and mobile browsers served by a static HTTP server

**Project Type**: Static browser application with browser workers

**Performance Goals**: At least one visible progress/status change in imports lasting 10 seconds; no unchanged status beyond 5 seconds before completion, failure or stall feedback

**Constraints**: No bundler, no network transmission of raw archives or workout data, preserved generation/cancellation semantics, no tab or chart contract changes

**Scale/Scope**: One import dialog, one Garmin worker protocol, one existing user-facing diagnostic note, focused tests and documentation

## Constitution Check

*GATE: Pass before Phase 0 research. Re-check after Phase 1 design.*

- Static browser delivery: PASS. The change stays in classic browser scripts and workers with no build step.
- Dual-target modules: PASS for reusable logic. DOM orchestration remains in `src/dashboard-import.js` under the existing global-script arrangement.
- Narrowest test-first verification: PASS. Add or update focused Jest tests, then run the Garmin/dashboard suites before broader regression tests.
- Privacy: PASS. Progress remains local metadata; no archive, route or activity data is added to network requests.
- Scope: PASS. Data matching, conversion, tab IDs and heart-rate calculations are unchanged.

## Project Structure

### Documentation (this feature)

```text
specs/083-clean-garmin-import/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
└── contracts/
    └── import-progress.md
```

### Source Code (repository root)

```text
src/
├── dashboard-import.js
├── garmin-worker.js
└── garmin-importer.js

__tests__/
├── garmin-dashboard-import.test.js
├── garmin-worker.test.js
├── garmin-import.test.js
└── dashboard-import.test.js

index.html
```

**Structure Decision**: Static browser implementation in the existing Garmin worker and dashboard orchestration files. No new application module or persistent store is required.

## Complexity Tracking

No constitution violations or unjustified complexity are introduced.
