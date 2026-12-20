import test from 'node:test';
import assert from 'node:assert/strict';
import { upcomingGoRides, filterUpcomingRides, rideDateLabel, rideTimeLabel, rideRangeError, rideHistoryState, rideTypeLabel } from '../src/lib/student-rides.mjs';
import { overviewRide } from '../src/lib/student-overview.mjs';

const clock = { date: '2026-12-20', hour: 17 };
const ride = (id, date, time = '07:00:00', route_type = 'go') => ({ id, date, time, route_type });

test('upcoming list and home share sorting and the Damascus 18:00 cutoff without mutating input', () => {
    const rows = [ride('later', '2026-12-22'), ride('today', '2026-12-20'), ride('return', '2026-12-20', '06:00:00', 'return'), ride('earlier', '2026-12-19'), ride('tomorrow', '2026-12-21')];
    assert.deepEqual(upcomingGoRides(rows, clock).map(row => row.id), ['today', 'tomorrow', 'later']);
    const evening = { ...clock, hour: 18 };
    assert.deepEqual(upcomingGoRides(rows, evening).map(row => row.id), ['tomorrow', 'later']);
    assert.equal(overviewRide(rows, evening).id, upcomingGoRides(rows, evening)[0].id);
    assert.equal(rows[0].id, 'later');
});

test('upcoming periods include today and use 7/30 inclusive calendar days across a year boundary', () => {
    const rows = ['2026-12-29', '2027-01-04', '2027-01-05', '2027-01-27', '2027-01-28'].map((date, index) => ride(String(index), date));
    assert.deepEqual(filterUpcomingRides(rows, 'today', '2026-12-29').map(row => row.id), ['0']);
    assert.deepEqual(filterUpcomingRides(rows, 'week', '2026-12-29').map(row => row.id), ['0', '1']);
    assert.deepEqual(filterUpcomingRides(rows, 'month', '2026-12-29').map(row => row.id), ['0', '1', '2', '3']);
    assert.equal(filterUpcomingRides(rows, 'all', '2026-12-29').length, 5);
});

test('malformed dates/times and return rides cannot produce an invented go schedule', () => {
    const rows = [null, ride('date', '2027-02-30'), ride('time', '2027-03-01', '24:00:00'), ride('return', '2027-03-01', '07:00:00', 'return')];
    assert.deepEqual(upcomingGoRides(rows, clock), []);
});

test('schedule display uses Damascus even when the execution host has another timezone', () => {
    const original = process.env.TZ;
    try {
        process.env.TZ = 'America/Los_Angeles';
        const sample = ride('test', '2026-12-20', '07:30:00');
        const expectedTime = new Intl.DateTimeFormat('ar-SY', { timeZone: 'Asia/Damascus', hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date('2026-12-20T04:30:00Z'));
        assert.equal(rideTimeLabel(sample), expectedTime);
        assert.ok(rideDateLabel(sample.date).includes(new Intl.NumberFormat('ar-SY', { useGrouping: false }).format(2026)));
    } finally { if (original === undefined) delete process.env.TZ; else process.env.TZ = original; }
});

test('history labels describe schedule dates without asserting trip execution', () => {
    assert.equal(rideHistoryState(ride('old', '2026-12-19'), clock.date).value, 'past');
    assert.equal(rideHistoryState(ride('today', '2026-12-20', '00:01:00'), clock.date).value, 'today');
    assert.equal(rideHistoryState(ride('later', '2026-12-21'), clock.date).value, 'future');
    assert.equal(rideHistoryState(ride('broken', '2026-12-20', ''), clock.date).value, 'unknown');
    assert.equal(rideHistoryState(null, clock.date).value, 'unknown');
});

test('history range accepts open bounds and rejects reversed or impossible dates', () => {
    for (const bounds of [['', ''], ['2026-12-20', ''], ['', '2026-12-20'], ['2026-12-20', '2026-12-20']]) assert.equal(rideRangeError(...bounds), '');
    assert.ok(rideRangeError('2026-12-21', '2026-12-20'));
    assert.ok(rideRangeError('2026-02-30', ''));
    assert.ok(rideRangeError('', 'not-a-date'));
});

test('history details keep unknown data distinct from return rides and invalid schedules display safely', () => {
    assert.equal(rideTypeLabel('return'), 'عودة');
    assert.notEqual(rideTypeLabel('legacy'), rideTypeLabel('return'));
    assert.equal(rideDateLabel('infinity'), 'التاريخ غير متاح');
    assert.equal(rideTimeLabel(null), 'الوقت غير متاح');
    assert.equal(rideTimeLabel(ride('broken', '2026-12-20', '24:00:00')), 'الوقت غير متاح');
});
