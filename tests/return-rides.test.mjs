import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { damascusClock, returnState, stopsError, buildStops } from '../src/lib/return-rides.mjs';
import { readReturnData } from '../src/lib/server/return-data.mjs';
import { readData } from '../src/lib/server/data.mjs';
import { executeAction } from '../src/lib/server/actions.mjs';
import { createMutationRunner } from '../src/lib/mutation-runner.mjs';
const uid = '00000000-0000-4000-8000-000000000001';
const rideId = '00000000-0000-4000-8000-000000000002';
const student = { id: 'student-a', role: 'student' };
const today = new Date('2026-12-20T10:00:00Z');
function database(tables, cap = 1000) {
    const calls = [];
    const field = (row, key) => key.split('.').reduce((value, part) => value?.[part], row);
    return { calls, from(table) {
        const filters = []; let start = 0, end = Infinity;
        calls.push(table);
        return { in(key, values) { filters.push(row => values.includes(field(row,key))); return this; }, select() { return this; }, eq(key, value) { filters.push(row => field(row, key) === value); return this; }, order() { return this; }, limit(n) { end = n - 1; return this; }, range(a, b) { start = a; end = b; return this; }, then(resolve) { resolve({ data: (tables[table] || []).filter(row => filters.every(filter => filter(row))).slice(start, Math.min(end + 1, start + cap)), error: null }); } };
    } };
}
test('return clock uses Damascus midnight/year boundaries and the exact 08:00/18:00 limits', () => {
    assert.equal(damascusClock(new Date('2026-12-31T21:00:00Z')).date, '2027-01-01');
    for (const [timestamp, expected] of [['2026-12-20T04:59:59Z', false], ['2026-12-20T05:00:00Z', true], ['2026-12-20T14:59:59Z', true], ['2026-12-20T15:00:00Z', false]]) assert.equal(returnState({ clock: damascusClock(new Date(timestamp)), eligible: true }).canConfirm, expected);
    const clock = damascusClock(today);
    assert.equal(returnState({ clock, eligible: false }).state, 'ineligible');
    assert.equal(returnState({ clock, eligible: true, confirmed: true }).state, 'waiting');
    assert.equal(returnState({ clock, eligible: true, confirmed: true, ride: {} }).state, 'assigned');
});
test('arrival estimates reject overnight, invalid and duplicate universities and are sorted explicitly', () => {
    const stop = { university_id: uid, eta: '14:00', note: '' };
    assert.equal(stopsError([stop], '13:00'), '');
    for (const stops of [[{ ...stop, eta: '12:59' }], [{ ...stop, eta: '24:00' }], [stop, stop], [{ ...stop, university_id: 'bad' }], [{ ...stop, note: 'x'.repeat(201) }]]) assert.ok(stopsError(stops, '13:00'));
    assert.equal(stopsError([], '13:00'), '');
    assert.ok(stopsError([{ ...stop, eta: '14:00:00' }], '14:00:30'));
    assert.equal(stopsError([{ ...stop, eta: '14:00:30' }], '14:00:30'), '');
    assert.deepEqual(buildStops({ [uid]: { eta: '', note: 'not scheduled' } }), []);
});
test('student return read is server-day scoped and cannot expose another student or invent an ETA', async () => {
    const db = database({ ride_students: [
        { student_id: student.id, ride_id: rideId, ride: { id: rideId, date: '2026-12-20', route_type: 'go', time: '07:00' } },
        { student_id: 'other', ride_id: 'foreign', ride: { id: 'foreign', date: '2026-12-20', route_type: 'return', time: '14:00' } },
    ], return_candidates: [{ id: 'foreign', student_id: 'other', date: '2026-12-20' }], profiles: [{ id: student.id, university_id: uid }] }, 1);
    const result = await readReturnData(db, student, 'my-return', new URLSearchParams({ student: 'other', date: '2099-01-01' }), today);
    assert.equal(result.data.clock.date, '2026-12-20'); assert.equal(result.data.state, 'ready'); assert.equal(result.data.ride, null); assert.equal(result.data.stop, null);
});
test('own assigned return shows only the student university estimate', async () => {
    const db = database({ ride_students: [{ student_id: student.id, ride_id: rideId, ride: { id: rideId, date: '2026-12-20', route_type: 'return', time: '14:00' } }], profiles: [{ id: student.id, university_id: uid, universities: { name: 'Test university' } }], ride_university_stops: [{ ride_id: rideId, university_id: uid, eta: '14:20', note: 'gate', position: 1 }, { ride_id: rideId, university_id: rideId, eta: '14:40', position: 2 }] });
    const { data } = await readReturnData(db, student, 'my-return', new URLSearchParams(), today);
    assert.equal(data.state, 'assigned'); assert.equal(data.canConfirm, false); assert.equal(data.stop.eta, '14:20');
});
test('return board deduplicates and excludes students without go or already on a return, across low API caps', async () => {
    const candidate = id => ({ id, student_id: id });
    const link = (id, type) => ({ student_id: id, ride_id: id + type, ride: { date: '2026-12-20', route_type: type } });
    const db = database({ return_candidates: ['a', 'a', 'b', 'c'].map((id, i) => ({ ...candidate(id), id: i, date: '2026-12-20', assigned: false })), ride_students: [link('a', 'go'), link('b', 'go'), link('b', 'return')], buses: [{ id: uid, name: 'Bus', capacity: 2 }], rides: [{ id: rideId, bus_id: uid, date: '2026-12-20', route_type: 'return' }] }, 1);
    const result = await readReturnData(db, { role: 'admin' }, 'admin-return-board', new URLSearchParams(), today);
    assert.deepEqual(result.data.map(item => item.student_id), ['a','b']); assert.equal(result.data[0].ready,true); assert.equal(result.data[1].assigned,true); assert.equal(result.buses[0].isUnavailable, true);
    await assert.rejects(() => readData({}, student, 'admin-return-board', new URLSearchParams()), { status: 403 });
});
test('foreign trip stops are denied and missing return migration fails visibly', async () => {
    await assert.rejects(() => readReturnData(database({}), student, 'my-ride-stops', new URLSearchParams({ ride: rideId }), today), { status: 403 });
    const missing = { from() { return { select() { return this; }, limit() { return Promise.resolve({ error: { code: '42P01' } }); } }; } };
    await assert.rejects(() => readReturnData(missing, student, 'my-return', new URLSearchParams(), today), { code: 'RETURN_SETUP_REQUIRED', status: 503 });
});

