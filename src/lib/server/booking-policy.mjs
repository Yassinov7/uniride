import { bookingPolicyError } from '../booking-policy.mjs';
export async function bookingPolicyRpc(db, policy = null, version = null) {
    const { data, error } = await db.rpc('uniride_booking_policy_draft_v14', { p_policy: policy, p_version: version });
    if (error) {
        if (['PGRST202','42883'].includes(error.code)) throw Object.assign(new Error('إعداد مسودة سياسة الحجز يحتاج الترحيل v14.'), { status: 503, expose: true, code: 'BOOKING_POLICY_SETUP_REQUIRED' });
        if (error.code === 'P0001') throw Object.assign(new Error(error.message), { status: 409 });
        throw error;
    }
    if (!data || data.active !== false || data.status !== 'draft' || !Number.isSafeInteger(data.version) || data.version < 1 || bookingPolicyError(data.policy)) throw new Error('Invalid booking policy response');
    return { data };
}
