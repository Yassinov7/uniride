import { BUS_PHOTO_BUCKET, BUS_PHOTO_MAX_BYTES, busPhone, busPhotoExtension, busRecordError } from '../bus-details.mjs';
import { isUUID } from '../notifications.mjs';
const fail = (message, status = 400) => Object.assign(new Error(message), { status });
export function busSetupError(error) {
    if (['PGRST202','PGRST205','42P01','42883'].includes(error?.code)) return Object.assign(new Error('بيانات وصور الباصات تحتاج تطبيق الترحيل v9.'), { status: 503, code: 'BUS_SETUP_REQUIRED' });
    return error;
}
export async function saveBus(db, user, { payload, key }) {
    if (user.role !== 'admin') throw fail('غير مسموح.', 403);
    if (payload.table !== 'buses' || !isUUID(key) || payload.id != null && !isUUID(payload.id) || Object.keys(payload).some(field => !['table','id','record'].includes(field))) throw fail('طلب حفظ الباص غير صالح.');
    const error = busRecordError(payload.record);
    if (error) throw fail(error);
    const record = { ...payload.record, name: payload.record.name.trim() };
    if (Object.hasOwn(record, 'phone')) record.phone = busPhone(record.phone) || null;
    if (Object.hasOwn(record, 'photo_path')) record.photo_path = record.photo_path || null;
    const result = await db.rpc('uniride_bus_save_v9', { p_id: payload.id || null, p_record: record, p_key: key });
    if (result.error) {
        if (result.error.code === 'P0001') throw fail(result.error.message, 409);
        throw busSetupError(result.error);
    }
    if (!Array.isArray(result.data) || result.data.length !== 1 || !isUUID(result.data[0]?.id)) throw fail('تعذّر تأكيد حفظ الباص. أعد المحاولة بالبيانات نفسها.', 503);
    return { data: result.data };
}
export async function readBus(db, user, id) {
    if (!['admin','student'].includes(user.role)) throw fail('غير مسموح.', 403);
    if (!isUUID(id)) throw fail('الباص المحدد غير صالح.');
    const bus = await db.from('buses').select('id,name,capacity,driver_name').eq('id', id).limit(1);
    if (bus.error) throw bus.error;
    if (!bus.data?.[0]) throw fail('الباص غير متوفر حاليًا.', 404);
    const details = await db.from('uniride_bus_details').select('plate_number,phone,photo_path').eq('bus_id', id).limit(1);
    if (details.error) throw busSetupError(details.error);
    const meta = details.data?.[0] || {};
    let photo_url = null, photo_unavailable = false;
    if (meta.photo_path) {
        try {
            const signed = await db.storage.from(BUS_PHOTO_BUCKET).createSignedUrl(meta.photo_path, 900);
            photo_url = signed.data?.signedUrl || null;
            photo_unavailable = !!signed.error || !photo_url;
        } catch { photo_unavailable = true; }
    }
    return { data: { ...bus.data[0], plate_number: meta.plate_number || null, phone: busPhone(meta.phone) || null, photo_url, photo_unavailable } };
}
export async function uploadBusPhoto(db, user, request) {
    if (user.role !== 'admin') throw fail('رفع صور الباصات متاح للمشرف فقط.', 403);
    const mime = request.headers.get('content-type')?.split(';')[0];
    if (!['image/jpeg','image/png','image/webp'].includes(mime)) throw fail('اختر صورة JPG أو PNG أو WebP.');
    if (Number(request.headers.get('content-length')) > BUS_PHOTO_MAX_BYTES) throw fail('حجم الصورة الأقصى 2 ميغابايت.', 413);
    const reader = request.body?.getReader();
    if (!reader) throw fail('اختر صورة أولًا.');
    const chunks = []; let size = 0;
    for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > BUS_PHOTO_MAX_BYTES) { await reader.cancel(); throw fail('حجم الصورة الأقصى 2 ميغابايت.', 413); }
        chunks.push(value);
    }
    const bytes = new Uint8Array(size); let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    const extension = busPhotoExtension(bytes, mime);
    if (!extension) throw fail('محتوى الصورة لا يطابق نوعها. اختر صورة أخرى.');
    const path = `${user.id}/${crypto.randomUUID()}.${extension}`;
    const result = await db.storage.from(BUS_PHOTO_BUCKET).upload(path, bytes, { contentType: mime, cacheControl: '86400', upsert: false });
    if (result.error) {
        if (/bucket.*not found/i.test(result.error.message || '')) throw Object.assign(new Error('تخزين الصور يحتاج تطبيق الترحيل v9.'), { status: 503, code: 'BUS_SETUP_REQUIRED' });
        throw fail('تعذّر رفع الصورة. تحقق من الاتصال وصلاحيات تخزين الصور ثم حاول مجددًا.', 503);
    }
    return { photo_path: path };
}
