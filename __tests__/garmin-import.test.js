const utils = require('../src/garmin-utils');
const importer = require('../src/garmin-importer');
const zip = require('@zip.js/zip.js/index-native.js');

const base = {
  activityId: 123,
  activityType: 'running',
  sportType: 'running',
  startTimeGmt: Date.UTC(2025, 2, 1, 23, 30),
  startTimeLocal: Date.UTC(2025, 2, 2, 0, 30),
  distance: 500000,
  duration: 1800000,
  elapsedDuration: 2000000
};

describe('Garmin activity normalization', () => {
  test.each([
    ['running', 'running', 'Run'],
    ['cycling', 'virtual_ride', 'Bike'],
    ['swimming', 'open_water_swimming', 'Swim']
  ])('normalizes %s / %s to %s', (sportType, activityType, sport) => {
    const activity = utils.normalizeSummary({ ...base, sportType, activityType });
    expect(activity).toMatchObject({ sport, distance: 5, duration: 1800, distanceAvailable: true, durationAvailable: true });
    expect(activity.startTime.toISOString()).toBe('2025-03-01T23:30:00.000Z');
    expect(activity.sourceLocalStart).toMatchObject({ year: 2025, month: 3, day: 2, hour: 0, minute: 30, offsetMinutes: 60 });
    expect(activity.date.getDate()).toBe(2);
  });

  test('does not classify unsupported or inconsistent sports', () => {
    expect(utils.normalizeSummary({ ...base, activityType: 'walking' })).toBeNull();
    expect(utils.normalizeSummary({ ...base, activityType: 'open_water_swimming' })).toBeNull();
    expect(utils.normalizeSummary({ ...base, sportType: 'unknown' })).toBeNull();
  });

  test('distinguishes measured zero from missing or invalid values', () => {
    const zero = utils.normalizeSummary({ ...base, distance: 0, duration: 0 });
    expect(zero).toMatchObject({ distance: 0, distanceAvailable: true, duration: 0, durationAvailable: true });
    const missing = utils.normalizeSummary({ ...base, distance: null, duration: -1 });
    expect(missing).toMatchObject({ distance: 0, distanceAvailable: false, duration: 0, durationAvailable: false });
  });

  test('rejects invalid identity or inconsistent local time', () => {
    expect(utils.normalizeSummary({ ...base, activityId: null })).toBeNull();
    expect(utils.normalizeSummary({ ...base, startTimeLocal: base.startTimeGmt + 1 })).toBeNull();
    expect(utils.normalizeSummary({ ...base, startTimeLocal: base.startTimeGmt + 15 * 60 * 60000 })).toBeNull();
  });

  test('deduplicates identical source records and withholds conflicting IDs', () => {
    const result = utils.normalizeSummaries([base, { ...base }, { ...base, activityId: 456 }, { ...base, activityId: 456, distance: 200 }]);
    expect(result.activities).toHaveLength(1);
    expect(result.diagnostics).toMatchObject({ importedCount: 1, duplicateCount: 1, identityConflictCount: 1 });
    expect(() => utils.normalizeSummaries([base], { maxActivities: 0 }))
      .toThrow(expect.objectContaining({ code: 'RESOURCE_LIMIT' }));
  });

  test('preserves verified workout heart-rate and elevation summaries', () => {
    const activity = utils.normalizeSummary({ ...base, avgHr: 145, minHr: 70, maxHr: 180, elevationGain: 12500 });
    expect(activity).toMatchObject({ avgHeartRate: 145, minHeartRate: 70, maxHeartRate: 180, elevationGain: 125 });
    const invalid = utils.normalizeSummary({ ...base, minHr: 190, maxHr: 80 });
    expect(invalid).toMatchObject({ minHeartRate: null, maxHeartRate: null });
  });
});

