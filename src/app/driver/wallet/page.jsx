'use client';
import Link from 'next/link';
import { useDriverDashboard } from '@/hooks/useDriverDashboard';
import { AlertCircle, RefreshCw, Wallet } from 'lucide-react';

const money = value => `${Number(value || 0).toLocaleString('ar-SY-u-nu-latn')} ل.س`;
export default function DriverWalletPage() {
    const { data, error, loading, load, earnedTotal } = useDriverDashboard();
    if (loading) return <div className="mx-auto max-w-5xl animate-pulse space-y-4 p-4"><div className="h-36 rounded-3xl bg-slate-200"/><div className="h-80 rounded-2xl bg-slate-200"/></div>;
    return <div className="mx-auto max-w-5xl space-y-5 p-4 sm:p-5" dir="rtl"><header><p className="text-xs font-semibold text-blue-700">مساحة السائق</p><h1 className="mt-1 text-2xl font-bold text-slate-900">محفظتي</h1><p className="mt-2 text-sm text-slate-500">الأجور المكتسبة والمدفوعات والمخالفات المسجلة على حسابك.</p></header>
        {error&&<div role="alert" className="flex items-center justify-between gap-3 rounded-xl bg-red-50 p-4 text-sm text-red-700"><span className="flex items-center gap-2"><AlertCircle size={17}/>{error}</span><button onClick={()=>load()} className="inline-flex min-h-10 items-center gap-1 underline"><RefreshCw size={15}/>إعادة المحاولة</button></div>}
        {data&&!data.account&&<p className="rounded-2xl bg-amber-50 p-5 text-amber-800">حسابك لم يُربط بباص بعد. تواصل مع الإدارة.</p>}
        {data?.account&&<><section className="relative overflow-hidden rounded-3xl bg-blue-700 p-6 text-white shadow-sm sm:p-8"><Wallet aria-hidden="true" size={120} className="pointer-events-none absolute -bottom-8 -left-2 text-blue-600/70"/><div className="relative"><p className="text-sm text-blue-100">الرصيد الحالي</p><p className="mt-2 text-3xl font-bold tabular-nums sm:text-4xl">{money(data.balance)}</p><p className="mt-3 text-sm text-blue-100">أجرة إكمال العودة: {money(data.account.trip_wage)}</p><p className="mt-1 text-xs text-blue-200">يُحدّث الرصيد عند إكمال العودة أو تسجيل دفعة أو مخالفة.</p></div></section>
        <section className="grid gap-3 sm:grid-cols-2"><article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><p className="text-sm text-slate-500">إجمالي أجور الرحلات</p><p className="mt-2 text-xl font-bold text-slate-900">{money(earnedTotal)}</p></article><article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><p className="text-sm text-slate-500">عدد الحركات</p><p className="mt-2 text-xl font-bold text-slate-900">{data.transactions.length.toLocaleString('ar-SY-u-nu-latn')}</p></article></section>
        <Link href="/driver/transactions" className="flex min-h-14 items-center justify-between rounded-2xl border border-slate-200 bg-white p-5 text-sm font-semibold text-blue-700">عرض سجل الحركات المالية<span>←</span></Link>
        <p className="text-xs leading-5 text-slate-500">يُسجل المشرف دفعات الأجور في المحفظة بعد تأكيد الصرف، وتظهر كل دفعة في هذا السجل.</p></>}
    </div>;
}
