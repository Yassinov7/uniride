'use client';
import { latinDigits } from '@/lib/ui-format.mjs';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Wallet, Search, RefreshCw, Download, Plus, ArrowDownLeft, ArrowUpRight, Scale, AlertCircle, ChevronRight, ChevronLeft, History } from 'lucide-react';
import toast from 'react-hot-toast';
import usePagedData from '@/hooks/usePagedData';
import WalletAdjustmentModal from '@/components/WalletAdjustmentModal';
import { walletMoney } from '@/lib/wallet-input.mjs';

const filters = [['', 'كل الحسابات'], ['negative', 'أرصدة مستحقة'], ['positive', 'أرصدة موجبة'], ['zero', 'رصيد صفري'], ['missing', 'بلا محفظة']];

function Balance({ student }) {
    if (!student.has_wallet) return <span className="text-xs text-slate-400">لا توجد محفظة</span>;
    return <span className={`text-lg font-bold tabular-nums ${student.balance < 0 ? 'text-red-600' : student.balance > 0 ? 'text-emerald-700' : 'text-slate-500'}`}>{walletMoney(student.balance)} <span className="text-xs font-normal text-slate-400">ل.س</span></span>;
}

function WalletPagination({ page, pages, count, pageSize, setPage }) {
    return <nav aria-label="صفحات المحافظ" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4"><span className="text-xs text-slate-500">عرض {page * pageSize + 1}–{Math.min((page + 1) * pageSize, count)} من {count} حساب · الصفحة {page + 1} من {pages}</span><div className="flex gap-2"><button type="button" disabled={!page} onClick={() => setPage(page - 1)} className="flex min-h-11 items-center gap-1 rounded-xl border border-slate-200 px-3 text-sm text-slate-500 disabled:opacity-30"><ChevronRight size={16} />السابقة</button><button type="button" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)} className="flex min-h-11 items-center gap-1 rounded-xl bg-blue-600 px-3 text-sm text-white disabled:bg-slate-100 disabled:text-slate-400">التالية<ChevronLeft size={16} /></button></div></nav>;
}

