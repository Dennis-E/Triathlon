const importer = require('../src/garmin-importer');

const startTime = new Date('2025-03-01T10:00:00Z');
const workout = { id: 'garmin-123', sport: 'Bike', startTime, duration: 1800, durationAvailable: true, distance: 25, distanceAvailable: true };
const session = { sport: 'cycling', start_time: startTime, total_timer_time: 1800, total_distance: 25000 };

describe('Garmin FIT ownership matching', () => {
  test('matches only a mutually unique consistent sport, start, duration and distance', () => {
    expect(importer.matchSessions([workout], [session])).toEqual([{ activityIndex: 0, sessionIndex: 0 }]);
    expect(importer.matchSessions([workout], [{ ...session, total_distance: 25002 }])).toEqual([]);
    expect(importer.matchSessions([workout], [{ ...session, sport: 'running' }])).toEqual([]);
    expect(importer.matchSessions([workout], [{ ...session, total_timer_time: null }])).toEqual([]);
  });

  test('rejects collisions on either side rather than choosing an arbitrary match', () => {
    expect(importer.matchSessions([workout], [session, { ...session }])).toEqual([]);
    expect(importer.matchSessions([workout, { ...workout, id: 'garmin-456' }], [session])).toEqual([]);
  });

  test('withholds sessions whose boundaries have ambiguous ownership', () => {
    expect(importer.matchSessions([workout], [{ ...session, ownershipAmbiguous: true }])).toEqual([]);
  });

  test('does not use missing distance or duration as measured zero', () => {
    expect(importer.matchSessions([{ ...workout, distance: 0, distanceAvailable: false }], [{ ...session, total_distance: 0 }])).toEqual([]);
    expect(importer.matchSessions([{ ...workout, duration: 0, durationAvailable: false }], [{ ...session, total_timer_time: 0 }])).toEqual([]);
  });

  test('accepts a verified source reference only when unique and noncontradictory', () => {
    const referenced = { ...session, verifiedActivityId: workout.id, total_distance: undefined };
    expect(importer.matchSessions([workout], [referenced])).toEqual([{ activityIndex: 0, sessionIndex: 0 }]);
    expect(importer.matchSessions([workout], [referenced, { ...referenced }])).toEqual([]);
    expect(importer.matchSessions([workout], [{ ...referenced, sport: 'running' }])).toEqual([]);
  });
});