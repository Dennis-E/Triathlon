const {
  getAvailableYears,
  getSportCategory,
  buildCalendarModel,
  buildMultiYearCalendarModel,
  PALETTES,
  EMPTY_DAY_COLOR
} = require('../src/training-calendar-utils');

function activity({ date, sport = 'Run', duration, distance }) {
  return {
    id: `${date}-${sport}`,
    name: `${sport} session`,
    date: new Date(`${date}T12:00:00`),
    sport,
    duration,
    distance
  };
}

describe('training-calendar-utils', () => {
  it('uses unambiguous readable weekday labels that fit a two-column export month', () => {
    const makeElement = () => ({ style: {}, children: [], appendChild(child) { this.children.push(child); }, remove() {} });
    const document = { createElement: makeElement, querySelectorAll: () => [], body: makeElement() };
    const context = { window: { trainingCalendarUtils: require('../src/training-calendar-utils'), exportUtils: require('../src/export-utils') },
      document, fixtureCalendarModel: buildMultiYearCalendarModel([activity({ date: '2025-01-04', duration: 100, distance: 1 })]) };
    const vm = require('vm'); vm.createContext(context);
    vm.runInContext(require('fs').readFileSync(require('path').join(__dirname, '../src/dashboard-training-calendar.js'), 'utf8'), context);
    vm.runInContext('trainingCalendarModel = fixtureCalendarModel;', context);
    const data = context.window.trainingCalendarDashboard.getExportData();
    const page = context.window.trainingCalendarDashboard.createExportPage(data,
      { monthKeys: ['2025-01'], columns: 2, visualization: { width: 888 } }, document);
    const weekdays = page.element.children[0].children[1].children.slice(0, 7);
    expect(weekdays.map(item => item.textContent)).toEqual(['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']);
    expect(weekdays.every(item => item.style.fontSize === '36px')).toBe(true);
    page.release();
  });

  it('exports local calendar days with original per-year intensity and explicit unobserved coverage', () => {
    const model = buildMultiYearCalendarModel([
      activity({ date: '2024-02-29', duration: 100, distance: 1 }),
      activity({ date: '2025-01-04', duration: 10000, distance: 10 })
    ]);
    const context = { window: { trainingCalendarUtils: require('../src/training-calendar-utils') },
      document: { querySelectorAll: () => [] }, fixtureCalendarModel: model };
    const vm = require('vm');
    vm.createContext(context);
    vm.runInContext(require('fs').readFileSync(require('path').join(__dirname, '../src/dashboard-training-calendar.js'), 'utf8'), context);
    vm.runInContext('trainingCalendarModel = fixtureCalendarModel;', context);
    const exported = context.window.trainingCalendarDashboard.getExportData();
    const year = exported.years.find(item => item.year === 2024);
    const day = year.days.find(item => item.dateKey === '2024-02-29');
    const original = model.years.find(item => item.year === 2024).days.find(item => item.dateKey === '2024-02-29');
    expect(day).toMatchObject({ activityCount: 1, metricValue: 100, metricKind: 'duration',
      intensityLevel: original.intensityLevel, coverage: 'observed' });
    expect(day.activities).toBeUndefined();
    expect(year.scale).toMatchObject({ scope: 'year', minValue: 100, maxValue: 100 });
    expect(year.days.find(item => item.dateKey === '2024-03-01').coverage).toBe('unobserved');
    expect(exported.scale.scope).toBe('year');
  });

  const activities = [
    activity({ date: '2025-12-31', sport: 'Run', duration: 1800, distance: 5 }),
    activity({ date: '2026-01-01', sport: 'Bike', duration: 3600, distance: 20 }),
    activity({ date: '2026-01-10', sport: 'Run', duration: 1800, distance: 5 }),
    activity({ date: '2026-01-10', sport: 'Swim', duration: 1200, distance: 2 })
  ];

  it('discovers sorted calendar years and maps unsupported sports to Other', () => {
    expect(getAvailableYears(activities)).toEqual([2025, 2026]);
    expect(getSportCategory('Yoga')).toBe('Other');
    expect(getSportCategory('Run')).toBe('Run');
  });

  it('builds a complete Monday-first calendar with leap-year support', () => {
    const model = buildCalendarModel([], { year: 2024 });
    const SundayStartModel = buildCalendarModel([], { year: 2023 });

    expect(model.days).toHaveLength(366);
    expect(SundayStartModel.weeks[0].days[0]).toBeNull();
    expect(model.weeks.flatMap(week => week.days).filter(Boolean)).toHaveLength(366);
    expect(model.days.every(day => day.intensityLevel === 0)).toBe(true);
  });

  it('groups local dates and aggregates multiple activities on one day', () => {
    const model = buildCalendarModel(activities, { year: 2026 });
    const day = model.days.find(item => item.dateKey === '2026-01-10');

    expect(day.activityCount).toBe(2);
    expect(day.sports).toEqual(['Run', 'Swim']);
    expect(day.durationSeconds).toBe(3000);
    expect(day.distanceKm).toBe(7);
    expect(day.bySport.Run.activityCount).toBe(1);
    expect(day.bySport.Swim.activityCount).toBe(1);
  });

  it('uses duration, then distance, then activity count as daily metric fallback', () => {
    const model = buildCalendarModel([
      activity({ date: '2026-01-01', duration: 100, distance: 10 }),
      activity({ date: '2026-01-02', duration: null, distance: 10 }),
      activity({ date: '2026-01-03', duration: null, distance: null })
    ], { year: 2026 });

    expect(model.days.find(day => day.dateKey === '2026-01-01')).toMatchObject({ metricValue: 100, metricKind: 'duration' });
    expect(model.days.find(day => day.dateKey === '2026-01-02')).toMatchObject({ metricValue: 10, metricKind: 'distance' });
    expect(model.days.find(day => day.dateKey === '2026-01-03')).toMatchObject({ metricValue: 1, metricKind: 'count' });
  });

  it('distinguishes unavailable values, recorded zero and legacy values', () => {
    const model = buildCalendarModel([
      { ...activity({ date: '2026-01-01', duration: 0, distance: 0 }), durationAvailable: false, distanceAvailable: false },
      { ...activity({ date: '2026-01-02', duration: 0, distance: 0 }), durationAvailable: true, distanceAvailable: true },
      activity({ date: '2026-01-03', duration: 0, distance: 0 })
    ], { year: 2026 });
    const unavailable = model.days.find(day => day.dateKey === '2026-01-01');
    const recordedZero = model.days.find(day => day.dateKey === '2026-01-02');
    const legacy = model.days.find(day => day.dateKey === '2026-01-03');
    expect(unavailable).toMatchObject({ durationSeconds: null, distanceKm: null, metricKind: 'count' });
    expect(unavailable.tooltipActivities[0]).toMatchObject({ durationSeconds: null, distanceKm: null });
    expect(recordedZero).toMatchObject({ durationSeconds: 0, distanceKm: 0, metricKind: 'duration' });
    expect(recordedZero.tooltipActivities[0]).toMatchObject({ durationSeconds: 0, distanceKm: 0 });
    expect(legacy).toMatchObject({ durationSeconds: 0, distanceKm: 0, metricKind: 'duration' });
  });

  it('assigns five positive intensity levels and zero to empty days', () => {
    const values = [1, 5, 9, 13, 17];
    const model = buildCalendarModel(values.map((duration, index) => activity({
      date: `2026-01-${String(index + 1).padStart(2, '0')}`,
      duration,
      distance: null
    })), { year: 2026 });
    const levels = values.map((_, index) => model.days[index].intensityLevel);

    expect(levels).toEqual([1, 2, 3, 4, 5]);
    expect(model.days.find(day => day.dateKey === '2026-02-01').intensityLevel).toBe(0);
  });

  it('filters by year and available sport without mutating source sports', () => {
    const source = [
      activity({ date: '2026-01-01', sport: 'Run', duration: 100 }),
      activity({ date: '2026-01-02', sport: 'Yoga', duration: 200 }),
      activity({ date: '2027-01-01', sport: 'Bike', duration: 300 })
    ];
    const model = buildCalendarModel(source, { year: 2026, sport: 'Other' });

    expect(model.activityCount).toBe(1);
    expect(model.availableSports).toEqual(['Other']);
    expect(model.days.find(day => day.dateKey === '2026-01-02').sports).toEqual(['Other']);
    expect(source[1].sport).toBe('Yoga');
  });

  it('returns an explicit empty model for a valid year and filter with no matches', () => {
    const model = buildCalendarModel(activities, { year: 2026, sport: 'Swim' });

    expect(model.activityCount).toBe(1);
    expect(buildCalendarModel(activities, { year: 2027, sport: 'Run' }).activityCount).toBe(0);
    expect(buildCalendarModel(activities, { year: 2027, sport: 'Run' }).days.every(day => day.intensityLevel === 0)).toBe(true);
  });

  it('builds a 10,000-activity model within the documented local budget', () => {
    const largeDataset = Array.from({ length: 10000 }, (_, index) => activity({
      date: `2026-${String((index % 12) + 1).padStart(2, '0')}-${String((index % 28) + 1).padStart(2, '0')}`,
      duration: 1800,
      distance: 5
    }));
    const start = Date.now();
    const model = buildCalendarModel(largeDataset, { year: 2026 });
    const elapsed = Date.now() - start;

    expect(model.activityCount).toBe(10000);
    expect(elapsed).toBeLessThan(2000);
  });

  it('builds every year in the inclusive newest-to-oldest range', () => {
    const model = buildMultiYearCalendarModel([
      activity({ date: '2024-01-01', duration: 100 }),
      activity({ date: '2026-01-01', duration: 100 })
    ]);

    expect(model.years.map(year => year.year)).toEqual([2026, 2025, 2024]);
    expect(model.years[1].activityCount).toBe(0);
    expect(model.years[1].days).toHaveLength(365);
  });

  it('defines the three ordered palettes with a shared subdued empty level', () => {
    expect(Object.keys(PALETTES)).toEqual(['green', 'blue', 'fire']);
    expect(PALETTES.green).toHaveLength(5);
    expect(PALETTES.blue).toHaveLength(5);
    expect(PALETTES.fire).toHaveLength(5);
    expect(PALETTES.fire).toEqual(['#FDE047', '#F59E0B', '#F97316', '#EF4444', '#B91C1C']);
    expect(EMPTY_DAY_COLOR).toBe('#0B1220');
  });

  it('keeps the empty level subtly distinguishable and each palette level separated', () => {
    const luminance = color => {
      const channels = color.match(/[\da-f]{2}/gi).map(channel => parseInt(channel, 16) / 255);
      const linear = channels.map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
      return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
    };
    const contrast = (first, second) => {
      const values = [luminance(first), luminance(second)].sort((a, b) => b - a);
      return (values[0] + 0.05) / (values[1] + 0.05);
    };
    const background = '#020617';

    expect(contrast(EMPTY_DAY_COLOR, background)).toBeGreaterThan(1);
    expect(contrast(EMPTY_DAY_COLOR, background)).toBeLessThanOrEqual(1.2);
    Object.values(PALETTES).forEach(palette => {
      expect(contrast(palette[0], EMPTY_DAY_COLOR)).toBeGreaterThanOrEqual(3);
      expect(new Set(palette).size).toBe(5);
      expect(new Set(palette.map(luminance)).size).toBe(5);
    });
  });

  it('creates display-safe tooltip activity summaries without mutating source data', () => {
    const source = [
      activity({ date: '2026-01-10', sport: 'Run', duration: 1800, distance: 5 }),
      { ...activity({ date: '2026-01-10', sport: 'Yoga', duration: null, distance: 2 }), name: '' }
    ];
    const model = buildCalendarModel(source, { year: 2026 });
    const day = model.days.find(item => item.dateKey === '2026-01-10');

    expect(day.tooltipActivities).toEqual([
      { id: '2026-01-10-Run', name: 'Run session', sport: 'Run', durationSeconds: 1800, distanceKm: 5 },
      { id: '2026-01-10-Yoga', name: 'Activity', sport: 'Other', durationSeconds: null, distanceKm: 2 }
    ]);
    expect(source[1].sport).toBe('Yoga');
  });

  it('defines the shared opaque empty-cell token used by the export view', () => {
    expect(EMPTY_DAY_COLOR).toBe('#0B1220');
  });
});
