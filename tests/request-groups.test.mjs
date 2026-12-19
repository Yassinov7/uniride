import test from 'node:test';
import assert from 'node:assert/strict';
import { groupRequests, requestRangeError, requestStatus } from '../src/lib/request-groups.mjs';
import { executeAction } from '../src/lib/server/actions.mjs';

const groupId = '00000000-0000-4000-8000-000000000010';
const studentId = '00000000-0000-4000-8000-000000000002';
const otherStudent = '00000000-0000-4000-8000-000000000003';
const admin = { id: 'admin', role: 'admin' };
const row = (id, status, extra = {}) => ({ id, group_id: groupId, student_id: studentId, status, date: '2026-12-21', created_at: '2026-12-19T10:00:00Z', profiles: { full_name: 'Fictional student' }, ...extra });

test('mixed booking retains each day status and counts only pending days for decisions', () => {
    const records = [row('a', 'assigned', { date: '2026-12-22' }), row('b', 'pending'), row('c', 'approved', { date: '2026-12-23' })];
    const before = structuredClone(records);
    const [group] = groupRequests(records);
    assert.equal(group.status, 'mixed');
    assert.equal(group.pendingCount, 1);
    assert.deepEqual(group.days.map(day => day.status), ['pending', 'assigned', 'approved']);
    assert.equal(group.actionable, true);
    assert.deepEqual(records, before);
});

test('legacy requests stay separate and read only; a shared group ID cannot merge two students', () => {
    const groups = groupRequests([row('old-a', 'pending', { group_id: null }), row('old-b', 'pending', { group_id: null }), row('a', 'pending'), row('b', 'pending', { student_id: otherStudent })]);
    assert.equal(groups.length, 4);
    assert.equal(groups.filter(group => !group.actionable).length, 2);
    assert.equal(new Set(groups.map(group => group.key)).size, 4);
});

test('uniform and unknown states are represented without inventing rejection', () => {
    assert.equal(groupRequests([row('a', 'approved'), row('b', 'approved')])[0].status, 'approved');
    const [group] = groupRequests([row('a', 'legacy-state')]);
    assert.equal(group.pendingCount, 0);
    assert.equal(requestStatus(group.status).label, 'حالة غير معروفة');
});

test('creation-date range validates real dates and the existing 93-day difference', () => {
    for (const [start, end] of [['', '2026-12-19'], ['2026-02-30', '2026-03-02'], ['2026-12-20', '2026-12-19'], ['2026-01-01', '2026-04-05']]) assert.ok(requestRangeError(start, end));
    assert.equal(requestRangeError('2026-01-01', '2026-04-04'), '');
    assert.equal(requestRangeError('2026-12-19', '2026-12-19'), '');
});

function updateDB(records, failure = null) {
    const calls = [];
    return { calls, from(table) {
        assert.equal(table, 'ride_requests');
        const call = { filters: [] }; calls.push(call);
        return {
            update(value) { call.update = value; return this; },
            eq(field, value) { call.filters.push([field, value]); return this; },
            select(fields) { assert.equal(fields, 'id'); return this; },
            then(resolve) {
                if (failure) return resolve({ error: failure });
                const matching = records.filter(record => call.filters.every(([field, value]) => record[field] === value));
                for (const record of matching) Object.assign(record, call.update);
                resolve({ data: matching.map(record => ({ id: record.id })), error: null });
            },
        };
    } };
}

for (const status of ['approved', 'rejected']) test(`server ${status} changes only the selected student's pending days`, async () => {
    const records = [row('pending', 'pending'), row('assigned', 'assigned'), row('approved', 'approved'), row('rejected', 'rejected'), row('other-student', 'pending', { student_id: otherStudent }), row('other-group', 'pending', { group_id: otherStudent })];
    const db = updateDB(records);
    const input = { action: 'request-status', payload: { group_id: groupId, student_id: studentId, status } };
    const result = await executeAction(db, admin, input);
    assert.deepEqual(JSON.parse(JSON.stringify(result)), { data: [{ id: 'pending' }] }, 'Route can serialize the plain result; no nested Response object');
    assert.deepEqual(records.map(record => record.status), [status, 'assigned', 'approved', 'rejected', 'pending', 'pending']);
    assert.deepEqual(db.calls[0].filters, [['group_id', groupId], ['student_id', studentId], ['status', 'pending']]);
    await assert.rejects(executeAction(db, admin, input), { status: 409 }, 'A stale/repeated decision does not rewrite completed days');
});

test('student and invalid decision payloads never reach the database', async () => {
    const db = { from() { assert.fail('Unauthorized or invalid writes must stop before the query'); } };
    const payload = { group_id: groupId, student_id: studentId, status: 'approved' };
    await assert.rejects(executeAction(db, { id: studentId, role: 'student' }, { action: 'request-status', payload }), { status: 403 });
    for (const invalid of [{ ...payload, student_id: '' }, { ...payload, group_id: 'legacy' }, { ...payload, status: 'assigned' }]) {
        await assert.rejects(executeAction(db, admin, { action: 'request-status', payload: invalid }), { status: 400 });
    }
});

test('database refusal cannot be mistaken for a saved booking decision', async () => {
    const records = [row('pending', 'pending')];
    const error = new Error('Fictional RLS/database refusal');
    await assert.rejects(executeAction(updateDB(records, error), admin, { action: 'request-status', payload: { group_id: groupId, student_id: studentId, status: 'approved' } }), /refusal/);
    assert.equal(records[0].status, 'pending');
});
