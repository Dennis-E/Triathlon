(function exposeGarminUtils(root) {
  'use strict';

  function failure(code) {
    const error = new Error(code);
    error.code = code;
    return error;
  }

  function canonical(value) {
    if (value === undefined) return '["missing"]';
    if (value === null) return '["null"]';
    if (Array.isArray(value)) return '["array",' + value.map(canonical).join(',') + ']';
    if (typeof value === 'object') return '["object",' + Object.keys(value).sort()
      .map(key => '[' + JSON.stringify(key) + ',' + canonical(value[key]) + ']').join(',') + ']';
    if (typeof value === 'number' && !Number.isFinite(value)) return '["invalid-number"]';
    return '[' + JSON.stringify(typeof value) + ',' + JSON.stringify(value) + ']';
  }

  function parseUniqueJson(text) {
    let result;
    try { result = JSON.parse(text); }
    catch (error) { throw failure('INVALID_ARCHIVE'); }
    const stack = [];
    for (let index = 0; index < text.length; index += 1) {
      const character = text[index];
      if (character === '{') stack.push(new Set());
      else if (character === '[') stack.push(null);
      else if (character === '}' || character === ']') stack.pop();
      else if (character === '"') {
        const start = index;
        for (index += 1; index < text.length; index += 1) {
          if (text[index] === '\\') { index += 1; continue; }
          if (text[index] === '"') break;
        }
        let next = index + 1;
        while (next < text.length && /\s/.test(text[next])) next += 1;
        if (text[next] === ':' && stack.length && stack[stack.length - 1] instanceof Set) {
          const key = JSON.parse(text.slice(start, index + 1));
          const keys = stack[stack.length - 1];
          if (keys.has(key)) throw failure('INVALID_ARCHIVE');
          keys.add(key);
        }
      }
    }
    return result;
  }

  function diagnostics() {
    return { importedCount: 0, duplicateCount: 0, invalidWorkoutCount: 0, identityConflictCount: 0,
      unsupportedBySport: Object.create(null), unavailableByMetricAndReason: Object.create(null),
      skippedRecordingCount: 0, skippedRouteCount: 0 };
  }

  function count(table, key, amount = 1) {
    const allowed = new Set(['running', 'cycling', 'swimming', 'walking', 'hiking', 'strength_training', 'yoga', 'rowing',
      'indoor_rowing', 'cardio', 'fitness_equipment', 'otherUnknown']);
    const normalized = String(key || '').toLowerCase();
    const safeKey = allowed.has(normalized) ? normalized : 'otherUnknown';
    table[safeKey] = (table[safeKey] || 0) + amount;
  }

  const SPORTS = Object.freeze({
    running: { running: 'Run', trail_running: 'Run', treadmill_running: 'Run' },
    cycling: { cycling: 'Bike', indoor_cycling: 'Bike', mountain_biking: 'Bike', road_biking: 'Bike', virtual_ride: 'Bike' },
    swimming: { lap_swimming: 'Swim', open_water_swimming: 'Swim' }
  });

  function normalizeSummary(record) {
    if (!record || typeof record !== 'object' || Array.isArray(record)) return null;
    const identity = typeof record.activityId === 'number' && Number.isSafeInteger(record.activityId)
      ? String(record.activityId) : typeof record.activityId === 'string' ? record.activityId.trim() : '';
    if (!/^\d+$/.test(identity)) return null;
    const sportType = String(record.sportType || '').toLowerCase();
    const sportRaw = String(record.activityType || '').toLowerCase();
    const sport = Object.prototype.hasOwnProperty.call(SPORTS, sportType) &&
      Object.prototype.hasOwnProperty.call(SPORTS[sportType], sportRaw) ? SPORTS[sportType][sportRaw] : null;
    if (!sport) return null;
    const startMs = record.startTimeGmt;
    const localMs = record.startTimeLocal;
    if (!Number.isFinite(startMs) || !Number.isFinite(localMs)) return null;
    const offsetMinutes = (localMs - startMs) / 60000;
    if (!Number.isInteger(offsetMinutes) || Math.abs(offsetMinutes) > 840) return null;
    const startTime = new Date(startMs);
    const localTime = new Date(localMs);
    if (!Number.isFinite(startTime.getTime()) || !Number.isFinite(localTime.getTime()) || localTime.getUTCFullYear() < 100) return null;
    const local = { year: localTime.getUTCFullYear(), month: localTime.getUTCMonth() + 1, day: localTime.getUTCDate(),
      hour: localTime.getUTCHours(), minute: localTime.getUTCMinutes(), second: localTime.getUTCSeconds(), offsetMinutes };
    const date = new Date(local.year, local.month - 1, local.day);
    const monday = new Date(date);
    monday.setDate(monday.getDate() - (monday.getDay() + 6) % 7);
    const distanceAvailable = Number.isFinite(record.distance) && record.distance >= 0;
    const durationAvailable = Number.isFinite(record.duration) && record.duration >= 0;
    const positive = value => Number.isFinite(value) && value > 0 ? value : null;
    const heartRateEvidence = value => {
      const missing = value === undefined || value === null || value === '';
      const valid = Number.isInteger(value) && value > 0 && value < 255;
      return { value: valid ? value : null, status: missing ? 'missing' : valid ? 'valid' : 'invalid',
        source: missing ? null : 'summary', reason: missing ? 'missing' : valid ? null : 'invalid_value', sampleCount: null, readComplete: null };
    };
    const heartRateProvenance = { minimum: heartRateEvidence(record.minHr), maximum: heartRateEvidence(record.maxHr) };
    if (heartRateProvenance.minimum.value !== null && heartRateProvenance.maximum.value !== null &&
        heartRateProvenance.minimum.value > heartRateProvenance.maximum.value) {
      for (const kind of ['minimum', 'maximum']) heartRateProvenance[kind] = {
        value: null, status: 'invalid', source: 'summary', reason: 'reversed_pair', sampleCount: null, readComplete: null };
    }
    return { id: 'garmin-' + identity, sportRaw, sport, startTime, date, monday, sourceLocalStart: local,
      distance: distanceAvailable ? record.distance / 100000 : 0, distanceAvailable,
      duration: durationAvailable ? record.duration / 1000 : 0, durationAvailable,
      avgHeartRate: Number.isInteger(record.avgHr) && record.avgHr > 0 && record.avgHr < 255 ? record.avgHr : null,
      minHeartRate: heartRateProvenance.minimum.value, maxHeartRate: heartRateProvenance.maximum.value, heartRateProvenance,
      avgWatts: sport === 'Bike' ? positive(record.avgPower) : null,
      avgCadence: sport === 'Bike' ? positive(record.avgBikeCadence) : null,
      totalSteps: null, elevationGain: Number.isFinite(record.elevationGain) && record.elevationGain >= 0 ? record.elevationGain / 100 : null,
      name: typeof record.name === 'string' ? record.name.trim() : '', equipment: '' };
  }

  function normalizeSummaries(records, options = {}) {
    const report = diagnostics();
    const groups = new Map();
    for (const record of Array.isArray(records) ? records : []) {
      const identity = record && record.activityId != null ? String(record.activityId).trim() : '';
      if (!/^\d+$/.test(identity) || (typeof record.activityId === 'number' && !Number.isSafeInteger(record.activityId))) {
        report.invalidWorkoutCount += 1;
        continue;
      }
      if (!groups.has(identity)) groups.set(identity, []);
      groups.get(identity).push(record);
    }
    const activities = [];
    for (const group of groups.values()) {
      const fingerprints = new Set(group.map(canonical));
      if (fingerprints.size > 1) {
        report.identityConflictCount += 1;
        report.invalidWorkoutCount += group.length;
        continue;
      }
      report.duplicateCount += group.length - 1;
      const activity = normalizeSummary(group[0]);
      if (!activity) {
        const sportType = String(group[0].sportType || '').toLowerCase();
        const sportRaw = String(group[0].activityType || '').toLowerCase();
        if (!Object.prototype.hasOwnProperty.call(SPORTS, sportType) || !Object.prototype.hasOwnProperty.call(SPORTS[sportType], sportRaw)) {
          count(report.unsupportedBySport, sportRaw);
        } else report.invalidWorkoutCount += 1;
        continue;
      }
      if (activities.length >= (options.maxActivities ?? 50000)) throw failure('RESOURCE_LIMIT');
      activities.push(activity);
    }
    activities.sort((first, second) => first.startTime - second.startTime || first.id.localeCompare(second.id));
    report.importedCount = activities.length;
    return { activities, diagnostics: report };
  }

  const api = { failure, canonical, parseUniqueJson, diagnostics, count, normalizeSummary, normalizeSummaries };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.garminUtils = api;
})(typeof self !== 'undefined' ? self : typeof window !== 'undefined' ? window : null);