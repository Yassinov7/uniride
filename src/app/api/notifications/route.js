import { authenticate, apiError } from '@/lib/server/auth';
import { notificationRead, notificationWrite } from '@/lib/server/notifications.mjs';
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store' };
const configured = () => /^[A-Za-z0-9_-]{87}$/.test(process.env.NEXT_PUBLIC_WEB_PUSH_PUBLIC_KEY || '') && process.env.WEB_PUSH_ENABLED === 'true';
export async function GET(request) {
    try {
        const { db, user } = await authenticate(request, { allowedRoles: ['admin','student','driver'] });
        return Response.json({ ...await notificationRead(db, user, new URL(request.url).searchParams), pushConfigured: configured(), publicKey: configured() ? process.env.NEXT_PUBLIC_WEB_PUSH_PUBLIC_KEY : null }, { headers });
    } catch (error) { return apiError(error); }
}
export async function POST(request) {
    try {
        if (request.headers.get('origin') && request.headers.get('origin') !== new URL(request.url).origin) throw Object.assign(new Error('طلب غير مسموح.'), { status: 403 });
        if (!request.headers.get('content-type')?.startsWith('application/json')) throw Object.assign(new Error('نوع الطلب غير صالح.'), { status: 400 });
        const { db, user } = await authenticate(request, { allowedRoles: ['admin','student','driver'] });
        const reader = request.body?.getReader(); let raw = ''; let size = 0; const decoder = new TextDecoder();
        if (!reader) throw new SyntaxError();
        for (;;) { const { done, value } = await reader.read(); if (done) break; size += value.byteLength; if (size > 6000) { await reader.cancel(); throw Object.assign(new Error('الطلب أكبر من المسموح.'), { status: 413 }); } raw += decoder.decode(value, { stream: true }); }
        return Response.json(await notificationWrite(db, user, JSON.parse(raw + decoder.decode()), configured()), { headers });
    } catch (error) { return apiError(error instanceof SyntaxError ? Object.assign(new Error('صيغة الطلب غير صالحة.'), { status: 400 }) : error); }
}
