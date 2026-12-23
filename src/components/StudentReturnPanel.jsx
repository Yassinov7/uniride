'use client';
import { latinDigits, clock12 } from '@/lib/ui-format.mjs';
import StudentReturnSchedule from './StudentReturnSchedule';
import BusName from '@/components/BusName';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { BusFront, CheckCircle2, RefreshCw, Clock3 } from 'lucide-react';
import toast from 'react-hot-toast';
import { apiData } from '@/lib/api';
import { mutate } from '@/lib/mutations';
import { useUserStore } from '@/store/userStore';
import SupervisorCard from '@/components/SupervisorCard';

const descriptions = {
    excluded: ['أنت خارج العودة اليوم', 'حدد المشرف أنك لن تستخدم عودة اليوم. تواصل معه لإعادتك للقائمة عند الحاجة.'],
    ready: ['هل انتهى دوامك؟', 'أكد جاهزيتك ليتمكن المشرف من توزيعك على رحلة العودة. التأكيد لا يحجز مقعداً تلقائياً.'],
    waiting: ['تم تأكيد انتهاء دوامك', 'أنت بانتظار توزيع المشرف. ستظهر رحلة العودة هنا بعد تسجيلك عليها.'],
    assigned: ['رحلة عودتك اليوم', 'أنت موزّع على رحلة العودة. المواعيد المعروضة تقديرية وليست تتبعاً مباشراً.'],
    ineligible: ['لا يوجد ذهاب مسجّل لك اليوم', 'تأكيد العودة متاح للطالب المسجّل على ذهاب اليوم. تواصل مع المشرف عند الحاجة.'],
    early: ['التأكيد يفتح الساعة 8 صباحاً', 'يمكنك تأكيد انتهاء دوامك اليوم من 8 صباحاً حتى قبل 6 مساءً بتوقيت دمشق.'],
    closed: ['انتهى وقت التأكيد لليوم', 'أُغلق التأكيد الساعة 6 مساءً بتوقيت دمشق. تواصل مع المشرف إن احتجت المساعدة.'],
};
function ReturnContent({ compact, userId }) {
    const [snapshot, setSnapshot] = useState({ loading: true, error: '', data: null });
    const [revision, setRevision] = useState(0);
    const [busy, setBusy] = useState(false);
    const lock = useRef(false);
    const mounted = useRef(true);
    useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
    useEffect(() => {
        const timer = setInterval(() => { if (!document.hidden && !lock.current) setRevision(value => value + 1); }, 60000);
        const visible = () => { if (!document.hidden && !lock.current) setRevision(value => value + 1); };
        document.addEventListener('visibilitychange', visible);
        window.addEventListener('online', visible);
        return () => { clearInterval(timer); document.removeEventListener('visibilitychange', visible); window.removeEventListener('online', visible); };
    }, []);
    useEffect(() => {
        if (!userId) return;
        const controller = new AbortController();
        apiData('my-return', {}, { signal: controller.signal }).then(result => {
            if (!result.data?.clock || !descriptions[result.data.state]) throw new Error('تعذّر قراءة حالة العودة. حدّث الصفحة.');
            if (!controller.signal.aborted) setSnapshot({ loading: false, error: '', data: result.data });
        }).catch(error => { if (!controller.signal.aborted) setSnapshot({ loading: false, error: error.message, data: null }); });
        return () => controller.abort();
    }, [userId, revision]);
    const refresh = () => { setSnapshot({ loading: true, error: '', data: null }); setRevision(value => value + 1); };
    const confirm = async () => {
        if (lock.current || !snapshot.data?.canConfirm) return;
        lock.current = true; setBusy(true);
        const date = snapshot.data.clock.date;
        try {
            const result = await mutate('confirm-return', { date });
            if (result?.data?.confirmed !== true || result.data.date !== date) throw new Error('تعذّر تأكيد الاستجابة. حدّث الحالة قبل إعادة المحاولة.');
            if (mounted.current) { toast.success('تم تأكيد انتهاء دوامك'); refresh(); }
        } catch (error) { if (mounted.current) { toast.error(error.message); refresh(); } }
        finally { lock.current = false; if (mounted.current) setBusy(false); }
    };
    const data = snapshot.data;
    let text = data ? descriptions[data.state] : null;
    if (data?.policy && ['early', 'closed', 'ready'].includes(data.state)) text = [data.state === 'ready' ? 'يمكنك تأكيد انتهاء دوامك' : 'تأكيد انتهاء الدوام غير متاح الآن', `التأكيد متاح من ${clock12(data.policy.return_open)} حتى قبل ${clock12(data.policy.return_close)} بتوقيت دمشق، وفق إعدادات المشرف.`];
    return <div dir="rtl" className={compact ? 'space-y-4' : 'mx-auto mb-24 max-w-3xl space-y-5 p-4'}>
        <section aria-busy={snapshot.loading || busy} className="space-y-4 rounded-2xl border border-blue-100 bg-white p-5 shadow-sm"><header className="flex items-center justify-between gap-3"><h2 className="flex items-center gap-2 font-bold text-slate-900"><BusFront size={21} className="text-blue-600" />عودة اليوم</h2><button type="button" onClick={refresh} disabled={snapshot.loading || busy} aria-label="تحديث حالة العودة" className="min-h-11 rounded-xl bg-slate-50 p-3 text-slate-600 disabled:opacity-40"><RefreshCw size={17} className={snapshot.loading ? 'motion-safe:animate-spin' : ''} /></button></header>
            {snapshot.loading ? <p role="status" className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">جارٍ تحميل حالة العودة…</p> : snapshot.error ? <div role="alert" className="rounded-xl bg-amber-50 p-4 text-sm leading-7 text-amber-900">{snapshot.error}<button type="button" onClick={refresh} className="min-h-11 px-2 font-semibold underline">إعادة المحاولة</button></div> : data && <>
                <p className="text-xs text-slate-500">{data.clock.date} · بتوقيت دمشق</p><h3 className="flex items-center gap-2 font-semibold text-slate-800">{['waiting', 'assigned'].includes(data.state) && <CheckCircle2 size={19} className="text-emerald-600" />}{text[0]}</h3><p className="text-sm leading-7 text-slate-500">{text[1]}</p>
                <StudentReturnSchedule data={data} />{data.ride && <dl className="grid gap-3 sm:grid-cols-2"><div className="rounded-xl bg-slate-50 p-4"><dt className="text-xs text-slate-500">الباص</dt><dd className="mt-2 text-sm font-bold text-slate-800"><BusName busId={data.ride.bus_id || data.ride.buses?.id} name={data.ride.buses?.name || 'لم يُحدد الاسم'} /></dd></div><div className="rounded-xl bg-slate-50 p-4"><dt className="text-xs text-slate-500">انطلاق رحلة العودة</dt><dd dir="ltr" className="mt-2 text-right text-sm font-bold text-slate-800">{clock12(data.ride.time)}</dd></div><div className="rounded-xl bg-blue-50 p-4 sm:col-span-2"><dt className="flex items-center gap-2 text-xs text-blue-700"><Clock3 size={15} />وصول الباص لاستقبالك في {data.university || 'جامعتك'}</dt><dd className="mt-2 text-sm font-bold text-blue-900">{data.stop ? `${clock12(data.stop.eta)} — موعد متوقع` : 'لم يُحدّد موعد جامعتك بعد؛ لا تعتمد وقت الانطلاق كموعد وصول.'}</dd>{data.stop?.note && <p className="mt-2 text-xs leading-7 text-blue-800">{latinDigits(data.stop.note)}</p>}</div></dl>}
                {data.canConfirm && <button type="button" disabled={busy} onClick={confirm} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white disabled:opacity-50"><CheckCircle2 size={19} />{busy ? 'جارٍ التأكيد…' : 'أنهيت دوامي — جاهز للعودة'}</button>}
                <p className="rounded-xl bg-slate-50 p-3 text-xs leading-7 text-slate-500">تأكيد انتهاء الدوام لا ينفذ خصمًا. أي خصم عند توزيع العودة يعتمد سياسة حجز اليوم المحفوظة. تتحدث الحالة تلقائياً كل دقيقة أثناء فتح الصفحة.</p>
                {compact && <Link href="/student/return" className="inline-flex min-h-11 items-center text-sm font-semibold text-blue-600">فتح صفحة العودة والتواصل مع المشرف ←</Link>}
            </>}
        </section>
        {!compact && <SupervisorCard />}
    </div>;
}
export default function StudentReturnPanel({ compact = false }) {
    const userId = useUserStore(state => state.user?.id);
    return <ReturnContent key={userId || 'guest'} userId={userId} compact={compact} />;
}
