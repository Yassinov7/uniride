import test from 'node:test';
import assert from 'node:assert/strict';
import { formatNotification, pushPayload } from '../src/lib/notifications.mjs';
import { dispatchBatch } from '../supabase/functions/push-dispatch/worker.mjs';
const event = { id: 'notice', recipient_id: 'student', kind: 'wallet_debt_reminder', scope_key: 'debt:daily:2026-12-22', expires_at: '2026-12-22T21:00:00Z', context: { balance: '-12500.5', reminder_date: '2026-12-22', deadline_date: '2026-12-24' } };

test('daily debt notice explains actual amount, Thursday deadline and manual confirmation with payment destination', () => {
    const notice = formatNotification(event);
    assert.equal(notice.href, '/student/wallet/payment');
    assert.ok(notice.body.includes((12500.5).toLocaleString('ar-SY', { maximumFractionDigits: 20 })));
    assert.match(notice.body, /قبل نهاية يوم الخميس/);
    assert.match(notice.body, /إثبات الدفع للمشرف/);
    assert.match(notice.body, /وقت التذكير/);
});

test('debt privacy mode hides financial details and tiny debts are never rounded into a zero payment', () => {
    const privatePush = pushPayload(event, false);
    assert.doesNotMatch(privatePush.body, /المستحق|الخميس|12500|١٢/);
    assert.equal(privatePush.href, '/student/wallet/payment');
    assert.ok(formatNotification({ ...event, context: { ...event.context, balance: '-0.000000000000000000000000000001' } }).body.includes('1e-30'));
    for (const balance of [null, 'NaN', 'Infinity', '0', '10']) assert.match(formatNotification({ ...event, context: { ...event.context, balance } }).body, /مراجعة المبلغ/);
});

test('worker does not send a debt notice rejected by current-wallet check after payment', async () => {
    let sent = 0; const acknowledgements = [];
    const db = { rpc: async (name, args) => {
        if (name === 'uniride_push_claim_v4') return { data: [{ id: 'job', lease_token: 'lease', notification: event, detailed: true, subscription: {} }] };
        if (name === 'uniride_push_check_v4') return { data: false };
        acknowledgements.push(args); return { data: null };
    } };
    const result = await dispatchBatch({ db, now: Date.parse('2026-12-22T11:00:00Z'), send: async () => { sent++; return { statusCode: 201 }; } });
    assert.equal(sent, 0); assert.equal(result.skipped, 1); assert.equal(acknowledgements[0].p_code, 499);
});