test('admin can pick an unconfirmed go passenger for return, while assigned and non-go students stay excluded', async () => {
    const date = damascusClock().date;
    const link = (id, type) => ({ student_id: id, ride_id: `${id}-${type}`, profiles: { full_name: id }, ride: { date, route_type: type } });
    const db = database({
        ride_students: [link('offline', 'go'), link('confirmed', 'go'), link('assigned', 'go'), link('assigned', 'return')],
        return_candidates: [{ id: 'c', student_id: 'confirmed', date, assigned: false }, { id: 'x', student_id: 'no-go', date, assigned: false }],
    }, 1);
    const { data } = await readData(db, { role: 'admin' }, 'admin-return-candidates', new URLSearchParams({ date }));
    assert.deepEqual(data.map(item => item.student_id), ['offline', 'confirmed']);
    assert.equal(data[0].ready, false);
    assert.equal(data[1].ready, true);
    assert.deepEqual((await readData(db, { role: 'admin' }, 'admin-return-candidates', new URLSearchParams({ date: '2099-01-01' }))).data, []);
});

test('return board keeps the first known confirmation time even after assignment and never infers it from creation time', async () => {
    const link = (id, type) => ({ student_id: id, ride_id: `${id}-${type}`, ride: { date: '2026-12-20', route_type: type } });
    const db = database({
        ride_students: [link('a', 'go'), link('a', 'return'), link('legacy', 'go'), link('offline', 'go')],
        return_candidates: [
            { id: 'later', student_id: 'a', date: '2026-12-20', assigned: true, confirmed_at: '2026-12-20T08:30:00Z' },
            { id: 'unknown', student_id: 'a', date: '2026-12-20', assigned: true },
            { id: 'early', student_id: 'a', date: '2026-12-20', assigned: true, confirmed_at: '2026-12-20T08:00:00Z' },
            { id: 'legacy', student_id: 'legacy', date: '2026-12-20', assigned: false, created_at: '2026-12-20T09:00:00Z' },
        ],
    }, 1);
    const { data } = await readReturnData(db, { role: 'admin' }, 'admin-return-board', new URLSearchParams(), today);
    assert.equal(data.find(student => student.student_id === 'a').confirmed_at, '2026-12-20T08:00:00Z');
    assert.equal(data.find(student => student.student_id === 'a').ready, true);
    assert.equal(data.find(student => student.student_id === 'a').assigned, true);
    assert.equal(data.find(student => student.student_id === 'legacy').confirmed_at, null);
    assert.equal(data.find(student => student.student_id === 'offline').ready, false);
    assert.equal(data.find(student => student.student_id === 'offline').confirmed_at, null);
});

