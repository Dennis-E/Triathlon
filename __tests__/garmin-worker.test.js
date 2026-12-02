const fs = require('fs');
const path = require('path');
const vm = require('vm');

function loadWorker(overrides = {}) {
  const runtime = {
    AbortController, setTimeout, clearTimeout,
    ...require('../src/power-pb-utils'),
    qualifyFitHeartRateSessions: require('../src/zip-importer').qualifyFitHeartRateSessions,
    simplifyTrackPoints: require('../src/zip-importer').simplifyTrackPoints,
    importScripts: jest.fn(), postMessage: jest.fn(), close: jest.fn(),
    zip: { ZipReader: function ZipReader() {}, BlobReader: function BlobReader() {} },
    garminImporter: { importGarminZip: jest.fn().mockResolvedValue({ activities: [], gpsTracksByActivityId: {}, fitBestEffortsByActivityId: {} }) },
    ...overrides
  };
  runtime.self = runtime;
  vm.createContext(runtime);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../src/garmin-worker.js'), 'utf8'), runtime);
  return runtime;
}

describe('Garmin worker protocol', () => {
  test('initializes before processing and posts versioned progress and completion', async () => {
    const worker = loadWorker({ garminImporter: { importGarminZip: jest.fn(async (file, report) => {
      report({ phase: 'reading', processed: 1, total: 2 });
      return { activities: [], gpsTracksByActivityId: {}, fitBestEffortsByActivityId: {} };
    }) } });
    await worker.onmessage({ data: { v: 1, type: 'init', generation: 3 } });
    expect(worker.postMessage).toHaveBeenLastCalledWith(expect.objectContaining({ v: 1, type: 'ready', generation: 3 }));
    await worker.onmessage({ data: { v: 1, type: 'start', generation: 3, file: { size: 1 } } });
    expect(worker.postMessage.mock.calls.map(call => call[0].type)).toEqual(['ready', 'progress', 'complete']);
    expect(worker.close).toHaveBeenCalledTimes(1);
  });

  test('does not process a file before initialization', async () => {
    const worker = loadWorker();
    await worker.onmessage({ data: { v: 1, type: 'start', generation: 1, file: { size: 1 } } });
    expect(worker.postMessage).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'error', code: 'WORKER_PROTOCOL_ERROR' }));
    expect(worker.garminImporter.importGarminZip).not.toHaveBeenCalled();
  });

  test('suppresses sensitive dependency failure details', async () => {
    const worker = loadWorker({ importScripts: () => { throw new Error('private-filename'); } });
    await worker.onmessage({ data: { v: 1, type: 'init', generation: 5 } });
    expect(worker.postMessage).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'error', code: 'DEPENDENCY_LOAD_FAILED' }));
    expect(JSON.stringify(worker.postMessage.mock.calls)).not.toContain('private-filename');
  });

  test('ignores stale generations and cancels without publishing a later result', async () => {
    let finishImport;
    const worker = loadWorker({ garminImporter: { importGarminZip: jest.fn(() => new Promise(resolve => { finishImport = resolve; })) } });
    await worker.onmessage({ data: { v: 1, type: 'init', generation: 2 } });
    await worker.onmessage({ data: { v: 1, type: 'cancel', generation: 1 } });
    const pending = worker.onmessage({ data: { v: 1, type: 'start', generation: 2, file: { size: 1 } } });
    await worker.onmessage({ data: { v: 1, type: 'cancel', generation: 2 } });
    finishImport({ activities: [], gpsTracksByActivityId: {}, fitBestEffortsByActivityId: {} });
    await pending;
    expect(worker.postMessage.mock.calls.map(call => call[0].type)).toEqual(['ready', 'error']);
    expect(worker.close).toHaveBeenCalledTimes(1);
  });

  test('uses a cancellable FIT parser worker and terminates it after completion', async () => {
    const children = [];
    class SyntheticFitWorker {
      constructor() { this.terminate = jest.fn(); children.push(this); }
      postMessage(message) { this.onmessage({ data: { id: message.id, result: { sessions: [], records: [] } } }); }
    }
    const worker = loadWorker({ Worker: SyntheticFitWorker, garminImporter: { importGarminZip: jest.fn(async (file, report, options) => {
      await options.parseFit(new Blob([new Uint8Array([1, 2, 3])]));
      return { activities: [], gpsTracksByActivityId: {}, fitBestEffortsByActivityId: {} };
    }) } });
    await worker.onmessage({ data: { v: 1, type: 'init', generation: 4 } });
    await worker.onmessage({ data: { v: 1, type: 'start', generation: 4, file: { size: 1 } } });
    expect(worker.postMessage).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'complete' }));
    expect(children).toHaveLength(1);
    expect(children[0].terminate).toHaveBeenCalledTimes(1);
  });

  test('reports a FIT parser dependency failure instead of treating it as one damaged workout', async () => {
    class SyntheticFitWorker {
      terminate = jest.fn();
      postMessage(message) { this.onmessage({ data: { id: message.id, error: 'DEPENDENCY_LOAD_FAILED' } }); }
    }
    const worker = loadWorker({ Worker: SyntheticFitWorker, garminImporter: { importGarminZip: jest.fn(async (file, report, options) => {
      await options.parseFit(new Blob([new Uint8Array([1, 2, 3])]));
    }) } });
    await worker.onmessage({ data: { v: 1, type: 'init', generation: 6 } });
    await worker.onmessage({ data: { v: 1, type: 'start', generation: 6, file: { size: 1 } } });
    expect(worker.postMessage).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'error', code: 'DEPENDENCY_LOAD_FAILED' }));
  });

  test.each(['constructor', 'messageerror'])('reports FIT worker %s failures safely', async mode => {
    class SyntheticFitWorker {
      constructor() { if (mode === 'constructor') throw new Error('private-detail'); }
      terminate = jest.fn();
      postMessage() { this.onmessageerror(); }
    }
    const worker = loadWorker({ Worker: SyntheticFitWorker, garminImporter: { importGarminZip: jest.fn(async (file, report, options) => {
      await options.parseFit(new Blob([new Uint8Array([1, 2, 3])]));
    }) } });
    await worker.onmessage({ data: { v: 1, type: 'init', generation: 7 } });
    await worker.onmessage({ data: { v: 1, type: 'start', generation: 7, file: { size: 1 } } });
    expect(worker.postMessage).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'error', code: 'DEPENDENCY_LOAD_FAILED' }));
    expect(JSON.stringify(worker.postMessage.mock.calls)).not.toContain('private-detail');
  });
});