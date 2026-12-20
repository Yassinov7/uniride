import test from 'node:test';
import assert from 'node:assert/strict';
import { allRows, dateValue, pageValue, readData } from '../src/lib/server/data.mjs';
import { executeAction } from '../src/lib/server/actions.mjs';

const admin = { id: 'admin', role: 'admin' };
const student = { id: 'student-a', role: 'student' };
const uuid = '00000000-0000-4000-8000-000000000001';
const params = data => new URLSearchParams(data);
const field = (row, key) => key.split('.').reduce((value, part) => value?.[part], row);

// Deterministic test double: no network, no real Supabase credentials, no writes.
function memoryDB(tables, cap = 1000) {
    const calls = [];
    return { calls, from(table) {
        const filters = [], order = [];
        let range, count = false;
        const call = { table, filters, order };
        calls.push(call);
        const query = {
            select(columns, options) { call.columns = columns; count = options?.count === 'exact'; return this; },
            eq(key, value) { filters.push(row => field(row, key) === value); return this; },
            neq(key, value) { filters.push(row => field(row, key) !== value); return this; },
            in(key, values) { filters.push(row => values.includes(field(row, key))); return this; },
            gte(key, value) { filters.push(row => field(row, key) >= value); return this; },
            lte(key, value) { filters.push(row => field(row, key) <= value); return this; },
            lt(key, value) { filters.push(row => field(row, key) < value); return this; },
            gt(key, value) { filters.push(row => field(row, key) > value); return this; },
            ilike(key, pattern) { const needle = pattern.slice(1, -1).toLowerCase(); filters.push(row => String(field(row, key)).toLowerCase().includes(needle)); return this; },
            order(key, options = {}) { if (!options.referencedTable) order.push([key.replace(/\((\w+)\)/, '.$1'), options.ascending !== false]); return this; },
            range(start, end) { range = [start, end]; return this; },
            limit(n) { range = [0, n - 1]; return this; },
            then(resolve, reject) {
                try {
                    let data = (tables[table] || []).filter(row => filters.every(f => f(row)));
                    data = [...data].sort((a, b) => {
                        for (const [key, asc] of order) {
                            const av = field(a, key), bv = field(b, key);
                            if (av !== bv) return (av < bv ? -1 : 1) * (asc ? 1 : -1);
                        }
                        return 0;
                    });
                    const total = data.length;
                    const start = range?.[0] || 0, end = Math.min(range?.[1] ?? Infinity, start + cap - 1);
                    resolve({ data: data.slice(start, end + 1), count: count ? total : null, error: null });
                } catch (error) { reject?.(error); }
            },
        };
        return query;
    } };
}

test('finds all 11 current rides beyond 1,000 historical rows, with their students', async () => {
    const rides = Array.from({ length: 1147 }, (_, i) => ({ id: `ride-${i}`, date: i < 1136 ? '2026-10-01' : '2026-12-19', time: '06:15', route_type: 'go' }));
    const links = Array.from({ length: 12208 }, (_, i) => ({ ride_id: i < 12197 ? 'ride-0' : `ride-${1136 + i - 12197}`, student_id: `s-${i}`, profiles: { full_name: 'Test', gender: 'male' } }));
    const db = memoryDB({ rides, ride_students: links });
    const result = await readData(db, admin, 'admin-rides', params({ date: '2026-12-19', type: 'go' }));
    assert.equal(result.data.length, 11);
    assert.ok(result.data.every(r => r.ride_students.length === 1));
    assert.ok(db.calls.length <= 4, 'batched links rather than one HTTP query per ride');
});

test('batch scanning tolerates a lower API cap without skipping rows', async () => {
    const db = memoryDB({ items: Array.from({ length: 1147 }, (_, id) => ({ id })) }, 73);
    const result = await allRows(() => db.from('items').select('id').order('id'));
    assert.equal(result.length, 1147);
    assert.equal(new Set(result.map(r => r.id)).size, 1147);
});

test('transaction pages expose all 22,205 records in stable order', async () => {
    const records = Array.from({ length: 22205 }, (_, i) => ({ id: String(i).padStart(6, '0'), created_at: '2026-12-19T00:00:00Z' }));
    const db = memoryDB({ wallet_transactions: records });
    const first = await readData(db, admin, 'admin-transactions', params({ page: '0' }));
    const second = await readData(db, admin, 'admin-transactions', params({ page: '1' }));
    const last = await readData(db, admin, 'admin-transactions', params({ page: '444' }));
    assert.equal(first.count, 22205);
    assert.equal(first.data.length, 50);
    assert.equal(second.data.length, 50);
    assert.equal(last.data.length, 5);
    assert.equal(new Set([...first.data, ...second.data].map(r => r.id)).size, 100);
});

