export const BUS_PHOTO_BUCKET = 'uniride-bus-photos';
export const BUS_PHOTO_MAX_BYTES = 2 * 1024 * 1024;
const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
export const validBusPhotoPath = value => typeof value === 'string' && new RegExp(`^${uuid}/${uuid}\\.(jpg|png|webp)$`, 'i').test(value);
export function busPhone(value = '') {
    return String(value || '').trim().replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 1632)).replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 1776));
}
export function busRecordError(record) {
    if (!record || typeof record !== 'object' || Array.isArray(record) || Object.keys(record).some(key => !['name', 'capacity', 'driver_name', 'plate_number', 'phone', 'photo_path'].includes(key))) return 'بيانات الباص غير صالحة.';
    if (typeof record.name !== 'string' || !record.name.trim() || record.name.length > 200) return 'أدخل اسمًا للباص لا يتجاوز 200 حرف.';
    if (!Number.isInteger(record.capacity) || record.capacity < 1 || record.capacity > 1000) return 'السعة يجب أن تكون بين 1 و1000 مقعد.';
    for (const [field, length] of [['driver_name', 200], ['plate_number', 40], ['phone', 40]]) {
        if (record[field] != null && (typeof record[field] !== 'string' || record[field].length > length)) return 'تحقق من اسم السائق واللوحة ورقم الهاتف.';
    }
    const phone = busPhone(record.phone);
    if (phone && !/^\+?[0-9][0-9 ()-]{3,38}[0-9]$/.test(phone)) return 'أدخل رقم هاتف صحيحًا أو اتركه فارغًا.';
    if (record.photo_path != null && record.photo_path !== '' && !validBusPhotoPath(record.photo_path)) return 'أعد رفع صورة الباص من حقل الصورة.';
    return '';
}
export function busPhotoExtension(bytes, mime) {
    if (!(bytes instanceof Uint8Array) || bytes.length < 12 || bytes.length > BUS_PHOTO_MAX_BYTES) return null;
    if (mime === 'image/jpeg' && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'jpg';
    if (mime === 'image/png' && [137,80,78,71,13,10,26,10].every((value, i) => bytes[i] === value)) return 'png';
    const text = start => String.fromCharCode(...bytes.slice(start, start + 4));
    if (mime === 'image/webp' && text(0) === 'RIFF' && text(8) === 'WEBP') return 'webp';
    return null;
}
