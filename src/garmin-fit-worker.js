'use strict';

importScripts('./zip-importer.js');

let garminFitParserPromise = null;

async function getGarminFitParser() {
  if (!garminFitParserPromise) garminFitParserPromise = import('https://esm.sh/fit-file-parser@1.10.0');
  const parserModule = await garminFitParserPromise;
  return parserModule.default;
}

self.onmessage = async event => {
  const { type, id, bytes } = event.data || {};
  if (type !== 'parse' || !Number.isSafeInteger(id) || !(bytes instanceof ArrayBuffer)) return;
  try {
    const content = new Uint8Array(bytes);
    if (content.length < 14 || ![12, 14].includes(content[0]) ||
        String.fromCharCode(...content.subarray(8, 12)) !== '.FIT' ||
        new DataView(bytes).getUint32(4, true) + content[0] + 2 !== content.length) throw new Error('INVALID_ARCHIVE');
    let Parser;
    try { Parser = await getGarminFitParser(); }
    catch (error) { self.postMessage({ id, error: 'DEPENDENCY_LOAD_FAILED' }); return; }
    if (typeof Parser !== 'function') { self.postMessage({ id, error: 'DEPENDENCY_LOAD_FAILED' }); return; }
    const parser = new Parser({ force: false, speedUnit: 'm/s', lengthUnit: 'm', mode: 'list', elapsedRecordField: false });
    let result = null;
    let parseError = null;
    let callbacks = 0;
    parser.parse(bytes, (error, data) => { callbacks += 1; parseError = error; result = data; });
    if (callbacks !== 1 || parseError || !result) throw new Error('INVALID_ARCHIVE');
    const presence = inspectFitHeartRateSummaryPresence(content);
    const complete = Array.isArray(result.records) && Array.isArray(result.sessions) && Array.isArray(presence) && presence.length === result.sessions.length;
    result.heartRateReadEvidence = { readStatus: complete ? 'complete' : 'unknown', lengthValidated: true,
      integrityValidated: true, strictParseCompleted: true, recordsComplete: complete, resourceLimited: false,
      unit: complete ? 'bpm' : null, summaryFieldPresence: presence };
    self.postMessage({ id, result });
  } catch (error) {
    self.postMessage({ id, error: 'INVALID_ARCHIVE' });
  }
};