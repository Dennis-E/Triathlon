const utils = require('../src/garmin-utils');
const wordcloud = require('../src/wordcloud-utils');

const base = { activityId: 1, sportType: 'running', activityType: 'running',
  startTimeGmt: Date.UTC(2025, 0, 1, 10), startTimeLocal: Date.UTC(2025, 0, 1, 11),
  duration: 60000, distance: 100000 };

describe('Garmin source names and equipment', () => {
  test('uses a genuine title without treating device identifiers as equipment', () => {
    const activity = utils.normalizeSummary({ ...base, name: 'Morning Tempo', deviceId: 12345 });
    expect(activity).toMatchObject({ name: 'Morning Tempo', equipment: '' });
    expect(wordcloud.getWordFrequencies([activity]).map(item => item.word)).toContain('tempo');
  });

  test('does not turn a missing title into word-cloud content', () => {
    const activity = utils.normalizeSummary(base);
    expect(activity.name).toBe('');
    expect(wordcloud.getWordFrequencies([activity])).toEqual([]);
  });
});