import test from 'node:test';
import assert from 'node:assert/strict';
import { walletAmount, walletMoney } from '../src/lib/wallet-input.mjs';
import { executeAction } from '../src/lib/server/actions.mjs';
import { apiError } from '../src/lib/server/auth.js';
import { readApiResponse } from '../src/lib/api-response.mjs';
import { createMutationRunner } from '../src/lib/mutation-runner.mjs';

const operator = { id: 'fb17df96-81ef-4b10-80d4-99521abf3e62', role: 'admin' };
const student = '00000000-0000-4000-8000-000000000002';
const key = '00000000-0000-4000-8000-000000000100';

test('wallet input uses explicit direction, preserves decimals and the existing amount limit', () => {
    assert.equal(walletAmount('10.5', 'credit'), 10.5);
    assert.equal(walletAmount('10.5', 'debit'), -10.5);
    assert.equal(walletAmount('.5', 'credit'), 0.5);
    assert.equal(walletAmount('1000000000', 'debit'), -1000000000);
    for (const invalid of ['', '0', '-10', 'Infinity', 'NaN', '1e3', '1,000', '10oops', '1000000001']) assert.equal(walletAmount(invalid, 'credit'), null);
    assert.equal(walletAmount('10', 'unsupported'), null);
});

test('unavailable and tiny wallet values are not presented as zero', () => {
    assert.equal(walletMoney(null), 'غير متاح');
    assert.equal(walletMoney(undefined), 'غير متاح');
    assert.equal(walletMoney(NaN), 'غير متاح');
    assert.equal(walletMoney(1e-30), '1e-30');
});

test('invalid adjustment values never reach the financial RPC', async () => {
    const db = { rpc() { assert.fail('Invalid adjustment reached SQL'); } };
    for (const payload of [
        { student_id: student, amount: 0 }, { student_id: student, amount: NaN },
        { student_id: student, amount: Infinity }, { student_id: student, amount: '10' },
        { student_id: student, amount: 1000000001 }, { student_id: 'bad-id', amount: 10 },
        { student_id: student, amount: 10, description: 'x'.repeat(501) },
    ]) await assert.rejects(executeAction(db, operator, { action: 'adjust-wallet', payload, key }), { status: 400 });
});

for (const amount of [10.5, -10.5]) test(`wallet adjustment ${amount} sends a delta and retry key, never a browser-computed balance`, async () => {
    let captured;
    const db = {
        from() { assert.fail('Financial changes must remain one RPC'); },
        async rpc(name, args) { captured = { name, args }; return { data: { balance: amount < 0 ? -5.5 : 15.5 } }; },
    };
    const payload = { student_id: student, amount, description: 'Fictional adjustment' };
    const result = await executeAction(db, operator, { action: 'adjust-wallet', payload, key });
    assert.equal(captured.name, 'uniride_admin_action_v1');
    assert.deepEqual(captured.args, { p_action: 'adjust-wallet', p_payload: payload, p_key: key });
    assert.equal('balance' in captured.args.p_payload, false);
    assert.equal(result.data.balance, amount < 0 ? -5.5 : 15.5);
});

test('missing financial migration has a safe actionable code across the service, route and client layers', async () => {
    const db = { async rpc() { return { error: { code: 'PGRST202' } }; } };
    let failure;
    try { await executeAction(db, operator, { action: 'adjust-wallet', payload: { student_id: student, amount: 10 }, key }); }
    catch (error) { failure = error; }
    assert.equal(failure?.code, 'FINANCIAL_SETUP_REQUIRED');
    const response = apiError(failure);
    assert.equal(response.status, 503);
    assert.match(response.headers.get('cache-control'), /no-store/);
    await assert.rejects(readApiResponse(response), error => error.status === 503 && error.code === 'FINANCIAL_SETUP_REQUIRED' && !error.message.includes('PGRST'));
});

test('uncertain wallet response keeps its key on network failure and malformed acknowledgement', async () => {
    const keys = []; let sequence = 0; let attempt = 0;
    const run = createMutationRunner({
        getSession: async () => ({ data: { session: { user: { id: 'a' }, access_token: 'fake-token' } } }),
        createKey: () => `operation-${++sequence}`,
        send: async ({ key }) => {
            keys.push(key); attempt += 1;
            if (attempt === 1) throw new TypeError('Fictional network loss');
            if (attempt === 2) return {};
            return { data: { balance: 10 } };
        },
    });
    const payload = { student_id: student, amount: 10, description: '' };
    await assert.rejects(run('adjust-wallet', payload), /network/);
    await assert.rejects(run('adjust-wallet', payload), { code: 'FINANCIAL_RESULT_UNCONFIRMED' });
    await run('adjust-wallet', payload);
    await run('adjust-wallet', payload);
    assert.deepEqual(keys, ['operation-1', 'operation-1', 'operation-1', 'operation-2']);
});

test('wallet acknowledgements cannot update the UI for a different signed-in account', async () => {
    let actor = 'a'; const keys = [];
    const run = createMutationRunner({
        getSession: async () => ({ data: { session: { user: { id: actor }, access_token: 'fake-token' } } }),
        createKey: () => 'original-key',
        send: async ({ key }) => { keys.push(key); actor = 'b'; return { data: { balance: 50 } }; },
    });
    await assert.rejects(run('adjust-wallet', { student_id: student, amount: 50 }), /تغيّر الحساب/);
    assert.deepEqual(keys, ['original-key']);
});
