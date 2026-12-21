import { authenticate, apiError } from '@/lib/server/auth';
import { uploadBusPhoto } from '@/lib/server/buses.mjs';
export const dynamic = 'force-dynamic';
export async function POST(request) {
    try {
        const origin = request.headers.get('origin');
        if (origin && origin !== new URL(request.url).origin) throw Object.assign(new Error('غير مسموح.'), { status: 403 });
        const { db, user } = await authenticate(request);
        return Response.json(await uploadBusPhoto(db, user, request), { headers: { 'Cache-Control': 'private, no-store' } });
    } catch (error) { return apiError(error); }
}
