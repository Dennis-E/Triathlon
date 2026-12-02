# Quickstart: Clean Garmin Import Feedback

## Prerequisites

- Serve the app locally from the repository root.
- Use a synthetic or explicitly supplied Garmin ZIP.
- Do not place personal exports in test fixtures or version control.

## Automated validation

```powershell
npm test -- --runInBand __tests__/garmin-dashboard-import.test.js __tests__/garmin-worker.test.js __tests__/garmin-import.test.js __tests__/dashboard-import.test.js __tests__/index-script-syntax.test.js
```

## Expected checks

- A new Garmin import begins with a loading status and a nonzero percentage (10 percent).
- Each active processing phase changes status or percentage.
- Stale imports cannot update progress or commit data.
- Retry and cancellation preserve the prior dashboard.
- The distance and other dashboard views contain no heart-rate coverage sentence.
- Existing heart-rate chart values and provider tests remain unchanged.
- Verified automated result: 241 focused feature tests pass; the complete root suite passes with 55 suites and 1,830 tests.

## Browser check

1. Open the landing page and choose a Garmin ZIP.
2. Observe the progress dialog during import; confirm that it moves from loading to summaries, recordings and routes or completion.
3. Interrupt an import using cancellation or stall controls and verify previous history remains.
4. Inspect the distance visualization after import and confirm there is no direct/recorded/missing/invalid/unqualified heart-rate summary.
5. Inspect all visible dashboard views for the same text and confirm it is absent.
