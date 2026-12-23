export function experienceError(error) {
    if (['PGRST202','PGRST205','42P01','42883'].includes(error?.code)) return Object.assign(new Error('يلزم تطبيق ترحيل تجربة الطالب v12 أولًا.'), { status: 503, code: 'EXPERIENCE_SETUP_REQUIRED' });
    if (error?.code === 'P0001') return Object.assign(new Error(error.message), { status: 409 });
    return error;
}
export async function experienceRpc(db, name, args) {
    const { data, error } = await db.rpc(name, args);
    if (error?.code === '42501' && name === 'uniride_admin_notes_v12') throw Object.assign(new Error('تغيرت المفكرة إلى ملاحظات منفصلة. أعد فتح صفحة المفكرة.'), { status: 409 });
    if (error) throw experienceError(error);
    return { data };
}
