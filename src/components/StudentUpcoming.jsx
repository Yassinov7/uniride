'use client';
import BusName from '@/components/BusName';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { BusFront, CalendarDays, Clock3, RefreshCw, ArrowLeft, AlertCircle, History } from 'lucide-react';
import toast from 'react-hot-toast';
import { useUserStore } from '@/store/userStore';
import { apiData } from '@/lib/api';
import { overviewClock } from '@/lib/student-overview.mjs';
import { upcomingGoRides, filterUpcomingRides, rideDateLabel, rideTimeLabel } from '@/lib/student-rides.mjs';
import StudentRideDialog from '@/components/StudentRideDialog';

const periods = [['all', 'جميع المواعيد'], ['today', 'اليوم'], ['week', 'خلال 7 أيام'], ['month', 'خلال 30 يومًا']];

function RideSchedule({ ride }) {
    return <div className="space-y-3 text-sm text-slate-600"><p className="flex items-start gap-2"><CalendarDays size={17} className="mt-0.5 shrink-0 text-slate-400" /><span>{rideDateLabel(ride.date)}</span></p><p className="flex items-center gap-2"><Clock3 size={17} className="shrink-0 text-slate-400" /><span>{rideTimeLabel(ride)}</span></p><p className="flex items-start gap-2"><BusFront size={17} className="mt-0.5 shrink-0 text-slate-400" /><span className="break-words"><BusName busId={ride.bus_id || ride.buses?.id} name={ride.buses?.name || 'اسم الباص غير متاح'} /></span></p></div>;
}

