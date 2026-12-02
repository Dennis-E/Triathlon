/**
 * Syntax check for the inline <script> block in index.html.
 *
 * Catches JavaScript syntax errors — duplicate `const` declarations, unmatched
 * braces, orphaned code after a function closes, etc. — that break the entire
 * page at runtime but are invisible to unit tests that only import extracted
 * utility modules.
 *
 * Strategy: extract every inline <script> block, wrap in strict mode, and ask
 * Node's own parser to validate via `new Function(...)`.  Strict mode is
 * required because it turns duplicate `const` declarations in the same scope
 * into a hard SyntaxError (without strict mode the engine may silently accept
 * some forms).
 */

const fs   = require('fs');
const path = require('path');
const vm = require('vm');
const importExperienceCatalog = require('../src/import-experience-catalog');

describe('F080 T005 punchline script integration', () => {
  it('loads the pure punchline utility after export utilities and before dashboard orchestration', () => {
    const markup = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
    const scripts = Array.from(markup.matchAll(/<script\b[^>]*src="([^"]+)"/g), match => match[1]);
    const helperIndex = scripts.indexOf('./src/export-punchline-utils.js');
    expect(helperIndex).toBe(scripts.indexOf('./src/export-utils.js') + 1);
    expect(helperIndex).toBeLessThan(scripts.indexOf('./src/dashboard-state.js'));
    expect(scripts.filter(source => source === './src/export-punchline-utils.js')).toHaveLength(1);
  });
});

describe('F080 T014 export review fixture lifecycle', () => {
  it('chooses reference format and caption only after the new export session starts', async () => {
    const calls = [];
    const root = {
      __reelFixtureDensity: 'sparse', closeExportPreviewModal() {},
      setVisualizationTab() {}, setAggregationLevel() {}, setSportFilter() {},
      async setExportFormat(format) { calls.push(`format:${format}`); },
      async setExportHumorEnabled(enabled) { calls.push(`caption:${enabled}`); },
      async exportVisualizationTab() { calls.push('export'); }
    };
    const context = vm.createContext({ window: root, selectedTimeframeByAggregation: {},
      lastExportedImage: { width: 1080, height: 1080 }, lastExportImages: [{}],
      lastExportCaptureState: { snapshot: { selectionId: 'selection-review', filters: [], period: '2025' } } });
    vm.runInContext(fs.readFileSync(path.join(__dirname, 'fixtures/reel-story-exports/generate.js'), 'utf8'), context);
    await root.reelStoryFixtures.prepareReviewCase({ id: 'distance-square', target: 'totalDistance', density: 'sparse',
      format: 'square', humor: false, filters: { aggregation: 'yearly', sport: 'All' } });
    expect(calls).toEqual(['export', 'format:square', 'caption:false']);
  });
});

describe('F080 T021 punchline dialog controls', () => {
  it('labels default-on controls and provides safe own-text apply and restore commands', () => {
    const markup = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
    expect(markup).toContain('Add a punchline');
    expect(markup.match(/<input[^>]*id="exportHumorEnabled"[^>]*>/)[0]).toMatch(/\bchecked\b/);
    expect(markup).toContain('id="exportPunchlineSuggestion"');
    expect(markup).toContain('for="exportPunchlineText"');
    expect(markup).toContain('id="exportPunchlineText"');
    expect(markup).toContain('oninput="setExportPunchlineDraft(this.value)"');
    expect(markup).toContain('onclick="applyExportPunchline()"');
    expect(markup).toContain('onclick="restoreExportPunchline()"');
    expect(markup).toContain('id="exportPunchlineError"');
    expect(markup).toContain('aria-label="Apply punchline"');
    expect(markup).toContain('aria-label="Restore confirmed punchline"');
  });
});

describe('F080 T024 personalization review cases', () => {
  it('covers both browsers, all layouts, custom and two-line text, caption-off series and fit errors', () => {
    const fixtures = require('./fixtures/reel-story-exports/generate');
    const cases = fixtures.createPersonalizationReviewCases();
    expect(new Set(cases.map(item => item.browser))).toEqual(new Set(['Chrome', 'Edge']));
    expect(new Set(cases.map(item => item.format))).toEqual(new Set(['square', 'portrait', 'story']));
    expect(cases.some(item => item.expectedFitError && item.format === 'story')).toBe(true);
    expect(cases.some(item => item.punchlineText?.includes('\n'))).toBe(true);
    expect(cases.some(item => item.target === 'equipmentTimeline' && item.humor === false)).toBe(true);
    expect(cases.every(item => !item.punchlineText || Array.from(item.punchlineText).length <= 120)).toBe(true);
    expect(new Set(cases.map(item => item.id)).size).toBe(cases.length);
  });
});

describe('F080 T035 personal-best review inventory', () => {
  it('opens the unchanged dated dashboard shell but exports the undated synthetic edge model', async () => {
    let context;
    let exported;
    const root = { __reelFixtureDensity: 'sparse', closeExportPreviewModal() {}, setVisualizationTab() {},
      async setExportFormat() {}, async setExportHumorEnabled() {}, document: { getElementById: () => ({}) },
      personalBestsDashboard: { getOverviewExportData: () => ({ groups: [{ definitionKey: 'Run-5km', sport: 'Run',
        title: 'Run 5 km', unit: 's', metricLabel: 'Time', direction: 'down', records: [{ value: 1200,
          displayValue: '20:00', date: new Date('2025-01-01'), source: { workoutTitle: 'Synthetic source',
            kind: 'full-activity', estimated: false, activityDate: Date.UTC(2025, 0, 1) } }] }] }) },
      openPbDetail(model) {
        if (model.records.some(record => !record.date || !Number.isFinite(record.date.getTime()))) {
          throw new Error('The unchanged dashboard shell requires dated records');
        }
        context.activePbDetailModel = model;
      },
      async exportActivePbDetail() { exported = context.activePbDetailModel; }
    };
    context = vm.createContext({ window: root, activePbDetailModel: null,
      lastExportedImage: { width: 1080, height: 1080 }, lastExportImages: [{}],
      lastExportCaptureState: { snapshot: { selectionId: 'selection-undated', filters: [], period: null } } });
    vm.runInContext(fs.readFileSync(path.join(__dirname, 'fixtures/reel-story-exports/generate.js'), 'utf8'), context);
    await root.reelStoryFixtures.prepareReviewCase({ id: 'undated', target: 'personalBests', density: 'sparse',
      format: 'square', humor: true, filters: { definitionKey: 'Run-5km', recordScenario: 'missing-source' } });
    expect(exported.records.every(record => record.date === null && record.source.activityDate === null)).toBe(true);
    expect(exported.records).toHaveLength(2);
  });

  it('covers overview, every supplied definition and the source/date/title edge scenarios', () => {
    const fixtures = require('./fixtures/reel-story-exports/generate');
    const groups = [{ sport: 'Run', definitionKey: 'Run-5 km', records: [{ value: 1200 }] },
      { sport: 'Bike', definitionKey: 'Bike-power-all-time-profile', xAxisMode: 'duration', records: [{ value: 300 }] }];
    const cases = fixtures.createPersonalBestReviewCases(groups);
    expect(new Set(cases.map(item => item.browser))).toEqual(new Set(['Chrome', 'Edge']));
    expect(new Set(cases.map(item => item.format))).toEqual(new Set(['square', 'portrait', 'story']));
    for (const group of groups) expect(cases.some(item => item.filters.definitionKey === group.definitionKey)).toBe(true);
    for (const edge of ['missing-source', 'same-day', 'year-change', 'long-title']) {
      expect(cases.some(item => item.filters.recordScenario === edge)).toBe(true);
    }
    expect(cases.some(item => item.filters.definition === 'overview')).toBe(true);
    expect(new Set(cases.map(item => item.id)).size).toBe(cases.length);
  });
});

describe('F080 T046 local-start browser reference inventory', () => {
  it('uses the offered gallery export without inventing a removed route control', async () => {
    const calls = [];
    const root = { __reelFixtureDensity: 'sparse', closeExportPreviewModal() {}, setVisualizationTab() {},
      async setExportFormat() {}, async setExportHumorEnabled() {}, Event: class {},
      document: { getElementById: () => ({ dispatchEvent() {} }) },
      mediaGalleryDashboard: { async createAnnualRecap() { calls.push('annual'); } } };
    const context = vm.createContext({ window: root, lastExportedImage: { width: 1080, height: 1920 }, lastExportImages: [{}],
      lastExportCaptureState: { snapshot: { selectionId: 'selection-media', filters: [], period: '2025' } } });
    vm.runInContext(fs.readFileSync(path.join(__dirname, 'fixtures/reel-story-exports/generate.js'), 'utf8'), context);
    const test = { id: 'media-off', target: 'mediaGallery', density: 'sparse', format: 'story', humor: true,
      filters: { kind: 'annual', includeRoutes: false } };
    await expect(root.reelStoryFixtures.prepareReviewCase(test)).resolves.toMatchObject({ caseId: 'media-off' });
    expect(calls).toEqual(['annual']);
    await expect(root.reelStoryFixtures.prepareReviewCase({ ...test, filters: { ...test.filters, includeRoutes: true } }))
      .rejects.toThrow(/unavailable|not offered/i);
    expect(calls).toEqual(['annual']);
  });

  it('covers four windows, coverage, exact thresholds, chart measures and layouts with explicit expected captions', () => {
    const fixtures = require('./fixtures/reel-story-exports/generate');
    const cases = fixtures.createWorkoutTimeReviewCases();
    expect(new Set(cases.map(item => item.browser))).toEqual(new Set(['Chrome', 'Edge']));
    expect(new Set(cases.map(item => item.format))).toEqual(new Set(['square', 'portrait', 'story']));
    expect(new Set(cases.map(item => item.filters.measure))).toEqual(new Set(['count', 'duration', 'distance']));
    expect(new Set(cases.map(item => item.filters.granularity))).toEqual(new Set(['day', 'week', 'month', 'year']));
    for (const scenario of ['morning', 'afternoon', 'evening', 'night', 'insufficient', 'mixed',
      'excluded', 'unknown', 'boundary', 'threshold59', 'threshold60']) {
      expect(cases.some(item => item.startScenario === scenario)).toBe(true);
    }
    expect(cases.find(item => item.startScenario === 'morning').expectedPunchline).toBe('Morning bird');
    expect(cases.find(item => item.startScenario === 'night').expectedPunchline).toBe('Night owl');
    expect(cases.find(item => item.startScenario === 'threshold59').expectedPunchline).toBeNull();
    expect(cases.find(item => item.startScenario === 'threshold60').expectedPunchline).toBe('Morning bird');
    expect(new Set(cases.map(item => item.id)).size).toBe(cases.length);
  });
});