export default function AdminWalletsPage() {
    const [search, setSearch] = useState('');
    const [balance, setBalance] = useState('');
    const [editing, setEditing] = useState(null);
    const [exporting, setExporting] = useState(false);
    const result = usePagedData('admin-wallets', { q: search, balance });
    const { loading, error, page, count, pageSize, setPage } = result;
    const students = result.data;
    const pages = Math.max(1, Math.ceil(count / pageSize));
    const canAdjust = result.permissions?.canAdjust === true;
    useEffect(() => { if (!loading && !error && page >= pages && page > 0) setPage(pages - 1); }, [loading, error, page, pages, setPage]);
    const reset = () => { setSearch(''); setBalance(''); };
    const open = student => { if (canAdjust && student.has_wallet) setEditing(student); };
    const exportPage = async () => {
        if (!students.length || loading || exporting) return;
        setExporting(true);
        const notification = toast.loading('جارٍ تجهيز ملف المحافظ…');
        try {
            const XLSX = await import('xlsx');
            const rows = students.map(student => ({ 'الطالب': student.full_name || 'طالب بدون اسم', 'الرصيد (ل.س)': student.has_wallet ? student.balance : '', 'المحفظة': student.has_wallet ? 'موجودة' : 'غير موجودة' }));
            const book = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(rows), 'محافظ الصفحة');
            XLSX.writeFile(book, `wallets-page-${page + 1}.xlsx`);
            toast.success('تم تجهيز محافظ الصفحة الحالية', { id: notification });
        } catch { toast.error('تعذّر تصدير المحافظ. حاول مجددًا.', { id: notification }); }
        finally { setExporting(false); }
    };
    const editButton = student => <button type="button" disabled={!canAdjust || !student.has_wallet} onClick={() => open(student)} title={!student.has_wallet ? 'لا توجد محفظة لهذا الطالب' : !canAdjust ? 'هذا الحساب للعرض فقط' : 'إيداع أو خصم'} className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-blue-50 px-3 text-xs font-semibold text-blue-700 hover:bg-blue-100 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-300"><Plus size={15} />إيداع / خصم</button>;

    return <div className="mx-auto mb-32 max-w-6xl space-y-5 p-4 text-right" dir="rtl">
        <header className="flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-3"><span className="rounded-2xl bg-blue-600 p-3 text-white"><Wallet size={24} /></span><div><h1 className="text-xl font-bold text-slate-900">محافظ الطلاب</h1><p className="mt-1 text-sm text-slate-500">تابع الأرصدة ونفّذ الإيداع أو الخصم من مكان واحد</p></div></div><div className="flex gap-2"><Link href="/admin/wallets/history" className="flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-600 hover:bg-slate-50"><History size={16} />سجل الحركات</Link><button type="button" disabled={loading} onClick={result.refresh} className="flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-600 hover:bg-slate-50 disabled:opacity-40"><RefreshCw size={16} className={loading ? 'animate-spin' : ''} />تحديث</button></div></header>

        <section aria-label="ملخص أرصدة جميع الطلاب" className="space-y-3"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-sm font-semibold text-slate-700">نظرة على جميع المحافظ</h2><p className="text-xs text-slate-400">الإجماليات مستقلة عن البحث والفلاتر والصفحات</p></div><div className="grid gap-3 sm:grid-cols-3">{[
            ['negative', 'المستحقات على الطلاب', ArrowUpRight, 'text-red-600', 'bg-red-50'],
            ['positive', 'الأرصدة الموجبة للطلاب', ArrowDownLeft, 'text-emerald-700', 'bg-emerald-50'],
            ['net', 'صافي الأرصدة', Scale, 'text-blue-700', 'bg-blue-50'],
        ].map(([key, label, Icon, color, background]) => <div key={key} className="rounded-2xl border border-slate-200 bg-white p-5"><div className="flex items-center justify-between gap-2"><h3 className="text-xs text-slate-500">{label}</h3><span className={`rounded-lg p-2 ${color} ${background}`}><Icon size={17} /></span></div>{loading ? <div aria-label="جارٍ تحميل الملخص" className="mt-4 h-7 w-2/3 rounded-lg bg-slate-100 motion-safe:animate-pulse" /> : result.summary && !error ? <p className={`mt-3 break-words text-xl font-bold tabular-nums ${color}`}>{walletMoney(key === 'negative' ? Math.abs(result.summary[key]) : result.summary[key])} <span className="text-xs font-normal text-slate-400">ل.س</span></p> : <p className="mt-4 text-sm text-slate-400">غير متاح حاليًا</p>}</div>)}</div></section>

        <section aria-label="البحث وتصفية المحافظ" className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"><div className="flex flex-wrap items-end justify-between gap-3"><div className="w-full sm:max-w-md"><label htmlFor="wallet-search" className="mb-2 block text-xs font-medium text-slate-500">اسم الطالب</label><div className="relative"><Search size={16} className="pointer-events-none absolute right-3 top-3.5 text-slate-400" /><input id="wallet-search" type="search" maxLength={100} value={search} onChange={event => setSearch(event.target.value)} placeholder="ابحث عن الطالب…" className="min-h-11 w-full rounded-xl border border-slate-200 py-2 pl-3 pr-9 text-sm outline-none focus:ring-2 focus:ring-blue-500" /></div></div>{(search || balance) && <button type="button" onClick={reset} className="min-h-11 px-2 text-xs font-semibold text-slate-500 hover:text-blue-600">مسح الفلاتر</button>}</div><div role="group" aria-label="تصفية حسب الرصيد" className="flex flex-wrap gap-2">{filters.map(([value, label]) => <button type="button" key={value} aria-pressed={balance === value} onClick={() => setBalance(value)} className={`min-h-10 rounded-xl border px-3 text-xs font-semibold ${balance === value ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-200 bg-white text-slate-500 hover:border-blue-300'}`}>{label}</button>)}</div><p className="text-xs leading-6 text-slate-400">الرصيد السالب مبلغ مستحق على الطالب. عدم وجود محفظة حالة مختلفة عن الرصيد الصفري.</p></section>
        {!loading && result.permissions?.canAdjust === false && <p className="rounded-xl bg-amber-50 p-4 text-xs leading-6 text-amber-800">صلاحية هذا الحساب تتيح عرض المحافظ فقط.</p>}

        <section aria-label="نتائج المحافظ" aria-busy={loading} className="space-y-4"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-semibold text-slate-800">الحسابات</h2><p role="status" className="mt-1 text-xs text-slate-400">{loading ? 'جارٍ تحميل المحافظ…' : error ? 'تعذّر تحميل النتائج' : count + ' حساب مطابق'}</p></div><button type="button" disabled={loading || !!error || !students.length || exporting} onClick={exportPage} className="flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-600 hover:bg-slate-50 disabled:opacity-40"><Download size={15} />{exporting ? 'جارٍ التصدير…' : 'تصدير الصفحة الحالية'}</button></div>
            {!loading && !error && count > 0 && <WalletPagination {...result} pages={pages} />}
            {loading ? <div aria-hidden="true" className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 motion-safe:animate-pulse">{[0, 1, 2, 3].map(index => <div key={index} className="flex items-center gap-4 rounded-xl bg-slate-50 p-4"><div className="h-4 w-1/3 rounded bg-slate-200" /><div className="mr-auto h-8 w-24 rounded-lg bg-slate-200" /></div>)}</div>
                : error ? <div role="alert" className="rounded-2xl border border-red-100 bg-white p-8 text-center"><AlertCircle size={30} className="mx-auto mb-3 text-red-400" /><h3 className="font-semibold text-slate-800">لم نتمكن من تحميل المحافظ</h3><p className="mt-2 text-sm text-slate-500">{error}</p><button type="button" onClick={result.refresh} className="mt-4 min-h-11 rounded-xl bg-red-50 px-4 text-sm font-semibold text-red-700">إعادة المحاولة</button></div>
                : !students.length ? <div className="rounded-2xl border border-dashed border-slate-200 bg-white px-5 py-12 text-center"><Wallet size={32} className="mx-auto mb-4 text-slate-300" /><h3 className="font-semibold text-slate-800">لا توجد حسابات تطابق اختيارك</h3><p className="mt-2 text-sm text-slate-500">جرّب اسمًا آخر أو غيّر فلتر الرصيد.</p><button type="button" onClick={reset} className="mt-4 min-h-11 rounded-xl bg-blue-50 px-4 text-sm font-semibold text-blue-700">عرض جميع الحسابات</button></div>
                : <><div className="hidden overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm md:block"><table className="w-full text-right text-sm"><thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500"><tr><th scope="col" className="px-5 py-4 font-medium">الطالب</th><th scope="col" className="px-5 py-4 font-medium">الرصيد</th><th scope="col" className="px-5 py-4 font-medium">الحالة</th><th scope="col" className="px-5 py-4 font-medium">العملية</th></tr></thead><tbody className="divide-y divide-slate-100">{students.map(student => <tr key={student.id} className="transition hover:bg-blue-50/30"><td className="px-5 py-4 font-semibold text-slate-800">{latinDigits(student.full_name || 'طالب بدون اسم')}</td><td className="px-5 py-4"><Balance student={student} /></td><td className="px-5 py-4 text-xs text-slate-400">{!student.has_wallet ? 'بلا محفظة' : student.balance < 0 ? 'مبلغ مستحق' : student.balance > 0 ? 'رصيد متاح' : 'رصيد صفري'}</td><td className="px-5 py-3">{editButton(student)}</td></tr>)}</tbody></table></div><ul className="space-y-3 md:hidden">{students.map(student => <li key={student.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className="flex items-center gap-3"><span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-sm font-bold text-slate-500">{student.full_name?.trim().charAt(0) || 'U'}</span><h3 className="min-w-0 break-words text-sm font-bold text-slate-800">{latinDigits(student.full_name || 'طالب بدون اسم')}</h3></div><div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4"><Balance student={student} />{editButton(student)}</div>{student.has_wallet && student.balance < 0 && <p className="mt-2 text-xs text-red-400">مستحق على الطالب</p>}</li>)}</ul></>}
            {!loading && !error && count > pageSize && <WalletPagination {...result} pages={pages} />}
        </section>
        {editing && <WalletAdjustmentModal key={editing.id} student={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); result.refresh(); }} />}
    </div>;
}
