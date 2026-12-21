import { defaultExperiencePolicy, experiencePolicyError } from '../experience-policy.mjs';
export async function readExperiencePolicy(db, payload = null, version = null, legacy = false) {
    if (legacy && typeof db.rpc !== 'function') return { version: 0, policy: defaultExperiencePolicy };
    const { data, error } = await db.rpc('uniride_experience_policy_v5', { p_payload: payload, p_version: version });
    if (error) {
        if (legacy && ['PGRST202','42883'].includes(error.code)) return { version: 0, policy: defaultExperiencePolicy };
        if (['PGRST202','42883'].includes(error.code)) throw Object.assign(new Error('إعدادات المواعيد تحتاج تطبيق ترحيل v5 الجديد.'), { status: 503, expose: true });
        if (['P0001','23514','23502','22P02'].includes(error.code)) throw Object.assign(new Error(error.code === 'P0001' ? error.message : 'قيم المواعيد غير صالحة.'), { status: 409 });
        throw error;
    }
    if (!data || !Number.isSafeInteger(data.version) || experiencePolicyError(data.policy)) throw new Error('Invalid policy response');
    return data;
}
