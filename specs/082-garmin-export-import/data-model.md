# Data Model: Garmin Export Import

This design preserves the existing `tri-activities-v1` dashboard contract. Actual Garmin mapping requires verified source semantics; observed field names alone do not prove units. [contracts/garmin-import.md](contracts/garmin-import.md) defines the association and lifecycle rules.

## Garmin Summary Candidate

Read `summarizedActivitiesExport` arrays from relevant fitness JSON portions, not unrelated account, wellness, or planned-workout data. An eligible candidate has a nonempty stable `activityId`, an explicitly supported `activityType`/`sportType` combination and a valid UTC start. Derive a stable `garmin-`-scoped activity ID from the source ID; detect repeated identical IDs and conflicting content deterministically. Do not emit source IDs in logs or network requests.

| Existing field | Garmin source candidate and mapping gate |
| --- | --- |
| `id`, `sportRaw`, `sport` | Source `activityId`, original sport and the explicit Run/Bike/Swim pair allowlist below. Reject inconsistent or unknown classifications; walking, hiking, strength and unrelated FIT file types are not workouts in scope. |
| `startTime`, `date`, `monday`, `sourceLocalStart` | For the observed summary format, parse finite `startTimeGmt` and `startTimeLocal` as numeric epoch-millisecond carriers. Use UTC getters on the latter to recover wall-clock components, not to assert an instant; calculate offset minutes as `(startTimeLocal - startTimeGmt) / 60000`. Require an integer offset within +/-14 hours, valid calendar components, and the existing source-local consistency check; use `startTimeGmt` as the instant and construct `date`/`monday` from the source-local day. Invalid or unavailable local time skips the workout with a diagnostic, rather than adopting the browser timezone. |
| `distance`, `distanceAvailable` | In the observed summary format `distance` is consistent with centimeters: divide by 100,000 for km. Confirm the format version and controlled comparisons before applying this mapping to other variants. Measured nonnegative zero => `0/true`; absent/invalid => legacy `0/false`. |
| `duration`, `durationAvailable` | In the observed summary format `duration / 1000` matched FIT timer seconds; use this only for the verified format. Never substitute `elapsedDuration` (also observed in milliseconds) for active time. If semantics cannot be established, leave `0/false`. `movingDuration` is not assumed interchangeable with active duration. |
| `avgHeartRate`, `minHeartRate`, `maxHeartRate` | `avgHr`, `minHr`, `maxHr` only when verified bpm and valid. Preserve existing independent extrema/provenance semantics; invalid or reversed direct pair is excluded as established by heart-rate rules. |
| `avgWatts`, `avgCadence`, `totalSteps`, `elevationGain` | Map `avgPower` only for Bike, sport-appropriate cadence only with verified unit and cadence semantics, explicit run steps only when supported, `elevationGain` only with verified meters. Missing is `null`, not invented. |
| `name`, `equipment` | Genuine source `name` only; no generated fallback as word-cloud content. Equipment only from genuine verified gear association, otherwise empty; `deviceId` is not equipment. |

Each field requires finite, valid and nonnegative values where appropriate. Unknown or invalid optional data remains unavailable with a counter; measured zero is not missing. Source-derived optional values are enabled only after a controlled field/unit comparison; FIT records alone do not establish that the JSON units match. Candidate identity is separate from route and power ownership.

For the observed format, allow these exact `(sportType, activityType)` pairs, case-normalized: `running` with `running`, `trail_running`, or `treadmill_running`; `cycling` with `cycling`, `indoor_cycling`, `mountain_biking`, `road_biking`, or `virtual_ride`; `swimming` with `lap_swimming` or `open_water_swimming`. Other pairs are skipped and counted until independently qualified; in particular `running` with `open_water_swimming` is conflicting, not Run or Swim. This is a conservative supported subset, not a claim that other Garmin sport types are invalid.

Mapping checks include synthetic `distance = 100000` -> 1 km and `duration = 60000` -> 60 s; missing differs from numeric zero. The source schema does not declare a version: these conversions are supported by the observed sample only, not a guaranteed discriminator of all future exports. Any changed/unknown source semantics require evidence before mapping. `startTimeLocal`/`startTimeGmt` minute-offset and +/-14-hour consistency held for all 1,778 observed summaries; this does not prove correctness for all variants.

## Recording, Identity And Deduplication

A recording is a FIT payload inside a validated nested uploaded-files ZIP. Inspect actual FIT type and sessions; exclude non-workout files, unsupported sports and ambiguous session boundaries. Ownership uses either a verified source reference or the user-approved mutually unique sport, UTC start, timer duration and distance match with compatible known device evidence, as defined in the import contract. This heuristic has residual false-match risk; evidence is transient and never logged.

Summary `activityId` is authoritative only within its provider scope. Equal IDs with canonically equal summaries collapse; conflicting payloads for one ID are all withheld and counted, never overwritten or merged. Canonicalize the entire original summary as structured data with sorted object keys, preserved array order and typed scalar values, distinguishing absent fields, null and zero; duplicate JSON object keys make the relevant summary file invalid rather than allowing parser-dependent overwrite. A matched summary/recording produces one activity. No association, sample attachment or duplicate suppression based only on approximate time or filename order. Exact validation and deterministic one-to-one collision handling are defined in the import contract.

An unmatched FIT session may become a standalone workout only when it has its own complete reliable identity and sufficient evidence that it is not represented by any summary or other session. Otherwise withhold the ambiguous candidate with a diagnostic; do not create an extra workout merely because matching failed. This policy must be checked against the supplied archive before accepting the feature.

## Auxiliary Data

`gpsTracksByActivityId[String(id)]` contains `{ sport, points, segments? }` in latitude/longitude degrees. Keep valid coordinates and disconnected segments; an isolated point does not enable a heatmap. A standalone recording retains all own samples, while shared/multisport recordings use only unambiguous session boundaries.

`fitBestEffortsByActivityId[String(id)]` contains `{ powerEfforts: [...] }` in the existing power-best format. Only an integrity-qualified and uniquely owned Bike power series can generate efforts using existing duration and coverage rules. An average without timed power produces none. Missing, damaged or ambiguous optional FIT content preserves a valid summary and increments safe diagnostics.

## Dataset And Lifecycle

The prepared dataset contains `kind: 'tri-activities-v1'`, `sourceLabel: 'Garmin ZIP import'`, `sourceType: 'personal'`, `activities`, `rawCsvData: []`, route/power maps and bounded aggregate diagnostics. Hydrate `Date` instances before commit. No media library is created without genuinely supported media.

```text
idle -> selected -> initializing -> reading summaries -> reading recordings
     -> prepared -> committed -> rendered | render-warning
pre-commit -> failed | cancelled | superseded
```

Only the current generation can publish status or commit. Missing supported workouts is a pre-commit failure. Replace all prior source state atomically at the existing commit boundary, then recompute visualization eligibility, filters and export state; count a committed personal import once. Stale workers and buffers are released. Diagnostics contain bounded counts and safe error codes, never personal values, IDs, paths, coordinates, raw data or exception strings.

The existing calendar currently ignores `distanceAvailable` and `durationAvailable` and treats numeric fallback zero as measured zero. Make calendar aggregation and tooltip values honor explicit `false` flags, while preserving legacy behavior when flags are absent and retaining actual `0/true`. Cover all three cases for Garmin and existing provider fixtures.