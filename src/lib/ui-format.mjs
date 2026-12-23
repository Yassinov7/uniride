export const UI_LOCALE = 'ar-SY-u-nu-latn';
export function latinDigits(value) {
    return String(value ?? '').replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 1632)).replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 1776));
}
export function clock12(value) {
    if (typeof value !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d(\.\d+)?)?$/.test(value)) return 'غير محدد';
    const hour = Number(value.slice(0, 2));
    return `${hour % 12 || 12}:${value.slice(3, 5)} ${hour < 12 ? 'صباحًا' : 'مساءً'}`;
}
