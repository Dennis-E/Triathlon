# Research: Garmin Export Import

## Observed Export Evidence

The supplied private account archive contains fitness JSON under `DI_CONNECT/DI-Connect-Fitness` and nested ZIPs under `DI_CONNECT/DI-Connect-Uploaded-Files`. Summary JSON portions yielded 1,778 records with 1,778 unique `activityId` values; the uploaded-file ZIPs contain 30,156 FIT entries. None of their basenames or numeric basename tokens matched a summary activity ID. This is negative evidence against filename-ID joining, not evidence that no valid association exists. Do not copy raw records, filenames, dates, locations or personal identifiers into this feature.

An inspected summary portion has `summarizedActivitiesExport` records with fields including `activityId`, `activityType`, `sportType`, `startTimeGmt`, `startTimeLocal`, `duration`, `movingDuration`, `elapsedDuration`, `distance`, `elevationGain`, `avgHr`, `minHr`, `maxHr`, `avgPower`, `avgBikeCadence`, `name` and `deviceId`. In that portion all 300 UTC timestamps had magnitudes consistent with epoch milliseconds; for 286 of 291 eligible records `distance / duration` approximately matched `avgSpeed`. These are plausibility observations, not proof of unit definitions or universal field semantics. Sport labels `running`, `cycling`, and `swimming` occur in `sportType`. Other categories, record types, units and representation links must not be assumed from this sample.

A local sample of the first 40 readable, size-bounded FIT entries from each of five uploaded-file archives yielded 200 parsed files, of which 12 contained sessions. Each session had exactly one summary within one second and the same sport. Direct comparisons gave no matching `duration`/`total_timer_time` pairs and one matching `distance`/`total_distance` pair; applying summary `duration / 1000` and `elapsedDuration / 1000` to FIT seconds and summary `distance / 100` to FIT meters produced 12 of 12 matches within one second or one meter, respectively. All 12 active-duration ratios were approximately 1000; 11 nonzero distance ratios were approximately 100. This supports milliseconds and centimeters for these observed summary fields and timer semantics for `duration`, not a guarantee about every export variant. The sample does not prove that uniquely matching tuples cannot collide; the user subsequently approved the conservative multi-field rule and its residual risk.

Across all 1,778 summaries, both time fields had epoch-millisecond-scale numeric values and their difference was an integral number of minutes within +/-14 hours. The observed `sportType`/`activityType` pairs include one contradictory `running`/`open_water_swimming` record; the [data model](data-model.md) lists the observed supported pairs and explicitly rejects that conflict. The original ZIP is approximately 0.162 GiB, with 266 outer entries; five nested uploaded-file ZIPs contain 30,156 FIT entries totaling approximately 0.386 GiB uncompressed. The largest nested ZIP is 52.23 MiB, largest FIT entry 2.19 MiB, and largest fitness JSON 7.20 MiB. These are aggregate local observations, not bounds on future exports.

A privacy-safe local FIT comparison found matching average and maximum heart rate in 12 of 12 comparable sessions, ascent after centimeter-to-meter conversion in 10 of 10, bike power in 3 of 3, and bike cadence in 2 of 2. No comparable minimum-heart-rate FIT summary was present in that sample. The gear-related fitness JSON contains one empty object and provides no verifiable workout-to-gear association. A strict FIT parse accepted 198 of 200 sampled files, including 10 of the 12 files containing sessions; the other two were not treated as integrity-qualified recordings.

Garmin's [FIT time documentation](https://developer.garmin.com/fit/cookbook/datetime/) distinguishes UTC timestamps, local timestamps and relative FIT times; its [duration documentation](https://developer.garmin.com/fit/cookbook/durations/) distinguishes timer, elapsed and moving duration. Its [file-type documentation](https://developer.garmin.com/fit/file-types/) identifies a FIT `file_id` as file metadata, not a Garmin Connect activity ID. These sources document FIT, not the private JSON export format.

## Decisions

### Browser runtime and archives

**Decision**: Implement a Garmin worker and provider-specific archive adapter using the existing ZIP library, with bounded nested readers, path/size/integrity validation, cancellation and progress. Consume relevant JSON and FIT entries incrementally and release each reader/buffer. Inspect the active worker's capabilities and dependency load before processing.

