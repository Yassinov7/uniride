import { supabase } from './supabase';
import { fetchApi } from './api-response.mjs';

export async function changeProfilePassword(password) {
    const { data, error } = await supabase.auth.getSession();
    if (error || !data.session) throw new Error('انتهت الجلسة. سجّل الدخول مجدداً.');
    const result = await fetchApi('/api/actions', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session.access_token}` },
        body: JSON.stringify({ action: 'password-change', payload: { password } }),
    });
    const current = await supabase.auth.getSession();
    if (current.error || current.data.session?.user.id !== data.session.user.id) throw new Error('تغيّر الحساب. أعد فتح الملف الشخصي.');
    if (result?.data?.updated !== true) throw new Error('تعذّر تأكيد تغيير كلمة المرور. حاول تسجيل الدخول مجدداً.');
}