test('a low cap on a paged endpoint fails explicitly instead of losing rows', async () => {
    const db = memoryDB({ wallet_transactions: Array.from({ length: 100 }, (_, id) => ({ id })) }, 20);
    await assert.rejects(readData(db, admin, 'admin-transactions', params({})), /API/);
});

test('student timing read returns saved values only for their own approved days in the selected group', async () => {
    const saved = { go_time: '08:30:00', return_time: '16:00:00' };
    const db = memoryDB({ ride_requests: [
        { id: 'a', date: '2026-12-21', group_id: uuid, student_id: student.id, status: 'approved', ride_request_timings: saved },
        { id: 'b', date: '2026-12-22', group_id: uuid, student_id: 'other-student', status: 'approved' },
        { id: 'c', date: '2026-12-23', group_id: uuid, student_id: student.id, status: 'assigned' },
        { id: 'd', date: '2026-12-24', group_id: 'other-group', student_id: student.id, status: 'approved' },
    ] });
    const result = await readData(db, student, 'my-request-days', params({ group: uuid, student_id: 'other-student' }));
    assert.deepEqual(result.data.map(row => row.id), ['a']);
    assert.deepEqual(result.data[0].ride_request_timings, saved);
    assert.ok(db.calls.every(call => call.columns.includes('ride_request_timings(go_time,return_time)')));
});

test('upcoming go reads are scoped to the caller and requested day even with a foreign student parameter', async () => {
    const make = (id, student_id, date, route_type = 'go') => ({ ride_id: id, student_id, ride: { id, date, time: '07:00:00', route_type, buses: { name: 'Fictional bus' } } });
    const db = memoryDB({ ride_students: [
        make('tomorrow', student.id, '2026-12-21'),
        make('today', student.id, '2026-12-20'),
        make('old', student.id, '2026-12-19'),
        make('return', student.id, '2026-12-20', 'return'),
        make('foreign', 'other-student', '2026-12-20'),
    ] }, 1);
    const result = await readData(db, student, 'my-upcoming', params({ date: '2026-12-20', type: 'go', student_id: 'other-student' }));
    assert.deepEqual(result.data.map(ride => ride.id), ['today', 'tomorrow']);
    assert.ok(result.data.every(ride => ride.route_type === 'go'));
});

test('student ride history filters date/type before counting and paging, scoped to the caller', async () => {
    const make = (id, student_id = student.id, date = '2026-12-10', route_type = 'go') => ({ ride_id: id, student_id, ride: { id, date, time: '07:00:00', route_type } });
    const matches = Array.from({ length: 60 }, (_, index) => make(`matching-${String(index).padStart(3, '0')}`));
    const db = memoryDB({ ride_students: [...matches, make('foreign', 'other-student'), make('return', student.id, '2026-12-10', 'return'), make('old', student.id, '2026-12-09'), make('later', student.id, '2026-12-11')] });
    const filters = { start: '2026-12-10', end: '2026-12-10', type: 'go', student_id: 'other-student' };
    const first = await readData(db, student, 'my-rides', params(filters));
    const second = await readData(db, student, 'my-rides', params({ ...filters, page: '1' }));
    assert.equal(first.count, 60);
    assert.equal(first.data.length, 50);
    assert.equal(second.count, 60);
    assert.deepEqual(second.data.map(ride => ride.id), matches.slice(50).map(row => row.ride_id));
    assert.equal(new Set([...first.data, ...second.data].map(ride => ride.id)).size, 60);
});

test('ride history day filters use calendar boundaries and keep historical return records readable', async () => {
    const db = memoryDB({ ride_students: [
        { ride_id: 'past', student_id: student.id, ride: { id: 'past', date: '2026-12-19', time: '07:00:00', route_type: 'return' } },
        { ride_id: 'today', student_id: student.id, ride: { id: 'today', date: '2026-12-20', time: '07:00:00', route_type: 'go' } },
        { ride_id: 'future', student_id: student.id, ride: { id: 'future', date: '2026-12-21', time: '07:00:00', route_type: 'go' } },
    ] });
    for (const when of ['past', 'today', 'future']) {
        const result = await readData(db, student, 'my-rides', params({ when, date: '2026-12-20' }));
        assert.deepEqual(result.data.map(ride => ride.id), [when]);
    }
    const all = await readData(db, student, 'my-rides', params({}));
    assert.equal(all.count, 3);
    assert.equal(all.data.at(-1).route_type, 'return');
});

