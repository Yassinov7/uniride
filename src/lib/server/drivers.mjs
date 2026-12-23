const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const invalid = message => Object.assign(new Error(message), { status: 400 });
export async function driverRpc(db, name, args = {}) {
    const { data, error } = await db.rpc(name, args);
    if (error) {
        if (['PGRST202','PGRST205','42P01','42883','42703'].includes(error.code)) throw Object.assign(new Error('يلزم تطبيق ترحيل الخدمة v20 بعد ترحيلات السائقين السابقة.'), { status: 503, code: 'DRIVER_SETUP_REQUIRED', expose: true });
        if (error.code === 'P0001') throw invalid(error.message);
        if (error.code === '23505') throw invalid('الحساب أو الباص مرتبط بالفعل. حدّث القائمة.');
        if (['22007','22008','22P02','22003','23514'].includes(error.code)) throw invalid('راجع التاريخ والموقع والمبالغ المدخلة.');
        throw error;
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw Object.assign(new Error('تعذر تأكيد نتيجة عملية السائق. أعد المحاولة بنفس البيانات.'), { status: 502 });
    return { data };
}
export async function executeDriverAction(db, user, action, payload, key) {
    if (action === 'driver-trip-complete' ? user.role !== 'driver' : user.role !== 'admin') throw Object.assign(new Error('غير مسموح.'), { status: 403 });
    if (!UUID.test(key || '')) throw invalid('مفتاح العملية غير صالح.');
    const fields = {
        'driver-link': ['driver_id','bus_id'], 'driver-trip-complete': ['ride_id','expected_wage','photo_path'],
        'driver-wage-set': ['bus_id','amount'], 'driver-fine': ['bus_id','amount','note'],
        'driver-payout': ['bus_id','note','expected'],
    }[action];
    if (Object.keys(payload).some(k => !fields.includes(k))) throw invalid('حقول غير مسموحة.');
    for (const field of ['driver_id','bus_id','ride_id']) if (fields.includes(field) && !(action === 'driver-payout' && payload[field] == null) && !UUID.test(payload[field] || '')) throw invalid('اختر الحساب والباص أو الرحلة.');
    const amountField = action === 'driver-trip-complete' ? 'expected_wage' : 'amount';
    if (fields.includes(amountField)) {
        const value = payload[amountField];
        if (!['string','number'].includes(typeof value) || !/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(String(value)) || Number(value) > 100000000 || (action === 'driver-fine' && Number(value) <= 0)) throw invalid('أدخل مبلغًا صالحًا حتى منزلتين عشريتين.');
    }
    if (fields.includes('note') && (typeof payload.note !== 'string' || !payload.note.trim() || payload.note.trim().length > 500)) throw invalid('أدخل ملاحظة من 1 إلى 500 حرف.');
    if (action === 'driver-payout' && (!Array.isArray(payload.expected) || payload.expected.length > 1000 || payload.expected.some(item => !item || !UUID.test(item.bus_id || '') || !Number.isFinite(Number(item.balance)) || Number(item.balance) <= 0))) throw invalid('راجع معاينة أرصدة الصرف أولًا.');
    if (action === 'driver-trip-complete') {
        if (payload.photo_path != null && (typeof payload.photo_path !== 'string' || payload.photo_path.length > 200)) throw invalid('صورة الوصول غير صالحة.');
        return driverRpc(db, 'uniride_driver_complete_v20', { p_payload: payload, p_key: key });
    }
    return driverRpc(db, 'uniride_driver_action_v19', { p_action: action, p_payload: payload, p_key: key });
}
