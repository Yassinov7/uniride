import { formatNotification, isUUID, validateSubscription } from '../notifications.mjs';
const fail = (message, status = 400) => Object.assign(new Error(message), { status });
export function notificationSetupError(error) {
    return ['PGRST202', 'PGRST205', '42P01', '42883'].includes(error?.code) ? Object.assign(new Error('الإشعارات غير مفعّلة على الخادم بعد. يمكنك متابعة استخدام التطبيق.'), { status: 503, expose: true, code: 'NOTIFICATIONS_SETUP_REQUIRED' }) : error;
}
async function rpc(db, action, payload) {
    const { data, error } = await db.rpc('uniride_notifications_v4', { p_action: action, p_payload: payload });
    if (error) { if (error.code === 'P0001') throw fail(error.message, 409); throw notificationSetupError(error); } return data;
}
export async function notificationRead(db, user, params) {
    if (params.get('summary') === '1') return rpc(db, 'summary', {});
    const page = params.get('page') || '0';
    if (!/^\d{1,5}$/.test(page)) throw fail('رقم الصفحة غير صالح.');
    const result = await rpc(db, 'list', { page: Number(page), unread: params.get('unread') === '1' });
    return { ...result, data: result.data.map(event => ({ ...event, ...formatNotification(event) })) };
}
export async function notificationWrite(db, user, body, configured = false) {
    if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some(k => !['action', 'payload'].includes(k))) throw fail('طلب غير صالح.');
    const p = body.payload || {};
    if (typeof p !== 'object' || Array.isArray(p)) throw fail('بيانات غير صالحة.');
    const fields = { subscribe: ['device_id', 'endpoint', 'keys', 'detailed'], unsubscribe: ['device_id'], status: ['device_id'], privacy: ['device_id', 'detailed'], read: ['id'], 'read-all': [], test: ['device_id'] }[body.action];
    if (!fields || Object.keys(p).some(k => !fields.includes(k))) throw fail('طلب إشعارات غير صالح.');
    if (['subscribe', 'unsubscribe', 'status', 'privacy', 'test'].includes(body.action) && !isUUID(p.device_id)) throw fail('معرّف الجهاز غير صالح.');
    if (body.action === 'read' && !isUUID(p.id)) throw fail('معرّف الإشعار غير صالح.');
    if (['subscribe', 'test'].includes(body.action) && !configured) throw fail('إرسال الإشعارات غير مجهّز على الخادم بعد.', 503);
    if (body.action === 'subscribe' && (!validateSubscription(p) || typeof p.detailed !== 'boolean') || body.action === 'privacy' && typeof p.detailed !== 'boolean') throw fail('اشتراك الإشعارات غير صالح.');
    return rpc(db, body.action, p);
}
