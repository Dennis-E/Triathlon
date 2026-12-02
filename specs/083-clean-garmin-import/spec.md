# Feature Specification: Clean Garmin Import Feedback

**Feature Branch**: `[083-clean-garmin-import]`  
**Created**: 2026-12-02  
**Status**: Draft  
**Input**: User description: "Clean up Garmin data import: show visible progress throughout import instead of remaining at zero, and remove the heart-rate extrema coverage diagnostics from every user-facing view."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Follow Garmin Import Progress (Priority: P1)

A user selecting a Garmin ZIP needs continuous, understandable feedback while the archive is being inspected and processed. The current dialog remains at zero percent until completion, which makes a long import appear stalled or broken.

**Why this priority**: Progress visibility is essential for preventing repeated imports, cancellations or loss of confidence during the longest provider import.

**Independent Test**: Start a synthetic Garmin ZIP import that remains active after startup, observe the import dialog while processing continues, and confirm that users see progress advance and a meaningful phase before completion.

**Acceptance Scenarios**:

1. **Given** a valid Garmin ZIP import is running, **When** processing begins, **Then** the dialog shows a current phase and a percentage other than an indefinitely frozen zero value.
2. **Given** processing takes longer than several seconds, **When** the import is still active, **Then** the dialog continues to update its status and progress while work is in progress.
3. **Given** a Garmin import completes, **When** processing reaches its terminal state, **Then** the dialog reaches completion and closes according to the established import behavior.
4. **Given** processing fails or is cancelled, **When** the terminal state is shown, **Then** the dialog presents the existing actionable result without falsely indicating completion.

---

### User Story 2 - Remove Irrelevant Heart-Rate Diagnostics (Priority: P1)

A user viewing Garmin-backed training data must not see technical heart-rate coverage counts such as direct extrema, recorded-measurement extrema, missing fields, invalid fields or unqualified fields. These implementation details are not relevant to the user's analysis workflow.

**Why this priority**: The diagnostic text exposes implementation coverage instead of useful training insight and can appear prominently on the distance visualization.

**Independent Test**: Import a Garmin dataset containing a mix of present, missing and invalid heart-rate extrema, view the distance visualization and every other dashboard view, and verify that no heart-rate coverage diagnostic is displayed.

**Acceptance Scenarios**:

1. **Given** Garmin activities have valid or derived heart-rate extrema, **When** the distance visualization is rendered, **Then** no direct/recorded/missing/invalid/unqualified coverage sentence is shown.
2. **Given** a Garmin dataset is missing some heart-rate values, **When** the dashboard or any visualization is rendered, **Then** no technical heart-rate coverage diagnostic is shown anywhere.
3. **Given** the heart-rate visualization itself is available, **When** the user views it, **Then** only training data relevant to that chart is shown; implementation provenance and diagnostic counts remain hidden.

---

### Edge Cases

- An import may report multiple processing phases with no reliable percentage; the interface must still show meaningful phase progress without displaying a misleading 0 percent as the only current status.
- A stalled import must retain the existing possible-stall cancellation and retry affordances while the live status remains useful.
- A stale or superseded import must not update the visible progress or replace the currently committed dashboard.
- Datasets with zero average or extrema values must not trigger diagnostic text; missing measurements remain unavailable through existing chart behavior rather than technical coverage notices.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The system MUST show user-facing progress for a running Garmin import from the initial processing state through the terminal state.
- **FR-002**: The system MUST update import status while processing continues, including when work moves between archive, summary and recording processing phases.
- **FR-003**: The system MUST NOT leave a nonterminal Garmin import at 0 percent and with no meaningful status for the duration of processing.
- **FR-004**: Progress updates MUST represent the same bounded operation and MUST NOT allow superseded imports to replace or update the active progress.
- **FR-005**: The system MUST remove technical heart-rate coverage text from the distance visualization and from all other user-facing dashboard areas.
- **FR-006**: The system MUST NOT expose direct-summary, recorded-measurement, missing, invalid, conflicting or unqualified heart-rate extremum counts as user-visible text.
- **FR-007**: Existing heart-rate chart values, missing-value behavior and provider import semantics MUST remain unchanged when the diagnostic text is removed.
- **FR-008**: Cancellation, retry and previous-dashboard-preservation behavior MUST remain intact during progress and failure states.

### Key Entities *(include if feature involves data)*

- **Garmin Import Progress**: A bounded operation's current phase, status text and optional percentage presented to the user.
- **Heart-Rate Extrema**: Existing activity values and provenance used internally by visualizations; the provenance and coverage counts are not presentation requirements.
- **Dashboard Dataset**: The currently committed training history and rendering state that may include a Garmin import.

## Success Criteria *(mandatory)

### Measurable Outcomes

- **SC-001**: During a Garmin import lasting at least 10 seconds, users see at least one status or progress change before completion in 100 percent of tested runs.
- **SC-002**: In tested long-running imports, the displayed progress is never continuously unchanged for more than 5 seconds before completion, failure or stall feedback.
- **SC-003**: In a representative Garmin import containing mixed heart-rate extrema, no technical coverage sentence appears on the distance visualization or in any other dashboard view in 100 percent of inspected views.
- **SC-004**: Cancellation and retry retain the previously committed dashboard and do not show a successful completion state in 100 percent of tested interrupted runs.
- **SC-005**: Existing heart-rate chart and provider import tests remain passing after diagnostic text is removed.

## Assumptions

- The existing import dialog and possible-stall controls remain the established interaction pattern.
- The Garmin import can expose coarse or phase-based status updates even when exact percentage information is not available.
- Heart-rate extrema remain available internally for qualified charts; only the diagnostic coverage notice is removed from the UI.
- The feature applies only to Garmin import feedback and user-visible heart-rate diagnostics; it does not change Garmin matching, data conversion or chart calculations.
