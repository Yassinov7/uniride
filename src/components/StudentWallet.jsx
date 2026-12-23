'use client';
import TransactionContext from './TransactionContext';
import { latinDigits } from '@/lib/ui-format.mjs';
import DatePicker from '@/components/ui/DatePicker';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import SupervisorCard from '@/components/SupervisorCard';
import toast from 'react-hot-toast';
import { Wallet, History, RefreshCw, ArrowLeft, CreditCard } from 'lucide-react';
import { apiData } from '@/lib/api';
import { useUserStore } from '@/store/userStore';
import usePagedData from '@/hooks/usePagedData';
import { overviewBalance } from '@/lib/student-overview.mjs';
import { walletMoney } from '@/lib/wallet-input.mjs';
import { rideRangeError } from '@/lib/student-rides.mjs';
import { Pagination } from '@/components/DataControls';

const field = 'mt-2 min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:ring-2 focus:ring-blue-500';
function Amount({ value }) {
    const number = value == null || String(value).trim() === '' || !Number.isFinite(Number(value)) ? null : Number(value);
    return <span dir="auto" className={`font-bold ${number == null ? 'text-slate-500' : number < 0 ? 'text-red-600' : number > 0 ? 'text-emerald-700' : 'text-slate-600'}`}>{number == null ? 'المبلغ غير متاح' : `${number > 0 ? '+' : ''}${walletMoney(number)} ل.س`}</span>;
}
function dateLabel(value) {
    if (!value || !Number.isFinite(Date.parse(value))) return 'التاريخ غير متاح';
    return new Intl.DateTimeFormat('ar-SY-u-nu-latn', { timeZone: 'Asia/Damascus', dateStyle: 'medium', timeStyle: 'short', hour12: true }).format(new Date(value));
}
function Content({ userId, history }) {
    const [wallet, setWallet] = useState({ loading: true, error: '', data: null });
    const [revision, setRevision] = useState(0);
    const [q, setQ] = useState('');
    const [start, setStart] = useState('');
    const [end, setEnd] = useState('');
    const intent = useRef(false);
    const rangeError = rideRangeError(start, end);
    const result = usePagedData('my-transactions', history ? { q, start, end } : {}, { enabled: !!userId && !rangeError });
    const pages = Math.max(1, Math.ceil(result.count / result.pageSize));
    const { loading, error, page, setPage } = result;
    useEffect(() => {
        if (!loading && !error && !rangeError && page >= pages && page > 0) setPage(pages - 1);
    }, [loading, error, rangeError, page, pages, setPage]);
    useEffect(() => {
        if (!userId || history) return;
        const controller = new AbortController();
        apiData('my-wallet', {}, { signal: controller.signal }).then(response => {
            if (!controller.signal.aborted) setWallet({ loading: false, error: '', data: response.data });
        }).catch(error => {
            if (!controller.signal.aborted) setWallet({ loading: false, error: error.message, data: null });
        });
        return () => controller.abort();
    }, [userId, revision, history]);
    useEffect(() => {
        if (!intent.current || loading || (!history && wallet.loading)) return;
        intent.current = false;
        if (error || (!history && wallet.error)) toast.error(error || wallet.error);
        else toast.success('تم تحديث البيانات');
    }, [loading, error, wallet.loading, wallet.error, history]);
    const refresh = () => {
        intent.current = true;
        if (!history) { setWallet({ loading: true, error: '', data: null }); setRevision(value => value + 1); }
        result.refresh();
    };
    const reset = () => { intent.current = false; setQ(''); setStart(''); setEnd(''); };
    const balance = overviewBalance(wallet.data);
    const filtered = !!(q || start || end);
    const visible = history ? result.data : result.data.slice(0, 5);
    return <div dir="rtl" className="mx-auto mb-24 max-w-5xl space-y-5 p-4 text-right">
        <Link href="/student/wallet/payment" className="flex min-h-16 items-center justify-between gap-3 rounded-2xl border border-blue-100 bg-blue-50 p-4 text-blue-800"><span className="flex items-center gap-3"><CreditCard size={24} /><span><strong className="block text-sm">الدفع الإلكتروني</strong><span className="mt-1 block text-xs leading-6">شحن المحفظة عبر شام كاش وإرسال الإشعار للمشرف</span></span></span><ArrowLeft size={18} className="shrink-0" /></Link>
        <header className="flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-3"><span className="rounded-2xl bg-blue-600 p-3 text-white">{history ? <History /> : <Wallet />}</span><div><h1 className="text-xl font-bold text-slate-900">{history ? 'حركاتي المالية' : 'محفظتي'}</h1><p className="mt-1 text-sm text-slate-500">{history ? 'راجع الحركات المسجّلة على محفظتك' : 'رصيدك الحالي وآخر الحركات في مكان واحد'}</p></div></div><button type="button" onClick={refresh} disabled={loading || (!history && wallet.loading) || !!rangeError} className="flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm disabled:opacity-40"><RefreshCw size={16} className={loading ? 'motion-safe:animate-spin' : ''} />تحديث</button></header>
        {!history && <section aria-label="رصيد المحفظة" aria-busy={wallet.loading} className="rounded-2xl border border-blue-100 bg-white p-6 shadow-sm"><p className="text-sm text-slate-500">الرصيد الحالي</p>{wallet.loading ? <div role="status" className="mt-4 h-12 w-48 rounded-xl bg-slate-100 motion-safe:animate-pulse"><span className="sr-only">جارٍ تحميل الرصيد</span></div> : wallet.error ? <div role="alert" className="mt-3 text-sm text-red-700">{wallet.error}<button type="button" onClick={refresh} className="min-h-11 px-3 underline">إعادة المحاولة</button></div> : balance.state !== 'ready' ? <p className="mt-4 text-sm text-amber-800">{balance.state === 'missing' ? 'لم يتم إنشاء محفظة لحسابك بعد. تواصل مع الإدارة.' : 'تعذّر عرض الرصيد بصورة صحيحة. تواصل مع الإدارة.'}</p> : <><p className={`mt-4 break-words text-3xl font-bold ${balance.amount < 0 ? 'text-red-600' : 'text-emerald-700'}`} dir="auto">{walletMoney(balance.amount)} <span className="text-base">ل.س</span></p><p className="mt-3 text-sm leading-7 text-slate-500">{balance.amount < 0 ? 'رصيدك سالب. تواصل مع الإدارة لتسوية المبلغ.' : balance.amount === 0 ? 'رصيدك الحالي صفر.' : 'الرصيد كما هو مسجّل في محفظتك الآن.'}</p></>}</section>}
        {history && <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5"><div className="flex items-center justify-between"><h2 className="text-sm font-semibold">تصفية الحركات</h2><button type="button" onClick={reset} className="min-h-11 text-xs text-blue-600">مسح الفلاتر</button></div><label className="block text-xs text-slate-500">البحث في الوصف<input value={q} maxLength={100} onChange={event => { intent.current = false; setQ(event.target.value); }} placeholder="مثلاً: شحن أو رحلة" className={field} /></label><div className="grid gap-3 sm:grid-cols-2"><label className="text-xs text-slate-500">من تاريخ<DatePicker  value={start} onChange={event => { intent.current = false; setStart(event.target.value); }} aria-invalid={!!rangeError} className={field} /></label><label className="text-xs text-slate-500">إلى تاريخ<DatePicker  value={end} onChange={event => { intent.current = false; setEnd(event.target.value); }} aria-invalid={!!rangeError} className={field} /></label></div>{rangeError && <p role="alert" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">{rangeError}</p>}<p className="text-xs leading-6 text-slate-500">تشمل الفترة كامل اليوم بتوقيت دمشق. التصفية تُطبّق على كامل السجل.</p></section>}
        <section aria-busy={loading} className="space-y-4"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold text-slate-800">{history ? 'سجل الحركات' : 'آخر الحركات'}</h2>{!history && <Link href="/student/wallet/history" className="flex min-h-11 items-center gap-2 text-sm text-blue-600">عرض السجل الكامل<ArrowLeft size={16} /></Link>}</div><p className="text-xs leading-6 text-slate-500">الموجب إضافة إلى الرصيد، والسالب خصم منه. وقت الحركة بتوقيت دمشق.</p>
            {loading ? <div role="status" className="space-y-3"><span className="sr-only">جارٍ تحميل الحركات</span>{[1, 2, 3].map(key => <div key={key} aria-hidden="true" className="h-24 rounded-2xl bg-slate-200/50 motion-safe:animate-pulse" />)}</div> : rangeError ? <p className="rounded-xl bg-white p-5 text-sm text-slate-500">صحّح الفترة لعرض الحركات.</p> : error ? <div role="alert" className="rounded-2xl border border-red-100 bg-white p-6"><p className="font-semibold">تعذّر تحميل الحركات</p><p className="mt-2 text-sm text-slate-500">{error}</p><button type="button" onClick={refresh} className="mt-3 min-h-11 rounded-xl bg-red-50 px-4 text-sm text-red-700">إعادة المحاولة</button></div> : !visible.length ? <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-8 text-center"><History className="mx-auto mb-3 text-slate-300" /><h3 className="font-semibold">{filtered ? 'لا توجد حركات تطابق الفلاتر' : 'لا توجد حركات مالية بعد'}</h3><p className="mt-2 text-sm text-slate-500">{filtered ? 'جرّب تغيير البحث أو الفترة.' : 'ستظهر هنا الحركات عند تسجيلها على محفظتك.'}</p>{filtered && <button type="button" onClick={reset} className="mt-3 min-h-11 px-4 text-sm text-blue-600">عرض جميع الحركات</button>}</div> : <><div className="hidden overflow-x-auto rounded-2xl border border-slate-200 bg-white md:block"><table className="w-full text-right text-sm"><thead className="bg-slate-50 text-slate-500"><tr>{['التاريخ والوقت', 'المبلغ', 'الوصف'].map(label => <th scope="col" key={label} className="p-4 font-medium">{label}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{visible.map(item => <tr key={item.id}><td className="whitespace-nowrap p-4 text-slate-600">{dateLabel(item.created_at)}</td><td className="whitespace-nowrap p-4"><Amount value={item.amount} /></td><td className="max-w-md break-words p-4 leading-7 text-slate-600">{latinDigits(item.description || 'لا يوجد وصف')}<TransactionContext description={item.description} /></td></tr>)}</tbody></table></div><div className="space-y-3 md:hidden">{visible.map(item => <article key={item.id} className="rounded-2xl border border-slate-200 bg-white p-4"><div className="flex flex-wrap justify-between gap-3"><Amount value={item.amount} /><time className="text-xs leading-6 text-slate-500">{dateLabel(item.created_at)}</time></div><p className="mt-3 break-words text-sm leading-7 text-slate-600">{latinDigits(item.description || 'لا يوجد وصف')}<TransactionContext description={item.description} /></p></article>)}</div></>}
            {history && !loading && !error && !rangeError && result.count > 0 && <Pagination {...result} />}
        </section>
        {!history ? <SupervisorCard /> : <Link href="/student/wallet" className="inline-flex min-h-11 items-center gap-2 text-sm text-blue-600">العودة إلى المحفظة<ArrowLeft size={16} /></Link>}
    </div>;
}
export default function StudentWallet({ history = false }) {
    const userId = useUserStore(state => state.user?.id);
    return <Content key={`${userId || 'guest'}:${history}`} userId={userId} history={history} />;
}