describe('Garmin ZIP import', () => {
  async function archive(includeSummary = true, summary = base, copies = 1) {
    const inner = new zip.ZipWriter(new zip.BlobWriter());
    for (let index = 0; index < copies; index += 1) {
      await inner.add(`synthetic-${index}.fit`, new zip.Uint8ArrayReader(new Uint8Array([1, 2, 3])));
    }
    const innerBlob = await inner.close();
    const outer = new zip.ZipWriter(new zip.BlobWriter());
    if (includeSummary) await outer.add('DI_CONNECT/DI-Connect-Fitness/summarizedActivities.json',
      new zip.TextReader(JSON.stringify([{ summarizedActivitiesExport: [summary] }])));
    await outer.add('DI_CONNECT/DI-Connect-Uploaded-Files/workouts.zip', new zip.BlobReader(innerBlob));
    return outer.close();
  }

  test('imports summaries from the original nested layout and counts unreadable optional FIT', async () => {
    const progress = [];
    const result = await importer.importGarminZip(await archive(), update => progress.push(update), {
      zip, parseFit: async () => { throw new Error('private-filename'); }
    });
    expect(result.activities).toHaveLength(1);
    expect(result.activities[0]).toMatchObject({ sport: 'Run', distance: 5, duration: 1800 });
    expect(result.diagnostics.skippedRecordingCount).toBe(1);
    expect(JSON.stringify(result.diagnostics)).not.toContain('private-filename');
    expect(progress.length).toBeGreaterThan(0);
  });

  test('rejects an export without supported summaries', async () => {
    await expect(importer.importGarminZip(await archive(false), undefined, { zip }))
      .rejects.toMatchObject({ code: 'NO_SUPPORTED_WORKOUTS' });
  });

  test('reports an oversized optional FIT without discarding valid summaries', async () => {
    const result = await importer.importGarminZip(await archive(), undefined, { zip, limits: { fitBytes: 2 } });
    expect(result.activities).toHaveLength(1);
    expect(result.diagnostics.skippedRecordingCount).toBe(1);
    for (const fitBytes of [3, 4]) {
      const accepted = await importer.importGarminZip(await archive(), undefined,
        { zip, limits: { fitBytes }, parseFit: async () => ({ sessions: [], file_ids: [] }) });
      expect(accepted.diagnostics.skippedRecordingCount).toBe(0);
    }
  });

  test('enforces retained activity limits inclusively', async () => {
    await expect(importer.importGarminZip(await archive(), undefined, { zip, limits: { activities: 0 } }))
      .rejects.toMatchObject({ code: 'RESOURCE_LIMIT' });
    for (const activities of [1, 2]) {
      const result = await importer.importGarminZip(await archive(), undefined, { zip, limits: { activities } });
      expect(result.activities).toHaveLength(1);
    }
  });

  test('attaches route points only after a unique matching FIT session', async () => {
    const fitData = {
      file_ids: [{ type: 'activity' }],
      sessions: [{ sport: 'running', start_time: new Date(base.startTimeGmt), total_timer_time: 1800,
        total_distance: 5000, timestamp: new Date(base.startTimeGmt + 2000000) }],
      records: [{ position_lat: 37, position_long: -122 }, { position_lat: 37.01, position_long: -122.01 }]
    };
    const result = await importer.importGarminZip(await archive(), undefined, { zip, parseFit: async () => fitData });
    expect(result.gpsTracksByActivityId['garmin-123']).toMatchObject({ sport: 'Run', points: [[37, -122], [37.01, -122.01]] });
    await expect(importer.importGarminZip(await archive(), undefined, { zip, parseFit: async () => fitData, limits: { points: 1 } }))
      .rejects.toMatchObject({ code: 'RESOURCE_LIMIT' });
    for (const points of [2, 3]) {
      const accepted = await importer.importGarminZip(await archive(), undefined, { zip, parseFit: async () => fitData, limits: { points } });
      expect(accepted.gpsTracksByActivityId['garmin-123'].points).toHaveLength(2);
    }
  });

  test('withholds both recordings when two FIT sessions match the same summary', async () => {
    const fitData = { file_ids: [{ type: 'activity' }], sessions: [{ sport: 'running', start_time: new Date(base.startTimeGmt),
      total_timer_time: 1800, total_distance: 5000, timestamp: new Date(base.startTimeGmt + 2000000) }],
      records: [{ position_lat: 37, position_long: -122 }, { position_lat: 37.01, position_long: -122.01 }] };
    const result = await importer.importGarminZip(await archive(true, base, 2), undefined, { zip, parseFit: async () => fitData });
    expect(result.activities).toHaveLength(1);
    expect(Object.keys(result.gpsTracksByActivityId)).toHaveLength(0);
    expect(result.diagnostics.skippedRecordingCount).toBe(2);
  });

  test('simplifies long route segments before returning them to the dashboard', async () => {
    const records = Array.from({ length: 101 }, (_, index) => ({ position_lat: 37 + index * 0.00001, position_long: -122 }));
    const fitData = { file_ids: [{ type: 'activity' }], sessions: [{ sport: 'running', start_time: new Date(base.startTimeGmt),
      total_timer_time: 1800, total_distance: 5000, timestamp: new Date(base.startTimeGmt + 2000000) }], records };
    const result = await importer.importGarminZip(await archive(), undefined, { zip, parseFit: async () => fitData });
    const points = result.gpsTracksByActivityId['garmin-123'].points;
    expect(points.length).toBeLessThan(records.length);
    expect(points[0]).toEqual([37, -122]);
    expect(points.at(-1)).toEqual([37.001, -122]);
  });

  test('derives bike power efforts from matched timed records, not a scalar average', async () => {
    const bike = { ...base, sportType: 'cycling', activityType: 'cycling', avgPower: 220 };
    const fitData = {
      file_ids: [{ type: 'activity' }],
      sessions: [{ sport: 'cycling', start_time: new Date(base.startTimeGmt), total_timer_time: 1800,
        total_distance: 5000, timestamp: new Date(base.startTimeGmt + 2000000) }],
      records: Array.from({ length: 6 }, (_, index) => ({ timestamp: new Date(base.startTimeGmt + index * 1000), distance: index * 5, power: 220 }))
    };
    const result = await importer.importGarminZip(await archive(true, bike), undefined,
      { zip, parseFit: async () => fitData, powerPbUtils: require('../src/power-pb-utils') });
    expect(result.activities[0].avgWatts).toBe(220);
    expect(result.fitBestEffortsByActivityId['garmin-123'].powerEfforts).toEqual(expect.arrayContaining([
      expect.objectContaining({ targetSeconds: 5, avgPower: 220 })
    ]));
  });

  test('derives missing heart-rate extrema only from qualified complete FIT recordings', async () => {
    const fitData = {
      file_ids: [{ type: 'activity' }],
      sessions: [{ sport: 'running', start_time: new Date(base.startTimeGmt), total_timer_time: 1800,
        total_distance: 5000, timestamp: new Date(base.startTimeGmt + 2000000) }],
      records: [{ timestamp: new Date(base.startTimeGmt + 1000), heart_rate: 80 },
        { timestamp: new Date(base.startTimeGmt + 2000), heart_rate: 170 }],
      heartRateReadEvidence: { readStatus: 'complete', lengthValidated: true, integrityValidated: true,
        strictParseCompleted: true, recordsComplete: true, resourceLimited: false, unit: 'bpm',
        summaryFieldPresence: [{ minimum: 'missing', maximum: 'missing' }] }
    };
    const result = await importer.importGarminZip(await archive(), undefined, { zip, parseFit: async () => fitData });
    expect(result.activities[0]).toMatchObject({ minHeartRate: 80, maxHeartRate: 170,
      heartRateProvenance: { minimum: { source: 'records' }, maximum: { source: 'records' } } });
    fitData.heartRateReadEvidence.summaryFieldPresence[0].minimum = 'invalid';
    const invalid = await importer.importGarminZip(await archive(), undefined, { zip, parseFit: async () => fitData });
    expect(invalid.activities[0].minHeartRate).toBeNull();
  });
});