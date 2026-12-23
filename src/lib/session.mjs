export function roleHome(role) {
    return role === 'admin' ? '/admin' : role === 'student' ? '/student' : role === 'driver' ? '/driver' : '/unauthorized';
}

export function sessionDestination(role, next = '') {
    const home = roleHome(role);
    // Only local URLs belonging to this role may be resumed after login.
    if (home === '/unauthorized' || !next || /[\\\u0000-\u0020]/.test(next)) return home;
    try {
        const url = new URL(next, 'https://uniride.invalid');
        if (url.origin !== 'https://uniride.invalid' || !next.startsWith('/')) return home;
        if (url.pathname === home || url.pathname.startsWith(home + '/')) return url.pathname + url.search + url.hash;
    } catch { /* Invalid redirect input falls back to the verified role home. */ }
    return home;
}

export function loginError(error) {
    if (error?.code === 'email_not_confirmed') return 'يحتاج بريدك الإلكتروني إلى التأكيد. تواصل مع الإدارة للمساعدة.';
    if (error?.code === 'invalid_credentials') return 'البريد الإلكتروني أو كلمة المرور غير صحيحة.';
    if (error?.status === 429) return 'محاولات كثيرة خلال وقت قصير. انتظر قليلًا ثم حاول مجددًا.';
    return 'تعذّر تسجيل الدخول حاليًا. تحقق من اتصالك وحاول مجددًا.';
}

// One session coordinator; dependencies are injected for real behavioral tests.
export function createSessionManager({ getSession, renewSession, verify, publish, onIdentityChange, timeoutMs = 12000 }) {
    let generation = 0;
    let identity;
    let currentUser = null;
    let active;
    let disposed = false;

    const changeIdentity = id => {
        if (identity !== id) { identity = id; currentUser = null; onIdentityChange(id); }
    };
    const invalidate = () => { generation += 1; active?.abort(); };
    const signedOut = () => {
        invalidate(); changeIdentity(null); currentUser = null;
        if (!disposed) publish({ user: null, status: 'anonymous', sessionError: '' });
    };
    const refresh = async () => {
        if (disposed) return;
        invalidate();
        const version = generation;
        const controller = new AbortController(); active = controller;
        if (!currentUser) publish({ user: null, status: 'checking', sessionError: '' });
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        const aborted = new Promise((_, reject) => controller.signal.addEventListener('abort', () => reject(new Error('Session verification interrupted')), { once: true }));
        try {
            const result = await Promise.race([(async () => {
                const { data, error } = await getSession();
                if (error) throw error;
                if (version !== generation || controller.signal.aborted) return null;
                const session = data.session;
                if (!session) return { anonymous: true };
                if (identity !== session.user.id) {
                    changeIdentity(session.user.id);
                    publish({ user: null, status: 'checking', sessionError: '' });
                }
                let profile;
                try { profile = await verify(session.access_token, controller.signal); }
                catch (error) {
                    if (error.status !== 401 || !renewSession || controller.signal.aborted) throw error;
                    const renewed = await renewSession();
                    if (renewed.error) throw renewed.error;
                    if (version !== generation || controller.signal.aborted) return null;
                    const fresh = renewed.data?.session;
                    if (!fresh || fresh.user.id !== session.user.id) throw Object.assign(new Error('Session expired'), { status: 401 });
                    profile = await verify(fresh.access_token, controller.signal);
                }
                if (profile.id !== session.user.id) throw new Error('Session identity mismatch');
                if (!['admin', 'student', 'driver'].includes(profile.role)) throw Object.assign(new Error('Unrecognized role'), { status: 403 });
                return { profile };
            })(), aborted]);
            if (disposed || version !== generation || !result) return;
            if (result.anonymous) { signedOut(); return; }
            currentUser = result.profile;
            publish({ user: currentUser, status: 'ready', sessionError: '' });
        } catch (error) {
            if (disposed || version !== generation) return;
            currentUser = null;
            if (error.status === 401) { signedOut(); return; }
            publish({ user: null, status: error.status === 403 ? 'forbidden' : 'error', sessionError: error.status === 403 ? 'لا يوجد ملف مستخدم صالح للوصول إلى التطبيق. تواصل مع الإدارة.' : 'تعذّر التحقق من جلستك. تحقق من الاتصال ثم حاول مجددًا.' });
        } finally { clearTimeout(timer); }
    };
    const authChanged = (event, session) => {
        if (disposed || event === 'INITIAL_SESSION') return;
        if (event === 'SIGNED_OUT') { signedOut(); return; }
        if (session?.user?.id && session.user.id !== identity) {
            invalidate(); changeIdentity(session.user.id);
            publish({ user: null, status: 'checking', sessionError: '' });
        }
        // Do not await another Supabase auth call inside its auth event callback.
        setTimeout(() => { if (!disposed) void refresh(); }, 0);
    };
    return { refresh, authChanged, signedOut, dispose() { disposed = true; invalidate(); } };
}