test('v7 changes only the two return confirmation gates and preserves the existing financial function otherwise', () => {
    const original = readFileSync(new URL('../supabase/manual/20261220_return_planning_v3.sql', import.meta.url), 'utf8');
    const migration = readFileSync(new URL('../supabase/manual/20261221_admin_return_without_confirmation_v7.sql', import.meta.url), 'utf8');
    const extract = source => source.slice(source.indexOf('CREATE OR REPLACE FUNCTION public.uniride_admin_action_v1('), source.indexOf('$function$;', source.indexOf('CREATE OR REPLACE FUNCTION public.uniride_admin_action_v1(')) + '$function$;'.length).replace(/\r\n/g, '\n');
    const expected = extract(original)
        .replace(/                IF p_action = 'create-return' AND NOT EXISTS \(SELECT 1 FROM public\.return_candidates c\n                    WHERE c\.student_id = sid AND c\.date = ride_date AND c\.assigned = false\) THEN\n                    RAISE EXCEPTION '[^']*';\n                END IF;/, '                -- Admin may assign a go passenger without a student confirmation.')
        .replace('NOT EXISTS (SELECT 1 FROM public.return_candidates WHERE student_id=sid AND date=ride.date AND assigned=false) OR ', '');
    assert.notEqual(expected, extract(original));
    assert.equal(extract(migration), expected);
});
test('confirmation only invokes caller-scoped RPC and rejects supplied identity', async () => {
    const calls = [];
    const db = { rpc: async (name, args) => { calls.push({ name, args }); return { data: { confirmed: true, date: args.p_date } }; } };
    await executeAction(db, student, { action: 'confirm-return', payload: { date: '2026-12-20' } });
    assert.deepEqual(calls, [{ name: 'uniride_confirm_return_v2', args: { p_date: '2026-12-20' } }]);
    await assert.rejects(() => executeAction(db, student, { action: 'confirm-return', payload: { date: '2026-12-20', student_id: 'other' } }), { status: 400 });
    assert.equal(calls.length, 1);
});
test('return financial flags are rejected before transactional mutation while explicit go choices remain supported', async () => {
    for (const [action, field] of [['add-student', 'charge'], ['remove-student', 'refund']]) {
        const db = database({ rides: [{ id: rideId, route_type: 'return' }] }); db.rpc = () => assert.fail('No financial RPC allowed');
        await assert.rejects(() => executeAction(db, { role: 'admin' }, { action, payload: { ride_id: rideId, student_id: uid, [field]: true }, key: uid }), { status: 400 });
    }
});
test('malformed return/ETA acknowledgement preserves retry identity', async () => {
    for (const [action, payload, acknowledged] of [['create-return', {}, { ride_ids: [rideId] }], ['set-ride-stops', { ride_id: rideId }, { ride_id: rideId }]]) {
        const keys = []; let valid = false;
        const run = createMutationRunner({ getSession: async () => ({ data: { session: { user: { id: student.id }, access_token: 'fictional' } } }), createKey: () => String(keys.length), send: async request => { keys.push(request.key); return { data: valid ? acknowledged : {} }; } });
        await assert.rejects(() => run(action, payload)); valid = true; await run(action, payload); assert.equal(keys[0], keys[1]);
    }
});
test('separate migration contains database authorization, time, capacity and return financial protections', () => {
    const sql = readFileSync(new URL('../supabase/manual/20261220_return_and_university_stops.sql', import.meta.url), 'utf8');
    assert.match(sql, /CREATE OR REPLACE FUNCTION public\.uniride_admin_action_v1/);
    assert.match(sql, /REVOKE INSERT,UPDATE,DELETE ON public\.return_candidates/);
    assert.match(sql, /local_now::time < '08:00' OR local_now::time >= '18:00'/);
    assert.match(sql, /capacity >= cardinality\(student_ids\)/);
    assert.match(sql, /target.route_type='return'/);
    assert.match(sql, /p_action = 'set-ride-stops'/);
    assert.match(sql, /IF p_action = 'create-go' THEN/);
    assert.match(sql, /COMMIT;/);
});
