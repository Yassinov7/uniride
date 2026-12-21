import test from 'node:test';
import assert from 'node:assert/strict';
import { accountVerificationFetch } from '../src/lib/server/auth-fetch.mjs';
import { GET } from '../src/app/api/session/route.js';

const base = 'https://accounts.example.test';
function environment(t) {
    const keys = ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY'];
    const previous = keys.map(key => process.env[key]);
    process.env[keys[0]] = base;
    process.env[keys[1]] = 'test-anon-key';
    t.after(() => keys.forEach((key, index) => { if (previous[index] === undefined) delete process.env[key]; else process.env[key] = previous[index]; }));
}
const request = () => new Request('https://uniride.test/api/session', { headers: { Authorization: 'Bearer test-token-never-log' } });

test('session connection timeout returns retryable 503 without leaking transport details or logging SDK stack', async t => {
    environment(t);
    const logs = [];
    t.mock.method(console, 'error', (...args) => logs.push(args));
    let calls = 0;
    t.mock.method(globalThis, 'fetch', async () => { calls++; throw Object.assign(new TypeError('fetch failed private-host'), { cause: { code: 'UND_ERR_CONNECT_TIMEOUT' } }); });
    const response = await GET(request());
    assert.equal(response.status, 503);
    assert.equal(response.headers.get('retry-after'), '5');
    assert.match(response.headers.get('cache-control'), /no-store/);
    const body = await response.json();
    assert.equal(body.code, 'AUTH_SERVICE_UNAVAILABLE');
    assert.match(body.error, /لم يتم تسجيل خروجك/);
    assert.doesNotMatch(JSON.stringify(body), /private-host|test-token|UND_ERR|fetch failed/);
    assert.equal(calls, 1);
    assert.deepEqual(logs, []);
});

test('a genuine invalid session still returns 401', async t => {
    environment(t);
    t.mock.method(globalThis, 'fetch', async () => Response.json({ message: 'invalid JWT', code: 'bad_jwt' }, { status: 401 }));
    assert.equal((await GET(request())).status, 401);
});

test('auth rate limits never masquerade as an expired session', async t => {
    environment(t);
    t.mock.method(globalThis, 'fetch', async () => Response.json({ message: 'rate limited' }, { status: 429 }));
    assert.equal((await GET(request())).status, 429);
});

test('verification fetch aborts a hung connection and returns 503', async () => {
    let aborted = false;
    const fetcher = accountVerificationFetch(base, (_input, options) => new Promise((resolve, reject) => {
        options.signal.addEventListener('abort', () => { aborted = true; reject(new Error('aborted')); }, { once: true });
    }), 10);
    assert.equal((await fetcher(`${base}/auth/v1/user`)).status, 503);
    assert.equal(aborted, true);
});

test('database writes bypass the verification adapter without retries or altered errors', async () => {
    const failure = new TypeError('write result uncertain');
    const options = { method: 'POST', body: '{}' };
    let calls = 0;
    const fetcher = accountVerificationFetch(base, async (input, received) => {
        calls++; assert.equal(input, `${base}/rest/v1/rpc/action`); assert.equal(received, options); throw failure;
    });
    await assert.rejects(fetcher(`${base}/rest/v1/rpc/action`, options), error => error === failure);
    assert.equal(calls, 1);
});
