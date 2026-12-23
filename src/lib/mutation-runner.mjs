import { planningAcknowledged } from './return-planning.mjs';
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
        if (action === 'announcement' && (result?.data?.saved !== true || result.data.audience !== (payload.audience ?? 'students') || !Number.isInteger(result.data.recipients) || result.data.recipients < 0)) throw new Error('تعذر تأكيد إرسال التنويه. أعد المحاولة بنفس النص والجمهور.');
        if (action.startsWith('driver-') && (!result?.data || typeof result.data !== 'object' || Array.isArray(result.data))) throw new Error('تعذر تأكيد العملية. أعد المحاولة بنفس البيانات.');
        if (action === 'request-create' && (!Array.isArray(result?.data) || result.data.length !== payload.dates.length * (payload.repeat ?? 1) || result.data.some(item => typeof item.id !== 'string') || new Set(result.data.map(item => item.id)).size !== result.data.length)) throw new Error('تعذّر تأكيد أيام الحجز. أعد الطلب نفسه.');
        if (action === 'request-status' && (!Array.isArray(result?.data) || !result.data.length)) throw new Error('تعذّر تأكيد قرار الحجز. أعد الطلب نفسه.');
        if (action === 'request-cancel' && (result?.data?.request_id !== payload.request_id || result.data.scope !== payload.scope || !Array.isArray(result.data.days) || !result.data.days.length || String(result.data.refunded) !== String(payload.expected_refund))) throw new Error('تعذّر تأكيد الإلغاء والاسترداد. أعد الطلب نفسه.');
        if (!planningAcknowledged(action, payload, result?.data)) throw new Error("تعذّر تأكيد نتيجة التخطيط. أعد الطلب نفسه.");
        // Keep retry identity when a successful HTTP response lacks the RPC acknowledgement.
        if (action === 'create-return' && (!Array.isArray(result?.data?.ride_ids) || result.data.ride_ids.length !== 1 || typeof result.data.ride_ids[0] !== 'string')) throw new Error('تعذّر تأكيد إنشاء العودة. أعد المحاولة بنفس الطلب.');
        if (action === 'set-ride-stops' && result?.data?.ride_id !== payload.ride_id) throw new Error('تعذّر تأكيد حفظ المواعيد. أعد المحاولة بنفس البيانات.');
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
