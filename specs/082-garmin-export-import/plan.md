# Implementation Plan: Garmin Export Import

**Branch**: `main` (Git; Spec Kit feature context: `082-garmin-export-import`) | **Date**: 2026-12-01 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from [spec.md](spec.md)

## Summary

Enable Garmin ZIP selection on the landing page and process the supplied account export locally into the established dashboard dataset. Read activity summaries and nested FIT recordings in a cancellable worker, associate them using a verified reference or the user-approved mutually unique multi-field rule, preserve missing-value semantics, and commit through the existing generation-guarded import boundary. Keep other provider behavior intact and update Garmin guidance.

## Technical Context

**Language/Version**: Browser-compatible JavaScript, classic scripts and Web Workers; Node.js for Jest.

**Primary Dependencies**: Existing `@zip.js/zip.js` 2.8.11 browser distribution for ZIP access; existing `fit-file-parser` 1.10.0 for FIT decoding; existing power, route, availability and dashboard utilities. Worker loading and parser compatibility require real-browser verification.

**Storage**: Selected `File`, transient worker state and active in-memory dashboard only; no personal export or derived training data persisted or uploaded.

**Testing**: Root Jest in Node with synthetic archives and injected dependencies, existing provider regression suites, plus real browser and local private-export acceptance. No API service changes.

**Target Platform**: Static app served over HTTPS or local secure HTTP; compatible desktop browsers with workers, streams and required ZIP/FIT dependencies. Unsupported runtime reports an actionable error.

**Project Type**: Static browser application with reusable dual-target utilities and dashboard orchestration.

**Performance Goals**: Process an export with at least 30,000 nested FIT files without manual extraction or crash; visible progress at least every five seconds; bounded memory and explicit resource failure.

**Constraints**: No bundler; keep user data local; preserve existing import contracts, sport meanings, unit conversions, tab IDs and order, filters, share/export and privacy boundaries. Never treat a file extension, device name, or time proximity alone as workout identity.

**Scale/Scope**: One original Garmin account ZIP at a time; supplied example contains 1,778 unique summary IDs and 30,156 uploaded FIT entries. Supported sports only; no source merging, direct synchronization, new tabs or health-data dashboards.

## Constitution Check

*GATE: Pass before Phase 0; rechecked after Phase 1.*

| Principle | Design and verification |
| --- | --- |
| I. Static browser-first | PASS: classic script integration and worker with runtime-loaded existing dependencies, no build step. |
| II. Dual-target utilities | PASS: reusable Garmin parsing/normalization exposes CommonJS and browser global; worker and dashboard files remain orchestration. Avoid classic-script global collisions. |
| III. Test-first and tab consistency | PASS: synthetic parser, worker and UI tests first; run focused provider and navigation suites. No new or renamed tab; verify existing availability and export wiring. |
| IV. Faithful parsing | PASS: Garmin gets an explicit allowlist; do not reuse the FIT helper that maps walking to Run. Preserve other providers' CSV/GPX semantics and APIs. |
| V. Privacy and network | PASS: process files locally, use synthetic checked-in fixtures, privacy-safe diagnostics, existing metadata-only counter, and accurate network wording. |

Post-design: PASS for constitution compliance, subject to the source-evidence, browser, scale, and usability gates in [quickstart.md](quickstart.md). No constitution exceptions are proposed. The user approved a mutually unique multi-field FIT association while retaining summaries and reporting ambiguous recordings. A heuristic match carries residual false-match risk and must be tested; full feature acceptance is not established by this design.

## Project Structure

### Documentation (this feature)

```text
specs/082-garmin-export-import/
  spec.md
  plan.md
  research.md
  data-model.md
  contracts/garmin-import.md
  quickstart.md
  tasks.md  (future /speckit-tasks output; not created here)
```

### Source Code (repository root)

```text
index.html                         # Garmin entry point, file input, status
src/dashboard-import.js            # generation, worker ownership, dataset commit
src/garmin-importer.js             # planned reusable archive/parser adapter
src/garmin-utils.js                # planned pure normalization and identity rules
src/garmin-worker.js               # planned worker protocol and orchestration
src/zip-importer.js                # existing FIT/route helpers; reuse only where safe
src/visualization-availability.js  # existing data-driven eligibility
src/training-calendar-utils.js     # honor existing distance/duration availability flags
__tests__/                         # synthetic Garmin and existing provider regressions
docs/garmin-export-how-to.html     # remove obsolete unavailable claim
docs/IMPORT_FEATURE.md             # supported format and privacy behavior
README.md                          # user-facing import availability as needed
```

**Structure Decision**: Extend the existing static app and Jest suite. Proposed files are implementation targets, not already implemented. Reuse helpers without changing existing provider semantics; extract only proven shared functionality when necessary.

## Complexity Tracking

No constitution violations or exceptions.
