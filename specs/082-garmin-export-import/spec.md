# Feature Specification: Garmin Export Import

**Feature Branch**: `main` (existing branch; no feature branch created)

**Created**: 2026-12-01

**Status**: Draft

**Input**: User description: Import the supplied Garmin data export into TriAnalytica's existing data structure, preserve the other import formats, and enable Garmin ZIP selection on the landing page without the "Coming soon" label.

## Clarifications

### Session 2026-12-01

- Q: How should the import handle a Garmin recording when it is uncertain whether it duplicates an existing workout? → A: Import reliably usable workouts, omit the ambiguous recording, and report it in the import summary.
- Q: May a unique, consistent match on start time, sport, duration, and distance associate a FIT recording without a shared activity ID? → A: Yes; document the residual risk and omit and report ambiguous or contradictory matches.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Import Garmin training history (Priority: P1)

As an athlete, I can select my Garmin account export on the landing page and explore my supported training history without manually extracting it.

**Why this priority**: A working import is the entry point to all Garmin analysis.

**Independent Test**: Select a representative Garmin export containing supported and unsupported activities, summaries, and nested workout files; check the resulting activities and import summary against known source data.

**Acceptance Scenarios**:

1. **Given** the landing page, **When** I choose Garmin, **Then** a file-selection dialog accepts a Garmin ZIP, export guidance remains available, and no Garmin "Coming soon" label is shown.
2. **Given** a recognizable Garmin account export with running, cycling, and swimming workouts, **When** import succeeds, **Then** valid supported activities appear in the dashboard with their available source values and appropriate sport classifications.
3. **Given** the supplied export's fitness summaries and nested uploaded workout archives, **When** import runs, **Then** it considers both sources for relevant workout data without requiring manual extraction or counting multiple representations of the same workout twice.
4. **Given** unsupported sports or non-workout health information, **When** import completes, **Then** they do not become supported workouts, and the import summary identifies skipped workout categories.
5. **Given** an unreadable, invalid, or unrecognized archive, or no usable supported workouts, **When** I attempt an import, **Then** I receive an actionable explanation, the prior dashboard remains intact, and I can retry.
6. **Given** a valid workout and a recording that may duplicate it but cannot be identified reliably, **When** import completes, **Then** the valid workout remains available, the ambiguous recording is omitted, and the import summary reports it.

---

### User Story 2 - Explore trustworthy Garmin data (Priority: P1)

As an athlete, I can use existing visualizations for the measurements actually present in my Garmin history without misleading values or stale information from a previous import.

**Why this priority**: Incorrect mappings would produce misleading training insights.

**Independent Test**: Import controlled Garmin examples with complete and sparse measurements, routes, and power recordings; compare dashboard results and available views to their known inputs.

**Acceptance Scenarios**:

1. **Given** valid source values, **When** I inspect an activity and its visualizations, **Then** dates, sport, distance, duration and other available measurements retain the existing dashboard meanings and units.
2. **Given** missing, invalid, ambiguous, or unsupported optional measurements, **When** the history is displayed, **Then** those measurements remain unavailable rather than being invented, and only views supported by usable data are offered.
3. **Given** a route or qualifying cycling power recording associated under FR-005, **When** I open the relevant existing visualization, **Then** it shows the matched workout's data and supports the existing filters and local sharing flow, with the heuristic's residual false-match risk documented.
4. **Given** a prior import with different data, **When** I successfully import a Garmin history or switch to another source, **Then** dashboard availability, routes, filters, and export targets reflect the newly selected history only.

---

### User Story 3 - Preserve existing imports and privacy (Priority: P1)

As an existing user, I can continue importing my other supported exports with the same results and can trust that my selected training files remain local.

**Why this priority**: Adding a source must not break established workflows or expose personal data.

**Independent Test**: Run representative Strava, TrainingPeaks, and Apple Health imports before and after the Garmin change, including success, failure, and source replacement cases; inspect the Garmin flow's data-handling behavior.