describe('dashboard render revisions', () => {
  function stateContext() {
    const context = vm.createContext({ Map });
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../src/dashboard-state.js'), 'utf8'), context);
    return context;
  }

  it('invalidates tokens on navigation and data revisions without copying filter state', () => {
    const context = stateContext();
    vm.runInContext("selectedVisualizationTab = 'heatmap'", context);
    const token = vm.runInContext("captureDashboardRenderToken('heatmap', 'All')", context);
    context.token = token;
    expect(vm.runInContext("isDashboardRenderTokenCurrent(token, 'All')", context)).toBe(true);
    vm.runInContext('advanceDashboardRevision()', context);
    expect(vm.runInContext("isDashboardRenderTokenCurrent(token, 'All')", context)).toBe(false);
    expect(vm.runInContext('dashboardNavigationRevision', context)).toBe(1);
    expect(vm.runInContext('dashboardDataRevision', context)).toBe(0);
    vm.runInContext('advanceDashboardRevision(true)', context);
    expect(vm.runInContext('dashboardDataRevision', context)).toBe(1);
  });

  it('rejects changed tabs, selections, and data even before event integration', () => {
    const context = stateContext();
    context.token = vm.runInContext("captureDashboardRenderToken('totalDistance', 'before')", context);
    expect(vm.runInContext("isDashboardRenderTokenCurrent(token, 'after')", context)).toBe(false);
    vm.runInContext("selectedVisualizationTab = 'equipment'", context);
    expect(vm.runInContext("isDashboardRenderTokenCurrent(token, 'before')", context)).toBe(false);
  });

  it('registers adapters without reading a later owner until a snapshot is requested', () => {
    const context = stateContext();
    context.window = { dashboardTabNavigation: require('../src/tab-navigation') };
    const source = fs.readFileSync(path.join(__dirname, '../src/dashboard-tabs.js'), 'utf8');
    const start = source.indexOf('function registerDashboardFilterAdapter(');
    expect(start).toBeGreaterThan(-1);
    vm.runInContext(source.slice(start, source.indexOf('function flashNavigationCue(', start)), context);
    context.read = jest.fn(() => ({ selection: [{ id: 'sport', value: 'All' }] }));
    vm.runInContext("registerDashboardFilterAdapter('totalDistance', { readSnapshot: read })", context);
    expect(context.read).not.toHaveBeenCalled();
    const snapshot = vm.runInContext("readDashboardFilterSnapshot('totalDistance')", context);
    expect(context.read).toHaveBeenCalledTimes(1);
    expect(snapshot).toMatchObject({ tabId: 'totalDistance', dataRevision: 0, selection: [{ id: 'sport', value: 'All' }] });
    expect(snapshot.canonicalKey).toBe('[["sport","All"]]');
  });
});

function createArrowWorkspace() {
  const navigation = require('../src/tab-navigation');
  const listeners = {};
  const root = {
    classList: { contains: () => false },
    contains: target => target && target.inside !== false,
    setAttribute: jest.fn(),
    focus: jest.fn()
  };
  const panel = { closest: () => null, contains: root.contains, querySelectorAll: () => [] };
  const document = {
    activeElement: null,
    getElementById: id => id === 'dashboardMain' ? root : id.startsWith('vizPanel') ? panel : null,
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: (name, handler) => { (listeners[name] ||= []).push(handler); }
  };
  const context = vm.createContext({ document, window: { dashboardTabNavigation: navigation, setTimeout: jest.fn(), clearTimeout: jest.fn() }, Map, Set, onTabChange: jest.fn() });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../src/dashboard-state.js'), 'utf8'), context);
  vm.runInContext("availableVisualizationTabs = ['totalDistance', 'equipment']; function setVisualizationTab(tab) { selectedVisualizationTab = tab; onTabChange(tab); }", context);
  const source = fs.readFileSync(path.join(__dirname, '../src/dashboard-tabs.js'), 'utf8');
  vm.runInContext(source.slice(source.indexOf('const NAVIGATION_CUE_DURATION_MS'), source.indexOf('function initializeVisualizationTabScroller(')), context);
  const target = (kind = 'button', inside = true) => ({
    inside, tagName: ['select', 'openSelect'].includes(kind) ? 'SELECT' : 'BUTTON', type: kind,
    closest: selector => selector.includes('dialog') ? null : selector.includes('textarea') && kind === 'text' ? {} : null,
    matches: selector => selector === ':open' ? kind === 'openSelect' : selector.includes('select') && kind === 'select',
    disabled: false
  });
  const dispatch = (key, element = target(), extra = {}) => {
    document.activeElement = element;
    const event = { key, target: element, preventDefault: jest.fn(function () { this.defaultPrevented = true; }), ...extra };
    (listeners.keydown || []).forEach(handler => handler(event));
    return event;
  };
  return { context, document, root, listeners, target, dispatch };
}

describe('finite dashboard owner adapters', () => {
  function loadOwner(file, extraWindow = {}) {
    const context = vm.createContext({
      window: { dashboardTabNavigation: require('../src/tab-navigation'), ...extraWindow },
      document: { getElementById: () => null, querySelectorAll: () => [] },
      processedActivities: []
    });
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../src', file), 'utf8'), context);
    return context;
  }

  it('keeps valid empty distributions but excludes impossible sport/mode combinations', () => {
    const owner = loadOwner('dashboard-distributions.js');
    owner.renderDistributionsChart = jest.fn();
    const adapter = owner.getDistributionsKeyboardAdapter();
    const snapshot = adapter.readSnapshot();
    const provider = adapter.getDomainProvider(snapshot);
    expect(provider([{ id: 'metric', value: 'elevation' }]).values).not.toContain('Swim');
    expect(provider([{ id: 'metric', value: 'length' }, { id: 'sport', value: 'All' }]).values).toEqual(['line']);
    const candidate = snapshot.selection.map(choice => choice.id === 'palette' ? { ...choice, value: 'monochrome-blue' } : choice);
    expect(adapter.applySelection(candidate)).toBe(true);
    expect(owner.renderDistributionsChart).toHaveBeenCalledTimes(1);
    expect(adapter.applySelection(candidate)).toBe(false);
  });

  it('keeps workout date bounds atomic and finite', () => {
    const owner = loadOwner('dashboard-workout-time.js', { workoutTimeUtils: require('../src/workout-time-utils') });
    owner.renderWorkoutTimeChart = jest.fn();
    vm.runInContext('workoutTimeDateCandidates = [new Date(2025, 0, 1), new Date(2026, 0, 1)]', owner);
    const adapter = owner.getWorkoutTimeKeyboardAdapter();
    const snapshot = adapter.readSnapshot();
    expect(snapshot.selection.map(choice => choice.id)).toEqual(['granularity', 'sport', 'measure', 'start', 'end']);
    expect(adapter.getDomainProvider(snapshot)(snapshot.selection.slice(0, 2)).values).toEqual(['count', 'duration', 'distance']);
    const candidate = snapshot.selection.map(choice => ['start', 'end'].includes(choice.id) ? { ...choice, value: 1 } : choice);
    expect(adapter.applySelection(candidate)).toBe(true);
    expect(owner.renderWorkoutTimeChart).toHaveBeenCalledTimes(1);
    const invalid = candidate.map(choice => choice.id === 'end' ? { ...choice, value: 0 } : choice);
    expect(adapter.applySelection(invalid)).toBe(false);
    expect(owner.renderWorkoutTimeChart).toHaveBeenCalledTimes(1);
  });

  it('wires the measure selector with stable IDs, accessible naming and one default pressed choice', () => {
    const markup = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
    expect(markup).toContain('id="workoutTimeMeasure" role="group" aria-label="Measure"');
    for (const [suffix, measure] of [['Count', 'count'], ['Duration', 'duration'], ['Distance', 'distance']]) {
      const button = markup.match(new RegExp('<button[^>]*id="workoutTimeMeasureBtn' + suffix + '"[^>]*>'))?.[0];
      expect(button).toContain(`setWorkoutTimeMeasure('${measure}')`);
      expect(button).toContain(`aria-pressed="${measure === 'count'}"`);
    }
  });

  it('provides the existing local image export action for the Personal Bests overview', () => {
    const markup = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
    const panel = markup.slice(markup.indexOf('id="vizPanelPersonalBests"'), markup.indexOf('id="vizPanelHeatmap"'));
    expect(panel).toMatch(/onclick="exportVisualizationTab\('personalBests'\)"/);
    expect(panel).toContain('aria-label="Export for Insta / Strava: Personal Bests"');
  });

  it('uses only available calendar sports and the existing palette filter', () => {
    const owner = loadOwner('dashboard-training-calendar.js', { trainingCalendarUtils: require('../src/training-calendar-utils') });
    owner.processedActivities = [{ sport: 'Run', date: new Date(2026, 0, 1) }];
    owner.renderTrainingCalendar = jest.fn();
    const adapter = owner.getTrainingCalendarKeyboardAdapter();
    const snapshot = adapter.readSnapshot();
    expect(snapshot.selection.map(choice => choice.id)).toEqual(['palette', 'sport']);
    expect(adapter.getDomainProvider(snapshot)([{ id: 'palette', value: 'green' }]).values).toEqual(['All', 'Run']);
    adapter.applySelection([{ id: 'palette', value: 'blue' }, { id: 'sport', value: 'Run' }]);
    expect(owner.renderTrainingCalendar).toHaveBeenCalledTimes(1);
  });

  it('exposes an immutable copy of selected calendar years and their original yearly intensity scale', () => {
    const owner = loadOwner('dashboard-training-calendar.js', { trainingCalendarUtils: require('../src/training-calendar-utils') });
    owner.__calendarModel = {
      years: [
        { year: 2026, activityCount: 2, days: [
          { dateKey: '2026-01-01', activityCount: 1, metricValue: 10, intensityLevel: 1 },
          { dateKey: '2026-01-02', activityCount: 1, metricValue: 100, intensityLevel: 5 }
        ] },
        { year: 2025, activityCount: 1, days: [
          { dateKey: '2025-01-01', activityCount: 1, metricValue: 50, intensityLevel: 5 },
          { dateKey: '2025-01-02', activityCount: 0, metricValue: 0, intensityLevel: 0 }
        ] }
      ]
    };
    vm.runInContext('trainingCalendarModel = __calendarModel', owner);
    owner.window.trainingCalendarDashboard = owner.window.trainingCalendarDashboard || {};
    const data = owner.window.trainingCalendarDashboard.getExportData();

    expect(data.years.map(year => year.year)).toEqual([2026, 2025]);
    expect(data.scale).toMatchObject({ scope: 'year', palette: 'green', minValue: 10, maxValue: 100, minLevel: 0, maxLevel: 5 });
    expect(data.years.flatMap(year => year.days.map(day => day.intensityLevel))).toEqual([1, 5, 5, 0]);
    expect(data.yearSectionHeight).toBeGreaterThan(0);
    data.years[0].year = 2000;
    data.years[0].days[0].intensityLevel = 0;
    expect(vm.runInContext('trainingCalendarModel.years[0].year', owner)).toBe(2026);
    expect(vm.runInContext('trainingCalendarModel.years[0].days[0].metricValue', owner)).toBe(10);
  });
});

