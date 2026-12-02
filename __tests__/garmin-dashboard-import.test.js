const fs = require('fs');
const path = require('path');
const vm = require('vm');
const importExperienceCatalog = require('../src/import-experience-catalog');
const heartRateUtils = require('../src/heart-rate-utils');

function runtime() {
  const context = {
    window: { importExperienceCatalog, heartRateUtils },
    document: { createElement: jest.fn(() => ({ click: jest.fn() })), getElementById: jest.fn(() => null) },
    Date, setTimeout, clearTimeout, setInterval, clearInterval,
    recordCompletedAnalysis: jest.fn(), console
  };
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../src/dashboard-import.js'), 'utf8') + `
    this.begin = beginImportOperation;
    this.runGarmin = executeGarminZipImport;
    this.runGarminWorker = importGarminInWorker;
    this.selectGarmin = handleGarminIngest;
    this.startGarmin = runGarminFileImport;
    this.cancelGarmin = cancelGarminImport;
    this.retryGarmin = retryGarminImport;
    this.formatGarminSummary = formatGarminImportSummary;
    this.hideProgress = hideImportProgressModal;
  `, context);
  return context;
}

describe('Garmin dashboard import', () => {
  test('opens a single ZIP selection dialog', () => {
    const app = runtime();
    app.selectGarmin();
    const input = app.document.createElement.mock.results[0].value;
    expect(input.type).toBe('file');
    expect(input.accept).toContain('.zip');
    expect(input.multiple).not.toBe(true);
    expect(input.click).toHaveBeenCalledTimes(1);
  });

  test('does not expose heart-rate coverage diagnostics after a Garmin dataset is prepared', () => {
    const app = runtime();
    const controls = { heartRateImportNote: { textContent: 'old technical detail', classList: { add: jest.fn(), remove: jest.fn() } } };
    app.document.getElementById = jest.fn(id => controls[id] || null);
    vm.runInContext('renderHeartRateImportNote = () => {};', app);
    app.document.getElementById('heartRateImportNote').textContent = '';
    expect(app.document.getElementById('heartRateImportNote').textContent).not.toMatch(/direct|recorded measurements|missing minimum|unqualified/i);
  });

  test('reports safe unsupported sport categories without arbitrary source labels', () => {
    const app = runtime();
    const summary = app.formatGarminSummary(5, { unsupportedBySport: { walking: 2, otherUnknown: 1, 'private-name': 3 },
      invalidWorkoutCount: 1, skippedRecordingCount: 2 });
    expect(summary).toContain('walking: 2');
    expect(summary).toContain('otherUnknown: 1');
    expect(summary).not.toContain('private-name');
  });

  test('commits a prepared Garmin dataset and counts once', async () => {
    const app = runtime();
    const applyDataset = jest.fn();
    const recordAnalysis = jest.fn();
    const activities = [{ id: 'garmin-1', sport: 'Run', distance: 5, duration: 1800 }];
    const result = await app.runGarmin({ name: 'synthetic.zip' }, {
      importFile: async () => ({ activities, diagnostics: { skippedRecordingCount: 1 } }), applyDataset, recordAnalysis
    });
    expect(result.sourceLabel).toBe('Garmin ZIP import');
    expect(result.activities).toEqual(activities);
    expect(result.diagnostics.skippedRecordingCount).toBe(1);
    expect(applyDataset).toHaveBeenCalledTimes(1);
    expect(recordAnalysis).toHaveBeenCalledTimes(1);
  });

  test('does not commit a superseded import or failed preparation', async () => {
    const app = runtime();
    const applyDataset = jest.fn();
    let finish;
    const pending = app.runGarmin({ name: 'synthetic.zip' }, {
      importFile: () => new Promise(resolve => { finish = resolve; }), applyDataset, recordAnalysis: jest.fn()
    });
    app.begin('sample');
    finish({ activities: [{ id: 'garmin-1' }] });
    expect(await pending).toBeNull();
    await expect(app.runGarmin({ name: 'invalid.zip' }, {
      importFile: async () => { throw new Error('invalid'); }, applyDataset, recordAnalysis: jest.fn()
    })).rejects.toThrow('invalid');
    expect(applyDataset).not.toHaveBeenCalled();
  });

  test('reports a possible stall without terminating a silent parser and cancels on source change', async () => {
    jest.useFakeTimers();
    try {
      const app = runtime();
      const workers = [];
      app.Worker = class SyntheticWorker {
        constructor() { this.postMessage = jest.fn(); this.terminate = jest.fn(); workers.push(this); }
      };
      const progress = jest.fn();
      const operation = app.begin('personal');
      const pending = app.runGarminWorker({ name: 'synthetic.zip' }, progress, operation).catch(error => error);
      const worker = workers[0];
      worker.onmessage({ data: { v: 1, generation: operation.generation, type: 'ready' } });
      jest.advanceTimersByTime(60000);
      expect(progress).toHaveBeenLastCalledWith(expect.objectContaining({ stalled: true }));
      expect(worker.terminate).not.toHaveBeenCalled();
      app.begin('sample');
      expect((await pending).code).toBe('CANCELLED');
      expect(worker.terminate).toHaveBeenCalledTimes(1);
    } finally { jest.useRealTimers(); }
  });

  test('forwards monotonic visible progress for every Garmin processing phase', async () => {
    const app = runtime();
    const workers = [];
    app.Worker = class SyntheticWorker {
      constructor() { this.postMessage = jest.fn(); this.terminate = jest.fn(); workers.push(this); }
    };
    const progress = jest.fn();
    const operation = app.begin('personal');
    const pending = app.runGarminWorker({ name: 'synthetic.zip' }, progress, operation).catch(error => error);
    const worker = workers[0];
    worker.onmessage({ data: { v: 1, generation: operation.generation, type: 'ready' } });
    for (const [phase, percent] of [['reading-summaries', 35], ['reading-recordings', 60], ['reading-routes', 85]]) {
      worker.onmessage({ data: { v: 1, generation: operation.generation, type: 'progress', phase, processed: 1, total: 10 } });
      expect(progress).toHaveBeenLastCalledWith(expect.objectContaining({ percent, stage: expect.any(String) }));
    }
    worker.onmessage({ data: { v: 1, generation: operation.generation, type: 'complete', result: { activities: [{ id: 'garmin-1', sport: 'Run', startTime: '2026-01-01T10:00:00.000Z', sourceLocalStart: { year: 2026, month: 1, day: 1 } }] } } });
    await pending;
  });

  test('limits worker startup to thirty seconds', async () => {
    jest.useFakeTimers();
    try {
      const app = runtime();
      app.Worker = class SyntheticWorker { constructor() { this.postMessage = jest.fn(); this.terminate = jest.fn(); } };
      const pending = app.runGarminWorker({ name: 'synthetic.zip' }, jest.fn(), app.begin('personal')).catch(error => error);
      jest.advanceTimersByTime(30000);
      expect((await pending).code).toBe('WORKER_INIT_TIMEOUT');
    } finally { jest.useRealTimers(); }
  });

  test('clears Garmin retry controls when the import dialog closes', () => {
    const app = runtime();
    const controls = { garminRetryBtn: { classList: { add: jest.fn() } }, garminCancelBtn: { classList: { add: jest.fn() } },
      importProgressModal: { classList: { add: jest.fn(), remove: jest.fn() } } };
    app.document.getElementById = jest.fn(id => controls[id] || null);
    vm.runInContext('stopImportExperienceRotation = () => {};', app);
    app.hideProgress();
    expect(controls.garminRetryBtn.classList.add).toHaveBeenCalledWith('hidden');
    expect(controls.garminCancelBtn.classList.add).toHaveBeenCalledWith('hidden');
  });

  test('restores retry after closing the dialog during a running import', async () => {
    jest.useFakeTimers();
    try {
      const app = runtime();
      const elements = new Map();
      app.document.getElementById = jest.fn(id => {
        if (!elements.has(id)) elements.set(id, { classList: { add: jest.fn(), remove: jest.fn() }, textContent: '' });
        return elements.get(id);
      });
      vm.runInContext('showImportProgressModal = () => {}; stopImportExperienceRotation = () => {}; setImportModalVisualState = () => {}; updateImportProgress = () => {};', app);
      const workers = [];
      app.Worker = class SyntheticWorker {
        constructor() { this.postMessage = jest.fn(); this.terminate = jest.fn(); workers.push(this); }
      };
      const pending = app.startGarmin({ name: 'synthetic.zip' });
      workers[0].onmessage({ data: { v: 1, generation: 1, type: 'ready' } });
      app.hideProgress();
      jest.advanceTimersByTime(60000);
      const retry = app.retryGarmin();
      expect(workers).toHaveLength(2);
      app.cancelGarmin();
      await Promise.all([pending, retry]);
    } finally { jest.useRealTimers(); }
  });

  test('exposes stall controls and terminates the old worker before retry', async () => {
    jest.useFakeTimers();
    try {
      const app = runtime();
      const elements = new Map();
      app.document.getElementById = jest.fn(id => {
        if (!elements.has(id)) elements.set(id, { classList: { add: jest.fn(), remove: jest.fn() }, textContent: '' });
        return elements.get(id);
      });
      vm.runInContext('showImportProgressModal = () => {}; setImportModalVisualState = () => {}; updateImportProgress = () => {};', app);
      const workers = [];
      app.Worker = class SyntheticWorker {
        constructor() { this.postMessage = jest.fn(); this.terminate = jest.fn(); workers.push(this); }
      };
      const pending = app.startGarmin({ name: 'synthetic.zip' });
      workers[0].onmessage({ data: { v: 1, generation: 1, type: 'ready' } });
      jest.advanceTimersByTime(60000);
      expect(elements.get('garminCancelBtn').classList.remove).toHaveBeenCalledWith('hidden');
      expect(elements.get('garminRetryBtn').classList.remove).toHaveBeenCalledWith('hidden');
      const retry = app.retryGarmin();
      expect(workers[0].terminate).toHaveBeenCalledTimes(1);
      expect(workers).toHaveLength(2);
      app.cancelGarmin();
      await Promise.all([pending, retry]);
      expect(workers[1].terminate).toHaveBeenCalledTimes(1);
    } finally { jest.useRealTimers(); }
  });
});