test('ride history rejects invalid ranges, missing reference dates and unsupported filter values', async () => {
    const db = memoryDB({});
    for (const filter of [{ start: '2026-12-20', end: '2026-12-19' }, { start: '2026-02-30' }, { type: 'unknown' }, { when: 'completed' }, { when: 'today' }]) {
        await assert.rejects(readData(db, student, 'my-rides', params(filter)), { status: 400 });
    }
});

test('student transaction query ignores supplied foreign student IDs', async () => {
    const db = memoryDB({ wallet_transactions: [{ id: 'a', student_id: 'student-a' }, { id: 'b', student_id: 'student-b' }] });
    const result = await readData(db, student, 'my-transactions', params({ student_id: 'student-b' }));
    assert.deepEqual(result.data.map(r => r.id), ['a']);
});

test('student cannot access any admin resource', async () => {
    const db = memoryDB({});
    for (const resource of ['admin-rides', 'admin-students', 'admin-wallets', 'admin-transactions', 'admin-requests']) {
        await assert.rejects(readData(db, student, resource, params({})), { status: 403 });
    }
    assert.equal(db.calls.length, 0);
});

test('wallet summary covers all pages and is independent of name and sign filters', async () => {
    const profiles = Array.from({ length: 231 }, (_, i) => ({ id: `s-${i}`, full_name: `Student ${i}`, role: 'student' }));
    const wallets = profiles.map((p, i) => ({ student_id: p.id, balance: i % 2 ? -10 : 20 }));
    const db = memoryDB({ profiles, wallets }, 80);
    const result = await readData(db, admin, 'admin-wallets', params({ balance: 'negative' }));
    assert.equal(result.data.length, 50);
    assert.equal(result.count, 115);
    assert.deepEqual(result.summary, { positive: 2320, negative: -1150, net: 1170 });
});

test('assignment lookup filters by date and direction before excluding students', async () => {
    const db = memoryDB({
        ride_requests: [{ id: 'a', student_id: 'a', date: '2026-12-19', status: 'approved' }, { id: 'b', student_id: 'b', date: '2026-12-19', status: 'approved' }],
        ride_students: [{ ride_id: 'r', student_id: 'a', rides: { date: '2026-12-19', route_type: 'go' } }, { ride_id: 'old', student_id: 'b', rides: { date: '2026-10-01', route_type: 'go' } }],
    });
    const result = await readData(db, admin, 'admin-go-candidates', params({ date: '2026-12-19' }));
    assert.deepEqual(result.data.map(r => r.student_id), ['b']);
});

test('request pagination keeps each multi-day booking intact', async () => {
    const requests = Array.from({ length: 51 * 7 }, (_, i) => ({ id: `r-${String(i).padStart(4, '0')}`, group_id: `g-${Math.floor(i / 7)}`, student_id: student.id, date: `2026-12-${20 + i % 7}`, created_at: '2026-12-19T10:00:00Z', status: 'approved' }));
    const db = memoryDB({ ride_requests: requests }, 73);
    const first = await readData(db, student, 'my-requests', params({ start: '2026-12-01', end: '2026-12-31' }));
    const second = await readData(db, student, 'my-requests', params({ start: '2026-12-01', end: '2026-12-31', page: '1' }));
    assert.equal(first.count, 51);
    assert.equal(first.data.length, 350);
    assert.equal(second.data.length, 7);
    assert.equal(new Set([...first.data, ...second.data].map(r => r.id)).size, 357);
});

test('invalid dates, reversed periods and pages are rejected', async () => {
    for (const value of ['2026-02-30', '2026-13-01', 'nonsense']) assert.throws(() => dateValue(value, true), { status: 400 });
    for (const value of ['-1', 'NaN', '1.5']) assert.throws(() => pageValue(value), { status: 400 });
    await assert.rejects(readData(memoryDB({}), student, 'my-transactions', params({ start: '2026-12-19', end: '2026-12-01' })), { status: 400 });
});

test('financial action only calls transactional RPC, with caller operation key', async () => {
    let called;
    const db = { from() { throw Error('Financial REST writes must not be used'); }, async rpc(name, args) { called = { name, args }; return { data: { balance: 50 }, error: null }; } };
    const payload = { student_id: uuid, amount: 50 };
    const result = await executeAction(db, admin, { action: 'adjust-wallet', payload, key: uuid });
    assert.equal(called.name, 'uniride_admin_action_v1');
    assert.deepEqual(called.args, { p_action: 'adjust-wallet', p_payload: payload, p_key: uuid });
    assert.deepEqual(result, { data: { balance: 50 } });
});

test('missing migration fails closed; it never falls back to partial REST writes', async () => {
    const db = { from() { throw Error('Unsafe fallback'); }, async rpc() { return { error: { code: 'PGRST202' } }; } };
    await assert.rejects(executeAction(db, admin, { action: 'create-go', payload: {}, key: uuid }), { status: 503 });
});

