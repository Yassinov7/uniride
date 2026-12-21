import { pushPayload } from '../../../src/lib/notifications.mjs';
// Pure orchestration: tested with fake DB/provider. No secrets or endpoints logged.
export async function dispatchBatch({ db, send, now = Date.now() }) {
    const claimed = await db.rpc('uniride_push_claim_v4');
    if (claimed.error) throw new Error('PUSH_QUEUE_UNAVAILABLE');
    const jobs = claimed.data || []; let accepted = 0, failed = 0, skipped = 0;
    // At most ten provider requests, bounded timeouts in the provider adapter.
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
