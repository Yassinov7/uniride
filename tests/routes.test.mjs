import test from 'node:test';
import assert from 'node:assert/strict';
import { GET } from '../src/app/api/data/[resource]/route.js';
import { POST } from '../src/app/api/actions/route.js';

const url = 'https://uniride.test/api/actions';

test('data route returns 401 and no-store without making a DB request', async () => {
    const response = await GET(new Request('https://uniride.test/api/data/admin-wallets'), { params: Promise.resolve({ resource: 'admin-wallets' }) });
    assert.equal(response.status, 401);
    assert.match(response.headers.get('cache-control'), /no-store/);
    assert.equal(typeof (await response.json()).error, 'string');
});

test('action route rejects unauthenticated writes before DB creation', async () => {
    const response = await POST(new Request(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }));
    assert.equal(response.status, 401);
});

test('action route rejects cross-origin writes', async () => {
    const response = await POST(new Request(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://other.test' }, body: '{}' }));
    assert.equal(response.status, 403);
});

test('action route rejects unsupported content types and oversized payloads', async () => {
    const unsupported = await POST(new Request(url, { method: 'POST', body: '{}' }));
    assert.equal(unsupported.status, 400);
    const oversized = await POST(new Request(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: 'x'.repeat(21000) }) }));
    assert.equal(oversized.status, 400);
});

test('action route handles malformed JSON and non-object bodies', async () => {
    for (const body of ['{', 'null', '[]']) {
        const response = await POST(new Request(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body }));
        assert.equal(response.status, 400);
    }
});
