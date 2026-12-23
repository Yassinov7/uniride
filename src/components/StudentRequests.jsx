'use client';
import ActionDialog from './ActionDialog';
import BookingDayInfo from './BookingDayInfo';
import BookingCancelButton from './BookingCancelButton';
import ModernSelect from './ui/ModernSelect';
import { apiData } from '@/lib/api';
import { walletMoney } from '@/lib/wallet-input.mjs';
import { bookingTotal } from '@/lib/booking-money.mjs';
import { clock12 } from '@/lib/ui-format.mjs';
import { bookingPolicySummary } from '@/lib/booking-policy.mjs';
import { expandedBookingDates } from '@/lib/booking-recurrence.mjs';
import DatePicker from '@/components/ui/DatePicker';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { CalendarDays, ClipboardList, RefreshCw, Check, AlertCircle, ArrowLeft, ChevronRight, ChevronLeft } from 'lucide-react';
import toast from 'react-hot-toast';
import usePagedData from '@/hooks/usePagedData';
import { mutate } from '@/lib/mutations';
import { useUserStore } from '@/store/userStore';
import { overviewClock } from '@/lib/student-overview.mjs';
import { requestWeek, shiftRequestDate, requestPlanError } from '@/lib/student-request.mjs';
import { groupRequests, requestRangeError, requestStatus } from '@/lib/request-groups.mjs';

