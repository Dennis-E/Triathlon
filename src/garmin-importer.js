(function exposeGarminImporter(root) {
  'use strict';

  const LIMITS = Object.freeze({
    fileBytes: 4 * 1024 ** 3,
    directoryBytes: 64 * 1024 ** 2,
    entries: 100000,
    totalBytes: 8 * 1024 ** 3,
    nestedBytes: 1024 ** 3,
    jsonBytes: 64 * 1024 ** 2,
    fitBytes: 8 * 1024 ** 2,
    activities: 50000,
    points: 5000000
  });

  function failure(code) {
    const error = new Error(code);
    error.code = code;
    return error;
  }

  function createBudget(overrides = {}) {
    return { limits: { ...LIMITS, ...overrides }, entries: 0, declaredBytes: 0, expandedBytes: 0, directoryBytes: 0 };
  }

  function safePath(path) {
    if (typeof path !== 'string' || path.includes('\0') || path.includes(':')) throw failure('INVALID_ARCHIVE');
    const normalized = path.replace(/\\/g, '/');
    if (normalized.startsWith('/') || normalized.split('/').includes('..')) throw failure('INVALID_ARCHIVE');
    const result = normalized.split('/').filter(part => part && part !== '.').join('/');
    if (!result) throw failure('INVALID_ARCHIVE');
    return result;
  }

  function addExpandedBytes(budget, count) {
    if (!Number.isSafeInteger(count) || count < 0 || count > budget.limits.totalBytes - budget.expandedBytes) throw failure('RESOURCE_LIMIT');
    budget.expandedBytes += count;
  }

  function validateEntries(entries, budget, depth) {
    if (!Number.isInteger(depth) || depth < 0 || depth > 1 || !Array.isArray(entries)) throw failure('INVALID_ARCHIVE');
    const seen = new Set();
    for (const entry of entries) {
      const path = safePath(entry.filename);
      if (seen.has(path) || entry.encrypted) throw failure('INVALID_ARCHIVE');
      seen.add(path);
      budget.entries += 1;
      if (budget.entries > budget.limits.entries) throw failure('RESOURCE_LIMIT');
      if (!Number.isSafeInteger(entry.uncompressedSize) || entry.uncompressedSize < 0 ||
          !Number.isSafeInteger(entry.compressedSize) || entry.compressedSize < 0) throw failure('INVALID_ARCHIVE');
        if (entry.uncompressedSize > budget.limits.totalBytes - budget.declaredBytes) throw failure('RESOURCE_LIMIT');
        budget.declaredBytes += entry.uncompressedSize;
      if (depth === 1 && /\.zip$/i.test(path)) throw failure('INVALID_ARCHIVE');
      if (depth === 0 && /\.zip$/i.test(path) && entry.uncompressedSize > budget.limits.nestedBytes) throw failure('RESOURCE_LIMIT');
      if (depth === 0 && /(?:^|\/)DI-Connect-Fitness\/.*summarizedActivities\.json$/i.test(path) && entry.uncompressedSize > budget.limits.jsonBytes) throw failure('RESOURCE_LIMIT');
    }
    return entries;
  }

  async function checkDirectory(file, budget) {
    if (!file || typeof file.slice !== 'function' || !Number.isSafeInteger(file.size) || file.size < 22) throw failure('INVALID_ARCHIVE');
    const bytes = new Uint8Array(await file.slice(Math.max(0, file.size - 65557)).arrayBuffer());
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let found = -1;
    for (let offset = bytes.length - 22; offset >= 0; offset--) {
      if (view.getUint32(offset, true) === 0x06054b50 && offset + 22 + view.getUint16(offset + 20, true) === bytes.length) { found = offset; break; }
    }
    if (found < 0) throw failure('INVALID_ARCHIVE');
    let size = view.getUint32(found + 12, true);
    let count = view.getUint16(found + 10, true);
    if (size === 0xffffffff || count === 0xffff) {
      if (found < 20 || view.getUint32(found - 20, true) !== 0x07064b50) throw failure('INVALID_ARCHIVE');
      const offset = Number(view.getBigUint64(found - 12, true));
      if (!Number.isSafeInteger(offset) || offset < 0 || offset + 56 > file.size) throw failure('INVALID_ARCHIVE');
      const zip64 = new DataView(await file.slice(offset, offset + 56).arrayBuffer());
      if (zip64.getUint32(0, true) !== 0x06064b50) throw failure('INVALID_ARCHIVE');
      size = Number(zip64.getBigUint64(40, true));
      count = Number(zip64.getBigUint64(32, true));
    }
    if (!Number.isSafeInteger(size) || !Number.isSafeInteger(count) || size > budget.limits.directoryBytes - budget.directoryBytes || count > budget.limits.entries - budget.entries) throw failure('RESOURCE_LIMIT');
    budget.directoryBytes += size;
  }

  async function inspectArchive(file, dependencies = {}) {
    const budget = dependencies.budget || createBudget(dependencies.limits);
    if (!file || !Number.isSafeInteger(file.size) || file.size > budget.limits.fileBytes) throw failure(file && file.size > budget.limits.fileBytes ? 'RESOURCE_LIMIT' : 'INVALID_ARCHIVE');
    const zip = dependencies.zip || root.zip;
    if (!zip || typeof zip.ZipReader !== 'function' || typeof zip.BlobReader !== 'function') throw failure('DEPENDENCY_INVALID');
    await checkDirectory(file, budget);
    const reader = new zip.ZipReader(new zip.BlobReader(file), { useWebWorkers: false });
    try {
      const entries = [];
      for await (const entry of reader.getEntriesGenerator()) {
        if (entries.length >= budget.limits.entries - budget.entries) throw failure('RESOURCE_LIMIT');
        entries.push(entry);
      }
      validateEntries(entries, budget, 0);
      return { entries, budget };
    } catch (error) {
      if (error && error.code) throw error;
      throw failure('INVALID_ARCHIVE');
    } finally {
      await reader.close();
    }
  }

  async function readEntry(entry, maximum, budget, signal) {
    if (entry.uncompressedSize > maximum) throw failure('RESOURCE_LIMIT');
    const chunks = [];
    let size = 0;
    let sinkError = null;
    try {
      await entry.getData(new WritableStream({ write(chunk) {
        try {
          if (signal && signal.aborted) throw failure('CANCELLED');
          size += chunk.byteLength;
          if (size > maximum) throw failure('RESOURCE_LIMIT');
          addExpandedBytes(budget, chunk.byteLength);
          chunks.push(chunk.slice());
        } catch (error) { sinkError = error; throw error; }
      } }), { useWebWorkers: false, checkSignature: true, signal });
    } catch (error) {
      if (sinkError) throw sinkError;
      if (signal && signal.aborted) throw failure('CANCELLED');
      throw failure('INVALID_ARCHIVE');
    }
    if (size !== entry.uncompressedSize) throw failure('INVALID_ARCHIVE');
    return new Blob(chunks);
  }

  async function openArchive(file, zip, budget, depth) {
    await checkDirectory(file, budget);
    const reader = new zip.ZipReader(new zip.BlobReader(file), { useWebWorkers: false, chunkSize: 65536 });
    try {
      const entries = [];
      for await (const entry of reader.getEntriesGenerator()) {
        if (entries.length >= budget.limits.entries - budget.entries) throw failure('RESOURCE_LIMIT');
        entries.push(entry);
      }
      validateEntries(entries, budget, depth);
      return { reader, entries };
    } catch (error) {
      await reader.close();
      if (error && error.code) throw error;
      throw failure('INVALID_ARCHIVE');
    }
  }

  function matchSessions(activities, sessions) {
    const sportNames = { running: 'Run', cycling: 'Bike', swimming: 'Swim', run: 'Run', bike: 'Bike', swim: 'Swim' };
    const bySecond = new Map();
    const byId = new Map();
    const candidatesByActivity = new Map();
    const candidatesBySession = new Map();
    function milliseconds(value) {
      if (value === null || value === undefined || value === '') return null;
      const time = new Date(value).getTime();
      return Number.isFinite(time) ? time : null;
    }
    activities.forEach((activity, index) => {
      const time = milliseconds(activity && activity.startTime);
      if (time !== null) {
        const second = Math.round(time / 1000);
        if (!bySecond.has(second)) bySecond.set(second, []);
        bySecond.get(second).push(index);
      }
      if (activity && activity.id != null) {
        const id = String(activity.id);
        if (!byId.has(id)) byId.set(id, []);
        byId.get(id).push(index);
      }
    });
    sessions.forEach((session, sessionIndex) => {
      if (!session || session.ownershipAmbiguous) return;
      const sport = sportNames[String(session.sport || '').toLowerCase()];
      const start = milliseconds(session.start_time);
      if (!sport) return;
      const reference = session.verifiedActivityId == null ? null : String(session.verifiedActivityId);
      const candidates = reference !== null ? (byId.get(reference) || []) : start === null ? [] : (bySecond.get(Math.round(start / 1000)) || []);
      for (const activityIndex of candidates) {
        const activity = activities[activityIndex];
        const activityStart = milliseconds(activity.startTime);
        if (activity.sport !== sport || (start !== null && activityStart !== null && Math.round(start / 1000) !== Math.round(activityStart / 1000))) continue;
        if (session.deviceKey != null && activity.deviceKey != null && session.deviceKey !== activity.deviceKey) continue;
        const durationKnown = Number.isFinite(session.total_timer_time) && session.total_timer_time >= 0 && activity.durationAvailable !== false && Number.isFinite(activity.duration) && activity.duration >= 0;
        const distanceKnown = Number.isFinite(session.total_distance) && session.total_distance >= 0 && activity.distanceAvailable !== false && Number.isFinite(activity.distance) && activity.distance >= 0;
        if (durationKnown && Math.abs(session.total_timer_time - activity.duration) > 1) continue;
        if (distanceKnown && Math.abs(session.total_distance - activity.distance * 1000) > 1) continue;
        if (reference === null && (start === null || activityStart === null || !durationKnown || !distanceKnown)) continue;
        if (!candidatesByActivity.has(activityIndex)) candidatesByActivity.set(activityIndex, []);
        if (!candidatesBySession.has(sessionIndex)) candidatesBySession.set(sessionIndex, []);
        candidatesByActivity.get(activityIndex).push(sessionIndex);
        candidatesBySession.get(sessionIndex).push(activityIndex);
      }
    });
    const matches = [];
    for (const [activityIndex, candidates] of candidatesByActivity) {
      if (candidates.length === 1 && candidatesBySession.get(candidates[0]).length === 1) {
        matches.push({ activityIndex, sessionIndex: candidates[0] });
      }
    }
    return matches.sort((first, second) => first.activityIndex - second.activityIndex || first.sessionIndex - second.sessionIndex);
  }

  function sessionMetadata(data) {
    const sessions = Array.isArray(data && data.sessions) ? data.sessions : [];
    const metadata = sessions.map(session => ({ sport: session.sport, start_time: session.start_time,
      timestamp: session.timestamp, total_timer_time: session.total_timer_time, total_distance: session.total_distance }));
    if (metadata.length > 1) {
      for (const session of metadata) {
        const start = new Date(session.start_time).getTime();
        const end = new Date(session.timestamp).getTime();
        if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) session.ownershipAmbiguous = true;
      }
      for (let first = 0; first < metadata.length; first += 1) {
        for (let second = first + 1; second < metadata.length; second += 1) {
          const firstStart = new Date(metadata[first].start_time).getTime();
          const firstEnd = new Date(metadata[first].timestamp).getTime();
          const secondStart = new Date(metadata[second].start_time).getTime();
          const secondEnd = new Date(metadata[second].timestamp).getTime();
          if (firstStart <= secondEnd && secondStart <= firstEnd) {
            metadata[first].ownershipAmbiguous = true;
            metadata[second].ownershipAmbiguous = true;
          }
        }
      }
    }
    return metadata;
  }

  function sessionRecords(data, sessionIndex) {
    const sessions = sessionMetadata(data);
    const records = Array.isArray(data.records) ? data.records : [];
    if (sessions.length === 1) return records;
    if (!sessions[sessionIndex] || sessions[sessionIndex].ownershipAmbiguous) return [];
    return records.filter(record => {
      if (!record || record.timestamp == null) return false;
      const time = new Date(record.timestamp).getTime();
      if (!Number.isFinite(time)) return false;
      const owners = sessions.map((session, index) => ({ index, session })).filter(({ session }) =>
        !session.ownershipAmbiguous && time >= new Date(session.start_time).getTime() && time <= new Date(session.timestamp).getTime());
      return owners.length === 1 && owners[0].index === sessionIndex;
    });
  }

  function routeFromRecords(records, sport, simplify) {
    const segments = [];
    let segment = [];
    function finishSegment() {
      if (segment.length >= 2 && segment.some(point => point[0] !== segment[0][0] || point[1] !== segment[0][1])) {
        const points = typeof simplify === 'function'
          ? simplify(segment.map(point => ({ lat: point[0], lon: point[1] })), { toleranceMeters: 3, maxPoints: 2000 })
            .map(point => [point.lat, point.lon]) : segment;
        segments.push(points);
      }
      segment = [];
    }
    for (const record of records) {
      const latitude = record && record.position_lat;
      const longitude = record && record.position_long;
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
        finishSegment();
        continue;
      }
      segment.push([latitude, longitude]);
    }
    finishSegment();
    return segments.length ? { sport, segments, points: segments.flat() } : null;
  }

  async function importGarminZip(file, reportProgress, dependencies = {}) {
    const zip = dependencies.zip || root.zip;
    const utils = dependencies.utils || (typeof module !== 'undefined' && module.exports ? require('./garmin-utils') : root.garminUtils);
    const budget = createBudget(dependencies.limits);
    const signal = dependencies.signal;
    if (!file || !Number.isSafeInteger(file.size) || file.size > budget.limits.fileBytes) throw failure(file && file.size > budget.limits.fileBytes ? 'RESOURCE_LIMIT' : 'INVALID_ARCHIVE');
    if (!zip || typeof zip.ZipReader !== 'function' || typeof zip.BlobReader !== 'function' || !utils) throw failure('DEPENDENCY_INVALID');
    const cancelled = () => { if (signal && signal.aborted) throw failure('CANCELLED'); };
    const report = (phase, processed, total) => { if (typeof reportProgress === 'function') reportProgress({ phase, processed, total }); };
    const outer = await openArchive(file, zip, budget, 0);
    try {
      const summaries = outer.entries.filter(entry => !entry.directory && /(?:^|\/)DI-Connect-Fitness\/.*summarizedActivities\.json$/i.test(entry.filename));
      const archives = outer.entries.filter(entry => !entry.directory && /(?:^|\/)DI-Connect-Uploaded-Files\/.*\.zip$/i.test(entry.filename));
      const rawRecords = [];
      for (let index = 0; index < summaries.length; index += 1) {
        cancelled();
        const blob = await readEntry(summaries[index], budget.limits.jsonBytes, budget, signal);
        const content = utils.parseUniqueJson(await blob.text());
        const containers = Array.isArray(content) ? content : [content];
        for (const container of containers) {
          if (!container || !Array.isArray(container.summarizedActivitiesExport)) throw failure('INVALID_ARCHIVE');
          rawRecords.push(...container.summarizedActivitiesExport);
          if (rawRecords.length > budget.limits.activities) throw failure('RESOURCE_LIMIT');
        }
        report('reading-summaries', index + 1, summaries.length);
      }
      const result = utils.normalizeSummaries(rawRecords, { maxActivities: budget.limits.activities });
      if (!result.activities.length) throw failure('NO_SUPPORTED_WORKOUTS');
      let processed = 0;
      const candidates = [];
      for (let archiveIndex = 0; archiveIndex < archives.length; archiveIndex += 1) {
        cancelled();
        const blob = await readEntry(archives[archiveIndex], budget.limits.nestedBytes, budget, signal);
        const nested = await openArchive(blob, zip, budget, 1);
        try {
          for (let entryIndex = 0; entryIndex < nested.entries.length; entryIndex += 1) {
            const entry = nested.entries[entryIndex];
            cancelled();
            if (entry.directory || !/\.fit$/i.test(entry.filename)) continue;
            try {
              const fit = await readEntry(entry, budget.limits.fitBytes, budget, signal);
              if (typeof dependencies.parseFit === 'function') {
                const data = await dependencies.parseFit(fit);
                const fileIds = Array.isArray(data && data.file_ids) ? data.file_ids : [];
                if (fileIds.some(item => String(item.type || '').toLowerCase() === 'activity')) {
                  sessionMetadata(data).forEach((session, sessionIndex) => candidates.push({ ...session, archiveIndex, entryIndex, sessionIndex }));
                }
              } else result.diagnostics.skippedRecordingCount += 1;
            } catch (error) {
              if (error && ['CANCELLED', 'DEPENDENCY_LOAD_FAILED'].includes(error.code)) throw error;
              if (error && error.code === 'RESOURCE_LIMIT' && entry.uncompressedSize <= budget.limits.fitBytes) throw error;
              result.diagnostics.skippedRecordingCount += 1;
            }
            processed += 1;
            report('reading-recordings', processed, 0);
          }
        } finally { await nested.reader.close(); }
      }
      const matches = matchSessions(result.activities, candidates);
      result.diagnostics.skippedRecordingCount += candidates.length - matches.length;
      const byArchive = new Map();
      for (const match of matches) {
        const candidate = candidates[match.sessionIndex];
        if (!byArchive.has(candidate.archiveIndex)) byArchive.set(candidate.archiveIndex, new Map());
        const entries = byArchive.get(candidate.archiveIndex);
        if (!entries.has(candidate.entryIndex)) entries.set(candidate.entryIndex, []);
        entries.get(candidate.entryIndex).push({ activity: result.activities[match.activityIndex], candidate });
      }
      const gpsTracksByActivityId = Object.create(null);
      const fitBestEffortsByActivityId = Object.create(null);
      const power = dependencies.powerPbUtils || (typeof module !== 'undefined' && module.exports ? require('./power-pb-utils') : root.garminPowerPb);
      const heartRate = dependencies.heartRateUtils || (typeof module !== 'undefined' && module.exports ? require('./heart-rate-utils') : root.heartRateUtils);
      const fitHelpers = dependencies.fitHelpers || (typeof module !== 'undefined' && module.exports ? require('./zip-importer') : root.garminFitHelpers);
      let pointCount = 0;
      for (const [archiveIndex, entryMatches] of byArchive) {
        cancelled();
        const blob = await readEntry(archives[archiveIndex], budget.limits.nestedBytes, budget, signal);
        const nested = await openArchive(blob, zip, createBudget(budget.limits), 1);
        try {
          for (const [entryIndex, assignments] of entryMatches) {
            cancelled();
            const entry = nested.entries[entryIndex];
            try {
              const fit = await readEntry(entry, budget.limits.fitBytes, budget, signal);
              const data = await dependencies.parseFit(fit);
              for (const assignment of assignments) {
                const records = sessionRecords(data, assignment.candidate.sessionIndex);
                const track = routeFromRecords(records, assignment.activity.sport, fitHelpers && fitHelpers.simplifyTrackPoints);
                if (track) {
                  pointCount += track.points.length;
                  if (pointCount > budget.limits.points) throw failure('RESOURCE_LIMIT');
                  gpsTracksByActivityId[assignment.activity.id] = track;
                }
                if (assignment.activity.sport === 'Bike' && power && typeof power.normalizeFitPowerRecords === 'function' &&
                    typeof power.calculatePowerEffortsForDurations === 'function') {
                  const normalized = power.normalizeFitPowerRecords(records);
                  const powerEfforts = power.calculatePowerEffortsForDurations(normalized, power.POWER_DURATIONS);
                  if (powerEfforts.length) fitBestEffortsByActivityId[assignment.activity.id] = { powerEfforts };
                }
                const evidence = data.heartRateReadEvidence;
                const presence = evidence && Array.isArray(evidence.summaryFieldPresence) && evidence.summaryFieldPresence[assignment.candidate.sessionIndex];
                if (presence && heartRate && fitHelpers && typeof fitHelpers.qualifyFitHeartRateSessions === 'function') {
                  const qualification = fitHelpers.qualifyFitHeartRateSessions(data.sessions, data.records, evidence)[assignment.candidate.sessionIndex];
                  const observed = heartRate.deriveTimedHeartRateExtrema(qualification && qualification.records, qualification);
                  const direct = { ...assignment.activity.heartRateProvenance };
                  const session = data.sessions[assignment.candidate.sessionIndex];
                  for (const [kind, field] of [['minimum', 'min_heart_rate'], ['maximum', 'max_heart_rate']]) {
                    if (direct[kind].status !== 'missing') continue;
                    if (presence[kind] === 'invalid') {
                      direct[kind] = { value: null, status: 'invalid', source: 'summary', reason: 'invalid_value', sampleCount: null, readComplete: null };
                    } else if (presence[kind] === 'valid' && Number.isInteger(session[field]) && session[field] > 0 && session[field] < 255) {
                      direct[kind] = { value: session[field], status: 'valid', source: 'summary', reason: null, sampleCount: null, readComplete: null };
                    } else if (presence[kind] !== 'missing') observed[kind] = null;
                  }
                  Object.assign(assignment.activity, heartRate.resolveHeartRateExtrema(direct, observed));
                }
              }
            } catch (error) {
              if (error && ['CANCELLED', 'RESOURCE_LIMIT', 'DEPENDENCY_LOAD_FAILED'].includes(error.code)) throw error;
              result.diagnostics.skippedRouteCount += assignments.length;
            }
            report('reading-routes', entryIndex + 1, nested.entries.length);
          }
        } finally { await nested.reader.close(); }
      }
      return { ...result, gpsTracksByActivityId, fitBestEffortsByActivityId };
    } finally { await outer.reader.close(); }
  }

  const api = { LIMITS, failure, createBudget, safePath, addExpandedBytes, validateEntries, checkDirectory, inspectArchive, matchSessions, importGarminZip };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.garminImporter = api;
})(typeof self !== 'undefined' ? self : typeof window !== 'undefined' ? window : null);