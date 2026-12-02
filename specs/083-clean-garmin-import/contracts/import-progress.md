# Contract: Garmin Import Progress and Diagnostic Cleanup

## Progress contract

The Garmin import controller exposes progress as:

- `percent`: bounded integer or `null` only for a fallback during unknown exact work
- `stage`: short, user-readable processing text
- `stalled`: whether existing cancel/retry affordances should be shown

Requirements:

1. A new Garmin operation starts with a meaningful loading status and a nonzero percentage.
2. Percentage updates are monotonic for the active operation.
3. Progress updates from an older generation are ignored.
4. Status updates occur across loading, summary, recording and route phases.
5. Completion reaches 100 percent; cancellation and failure do not reach 100 percent.

## Heart-rate diagnostic contract

The application MUST keep existing internal heart-rate extrema and coverage fields unchanged.

The `heartRateImportNote` element MUST remain hidden and have no technical coverage text in rendered views. The rendering function MAY remain for backward compatibility but MUST not generate or display direct/recorded/missing/invalid/conflict/unqualified coverage sentences.
