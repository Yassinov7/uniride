import test from 'node:test';
import assert from 'node:assert/strict';
import { dispatchQueue, boundedPushFetch, PUSH_V11 } from '../supabase/functions/push-dispatch/worker.mjs';
import { readData } from '../src/lib/server/data.mjs';
const now = Date.parse('2026-12-22T11:00:00Z');
function fixture(count, { cap = 20, invalid = new Set(), ackError = false } = {}) {
    const jobs = Array.from({ length: count }, (_, i) => ({ id: `job-${i}`, lease_token: `token-${i}`, detailed: true, subscription: { device: i }, notification: { id: `notice-${Math.floor(i / 2)}`, recipient_id: `student-${Math.floor(i / 2)}`, kind: 'test', context: {}, expires_at: '2030-01-01T10:00:00Z', scope_key: `scope-${i}` }, status: 'pending' }));
    const slots = [false,false], calls = [], finishes = [];
    let active = 0, peak = 0;
    const sent = new Set();
    const db = { rpc: async (name, args) => {
        calls.push({ name, args });
        if (name === 'uniride_push_worker_acquire_v11') { const slot = slots.indexOf(false); if (slot < 0) return { data: null }; slots[slot] = true; return { data: { slot: slot + 1, token: `runner-${slot}` } }; }
        if (name === 'uniride_push_worker_release_v11') { assert.equal(args.p_token, `runner-${args.p_slot - 1}`); slots[args.p_slot - 1] = false; return { data: { released: true } }; }
        if (name === 'uniride_push_claim_v11') { const selected = jobs.filter(job => job.status === 'pending').slice(0, Math.min(cap, args.p_limit)); for (const job of selected) job.status = 'sending'; return { data: selected }; }
        if (name === 'uniride_push_check_batch_v11') return { data: args.p_jobs.map(job => ({ id: job.id, valid: !invalid.has(job.id) })) };
        if (name === 'uniride_push_finish_batch_v11') {
            if (ackError) return { error: { code: 'offline' } };
            for (const receipt of args.p_results) { finishes.push(receipt); jobs.find(job => job.id === receipt.id).status = receipt.code === 499 ? 'cancelled' : receipt.code >= 200 && receipt.code < 300 ? 'sent' : 'retry-later'; }
            return { data: { processed: args.p_results.length } };
        }
        assert.fail(name);
    } };
    const send = async (subscription, payload, options) => {
        assert.equal(sent.has(subscription.device), false, 'A device job must not be sent twice');
        sent.add(subscription.device); active++; peak = Math.max(peak, active);
        assert.equal(options.timeout, 8000); assert.ok(options.TTL > 0);
        assert.equal(JSON.parse(payload).recipient_id, `student-${Math.floor(subscription.device / 2)}`);
        await new Promise(resolve => setTimeout(resolve, 1)); active--; return { statusCode: 201 };
    };
    return { db, send, jobs, slots, calls, finishes, sent, peak: () => peak };
}

test('400 accounts × two devices drain 800 jobs in immediate bounded rounds with 220 RPCs and no real messages', async () => {
    const f = fixture(800); let accepted = 0, busy = 0;
    for (let round = 0; f.jobs.some(job => job.status === 'pending'); round++) {
        assert.ok(round < 10);
        const results = await Promise.all(Array.from({ length: 3 }, () => dispatchQueue({ db: f.db, send: f.send, clock: () => now })));
        accepted += results.reduce((sum, result) => sum + result.accepted, 0);
        busy += results.filter(result => result.busy).length;
    }
    assert.equal(accepted, 800); assert.equal(f.sent.size, 800); assert.equal(busy, 4);
    assert.equal(f.calls.length, 220);
    assert.ok(f.peak() > 10 && f.peak() <= 20);
    assert.ok(f.jobs.every(job => job.status === 'sent')); assert.deepEqual(f.slots, [false,false]);
});

test('low API caps and partial final claims preserve the 100-job invocation bound without leaving unsent claimed jobs', async () => {
    const f = fixture(130, { cap: 15 });
    const first = await dispatchQueue({ db: f.db, send: f.send, clock: () => now });
    assert.equal(first.claimed, PUSH_V11.maxJobs); assert.equal(first.accepted, 100);
    assert.equal(f.jobs.filter(job => job.status === 'pending').length, 30);
    assert.equal(f.jobs.filter(job => job.status === 'sending').length, 0);
    assert.equal((await dispatchQueue({ db: f.db, send: f.send, clock: () => now })).accepted, 30);
});

test('a 1000-job backlog drains through bounded continuations without increasing the claimed batch or concurrency', async () => {
    const f = fixture(1000);
    for (let round = 0; f.jobs.some(job => job.status === 'pending'); round++) {
        assert.ok(round < 10);
        await Promise.all([0,1].map(() => dispatchQueue({ db: f.db, send: f.send, clock: () => now })));
    }
    assert.equal(f.sent.size, 1000); assert.ok(f.peak() <= 20); assert.equal(f.calls.length, 270);
});

