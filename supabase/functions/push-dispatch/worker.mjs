import { pushPayload } from '../../../src/lib/notifications.mjs';
// Pure orchestration: tested with fake DB/provider. No secrets or endpoints logged.
export async function dispatchBatch({ db, send, now = Date.now() }) {
    const claimed = await db.rpc('uniride_push_claim_v4');
    if (claimed.error) throw new Error('PUSH_QUEUE_UNAVAILABLE');
    const jobs = claimed.data || []; let accepted = 0, failed = 0, skipped = 0;
    // v6 claims up to fifty jobs, five concurrent provider requests per group.
    for (let offset = 0; offset < jobs.length; offset += 5) await Promise.all(jobs.slice(offset, offset + 5).map(async job => {
        const valid = await db.rpc('uniride_push_check_v4', { p_id: job.id, p_token: job.lease_token });
        if (valid.error) throw new Error('PUSH_QUEUE_UNAVAILABLE');
        if (!valid.data || Date.parse(job.notification.expires_at) <= now) {
            const cancelled = await db.rpc('uniride_push_finish_v4', { p_id: job.id, p_token: job.lease_token, p_code: 499 });
            if (cancelled.error) throw new Error('PUSH_ACK_UNAVAILABLE'); skipped++; return;
        }
        let code;
        try {
            const result = await send(job.subscription, JSON.stringify(pushPayload(job.notification, job.detailed)), {
                TTL: Math.max(1, Math.min(3600, Math.floor((Date.parse(job.notification.expires_at) - now) / 1000))), urgency: 'normal', timeout: 8000,
            });
            code = Number(result?.statusCode) || 0;
        } catch (error) { code = Number(error.statusCode) || 0; }
        const finished = await db.rpc('uniride_push_finish_v4', { p_id: job.id, p_token: job.lease_token, p_code: code });
        if (finished.error) throw new Error('PUSH_ACK_UNAVAILABLE');
        if (code >= 200 && code < 300) accepted++; else failed++;
    }));
    return { claimed: jobs.length, accepted, failed, skipped };
}

// Small claims keep every unsent job inside its lease. Bounds also leave room
// for database/provider delays within the Edge worker's lifetime.
export const PUSH_V11 = Object.freeze({ concurrency: 10, claimSize: 20, maxJobs: 100, budgetMs: 45000, prepareEveryMs: 15000 });
const missing = error => ['PGRST202', '42883'].includes(error?.code);
export async function dispatchQueue({ db, send, clock = () => Date.now() }) {
    const lease = await db.rpc('uniride_push_worker_acquire_v11');
    // Deploy the worker first: the existing single-batch Cron stays functional
    // until the new migration is installed. Other failures never downgrade.
    if (missing(lease.error)) return { ...await dispatchBatch({ db, send, now: clock() }), legacy: true };
    if (lease.error) throw new Error('PUSH_QUEUE_UNAVAILABLE');
    if (lease.data === null) return { busy: true, claimed: 0, accepted: 0, failed: 0, skipped: 0 };
    if (!lease.data?.token || ![1,2].includes(lease.data.slot)) throw new Error('PUSH_WORKER_LEASE_INVALID');
    const started = clock();
    const result = { claimed: 0, accepted: 0, failed: 0, skipped: 0, batches: 0, duration_ms: 0 };
    let failure;
    let preparedAt = -Infinity;
    try {
        while (result.claimed < PUSH_V11.maxJobs && clock() - started < PUSH_V11.budgetMs) {
            const limit = Math.min(PUSH_V11.claimSize, PUSH_V11.maxJobs - result.claimed);
            const prepare = clock() - preparedAt >= PUSH_V11.prepareEveryMs;
            const batch = await db.rpc('uniride_push_claim_v11', { p_prepare: prepare, p_limit: limit });
            if (batch.error || !Array.isArray(batch.data) || batch.data.length > limit) throw new Error('PUSH_QUEUE_UNAVAILABLE');
            if (prepare) preparedAt = clock();
            if (!batch.data.length) break;
            result.batches++; result.claimed += batch.data.length;
            for (let offset = 0; offset < batch.data.length; offset += PUSH_V11.concurrency) {
                const group = batch.data.slice(offset, offset + PUSH_V11.concurrency);
                const proof = group.map(job => ({ id: job.id, token: job.lease_token }));
                const validation = await db.rpc('uniride_push_check_batch_v11', { p_jobs: proof });
                if (validation.error || !Array.isArray(validation.data) || validation.data.length !== group.length) throw new Error('PUSH_QUEUE_UNAVAILABLE');
                const allowed = new Map(validation.data.map(item => [item.id, item.valid]));
                if (allowed.size !== group.length || group.some(job => typeof allowed.get(job.id) !== 'boolean')) throw new Error('PUSH_QUEUE_UNAVAILABLE');
                const receipts = await Promise.all(group.map(async job => {
                    const expires = Date.parse(job.notification?.expires_at);
                    if (!allowed.get(job.id) || !Number.isFinite(expires) || expires <= clock()) { result.skipped++; return { id: job.id, token: job.lease_token, code: 499 }; }
                    let code;
                    try {
                        const response = await send(job.subscription, JSON.stringify(pushPayload(job.notification, job.detailed)), {
                            TTL: Math.max(1, Math.min(3600, Math.floor((expires - clock()) / 1000))), urgency: 'normal', timeout: 8000,
                        });
                        code = Number(response?.statusCode) || 0;
                    } catch (error) { code = Number(error?.statusCode) || 0; }
                    if (!Number.isInteger(code) || code < 0 || code > 599) code = 0;
                    if (code >= 200 && code < 300) result.accepted++; else result.failed++;
                    return { id: job.id, token: job.lease_token, code };
                }));
                const finished = await db.rpc('uniride_push_finish_batch_v11', { p_results: receipts });
                if (finished.error || finished.data?.processed !== receipts.length) throw new Error('PUSH_ACK_UNAVAILABLE');
            }
        }
    } catch (error) { failure = error; }
    // Release and continuation happen together in PostgreSQL. Unfinished claims
    // keep their lease; Cron recovers them rather than cancelling unsent work.
    const released = await db.rpc('uniride_push_worker_release_v11', { p_slot: lease.data.slot, p_token: lease.data.token });
    if (failure) throw failure;
    if (released.error || released.data?.released !== true) throw new Error('PUSH_WORKER_RELEASE_UNAVAILABLE');
    result.duration_ms = Math.max(0, clock() - started);
    return result;
}

// Bound headers AND body reads; do not retry an uncertain database operation.
export function boundedPushFetch(fetcher, timeoutMs = 10000) {
    return async (input, options = {}) => {
        const controller = new AbortController();
        const abort = () => controller.abort();
        if (options.signal?.aborted) abort(); else options.signal?.addEventListener('abort', abort, { once: true });
        const timer = setTimeout(abort, timeoutMs);
        try {
            const response = await fetcher(input, { ...options, signal: controller.signal });
            const body = await response.arrayBuffer();
            const headers = new Headers(response.headers);
            headers.delete('content-encoding'); headers.delete('content-length');
            return new Response([204,205,304].includes(response.status) ? null : body, { status: response.status, statusText: response.statusText, headers });
        } finally { clearTimeout(timer); options.signal?.removeEventListener('abort', abort); }
    };
}