test('financial authorization, role injection and cascading reference deletion are rejected', async () => {
    const db = { from() { throw Error('No query allowed'); }, rpc() { throw Error('No RPC allowed'); } };
    await assert.rejects(executeAction(db, student, { action: 'adjust-wallet', payload: {}, key: uuid }), { status: 403 });
    await assert.rejects(executeAction(db, student, { action: 'profile-update', payload: { role: 'admin' } }), { status: 400 });
    await assert.rejects(executeAction(db, admin, { action: 'reference-delete', payload: { table: 'buses', id: uuid } }), { status: 400 });
});

test('editing another student timing is rejected before upsert', async () => {
    const db = memoryDB({ ride_requests: [{ id: uuid, student_id: 'student-b', status: 'approved' }] });
    await assert.rejects(executeAction(db, student, { action: 'timings-save', payload: { timings: [{ request_id: uuid, go_time: '07:00', return_time: '14:00' }] } }), { status: 403 });
});

test('database read errors propagate instead of becoming an empty list', async () => {
    await assert.rejects(allRows(() => ({ range() { return Promise.resolve({ data: null, error: new Error('database unavailable') }); } })), /database unavailable/);
});

test('booking name/status search filters groups before paging and retains their complete day context', async () => {
    const records = [
        { id: 'a', group_id: 'group-a', student_id: 'a', date: '2026-12-20', status: 'pending', created_at: '2026-12-19T10:00:00Z', profiles: { full_name: 'Yousef' } },
        { id: 'b', group_id: 'group-a', student_id: 'a', date: '2026-12-21', status: 'assigned', created_at: '2026-12-19T10:00:00Z', profiles: { full_name: 'Yousef' } },
        { id: 'c', group_id: 'group-b', student_id: 'b', date: '2026-12-20', status: 'pending', created_at: '2026-12-19T10:00:00Z', profiles: { full_name: 'Another student' } },
    ];
    const result = await readData(memoryDB({ ride_requests: records }), admin, 'admin-requests', params({ start: '2026-12-01', end: '2026-12-31', q: 'Yousef', status: 'pending' }));
    assert.equal(result.count, 1);
    assert.deepEqual(new Set(result.data.map(row => row.id)), new Set(['a', 'b']));
});

test('admin booking hydration cannot bring another student into a filtered group', async () => {
    const records = [
        { id: 'a', group_id: 'shared', student_id: 'a', date: '2026-12-20', status: 'pending', created_at: '2026-12-19T10:00:00Z', profiles: { full_name: 'Yousef' } },
        { id: 'b', group_id: 'shared', student_id: 'b', date: '2026-12-20', status: 'pending', created_at: '2026-12-19T10:00:00Z', profiles: { full_name: 'Another student' } },
    ];
    const db = memoryDB({ ride_requests: records });
    const range = { start: '2026-12-01', end: '2026-12-31' };
    const filtered = await readData(db, admin, 'admin-requests', params({ ...range, q: 'Yousef' }));
    assert.equal(filtered.count, 1);
    assert.deepEqual(filtered.data.map(row => row.id), ['a']);
    assert.equal((await readData(db, admin, 'admin-requests', params(range))).count, 2);
});

test('wallet filters distinguish positive, negative, zero and absent wallets without changing global totals', async () => {
    const profiles = ['positive', 'negative', 'zero', 'missing'].map(id => ({ id, full_name: id, role: 'student' }));
    const db = memoryDB({ profiles, wallets: [{ student_id: 'positive', balance: 10 }, { student_id: 'negative', balance: -5 }, { student_id: 'zero', balance: 0 }] });
    for (const balance of ['positive', 'negative', 'zero', 'missing']) {
        const result = await readData(db, admin, 'admin-wallets', params({ balance }));
        assert.deepEqual(result.data.map(student => student.id), [balance]);
        assert.equal(result.data[0].has_wallet, balance !== 'missing');
        assert.deepEqual(result.summary, { positive: 10, negative: -5, net: 5 });
        assert.equal(result.permissions.canAdjust, false);
    }
    const result = await readData(db, { id: 'fb17df96-81ef-4b10-80d4-99521abf3e62', role: 'admin' }, 'admin-wallets', params({}));
    assert.equal(result.permissions.canAdjust, true);
    assert.equal(result.count, 4);
});

test('invalid stored balances fail visibly instead of becoming invented totals', async () => {
    const db = memoryDB({ profiles: [{ id: 'a', role: 'student' }], wallets: [{ student_id: 'a', balance: 'NaN' }] });
    await assert.rejects(readData(db, admin, 'admin-wallets', params({})));
});