test('a time budget ends between claims, after acknowledging every job already leased', async () => {
    const f = fixture(80); let elapsed = 0;
    const rpc = f.db.rpc;
    f.db.rpc = async (name, args) => { const result = await rpc(name, args); if (name === 'uniride_push_finish_batch_v11') elapsed = 50000; return result; };
    const result = await dispatchQueue({ db: f.db, send: f.send, clock: () => now + elapsed });
    assert.equal(result.claimed, 20); assert.equal(result.accepted, 20); assert.equal(f.jobs.filter(job => job.status === 'sending').length, 0);
});

test('stale notifications are cancelled before send, temporary provider errors stay separate, and acknowledgement failures release the runner', async () => {
    const f = fixture(4, { invalid: new Set(['job-0']) });
    f.jobs[1].notification.expires_at = '2000-01-01T00:00:00Z';
    const result = await dispatchQueue({ db: f.db, send: async () => { throw { statusCode: 429 }; }, clock: () => now });
    assert.equal(result.skipped, 2); assert.equal(result.failed, 2);
    assert.deepEqual(f.finishes.map(receipt => receipt.code), [499,499,429,429]);
    const broken = fixture(20, { ackError: true });
    await assert.rejects(() => dispatchQueue({ db: broken.db, send: broken.send, clock: () => now }), /PUSH_ACK_UNAVAILABLE/);
    assert.deepEqual(broken.slots, [false,false]);
    assert.ok(broken.jobs.every(job => job.status === 'sending'));
});

test('busy draining rechecks scheduled reminders so short trip reminders need not wait for an available Cron runner', async () => {
    const f = fixture(60); let elapsed = 0;
    const rpc = f.db.rpc;
    f.db.rpc = async (name, args) => { const result = await rpc(name, args); if (name === 'uniride_push_finish_batch_v11') elapsed += 8000; return result; };
    await dispatchQueue({ db: f.db, send: f.send, clock: () => now + elapsed });
    assert.deepEqual(f.calls.filter(call => call.name === 'uniride_push_claim_v11').map(call => call.args.p_prepare), [true,true,true]);
});

test('malformed group validation fails closed without contacting the provider', async () => {
    const f = fixture(2); const rpc = f.db.rpc;
    f.db.rpc = async (name, args) => name === 'uniride_push_check_batch_v11' ? { data: [{ id: 'foreign', valid: true }, { id: 'foreign', valid: true }] } : rpc(name, args);
    await assert.rejects(() => dispatchQueue({ db: f.db, send: () => assert.fail('Unexpected provider call'), clock: () => now }), /PUSH_QUEUE_UNAVAILABLE/);
    assert.deepEqual(f.slots, [false,false]);
});

test('pre-migration workers use the existing protocol only for a missing RPC, not for database failures', async () => {
    const calls = [];
    const db = { rpc: async name => { calls.push(name); return name === 'uniride_push_worker_acquire_v11' ? { error: { code: 'PGRST202' } } : { data: [] }; } };
    assert.equal((await dispatchQueue({ db, send: () => assert.fail('Unexpected provider') })).legacy, true);
    assert.deepEqual(calls, ['uniride_push_worker_acquire_v11','uniride_push_claim_v4']);
    await assert.rejects(() => dispatchQueue({ db: { rpc: async () => ({ error: { code: 'XX000' } }) }, send: () => assert.fail('Unexpected provider') }), /PUSH_QUEUE_UNAVAILABLE/);
});

test('database deadlines cover headers and body without retrying an uncertain request', async () => {
    let calls = 0;
    const headers = boundedPushFetch((_input, options) => new Promise((resolve, reject) => { calls++; options.signal.addEventListener('abort', () => reject(new Error('timeout')), { once: true }); }), 10);
    await assert.rejects(() => headers('https://fixture.invalid'), /timeout/); assert.equal(calls, 1);
    const body = boundedPushFetch(async (_input, options) => new Response(new ReadableStream({ start(controller) { options.signal.addEventListener('abort', () => controller.error(new Error('body timeout')), { once: true }); } })), 10);
    await assert.rejects(() => body('https://fixture.invalid'), /body timeout/);
});

test('queue health is admin-only and never takes a caller-selected recipient or endpoint', async () => {
    await assert.rejects(() => readData({}, { role: 'student' }, 'admin-push-health', new URLSearchParams()), { status: 403 });
    const calls = []; const db = { rpc: async (...args) => { calls.push(args); return { data: { pending: 0 } }; } };
    await readData(db, { role: 'admin' }, 'admin-push-health', new URLSearchParams({ recipient: 'other', endpoint: 'ignored' }));
    assert.deepEqual(calls, [['uniride_push_health_v11']]);
});
