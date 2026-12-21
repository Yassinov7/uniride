'use client';
import BusName from '@/components/BusName';
import ModernSelect from '@/components/ui/ModernSelect';
import DatePicker from '@/components/ui/DatePicker';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { History, CalendarDays, RefreshCw, AlertCircle, ArrowLeft, ChevronRight, ChevronLeft, X, BusFront, Clock3 } from 'lucide-react';
import toast from 'react-hot-toast';
import usePagedData from '@/hooks/usePagedData';
import { useUserStore } from '@/store/userStore';
import { overviewClock } from '@/lib/student-overview.mjs';
import { shiftRequestDate } from '@/lib/student-request.mjs';
import { rideRangeError, rideDateLabel, rideTimeLabel, rideHistoryState, rideTypeLabel } from '@/lib/student-rides.mjs';
import StudentRideDialog from '@/components/StudentRideDialog';

const control = 'mt-2 min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:ring-2 focus:ring-blue-500';
const moments = [['', 'كل المواعيد'], ['past', 'قبل اليوم'], ['today', 'اليوم'], ['future', 'بعد اليوم']];
function StateBadge({ ride, today }) {
    const state = rideHistoryState(ride, today);
    return <span className={`inline-flex whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium ${state.style}`}>{state.label}</span>;
}

