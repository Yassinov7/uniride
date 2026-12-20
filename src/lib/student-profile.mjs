const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function profileForm(user) {
    return { full_name: user.full_name || '', phone: user.phone || '', gender: user.gender || '', university_id: user.university_id ?? null, location_id: user.location_id ?? null };
}
export function profileError(form) {
    if (typeof form.full_name !== 'string' || !form.full_name.trim() || form.full_name.length > 200) return 'أدخل الاسم الكامل بما لا يتجاوز 200 حرف.';
    if (!['male', 'female'].includes(form.gender)) return 'اختر الجنس من القائمة.';
    if (typeof form.phone !== 'string' || form.phone.length > 40) return 'رقم الهاتف غير صالح.';
    if (form.university_id !== null && !UUID.test(form.university_id || '')) return 'اختر جامعة صالحة أو اترك الحقل غير محدد.';
    if (form.location_id !== null && (!Number.isSafeInteger(form.location_id) || form.location_id < 0)) return 'اختر منطقة صالحة أو اترك الحقل غير محدد.';
    return '';
}
export function passwordError(password, confirmation = password) {
    if (typeof password !== 'string' || password.length < 6 || password.length > 128) return 'استخدم كلمة مرور بين 6 و128 حرفاً.';
    if (password !== confirmation) return 'تأكيد كلمة المرور غير مطابق.';
    return '';
}
