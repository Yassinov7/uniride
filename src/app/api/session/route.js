import { authenticate, apiError } from '@/lib/server/auth';
export const dynamic = 'force-dynamic';

export async function GET(request) {
    try {
        const { user } = await authenticate(request, { profileFields: 'id,role,full_name,gender,phone,university_id,location_id,created_at', allowedRoles: ['admin', 'student', 'driver'] });
        return Response.json({ user }, { headers: { 'Cache-Control': 'private, no-store' } });
    } catch (error) { return apiError(error); }
}
