# Contract: Garmin ZIP Import

## Landing Page

- Garmin is enabled alongside existing sources; its button opens a native file dialog accepting one `.zip`. Cancelling selection does not mutate an existing dashboard.
- Preserve the export-guide link, replace the obsolete landing-page and guide "Coming soon" claims, and provide progress, outcome, actionable error and retry.
- During processing, a newer selection or another source invalidates the previous generation and terminates its worker. Closing the existing progress modal must not be falsely described as cancellation; an explicit cancel control, if added, must invalidate and terminate the operation.

## Archive And Worker

- Accept the original account ZIP and relevant nested uploaded-files ZIPs. Recognize actual fitness summary JSON and FIT session contents, not extension alone. Reject ambiguous duplicate normalized paths, traversal, absolute paths, invalid archive structures and exceeded resource limits. Check compressed and actual expanded sizes, nesting and entry counts including ZIP64 handling; enforce limits across all levels.
- Use a worker protocol with version and operation generation: `init -> ready -> start -> progress* -> complete | error`, plus `cancel`. Require a bounded startup timeout and explicit safe dependency/capability/archive/resource/no-workouts errors. Send no raw exception strings or personal details. Terminate on every terminal outcome or supersession.
- Progress messages contain a bounded phase, processed/total counters when known and percentage when meaningful. Yield during long decompression, parsing and per-entry processing; user-visible progress must continue at intervals of at most five seconds, including long entries and startup. A heartbeat alone must not claim fabricated completion or conceal stalled work.
- Separate mandatory archive/summary errors from isolated optional FIT failures: malformed main input fails before commit; a bad optional recording is counted and does not erase otherwise valid supported summaries. If no valid supported workout remains, do not commit an empty success.

### Initial Resource Ceilings

Use the following initial enforceable ceilings, inclusive, and test one-below, equal and one-above boundaries. Count declared sizes before extraction and actual decompressed bytes while streaming; unknown or dishonest sizes are not exempt. ZIP reader bookkeeping and generated results count against their own limits; count each byte each time it is expanded, including outer extraction of a nested ZIP and inner extraction of its entries.

| Resource | Ceiling |
| --- | --- |
| Selected outer archive | 4 GiB compressed |
| Nesting | Outer ZIP plus one nested ZIP only |
| Combined entries | 100,000, including directories and both levels |
| Combined ZIP directory metadata | 64 MiB |
| All expanded bytes across levels | 8 GiB |
| Single nested ZIP expanded from outer archive | 1 GiB |
| Single mandatory fitness JSON | 64 MiB |
| Single optional FIT payload | 8 MiB |
| Retained normalized activities | 50,000 |
| Retained route points across all activities | 5,000,000 |

Global/mandatory violations are `RESOURCE_LIMIT` pre-commit failures; an oversized individual optional FIT is skipped with a counted diagnostic. Limits must not be used to silently truncate activity summaries, routes or individual workouts: exceeding retained-result limits fails before commit. Reference archive processing and peak memory are acceptance checks, not guaranteed by these numerical ceilings.

Set initialization deadline to 30 seconds. Handle synchronous FIT parsing in an independently terminable child worker without a per-file execution deadline. Main-thread progress display updates elapsed phase time at least every two seconds while work is active, without advancing fabricated counts. If no verified processing progress is observed for a configurable 60 seconds, show a possible-stall status and offer an explicit cancel/retry action; silence alone does not prove a synchronous parser is stuck and must not automatically terminate it. On a confirmed worker failure or resource-limit error, terminate the operation, report an actionable error, preserve the prior dashboard and allow retry. The five-second maximum displayed-update gap and the reference workload must be measured in the foreground browser; background-tab throttling is outside that acceptance run.

## Sport And Field Qualification

- Explicitly allow only demonstrated Garmin running, cycling and swimming values and explicitly verified subtypes. Conflicting `activityType` and `sportType`, unrecognized categories and non-workout FIT types cannot be reclassified. Keep a testable allowlist; do not invoke the existing walk-to-Run FIT helper unchanged.
- Validate `activityId`, UTC instant, source-local wall clock and offset; date and Monday are local-day carriers. Do not fill missing source timezone from the browser as though it were source evidence.
- Summary fields and FIT decoder units must be verified individually with documented source semantics or controlled matching records; record the source and conversion in test fixtures. Until then they are unavailable, not guessed. Accept finite nonnegative supported metrics, preserve zero separately from missing, and do not derive power or gear from unrelated account data.

## Identity, Ownership And Conflict

1. Normalize and group summaries by provider-scoped `activityId`. Equal canonical copies count once; when records for one ID differ, withhold all records in that group and count one conflict group and the number of withheld records. Keep deterministic IDs and ordering across reimports. Canonicalization rules are in the [data model](../data-model.md).
2. Match a recording to a summary when an explicit provider reference is verified, unique on both sides, and no known sport/time/device contradiction exists.
3. If no verified source reference exists, match only when all required fields are present and validated: identical supported sport, UTC starts equal to the nearest second, timer duration within one second, distance within one meter, and consistent device evidence when its semantics are known on both sides. A summary and recording session must each have exactly one compatible counterpart across the complete import; contradictions, missing evidence, overlapping session ownership or any collision block all affected associations.
4. The user-approved multi-field rule is a heuristic, not absolute proof: document its residual false-match risk. A missing, contradictory or non-unique match is not attached or emitted as a duplicate; count and report it while retaining valid summaries. Never loosen tolerances to force a match.
5. Session-boundary or duplicate ambiguity never permits attaching a route, power, or extrema to an arbitrary workout. An unlinked recording is emitted as a standalone activity only with positive, independently verified evidence that it is not represented by any summary or other session; otherwise count and withhold it. Absence of a matching candidate is not proof of independence.
6. Preserve unique standalone recording samples, and segment shared recordings only with valid unambiguous session boundaries. Direct summary metrics have scalar precedence. Derive a missing heart-rate extremum from records only under the existing complete-read, integrity, unit and session-ownership rules. Average cycling power alone never creates best-effort windows.

## Commit And Interoperability

- Adapt to the [data model](../data-model.md) and current `tri-activities-v1` result. Commit through existing `applyImportedDataset` only if the operation is still current and at least one supported activity is valid. Prior source data, routes, media, filters, availability and exports must be replaced/reset together.
- Existing Strava, TrainingPeaks, Apple Health and sample imports preserve their public inputs, outputs, source-specific parsing, failure semantics and selection order. A successful Garmin replacement gets its own status label; a failed, cancelled or superseded preparation leaves the previous history usable.
- Existing availability rules decide visible tabs. Available views preserve filters, navigation and local image sharing; hidden views cannot remain selected or retain an old export target. Tab IDs and order do not change.
- Calendar aggregation and tooltips must honor explicit unavailable duration/distance flags without changing behavior of legacy activities that lack flags; measured `0/true` remains a valid zero. Verify all existing sources with missing, zero and present values.
- The existing metadata-only analysis counter fires once after a committed personal import and carries no workout payload. Raw archives, routes, fields and diagnostics stay local. Other existing external library and counter requests remain possible.