**Acceptance Scenarios**:

1. **Given** existing supported exports, **When** I import each one, **Then** its existing file-selection behavior, activity meanings, supported visualizations, and failure handling remain unchanged.
2. **Given** a selected Garmin export, **When** import and analysis run, **Then** raw files, workout measurements, and routes are processed locally and are not sent as part of the existing analysis counter.
3. **Given** the Garmin export guidance, **When** I read it after the feature is delivered, **Then** it no longer claims Garmin import is unavailable and describes the supported selection workflow accurately.

### Edge Cases

- The export contains nested archives, non-workout FIT files, unrelated JSON categories, directories, or unknown file types; none may be mistaken for a supported workout merely because of its file type.
- A summary and a recording describe the same workout, multiple exports contain duplicate representations, or distinct workouts overlap: suppress duplicates only when identity is sufficiently established; do not merge on time proximity alone.
- A supported activity lacks a required identity, sport, or valid start time; skip it with a diagnostic. Optional missing values remain unavailable, distinct from recorded zero.
- Conflicting or ambiguous summary and recording associations must not attach another workout's route or measurements; preserve usable independent activity data, omit recordings whose duplicate status cannot be established, and report them.
- Pauses, timezone offsets, daylight-saving transitions, and workouts spanning midnight must not silently change the source workout's local day or replace active duration with elapsed duration.
- An isolated optional recording is damaged or missing: retain valid summaries and other activities while reporting the affected data. An unreadable or unsafe main archive fails without replacing the current history.
- Large exports contain tens of thousands of nested workout files and substantial unrelated account data; show ongoing progress and report resource failures without discarding the previous dashboard.
- Cancelling selection, retrying after failure, or choosing a newer import while an earlier one is processing must not commit partial or stale data.
- A history with no eligible visualizations shows the existing empty state; filter-empty results do not resurrect stale charts or exports.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The landing page MUST provide an enabled, clearly identified Garmin ZIP import control alongside the existing sources, including selection, progress, completion, actionable failure, and retry. The Garmin "Coming soon" status MUST be removed.
- **FR-002**: Import MUST accept the original Garmin account ZIP represented by the supplied export, including fitness information and workout recordings inside nested ZIP archives, without manual extraction. Unrecognized or unsafe archives MUST be rejected with an actionable message.
- **FR-003**: Import MUST identify actual workouts from Garmin source evidence and map supported running, cycling, and swimming activities to the existing `Run`, `Bike`, and `Swim` meanings. Unsupported and unknown sports MUST NOT be silently classified as supported sports; skipped workout categories MUST be reported.
- **FR-004**: Each valid imported workout MUST use the existing activity structure and field semantics for stable identity, sport, local start date and time, distance, active duration, and all other reliably available compatible measurements. Supported units MUST be converted correctly; missing or invalid optional values MUST remain unavailable rather than becoming fabricated zeros.
- **FR-005**: Source summaries and workout recordings MUST be associated using a verified source reference or a mutually unique, consistent match on start time, sport, duration, and distance, with the remaining possibility of a false match documented. Multiple representations of one matched workout MUST contribute once; temporal proximity alone MUST NOT merge workouts. When a recording may duplicate an existing workout but the association is ambiguous or contradictory, import MUST retain reliably usable workouts, omit the ambiguous recording, and report it in the import summary. Source conflicts and unusable associations MUST be reported without inventing values.
- **FR-006**: Eligible workout-specific routes, heart rate, cadence, elevation, equipment, titles, and cycling power data MUST be retained where the source provides reliable compatible values. Route and timed power observations MUST be associated with workouts under FR-005, including its documented residual false-match risk; an average power value alone MUST NOT be treated as a power time series. Absent or ambiguous optional data MUST NOT create unsupported visualizations.
- **FR-007**: Import MUST preserve recorded local workout day and time, distinguish active from elapsed duration, and avoid substituting unrelated daily health, device, or account information for workout data.
- **FR-008**: Existing visualizations, filters, navigation, and local image preview/download MUST operate on eligible Garmin data under the same data-availability rules as other sources. A successful replacement MUST clear stale prior-source data and recompute view availability and export targets.
- **FR-009**: The import summary MUST communicate imported workouts, skipped unsupported or invalid workouts, and meaningful optional-data or association failures without exposing personal workout content in diagnostics. An isolated optional-file failure MUST NOT discard otherwise valid workouts.
- **FR-010**: A failed, cancelled, empty, or superseded import MUST NOT replace the last valid history or allow older operations to overwrite a newer selection. Users MUST be able to retry.
- **FR-011**: Existing Strava, TrainingPeaks, and Apple Health import contracts, existing activity structure, source-specific parsing behavior, and visualization results MUST remain compatible. Regression verification MUST cover each source and source replacement.
- **FR-012**: Garmin files and derived personal training data MUST remain local to the browser and out of version control; the import MUST NOT send workout contents through the existing analysis counter. Privacy messaging MUST NOT claim that the entire application makes no network requests.
- **FR-013**: Import MUST handle the supplied export's nested workout-file volume without requiring manual extraction, provide progress during processing, and explain recoverable resource failures while retaining the previous dashboard.
- **FR-014**: Garmin export guidance MUST describe the enabled ZIP import accurately and remove the obsolete claim that Garmin import is coming soon.

