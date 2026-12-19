import test from 'node:test';
import assert from 'node:assert/strict';
import { goCandidates, goFareEstimate } from '../src/lib/go-ride.mjs';

const candidate = (id, university, fare, time) => ({
    student_id: id,
    profiles: { universities: { name: university }, locations: { name: 'Test', fare }, gender: 'male' },
    ride_request_timings: time ? { go_time: time } : null,
});

test('go candidates retain legacy ordering, deduplicate students and prefer recorded times', () => {
    const original = [candidate('b', 'B', 20), candidate('a', 'A', 10), candidate('a', 'A', 10, '08:30')];
    const snapshot = structuredClone(original);
    const result = goCandidates(original);
    assert.deepEqual(result.map(row => row.student_id), ['a', 'b']);
    assert.equal(result[0].ride_request_timings.go_time, '08:30');
    assert.deepEqual(original, snapshot, 'Do not reorder API data in place');
});

test('fare preview includes every selected student even if filters hide them, once per week', () => {
    const students = [candidate('a', 'A', '10'), candidate('b', 'B', 20), candidate('c', 'C', 500)];
    assert.equal(goFareEstimate(students, ['a', 'b'], 3), 90);
    assert.equal(goFareEstimate(students, ['a', 'a'], 2), 20);
    assert.equal(goFareEstimate(students, [], 4), 0);
});

test('missing or invalid fare is not presented as a zero-cost trip', () => {
    for (const fare of [null, undefined, -1, 'NaN', 'Infinity']) {
        assert.equal(goFareEstimate([candidate('a', 'A', fare)], ['a'], 1), null);
    }
    assert.equal(goFareEstimate([candidate('a', 'A', 0)], ['a'], 1), 0);
    assert.deepEqual(goCandidates([{ student_id: 'a' }]), [{ student_id: 'a' }]);
});
