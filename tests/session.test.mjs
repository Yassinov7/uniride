import test from 'node:test';
import assert from 'node:assert/strict';
import { createSessionManager, sessionDestination, roleHome, loginError } from '../src/lib/session.mjs';
import { activeNavigation, navigation } from '../src/lib/navigation.mjs';
import { GET } from '../src/app/api/session/route.js';

const authSession = id => ({ user: { id }, access_token: `token-${id}` });
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { resolve, promise }; };
const turn = () => new Promise(resolve => setTimeout(resolve, 0));
function setup(overrides = {}) {
    const states = []; const identities = [];
    const manager = createSessionManager({
        getSession: async () => ({ data: { session: authSession('a') } }),
        verify: async () => ({ id: 'a', role: 'student' }),
        publish: state => states.push(state),
        onIdentityChange: id => identities.push(id),
        ...overrides,
    });
    return { manager, states, identities, latest: () => states.at(-1) };
}

test('guest restoration does not call profile verification', async () => {
    const fixture = setup({ getSession: async () => ({ data: { session: null } }), verify: () => assert.fail('No token to verify') });
    await fixture.manager.refresh();
    assert.equal(fixture.latest().status, 'anonymous');
    assert.equal(fixture.latest().user, null);
    fixture.manager.dispose();
});

for (const role of ['admin', 'student', 'driver']) test(`verified ${role} receives only the server profile`, async () => {
    const profile = { id: 'a', role, full_name: 'Fictional user' };
    const fixture = setup({ verify: async (token, signal) => { assert.equal(token, 'token-a'); assert.equal(signal.aborted, false); return profile; } });
    await fixture.manager.refresh();
    assert.equal(fixture.latest().status, 'ready');
    assert.deepEqual(fixture.latest().user, profile);
    assert.deepEqual(fixture.identities, ['a']);
    fixture.manager.dispose();
});

for (const [status, expected] of [[401, 'anonymous'], [403, 'forbidden'], [500, 'error']]) test(`verification ${status} becomes ${expected}`, async () => {
    const fixture = setup({ verify: async () => { throw Object.assign(new Error('private server details'), { status }); } });
    await fixture.manager.refresh();
    assert.equal(fixture.latest().status, expected);
    assert.equal(fixture.latest().user, null);
    assert.ok(!fixture.latest().sessionError.includes('private server details'));
    fixture.manager.dispose();
});

test('unknown role and mismatched account never become ready', async () => {
    for (const profile of [{ id: 'a', role: 'unknown' }, { id: 'b', role: 'admin' }]) {
        const fixture = setup({ verify: async () => profile });
        await fixture.manager.refresh();
        assert.ok(!fixture.states.some(state => state.status === 'ready'));
        assert.equal(fixture.latest().user, null);
        fixture.manager.dispose();
    }
});

test('network outage preserves a retryable state instead of pretending the user signed out', async () => {
    let offline = false;
    const fixture = setup({ verify: async () => { if (offline) throw new TypeError('fetch failed'); return { id: 'a', role: 'student' }; } });
    await fixture.manager.refresh();
    offline = true;
    await fixture.manager.refresh();
    assert.equal(fixture.latest().status, 'error');
    assert.equal(fixture.latest().user, null);
    offline = false;
    await fixture.manager.refresh();
    assert.equal(fixture.latest().status, 'ready');
    assert.deepEqual(fixture.identities, ['a'], 'No identity change on a same-account retry');
    fixture.manager.dispose();
});

test('sign-out immediately hides protected content; late verification cannot restore it', async () => {
    const pending = deferred();
    const fixture = setup({ verify: () => pending.promise });
    const running = fixture.manager.refresh();
    await turn();
    fixture.manager.authChanged('SIGNED_OUT', null);
    assert.equal(fixture.latest().status, 'anonymous');
    pending.resolve({ id: 'a', role: 'admin' });
    await running;
    assert.equal(fixture.latest().status, 'anonymous');
    fixture.manager.dispose();
});

