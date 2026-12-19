import test from 'node:test';
import assert from 'node:assert/strict';
import { overviewClock, overviewRide, overviewBalance } from '../src/lib/student-overview.mjs';

test('student overview uses Damascus day at midnight and a 30-day inclusive request interval', () => {
    assert.deepEqual(overviewClock(new Date('2026-12-20T21:15:00Z')), { date: '2026-12-21', start: '2026-11-22', hour: 0 });
});

test('student overview preserves today until 18:00, ignores returns and sorts next go assignments', () => {
    const rides = [
        { id: 'later', date: '2026-12-22', time: '09:00:00', route_type: 'go' },
        { id: 'today', date: '2026-12-21', time: '07:00:00', route_type: 'go' },
        { id: 'return', date: '2026-12-21', time: '06:00:00', route_type: 'return' },
        { id: 'invalid', date: '2026-12-21', time: '24:00:00', route_type: 'go' },
        { id: 'tomorrow', date: '2026-12-22', time: '07:00:00', route_type: 'go' },
    ];
    assert.equal(overviewRide(rides, { date: '2026-12-21', hour: 17 }).id, 'today');
    assert.equal(overviewRide(rides, { date: '2026-12-21', hour: 18 }).id, 'tomorrow');
    assert.equal(overviewRide(rides, { date: '2026-12-23', hour: 10 }), null);
    assert.equal(rides[0].id, 'later');
});

test('student overview never turns a missing or invalid balance into zero', () => {
    assert.deepEqual(overviewBalance(null), { state: 'missing', amount: null });
    for (const balance of [null, '', ' ', 'NaN', 'Infinity']) assert.equal(overviewBalance({ balance }).state, 'invalid');
    assert.deepEqual(overviewBalance({ balance: '0' }), { state: 'ready', amount: 0 });
    assert.deepEqual(overviewBalance({ balance: '-10.5' }), { state: 'ready', amount: -10.5 });
});
