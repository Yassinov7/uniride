import { createClient } from 'npm:@supabase/supabase-js@2.50.2';
import webpush from 'npm:web-push@3.6.7';
import { dispatchQueue, boundedPushFetch } from './worker.mjs';
declare const EdgeRuntime: { waitUntil(task: Promise<unknown>): void };

Deno.serve(async (request: Request) => {
    const secret = Deno.env.get('PUSH_DISPATCH_SECRET');
    if (!secret || request.headers.get('x-push-secret') !== secret) return new Response('Unauthorized', { status: 401 });
    if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 });
    const publicKey = Deno.env.get('WEB_PUSH_PUBLIC_KEY');
    const privateKey = Deno.env.get('WEB_PUSH_PRIVATE_KEY');
    const subject = Deno.env.get('WEB_PUSH_SUBJECT');
    if (!publicKey || !privateKey || !subject) return new Response('Push not configured', { status: 503 });
    let stage = 'PUSH_CONFIG_INVALID';
    try {
        webpush.setVapidDetails(subject, publicKey, privateKey);
        stage = 'PUSH_DATABASE_CONFIG_INVALID';
        const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: boundedPushFetch(fetch) } });
        stage = 'PUSH_BATCH_UNAVAILABLE';
        // Keep processing beyond the Cron HTTP timeout, using the supported
        // Supabase background lifetime rather than an untracked promise.
        const task = dispatchQueue({ db, send: (subscription: object, payload: string, options: object) => webpush.sendNotification(subscription, payload, options) });
        EdgeRuntime.waitUntil(task.then(result => { console.info('Push batch completed', result); }).catch((error: unknown) => {
            const allowed = ['PUSH_QUEUE_UNAVAILABLE','PUSH_ACK_UNAVAILABLE','PUSH_WORKER_LEASE_INVALID','PUSH_WORKER_RELEASE_UNAVAILABLE'];
            const code = error instanceof Error && allowed.includes(error.message) ? error.message : 'PUSH_BATCH_UNAVAILABLE';
            console.error('Push background batch failed; queue will retry.', { code });
        }));
        return Response.json({ accepted: true }, { status: 202, headers: { 'Cache-Control': 'no-store' } });
    } catch (error) {
        const known = ['PUSH_QUEUE_UNAVAILABLE', 'PUSH_ACK_UNAVAILABLE'];
        const code = error instanceof Error && known.includes(error.message) ? error.message : stage;
        console.error('Push worker failed', { code });
        return Response.json({ error: code }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
    }
});
