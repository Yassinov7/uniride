import { authenticate, apiError } from '@/lib/server/auth';
import { badRequest } from '@/lib/server/data.mjs';
import { executeAction } from '@/lib/server/actions.mjs';
import { changeOwnPassword } from '@/lib/server/profile-password.mjs';
export const dynamic = 'force-dynamic';

async function readBody(request) {
    const reader = request.body?.getReader();
    if (!reader) throw badRequest('الطلب فارغ');
    const decoder = new TextDecoder();
    let size = 0;
    let text = '';
    for (;;) {
        const { done, value } = await reader.read();
        if (done) return text + decoder.decode();
        size += value.byteLength;
        if (size > 20000) {
            await reader.cancel();
            throw badRequest('الطلب كبير جدًا');
        }
        text += decoder.decode(value, { stream: true });
    }
}

export async function POST(request) {
    try {
        const origin = request.headers.get('origin');
        if (origin && origin !== new URL(request.url).origin) throw Object.assign(new Error('غير مصرح'), { status: 403 });
        if (!request.headers.get('content-type')?.startsWith('application/json')) throw badRequest('نوع الطلب غير صالح');
        const raw = await readBody(request);
        const body = JSON.parse(raw);
        if (!body || typeof body !== 'object' || Array.isArray(body)) throw badRequest('الطلب غير صالح');
        const { db, user } = await authenticate(request, { allowedRoles: ['admin', 'student', 'driver'] });
        const result = await executeAction(db, user, body, {
            changePassword: password => changeOwnPassword({
                url: process.env.NEXT_PUBLIC_SUPABASE_URL, apiKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
                token: request.headers.get('authorization').slice(7), userId: user.id, password,
            }),
        });
        return Response.json(result, { headers: { 'Cache-Control': 'private, no-store' } });
    } catch (error) {
        if (error instanceof SyntaxError) return apiError(badRequest('صيغة الطلب غير صالحة'));
        return apiError(error);
    }
}
