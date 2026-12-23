import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { formatNotification, pushPayload, safeNotificationHref, validateSubscription } from '../src/lib/notifications.mjs';
import { notificationRead, notificationWrite } from '../src/lib/server/notifications.mjs';
import { apiError } from '../src/lib/server/auth.js';
import { readApiResponse } from '../src/lib/api-response.mjs';
import { dispatchBatch } from '../supabase/functions/push-dispatch/worker.mjs';
import { GET, POST } from '../src/app/api/notifications/route.js';
const id = '00000000-0000-4000-8000-000000000002', other = '00000000-0000-4000-8000-000000000003';
const context = { service_date: '2026-12-21', bus: 'باص النور', departure: '07:30:00', eta: '08:15:00', university: 'جامعة دمشق', driver: 'السائق أحمد', route_type: 'go', note: 'البوابة الرئيسية' };
test('notification API rejects unauthenticated reads/writes and cross-origin calls', async () => {
    const response = await GET(new Request('https://uniride.test/api/notifications'));
    assert.equal(response.status, 401); assert.equal(response.headers.get('cache-control'), 'private, no-store');
    const write = await POST(new Request('https://uniride.test/api/notifications', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })); assert.equal(write.status, 401);
    const cross = await POST(new Request('https://uniride.test/api/notifications', { method: 'POST', headers: { Origin: 'https://other.test', 'Content-Type': 'application/json' }, body: '{}' })); assert.equal(cross.status, 403);
});
test('assignment notification preserves bus, date, departure, estimated campus arrival and notes', () => {
    const n = formatNotification({ kind: 'ride_assigned', context });
    for (const phrase of ['باص النور', '7:30 صباحًا', '8:15 صباحًا', 'جامعة دمشق', 'السائق أحمد', 'البوابة الرئيسية']) assert.ok(n.body.includes(phrase), phrase);
    assert.match(n.body, /٢٠٢٦|2026/);
    assert.equal(n.href, '/student/next'); assert.match(n.body, /المتوقع/);
    const missing = formatNotification({ kind: 'ride_assigned', context: { route_type: 'return' } });
    assert.equal(missing.href, '/student/return'); assert.doesNotMatch(missing.body, /undefined|null|00:00|صفر/);
});
test('approved booking separates actual assignment without asking for removed timing inputs', () => {
    const n = formatNotification({ kind: 'request_approved', context: { dates: ['2026-12-21', '2026-12-22'] } });
    assert.doesNotMatch(n.body, /حدّد وقت انتهاء دوامك المتوقع/); assert.match(n.body, /التوزيع الفعلي/); assert.equal(n.href, '/student/next');
});
test('important business event templates have role-scoped destinations and no invented zero times', () => {
    for (const kind of ['request_rejected', 'request_new', 'return_ready', 'finish_changed', 'wallet_changed', 'ride_removed', 'ride_changed', 'test', 'ride_reminder', 'finish_reminder']) {
        const n = formatNotification({ kind, context: { ...context, dates: ['2026-12-21'], audience: kind === 'request_new' || kind === 'finish_changed' ? 'admin' : 'student', expected_finish: '14:30', amount: -10.5, description: 'أجرة الرحلة' } });
        assert.ok(n.title && n.body); assert.match(n.href, /^\/(admin|student)\//); assert.doesNotMatch(n.body, /undefined|NaN/);
    }
    assert.match(formatNotification({ kind: 'wallet_changed', context: { amount: 10.5 } }).title, /إضافة/);
    assert.match(formatNotification({ kind: 'wallet_changed', context: { amount: -10.5 } }).title, /خصم/);
    assert.match(formatNotification({ kind: 'return_ready', context: { audience: 'admin', student: 'ليلى' } }).body, /ليلى/);
});
test('push text is bounded by UTF-8 bytes while full inbox text remains available', () => {
    const event = { id, recipient_id: id, kind: 'request_approved', context: { dates: Array(50).fill('2026-12-21') } };
    const full = formatNotification(event).body, push = pushPayload(event);
    assert.ok(new TextEncoder().encode(push.body).length <= 2200); assert.ok(full.length > push.body.length);
    assert.doesNotMatch(pushPayload({ kind: 'wallet_changed', context: { amount: 999 }, recipient_id: id }, false).body, /999/);
});
test('notification links reject external URLs, another role, backslashes and encoded traversal', () => {
    for (const href of ['https://evil.test', '//evil.test/x', '/admin/users', '/student/../admin', '/student/%2e%2e/admin', '/student\\evil', '/student/next\n']) assert.equal(safeNotificationHref(href, 'student'), '/student/notifications');
    assert.equal(safeNotificationHref('/student/return#return-planning', 'student'), '/student/return#return-planning');
});
const sub = { device_id: id, endpoint: 'https://fcm.googleapis.com/fcm/send/fixture', keys: { p256dh: 'a'.repeat(87), auth: 'b'.repeat(22) }, detailed: true };
test('subscriptions allow known HTTPS push providers and reject SSRF targets or malformed keys', () => {
    assert.equal(validateSubscription(sub), true);
    for (const endpoint of ['http://fcm.googleapis.com/x', 'https://localhost/x', 'https://127.0.0.1/x', 'https://fcm.googleapis.com.evil.test/x', 'https://user@fcm.googleapis.com/x', 'https://fcm.googleapis.com:444/x']) assert.equal(validateSubscription({ ...sub, endpoint }), false);
    assert.equal(validateSubscription({ ...sub, keys: { ...sub.keys, auth: 'short' } }), false);
    assert.equal(validateSubscription({ ...sub, device_id: 'invented' }), false);
});
test('notification mutations never accept recipient overrides or arbitrary broadcasts', async () => {
    const calls = []; const db = { rpc: async (...args) => { calls.push(args); return { data: { saved: true } }; } };
    for (const body of [{ action: 'subscribe', payload: { ...sub, recipient_id: other } }, { action: 'broadcast', payload: {} }, { action: 'read', payload: { id: 'bad' } }]) await assert.rejects(notificationWrite(db, { id }, body, true));
    assert.equal(calls.length, 0);
    await notificationWrite(db, { id }, { action: 'subscribe', payload: sub }, true);
    assert.equal(calls[0][0], 'uniride_notifications_v4'); assert.equal(calls[0][1].p_payload.recipient_id, undefined);
});
test('unconfigured push fails closed but read/unsubscribe remain available', async () => {
    const db = { rpc: async () => ({ data: { saved: true } }) };
    await assert.rejects(notificationWrite(db, { id }, { action: 'subscribe', payload: sub }, false), e => e.status === 503);
    assert.equal((await notificationWrite(db, { id }, { action: 'unsubscribe', payload: { device_id: id } }, false)).saved, true);
});
test('inbox pagination validates page and uses caller RPC, not a supplied student id', async () => {
    const calls = []; const db = { rpc: async (...args) => { calls.push(args); return { data: { data: [{ kind: 'test', context: {} }], count: 1 } }; } };
    const n = await notificationRead(db, { id }, new URLSearchParams({ page: '2', student_id: other, unread: '1' }));
    assert.deepEqual(calls[0][1].p_payload, { page: 2, unread: true }); assert.match(n.data[0].title, /تعمل بنجاح/);
    await assert.rejects(notificationRead(db, { id }, new URLSearchParams({ page: '-1' })));
});
test('missing notification migration stays friendly across server and client without hiding other errors', async () => {
    const db = { rpc: async () => ({ error: { code: 'PGRST202' } }) };
    let error; try { await notificationRead(db, { id }, new URLSearchParams()); } catch (e) { error = e; }
    assert.equal(error.code, 'NOTIFICATIONS_SETUP_REQUIRED');
    await assert.rejects(readApiResponse(apiError(error)), e => e.code === 'NOTIFICATIONS_SETUP_REQUIRED' && !e.message.includes('PGRST'));
});
function job(n = 0) { return { id: `${id}-${n}`, lease_token: 'lease', detailed: true, notification: { id, recipient_id: id, kind: 'ride_assigned', context, scope_key: 'ride', expires_at: '2030-01-01T10:00:00Z' }, subscription: sub }; }
test('worker records provider acceptance, retries errors and treats dead endpoints separately', async () => {
    const jobs = [job(0), job(1), job(2)]; const finished = [];
    const db = { rpc: async (name, p) => name.includes('claim') ? { data: jobs } : name.includes('check') ? { data: true } : (finished.push(p), { data: null }) };
    const result = await dispatchBatch({ db, now: Date.parse('2029-01-01'), send: async (_, payload, options) => { assert.ok(options.TTL <= 3600 && options.timeout === 8000); assert.equal(JSON.parse(payload).recipient_id, id); if (finished.length === 0) return { statusCode: 201 }; return { statusCode: 201 }; } });
    assert.equal(result.accepted, 3); assert.ok(finished.every(x => x.p_code === 201 && x.p_token === 'lease'));
    for (const code of [410, 429, 503, 0]) {
        finished.length = 0;
        const r = await dispatchBatch({ db: { rpc: async (name, p) => name.includes('claim') ? { data: [job()] } : name.includes('check') ? { data: true } : (finished.push(p), {}) }, now: 0, send: async () => { throw { statusCode: code }; } });
        assert.equal(r.failed, 1); assert.equal(finished[0].p_code, code);
    }
});
test('worker never sends stale/cancelled events and surfaces DB acknowledgement failures', async () => {
    let sent = 0;
    const db = { rpc: async name => name.includes('claim') ? { data: [job()] } : { data: false } };
    assert.equal((await dispatchBatch({ db, send: async () => { sent++; } })).skipped, 1); assert.equal(sent, 0);
    await assert.rejects(dispatchBatch({ db: { rpc: async name => name.includes('claim') ? { data: [job()] } : name.includes('check') ? { data: true } : { error: {} } }, now: 0, send: async () => ({ statusCode: 201 }) }), /ACK_UNAVAILABLE/);
});
function serviceWorker() {
    const handlers = {}, shown = [], navigated = []; let account = null;
    const transaction = mode => {
        const tx = { objectStore: () => ({ get: () => { const op = {}; queueMicrotask(() => { op.result = account; op.onsuccess?.(); tx.oncomplete?.(); }); return op; }, put: value => { const op = {}; queueMicrotask(() => { account = value; op.onsuccess?.(); tx.oncomplete?.(); }); return op; } }) }; return tx;
    };
    const self = { location: { origin: 'https://uniride.test' }, addEventListener: (type, fn) => { handlers[type] = fn; }, registration: { showNotification: async (title, options) => shown.push({ title, ...options }), getNotifications: async () => [] }, clients: { matchAll: async () => [], openWindow: async href => navigated.push(href) } };
    const indexedDB = { open: () => { const op = {}; queueMicrotask(() => { op.result = { transaction: (_, mode) => transaction(mode), close() {} }; op.onsuccess(); }); return op; } };
    vm.runInNewContext(fs.readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8'), { self, indexedDB, URL, Date });
    async function fire(type, event) { let task; handlers[type]({ ...event, waitUntil: promise => { task = promise; } }); await task; }
    return { shown, navigated, fire, bind: async value => fire('message', { source: { url: 'https://uniride.test/student' }, data: { type: 'UNIRIDE_PUSH_ACCOUNT', account: value }, ports: [{ postMessage() {} }] }) };
}
test('service worker shows rich text only for bound account and clears it on logout', async () => {
    const sw = serviceWorker(); await sw.bind({ id, role: 'student' });
    const data = { title: 'الباص', body: 'تفاصيل خاصة', recipient_id: id, href: '/student/return#return-planning' };
    await sw.fire('push', { data: { json: () => data } }); assert.equal(sw.shown[0].body, 'تفاصيل خاصة'); assert.match(sw.shown[0].data.href, /#return-planning$/);
    await sw.bind(null); await sw.fire('push', { data: { json: () => data } }); assert.doesNotMatch(sw.shown[1].body, /تفاصيل خاصة/);
    await sw.bind({ id: other, role: 'student' }); await sw.fire('push', { data: { json: () => data } }); assert.doesNotMatch(sw.shown[2].body, /تفاصيل خاصة/);
});
test('service worker blocks cross-role/external clicks and stale account notifications', async () => {
    const sw = serviceWorker(); await sw.bind({ id, role: 'student' });
    for (const href of ['https://evil.test', '/admin/users']) { await sw.fire('push', { data: { json: () => ({ title: 't', body: 'b', recipient_id: id, href }) } }); assert.equal(sw.shown.at(-1).data.href, '/student/notifications'); }
    await sw.bind({ id: other, role: 'student' });
    await sw.fire('notificationclick', { notification: { close() {}, data: { recipient_id: id, href: '/student/next' } } });
    assert.equal(sw.navigated[0], '/auth-redirect');
});
test('expired push does not display its stale schedule', async () => {
    const sw = serviceWorker(); await sw.bind({ id, role: 'student' });
    await sw.fire('push', { data: { json: () => ({ recipient_id: id, title: 'قديم', body: 'موعد قديم خاص', expires_at: '2000-01-01T00:00:00Z' }) } });
    assert.doesNotMatch(sw.shown[0].body, /موعد قديم خاص/); assert.equal(sw.shown[0].data.href, '/auth-redirect');
});

test('push click carries only a same-account read marker and preserves destination query/hash', async () => {
    const sw = serviceWorker(); await sw.bind({ id, role: 'student' });
    const notice = '12345678-1234-4234-8234-123456789abc';
    await sw.fire('push', { data: { json: () => ({ recipient_id: id, notification_id: notice, href: '/student/next?tab=go#details', body: 'رحلة ١٢', title: 'باص ٢' }) } });
    assert.equal(sw.shown.at(-1).body, 'رحلة 12');
    await sw.fire('notificationclick', { notification: { close() {}, data: sw.shown.at(-1).data } });
    const url = new URL(sw.navigated.at(-1), 'https://uniride.test');
    assert.equal(url.pathname, '/student/next'); assert.equal(url.searchParams.get('notice'), notice); assert.equal(url.searchParams.get('notice_owner'), id); assert.equal(url.searchParams.get('tab'), 'go'); assert.equal(url.hash, '#details');
    await sw.bind({ id: other, role: 'student' });
    await sw.fire('notificationclick', { notification: { close() {}, data: sw.shown.at(-1).data } });
    assert.equal(sw.navigated.at(-1), '/auth-redirect');
});