test('account switch immediately gates old content and rejects old profile response', async () => {
    let session = authSession('a');
    const pending = deferred();
    const fixture = setup({
        getSession: async () => ({ data: { session } }),
        verify: token => token === 'token-a' ? pending.promise : Promise.resolve({ id: 'b', role: 'student' }),
    });
    const first = fixture.manager.refresh();
    await turn();
    session = authSession('b');
    fixture.manager.authChanged('SIGNED_IN', session);
    assert.equal(fixture.latest().status, 'checking');
    assert.equal(fixture.latest().user, null);
    await turn(); await turn();
    pending.resolve({ id: 'a', role: 'admin' });
    await first;
    assert.equal(fixture.latest().user.id, 'b');
    assert.equal(fixture.latest().user.role, 'student');
    assert.deepEqual(fixture.identities, ['a', 'b']);
    fixture.manager.dispose();
});

test('refresh of the same account does not erase page data; server role changes are adopted', async () => {
    let role = 'student';
    const fixture = setup({ verify: async () => ({ id: 'a', role }) });
    await fixture.manager.refresh();
    role = 'admin';
    await fixture.manager.refresh();
    assert.equal(fixture.latest().user.role, 'admin');
    assert.deepEqual(fixture.identities, ['a']);
    fixture.manager.dispose();
});

test('hung verification has a deadline and can be retried', async () => {
    let hung = true;
    const fixture = setup({ timeoutMs: 10, verify: () => hung ? new Promise(() => {}) : Promise.resolve({ id: 'a', role: 'student' }) });
    await fixture.manager.refresh();
    assert.equal(fixture.latest().status, 'error');
    hung = false;
    await fixture.manager.refresh();
    assert.equal(fixture.latest().status, 'ready');
    fixture.manager.dispose();
});

test('disposed session coordinator ignores outstanding responses', async () => {
    const pending = deferred();
    const fixture = setup({ verify: () => pending.promise });
    const running = fixture.manager.refresh(); await turn();
    fixture.manager.dispose(); const count = fixture.states.length;
    pending.resolve({ id: 'a', role: 'admin' }); await running;
    assert.equal(fixture.states.length, count);
});

test('login resumes only local destinations belonging to the verified role', () => {
    assert.equal(sessionDestination('admin', '/admin/manage?day=1'), '/admin/manage?day=1');
    assert.equal(sessionDestination('student', '/student/next'), '/student/next');
    for (const unsafe of ['https://evil.test/admin', '//evil.test/admin', '/admin-evil', '/student', '/admin/../student', '/admin\\evil', '/admin\nnext']) {
        assert.equal(sessionDestination('admin', unsafe), '/admin');
    }
    assert.equal(roleHome('unknown'), '/unauthorized');
    assert.equal(sessionDestination('unknown', '/admin'), '/unauthorized');
});

test('sidebar highlights the most specific route and exposes the reactivated return routes', () => {
    assert.equal(activeNavigation('admin', '/admin/wallets/history').href, '/admin/wallets/history');
    assert.equal(activeNavigation('student', '/student/wallet/history').href, '/student/wallet/history');
    assert.equal(activeNavigation('admin', '/admin/manage').href, '/admin/manage');
    assert.equal(activeNavigation('student', '/student/return').href, '/student/return');
    assert.equal(activeNavigation('admin', '/admin/rides/createreturn').href, '/admin/rides/createreturn');
});

test('login errors are actionable without leaking raw service messages', () => {
    assert.match(loginError({ code: 'invalid_credentials' }), /كلمة المرور/);
    assert.match(loginError({ code: 'email_not_confirmed', status: 400 }), /التأكيد/);
    assert.match(loginError({ status: 429 }), /محاولات/);
    assert.ok(!loginError({ message: 'private backend output' }).includes('private'));
});

test('session API rejects missing token and disables caching', async () => {
    const response = await GET(new Request('https://uniride.test/api/session'));
    assert.equal(response.status, 401);
    assert.match(response.headers.get('cache-control'), /no-store/);
    assert.equal(typeof (await response.json()).error, 'string');
});
