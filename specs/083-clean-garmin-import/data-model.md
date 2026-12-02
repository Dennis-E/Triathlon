# Data Model: Clean Garmin Import Feedback

## Garmin Import Progress

| Field | Type | Meaning | Validation |
|---|---|---|---|
| `generation` | integer | Unique import operation identity | Must match the active operation |
| `phase` | string | Current processing stage | One of loading, summaries, recordings, routes, complete |
| `percent` | number or null | Optional bounded user-facing progress | 0-100; nonterminal imports use a nonzero initial value |
| `status` | string | Human-readable stage | Must describe current work and contain no personal identifiers |
| `stalled` | boolean | Stall affordance state | True only after the existing stall threshold |

## State Transitions

- Loading -> Summaries: percentage moves from 0 to a bounded archive/start range.
- Summaries -> Recordings: percentage advances monotonically.
- Recordings -> Routes: percentage advances monotonically.
- Routes -> Complete: percentage reaches 100.
- Active -> Cancelled/Failed: progress stops and actionable error state appears.
- Active -> Superseded: no stale progress update is accepted.

## Heart-Rate Coverage Internal Entity

The existing coverage object remains available for internal compatibility and testing. It includes direct, recorded, missing, invalid, conflicting and unqualified counts. It is not a presentation entity in this feature and MUST NOT be rendered as a dashboard note.
