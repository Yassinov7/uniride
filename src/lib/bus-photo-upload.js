import { supabase } from './supabase';
import { fetchApi } from './api-response.mjs';
import { BUS_PHOTO_MAX_BYTES, validBusPhotoPath } from './bus-details.mjs';
export async function uploadBusPhotoFile(file) {
    if (!file || !['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > BUS_PHOTO_MAX_BYTES || !file.size) throw new Error('اختر صورة JPG أو PNG أو WebP بحجم لا يتجاوز 2 ميغابايت.');
    const { data, error } = await supabase.auth.getSession();
    if (error || !data.session) throw new Error('أعد تسجيل الدخول أولًا.');
    const result = await fetchApi('/api/bus-photo', { method: 'POST', headers: { Authorization: `Bearer ${data.session.access_token}`, 'Content-Type': file.type }, body: file, cache: 'no-store' });
    if ((await supabase.auth.getSession()).data.session?.user.id !== data.session.user.id) throw new Error('تغيّر الحساب. أعد فتح صفحة الباصات.');
    if (!validBusPhotoPath(result.photo_path)) throw new Error('تعذّر تأكيد رفع الصورة. أعد المحاولة.');
    return result.photo_path;
}