export default function StudentUpcoming() {
    const userId = useUserStore(state => state.user?.id);
    const [now, setNow] = useState(null);
    const [revision, setRevision] = useState(0);
    const [period, setPeriod] = useState('all');
    const [selection, setSelection] = useState(null);
    const [snapshot, setSnapshot] = useState({ key: '', data: [], error: '', receivedAt: null });
    const manual = useRef(false);
    const clock = now ? overviewClock(now) : null;
    const date = clock?.date;
    const key = `${userId}:${date}:${revision}`;
    const loading = !date || !userId || snapshot.key !== key;
    const error = loading ? '' : snapshot.error;
    const rides = !loading && !error ? upcomingGoRides(snapshot.data, clock) : [];
    const filtered = clock ? filterUpcomingRides(rides, period, date) : [];
    const next = rides[0];
    const activeRide = selection?.key === key ? rides.find(ride => ride.id === selection.id) : null;
    const todayCount = rides.filter(ride => ride.date === date).length;
    useEffect(() => {
        const tick = () => setNow(new Date());
        tick(); const timer = setInterval(tick, 60000);
        return () => clearInterval(timer);
    }, []);
    useEffect(() => {
        if (!userId || !date) return;
        const controller = new AbortController();
        const notify = manual.current; manual.current = false;
        void (async () => {
            try {
                const result = await apiData('my-upcoming', { date, type: 'go' }, { signal: controller.signal });
                if (!Array.isArray(result.data)) throw new Error('تعذّر عرض المواعيد. حاول تحديث الصفحة.');
                if (controller.signal.aborted) return;
                setSnapshot({ key, data: result.data, error: '', receivedAt: new Date() });
                if (notify) toast.success('تم تحديث رحلاتك');
            } catch (failure) {
                if (controller.signal.aborted) return;
                const message = failure.message || 'تعذّر تحميل رحلاتك. حاول مجددًا.';
                setSnapshot({ key, data: [], error: message, receivedAt: null });
                if (notify) toast.error(message);
            }
        })();
        return () => controller.abort();
    }, [userId, date, revision, key]);
    const refresh = () => { manual.current = true; setSelection(null); setRevision(value => value + 1); };
    const open = ride => setSelection({ key, id: ride.id });

    return <div dir="rtl" className="mx-auto mb-24 max-w-6xl space-y-5 p-4 text-right">
        <header className="flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-3"><span className="rounded-2xl bg-blue-600 p-3 text-white"><BusFront size={24} /></span><div><h1 className="text-xl font-bold text-slate-900">رحلاتي القادمة</h1><p className="mt-1 text-sm text-slate-500">رحلات الذهاب المسجّلة لك ومواعيدها بتوقيت دمشق</p></div></div><button type="button" onClick={refresh} disabled={loading} className="flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm text-slate-600 disabled:opacity-40"><RefreshCw size={16} className={loading ? 'motion-safe:animate-spin' : ''} />{loading ? 'جارٍ التحديث' : 'تحديث الرحلات'}</button></header>
        <section aria-label="رحلات الذهاب" aria-busy={loading} className="space-y-5">
            {loading ? <div role="status" className="space-y-4"><span className="sr-only">جارٍ تحميل رحلاتك القادمة</span><div aria-hidden="true" className="h-64 rounded-3xl bg-slate-200/60 motion-safe:animate-pulse" /><div aria-hidden="true" className="grid gap-3 sm:grid-cols-3">{[0, 1, 2].map(index => <div key={index} className="h-28 rounded-2xl bg-slate-200/50 motion-safe:animate-pulse" />)}</div></div>
                : error ? <div role="alert" className="rounded-2xl border border-red-100 bg-white px-5 py-10 text-center"><AlertCircle size={30} className="mx-auto mb-4 text-red-400" /><h2 className="font-semibold text-slate-800">تعذّر تحميل المواعيد</h2><p className="mt-2 text-sm leading-7 text-slate-500">{error}</p><button type="button" onClick={refresh} className="mt-4 min-h-11 rounded-xl bg-red-50 px-4 text-sm font-semibold text-red-700">إعادة المحاولة</button></div>
                    : !next ? <div className="rounded-3xl border border-dashed border-slate-200 bg-white px-5 py-12 text-center"><span className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-blue-50 text-blue-400"><BusFront size={30} /></span><h2 className="text-lg font-bold text-slate-800">لا توجد رحلة ذهاب مسندة إليك حاليًا</h2><p className="mx-auto mt-3 max-w-md text-sm leading-7 text-slate-500">الموافقة على طلب الحجز تسبق إسنادك إلى رحلة. تابع حالة طلبك ومواعيده من صفحة الحجز.</p><Link href="/student/request" className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-xl bg-blue-600 px-5 text-sm font-semibold text-white">متابعة طلباتي<ArrowLeft size={16} /></Link></div>
                        : <>
                            <section aria-labelledby="nearest-ride-heading" className="overflow-hidden rounded-3xl border border-blue-100 bg-white shadow-sm"><div className="flex flex-wrap items-center justify-between gap-3 bg-blue-700 px-5 py-4 text-white"><div><p className="mb-1 text-xs text-blue-100">أقرب موعد مسجّل لك</p><h2 id="nearest-ride-heading" className="text-lg font-bold">{next.date === date ? 'رحلتك اليوم' : 'رحلة الذهاب القادمة'}</h2></div><span className="rounded-xl bg-white/15 px-3 py-2 text-xs font-medium">مسجّل على الرحلة</span></div><div className="grid items-center gap-5 p-5 sm:grid-cols-[1fr_auto]"><RideSchedule ride={next} /><button type="button" onClick={() => open(next)} className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-blue-50 px-5 text-sm font-semibold text-blue-700 hover:bg-blue-100">تفاصيل الرحلة<ArrowLeft size={16} /></button></div></section>
                            <div className="grid grid-cols-3 gap-2 sm:gap-4">{[['مواعيد اليوم', todayCount], ['بعد اليوم', rides.length - todayCount], ['كل المواعيد', rides.length]].map(([label, count]) => <div key={label} className="rounded-2xl border border-slate-200 bg-white p-3 sm:p-5"><p className="text-xs leading-6 text-slate-500">{label}</p><p className="mt-2 text-2xl font-bold tabular-nums text-slate-800">{count.toLocaleString('ar-SY-u-nu-latn')}</p></div>)}</div>
                            <section aria-labelledby="upcoming-list-title" className="space-y-4"><div className="flex flex-wrap items-center justify-between gap-3"><h2 id="upcoming-list-title" className="font-semibold text-slate-800">جدول مواعيدي</h2><p role="status" className="text-xs text-slate-500">{filtered.length} من {rides.length} رحلة</p></div><div aria-label="تصفية مواعيد الرحلات" className="flex flex-wrap gap-2 rounded-2xl border border-slate-200 bg-white p-3">{periods.map(([value, label]) => <button key={value} type="button" aria-pressed={period === value} onClick={() => setPeriod(value)} className={`min-h-11 rounded-xl px-3 text-xs font-medium ${period === value ? 'bg-blue-600 text-white' : 'bg-slate-50 text-slate-600 hover:bg-blue-50'}`}>{label}</button>)}</div>
                                {!filtered.length ? <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-8 text-center"><CalendarDays size={28} className="mx-auto mb-3 text-slate-300" /><h3 className="font-semibold text-slate-700">لا توجد مواعيد ضمن الفترة المختارة</h3><button type="button" onClick={() => setPeriod('all')} className="mt-3 min-h-11 px-4 text-sm font-semibold text-blue-600">عرض جميع المواعيد</button></div> : <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{filtered.map(ride => <article key={ride.id} className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className="mb-4 flex items-center justify-between gap-3"><h3 className="text-sm font-bold text-slate-800">رحلة ذهاب</h3><span className={`rounded-lg px-2.5 py-1.5 text-xs ${ride.date === date ? 'bg-blue-50 text-blue-700' : 'bg-slate-100 text-slate-600'}`}>{ride.date === date ? 'اليوم' : 'موعد قادم'}</span></div><div className="flex-1"><RideSchedule ride={ride} /></div><button type="button" onClick={() => open(ride)} className="mt-5 flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 text-xs font-semibold text-blue-600 hover:bg-blue-50">عرض التفاصيل<ArrowLeft size={15} /></button></article>)}</div>}
                            </section>
                        </>}
        </section>
        <Link href="/student/return" className="flex min-h-12 items-center justify-center rounded-xl bg-emerald-50 px-4 text-sm font-semibold text-emerald-800">عودة اليوم وتأكيد انتهاء الدوام</Link><footer className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-slate-100 p-4"><div className="space-y-1 text-xs leading-6 text-slate-500"><p>تظل رحلة اليوم ظاهرة حتى السادسة مساءً بتوقيت دمشق.</p>{!loading && !error && snapshot.receivedAt && <p>آخر تحديث: {new Intl.DateTimeFormat('ar-SY-u-nu-latn', { timeZone: 'Asia/Damascus', hour: 'numeric', minute: '2-digit', hour12: true }).format(snapshot.receivedAt)}</p>}</div><Link href="/student/history" className="flex min-h-11 items-center gap-2 text-xs font-semibold text-blue-600"><History size={16} />سجل الرحلات<ArrowLeft size={15} /></Link></footer>
        {activeRide && <StudentRideDialog key={activeRide.id} ride={activeRide} onClose={() => setSelection(null)} />}
    </div>;
}
