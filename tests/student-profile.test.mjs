import test from 'node:test';
import assert from 'node:assert/strict';
import { profileForm, profileError, passwordError } from '../src/lib/student-profile.mjs';
import { executeAction } from '../src/lib/server/actions.mjs';
import { changeOwnPassword } from '../src/lib/server/profile-password.mjs';
import { activeNavigation, navigation } from '../src/lib/navigation.mjs';

const student = { id: 'student-a', role: 'student' };
const profile = { full_name: 'طالب تجريبي', phone: '+963900000000', gender: 'male', university_id: null, location_id: 7 };

test('profile form preserves null references and rejects invalid reference types and blank names', () => {
    assert.deepEqual(profileForm(profile), profile);
    assert.equal(profileError(profile), '');
    for (const change of [{ full_name: ' ' }, { location_id: '' }, { location_id: 1.5 }, { university_id: 'invalid' }, { gender: 'admin' }, { phone: null }]) assert.ok(profileError({ ...profile, ...change }));
    assert.equal(profileForm({}).location_id, null);
});

test('profile update scopes the write to verified caller and returns saved display fields', async () => {
    const calls = [];
    const db = { from(table) { calls.push(table); return { update(value) { calls.push(value); return this; }, eq(key, value) { calls.push([key, value]); return this; }, select(fields) { calls.push(fields); return Promise.resolve({ data: [{ id: student.id, ...profile }], error: null }); } }; } };
    const result = await executeAction(db, student, { action: 'profile-update', payload: profile });
    assert.equal(result.data[0].full_name, profile.full_name);
    assert.deepEqual(calls[2], ['id', student.id]);
    assert.match(calls[3], /full_name/);
    for (const field of ['role', 'id', 'created_at']) await assert.rejects(() => executeAction({}, student, { action: 'profile-update', payload: { ...profile, [field]: 'injected' } }), { status: 400 });
});

test('password action validates payload before provider call and never accepts account overrides', async () => {
    let calls = 0;
    const options = { changePassword: async value => { calls++; assert.equal(value, 'fictional-pass'); return { data: { updated: true } }; } };
    for (const payload of [{ password: 'short' }, { password: 'fictional-pass', id: 'other' }, { password: 'fictional-pass', role: 'admin' }]) await assert.rejects(() => executeAction({}, student, { action: 'password-change', payload }, options), { status: 400 });
    assert.equal(calls, 0);
    assert.deepEqual(await executeAction({}, student, { action: 'password-change', payload: { password: 'fictional-pass' } }, options), { data: { updated: true } });
    assert.equal(calls, 1);
    assert.ok(passwordError('fictional-pass', 'different'));
    assert.equal(passwordError('fictional-pass', 'fictional-pass'), '');
});

const config = { url: 'https://supabase.invalid', apiKey: 'fictional-public-key', token: 'fictional-caller-token', userId: student.id, password: 'fictional-pass' };
test('password provider uses caller token on own-user endpoint and returns no auth record', async () => {
    const result = await changeOwnPassword({ ...config, send: async (url, init) => {
        assert.equal(url, config.url + '/auth/v1/user'); assert.equal(init.method, 'PUT');
        assert.equal(init.headers.Authorization, 'Bearer ' + config.token);
        assert.deepEqual(JSON.parse(init.body), { password: config.password });
        return Response.json({ id: student.id, email: 'private@example.invalid' });
    } });
    assert.deepEqual(result, { data: { updated: true } });
});

test('password errors are friendly and invalid acknowledgements never report success', async () => {
    for (const response of [new Response('Internal Server Error: secret', { status: 500 }), Response.json({ id: 'other' }), Response.json({ code: 'same_password', message: 'raw secret' }, { status: 422 })]) {
        await assert.rejects(() => changeOwnPassword({ ...config, send: async () => response }), error => !/secret|Internal/.test(error.message));
    }
    await assert.rejects(() => changeOwnPassword({ ...config, send: async () => { throw Error('private network detail'); } }), error => error.status === 503 && !/private/.test(error.message));
});

test('electronic payment is a student navigation destination with its own active state', () => {
    assert.ok(navigation.student.some(item => item.href === '/student/wallet/payment'));
    assert.equal(activeNavigation('student', '/student/wallet/payment').href, '/student/wallet/payment');
    assert.equal(activeNavigation('student', '/student/wallet/history').href, '/student/wallet/history');
});
