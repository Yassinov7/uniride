import 'server-only';
import { createClient } from '@supabase/supabase-js';
import { accountVerificationFetch } from './auth-fetch.mjs';

export async function authenticate(request, { profileFields = 'id,role', allowedRoles = ['admin', 'student'] } = {}) {
    const token = request.headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1];
    if (!token || token.length > 16000) throw Object.assign(new Error('يرجى تسجيل الدخول'), { status: 401 });
    const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
        global: { headers: { Authorization: `Bearer ${token}` }, fetch: accountVerificationFetch(process.env.NEXT_PUBLIC_SUPABASE_URL) },
    });
    const { data, error } = await db.auth.getUser(token);
    if (error && (error.status >= 500 || error.name === 'AuthRetryableFetchError' || error.name === 'TypeError')) throw Object.assign(new Error('تعذّر الاتصال بخدمة الحسابات مؤقتًا. تحقق من الاتصال ثم أعد المحاولة؛ لم يتم تسجيل خروجك.'), { status: 503, code: 'AUTH_SERVICE_UNAVAILABLE', expose: true });
    if (error?.status === 429) throw Object.assign(new Error('طلبات التحقق كثيرة حاليًا. انتظر قليلًا ثم أعد المحاولة.'), { status: 429 });
    if (error || !data.user) throw Object.assign(new Error('انتهت الجلسة، يرجى تسجيل الدخول'), { status: 401 });
    const { data: profile, error: profileError } = await db.from('profiles').select(profileFields).eq('id', data.user.id).single();
    if (profileError && profileError.code !== 'PGRST116') throw profileError;
    if (profileError || !profile || !allowedRoles.includes(profile.role)) throw Object.assign(new Error('غير مصرح'), { status: 403 });
    return { db, user: profile };
}

export function apiError(error) {
    const status = error.status || 500;
    if (error.code === 'ANNOUNCEMENT_SETUP_REQUIRED') return Response.json({ error: error.message, code: error.code }, { status: 503, headers: { 'Cache-Control': 'private, no-store' } });
    if (error.code === 'DRIVER_SETUP_REQUIRED') return Response.json({ error: error.message, code: error.code }, { status: 503, headers: { 'Cache-Control': 'private, no-store' } });
    if (['NOTES_SETUP_REQUIRED','BOOKING_POLICY_SETUP_REQUIRED'].includes(error.code)) return Response.json({ error: error.code === 'NOTES_SETUP_REQUIRED' ? 'يلزم تطبيق ترحيل الملاحظات المنفصلة v13 أولًا.' : 'مسودة سياسة الحجز تحتاج الترحيل v14.', code: error.code }, { status: 503, headers: { 'Cache-Control': 'private, no-store' } });
    if (error.code === 'DAILY_BOOKING_SETUP_REQUIRED') return Response.json({ error: 'يلزم تطبيق ترحيل الحجز اليومي v15 أولًا.', code: error.code }, { status: 503, headers: { 'Cache-Control': 'private, no-store' } });
    if (error.code === 'EXPERIENCE_SETUP_REQUIRED') return Response.json({ error: 'يلزم تطبيق ترحيل تجربة الطالب v12 أولًا.', code: error.code }, { status: 503, headers: { 'Cache-Control': 'private, no-store' } });
    if (error.code === 'BUS_SETUP_REQUIRED') return Response.json({ error: 'معلومات وصور الباصات غير متاحة حاليًا. تواصل مع المشرف لتفعيلها.', code: error.code }, { status: 503, headers: { 'Cache-Control': 'private, no-store' } });
    if (error.code === 'AUTH_SERVICE_UNAVAILABLE') return Response.json({ error: error.message, code: error.code }, { status: 503, headers: { 'Cache-Control': 'private, no-store', 'Retry-After': '5' } });
    if (error.code === 'NOTIFICATIONS_SETUP_REQUIRED') return Response.json({ error: 'الإشعارات غير مفعّلة على الخادم بعد. يمكنك متابعة استخدام التطبيق.', code: error.code }, { status: 503, headers: { 'Cache-Control': 'private, no-store' } });
    if (error.code === 'RETURN_PLANNING_SETUP_REQUIRED') return Response.json({ error: 'التخطيط المسبق غير مفعّل بعد.', code: error.code }, { status: 503, headers: { 'Cache-Control': 'private, no-store' } });
    if (error.code === 'RETURN_SETUP_REQUIRED') return Response.json({ error: 'ميزة العودة ومواعيد الجامعات تحتاج تطبيق الترحيل الجديد أولاً.', code: error.code }, { status: 503, headers: { 'Cache-Control': 'private, no-store' } });
    if (error.code === 'FINANCIAL_SETUP_REQUIRED') return Response.json({ error: 'العمليات المالية غير مفعّلة بعد.', code: 'FINANCIAL_SETUP_REQUIRED' }, { status: 503, headers: { 'Cache-Control': 'private, no-store' } });
    // Do not return database internals, SQL text or auth tokens to clients.
    if (status >= 500) console.error('API query failed', { code: error.code || 'unknown' });
    return Response.json({ error: status < 500 || error.expose ? error.message : 'تعذر تنفيذ الطلب. حاول مجددًا أو ضيّق الفلاتر.' }, {
        status, headers: { 'Cache-Control': 'private, no-store' },
    });
}
