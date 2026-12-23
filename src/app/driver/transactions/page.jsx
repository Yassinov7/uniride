'use client';
import { useState } from 'react';
import { useDriverDashboard } from '@/hooks/useDriverDashboard';
import { AlertCircle, CheckCircle2, RefreshCw, Wallet } from 'lucide-react';

const money = value => `${Number(value || 0).toLocaleString('ar-SY-u-nu-latn')} ل.س`;
const title = kind => kind === 'trip_wage' ? 'أجرة رحلة' : kind === 'fine' ? 'مخالفة' : 'صرف أجور';
const dateTime = value => new Intl.DateTimeFormat('ar-SY-u-nu-latn', { timeZone: 'Asia/Damascus', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
export default function DriverTransactionsPage() {
    const { data, error, loading, load } = useDriverDashboard();
    const [page,setPage]=useState(0);
    if (loading) return <div className="mx-auto max-w-5xl animate-pulse space-y-4 p-4"><div className="h-36 rounded-3xl bg-slate-200"/><div className="h-80 rounded-2xl bg-slate-200"/></div>;
    return <div className="mx-auto max-w-5xl space-y-5 p-4 sm:p-5" dir="rtl"><header><p className="text-xs font-semibold text-blue-700">مساحة السائق</p><h1 className="mt-1 text-2xl font-bold text-slate-900">الحركات المالية</h1><p className="mt-2 text-sm text-slate-500">الأجور المكتسبة والمدفوعات والمخالفات المسجلة على حسابك.</p></header>
        {error&&<div role="alert" className="flex items-center justify-between gap-3 rounded-xl bg-red-50 p-4 text-sm text-red-700"><span className="flex items-center gap-2"><AlertCircle size={17}/>{error}</span><button onClick={()=>load()} className="inline-flex min-h-10 items-center gap-1 underline"><RefreshCw size={15}/>إعادة المحاولة</button></div>}
        {data&&!data.account&&<p className="rounded-2xl bg-amber-50 p-5 text-amber-800">حسابك لم يُربط بباص بعد. تواصل مع الإدارة.</p>}
        {data?.account&&<><section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"><div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4"><div><h2 className="font-bold text-slate-900">سجل الحركات</h2><p className="mt-1 text-sm text-slate-500">كل حركة مرتبطة بمبلغ ووقت وملاحظة.</p></div><span className="rounded-xl bg-blue-50 p-2.5 text-blue-600"><Wallet size={19}/></span></div>{data.transactions.length? <div className="divide-y divide-slate-100">{data.transactions.slice(page*20,(page+1)*20).map(tx=><article key={tx.id} className="flex items-start justify-between gap-4 px-5 py-4"><div className="min-w-0"><p className="font-semibold text-slate-800">{title(tx.kind)}</p><p className="mt-1 break-words text-sm text-slate-500">{tx.note}</p><p className="mt-1.5 text-xs text-slate-400">{dateTime(tx.created_at)}</p></div><span className={`shrink-0 rounded-lg px-2.5 py-1.5 text-sm font-bold tabular-nums ${Number(tx.amount)<0?'bg-red-50 text-red-700':'bg-emerald-50 text-emerald-700'}`}>{Number(tx.amount)>0?'+':''}{money(tx.amount)}</span></article>)}</div>:<div className="px-5 py-12 text-center"><CheckCircle2 size={26} className="mx-auto text-slate-300"/><h3 className="mt-3 font-semibold text-slate-800">لا توجد حركات مالية</h3><p className="mt-1 text-sm text-slate-500">ستظهر أجرة الرحلة بعد تأكيد إكمالها.</p></div>}<footer className="flex items-center justify-between border-t border-slate-100 p-4 text-xs text-slate-500"><button disabled={!page} onClick={()=>setPage(p=>p-1)} className="min-h-11 rounded-xl border px-4 disabled:opacity-40">السابق</button><span>صفحة {page+1}</span><button disabled={(page+1)*20>=data.transactions.length} onClick={()=>setPage(p=>p+1)} className="min-h-11 rounded-xl border px-4 disabled:opacity-40">التالي</button></footer></section>
        <p className="text-xs leading-5 text-slate-500">يُسجل المشرف دفعات الأجور في المحفظة بعد تأكيد الصرف، وتظهر كل دفعة في هذا السجل.</p></>}
    </div>;
}