function HistoryContent({ userId }) {
    const [today, setToday] = useState('');
    const [start, setStart] = useState('');
    const [end, setEnd] = useState('');
    const [type, setType] = useState('');
    const [when, setWhen] = useState('');
    const [selection, setSelection] = useState(null);
    const refreshIntent = useRef(null);
    const rangeError = rideRangeError(start, end);
    const result = usePagedData('my-rides', { start, end, type, when, ...(when ? { date: today } : {}) }, { enabled: !!userId && !!today && !rangeError });
    const viewKey = JSON.stringify({ start, end, type, when, today, page: result.page });
    const activeRide = !result.loading && !result.error && !rangeError && selection?.key === viewKey ? result.data.find(ride => ride.id === selection.id) : null;
    const pages = Math.max(1, Math.ceil(result.count / result.pageSize));
    const { loading, error, page, setPage } = result;
    useEffect(() => {
        const tick = () => setToday(overviewClock().date);
        tick(); const timer = setInterval(tick, 60000);
        return () => clearInterval(timer);
    }, []);
    useEffect(() => {
        if (!loading && !error && !rangeError && page >= pages && page > 0) setPage(pages - 1);
    }, [loading, error, rangeError, page, pages, setPage]);
    useEffect(() => {
        if (refreshIntent.current !== viewKey) { refreshIntent.current = null; return; }
        if (loading || rangeError) return;
        refreshIntent.current = null;
        if (error) toast.error(error);
        else toast.success('تم تحديث سجل رحلاتك');
    }, [loading, error, rangeError, viewKey]);
    const refresh = () => { setSelection(null); refreshIntent.current = viewKey; result.refresh(); };
    const reset = () => { setStart(''); setEnd(''); setType(''); setWhen(''); setSelection(null); };
    const period = days => { setStart(days ? shiftRequestDate(today, -(days - 1)) : ''); setEnd(days ? today : ''); setWhen(''); };
    const open = ride => setSelection({ key: viewKey, id: ride.id });
    const chips = [
        ...(start || end ? [{ label: `التاريخ: ${start || 'دون بداية'} — ${end || 'دون نهاية'}`, clear: () => { setStart(''); setEnd(''); } }] : []),
        ...(type ? [{ label: `النوع: ${rideTypeLabel(type)}`, clear: () => setType('') }] : []),
        ...(when ? [{ label: `الموعد: ${moments.find(([value]) => value === when)[1]}`, clear: () => setWhen('') }] : []),
    ];

    return <div dir="rtl" className="mx-auto mb-24 max-w-6xl space-y-5 p-4 text-right">
        <header className="flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-3"><span className="rounded-2xl bg-blue-600 p-3 text-white"><History size={24} /></span><div><h1 className="text-xl font-bold text-slate-900">سجل رحلاتي</h1><p className="mt-1 text-sm text-slate-500">راجع مواعيد الرحلات المسجّلة لك وتفاصيلها</p></div></div><button type="button" disabled={!today || loading || !!rangeError} onClick={refresh} className="flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm text-slate-600 disabled:opacity-40"><RefreshCw size={16} className={loading ? 'motion-safe:animate-spin' : ''} />تحديث السجل</button></header>
        <section aria-label="تصفية سجل الرحلات" className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"><div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-sm font-semibold text-slate-800">ابحث بالفترة والنوع</h2><p className="mt-1 text-xs leading-6 text-slate-500">التصفية حسب تاريخ الرحلة. يمكنك ترك أحد التاريخين فارغًا.</p></div><button type="button" onClick={reset} className="min-h-11 px-2 text-xs font-semibold text-slate-500 hover:text-blue-600">إعادة الضبط</button></div><div className="grid gap-3 sm:grid-cols-3"><label className="text-xs text-slate-500">من تاريخ الرحلة<DatePicker  value={start} onChange={event => setStart(event.target.value)} aria-invalid={!!rangeError} aria-describedby={rangeError ? 'ride-history-range-error' : undefined} className={control} /></label><label className="text-xs text-slate-500">إلى تاريخ الرحلة<DatePicker  value={end} onChange={event => setEnd(event.target.value)} aria-invalid={!!rangeError} aria-describedby={rangeError ? 'ride-history-range-error' : undefined} className={control} /></label><label className="text-xs text-slate-500">نوع الرحلة<ModernSelect value={type} onChange={event => setType(event.target.value)} className={control}><option value="">ذهاب وعودة</option><option value="go">ذهاب</option><option value="return">عودة</option></ModernSelect></label></div>
            <div className="flex flex-wrap gap-2">{[[0, 'كل التواريخ'], [7, 'آخر 7 أيام'], [30, 'آخر 30 يومًا'], [90, 'آخر 90 يومًا']].map(([days, label]) => { const selected = !!today && (days ? start === shiftRequestDate(today, -(days - 1)) && end === today : !start && !end); return <button key={days} type="button" disabled={!today} aria-pressed={selected} onClick={() => period(days)} className={`min-h-11 rounded-xl px-3 text-xs ${selected ? 'bg-blue-50 text-blue-700' : 'bg-slate-50 text-slate-500'}`}>{label}</button>; })}</div>
            {rangeError && <p id="ride-history-range-error" role="alert" className="rounded-xl bg-amber-50 p-3 text-xs leading-7 text-amber-900">{rangeError}</p>}
            <div aria-label="تصفية موعد الرحلة" className="flex flex-wrap gap-2 border-t border-slate-100 pt-4">{moments.map(([value, label]) => <button key={value} type="button" aria-pressed={when === value} onClick={() => setWhen(value)} className={`min-h-11 rounded-xl px-3 text-xs font-medium ${when === value ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-600'}`}>{label}</button>)}</div>
        </section>
        {!!chips.length && <div aria-label="الفلاتر المطبّقة" className="flex flex-wrap gap-2">{chips.map(chip => <button key={chip.label} type="button" onClick={chip.clear} aria-label={`إزالة فلتر ${chip.label}`} className="flex min-h-9 items-center gap-2 rounded-lg border border-blue-100 bg-blue-50 px-3 text-xs text-blue-700">{chip.label}<X size={13} /></button>)}</div>}
        <p className="rounded-xl bg-slate-100 p-4 text-xs leading-7 text-slate-600">الحالة تعبّر عن تاريخ الموعد بتوقيت دمشق. السجل لا يتضمن تأكيدًا لتنفيذ الرحلة فعليًا.</p>
        <section aria-label="الرحلات المسجّلة" aria-busy={loading} className="space-y-4"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold text-slate-800">الرحلات المسجّلة</h2><p role="status" className="text-xs text-slate-500">{!today || loading ? 'جارٍ تحميل السجل…' : rangeError ? 'راجع الفترة الزمنية' : error ? 'تعذّر تحميل السجل' : result.count ? `عرض ${page * result.pageSize + 1}–${Math.min((page + 1) * result.pageSize, result.count)} من ${result.count} رحلة` : 'لا توجد نتائج'}</p></div>
            {!today || loading ? <div role="status" className="grid gap-4 sm:grid-cols-2"><span className="sr-only">جارٍ تحميل سجل الرحلات</span>{[0, 1, 2, 3].map(index => <div key={index} aria-hidden="true" className="h-44 rounded-2xl bg-slate-200/50 motion-safe:animate-pulse" />)}</div>
                : rangeError ? <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-8 text-center"><CalendarDays size={28} className="mx-auto mb-3 text-slate-300" /><p className="text-sm text-slate-500">اختر فترة صحيحة لعرض السجل.</p></div>
                    : error ? <div role="alert" className="rounded-2xl border border-red-100 bg-white p-8 text-center"><AlertCircle size={30} className="mx-auto mb-3 text-red-400" /><h3 className="font-semibold text-slate-800">تعذّر تحميل سجل رحلاتك</h3><p className="mt-2 text-sm leading-7 text-slate-500">{error}</p><button type="button" onClick={refresh} className="mt-4 min-h-11 rounded-xl bg-red-50 px-4 text-sm font-semibold text-red-700">إعادة المحاولة</button></div>
                        : !result.data.length ? <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-10 text-center"><History size={30} className="mx-auto mb-4 text-slate-300" /><h3 className="font-semibold text-slate-800">{chips.length ? 'لا توجد رحلات تطابق الفلاتر' : 'سجل رحلاتك فارغ حاليًا'}</h3><p className="mt-2 text-sm leading-7 text-slate-500">{chips.length ? 'جرّب فترة أو نوعًا آخر، أو أزل الفلاتر.' : 'ستظهر هنا الرحلات بعد تسجيلك عليها من الإدارة.'}</p>{chips.length ? <button type="button" onClick={reset} className="mt-4 min-h-11 rounded-xl bg-blue-50 px-4 text-sm font-semibold text-blue-600">عرض السجل كاملًا</button> : <Link href="/student/request" className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white">متابعة طلباتي<ArrowLeft size={16} /></Link>}</div>
                            : <>
                                <div className="hidden overflow-x-auto rounded-2xl border border-slate-200 bg-white lg:block"><table className="w-full text-right text-sm"><thead className="bg-slate-50 text-xs text-slate-500"><tr>{['تاريخ الرحلة', 'الموعد', 'النوع', 'الباص', 'حالة الموعد', ''].map((title, index) => <th key={index} scope="col" className="px-4 py-4 font-medium">{title || <span className="sr-only">التفاصيل</span>}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{result.data.map(ride => <tr key={ride.id} className="hover:bg-blue-50/40"><td className="px-4 py-4 text-slate-700">{rideDateLabel(ride.date)}</td><td className="whitespace-nowrap px-4 py-4 text-slate-600">{rideTimeLabel(ride)}</td><td className="px-4 py-4 text-slate-600">{rideTypeLabel(ride.route_type)}</td><td className="max-w-48 break-words px-4 py-4 text-slate-600"><BusName busId={ride.bus_id || ride.buses?.id} name={ride.buses?.name || 'غير متاح'} /></td><td className="px-4 py-4"><StateBadge ride={ride} today={today} /></td><td className="px-4 py-2"><button type="button" onClick={() => open(ride)} className="min-h-11 rounded-xl px-3 text-xs font-semibold text-blue-600 hover:bg-blue-50">التفاصيل</button></td></tr>)}</tbody></table></div>
                                <div className="grid gap-4 sm:grid-cols-2 lg:hidden">{result.data.map(ride => <article key={ride.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className="mb-4 flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-semibold text-slate-800">رحلة {rideTypeLabel(ride.route_type)}</h3><StateBadge ride={ride} today={today} /></div><p className="mb-3 flex items-start gap-2 text-sm text-slate-600"><CalendarDays size={17} className="mt-0.5 shrink-0 text-slate-400" /><span>{rideDateLabel(ride.date)}</span></p><p className="mb-3 flex items-center gap-2 text-sm text-slate-600"><Clock3 size={17} className="text-slate-400" />{rideTimeLabel(ride)}</p><p className="flex items-start gap-2 text-sm text-slate-600"><BusFront size={17} className="mt-0.5 shrink-0 text-slate-400" /><span className="break-words"><BusName busId={ride.bus_id || ride.buses?.id} name={ride.buses?.name || 'اسم الباص غير متاح'} /></span></p><button type="button" onClick={() => open(ride)} className="mt-5 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-slate-200 text-xs font-semibold text-blue-600">تفاصيل الرحلة<ArrowLeft size={15} /></button></article>)}</div>
                            </>}
        </section>
        {!rangeError && !loading && !error && result.count > 0 && <nav aria-label="صفحات سجل رحلاتي" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">الصفحة {page + 1} من {pages} · حتى {result.pageSize} رحلة في الصفحة</p><div className="flex gap-2"><button type="button" disabled={page === 0} onClick={() => setPage(page - 1)} className="flex min-h-11 items-center gap-1 rounded-xl border border-slate-200 px-3 text-sm text-slate-600 disabled:opacity-40"><ChevronRight size={16} />السابق</button><button type="button" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)} className="flex min-h-11 items-center gap-1 rounded-xl bg-blue-600 px-3 text-sm text-white disabled:opacity-40">التالي<ChevronLeft size={16} /></button></div></nav>}
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs leading-7 text-slate-500"><p>الأحدث حسب تاريخ الرحلة أولًا. سجلات العودة متاحة للقراءة فقط.</p><Link href="/student/next" className="flex min-h-11 items-center gap-2 font-semibold text-blue-600">رحلاتي القادمة<ArrowLeft size={15} /></Link></div>
        {activeRide && <StudentRideDialog key={activeRide.id} ride={activeRide} context="history" onClose={() => setSelection(null)} />}
    </div>;
}

export default function StudentRideHistory() {
    const userId = useUserStore(state => state.user?.id);
    return <HistoryContent key={userId || 'guest'} userId={userId} />;
}
