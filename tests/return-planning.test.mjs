import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { expectedFinish, planMemberStatus, planError, planningAcknowledged } from '../src/lib/return-planning.mjs';
import { readPlanningData } from '../src/lib/server/return-planning-data.mjs';
import { executeAction } from '../src/lib/server/actions.mjs';
import { createMutationRunner } from '../src/lib/mutation-runner.mjs';
import { readApiResponse } from '../src/lib/api-response.mjs';
const id = value => `00000000-0000-4000-8000-${String(value).padStart(12, '0')}`;
const student = { id: id(1), role: 'student' }, admin = { id: id(99), role: 'admin' };
const now = new Date('2026-12-20T10:00:00Z');
function db(tables, cap = 1) {
    const calls = [];
    const field = (item, name) => name.split('.').reduce((value, part) => value?.[part], item);
    return { calls, from(table) {
        calls.push(table); const filters = []; let start = 0, end = Infinity;
        return { select() { return this; }, eq(k, v) { filters.push(row => field(row, k) === v); return this; }, in(k, values) { filters.push(row => values.includes(field(row, k))); return this; }, gte(k, v) { filters.push(row => field(row, k) >= v); return this; }, lte(k, v) { filters.push(row => field(row, k) <= v); return this; }, order() { return this; }, range(a, b) { start = a; end = b; return this; }, then(resolve) { resolve({ data: (tables[table] || []).filter(row => filters.every(filter => filter(row))).slice(start, Math.min(end + 1, start + cap)), error: null }); } };
    } };
}
function fixtures() {
    return {
        profiles: [{ id: student.id, role: 'student', full_name: 'Student A', university_id: id(3), universities: { name: 'University A' } }, { id: id(2), role: 'student', full_name: 'Other student', university_id: id(4), universities: { name: 'Other university' } }],
        ride_requests: [student.id, id(2)].map((sid, i) => ({ id: id(10 + i), student_id: sid, date: '2026-12-21', status: 'approved', created_at: '2026-12-19T10:00Z', ride_request_timings: { return_time: '14:00:00' } })),
        return_preferences: [{ student_id: id(2), service_date: '2026-12-21', expected_finish: '18:00' }],
        return_plans: [{ id: id(5), service_date: '2026-12-21', bus_id: id(6), departure: '14:00', status: 'draft', version: 1, stops: [{ university_id: id(3), eta: '14:30', note: 'gate' }], buses: { name: 'Bus A', capacity: 2 } }],
        return_plan_members: [{ plan_id: id(5), student_id: student.id, service_date: '2026-12-21', expected_finish: '14:00', university_id: id(3), active: true, included: true }, { plan_id: id(5), student_id: id(2), service_date: '2026-12-21', expected_finish: '18:00', university_id: id(4), active: true, included: true }],
        buses: [{ id: id(6), name: 'Bus A', capacity: 2 }], universities: [{ id: id(3), name: 'University A' }],
    };
}
test('expected return time reuses latest eligible saved timing and explicit preference takes priority', () => {
    const requests = [{ id: id(1), status: 'approved', created_at: '2026-12-18', ride_request_timings: { return_time: '13:00' } }, { id: id(2), status: 'assigned', created_at: '2026-12-19', ride_request_timings: [{ return_time: '14:00' }] }, { id: id(3), status: 'rejected', created_at: '2026-12-20', ride_request_timings: { return_time: '18:00' } }];
    assert.equal(expectedFinish(requests), '14:00:00');
    assert.equal(expectedFinish(requests, { expected_finish: '15:30' }), '15:30:00');
    assert.equal(expectedFinish([], null), null);
    assert.equal(expectedFinish(requests, { expected_finish: 'invalid' }), null);
});
test('changes to finish time, university or eligibility require review; confirmation alone is not assignment', () => {
    const member = { university_id: id(3), expected_finish: '14:00' };
    const candidate = { eligible: true, university_id: id(3), expected_finish: '14:00:00', ready: false };
    assert.equal(planMemberStatus(member, candidate), 'expected');
    assert.equal(planMemberStatus(member, { ...candidate, ready: true }), 'ready');
    assert.equal(planMemberStatus(member, { ...candidate, assigned: true }), 'assigned');
    for (const change of [{ expected_finish: '14:00:01' }, { university_id: id(4) }, { eligible: false }]) assert.equal(planMemberStatus(member, { ...candidate, ...change }), 'review');
});
test('planning cannot place campus pickup before expected finish or invent an unlinked campus', () => {
    const students = [{ student_id: student.id, university_id: id(3), eligible: true, expected_finish: '14:30' }];
    assert.ok(planError(students, '14:00', []));
    assert.ok(planError(students, '08:00', []));
    assert.equal(planError(students, '14:00', [{ university_id: id(3), eta: '14:30', note: '' }]), '');
    assert.ok(planError(students, '14:00', [{ university_id: id(4), eta: '14:30', note: '' }]));
    assert.ok(planError([{ ...students[0], expected_finish: null }], '14:00', []));
});
test('student planning read ignores foreign identity/date parameters and reveals only own plans', async () => {
    const result = await readPlanningData(db(fixtures()), student, 'my-return-plans', new URLSearchParams({ student_id: id(2), date: '2099-01-01' }), now);
    assert.equal(result.clock.date, '2026-12-20'); assert.equal(result.maxDate, '2027-01-19');
    assert.equal(result.data.length, 1); assert.equal(result.data[0].expected_finish, '14:00:00');
    assert.equal(result.data[0].plan.pickup, '14:30'); assert.equal(result.data[0].plan.needsReview, false);
    assert.ok(!JSON.stringify(result).includes('Other student')); assert.ok(!('members' in result.data[0].plan));
});
test('student time change flags existing draft for review without changing the saved plan', async () => {
    const tables = fixtures(); tables.return_preferences.push({ student_id: student.id, service_date: '2026-12-21', expected_finish: '15:00' });
    const result = await readPlanningData(db(tables), student, 'my-return-plans', new URLSearchParams(), now);
    assert.equal(result.data[0].plan.needsReview, true); assert.equal(result.data[0].expected_finish, '15:00:00'); assert.equal(tables.return_plans[0].departure, '14:00');
});
test('missing campus ETA stays unknown instead of becoming departure', async () => {
    const tables = fixtures(); tables.return_plans[0].stops = [];
    const result = await readPlanningData(db(tables), student, 'my-return-plans', new URLSearchParams(), now);
    assert.equal(result.data[0].plan.pickup, null); assert.equal(result.data[0].plan.time, '14:00');
});
test('admin planning handles low API caps, reserves buses and separates changed/unconfirmed/confirmed students', async () => {
    const tables = fixtures();
    const result = await readPlanningData(db(tables), admin, 'admin-return-planning', new URLSearchParams({ date: '2026-12-21' }), now);
    assert.equal(result.data.length, 2); assert.equal(result.buses[0].reserved_plan, id(5));
    assert.equal(result.plans[0].members.length, 2); assert.ok(result.plans[0].members.every(member => member.state === 'expected'));
    await assert.rejects(() => readPlanningData({}, student, 'admin-return-planning', new URLSearchParams(), now), { status: 403 });
    await assert.rejects(() => readPlanningData({}, admin, 'admin-return-planning', new URLSearchParams({ date: '2027-01-20' }), now), { status: 400 });
});
test('planning RPC is the only write boundary and rejects roles, identity injection and stale version formats before calling DB', async () => {
    const calls = []; const database = { rpc: async (name, args) => { calls.push({ name, args }); return { data: { saved: true, plan_id: id(5) } }; } };
    const payload = { date: '2026-12-21', time: '14:30', bus_id: id(6), students: [student.id], stops: [] };
    await executeAction(database, admin, { action: 'return-plan-save', payload, key: id(80) });
    assert.equal(calls[0].name, 'uniride_return_planning_v3'); assert.deepEqual(calls[0].args.p_payload, payload);
    for (const bad of [{ ...payload, plan_id: id(5), version: 1.5 }, { ...payload, charge: true }, { ...payload, students: [student.id, student.id] }]) await assert.rejects(() => executeAction(database, admin, { action: 'return-plan-save', payload: bad, key: id(81) }), { status: 400 });
    await assert.rejects(() => executeAction(database, student, { action: 'return-plan-save', payload, key: id(81) }), { status: 403 });
    await assert.rejects(() => executeAction(database, student, { action: 'return-finish-save', payload: { date: '2026-12-21', expected_finish: '14:30', student_id: id(2) }, key: id(81) }), { status: 400 });
    assert.equal(calls.length, 1);
});
test('planning migration absence is friendly across service and client while phase 1 is separate', async () => {
    await assert.rejects(() => executeAction({ rpc: async () => ({ error: { code: 'PGRST202' } }) }, student, { action: 'return-finish-save', payload: { date: '2026-12-21', expected_finish: '14:00' }, key: id(80) }), { status: 503, code: 'RETURN_PLANNING_SETUP_REQUIRED' });
    await assert.rejects(() => readApiResponse(Response.json({ code: 'RETURN_PLANNING_SETUP_REQUIRED' }, { status: 503 })), { code: 'RETURN_PLANNING_SETUP_REQUIRED' });
});
test('planning acknowledgements require exact time/plan/count and preserve retry keys on uncertainty', async () => {
    const payload = { date: '2026-12-21', expected_finish: '14:00:30' };
    assert.equal(planningAcknowledged('return-finish-save', payload, { ...payload, saved: true, expected_finish: '14:00:00' }), false);
    const keys = []; let valid = false;
    const run = createMutationRunner({ getSession: async () => ({ data: { session: { user: student, access_token: 'fictional' } } }), createKey: () => id(90 + keys.length), send: async request => { keys.push(request.key); return { data: valid ? { ...payload, saved: true } : {} }; } });
    await assert.rejects(() => run('return-finish-save', payload)); valid = true; await run('return-finish-save', payload); assert.equal(keys[0], keys[1]);
    assert.equal(planningAcknowledged('return-plan-save', {}, { saved: true, plan_id: 'bad' }), false);
    assert.equal(planningAcknowledged('return-plan-dispatch', { plan_id: id(5), students: [student.id] }, { plan_id: id(5), ride_id: id(8), assigned_count: 2, remaining_count: 0 }), false);
});
test('new migration isolates drafts and dispatches through v2 after releasing reservations inside one transaction', () => {
    const sql = readFileSync(new URL('../supabase/manual/20261220_return_planning_v3.sql', import.meta.url), 'utf8');
    const planner = sql.slice(sql.indexOf('CREATE FUNCTION public.uniride_return_planning_v3'), sql.indexOf('$planning$;'));
    assert.match(sql, /WHERE active;/); assert.match(sql, /WHERE status='draft'/);
    assert.match(planner, /pg_advisory_xact_lock\(19711219,1\)/);
    assert.match(planner, /plan.version IS DISTINCT FROM/);
    assert.match(planner, /m.expected_finish IS NOT DISTINCT FROM finish/);
    assert.match(planner, /assigned=false/);
    assert.ok(planner.indexOf("status='dispatched'") < planner.indexOf("uniride_admin_action_v1('create-return'"));
    assert.ok(!/UPDATE public.wallets|INSERT INTO public.wallet_transactions/.test(planner));
    assert.match(planner, /SET result=output WHERE operation_key=p_key/);
    assert.match(sql, /COMMIT;/);
});
