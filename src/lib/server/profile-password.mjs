// Same authenticated /auth/v1/user update used by the installed Supabase Auth SDK.
// No service-role key, admin update, local session storage or password logging.
export async function changeOwnPassword({ url, apiKey, token, userId, password, send = fetch }) {
    let response;
    try {
        response = await send(`${url}/auth/v1/user`, {
            method: 'PUT', cache: 'no-store', signal: AbortSignal.timeout(12000),
            headers: { apikey: apiKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ password }),
        });
    } catch { throw Object.assign(new Error('تعذّر تأكيد تغيير كلمة المرور. حاول تسجيل الدخول قبل إعادة المحاولة.'), { status: 503, expose: true }); }
    let data;
    try { data = await response.json(); } catch { /* Never expose provider response text. */ }
    if (!response.ok) {
        const messages = {
            weak_password: 'كلمة المرور لا تحقق شروط الأمان المطلوبة. استخدم كلمة أقوى.',
            same_password: 'اختر كلمة مرور مختلفة عن الحالية.',
            reauthentication_needed: 'سجّل الدخول مجدداً قبل تغيير كلمة المرور.',
        };
        const status = response.status === 429 ? 429 : response.status === 401 ? 401 : response.status >= 500 ? 503 : 400;
        const message = status === 429 ? 'محاولات كثيرة. انتظر قليلاً ثم حاول مجدداً.' : messages[data?.code] || 'تعذّر تغيير كلمة المرور. سجّل الدخول مجدداً ثم حاول.';
        throw Object.assign(new Error(message), { status, expose: true });
    }
    if (data?.id !== userId) throw Object.assign(new Error('تعذّر تأكيد تغيير كلمة المرور. حاول تسجيل الدخول مجدداً.'), { status: 503, expose: true });
    return { data: { updated: true } };
}
