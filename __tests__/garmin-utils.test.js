const utils = require('../src/garmin-utils');

describe('Garmin summary identity', () => {
  test('canonicalizes object keys but preserves arrays, types and missing values', () => {
    expect(utils.canonical({ second: 2, first: 1 })).toBe(utils.canonical({ first: 1, second: 2 }));
    expect(utils.canonical([1, 2])).not.toBe(utils.canonical([2, 1]));
    expect(utils.canonical({ value: 0 })).not.toBe(utils.canonical({ value: null }));
    expect(utils.canonical({ value: 0 })).not.toBe(utils.canonical({}));
    expect(utils.canonical({ value: undefined })).not.toBe(utils.canonical({ value: null }));
  });

  test('rejects duplicate JSON keys at any depth, including escaped equivalent keys', () => {
    expect(() => utils.parseUniqueJson('{"activityId":1,"activityId":2}')).toThrow(expect.objectContaining({ code: 'INVALID_ARCHIVE' }));
    expect(() => utils.parseUniqueJson('{"nested":{"a":1,"\\u0061":2}}')).toThrow(expect.objectContaining({ code: 'INVALID_ARCHIVE' }));
    expect(utils.parseUniqueJson('{"nested":{"a":1},"another":{"a":2},"text":"a:b"}'))
      .toEqual({ nested: { a: 1 }, another: { a: 2 }, text: 'a:b' });
    expect(() => utils.parseUniqueJson('{"broken":')).toThrow(expect.objectContaining({ code: 'INVALID_ARCHIVE' }));
  });

  test('caps diagnostic categories and hides arbitrary names', () => {
    const report = utils.diagnostics();
    utils.count(report.unsupportedBySport, 'running');
    utils.count(report.unsupportedBySport, 'private filename');
    expect(report.unsupportedBySport.running).toBe(1);
    expect(report.unsupportedBySport.otherUnknown).toBe(1);
    expect(JSON.stringify(report)).not.toContain('private filename');
  });
});