### Key Entities *(include if feature involves data)*

- **Garmin account export**: User-selected archive containing fitness summaries, nested recordings, and unrelated account or health information.
- **Normalized activity**: A supported workout represented with the existing activity fields, units, identity, and measurement availability.
- **Workout recording**: A source record that may contain a workout summary, timed measurements, or route information associated with a specific activity.
- **Import summary**: Counts and privacy-safe explanations of imported, skipped, and incomplete workout data.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A user can open Garmin ZIP selection within two actions from the landing page; no Garmin "Coming soon" status remains there or in the export guidance.
- **SC-002**: In reference cases covering running, cycling, swimming, unsupported sports, duplicate representations, and uncertain duplicate identity, 100% of reliably eligible workouts appear exactly once, ambiguous potentially duplicate recordings are omitted and reported, unsupported workouts contribute zero activities, and valid mapped values agree with source values within displayed rounding precision.
- **SC-003**: In reference cases with present, missing, invalid, and ambiguous routes and measurements, 100% of displayed values and available views match usable source data; no route, metric, or prior-source view is fabricated or carried over.
- **SC-004**: Representative success, failure, and source-replacement checks pass for all three existing personal import sources without changing their expected counts, values, or behavior.
- **SC-005**: The supplied export class, including at least 30,000 nested FIT files, can be processed on a documented reference desktop without manual extraction or a crash; progress is visible at least every five seconds while processing, and resource failure preserves the previous history.
- **SC-006**: In a five-person usability check using a valid export and an invalid archive, at least four participants can start the Garmin import and understand the resulting success or failure state without assistance.
- **SC-007**: Privacy verification finds zero raw Garmin files, workout measurements, or routes transmitted by the import flow; the existing unrelated network requests remain accurately described.

## Assumptions

- This specification describes future implementation, not an already working Garmin importer. The supplied archive is one example and does not guarantee every possible Garmin export variant.
- Initial scope is one original Garmin account ZIP per import, replacing the current history. Direct account synchronization, cross-provider merging, new dashboard tabs, and medical or wellness analysis are outside scope.
- The supplied archive includes fitness JSON and nested ZIP archives containing FIT recordings. Fitness summaries and recordings may overlap; their exact field mappings and identity evidence must be verified during planning against the existing model and privacy-safe source inspection.
- Only reliable workout-specific data is mapped; optional information not supported by the existing model remains outside scope. Existing source-specific behaviors remain the regression baseline.
- Tests use synthetic or explicitly supplied local data. Personal export contents, identifying filenames, coordinates, and individual measurements are not published in the specification or committed as fixtures.