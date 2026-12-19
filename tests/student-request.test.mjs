import test from 'node:test';
import assert from 'node:assert/strict';
import { requestWeek, requestPlanError, initialRequestTimings, requestTimingsError } from '../src/lib/student-request.mjs';

test('student booking week stays Friday to Thursday and cannot select today or earlier', () => {
    const days = requestWeek('2026-12-22', '2026-12-20');
    assert.equal(days[0].date, '2026-12-18');
    assert.equal(days[6].date, '2026-12-24');
    assert.deepEqual(days.filter(day => day.available).map(day => day.date), ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24']);
    assert.equal(requestWeek('2026-02-30', '2026-12-20').length, 0);
});

test('booking review rejects stale selections after midnight, duplicate dates and intervals spanning weeks', () => {
    assert.equal(requestPlanError(['2026-12-21', '2026-12-24'], '2026-12-20'), '');
    assert.ok(requestPlanError(['2026-12-21'], '2026-12-21'));
    assert.ok(requestPlanError(['2026-12-21', '2026-12-21'], '2026-12-20'));
    assert.ok(requestPlanError(['2026-12-21', '2026-12-28'], '2026-12-20'));
    assert.ok(requestPlanError([], '2026-12-20'));
});

test('timing editor preserves existing object/array relations and defaults only unsaved days', () => {
    const rows = initialRequestTimings([
        { id: 'a', date: '2026-12-21', ride_request_timings: { go_time: '08:30:45', return_time: '16:15:00' } },
        { id: 'b', date: '2026-12-22', ride_request_timings: [{ go_time: '09:00:00', return_time: '17:00:00' }] },
        { id: 'c', date: '2026-12-23', ride_request_timings: null },
    ]);
    assert.deepEqual(rows.map(row => [row.go_time, row.return_time]), [['08:30:45', '16:15:00'], ['09:00:00', '17:00:00'], ['07:00', '14:00']]);
    assert.equal(requestTimingsError(rows), '');
    assert.ok(requestTimingsError([{ go_time: '', return_time: '14:00' }]));
    assert.ok(requestTimingsError([{ go_time: '24:00', return_time: '14:00' }]));
    assert.ok(requestTimingsError([]));
});