describe('workspace arrow dispatch', () => {
  it('does not invalidate an already selected Workout Time measure but invalidates a different choice', () => {
    const workspace = createArrowWorkspace();
    const button = workspace.target();
    let pressed = 'true';
    button.getAttribute = name => name === 'aria-pressed' ? pressed : null;
    const originalClosest = button.closest;
    button.closest = selector => selector === 'button' ? button
      : selector === '[data-keyboard-filter-group]' ? { id: 'workoutTimeMeasure' } : originalClosest(selector);
    workspace.context.invalidateDashboardFilterEvent({ type: 'click', target: button });
    expect(vm.runInContext('dashboardNavigationRevision', workspace.context)).toBe(0);
    pressed = 'false';
    workspace.context.invalidateDashboardFilterEvent({ type: 'click', target: button });
    expect(vm.runInContext('dashboardNavigationRevision', workspace.context)).toBe(1);
  });

  function installView(workspace, onCommit = () => {}) {
    let values = { sport: 'All', period: 'Year' };
    const commit = jest.fn(next => { onCommit(); values = next; });
    const adapter = require('../src/tab-navigation').createDashboardFilterAdapter(
      () => ({ values }),
      prefix => prefix.length === 0 ? { id: 'sport', values: ['All', 'Run'] }
        : prefix.length === 1 ? { id: 'period', values: ['Year', 'Month', 'Week'] } : null,
      commit
    );
    workspace.context.adapter = adapter;
    vm.runInContext("registerDashboardFilterAdapter('totalDistance', adapter)", workspace.context);
    return { adapter, commit };
  }

  it('commits one complete view then switches right without refocusing', () => {
    const workspace = createArrowWorkspace();
    const { adapter, commit } = installView(workspace);
    const focused = workspace.target();
    workspace.dispatch('ArrowDown', focused);
    expect(adapter.readSnapshot().selection.map(choice => choice.value)).toEqual(['All', 'Month']);
    expect(commit).toHaveBeenCalledTimes(1);
    workspace.dispatch('ArrowRight', focused);
    expect(workspace.context.onTabChange).toHaveBeenCalledWith('equipment');
  });

  it('avoids a one-second chart animation during keyboard commits and restores defaults', () => {
    const workspace = createArrowWorkspace();
    const animation = { duration: 1000 };
    workspace.context.Chart = { defaults: { animation } };
    let animationDuringCommit;
    installView(workspace, () => { animationDuringCommit = workspace.context.Chart.defaults.animation; });
    workspace.dispatch('ArrowDown');
    expect(animationDuringCommit).toBe(false);
    expect(workspace.context.Chart.defaults.animation).toBe(animation);
  });

  it('suppresses scrolling without success feedback for an unfiltered view', () => {
    const workspace = createArrowWorkspace();
    const event = workspace.dispatch('ArrowDown');
    expect(event.preventDefault).toHaveBeenCalledTimes(1);
    expect(workspace.context.onTabChange).not.toHaveBeenCalled();
    expect(workspace.context.window.setTimeout).not.toHaveBeenCalled();
  });

  it('shows cue availability independently of filter focus and ends feedback after 900ms', () => {
    jest.useFakeTimers();
    try {
      const workspace = createArrowWorkspace();
      installView(workspace);
      const classes = new Set();
      const cue = { dataset: { navigationCue: 'down' }, classList: {
        add: name => classes.add(name), remove: name => classes.delete(name), toggle: (name, value) => value ? classes.add(name) : classes.delete(name)
      } };
      workspace.document.querySelector = selector => selector.startsWith('[data-navigation-cue=') ? cue : null;
      workspace.document.querySelectorAll = selector => selector === '[data-navigation-cue]' ? [cue] : [];
      workspace.context.window.setTimeout = setTimeout;
      workspace.context.window.clearTimeout = clearTimeout;
      workspace.dispatch('ArrowDown');
      expect(classes.has('is-active')).toBe(true);
      expect(classes.has('is-available')).toBe(true);
      jest.advanceTimersByTime(900);
      expect(classes.has('is-active')).toBe(false);
    } finally {
      jest.useRealTimers();
    }
  });

  it.each(['button', 'chart', 'select', 'checkbox'])('switches from %s focus without returning to a tab', kind => {
    const workspace = createArrowWorkspace();
    const event = workspace.dispatch('ArrowRight', workspace.target(kind));
    expect(workspace.context.onTabChange).toHaveBeenCalledTimes(1);
    expect(workspace.context.onTabChange).toHaveBeenCalledWith('equipment');
    expect(event.preventDefault).toHaveBeenCalledTimes(1);
  });

  it('keeps excluded contexts and modified/composing input untouched', () => {
    const workspace = createArrowWorkspace();
    [workspace.dispatch('ArrowRight', workspace.target('text')),
      workspace.dispatch('ArrowRight', workspace.target('button', false)),
      workspace.dispatch('ArrowRight', workspace.target('openSelect')),
      workspace.dispatch('ArrowRight', workspace.target(), { ctrlKey: true }),
      workspace.dispatch('ArrowRight', workspace.target(), { isComposing: true })].forEach(event => {
      expect(event.preventDefault).not.toHaveBeenCalled();
    });
    expect(workspace.context.onTabChange).not.toHaveBeenCalled();
  });

  it('keeps open dialogs in control even before their focus transition', () => {
    const workspace = createArrowWorkspace();
    workspace.document.querySelector = selector => selector.startsWith('[aria-modal=') ? {} : null;
    workspace.document.querySelectorAll = selector => selector === '[aria-modal="true"]' ? [{ closest: () => null }] : [];
    const event = workspace.dispatch('ArrowRight');
    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(workspace.context.onTabChange).not.toHaveBeenCalled();
  });

  it('does not let a modal inside a hidden ancestor disable workspace arrows', () => {
    const workspace = createArrowWorkspace();
    const hiddenDialog = { closest: () => ({ hidden: true }) };
    workspace.document.querySelector = selector => selector.startsWith('[aria-modal=') ? hiddenDialog : null;
    workspace.document.querySelectorAll = selector => selector === '[aria-modal="true"]' ? [hiddenDialog] : [];
    workspace.dispatch('ArrowRight');
    expect(workspace.context.onTabChange).toHaveBeenCalledWith('equipment');
  });

  it('leaves all selected state unchanged when a domain provider fails', () => {
    const workspace = createArrowWorkspace();
    const { adapter, commit } = installView(workspace);
    adapter.getDomainProvider = () => () => { throw new Error('synthetic domain failure'); };
    const event = workspace.dispatch('ArrowDown');
    expect(event.preventDefault).toHaveBeenCalledTimes(1);
    expect(commit).not.toHaveBeenCalled();
    expect(adapter.readSnapshot().selection.map(choice => choice.value)).toEqual(['All', 'Year']);
  });

  it('invalidates pending output before a manual finite-filter input is applied', () => {
    const workspace = createArrowWorkspace();
    const control = workspace.target('select');
    const before = vm.runInContext('dashboardNavigationRevision', workspace.context);
    (workspace.listeners.input || []).forEach(handler => handler({ type: 'input', target: control }));
    expect(vm.runInContext('dashboardNavigationRevision', workspace.context)).toBe(before + 1);
  });
});

// The dashboard orchestration files extracted from the former big inline script
// (specs/022-modularize-inline-script). Order matches the required <script src>
// load order in index.html (contracts/script-load-order.md).
const DASHBOARD_MODULE_FILES = [
  'dashboard-state.js',
  'dashboard-tooltips.js',
  'dashboard-core.js',
  'dashboard-import.js',
  'dashboard-equipment.js',
  'dashboard-power-pb.js',
  'dashboard-distributions.js',
  'dashboard-workout-time.js',
  'dashboard-scatter.js',
  'dashboard-heart-rate.js',
  'dashboard-heatmap.js',
  'dashboard-training-calendar.js',
  'dashboard-wordcloud.js',
  'dashboard-pie-charts.js',
  'dashboard-lifetime-statistics.js',
  'dashboard-media.js',
  'dashboard-export.js',
  'dashboard-tabs.js'
];


function extractInlineScripts(html) {
  // Match <script> … </script> blocks that have no src= attribute.
  const blocks = [];
  const re = /<script(?![^>]*\bsrc\s*=)[^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    blocks.push(m[1]);
  }
  return blocks.join('\n');
}

