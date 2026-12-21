'use client';
import { useRef, useState } from 'react';
import { apiData } from '@/lib/api';
import { useUserStore } from '@/store/userStore';
export default function AdminPushHealth() {
    const [snapshot, setSnapshot] = useState(null), [busy, setBusy] = useState(false), [error, setError] = useState('');
    const lock = useRef(false);
    const actor = useUserStore(state => state.user?.id);
    const refresh = async () => {
        if (lock.current) return;
        const id = actor; lock.current = true; setBusy(true); setError('');
        try {
            const result = await apiData('admin-push-health');
            if (useUserStore.getState().user?.id !== id) return;
            if (!result.data || ['pending','ready','sending','failed','active_workers','oldest_pending_seconds'].some(key => !Number.isFinite(result.data[key]) || result.data[key] < 0)) throw new Error('تعذّر قراءة إحصاءات الطابور.');
            setSnapshot({ ...result.data, actor: id });
        } catch (failure) { if (useUserStore.getState().user?.id === id) { setSnapshot(null); setError(failure.message); } }
        finally { lock.current = false; setBusy(false); }
    };
    const data = snapshot?.actor === actor ? snapshot : null;
    return <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-sm font-bold text-slate-800">متابعة طابور الإشعارات</h2><button type="button" disabled={busy} onClick={() => void refresh()} className="min-h-11 rounded-xl bg-slate-50 px-4 text-xs font-semibold text-blue-700 disabled:opacity-40">{busy ? 'جار التحديث…' : 'تحديث الإحصاءات'}</button></div>{error && <p role="alert" className="text-xs leading-6 text-amber-800">{error}</p>}{data && <><div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{[['تنتظر الإرسال',data.pending],['جاهزة الآن',data.ready],['قيد المعالجة',data.sending],['عمال نشطون',data.active_workers]].map(([label,value]) => <div key={label} className="rounded-xl bg-slate-50 p-3"><p className="text-[11px] text-slate-500">{label}</p><p className="mt-2 text-lg font-bold text-slate-800">{value}</p></div>)}</div><p className="text-xs leading-7 text-slate-600">عمر أقدم مهمة منتظرة: {Math.ceil(data.oldest_pending_seconds)} ثانية. محاولات فاشلة محفوظة تاريخيًا: {data.failed}.</p><p className={`rounded-xl p-3 text-xs leading-7 ${data.wake_enabled && data.wake_configured && !data.last_wake_error ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-900'}`}>{data.wake_enabled && data.wake_configured ? data.last_wake_error ? 'تعذر التنبيه المباشر الأخير؛ التشغيل الدوري الاحتياطي مستمر.' : 'التشغيل المباشر مفعّل.' : 'التشغيل المباشر يحتاج إكمال إعداداته؛ التشغيل الدوري الاحتياطي مستمر.'}</p></>}<p className="text-[11px] leading-6 text-slate-400">الأعداد تخص محاولات الإرسال إلى الأجهزة، وقد يملك الطالب أكثر من جهاز. قبول مزود الإشعارات لا يثبت عرضها على الجهاز.</p></section>;
}
