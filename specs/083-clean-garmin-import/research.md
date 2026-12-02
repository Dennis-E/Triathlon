# Research: Clean Garmin Import Feedback

## Decision: Use monotonic phase-based import progress

**Decision**: Display an initial nonzero progress value and advance it only through named Garmin processing phases. The dashboard worker should translate worker phases into bounded percentages and preserve a phase status even when exact work counts are unavailable.

**Rationale**: The importer currently reports worker phases with `percent: null`, and the UI leaves the previous 0 percent unchanged. A coarse monotonic phase map avoids fabricated precision while ensuring visible movement during imports.

**Alternatives considered**:
- Raw elapsed-time percentage: rejected because it would imply false completion estimates.
- Per-FIT percentage alone: rejected because archive and summary stages would remain invisible.
- Spinner with no text: rejected because it does not identify processing and does not prove progress.

## Decision: Bound progress to existing operation generations

**Decision**: Progress notifications remain controlled by the active import operation and generation. Superseded, cancelled or stale worker messages cannot change the displayed progress.

**Rationale**: This preserves the existing generation guard and prevents a previous import from overwriting a newer operation.

## Decision: Keep heart-rate internals but remove the notice

**Decision**: Preserve all existing heart-rate activity values and internal coverage calculations. Remove only the user-facing render function and its call site for this notice.

**Rationale**: The requested cleanup is presentation-only and must not alter chart data or provider conversion behavior.

**Alternatives considered**:
- Remove coverage calculations: rejected because existing diagnostics and chart code may depend on the data.
- Replace counts with prose: rejected because no user-facing heart-rate provenance summary is requested.
- Hide only Garmin: not sufficient because the existing user-facing note could come from non-Garmin datasets too.
