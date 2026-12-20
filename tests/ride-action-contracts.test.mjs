import test from 'node:test';
import assert from 'node:assert/strict';
import { executeAction } from '../src/lib/server/actions.mjs';

const actor = { id: 'fb17df96-81ef-4b10-80d4-99521abf3e62', role: 'admin' };
const student = '00000000-0000-4000-8000-000000000002';
const ride = '00000000-0000-4000-8000-000000000020';
const target = '00000000-0000-4000-8000-000000000021';
const key = '00000000-0000-4000-8000-000000000100';
// Read-only preflight is allowed; SQL RPC remains the only write boundary.
function from(table) {
    assert.ok(['rides', 'ride_university_stops'].includes(table));
    return { select() { return this; }, eq() { return this; }, limit() { return Promise.resolve({ data: table === 'rides' ? [{ route_type: 'go' }] : [], error: null }); } };
}

// These test the real server service's transport/authorization contract.
// SQL arithmetic and rollback are covered separately by the PostgreSQL suite.
for (const [label, action, payload] of [
    ['add without debit', 'add-student', { ride_id: ride, student_id: student, charge: false }],
    ['add with debit', 'add-student', { ride_id: ride, student_id: student, charge: true }],
    ['remove without refund', 'remove-student', { ride_id: ride, student_id: student, refund: false }],
    ['remove with refund', 'remove-student', { ride_id: ride, student_id: student, refund: true }],
    ['transfer', 'transfer-student', { ride_id: ride, student_id: student, to_ride_id: target }],
    ['edit', 'update-ride', { ride_id: ride, time: '08:45', bus_id: target }],
    ['delete empty trip', 'delete-ride', { ride_id: ride }],
    ['weekly go', 'create-go', { date: '2030-01-22', time: '07:30', bus_id: target, students: [student], repeat: 2 }],
    ['return', 'create-return', { date: '2030-01-22', time: '14:00', bus_id: target, students: [student] }],
]) {
    test(`ride server contract: ${label}`, async () => {
        const calls = [];
        const db = {
            from,
            async rpc(name, args) { calls.push({ name, args }); return { data: { ride_id: ride }, error: null }; },
        };
        const input = structuredClone(payload);
        assert.deepEqual(await executeAction(db, actor, { action, payload: input, key }), { data: { ride_id: ride } });
        assert.deepEqual(calls, [{ name: 'uniride_admin_action_v1', args: { p_action: action, p_payload: payload, p_key: key } }]);
        assert.deepEqual(input, payload, 'Preserve explicit charge/refund choice and selected destination');
        calls.length = 0;
        await assert.rejects(executeAction(db, { id: student, role: 'student' }, { action, payload, key }), { status: 403 });
        assert.equal(calls.length, 0);
    });
}

test('ride server failure responses distinguish conflict from unavailable migration', async () => {
    for (const [code, status] of [['P0001', 409], ['23505', 409], ['42883', 503], ['PGRST202', 503]]) {
        const db = { from, async rpc() { return { error: { code, message: 'Test failure' } }; } };
        await assert.rejects(executeAction(db, actor, { action: 'transfer-student', payload: { ride_id: ride, student_id: student, to_ride_id: target }, key }), { status });
    }
});

test('ride action without a valid retry key never reaches the database', async () => {
    const db = { rpc() { assert.fail('Invalid key must not reach SQL'); } };
    for (const invalid of [undefined, '', 'not-a-uuid']) {
        await assert.rejects(executeAction(db, actor, { action: 'add-student', payload: { ride_id: ride, student_id: student }, key: invalid }), { status: 400 });
    }
});