describe('index.html inline script syntax', () => {
  let html;
  let inlineCode;
  let trainingCalendarCode;
  let dashboardImportSource;

  beforeAll(() => {
    const htmlPath = path.join(__dirname, '../index.html');
    html = fs.readFileSync(htmlPath, 'utf-8');
    const dashboardModulesCode = DASHBOARD_MODULE_FILES
      .map(fileName => fs.readFileSync(path.join(__dirname, '../src', fileName), 'utf-8'))
      .join('\n');
    dashboardImportSource = fs.readFileSync(path.join(__dirname, '../src/dashboard-import.js'), 'utf-8');
    inlineCode = extractInlineScripts(html) + '\n' + dashboardModulesCode;
    trainingCalendarCode = fs.readFileSync(path.join(__dirname, '../src/dashboard-training-calendar.js'), 'utf-8');
  });

  it('contains at least one inline script block', () => {
    expect(inlineCode.length).toBeGreaterThan(100);
  });

  it('loads the dashboard-*.js orchestration files in dependency order', () => {
    const scriptSrcTags = [...html.matchAll(/<script src="\.\/src\/(dashboard-[a-z-]+\.js)"><\/script>/g)]
      .map(m => m[1]);
    expect(scriptSrcTags).toEqual(DASHBOARD_MODULE_FILES);
  });

  it('loads heart-rate utilities before availability and the renderer before export/navigation', () => {
    expect(html).toContain('<script src="./src/heart-rate-utils.js"></script>');
    expect(html).toContain('<script src="./src/dashboard-heart-rate.js"></script>');
    expect(html.indexOf('./src/heart-rate-utils.js')).toBeLessThan(html.indexOf('./src/visualization-availability.js'));
    expect(html.indexOf('./src/dashboard-heart-rate.js')).toBeLessThan(html.indexOf('./src/dashboard-export.js'));
    expect(html).toContain('id="vizTabHeartRate"');
    expect(html).toContain('id="vizPanelHeartRate" role="tabpanel" aria-labelledby="vizTabHeartRate"');
  });

  it('uses the existing branded export pattern once in the shared heart-rate control header', () => {
    const button = html.match(/<button id="heartRateShareBtn"[\s\S]*?<\/button>/)[0];
    expect(button).toContain('viz-export-button');
    expect(button).toContain("exportVisualizationTab('heartRate')");
    expect(button).toMatch(/Strava_Logo\.svg[\s\S]*Export for Insta \/ Strava[\s\S]*Instagram_logo_2016\.svg/);
    expect(button).toContain('aria-label="Export for Insta / Strava: Heart rate"');
    expect(html.match(/id="heartRateShareBtn"/g)).toHaveLength(1);
    const panel = html.slice(html.indexOf('id="vizPanelHeartRate"'),html.indexOf('id="vizPanelPaceMetrics"'));
    expect(panel.indexOf('id="heartRateFilters"')).toBeLessThan(panel.indexOf('id="heartRateShareBtn"'));
    expect(panel).toMatch(/id="heartRateFilters"[^>]*basis-full md:basis-auto/);
  });

  it('offers the established labeled equipment pace color selector without changing tab or export wiring', () => {
    const control = html.match(/<label id="equipmentColorSchemeControl"[\s\S]*?<\/label>/);
    expect(control).not.toBeNull();
    expect(control[0]).toContain('data-filter-summary');
    expect(control[0]).toContain('data-filter-label="Colour scheme"');
    expect(control[0]).toContain('hidden');
    expect(control[0]).toContain('<span>Color scheme</span>');
    expect(control[0]).toContain('id="equipmentColorScheme"');
    expect(control[0]).toContain('onchange="setEquipmentColorScheme(this.value)"');
    expect(control[0]).toContain('<option value="fire" selected>On fire</option>');
    expect(control[0]).toContain('<option value="monochrome-blue">Monochrome blue</option>');
    expect(control[0]).toContain('rounded-lg border border-slate-800 bg-slate-950');
    expect(html).toContain('id="vizPanelEquipment" role="tabpanel" aria-labelledby="vizTabEquipment"');
    expect(html).toContain("exportVisualizationTab('equipment')");
    expect(inlineCode).toContain('function setEquipmentColorScheme(');
  });

  it('loads the import experience catalog before dashboard orchestration and exposes its modal anchors', () => {
    expect(html).toContain('<script src="./src/import-experience-catalog.js"></script>');
    expect(html.indexOf('./src/import-experience-catalog.js')).toBeLessThan(html.indexOf('./src/dashboard-import.js'));
    expect(html).toContain('id="importProgressPreview"');
    expect(html).toContain('id="importExperienceIllustration"');
    expect(html).toContain('id="importProgressMessage"');
    expect(html).not.toContain('importPrivacyReminder');
  });

  it('uses only the nineteen supplied PNGs and has no SVG-backed import message', () => {
    expect(importExperienceCatalog.messages).toHaveLength(19);
    importExperienceCatalog.messages.forEach((message, index) => {
      const imageNumber = String(index + 1).padStart(2, '0');
      const assetPath = path.join(__dirname, '..', `assets/import-illustrations/${imageNumber}.png`);
      const png = fs.readFileSync(assetPath);
      expect(message.illustrationPath).toBe(`./assets/import-illustrations/${imageNumber}.png`);
      expect(png.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
      expect(png.readUInt32BE(16)).toBeGreaterThan(0);
      expect(png.readUInt32BE(20)).toBeLessThan(256);
      expect(message).not.toHaveProperty('fallbackIllustrationPath');
    });
    expect(importExperienceCatalog.messages.some(message => message.id === 'message-01')).toBe(false);
    expect(importExperienceCatalog.messages.some(message => message.id === 'personal-swim-count')).toBe(false);
    expect(importExperienceCatalog).not.toHaveProperty('privacyReminder');
    expect(html).toContain('src="./assets/import-illustrations/01.png"');
    expect(dashboardImportSource).not.toContain('fallbackIllustrationPath');
    expect(html).toMatch(/@media\s*\(prefers-reduced-motion:\s*reduce\)/);
  });

  it('loads the browser power utility before the dashboard script', () => {
    expect(html).toMatch(/<script src="\.\/src\/power-pb-utils\.js"><\/script>[\s\S]*<script>/);
  });

  it('loads the pinned Wordcloud library and utility before its dashboard renderer', () => {
    expect(html).toContain('<script src="https://cdn.jsdelivr.net/npm/wordcloud@1.2.3/src/wordcloud2.js"></script>');
    expect(html).toContain('<script src="./src/wordcloud-utils.js"></script>');
    expect(html).toContain('<script src="./src/dashboard-wordcloud.js"></script>');
    expect(html.indexOf('wordcloud2.js')).toBeLessThan(html.indexOf('./src/wordcloud-utils.js'));
    expect(html.indexOf('./src/wordcloud-utils.js')).toBeLessThan(html.indexOf('./src/dashboard-wordcloud.js'));
    expect(html.indexOf('./src/dashboard-wordcloud.js')).toBeLessThan(html.indexOf('./src/dashboard-tabs.js'));
  });

  it('loads the pie chart utility after distribution utils and its renderer before export', () => {
    expect(html).toContain('<script src="./src/pie-chart-utils.js"></script>');
    expect(html.indexOf('./src/distribution-utils.js')).toBeLessThan(html.indexOf('./src/pie-chart-utils.js'));
    expect(html.indexOf('./src/dashboard-wordcloud.js')).toBeLessThan(html.indexOf('./src/dashboard-pie-charts.js'));
    expect(html.indexOf('./src/dashboard-pie-charts.js')).toBeLessThan(html.indexOf('./src/dashboard-export.js'));
  });

  it('loads lifetime statistics utility before its dashboard renderer and before export', () => {
    expect(html).toContain('<script src="./src/lifetime-statistics-utils.js"></script>');
    expect(html).toContain('<script src="./src/dashboard-lifetime-statistics.js"></script>');
    expect(html.indexOf('./src/lifetime-statistics-utils.js')).toBeLessThan(html.indexOf('./src/dashboard-lifetime-statistics.js'));
    expect(html.indexOf('./src/dashboard-pie-charts.js')).toBeLessThan(html.indexOf('./src/dashboard-lifetime-statistics.js'));
    expect(html.indexOf('./src/dashboard-lifetime-statistics.js')).toBeLessThan(html.indexOf('./src/dashboard-export.js'));
  });

  it('wires the Pie Charts tab through click, keyboard, ARIA, and dashboard dispatch', () => {
    expect(html).toMatch(/id="vizTabPieCharts"[\s\S]*?role="tab"[\s\S]*?aria-controls="vizPanelPieCharts"/);
    expect(html).toMatch(/id="vizPanelPieCharts" role="tabpanel" aria-labelledby="vizTabPieCharts"/);
    expect(html).toContain("onclick=\"setVisualizationTab('pieCharts')\"");
    expect(html).toContain("onkeydown=\"handleVisualizationTabKeydown(event, 'pieCharts')\"");
    expect(inlineCode).toContain("nextTab === 'pieCharts'");
    expect(inlineCode).toContain('window.pieChartsDashboard.render();');
  });

  it('wires the Lifetime Statistics tab through click, keyboard, ARIA, and dashboard dispatch', () => {
    expect(html).toMatch(/id="vizTabLifetimeStatistics"[\s\S]*?role="tab"[\s\S]*?aria-controls="vizPanelLifetimeStatistics"/);
    expect(html).toMatch(/id="vizPanelLifetimeStatistics" role="tabpanel" aria-labelledby="vizTabLifetimeStatistics"/);
    expect(html).toContain('id="lifetimeStatisticsCaptureArea"');
    expect(html).toContain('id="lifetimeStatisticsEmptyState"');
    expect(html).toContain('Your training history at a glance.');
    expect(html).not.toContain('Your imported training history at a glance.');
    expect(html).toContain("onclick=\"setVisualizationTab('lifetimeStatistics')\"");
    expect(html).toContain("onkeydown=\"handleVisualizationTabKeydown(event, 'lifetimeStatistics')\"");
    expect(inlineCode).toContain("nextTab === 'lifetimeStatistics'");
    expect(inlineCode).toContain('window.lifetimeStatisticsDashboard.render();');
  });

  it('wires the Wordcloud tab through click, keyboard, ARIA, and dashboard dispatch', () => {
    expect(html).toContain('id="vizTabWordcloud"');
    expect(html).toContain('id="vizPanelWordcloud"');
    expect(html).toContain("onclick=\"setVisualizationTab('wordcloud')\"");
    expect(html).toContain("onkeydown=\"handleVisualizationTabKeydown(event, 'wordcloud')\"");
    expect(inlineCode).toContain("nextTab === 'wordcloud'");
    expect(inlineCode).toContain('renderWordcloud();');
  });

  it('loads the Training Calendar utility before its dashboard renderer', () => {
    expect(html).toMatch(/<script src="\.\/src\/training-calendar-utils\.js"><\/script>/);
    expect(html).toMatch(/<script src="\.\/src\/dashboard-training-calendar\.js"><\/script>/);
    expect(html.indexOf('./src/training-calendar-utils.js')).toBeLessThan(html.indexOf('./src/dashboard-training-calendar.js'));
  });

  it('wires the Training Calendar tab and renderer', () => {
    expect(html).toContain('id="vizTabTrainingCalendar"');
    expect(html).toContain('id="vizPanelTrainingCalendar"');
    expect(html).toContain("onclick=\"setVisualizationTab('trainingCalendar')\"");
    expect(inlineCode).toContain("nextTab === 'trainingCalendar'");
    expect(inlineCode).toContain('renderTrainingCalendar();');
  });

  it('labels the distance visualization Distance and keeps country metrics out of its panel', () => {
    const distancePanelStart = html.indexOf('id="vizPanelTotalDistance"');
    const nextPanelStart = html.indexOf('id="vizPanelPaceMetrics"', distancePanelStart);
    const distancePanel = html.slice(distancePanelStart, nextPanelStart);

    expect(distancePanel).toContain('id="distanceChartTitle"');
    expect(distancePanel).toContain('>Weekly Distance</h2>');
    expect(distancePanel).toContain('id="cardAvgLabel"');
    expect(distancePanel).toContain('>Weekly Average</p>');
    expect(distancePanel).toContain('id="cardAvgUnit"');
    expect(distancePanel).toContain('>km/wk</span>');
    expect(distancePanel).toContain('id="cardPeakLabel"');
    expect(distancePanel).toContain('id="cardPeakPeriod"');
    expect(distancePanel).not.toContain('Countries visited');
    expect(distancePanel).not.toContain('countryCountValue');
    expect(distancePanel).not.toContain('countryCountStatus');
    expect(html).toContain('>Distance</button>');
    expect(html).toContain('>Lifetime Statistics</h2>');
  });

  it('wraps visualization tabs with accessible sibling scroll controls', () => {
    const leftButtonIndex = html.indexOf('id="visualizationTabsScrollLeft"');
    const viewportIndex = html.indexOf('id="visualizationTabsViewport"');
    const tablistIndex = html.indexOf('role="tablist" aria-label="Visualization tabs"');
    const rightButtonIndex = html.indexOf('id="visualizationTabsScrollRight"');

    expect(leftButtonIndex).toBeGreaterThan(-1);
    expect(leftButtonIndex).toBeLessThan(viewportIndex);
    expect(viewportIndex).toBeLessThan(tablistIndex);
    expect(tablistIndex).toBeLessThan(rightButtonIndex);
    expect(html).toContain('aria-label="Scroll visualization tabs left"');
    expect(html).toContain('aria-label="Scroll visualization tabs right"');
    expect(html).toContain('class="invisible pointer-events-none shrink-0');
    expect(html).toContain('&lt;&lt;');
    expect(html).toContain('&gt;&gt;');
    expect(html).toContain('id="vizTabWorkoutTime"');
    expect(html).toContain('id="vizTabTrainingCalendar"');
    expect(html).toContain("onclick=\"setVisualizationTab('workoutTime')\"");
    expect(html).toContain("onkeydown=\"handleVisualizationTabKeydown(event, 'trainingCalendar')\"");
  });

  it('omits the redundant active-filter summary above the visualization panels', () => {
    expect(html).not.toContain('id="activeVisualizationFilterSummary"');
    expect(html).not.toContain('aria-label="Active visualization filters"');
    expect(html).toContain('id="noVisualizationsAvailable" role="status"');
    expect(html).toContain('No visualizations are available for this import.');
    expect(inlineCode).not.toContain('updateActiveVisualizationFilterSummary');
    expect(inlineCode).toContain('refreshVisualizationTabs');
    expect(inlineCode).toContain("document.addEventListener('keydown', handleDashboardArrowKeydown, true)");
    expect(inlineCode).toContain("if (event.key !== 'Tab') return;");
  });

  it('uses complete owner snapshots rather than clicking a focused filter group', () => {
    expect(inlineCode).toContain('context.snapshot = readDashboardFilterSnapshot()');
    expect(inlineCode).toContain('adapter.getDomainProvider(context.snapshot)');
    expect(inlineCode).toContain('applySelection(action.target)');
    expect(inlineCode).not.toContain('nextChoice.click();');
    expect(inlineCode).not.toContain('function getKeyboardFilterGroup');
  });

  it('uses the same ownership and action resolver for both axes and cues', () => {
    expect(inlineCode).toContain('getDashboardNavigationContext');
    expect(inlineCode).toContain("context.inputOwner !== 'workspace'");
    expect(inlineCode).toContain("target.matches(':open')");
    expect(inlineCode).toContain('workspace.focus({ preventScroll: true })');
    expect(html).toContain('id="dashboardMain" tabindex="-1"');
    expect(inlineCode).toContain("resolveDashboardArrowAction(key, context).outcome === 'changed'");
  });

  it('registers every existing dashboard and provides empty adapters for unfiltered tabs', () => {
    ['getTotalDistanceKeyboardAdapter', 'getPaceMetricsKeyboardAdapter', 'getEquipmentKeyboardAdapter', 'getEquipmentTimelineKeyboardAdapter',
      'getHeatmapKeyboardAdapter', 'getDistributionsKeyboardAdapter', 'getWorkoutTimeKeyboardAdapter', 'getTrainingCalendarKeyboardAdapter',
      'getPieChartsKeyboardAdapter', 'window.wordcloudDashboard.getKeyboardAdapter()'].forEach(owner => expect(inlineCode).toContain(owner));
    expect(inlineCode).toContain('window.dashboardTabNavigation.TAB_ORDER.forEach(tabId');
    expect(inlineCode).toContain('getDomainProvider: () => () => null');
  });

  it('provides four decorative direction cues with reduced-motion support and timed feedback', () => {
    ['up', 'down', 'left', 'right'].forEach(direction => {
      expect(html).toContain(`data-navigation-cue="${direction}"`);
    });
    expect(html).toContain('aria-hidden="true"');
    expect(html).toMatch(/@media\s*\(prefers-reduced-motion:\s*reduce\)/);
    expect(inlineCode).toContain('NAVIGATION_CUE_DURATION_MS');
    expect(inlineCode).toContain('const NAVIGATION_CUE_DURATION_MS = 900');
    expect(inlineCode).toContain('flashNavigationCue');
    expect(inlineCode).toContain('updateNavigationCueAvailability');
    expect(html).toContain('.navigation-cue.is-available');
  });

  it('keeps navigation cues fixed to the viewport and centers the side cues', () => {
    expect(html).toContain('id="navigationCueLayer"');
    expect(html).toMatch(/#navigationCueLayer\s*\{[^}]*position:\s*fixed[^}]*inset:\s*0/);
    expect(html).toMatch(/\.navigation-cue-left\s*\{[^}]*top:\s*50%[^}]*transform:\s*translateY\(-50%\)/);
    expect(html).toMatch(/\.navigation-cue-right\s*\{[^}]*top:\s*50%[^}]*transform:\s*translateY\(-50%\)/);
    expect(html).toMatch(/\.navigation-cue-up\s*\{[^}]*top:/);
    expect(html).toMatch(/\.navigation-cue-down\s*\{[^}]*bottom:/);
    expect(html.indexOf('id="navigationCueLayer"')).toBeLessThan(html.indexOf('id="visualizationPanelStage"'));
  });

  it('activates cues only after successful changes and retriggers them immediately', () => {
    const filterHandlerStart = inlineCode.indexOf('function handleDashboardArrowKeydown');
    const noOpReturn = inlineCode.indexOf("if (action.outcome !== 'changed') return;", filterHandlerStart);
    const filterCueCall = inlineCode.indexOf('flashNavigationCue(action.cue)', filterHandlerStart);
    const cueFunctionStart = inlineCode.indexOf('function flashNavigationCue(direction)');
    const cueActivation = inlineCode.indexOf("cue.classList.add('is-active')", cueFunctionStart);
    const cueTimeout = inlineCode.indexOf('window.setTimeout(() => {', cueFunctionStart);

    expect(noOpReturn).toBeGreaterThan(filterHandlerStart);
    expect(filterCueCall).toBeGreaterThan(noOpReturn);
    expect(cueActivation).toBeGreaterThan(cueFunctionStart);
    expect(cueActivation).toBeLessThan(cueTimeout);
    expect(inlineCode).toContain('const NAVIGATION_CUE_DURATION_MS = 900');
    expect(inlineCode).toContain('window.clearTimeout(existingTimeout)');
  });

  it('maps Tab and Shift+Tab feedback to the right and left navigation cues', () => {
    expect(inlineCode).toContain("event.key === 'ArrowRight' || (event.key === 'Tab' && !event.shiftKey) ? 'right' : 'left'");
  });

  it('wires the Pace vs Metrics tab and renderer', () => {
    expect(html).toContain('id="vizTabPaceMetrics"');
    expect(html).toContain('id="vizPanelPaceMetrics"');
    expect(html).toContain("onclick=\"setVisualizationTab('paceMetrics')\"");
    expect(html).toContain('id="paceMetricsChart"');
    expect(html).toContain('id="paceMetricsEmptyState"');
    expect(html).toContain('id="paceMetricsMetricFilters"');
    expect(html).toContain('id="paceMetricsEmptyState"');
    expect(html).toContain('No sessions with a valid pace or speed and the selected measurement');
    expect(html).not.toContain('id="vizTabHeartratePace"');
    expect(html).not.toContain('id="vizTabCadencePace"');
    expect(inlineCode).toContain("nextTab === 'paceMetrics'");
    expect(inlineCode).toContain('renderPaceMetricsChart();');
    expect(html).not.toContain('dashboard-cadence-scatter.js');
  });

  it('provides Training Calendar details, filters, and import reset controls', () => {
    expect(html).toContain('id="trainingCalendarYears"');
    expect(html).toContain('id="trainingCalendarPaletteFilters"');
    expect(html).not.toContain('id="trainingCalendarYearSelect"');
    expect(html).toContain('id="trainingCalendarSportFilters"');
    expect(html).not.toContain('id="trainingCalendarDetails"');
    expect(html).toContain('id="trainingCalendarEmptyState"');
    expect(html).toContain('data-palette="green"');
    expect(html).toContain('data-palette="blue"');
    expect(html).toContain('data-palette="fire"');
    expect(inlineCode).toContain('showTrainingCalendarDayTooltipByKey');
    expect(inlineCode).toContain('setTrainingCalendarSportFilter');
    expect(inlineCode).toContain('initTrainingCalendarControls();');
    expect(inlineCode).toContain('setTrainingCalendarPalette');
    expect(inlineCode).toContain('buildMultiYearCalendarModel');
  });

  it('provides a local tooltip and removes the global calendar detail surface', () => {
    expect(html).toContain('id="trainingCalendarDayTooltip"');
    expect(html).not.toContain('id="trainingCalendarDetails"');
    expect(inlineCode).toContain('tooltipActivities');
    expect(inlineCode).toContain('mouseenter');
    expect(inlineCode).toContain('mouseleave');
    expect(inlineCode).toContain('focus');
    expect(inlineCode).toContain('blur');
    expect(html).toContain('max-h-');
  });

  it('keeps the Training Calendar renderer local-only', () => {
    expect(trainingCalendarCode).not.toMatch(/fetch\s*\(|XMLHttpRequest|navigator\.sendBeacon/);
    expect(trainingCalendarCode).toContain('window.trainingCalendarUtils');
  });

  it('uses the shared subtle empty-day color and keeps day-cell borders off the permanent styling', () => {
    expect(trainingCalendarCode).toContain('window.trainingCalendarUtils.EMPTY_DAY_COLOR');
    expect(trainingCalendarCode).not.toContain('border-slate-300');
    expect(trainingCalendarCode).toContain('focus:ring-2 focus:ring-indigo-400');
    expect(trainingCalendarCode).toContain('trainingCalendarYears');
    expect(trainingCalendarCode).toContain('PALETTES');
  });

  it('renders aligned month headers, seven-day grids, scrollable year sections, and a trailing legend', () => {
    expect(trainingCalendarCode).toContain('data-calendar-months');
    expect(trainingCalendarCode).toContain('data-calendar-days');
    expect(trainingCalendarCode).toContain('grid-rows-[repeat(7,14px)]');
    expect(trainingCalendarCode).toContain('overflow-x-auto');
    expect(trainingCalendarCode).toContain('trainingCalendarLegend');
    expect(trainingCalendarCode).toContain('yearsContainer.appendChild(legend)');
    expect(html).not.toContain('id="trainingCalendarLegend"');
    expect(html).toContain('id="trainingCalendarYears"');
  });

  it('wires Training Calendar export to the full multi-year target', () => {
    expect(html).toContain("exportVisualizationTab('trainingCalendar')");
    expect(html).toContain('id="trainingCalendarYears"');
    expect(inlineCode).toContain('trainingCalendar:');
    expect(inlineCode).toContain('trainingCalendarYears');
    expect(inlineCode).toContain('trainingCalendarDayTooltip');
  });

  it('exposes the selected dynamic Training Calendar sport in export metadata', () => {
    expect(trainingCalendarCode).toContain('id="trainingCalendarSportBtn${sport}"');
    expect(inlineCode).toContain("getActiveButtonText(Array.from(document.querySelectorAll('#trainingCalendarSportFilters button')).map(button => button.id))");
    expect(inlineCode).toContain("trainingCalendar: typeof processedActivities !== 'undefined' && processedActivities.length > 0");
    expect(inlineCode).toContain('createExportCaptureSnapshot(targetEl, tabId, { chartCapture, selection: null, target })');
    expect(inlineCode).toContain('snapshot.resolveExportAnchor(clonedTarget)');
    expect(inlineCode).toContain('html2canvas(snapshot.element');
    expect(inlineCode).not.toContain('if (tooltipWasVisible)');
    expect(inlineCode).toContain("showExportToast('Nothing to export for this selection yet.')");
  });

  it('expands cloned Training Calendar scroll regions for complete image capture', () => {
    expect(inlineCode).toContain('onclone: clonedDocument =>');
    expect(inlineCode).toContain("querySelectorAll('[role=\"region\"]')");
    expect(inlineCode).toContain('region.style.overflow = \'visible\'');
  });

  it('wires the Workout Time tab and its dashboard renderer', () => {
    expect(html).toContain('id="vizTabWorkoutTime"');
    expect(html).toContain('id="vizPanelWorkoutTime"');
    expect(html).toContain("onclick=\"setVisualizationTab('workoutTime')\"");
    expect(html).toContain('<script src="./src/workout-time-utils.js"></script>');
    expect(inlineCode).toContain("nextTab === 'workoutTime'");
    expect(inlineCode).toContain('renderWorkoutTimeChart();');
    expect(html).toContain('id="workoutTimeGranularityBtnDay"');
    expect(html).toContain('id="workoutTimeGranularityBtnWeek"');
    expect(html).toContain('id="workoutTimeGranularityBtnMonth"');
    expect(html).toContain('id="workoutTimeGranularityBtnYear"');
    expect(inlineCode).toContain('selectedWorkoutTimeGranularity');
    expect(inlineCode).toContain('selectedWorkoutTimeSport');
    expect(inlineCode).toContain('getWorkoutTimeDateBounds');
  });

  it('registers every branded visualization Share/Export button with an export capture target', () => {
    const exportCode = fs.readFileSync(path.join(__dirname, '../src/dashboard-export.js'), 'utf-8');
    const expectedTabs = [
      'totalDistance', 'paceMetrics', 'equipment', 'equipmentTimeline', 'heatmap',
      'distributions', 'workoutTime', 'trainingCalendar', 'wordcloud', 'pieCharts', 'lifetimeStatistics'
    ];

    expectedTabs.forEach(tabName => {
      expect(html.includes(`exportVisualizationTab('${tabName}')`)).toBe(true);
      expect(Boolean(exportCode.match(new RegExp(`${tabName}:\\s*'[^']+'`)))).toBe(true);
    });
    expect(exportCode).toContain("lifetimeStatistics: isEmptyStateHidden('lifetimeStatisticsEmptyState')");
    expect(exportCode).toContain("lifetimeStatistics: 'lifetimeStatisticsExportArea'");
    expect(exportCode).toContain("tabName === 'lifetimeStatistics' ? 'lifetime-kpis' : undefined");
    expect(html).toContain('id="lifetimeStatisticsExportArea"');
    expect(html).toContain('id="wordcloudCanvas"');
  });

  it('keeps visualization export buttons content-sized across stacked headers', () => {
    const exportButtons = [...html.matchAll(/<button\b(?=[^>]*class="[^"]*\bviz-export-button\b[^"]*")([^>]*)>/g)];

    expect(exportButtons).toHaveLength(require('../src/tab-navigation').TAB_ORDER.length);
    expect(exportButtons.every(([, attributes]) => /\bclass="[^"]*\bviz-export-button\b[^"]*"/.test(attributes))).toBe(true);
    expect(html).toContain('id="mediaGalleryExportButton" type="button" onclick="window.mediaGalleryDashboard?.createCollage?.()"');
    expect(html).toMatch(/\.viz-export-button\s*\{[^}]*width:\s*fit-content;[^}]*max-width:\s*100%;[^}]*flex-shrink:\s*0;/s);
  });

  it('provides accessible media filters and a live status for the gallery', () => {
    expect(html).toContain('aria-label="Filter media by year"');
    expect(html).toContain('aria-label="Filter media by sport"');
    expect(html).not.toContain('id="mediaGalleryActivityFilter"');
    expect(html).not.toContain('aria-label="Filter media by activity"');
    expect(html).not.toContain('id="mediaGalleryIncludeRoutes"');
    expect(html).not.toContain('Include visible routes in export');
    expect(html).toContain('id="mediaGalleryLoadMore"');
    expect(html).toContain('id="mediaGalleryStatus" role="status" aria-live="polite"');
  });

  it('starts the Wordcloud slider at 50 while retaining its 10–100 range', () => {
    expect(html).toMatch(/id="wordcloudCountSlider"[^>]*min="10"[^>]*max="100"[^>]*value="50"/);
    expect(html).toMatch(/id="wordcloudCountValue"[^>]*>50 words<\/output>/);
  });

  it('keeps one import headline and one black detail status box', () => {
    expect((html.match(/<h2 class="font-semibold text-lg">Importing Training Data<\/h2>/g) || []).length).toBe(1);
    expect(html).toContain('id="importProgressDetail"');
    expect(html).toContain('bg-slate-950 border border-slate-800 rounded-lg');
    expect(html).toContain('id="importProgressStage"');
    expect(inlineCode).toContain('stageEl.textContent = stage');
  });

  it('offers both import sources, multi-ZIP TrainingPeaks selection, export instructions, and precise privacy copy', () => {
    const trainingPeaksGuide = fs.readFileSync(path.join(__dirname, '../docs/trainingpeaks-export-how-to.html'), 'utf8');

    expect(html).toContain('id="stravaIngestBtn"');
    expect(html).toContain('id="trainingPeaksIngestBtn"');
    expect(html).toMatch(/id="trainingPeaksIngestBtn"[\s\S]*?<svg class="h-5 w-5 shrink-0"[\s\S]*?<span>TrainingPeaks<\/span>/);
    expect(html).toContain('onclick="handleTrainingPeaksIngest()"');
    expect(dashboardImportSource).toContain('input.multiple = true');
    expect(dashboardImportSource).toContain('Array.from(event.target.files || [])');
    expect(html).toContain('./docs/trainingpeaks-export-how-to.html');
    expect(html).toContain('are not uploaded or stored by TriAnalytica');
    expect(html).toContain('still makes network requests for libraries, public sample data and its analysis counter');
    expect(html).toMatch(/id="sampleDataBtn"[\s\S]*?onclick="handleSampleDataIngest\(\)"[\s\S]*?<span>Use exemplary data<\/span>/);
    expect(trainingPeaksGuide).toContain('204985370-Data-Export');
    expect(trainingPeaksGuide).toContain('12 months or less');
    expect(trainingPeaksGuide).toContain('Workout Files');
    expect(trainingPeaksGuide).toContain('Workout Summary');
    expect(trainingPeaksGuide).toContain('select all of the ZIP archives together');
    expect(trainingPeaksGuide).not.toContain('No internet transmission');
  });

  it('offers Garmin ZIP import and export instructions', () => {
    const garminGuide = fs.readFileSync(path.join(__dirname, '../docs/garmin-export-how-to.html'), 'utf8');

    expect(html).toMatch(/id="garminIngestBtn"[^>]*onclick="handleGarminIngest\(\)"/);
    expect(html).not.toMatch(/id="garminIngestBtn"[^>]*\bdisabled\b/);
    expect(html).toContain('id="garminImportStatus"');
    expect(html).not.toContain('Coming soon');
    expect(html).toContain('./docs/garmin-export-how-to.html');
    expect(garminGuide).toContain('https://www.garmin.com/de-DE/account/datamanagement/');
    expect(garminGuide).toContain('Request Data Export');
    expect(garminGuide).toContain('up to 30 days');
    expect(garminGuide).toContain('DI-Connect-Fitness-Uploaded-Files');
    expect(garminGuide).not.toContain('cannot yet import this export');
  });

  it('groups equally sized source buttons under one import heading and uses the Garmin logo', () => {
    expect(html).toContain('>Import from</h2>');
    ['stravaIngestBtn', 'trainingPeaksIngestBtn', 'appleHealthIngestBtn', 'garminIngestBtn'].forEach(id => {
      const button = html.match(new RegExp(`<button\\s[^>]*id="${id}"[^>]*>`));
      expect(button).not.toBeNull();
      expect(button[0]).toContain('h-12 w-full');
    });
    expect(html).toContain('simple-icons@13.13.0/icons/garmin.svg" alt="Garmin"');
    expect(html).toContain('flex h-6 w-[72px] items-center justify-center overflow-hidden');
    expect(html).toContain('alt="Garmin" class="h-auto w-full max-w-none shrink-0 invert"');
    expect(html).toContain('id="garminImportStatus" role="status" aria-live="polite" class="sr-only"');
    expect(html).not.toContain('id="heartRateImportNote"');
    expect(html).not.toContain('Heart-rate extrema:');
  });

  it('places the factual import stage above the progress bar', () => {
    const statusIndex = html.indexOf('id="importProgressStage"');
    const progressBarIndex = html.indexOf('id="importProgressBar"');
    expect(statusIndex).toBeGreaterThan(-1);
    expect(statusIndex).toBeLessThan(progressBarIndex);
    expect(inlineCode).toContain('stageEl.textContent = stage');
  });

  it('uses a calm message interval and keeps message rotation independent of progress updates', () => {
    expect(dashboardImportSource).toContain('IMPORT_EXPERIENCE_ROTATION_INTERVAL');
    expect(dashboardImportSource).toMatch(/IMPORT_EXPERIENCE_ROTATION_INTERVAL\s*=\s*(7000|8000|9000|10000)/);
    expect(dashboardImportSource).not.toContain('}, 5000);');
    expect(dashboardImportSource).toContain('startImportExperienceRotation');
    expect(dashboardImportSource).toContain('stopImportExperienceRotation');
  });

  it('keeps reduced-motion and live announcement behavior on the import message presentation', () => {
    expect(html).toMatch(/@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*#importProgressPreview/);
    expect(html).toMatch(/id="importProgressMessage"[^>]*aria-live="polite"/);
    expect(html).toMatch(/id="importExperienceIllustration"[^>]*aria-hidden="true"/);
  });

  it('renders a distinct activity-average power section for Bike PBs', () => {
    expect(inlineCode).not.toContain('Activity-average power progression (W)');
    expect(inlineCode).not.toContain('createActivityAveragePowerRecords(activities)');
  });

  it('defines the dedicated Watt section and available-only profile contract', () => {
    expect(html).toContain('id="pbBikePowerHeading"');
    expect(html).toContain('id="pbBikePowerContainer"');
    expect(inlineCode).toContain("heading.classList.add('hidden')");
    expect(inlineCode).toContain('buildAllTimePowerProfile');
    expect(inlineCode).toContain('Duration');
    expect(inlineCode).toContain('Power (W)');
    expect(inlineCode).toContain('limited-profile');
  });

  it('renders the all-time power detail chart from duration categories, not activity dates', () => {
    expect(inlineCode).toContain("xAxisMode: 'duration-category'");
    expect(inlineCode).toContain('record.durationSeconds');
    expect(inlineCode).toContain('record.durationLabel');
    expect(inlineCode).toContain('model.xAxisMode === \'duration-category\'');
    expect(inlineCode).toContain('new Map(records.map((record, index) => [record.durationSeconds, index]))');
    expect(inlineCode).toContain('durationLabel');
    expect(inlineCode).toContain("label.textContent = timeTicks.showMonth");
    expect(inlineCode).toContain("records: profilePoints.map(point => ({ durationSeconds: point.durationSeconds, durationLabel: point.durationLabel, date: point.date, value: point.watts, title: point.title || 'Activity', record: point.record }))");
    expect(inlineCode).toContain("measurementHit.setAttribute('class', 'profile-measurement-hit-area')");
    expect(inlineCode).toContain("showPowerPbTooltip(e, point.record, 1, 1, color, point.durationLabel)");
    expect(inlineCode).toContain("class: 'profile-measurement-hit-area'");
    expect(inlineCode).toContain("'stroke-width': 24");
    expect(inlineCode).toContain('showDurationProfileTooltip(event, record)');
    expect(inlineCode).not.toContain("svg.setAttribute('preserveAspectRatio', 'none')");
  });

  it('renders the all-time power profile tile with the shared mini-chart style', () => {
    expect(inlineCode).toContain("profileSvg.setAttribute('viewBox', '0 0 ' + VB_W + ' ' + SVG_H)");
    expect(inlineCode).toContain("profileSvg.setAttribute('preserveAspectRatio', 'xMidYMid meet')");
    expect(inlineCode).toContain("profileBlock.className = 'bg-slate-950 border border-slate-800 rounded-xl p-3 space-y-1.5'");
    expect(inlineCode).toContain("profilePoints.length + ' durations'");
    expect(inlineCode).toContain("measurementLine.setAttribute('y2', X_AXIS_Y)");
    expect(inlineCode).toContain("appendYAxisLabel(profileSvg, X_AXIS_Y - 1, '0 W', false)");
    expect(inlineCode).not.toContain('const height = 148;');
    expect(inlineCode).not.toContain("xLabel.textContent = 'Duration'");
    expect(inlineCode).not.toContain("yLabel.textContent = 'Power (W)'");
  });

  it('lays out PB blocks as a strict desktop row grid', () => {
    expect((html.match(/class="pb-row-block /g) || []).length).toBe(3);
    expect(html).toContain('data-pb-col="1"');
    expect(html).toContain('data-pb-col="2"');
    expect(html).toContain('data-pb-col="3"');
    expect(html).toContain('lg:space-y-0 lg:contents');
    expect(html).not.toContain('lg:col-start-3 space-y-2');
    expect(html).not.toContain('lg:col-start-1 space-y-2');
    expect(html).toContain('grid-row: var(--pb-row, 1)');
    expect(html).toContain('pb-grid-item text-xs italic text-slate-600">Not applicable for swimming.');
    expect(inlineCode).toContain('function assignPbGridRows(');
    expect(inlineCode).toContain("'--pb-row'");
    expect(inlineCode).not.toContain('assignPbGridRows(\'pbBikePowerContainer\')');
  });

  it('keeps the mobile PB stacking order and sport labels', () => {
    ['Run', 'Bike', 'Swim'].forEach(sport => {
      expect(html).toMatch(new RegExp('data-pb-mobile-sport="' + sport + '" class="lg:hidden'));
    });
    expect(html).toContain('order-1 lg:order-none lg:contents');
    expect(html).toContain('order-2 lg:order-none lg:contents');
    expect(html).toContain('order-3 lg:order-none lg:contents');
    expect(html).not.toMatch(/class="[^"]*(?<!lg:)\bcontents\b/);
  });

  it('identifies duration-specific power effort details', () => {
    expect(inlineCode).toContain("Source: duration-specific effort");
    expect(inlineCode).toContain("ttPace.textContent = 'Power: ' + Math.round(pb.watts) + ' W'");
  });

  it('wires a hover tooltip and label thinning onto every all-time profile point', () => {
    expect(inlineCode).toContain('window.powerPbUtils.getPowerProfileWattRange(profilePoints)');
    expect(inlineCode).toContain('window.powerPbUtils.markPowerProfileLabelVisibility(profilePoints)');
    expect(inlineCode).toContain("showPowerPbTooltip(e, point.record, 1, 1, color, point.durationLabel)");
    expect(inlineCode).toContain('hit.addEventListener(\'mousemove\', movePbTooltip)');
    expect(inlineCode).toContain('measurementHit.addEventListener(\'mouseleave\'');
    expect(inlineCode).toContain("hit.addEventListener('mouseleave', function(e)");
    expect(inlineCode).toContain('if (point.showLabel) {');
  });

  it('renders duration tiles with the shared timeline chart instead of static text', () => {
    expect(inlineCode).toContain('function renderPowerDurationTileChart(block, allPbs, color)');
    expect(inlineCode).toContain('renderPowerDurationTileChart(block, allPbs, color);');
    expect(inlineCode).not.toContain("<span class=\"text-slate-500\">Current best</span>");
    expect(inlineCode).toContain('appendPbDetailButton(header, {');
    expect(inlineCode).toContain("title: 'Bike power ' + durationDef.label");
  });

  it('has no syntax errors in any inline <script> block', () => {
    // new Function() parses (but does not execute) the body and throws
    // SyntaxError for malformed JavaScript — unmatched braces, stray tokens, etc.
    expect(() => new Function(inlineCode)).not.toThrow();
  });

  it('has no duplicate top-level const declarations inside renderPbChart', () => {
    // Specifically guard against the class of bug where an edit accidentally
    // duplicates the closing block of renderPbChart, creating two `const hasAny`
    // declarations in the same function scope.
    const matches = (inlineCode.match(/\bconst hasAny\b/g) || []);
    expect(matches.length).toBeLessThanOrEqual(1);
  });

  it('renders each PB section heading once across all sport columns', () => {
    const panel = html.match(/<div id="vizPanelPersonalBests"[\s\S]*?<div id="pbEmptyState"/)[0];

    expect((panel.match(/>Distance records</g) || [])).toHaveLength(1);
    expect((panel.match(/>Elevation</g) || [])).toHaveLength(1);
    expect((panel.match(/>Longest</g) || [])).toHaveLength(1);
  });

  it('shares timeline axes and current-best labels across PB tile types', () => {
    expect((inlineCode.match(/function appendTimelineAxes\(svg\)/g) || [])).toHaveLength(1);
    expect((inlineCode.match(/^\s*appendTimelineAxes\(svg\);/gm) || [])).toHaveLength(3);
    expect((inlineCode.match(/function appendCurrentBest\(svg,/g) || [])).toHaveLength(1);
    expect((inlineCode.match(/^\s*appendCurrentBest\(svg,/gm) || [])).toHaveLength(3);
    expect(inlineCode).toContain("appendYAxisLabel(svg, X_AXIS_Y - 1, '0', false)");
    expect(inlineCode).toContain('const firstRecordValue = records[0].value');
    expect(inlineCode).toContain('function renderPowerDurationTileChart(block, allPbs, color)');
  });

  it('uses one opaque sticky sport header without a grid gap below it', () => {
    const panel = html.match(/<div id="vizPanelPersonalBests"[\s\S]*?<div id="pbEmptyState"/)[0];
    expect((panel.match(/lg:sticky/g) || [])).toHaveLength(1);
    expect(panel).toContain('id="pbSportHeaderDesktop" class="hidden lg:sticky');
    expect(panel).toContain('lg:col-span-full lg:-mb-3 lg:grid lg:grid-cols-3');
    expect(panel).toContain('data-pb-mobile-sport="Run"');
    expect(panel).toContain('data-pb-mobile-sport="Bike"');
    expect(panel).toContain('data-pb-mobile-sport="Swim"');
    expect(panel).toContain('order-1 lg:order-none');
    expect(panel).toContain('order-2 lg:order-none');
    expect(panel).toContain('order-3 lg:order-none');
    const mobileSportHeadingCount = (panel.match(/data-pb-mobile-sport="(?:Run|Bike|Swim)" class="(?:hidden )?lg:hidden/g) || []).length;
    expect(mobileSportHeadingCount).toBeGreaterThanOrEqual(10);
    expect(panel).toContain('id="pbBikePowerMobileHeading"');
    expect(inlineCode).toContain("if (mobileHeading) mobileHeading.classList.add('hidden')");
    expect(inlineCode).toContain("if (mobileHeading) mobileHeading.classList.remove('hidden')");
  });

  it('describes Personal Best progression beyond distance on the landing card', () => {
    const card = html.match(/id="previewCard-personalBests"[\s\S]*?<\/button>/)[0];
    expect(card).toMatch(/PB progression across multiple records and metrics/i);
    expect(card).not.toContain('PB progression per distance across all three sports');
  });

  it('provides a per-tile full screen detail overlay', () => {
    expect(html).toContain('id="pbDetailOverlay"');
    expect(html).toContain('role="dialog" aria-modal="true"');
    expect(inlineCode).toContain("icon.setAttribute('data-lucide', 'maximize-2')");
    expect((inlineCode.match(/function appendPbDetailButton\(header,/g) || [])).toHaveLength(1);
    expect((inlineCode.match(/^\s*appendPbDetailButton\((?:header|profileHeader),/gm) || [])).toHaveLength(4);
    expect(inlineCode).toContain("title: 'Bike power all-time profile'");
    expect(inlineCode).toContain('border border-slate-600 bg-slate-900 text-slate-200');
    expect(inlineCode).toMatch(/container\.appendChild\(section\);\s+if \(window\.lucide\) window\.lucide\.createIcons\(\);/);
    expect(inlineCode).toContain('window.lucide.createIcons()');
    expect(inlineCode).toContain("if (event.target.id === 'pbDetailOverlay') closePbDetail()");
  });

  it('provides branded export controls for every visualization', () => {
    const exportButtons = [
      'totalDistance',
      'paceMetrics',
      'personalBests',
      'equipment',
      'equipmentTimeline',
      'heatmap'
    ];
    exportButtons.forEach(tabName => {
      expect(html).toContain(`exportVisualizationTab('${tabName}')`);
    });
    expect((html.match(/Export for Insta \/ Strava/g) || []).length).toBeGreaterThanOrEqual(6);
    expect((html.match(/assets\/Strava_Logo\.svg/g) || []).length).toBeGreaterThanOrEqual(6);
    expect((html.match(/assets\/Instagram_logo_2016\.svg/g) || []).length).toBeGreaterThanOrEqual(6);
    expect(html).toMatch(/assets\/Strava_Logo\.svg[\s\S]*Export for Insta \/ Strava[\s\S]*assets\/Instagram_logo_2016\.svg/);
    expect(html).toContain('id="pbDetailCaptureTarget"');
    expect(inlineCode).toContain("targetElementId: 'pbDetailCaptureTarget'");
    expect(html).toContain("exportVisualizationTab('personalBests')");
    expect(inlineCode).toContain('getExportAssetPaths');
    expect(html).toContain('Export for Insta / Strava');
    expect(html).toContain('class="h-5 w-8 object-contain"');
  });

  it('prepares the selected Media export before opening the shared preview', () => {
    expect(html).toContain('id="mediaGalleryExportButton"');
    expect(html).toMatch(/id="mediaGalleryExportButton"[^>]*onclick="window\.mediaGalleryDashboard\?\.createCollage\?\.\(\)"/);
    expect(html).toContain('aria-label="Export selected media"');
    expect(html).not.toContain('id="mediaGalleryExportButton" type="button" onclick="exportVisualizationTab(\'mediaGallery\')"');
  });

  it('composes export content without filter metadata and supports PB tile targets', () => {
    expect(inlineCode).toContain('function drawExportComposition(captured, target, assets)');
    expect(inlineCode).toContain('getExportFormatConfig(format)');
    expect(inlineCode).toContain('function wrapSocialExportText');
    expect(inlineCode).toContain('presentation.context');
    expect(inlineCode).toContain('canvasHeight - margin - 40');
    expect(inlineCode).toContain('EXPORT_DOMAIN');
    expect(inlineCode).not.toContain('Shareable visualization');
    expect(inlineCode).not.toContain('assets.qrCode');
    const compositionCode = inlineCode.split('function drawExportComposition(captured, target, assets)')[1]
      .split('function drawExportTooltipBody')[0];
    expect(compositionCode).not.toContain('target.filters || []');
    expect(inlineCode).toContain("kind: 'pb-tile'");
    expect(inlineCode).toContain("targetElementId: 'pbDetailCaptureTarget'");
    expect(inlineCode).toContain('availableControls: getAvailableControlContext(tabName)');
    expect(inlineCode).not.toContain('target.availableControls || []');
    expect(inlineCode).toContain('computeContainFit');
    expect(inlineCode).not.toContain('ctx.drawImage(assets.strava');
    expect(inlineCode).not.toContain('ctx.drawImage(assets.instagram');
    expect(inlineCode).not.toContain('targetElementId: tileId');
    expect(inlineCode).toContain('function exportActivePbDetail()');
    expect(inlineCode).toContain("exportVisualizationTarget(target)");
  });

  it('offers accessible Square and Portrait choices in the export preview', () => {
    expect(html).toContain('id="exportFormatSelector" role="group" aria-label="Export image format"');
    expect(html).toContain('id="exportFormatStory" aria-pressed="true" onclick="setExportFormat(\'story\')"');
    expect(html).toContain('id="exportFormatSquare" aria-pressed="false" onclick="setExportFormat(\'square\')"');
    expect(html).toContain('id="exportFormatPortrait" aria-pressed="false" onclick="setExportFormat(\'portrait\')"');
    expect(html).toContain('id="exportHumorEnabled" onchange="setExportHumorEnabled(this.checked)"');
    expect(html).toContain('for="exportHumorEnabled"');
  });

  it('keeps export assets local and does not route generated images through the API', () => {
    expect(inlineCode).toContain('getExportAssetPaths');
    expect(inlineCode).toContain('image.src = path');
    expect(inlineCode).not.toContain('fetch(EXPORT');
    expect(inlineCode).not.toContain('analysisCounterClient.recordAnalysis(dataUrl)');
  });

  it('keeps Bike power processing local to the imported dataset', () => {
    expect(inlineCode).toContain('fitBestEffortsByActivityId');
    expect(inlineCode).not.toContain('powerPbUtils.fetch');
    expect(inlineCode).not.toContain('powerPbUtils.upload');
  });

  it('keeps complete record histories and positions compact labels by direction', () => {
    expect((inlineCode.match(/return pbs;/g) || [])).toHaveLength(2);
    expect(inlineCode).not.toContain('return pbs.slice(0, PB_MAX_RESULTS)');
    expect(inlineCode).toContain("formatDurationHms(best.duration), color, 'right'");
    expect((inlineCode.match(/color, 'left'\)/g) || [])).toHaveLength(2);
    expect(inlineCode).toContain("label.setAttribute('font-weight', '700')");
  });

  it('includes activity titles in collision-protected detail labels', () => {
    expect(inlineCode).toContain('function wrapPbActivityTitle(title, maxCharacters = 24)');
    expect((inlineCode.match(/title: .*\.name \|\| 'Activity'/g) || [])).toHaveLength(4);
    expect(inlineCode).not.toContain("title: String(record.title || record.name || 'Activity')");
    expect(inlineCode).toContain("svg.appendChild(createSvgElement('g'");
    expect(inlineCode).toContain("callout.appendChild(createSvgElement('rect'");
    expect(inlineCode).toContain('const labelLayouts = records.map');
    expect(inlineCode).toContain('labelLayouts.forEach(layout =>');
  });

  it('renders the Distributions chart via distributionUtils and toggles the empty state (US1)', () => {
    expect(inlineCode).toContain('function setDistributionsMetric(');
    expect(inlineCode).toContain('function renderDistributionsChart(');
    expect(inlineCode).toContain('window.distributionUtils.filterActivitiesForDistribution');
    expect(inlineCode).toContain('window.distributionUtils.computeDistributionBuckets');
    expect(inlineCode).toContain("distributionsEmptyState");
    expect(inlineCode).toContain('activityCount === 0');
  });

  it('filters the Distributions chart by sport and time horizon (US2)', () => {
    expect(inlineCode).toContain('function setDistributionsSportFilter(');
    expect(inlineCode).toContain('function setDistributionsDateRange(');
    expect(inlineCode).toContain('selectedDistributionsSportFilter');
    expect(inlineCode).toContain('getDistributionsDateBounds()');
  });

  it('toggles the Distributions chart between histogram and smoothed line (US3)', () => {
    expect(inlineCode).toContain('function setDistributionsDisplayMode(');
    expect(inlineCode).toContain('selectedDistributionsDisplayMode');
    expect(inlineCode).toContain("cubicInterpolationMode: 'monotone'");
  });

  it('excludes average watts for non-Bike activities in processData() (019-distributions-refinements US1)', () => {
    expect(inlineCode).toContain("avgWatts: sportCategory === 'Bike' ? avgWatts : null");
  });

  it('renders one line per sport when All Sports + Line mode are both selected (019-distributions-refinements US2)', () => {
    expect(inlineCode).toContain('groupBucketCountsBySport');
    expect(inlineCode).toContain('showPerSportLines');
    expect(inlineCode).toMatch(/PB_SPORT_COLOR\[sport\]/);
  });

  it('uses the shared formatMetricValue helper for bucket labels instead of ad-hoc per-metric formatters (019-distributions-refinements US3)', () => {
    expect(inlineCode).not.toMatch(/formatValue:\s*v\s*=>/);
    expect(inlineCode).toContain('metricKey: selectedDistributionsMetric');
  });

  it('renders overflow buckets using an Infinity-safe x-value in both combined and per-sport line datasets (019-distributions-refinements US4)', () => {
    expect(inlineCode).toContain('getBucketLineX');
    expect(inlineCode).toContain('bucket.isOverflow ? bucket.rangeStart');
  });

  it('defaults the Distributions tab to All Sports + Line mode on first render (020-distributions-visual-polish US1)', () => {
    expect(inlineCode).toContain("let selectedDistributionsSportFilter = 'All';");
    expect(inlineCode).toContain("let selectedDistributionsDisplayMode = 'line';");
  });

  it('applies the selected distribution palette to bars and line points while keeping per-sport stroke colors (026-distributions-labels-colors US3)', () => {
    expect(inlineCode).toContain('window.distributionUtils.getDistributionColor');
    expect(inlineCode).toContain('selectedDistributionsColorScheme');
    expect(inlineCode).toContain('bucketColors');
    expect(inlineCode).toContain('PB_SPORT_COLOR[sport]');
  });

  it('exposes the two distribution color schemes and keeps fire as the default (026-distributions-labels-colors US3)', () => {
    expect(inlineCode).toContain("let selectedDistributionsColorScheme = 'fire';");
    expect(inlineCode).toContain('function setDistributionsColorScheme(');
    expect(html).toContain('id="distributionsColorScheme"');
    expect(html).toContain('value="fire" selected>On fire</option>');
    expect(html).toContain('value="monochrome-blue">Monochrome blue</option>');
  });

  it('exposes the four heatmap color schemes with Blue to Red selected by default', () => {
    const selector = html.match(/<select id="heatmapColorScheme"[\s\S]*?<\/select>/)?.[0] || '';
    expect(selector).toContain('<option value="blue-red" selected>Blue to Red</option>');
    expect(selector).toContain('<option value="yellow-red">Yellow to Red</option>');
    expect(selector).toContain('<option value="blue">Blue</option>');
    expect(selector).toContain('<option value="black-fire">Black + Fire</option>');
    expect((selector.match(/<option\b/g) || [])).toHaveLength(4);
    expect(html).toContain('data-filter-label="Color scheme"');
    expect(inlineCode).toContain('getHeatmapKeyboardAdapter');
    expect(selector).toContain('onchange="setHeatmapColorScheme(this.value)"');
  });

  it('uses filled circular markers and explicit metric axis units (026-distributions-labels-colors US1)', () => {
    expect(inlineCode).toContain('usePointStyle: true');
    expect(inlineCode).toContain("pointStyle: 'circle'");
    expect(inlineCode).toContain("length: 'Length (km)'");
    expect(inlineCode).toContain("elevation: 'Elevation gain (m)'");
    expect(inlineCode).toContain("power: 'Power (W)'");
    expect(inlineCode).toContain("'Pace (km/h)'");
  });

  it('shows N/A for All Sports histograms before rendering data (026-distributions-labels-colors US2)', () => {
    expect(inlineCode).toContain("selectedDistributionsSportFilter === 'All' && selectedDistributionsDisplayMode === 'histogram'");
    expect(inlineCode).toContain("N/A: Histogram is not available for All Sports.");
    expect(inlineCode).toContain('function showDistributionsEmptyState(');
    expect(inlineCode).toContain('distributionsChartInstance.destroy()');
  });

  it('uses boundary ticks, hides line points, and applies line/fill colors for distribution cleanup (027-distribution-chart-cleanup)', () => {
    expect(inlineCode).toContain('getHistogramBoundaryTicks');
    expect(inlineCode).toContain('pointRadius: 0');
    expect(inlineCode).toContain('pointHoverRadius: 0');
    expect(inlineCode).toContain('borderColor:');
    expect(inlineCode).toContain('backgroundColor:');
  });

  it('uses one km/h axis title and flat monochrome histogram color (027-distribution-chart-cleanup)', () => {
    expect(inlineCode).toContain("'Pace (km/h)'");
    expect(inlineCode).not.toContain("'Pace (mixed units)'");
    expect(inlineCode).toContain("selectedDistributionsColorScheme === 'monochrome-blue'");
  });

  it('maps Histogram category positions to metric boundary labels (028-distribution-axis-units)', () => {
    expect(inlineCode).toContain('getHistogramBoundaryTicks([bucket]');
    expect(inlineCode).toContain('bucketLabels[Number(value)]');
    expect(inlineCode).not.toContain('callback: value => selectedDistributionsDisplayMode === \'line\' ? getBucketLabelForX(Number(value)) : value');
  });

  it('keeps Histogram N/A cleanup and metric axis titles while rebuilding ticks (028-distribution-axis-units)', () => {
    expect(inlineCode).toContain('showDistributionsEmptyState(');
    expect(inlineCode).toContain("length: 'Length (km)'");
    expect(inlineCode).toContain("elevation: 'Elevation gain (m)'");
    expect(inlineCode).toContain("power: 'Power (W)'");
  });

  it('shows the Pace unit once on the axis title per sport and uses km/h for All Sports (027-distribution-chart-cleanup)', () => {
    expect(inlineCode).toContain("PACE_UNIT_BY_SPORT = { Run: 'min/km', Swim: 'min/100m', Bike: 'km/h' }");
    expect(inlineCode).toContain('axisTitleText');
  });

  it('enables the Pace underflow bucket and reverses the axis only for single-sport Run/Swim Pace views (020-distributions-visual-polish US5)', () => {
    expect(inlineCode).toContain("enableUnderflow: selectedDistributionsMetric === 'pace'");
    expect(inlineCode).toMatch(/shouldReverseAxis = selectedDistributionsMetric === 'pace' &&/);
    expect(inlineCode).toContain('reverse: shouldReverseAxis');
  });

  it('shows an N/A indicator for Elevation gain + Swim and excludes Swim from per-sport Elevation lines (020-distributions-visual-polish US6)', () => {
    expect(inlineCode).toContain("selectedDistributionsMetric === 'elevation' && selectedDistributionsSportFilter === 'Swim'");
    expect(inlineCode).toContain('Elevation gain is not applicable to Swim activities.');
    expect(inlineCode).toContain('delete perSport.Swim;');
  });
});
