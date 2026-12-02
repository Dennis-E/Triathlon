'use strict';

let garminWorkerState = 'idle';
let garminWorkerGeneration = null;
let garminWorkerAbort = null;
let garminWorkerClosed = false;
let garminFitWorker = null;
let garminFitPending = null;
let garminFitRequest = 0;

function closeGarminWorker() {
  if (garminWorkerClosed) return;
  garminWorkerClosed = true;
  if (garminFitPending) {
    garminFitPending.reject(Object.assign(new Error('CANCELLED'), { code: 'CANCELLED' }));
    garminFitPending = null;
  }
  if (garminFitWorker) { garminFitWorker.terminate(); garminFitWorker = null; }
  self.onmessage = null;
  self.onmessageerror = null;
  self.close();
}

async function parseGarminFit(blob) {
  if (garminWorkerClosed || garminWorkerAbort?.signal.aborted) throw Object.assign(new Error('CANCELLED'), { code: 'CANCELLED' });
  if (!garminFitWorker) {
    try { garminFitWorker = new Worker('./garmin-fit-worker.js'); }
    catch (error) { throw Object.assign(new Error('DEPENDENCY_LOAD_FAILED'), { code: 'DEPENDENCY_LOAD_FAILED' }); }
    garminFitWorker.onmessage = event => {
      const message = event.data || {};
      if (!garminFitPending || message.id !== garminFitPending.id) return;
      const pending = garminFitPending;
      garminFitPending = null;
      if (message.error) {
        const code = message.error === 'DEPENDENCY_LOAD_FAILED' ? 'DEPENDENCY_LOAD_FAILED' : 'INVALID_ARCHIVE';
        pending.reject(Object.assign(new Error(code), { code }));
      }
      else pending.resolve(message.result);
    };
    garminFitWorker.onerror = () => {
      if (!garminFitPending) return;
      const pending = garminFitPending;
      garminFitPending = null;
      pending.reject(Object.assign(new Error('DEPENDENCY_LOAD_FAILED'), { code: 'DEPENDENCY_LOAD_FAILED' }));
    };
    garminFitWorker.onmessageerror = garminFitWorker.onerror;
  }
  const bytes = await blob.arrayBuffer();
  if (garminWorkerClosed || garminWorkerAbort?.signal.aborted) throw Object.assign(new Error('CANCELLED'), { code: 'CANCELLED' });
  if (garminFitPending) throw Object.assign(new Error('INTERNAL_ERROR'), { code: 'INTERNAL_ERROR' });
  return new Promise((resolve, reject) => {
    const id = ++garminFitRequest;
    garminFitPending = { id, resolve, reject };
    try { garminFitWorker.postMessage({ type: 'parse', id, bytes }, [bytes]); }
    catch (error) { garminFitPending = null; reject(Object.assign(new Error('INVALID_ARCHIVE'), { code: 'INVALID_ARCHIVE' })); }
  });
}

function postGarminWorker(message) {
  if (!garminWorkerClosed) self.postMessage({ ...message, v: 1, generation: garminWorkerGeneration });
}

function failGarminWorker(code) {
  const known = ['CANCELLED', 'INVALID_ARCHIVE', 'RESOURCE_LIMIT', 'NO_SUPPORTED_WORKOUTS', 'DEPENDENCY_LOAD_FAILED',
    'DEPENDENCY_INVALID', 'MISSING_CAPABILITY', 'WORKER_PROTOCOL_ERROR', 'INTERNAL_ERROR'];
  const safeCode = known.includes(code) ? code : 'INTERNAL_ERROR';
  try { postGarminWorker({ type: 'error', code: safeCode }); }
  finally { closeGarminWorker(); }
}

self.onmessageerror = () => failGarminWorker('WORKER_PROTOCOL_ERROR');
self.onmessage = async event => {
  if (garminWorkerClosed) return;
  const { v, type, generation, file } = event.data || {};
  if (!Number.isSafeInteger(generation) || generation < 0 || v !== 1) {
    failGarminWorker('WORKER_PROTOCOL_ERROR');
    return;
  }
  if (garminWorkerGeneration === null) garminWorkerGeneration = generation;
  if (generation !== garminWorkerGeneration) return;
  if (type === 'cancel') {
    garminWorkerAbort?.abort();
    failGarminWorker('CANCELLED');
    return;
  }
  if (type === 'init' && garminWorkerState === 'idle') {
    garminWorkerState = 'initializing';
    try {
      try {
        importScripts('https://cdn.jsdelivr.net/npm/@zip.js/zip.js@2.8.11/dist/zip-native.min.js',
          './power-pb-utils.js', './heart-rate-utils.js', './zip-importer.js', './garmin-utils.js', './garmin-importer.js');
      } catch (error) {
        failGarminWorker('DEPENDENCY_LOAD_FAILED');
        return;
      }
      if (typeof self.zip?.ZipReader !== 'function' || typeof self.zip?.BlobReader !== 'function' ||
          typeof self.garminImporter?.importGarminZip !== 'function') {
        failGarminWorker('DEPENDENCY_INVALID');
        return;
      }
      if (typeof AbortController !== 'function') {
        failGarminWorker('MISSING_CAPABILITY');
        return;
      }
      self.garminPowerPb = { POWER_DURATIONS, normalizeFitPowerRecords, calculatePowerEffortsForDurations };
      self.garminFitHelpers = { qualifyFitHeartRateSessions, simplifyTrackPoints };
      garminWorkerAbort = new AbortController();
      garminWorkerState = 'ready';
      postGarminWorker({ type: 'ready' });
    } catch (error) {
      failGarminWorker('INTERNAL_ERROR');
    }
    return;
  }
  if (type !== 'start' || garminWorkerState !== 'ready' || !file) {
    failGarminWorker('WORKER_PROTOCOL_ERROR');
    return;
  }
  garminWorkerState = 'processing';
  try {
    const result = await self.garminImporter.importGarminZip(file, progress => {
      if (garminWorkerClosed) return;
      postGarminWorker({ type: 'progress', phase: String(progress.phase || 'processing'),
        processed: Number.isSafeInteger(progress.processed) ? progress.processed : 0,
        total: Number.isSafeInteger(progress.total) ? progress.total : 0 });
    }, { signal: garminWorkerAbort.signal, zip: self.zip, parseFit: parseGarminFit });
    if (!garminWorkerClosed) postGarminWorker({ type: 'complete', result });
  } catch (error) {
    if (!garminWorkerClosed) failGarminWorker(error && error.code);
  } finally {
    closeGarminWorker();
  }
};