const control = 'min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50';
const dayLabel = date => new Intl.DateTimeFormat('ar-SY-u-nu-latn', { timeZone: 'Asia/Damascus', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${date}T12:00:00+03:00`));
const createdLabel = date => date && Number.isFinite(Date.parse(date)) ? new Intl.DateTimeFormat('ar-SY-u-nu-latn', { hour12: true,  timeZone: 'Asia/Damascus', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' }).format(new Date(date)) : 'تاريخ الإنشاء غير متاح';
function Badge({ status }) { const info = requestStatus(status); return <span className={`inline-flex rounded-lg px-2.5 py-1.5 text-xs font-medium ${info.style}`}>{info.label}</span>; }

export default function StudentRequests() {
    const user = useUserStore(state => state.user);
    const [policy,setPolicy]=useState(null),[policyError,setPolicyError]=useState(''),[repeat,setRepeat]=useState(1),[policyRevision,setPolicyRevision]=useState(0);
    useEffect(()=>{const abort=new AbortController();setPolicyError('');apiData('booking-policy-live',{}, {signal:abort.signal}).then(result=>{if(!abort.signal.aborted){setPolicy(result.data);setRepeat(1);setReview(false);}}).catch(e=>{if(!abort.signal.aborted)setPolicyError(e.message);});return()=>abort.abort();},[policyRevision]);
    const [now, setNow] = useState(null);
    const [weekDate, setWeekDate] = useState('');
    const [selected, setSelected] = useState([]);
    const [review, setReview] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [formError, setFormError] = useState('');
    const [uncertain, setUncertain] = useState(false);
    const [start, setStart] = useState('');
    const [end, setEnd] = useState('');
    const [status, setStatus] = useState('');
    const busy = useRef(false);
    const alive = useRef(false);
    const notice = useRef(null);
    const draft = useRef(null);
    const historyRef = useRef(null);
    const formRef = useRef(null);
    const today = now ? overviewClock(now).date : '';
    const rangeError = today ? requestRangeError(start, end) : '';
    const result = usePagedData('my-requests', { start, end, status }, { enabled: !!today && !rangeError });
    const groups = groupRequests(result.data);
    const week = requestWeek(weekDate, today);
    const pages = Math.max(1, Math.ceil(result.count / result.pageSize));
    useEffect(() => {
        alive.current = true;
        const clock = overviewClock(); setNow(new Date()); setStart(clock.start); setEnd(clock.date);
        const timer = setInterval(() => setNow(new Date()), 60000);
        return () => { alive.current = false; clearInterval(timer); if (notice.current) toast.dismiss(notice.current); };
    }, []);
    const { loading, error: historyError, page, setPage } = result;
    useEffect(() => { if (!loading && !historyError && !rangeError && page >= pages && page > 0) setPage(pages - 1); }, [loading, historyError, rangeError, page, pages, setPage]);
    const period = days => { setStart(shiftRequestDate(today, -(days - 1))); setEnd(today); };
    const resetHistory = () => { period(30); setStatus(''); };
    const toggle = date => { setSelected(current => current.includes(date) ? current.filter(value => value !== date) : [...current, date].sort()); setReview(false); setFormError(''); };
    const changeWeek = value => { setWeekDate(value); setSelected([]); setReview(false); setFormError(''); draft.current = null; };
    const submit = async event => {
        event.preventDefault(); if (busy.current || uncertain) return;
        const invalid = requestPlanError(selected, overviewClock().date);
        if (invalid) { setFormError(invalid); setReview(false); return; }
        if (!review) { setReview(true); setFormError(''); return; }
        if (!user?.id) { setFormError('تعذّر التحقق من الحساب. أعد تسجيل الدخول.'); return; }
        if (!policy) { setFormError('انتظر تحميل سياسة الحجز.'); return; }
        const dates = [...selected].sort();
        const signature = JSON.stringify({dates,repeat,version:policy?.version,experience_version:policy?.experience_version,fare:policy?.fare});
        if (draft.current?.signature !== signature) draft.current = { signature, group_id: crypto.randomUUID() };
        busy.current = true; setSubmitting(true); setFormError('');
        notice.current = toast.loading('جارٍ إرسال طلب الحجز…');
        try {
            const response = await mutate('request-create', { dates, group_id: draft.current.group_id, repeat, policy_version:policy.version, experience_version:policy.experience_version, expected_fare:policy.fare });
            if (!Array.isArray(response.data) || response.data.length !== dates.length*repeat) throw new Error('تعذّر تأكيد إرسال الطلب. راجع سجل الطلبات قبل إعادة الإرسال.');
            if (!alive.current) return;
            toast.success('تم إرسال الطلب للمراجعة', { id: notice.current }); notice.current = null;
            setSelected([]); setWeekDate(''); setReview(false); draft.current = null;
            resetHistory(); result.setPage(0); result.refresh();
            historyRef.current?.scrollIntoView({ block: 'start', behavior: 'auto' });
        } catch (failure) {
            if (!alive.current) return;
            const unconfirmed = !failure.status || failure.status >= 500;
            setUncertain(unconfirmed);
            const message = unconfirmed ? 'لم نتمكن من تأكيد الإرسال. قد يكون الطلب وصل؛ راجع السجل قبل إنشاء طلب آخر.' : failure.message || 'تعذّر إرسال الطلب. حاول مجددًا.';
            setFormError(message); toast.error(message, { id: notice.current }); notice.current = null;
            if (unconfirmed) { resetHistory(); result.setPage(0); result.refresh(); }
        } finally { busy.current = false; if (alive.current) setSubmitting(false); }
    };

    return <div dir="rtl" className="mx-auto mb-24 max-w-6xl space-y-5 p-4 text-right">
        <header className="flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-3"><span className="rounded-2xl bg-blue-600 p-3 text-white"><CalendarDays size={24} /></span><div><h1 className="text-xl font-bold text-slate-900">طلب الحجز والمواعيد</h1><p className="mt-1 text-sm text-slate-500">اختر أيامك وتابع الموافقة وتفاصيل الباص</p></div></div><button type="button" disabled={result.loading || !!rangeError || !today} onClick={result.refresh} className="flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm text-slate-600 disabled:opacity-40"><RefreshCw size={16} className={result.loading ? 'motion-safe:animate-spin' : ''} />تحديث الطلبات</button></header>
        <section className="grid gap-3 rounded-2xl border border-blue-100 bg-blue-50 p-4 text-sm leading-7 text-blue-900 sm:grid-cols-3"><p><strong className="block">1. اختر الأيام</strong>الحجز يبدأ من الغد ضمن أسبوع من الجمعة إلى الخميس.</p><p><strong className="block">2. تابع الموافقة</strong>إرسال الطلب لا يعني إسنادك إلى رحلة تلقائيًا.</p><p><strong className="block">3. تابع رحلتك</strong>بعد التوزيع، راجع الباص والموعد. أكد انتهاء دوامك من الرئيسية عند جاهزيتك للعودة.</p></section>
        <form ref={formRef} onSubmit={submit} className="scroll-mt-24 space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold text-slate-800">طلب جديد</h2><span className="text-xs text-slate-400">تُعرض جميع التواريخ بتوقيت دمشق</span></div>
            <div className="rounded-xl bg-amber-50 p-3 text-xs leading-7 text-amber-900">{policyError?<p role="alert">{policyError}<button type="button" onClick={()=>setPolicyRevision(n=>n+1)} className="mr-2 underline">إعادة تحميل السياسة</button></p>:!policy?'جارٍ تحميل سياسة الحجز…':policy.enabled?<>{bookingPolicySummary(policy.policy).map(line=><p key={line}>{line}</p>)}<p>الخصم والمهلة يحفظان لكل يوم عند إرسال حجزه. المواعيد بتوقيت دمشق.</p><p>أجرة اليوم: {policy.fare===null?"غير محددة؛ راجع المشرف":walletMoney(policy.fare)+" ل.س"}. مجموع {selected.length*repeat} أيام: {walletMoney(bookingTotal(policy.fare,selected.length*repeat))} ل.س.</p><p>مهلة الاسترداد: قبل الرحلة بـ {policy.cancellation_days_before} يوم، الساعة {clock12(policy.cancellation_cutoff)}. تطبق شروط اليوم المحفوظة.</p></>:<p>التكلفة ذهاب وإياب حسب أجرة منطقتك. السياسة اليومية الجديدة لم تُفعّل بعد؛ تبقى قواعد الإدارة الحالية.</p>}</div>
            {(!user?.university_id || user?.location_id == null || !user?.gender) && <Link href="/student/profile" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-amber-800">راجع بيانات الجامعة والمنطقة في ملفك<ArrowLeft size={16} /></Link>}
            <fieldset disabled={submitting || uncertain || !today || !policy || !!policyError || policy.enabled && policy.fare===null} className="space-y-4 disabled:opacity-60"><label className="block max-w-sm text-xs font-medium text-slate-500">اختر تاريخًا من الأسبوع المطلوب<DatePicker  required value={weekDate} min={today ? shiftRequestDate(today, 1) : undefined} onChange={event => changeWeek(event.target.value)} className={control + ' mt-2'} /></label>
                {policy?.enabled&&<label className="block max-w-sm text-xs font-semibold text-slate-500">تكرار نفس أيام الأسبوع<ModernSelect value={repeat} onChange={event=>{setRepeat(Number(event.target.value));setReview(false);}} className={control+' mt-2'}>{Array.from({length:policy.policy.recurrence_weeks},(_,i)=>i+1).map(n=><option key={n} value={n}>{n} أسابيع</option>)}</ModernSelect></label>}
                {!!week.length && <><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs leading-6 text-slate-500">{dayLabel(week[0].date)} — {dayLabel(week[6].date)}</p><button type="button" onClick={() => { setSelected(week.filter(day => day.available).map(day => day.date)); setReview(false); setFormError(''); }} className="min-h-11 text-xs font-semibold text-blue-600">اختيار كل الأيام المتاحة</button></div><div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">{week.map(day => { const checked = selected.includes(day.date); return <button key={day.date} type="button" disabled={!day.available} aria-pressed={checked} onClick={() => toggle(day.date)} className={`min-h-24 rounded-xl border p-3 text-center text-xs transition focus-visible:outline-2 focus-visible:outline-blue-500 disabled:cursor-not-allowed disabled:opacity-40 ${checked ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-blue-300'}`}><span className="mb-2 flex items-center justify-center gap-1 font-semibold">{checked && <Check size={14} />}{new Intl.DateTimeFormat('ar-SY-u-nu-latn', { timeZone: 'UTC', weekday: 'long' }).format(new Date(day.date))}</span><span className="block tabular-nums" dir="ltr">{day.date}</span>{!day.available && <span className="mt-2 block text-[10px]">الحجز من الغد</span>}</button>; })}</div></>}
                {selected.length > 0 && <p role="status" className="text-sm font-medium text-blue-700">اخترت {selected.length*repeat} أيام للحجز خلال {repeat} أسابيع</p>}
                {review && <ActionDialog title="تأكيد إرسال الحجز" busy={submitting} onClose={()=>{if(!busy.current)setReview(false);}}><section aria-label="مراجعة أيام الطلب" className="rounded-2xl border border-blue-100 bg-blue-50 p-4"><h3 className="text-sm font-semibold text-blue-900">راجع حجزك والتكلفة قبل التأكيد</h3><div className="my-3 grid grid-cols-2 gap-3"><div className="rounded-xl bg-white p-3"><p className="text-[10px] text-slate-500">الأيام المختارة</p><p className="mt-1 text-lg font-bold text-blue-900">{selected.length*repeat}</p></div><div className="rounded-xl bg-white p-3"><p className="text-[10px] text-slate-500">إجمالي أجرة الأيام</p><p className="mt-1 text-lg font-bold text-blue-900">{policy?.enabled?walletMoney(bookingTotal(policy.fare,selected.length*repeat))+" ل.س":"حسب النظام السابق"}</p></div></div><ul className="mt-2 space-y-1 text-xs leading-7 text-blue-800">{expandedBookingDates(selected,repeat).map(date => <li key={date}>{dayLabel(date)}</li>)}</ul><p className="mt-2 text-xs leading-7 text-blue-800">سيصل الطلب إلى الإدارة للمراجعة، ويمكنك متابعة حالة كل يوم في السجل أدناه.</p></section><div className="flex gap-2"><button type="button" disabled={submitting} onClick={submit} className="min-h-12 flex-1 rounded-xl bg-blue-600 px-4 text-sm font-bold text-white disabled:opacity-40">{submitting?"جارٍ إرسال الحجز…":"تأكيد وإرسال الحجز"}</button><button type="button" disabled={submitting} onClick={()=>setReview(false)} className="min-h-12 rounded-xl border border-slate-200 px-4 text-sm text-slate-600">تعديل الأيام</button></div>{formError&&<p role="alert" className="text-xs leading-7 text-red-600">{formError}</p>}</ActionDialog>}
                <div className="flex flex-wrap gap-2"><button type="submit" disabled={!selected.length} className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 text-sm font-semibold text-white disabled:opacity-40">{submitting ? 'جارٍ الإرسال…' : review ? 'تأكيد إرسال الطلب' : 'مراجعة الطلب'}<ArrowLeft size={16} /></button>{review && <button type="button" onClick={() => setReview(false)} className="min-h-11 rounded-xl border border-slate-200 px-4 text-sm text-slate-600">تعديل الاختيار</button>}</div>
            </fieldset>
            {formError && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm leading-7 text-red-700">{formError}</p>}
            {uncertain && <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs leading-7 text-amber-900"><p>لم نُعِد الإرسال تلقائيًا لتجنّب تكرار الطلب. افتح السجل وتحقّق من الأيام وحالة الطلب.</p><div className="flex flex-wrap gap-2"><button type="button" onClick={() => { result.refresh(); historyRef.current?.scrollIntoView({ block: 'start', behavior: 'auto' }); }} className="min-h-11 rounded-xl bg-white px-3 font-semibold">تحديث وعرض السجل</button><button type="button" onClick={() => { setUncertain(false); setSelected([]); setWeekDate(''); setReview(false); setFormError(''); draft.current = null; }} className="min-h-11 px-2 underline">راجعت السجل، إعداد طلب جديد</button></div></div>}
        </form>
        <section ref={historyRef} className="scroll-mt-24 space-y-4"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="flex items-center gap-2 font-semibold text-slate-800"><ClipboardList size={20} className="text-blue-600" />سجل طلباتي</h2><p role="status" className="text-xs text-slate-500">{!today || result.loading ? 'جارٍ تحميل الطلبات…' : rangeError ? 'راجع الفترة الزمنية' : result.error ? 'تعذّر تحميل الطلبات' : `${result.count} طلب مطابق`}</p></div>
            <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4"><p className="text-xs leading-6 text-slate-500">التصفية حسب تاريخ إنشاء الطلب، حتى 93 يومًا للفترة. اختيار حالة يعرض الطلب كاملًا إذا تطابقت حالة أحد أيامه.</p><div className="grid gap-3 sm:grid-cols-2"><label className="text-xs text-slate-500">من تاريخ الإنشاء<DatePicker  value={start} aria-invalid={!!rangeError} aria-describedby={rangeError ? 'student-range-error' : undefined} onChange={event => setStart(event.target.value)} className={control + ' mt-2'} /></label><label className="text-xs text-slate-500">إلى تاريخ الإنشاء<DatePicker  value={end} aria-invalid={!!rangeError} aria-describedby={rangeError ? 'student-range-error' : undefined} onChange={event => setEnd(event.target.value)} className={control + ' mt-2'} /></label></div><div className="flex flex-wrap items-center gap-2">{[[7, 'آخر 7 أيام'], [30, 'آخر 30 يومًا'], [93, 'آخر 93 يومًا']].map(([days, title]) => <button key={days} type="button" disabled={!today} aria-pressed={!!today && start === shiftRequestDate(today, -(days - 1)) && end === today} onClick={() => period(days)} className={`min-h-11 rounded-xl px-3 text-xs ${today && start === shiftRequestDate(today, -(days - 1)) && end === today ? 'bg-blue-50 text-blue-700' : 'bg-slate-50 text-slate-500'}`}>{title}</button>)}<button type="button" disabled={!today} onClick={resetHistory} className="mr-auto min-h-11 px-2 text-xs font-semibold text-slate-500">إعادة الضبط</button></div>{rangeError && <p id="student-range-error" role="alert" className="rounded-xl bg-amber-50 p-3 text-xs text-amber-900">{rangeError}</p>}<div aria-label="تصفية حالة الطلب" className="flex flex-wrap gap-2 border-t border-slate-100 pt-4">{[['', 'جميع الحالات'], ['pending', 'قيد المراجعة'], ['approved', 'موافق'], ['assigned', 'مسند إلى رحلة'], ['rejected', 'مرفوض أو ملغى']].map(([value, title]) => <button key={value} type="button" aria-pressed={status === value} onClick={() => setStatus(value)} className={`min-h-11 rounded-xl px-3 text-xs font-medium ${status === value ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-600'}`}>{title}</button>)}</div></div>
            <div aria-busy={result.loading}>{!today || result.loading ? <div role="status" className="grid gap-4 lg:grid-cols-2"><span className="sr-only">جارٍ تحميل الطلبات</span>{[0, 1].map(index => <div key={index} aria-hidden="true" className="h-48 rounded-2xl bg-slate-200/50 motion-safe:animate-pulse" />)}</div> : rangeError ? <p className="rounded-2xl border border-dashed border-slate-200 bg-white p-8 text-center text-sm text-slate-500">اختر فترة صحيحة لعرض طلباتك.</p> : result.error ? <div role="alert" className="rounded-2xl border border-red-100 bg-white p-8 text-center"><AlertCircle size={28} className="mx-auto mb-3 text-red-400" /><p className="text-sm text-slate-600">{result.error}</p><button type="button" onClick={result.refresh} className="mt-3 min-h-11 rounded-xl bg-red-50 px-4 text-sm font-semibold text-red-700">إعادة المحاولة</button></div> : !groups.length ? <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-8 text-center"><ClipboardList size={30} className="mx-auto mb-3 text-slate-300" /><h3 className="font-semibold text-slate-700">لا توجد طلبات ضمن هذه التصفية</h3><p className="mt-2 text-sm leading-7 text-slate-500">جرّب فترة أخرى أو أنشئ طلبًا جديدًا من أعلى الصفحة.</p><button type="button" onClick={() => { formRef.current?.scrollIntoView({ block: 'start', behavior: 'auto' }); formRef.current?.querySelector('input')?.focus(); }} className="mt-3 min-h-11 text-sm font-semibold text-blue-600">الانتقال إلى طلب جديد</button></div> : <div className="grid gap-4 lg:grid-cols-2">{groups.map(group => <article key={group.key} className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className="mb-4 flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-semibold text-slate-700">طلب من {group.days.length} أيام</h3><Badge status={group.status} /></div><p className="mb-4 text-xs text-slate-400">أُنشئ: {createdLabel(group.created_at)}</p><ul className="flex-1 space-y-2">{group.days.map(day => <li key={day.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 p-3"><span className="text-xs text-slate-600">{dayLabel(day.date)}</span><div className="flex flex-wrap items-center gap-2"><Badge status={day.status} /><BookingCancelButton day={day} onDone={result.refresh} /></div><BookingDayInfo finance={day.finance} /></li>)}</ul><div className="mt-4 border-t border-slate-100 pt-3">{!group.group_id ? <p className="text-xs leading-7 text-slate-500">طلب قديم للعرض فقط. تواصل مع الإدارة بخصوص مواعيده.</p> : group.days.some(day => day.status === 'assigned') ? <Link href="/student/next" className="flex min-h-11 items-center justify-center gap-2 text-sm font-semibold text-blue-600">عرض الرحلات القادمة<ArrowLeft size={16} /></Link> : <p className="text-xs leading-7 text-slate-500">{group.pendingCount ? 'طلبك بانتظار مراجعة المشرف.' : 'تواصل مع الإدارة عند الحاجة إلى مساعدة بخصوص الطلب.'}</p>}</div></article>)}</div>}</div>
            {!rangeError && !result.loading && !result.error && result.count > 0 && <nav aria-label="صفحات طلباتي" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">الصفحة {result.page + 1} من {pages} · حتى {result.pageSize} طلب في الصفحة</p><div className="flex gap-2"><button type="button" disabled={result.page === 0} onClick={() => result.setPage(result.page - 1)} className="flex min-h-11 items-center gap-1 rounded-xl border border-slate-200 px-3 text-sm text-slate-600 disabled:opacity-40"><ChevronRight size={16} />السابق</button><button type="button" disabled={result.page + 1 >= pages} onClick={() => result.setPage(result.page + 1)} className="flex min-h-11 items-center gap-1 rounded-xl bg-blue-600 px-3 text-sm text-white disabled:opacity-40">التالي<ChevronLeft size={16} /></button></div></nav>}
        </section>

    </div>;
}