**Rationale**: The sample has tens of thousands of FIT files; the Apple Health worker already demonstrates operation generations, startup failure, progress and transferable route buffers. `zip-importer.js` does not recursively read nested ZIPs and its JSZip/`window` dependencies are not directly worker-safe.

**Alternatives considered**: Loading the complete nested archive with JSZip on the UI thread risks memory exhaustion and stalled progress. Rewriting the existing TrainingPeaks importer as Garmin would change provider behavior. The exact buffering strategy must pass the scale and five-second progress gates; entry-at-a-time alone is not proof of bounded total memory.

### Schema, units and sport

**Decision**: Treat summary JSON as candidate workouts, not all JSON or all FIT files as workouts. Build an explicit source-field/unit and sport allowlist in [data-model.md](data-model.md); validate each mapping against source documentation or controlled FIT/summary comparisons before enabling it. Check UTC/local consistency and preserve local calendar components. Unknown fields, units and sports remain unavailable or skipped with aggregate diagnostics.

**Rationale**: The observed key names and plausibility statistics do not prove units, active-time semantics, or sport subtype meanings. `normalizeSportForFit` maps walking to Run and is unsuitable for the Garmin allowlist.

**Alternatives considered**: Guessing units from magnitude or mapping every unknown sport to the nearest supported sport would silently corrupt data. Do not use the Strava CSV parser as a conversion shortcut.

### Association and duplicates

**Decision**: Accept a documented provider identifier/reference when unique and consistent; otherwise accept the user-approved mutually unique and consistent start-time, sport, timer-duration and distance match in [contracts/garmin-import.md](contracts/garmin-import.md). Withhold and report contradictory, missing-evidence or ambiguous recordings while retaining reliable summaries. Equal summary IDs with identical canonical records count once; conflicting records sharing an ID are all withheld and counted.

**Rationale**: No sampled basename matches an activity ID. A multi-field, one-to-one match is more discriminating than timestamp proximity alone, but is still a heuristic with residual false-match risk; the user accepted that tradeoff. Verify collision handling and reported coverage with synthetic adversarial cases and the supplied archive.

**Alternatives considered**: Pairing archives or records in filename order, or choosing the nearest timestamp, can attach another workout's route or power. Importing every unlinked FIT alongside summaries can duplicate activities.

### Fields, routes and power

**Decision**: Adapt compatible source values to `tri-activities-v1` and existing availability rules; distinguish absent from measured zero with existing flags. Use validated summary data for scalar values, recording data for uniquely associated tracks and qualifying timed power; a scalar average is not a time series. Only use record-derived extrema after complete integrity and session-boundary evidence. Never treat device names as equipment.

**Rationale**: Existing visualizations, route maps, power bests, source-local time and heart-rate provenance rely on established contracts; existing standalone and multisport FIT ownership rules must remain intact.

**Alternatives considered**: New provider-specific dashboard models, invented zeroes, generated activity titles for word clouds, daily wellness data, or cross-workout sample association.

### Import ownership and privacy

**Decision**: Integrate worker lifecycle with `beginImportOperation`, generation checks, `applyImportedDataset` and existing counter semantics. Keep all personal data in local memory, report bounded safe counters, and update stale Garmin guidance.

**Rationale**: A prepared import must not replace the previous dashboard until successful; superseded workers cannot publish progress or data. The existing counter excludes workout payloads and is recorded once per committed personal import.

**Alternatives considered**: A separate state path or premature clearing would break source switching and failure recovery. Describing the whole app as offline would misstate existing network use.

### Limits and evidence gates

**Decision**: Use the initial explicit ceilings in the [import contract](contracts/garmin-import.md), which exceed the measured reference export; verify actual expanded bytes, directory sizes, nested archives, results and point counts. A mandatory/global limit overrun fails safely and retains the previous history; an oversized optional FIT is skipped and reported. Guard synchronous FIT decoding with a separately terminable execution context so its owner can continue meaningful status updates; a slow parser is not terminated solely due to elapsed time.

**Rationale**: Untrusted nested archives need zip-bomb protection while the reference export must remain supported. Initial limits use measured sample sizes and headroom, not filename assumptions; actual browser throughput, memory and progress requirements remain acceptance gates, not established results.

**Alternatives considered**: Unlimited extraction or a low inherited Apple Health limit would respectively risk exhaustion or reject the required sample.