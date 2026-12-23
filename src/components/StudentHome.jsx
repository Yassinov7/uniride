'use client';
import { latinDigits } from '@/lib/ui-format.mjs';
import BusName from '@/components/BusName';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, BusFront, CalendarDays, Clock3, Wallet, ClipboardList, RefreshCw, AlertCircle, UserRound, History } from 'lucide-react';
import toast from 'react-hot-toast';
import { useUserStore } from '@/store/userStore';
import { apiData } from '@/lib/api';
import { overviewClock, overviewRide, overviewBalance } from '@/lib/student-overview.mjs';
import { groupRequests, requestStatus } from '@/lib/request-groups.mjs';
import { walletMoney } from '@/lib/wallet-input.mjs';
import SupportCard from '@/components/SupportCard';
import StudentReturnPanel from '@/components/StudentReturnPanel';

const pending = () => ({ loading: true, error: '', data: null });
const initial = () => ({ wallet: pending(), rides: pending(), requests: pending() });
const dateLabel = date => new Intl.DateTimeFormat('ar-SY-u-nu-latn', { timeZone: 'Asia/Damascus', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(`${date}T12:00:00+03:00`));
const linkStyle = 'inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-blue-600 focus-visible:outline-2 focus-visible:outline-blue-500';

function PanelState({ value, onRetry, children }) {
    if (value.loading) return <div role="status" className="space-y-3 py-4"><span className="sr-only">جارٍ تحميل البيانات</span><div aria-hidden="true" className="h-7 w-2/3 rounded-lg bg-slate-100 motion-safe:animate-pulse" /><div aria-hidden="true" className="h-4 w-full rounded-lg bg-slate-100 motion-safe:animate-pulse" /></div>;
    if (value.error) return <div role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm leading-6 text-red-700"><p className="flex items-start gap-2"><AlertCircle size={17} className="mt-1 shrink-0" />{value.error}</p><button type="button" onClick={onRetry} className="mt-2 min-h-11 font-semibold underline">إعادة المحاولة</button></div>;
    return children;
}

export default function StudentHome() {
    const user = useUserStore(state => state.user);
    const [now, setNow] = useState(null);
    const [revision, setRevision] = useState(0);
    const [snapshot, setSnapshot] = useState(() => ({ owner: null, values: initial() }));
    const manual = useRef(false);
    const clock = now ? overviewClock(now) : null;
    const date = clock?.date;
    const start = clock?.start;
    const values = snapshot.owner === user?.id ? snapshot.values : initial();
    const loading = Object.values(values).some(value => value.loading);
    useEffect(() => {
        const tick = () => setNow(new Date());
        tick(); const timer = setInterval(tick, 60000);
        return () => clearInterval(timer);
    }, []);
    useEffect(() => {
        if (!user?.id || !date) return;
        const owner = user.id;
        const controller = new AbortController();
        const notify = manual.current; manual.current = false;
        setSnapshot({ owner, values: initial() });
        const tasks = [
            ['wallet', 'my-wallet', {}],
            ['rides', 'my-upcoming', { date, type: 'go' }],
            ['requests', 'my-requests', { start, end: date, page: 0 }],
        ];
        let failed = false;
        void Promise.all(tasks.map(async ([name, resource, params]) => {
            let value;
            try {
                const result = await apiData(resource, params, { signal: controller.signal });
                if (name !== 'wallet' && !Array.isArray(result.data)) throw new Error('تعذّر عرض البيانات. حاول مرة أخرى.');
                value = { loading: false, error: '', data: result.data };
            } catch (error) {
                failed = true;
                value = { loading: false, error: error.message || 'تعذّر تحميل البيانات. حاول مجددًا.', data: null };
            }
            if (!controller.signal.aborted) setSnapshot(current => current.owner === owner ? { owner, values: { ...current.values, [name]: value } } : current);
        })).then(() => {
            if (notify && !controller.signal.aborted) {
                if (failed) toast.error('تعذّر تحديث بعض الأقسام. يمكنك إعادة المحاولة.');
                else toast.success('تم تحديث بياناتك');
            }
        });
        return () => controller.abort();
    }, [user?.id, date, start, revision]);

    const refresh = () => { manual.current = true; setRevision(current => current + 1); };
    const ride = clock ? overviewRide(values.rides.data || [], clock) : null;
    const balance = overviewBalance(values.wallet.data);
    const request = groupRequests(values.requests.data || [])[0];
    const status = request ? requestStatus(request.status) : null;
    const needsProfile = !user?.full_name?.trim() || !user?.university_id || user?.location_id == null || !user?.gender;
    const timeLabel = ride ? new Intl.DateTimeFormat('ar-SY-u-nu-latn', { timeZone: 'Asia/Damascus', hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(`${ride.date}T${ride.time}+03:00`)) : '';

    return <div dir="rtl" className="mx-auto mb-20 max-w-6xl space-y-5 p-4 text-right">
        <section className="relative overflow-hidden rounded-3xl bg-blue-700 p-6 text-white sm:p-8">
            <BusFront aria-hidden="true" size={170} className="pointer-events-none absolute -bottom-12 -left-7 -rotate-12 text-blue-600/70" />
            <div className="relative"><div className="flex flex-wrap items-center justify-between gap-3"><p className="text-xs text-blue-100">{date ? dateLabel(date) : 'أهلًا بك في UniRide'}</p><button type="button" onClick={refresh} disabled={loading || !date} className="flex min-h-11 items-center gap-2 rounded-xl border border-white/25 px-3 text-xs disabled:opacity-60"><RefreshCw size={15} className={loading ? 'motion-safe:animate-spin' : ''} />{loading ? 'جارٍ التحديث' : 'تحديث البيانات'}</button></div><h1 className="mt-4 break-words text-2xl font-bold leading-relaxed">مرحبًا، {latinDigits(user?.full_name || 'أهلًا بك')} 👋</h1><p className="mt-2 text-sm leading-7 text-blue-100">رحلتك وطلباتك ورصيدك، كل ما تحتاجه ليومك الجامعي.</p><Link href="/student/request" className="mt-5 inline-flex min-h-11 items-center gap-3 rounded-xl bg-white px-5 text-sm font-semibold text-blue-700">طلب حجز<ArrowLeft size={17} /></Link></div>
        </section>
        {needsProfile && <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4"><div><h2 className="font-semibold text-amber-900">أكمل ملفك لتسهيل الحجز</h2><p className="mt-1 text-sm leading-6 text-amber-800">راجع الاسم والجامعة والمنطقة والجنس قبل إرسال طلبك.</p></div><Link href="/student/profile" className="inline-flex min-h-11 items-center rounded-xl bg-white px-4 text-sm font-semibold text-amber-900">إكمال الملف</Link></section>}
        <div className="grid items-start gap-4 lg:grid-cols-3">
            <section aria-busy={values.rides.loading} className="rounded-2xl border border-blue-100 bg-white p-5 shadow-sm lg:col-span-2"><h2 className="flex items-center gap-2 font-semibold text-slate-800"><BusFront size={20} className="text-blue-600" />رحلة الذهاب</h2><PanelState value={values.rides} onRetry={refresh}>{ride ? <><div className="mt-4 flex flex-wrap items-center justify-between gap-3"><p className="text-lg font-bold text-slate-900">{ride.date === date ? 'رحلتك اليوم' : 'رحلتك القادمة'}</p><span className="rounded-lg bg-blue-50 px-3 py-2 text-xs font-medium text-blue-700">مسجّل على الرحلة</span></div><div className="mt-5 grid gap-3 sm:grid-cols-2"><p className="flex items-center gap-2 text-sm text-slate-600"><CalendarDays size={17} className="shrink-0 text-slate-400" />{dateLabel(ride.date)}</p><p className="flex items-center gap-2 text-sm text-slate-600"><Clock3 size={17} className="shrink-0 text-slate-400" />{timeLabel}</p></div><p className="mt-4 rounded-xl bg-slate-50 p-3 text-sm text-slate-600">الباص: <strong className="text-slate-800"><BusName busId={ride.bus_id || ride.buses?.id} name={ride.buses?.name || 'الاسم غير متاح'} /></strong></p><Link href="/student/next" className={linkStyle + ' mt-3'}>عرض الرحلات القادمة<ArrowLeft size={16} /></Link></> : <div className="mt-4 rounded-xl bg-slate-50 p-5"><p className="font-medium text-slate-700">لا توجد رحلة ذهاب مسندة إليك حاليًا</p><p className="mt-2 text-sm leading-7 text-slate-500">الموافقة على الطلب تسبق إسنادك إلى رحلة. يمكنك متابعة طلبك أو إرسال طلب جديد.</p><Link href="/student/request" className={linkStyle + ' mt-2'}>متابعة الطلبات<ArrowLeft size={16} /></Link></div>}</PanelState></section>
            <section aria-busy={values.wallet.loading} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><h2 className="flex items-center gap-2 font-semibold text-slate-800"><Wallet size={19} className="text-blue-600" />محفظتك</h2><PanelState value={values.wallet} onRetry={refresh}>{balance.state === 'ready' ? <><p className={`mt-5 break-words text-3xl font-bold tabular-nums ${balance.amount < 0 ? 'text-red-600' : 'text-slate-900'}`}>{walletMoney(balance.amount)} <span className="text-sm font-normal text-slate-400">ل.س</span></p><p className={`mt-3 text-sm leading-7 ${balance.amount < 0 ? 'text-amber-800' : 'text-slate-500'}`}>{balance.amount < 0 ? 'عليك مبلغ مستحق. تواصل مع الإدارة لتسوية الرصيد.' : balance.amount === 0 ? 'رصيد محفظتك حاليًا صفر.' : 'رصيدك الحالي كما هو مسجّل في المحفظة.'}</p></> : <p role={balance.state === 'invalid' ? 'alert' : undefined} className="mt-4 text-sm leading-7 text-slate-600">{balance.state === 'missing' ? 'لا توجد محفظة مرتبطة بحسابك بعد. تواصل مع الإدارة للمساعدة.' : 'تعذّر عرض الرصيد بصورة صحيحة. تواصل مع الإدارة.'}</p>}<Link href="/student/wallet" className={linkStyle + ' mt-3'}>تفاصيل المحفظة<ArrowLeft size={16} /></Link></PanelState></section>
        </div>
        <section aria-busy={values.requests.loading} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="flex items-center gap-2 font-semibold text-slate-800"><ClipboardList size={19} className="text-blue-600" />آخر طلب حجز</h2><span className="text-xs text-slate-400">من الطلبات المُنشأة خلال آخر 30 يومًا</span></div><PanelState value={values.requests} onRetry={refresh}>{request ? <><div className="mt-4 flex flex-wrap items-center gap-3"><span className={`rounded-lg px-3 py-2 text-xs font-semibold ${status.style}`}>{status.label}</span><p className="text-sm text-slate-500">{request.days.length} أيام في هذا الطلب</p></div><ul className="mt-4 flex flex-wrap gap-2">{request.days.map(day => { const dayStatus = requestStatus(day.status); return <li key={day.id} className="rounded-xl border border-slate-100 p-3 text-xs"><p className="mb-2 text-slate-600">{dateLabel(day.date)}</p><span className={`inline-block rounded-lg px-2 py-1 ${dayStatus.style}`}>{dayStatus.label}</span></li>; })}</ul>{request.status === 'approved' && <p className="mt-3 text-sm leading-7 text-slate-500">تمت الموافقة على الطلب. تابع صفحة الطلبات لتحديد المواعيد ومراجعتها.</p>}<Link href="/student/request" className={linkStyle + ' mt-3'}>عرض الطلبات والمواعيد<ArrowLeft size={16} /></Link></> : <div className="mt-4 rounded-xl bg-slate-50 p-4"><p className="text-sm leading-7 text-slate-600">لا توجد طلبات مُنشأة خلال آخر 30 يومًا. يمكنك مراجعة الطلبات الأقدم في صفحة الحجز.</p><Link href="/student/request" className={linkStyle + ' mt-2'}>فتح صفحة الحجز<ArrowLeft size={16} /></Link></div>}</PanelState></section>
        <section><h2 className="mb-3 font-semibold text-slate-800">وصول سريع</h2><div className="grid gap-3 sm:grid-cols-3">{[
            { href: '/student/history', title: 'سجل الرحلات', detail: 'راجع رحلاتك السابقة', Icon: History },
            { href: '/student/wallet/history', title: 'الحركات المالية', detail: 'تابع الإضافات والخصومات', Icon: Wallet },
            { href: '/student/profile', title: 'ملفك الشخصي', detail: 'راجع بياناتك وحدّثها', Icon: UserRound },
        ].map(({ href, title, detail, Icon }) => <Link key={href} href={href} className="flex min-h-24 items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 transition hover:border-blue-300 focus-visible:outline-2 focus-visible:outline-blue-500"><span className="rounded-xl bg-blue-50 p-3 text-blue-600"><Icon size={20} /></span><div className="flex-1"><h3 className="text-sm font-semibold text-slate-800">{title}</h3><p className="mt-1 text-xs leading-6 text-slate-500">{detail}</p></div><ArrowLeft size={16} className="text-slate-400" /></Link>)}</div></section>
        <StudentReturnPanel compact /><SupportCard />
    </div>;
}
