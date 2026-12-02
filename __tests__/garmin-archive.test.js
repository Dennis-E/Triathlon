const zip = require('@zip.js/zip.js/index-native.js');
const importer = require('../src/garmin-importer');

const entry = (filename, size = 1, extra = {}) => ({
  filename, uncompressedSize: size, compressedSize: size, directory: false, ...extra
});

describe('Garmin archive safety', () => {
  test('exposes the required bounded archive limits', () => {
    expect(importer.LIMITS).toMatchObject({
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
  });

  test.each(['../escape.json', '/absolute.json', 'C:/absolute.json', 'folder/../escape.json', 'a\0b'])
  ('rejects unsafe archive path %s', filename => {
    expect(() => importer.validateEntries([entry(filename)], importer.createBudget(), 0))
      .toThrow(expect.objectContaining({ code: 'INVALID_ARCHIVE' }));
  });

  test('rejects duplicate normalized paths and excessive nesting', () => {
    expect(() => importer.validateEntries([entry('a/b.json'), entry('a/./b.json')], importer.createBudget(), 0))
      .toThrow(expect.objectContaining({ code: 'INVALID_ARCHIVE' }));
    expect(() => importer.validateEntries([entry('inner.zip')], importer.createBudget(), 2))
      .toThrow(expect.objectContaining({ code: 'INVALID_ARCHIVE' }));
  });

  test('enforces combined entry and actual expanded byte limits inclusively', () => {
    const budget = importer.createBudget({ entries: 2, totalBytes: 4 });
    importer.validateEntries([entry('outer.zip')], budget, 0);
    importer.validateEntries([entry('activity.fit')], budget, 1);
    importer.addExpandedBytes(budget, 3);
    importer.addExpandedBytes(budget, 1);
    expect(() => importer.addExpandedBytes(budget, 1)).toThrow(expect.objectContaining({ code: 'RESOURCE_LIMIT' }));
    expect(() => importer.validateEntries([entry('extra.fit')], budget, 1)).toThrow(expect.objectContaining({ code: 'RESOURCE_LIMIT' }));
  });

  test('rejects declared expanded sizes exceeding the global budget before extraction', () => {
    const budget = importer.createBudget({ totalBytes: 4 });
    importer.validateEntries([entry('one.json', 2)], budget, 0);
    importer.validateEntries([entry('two.fit', 2)], budget, 1);
    expect(() => importer.validateEntries([entry('three.fit', 1)], budget, 1))
      .toThrow(expect.objectContaining({ code: 'RESOURCE_LIMIT' }));
  });

  test.each([
    ['nestedBytes', 'DI_CONNECT/DI-Connect-Uploaded-Files/workouts.zip'],
    ['jsonBytes', 'DI_CONNECT/DI-Connect-Fitness/summarizedActivities.json']
  ])('enforces declared %s limits inclusively', (key, filename) => {
    for (const size of [3, 4]) {
      expect(() => importer.validateEntries([entry(filename, size)], importer.createBudget({ [key]: 4 }), 0)).not.toThrow();
    }
    expect(() => importer.validateEntries([entry(filename, 5)], importer.createBudget({ [key]: 4 }), 0))
      .toThrow(expect.objectContaining({ code: 'RESOURCE_LIMIT' }));
  });

  test('reads ZIP64 directory metadata and enforces combined metadata limits', async () => {
    const bytes = new Uint8Array(98);
    const view = new DataView(bytes.buffer);
    view.setUint32(0, 0x06064b50, true);
    view.setBigUint64(32, 1n, true);
    view.setBigUint64(40, 4n, true);
    view.setUint32(56, 0x07064b50, true);
    view.setBigUint64(64, 0n, true);
    view.setUint32(76, 0x06054b50, true);
    view.setUint16(86, 0xffff, true);
    view.setUint32(88, 0xffffffff, true);
    const file = new Blob([bytes]);
    for (const directoryBytes of [4, 5]) {
      await expect(importer.checkDirectory(file, importer.createBudget({ directoryBytes }))).resolves.toBeUndefined();
    }
    await expect(importer.checkDirectory(file, importer.createBudget({ directoryBytes: 3 })))
      .rejects.toMatchObject({ code: 'RESOURCE_LIMIT' });
  });

  test('rejects a damaged main archive with a safe error', async () => {
    const file = new Blob([new Uint8Array([0, 1, 2, 3])]);
    await expect(importer.inspectArchive(file, { zip })).rejects.toMatchObject({ code: 'INVALID_ARCHIVE' });
  });

  test('reads a synthetic valid archive without extracting personal data', async () => {
    const writer = new zip.ZipWriter(new zip.BlobWriter());
    await writer.add('DI_CONNECT/DI-Connect-Fitness/summaries.json', new zip.TextReader('{}'));
    const file = await writer.close();
    const result = await importer.inspectArchive(file, { zip });
    expect(result.entries).toHaveLength(1);
    expect(result.entries[0].filename).toContain('DI-Connect-Fitness');
  });

  test('enforces outer archive size limits inclusively', async () => {
    const writer = new zip.ZipWriter(new zip.BlobWriter());
    await writer.add('entry.txt', new zip.TextReader('synthetic'));
    const file = await writer.close();
    await expect(importer.inspectArchive(file, { zip, limits: { fileBytes: file.size - 1 } }))
      .rejects.toMatchObject({ code: 'RESOURCE_LIMIT' });
    for (const fileBytes of [file.size, file.size + 1]) {
      await expect(importer.inspectArchive(file, { zip, limits: { fileBytes } })).resolves.toBeTruthy();
    }
  });
});