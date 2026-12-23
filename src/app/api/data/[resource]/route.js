import { authenticate, apiError } from '@/lib/server/auth';
import { readData } from '@/lib/server/data.mjs';

export const dynamic = 'force-dynamic';

export async function GET(request, context) {
    try {
        const { db, user } = await authenticate(request, { allowedRoles: ['admin', 'student', 'driver'] });
        const { resource } = await context.params;
        const data = await readData(db, user, resource, new URL(request.url).searchParams);
        return Response.json(data, { headers: { 'Cache-Control': 'private, no-store' } });
    } catch (error) {
        return apiError(error);
    }
}
