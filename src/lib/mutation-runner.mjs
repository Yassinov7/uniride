// Keep uncertain operations under the same key until a valid acknowledgement.
export function createMutationRunner({ getSession, send, createKey = () => crypto.randomUUID() }) {
    const pending = new Map();
    return async (action, payload = {}) => {
        const { data, error } = await getSession();
        if (error || !data?.session) throw Object.assign(new Error('انتهت الجلسة. سجّل الدخول مجددًا.'), { status: 401 });
        const session = data.session;
        const identity = JSON.stringify({ actor: session.user.id, action, payload });
        let key = pending.get(identity);
        if (!key) { key = createKey(); pending.set(identity, key); }
        const result = await send({ action, payload, key, token: session.access_token });
        if (action === 'adjust-wallet') {
            const balance = result?.data?.balance;
            if (!['number', 'string'].includes(typeof balance) || String(balance).trim() === '' || !Number.isFinite(Number(balance))) {
                throw Object.assign(new Error('تعذّر تأكيد نتيجة العملية. أعد المحاولة بنفس البيانات أو راجع سجل الحركات.'), { code: 'FINANCIAL_RESULT_UNCONFIRMED' });
            }
        }
        const current = await getSession();
        if (current.error || current.data?.session?.user.id !== session.user.id) throw new Error('تغيّر الحساب أثناء تنفيذ الطلب. أعد التحقق من الجلسة.');
        pending.delete(identity);
        return result;
    };
}
