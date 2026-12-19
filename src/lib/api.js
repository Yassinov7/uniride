import { fetchApi } from './api-response.mjs';
import { supabase } from './supabase';

export async function apiData(resource, params = {}, { signal } = {}) {
    const { data, error } = await supabase.auth.getSession();
    if (error || !data.session) throw new Error('يرجى تسجيل الدخول');
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== null && value !== '') search.set(key, String(value));
    const result = await fetchApi(`/api/data/${resource}?${search}`, {
        headers: { Authorization: `Bearer ${data.session.access_token}` }, cache: 'no-store', signal,
    });
    const current = await supabase.auth.getSession();
    if (current.data.session?.user.id !== data.session.user.id) throw new Error('تغيّرت الجلسة، يرجى إعادة تحميل الصفحة');
    return result;
}
