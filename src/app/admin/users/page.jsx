'use client';
import { latinDigits } from '@/lib/ui-format.mjs';
import ModernSelect from '@/components/ui/ModernSelect';

import { useEffect, useState } from 'react';
import { Users, Search, RefreshCw, Download, Phone, Copy, ChevronRight, ChevronLeft, AlertCircle, University, MapPin, X } from 'lucide-react';
import toast from 'react-hot-toast';
import usePagedData from '@/hooks/usePagedData';
import { useAdminPublicStore } from '@/store/adminPublicStore';

const initialFilters = { university: '', location: '', gender: '' };
const control = 'min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50';
const genderLabel = value => value === 'male' ? 'ذكر' : value === 'female' ? 'أنثى' : 'غير محدد';

function StudentIdentifier({ id }) {
    const copy = async () => {
        try { await navigator.clipboard.writeText(id); toast.success('تم نسخ معرّف الحساب', { id: 'student-copy' }); }
        catch { toast.error('تعذّر النسخ تلقائيًا. يمكنك تحديد المعرّف ونسخه يدويًا.', { id: 'student-copy' }); }
    };
    return <details className="mt-2 text-[11px] text-slate-400"><summary className="w-fit cursor-pointer py-1 hover:text-blue-600">معرّف الحساب</summary><div className="mt-1 flex flex-wrap items-center gap-2"><code dir="ltr" className="break-all rounded-lg bg-slate-50 px-2 py-2 text-[11px] text-slate-500">{id}</code><button type="button" onClick={copy} aria-label="نسخ معرّف الحساب" className="flex min-h-11 items-center gap-1 rounded-lg px-2 text-blue-600 hover:bg-blue-50"><Copy size={13} />نسخ</button></div></details>;
}

function StudentPhone({ phone }) {
    const number = phone?.replace(/[^+\d]/g, '');
    return number ? <a href={`tel:${number}`} className="inline-flex min-h-11 items-center gap-2 rounded-lg px-1 text-sm tabular-nums text-blue-600 hover:text-blue-800"><Phone size={14} /><span dir="ltr">{phone}</span></a> : <span className="text-xs text-slate-400">لا يوجد رقم هاتف</span>;
}

function StudentPagination({ result }) {
    const pages = Math.max(1, Math.ceil(result.count / result.pageSize));
    return <nav aria-label="صفحات الطلاب" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4"><span className="text-xs text-slate-500">عرض {result.page * result.pageSize + 1}–{Math.min((result.page + 1) * result.pageSize, result.count)} من {result.count} طالب · الصفحة {result.page + 1} من {pages}</span><div className="flex gap-2"><button type="button" disabled={result.page === 0} onClick={() => result.setPage(result.page - 1)} className="flex min-h-11 items-center gap-1 rounded-xl border border-slate-200 px-3 text-sm text-slate-600 disabled:opacity-30"><ChevronRight size={16} />السابقة</button><button type="button" disabled={result.page + 1 >= pages} onClick={() => result.setPage(result.page + 1)} className="flex min-h-11 items-center gap-1 rounded-xl bg-blue-600 px-3 text-sm text-white disabled:bg-slate-100 disabled:text-slate-400">التالية<ChevronLeft size={16} /></button></div></nav>;
}

export default function AdminStudentsPage() {
    const { universities, locations, fetchUniversities, loading: optionsLoading } = useAdminPublicStore();
    const [filters, setFilters] = useState(initialFilters);
    const [search, setSearch] = useState('');
    const [exporting, setExporting] = useState(false);
    const result = usePagedData('admin-students', { ...filters, q: search });
    const students = result.data;
    useEffect(() => { fetchUniversities(); }, [fetchUniversities]);
    const refresh = () => { result.refresh(); fetchUniversities(); };
    const reset = () => { setFilters(initialFilters); setSearch(''); };
    const chips = [
        filters.university && { key: 'university', name: universities.find(item => item.id === filters.university)?.name || 'الجامعة المحددة' },
        filters.location && { key: 'location', name: locations.find(item => String(item.id) === filters.location)?.name || 'المنطقة المحددة' },
        filters.gender && { key: 'gender', name: genderLabel(filters.gender) },
    ].filter(Boolean);
    const hasFilters = search || chips.length > 0;
    const exportPage = async () => {
        if (result.loading || !students.length || exporting) return;
        setExporting(true);
        const notification = toast.loading('جارٍ تجهيز ملف الطلاب…');
        try {
            const XLSX = await import('xlsx');
            const rows = students.map(student => ({ 'الطالب': student.full_name || 'طالب بدون اسم', 'رقم الهاتف': student.phone || '', 'الجنس': genderLabel(student.gender), 'الجامعة': student.universities?.name || '', 'المنطقة': student.locations?.name || '' }));
            const workbook = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(rows), 'طلاب الصفحة');
            XLSX.writeFile(workbook, `students-page-${result.page + 1}.xlsx`);
            toast.success('تم تجهيز ملف الطلاب في الصفحة الحالية', { id: notification });
        } catch { toast.error('تعذّر تصدير الطلاب. حاول مجددًا.', { id: notification }); }
        finally { setExporting(false); }
    };

    return <div className="mx-auto mb-32 max-w-6xl space-y-5 p-4 text-right" dir="rtl">
        <header className="flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-3"><span className="rounded-2xl bg-blue-600 p-3 text-white"><Users size={24} /></span><div><h1 className="text-xl font-bold text-slate-900">الطلاب</h1><p className="mt-1 text-sm text-slate-500">ابحث عن الطالب وراجع بياناته ووسيلة التواصل معه</p></div></div><button type="button" disabled={result.loading} onClick={refresh} className="flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm text-slate-600 hover:bg-slate-50 disabled:opacity-40"><RefreshCw size={16} className={result.loading ? 'animate-spin' : ''} />تحديث البيانات</button></header>

        <section aria-label="البحث وفلاتر الطلاب" className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"><div className="flex items-center justify-between gap-3"><div><h2 className="text-sm font-semibold text-slate-800">البحث والتصفية</h2><p className="mt-1 text-xs leading-6 text-slate-400">البحث يشمل جميع الطلاب، وتتحدث النتائج تلقائيًا.</p></div>{hasFilters && <button type="button" onClick={reset} className="min-h-11 shrink-0 px-2 text-xs font-semibold text-slate-500 hover:text-blue-600">مسح الكل</button>}</div><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><div><label htmlFor="students-search" className="mb-2 block text-xs text-slate-500">اسم الطالب</label><div className="relative"><Search size={16} className="pointer-events-none absolute right-3 top-3.5 text-slate-400" /><input id="students-search" type="search" maxLength={100} value={search} onChange={event => setSearch(event.target.value)} placeholder="ابحث باسم الطالب…" className={control + ' pr-9'} /></div></div><label className="text-xs text-slate-500">الجامعة<ModernSelect value={filters.university} disabled={optionsLoading} onChange={event => setFilters(current => ({ ...current, university: event.target.value }))} className={control + ' mt-2'}><option value="">كل الجامعات</option>{universities.map(item => <option key={item.id} value={item.id}>{latinDigits(item.name)}</option>)}</ModernSelect></label><label className="text-xs text-slate-500">المنطقة<ModernSelect value={filters.location} disabled={optionsLoading} onChange={event => setFilters(current => ({ ...current, location: event.target.value }))} className={control + ' mt-2'}><option value="">كل المناطق</option>{locations.map(item => <option key={item.id} value={item.id}>{latinDigits(item.name)}</option>)}</ModernSelect></label><label className="text-xs text-slate-500">الجنس<ModernSelect value={filters.gender} onChange={event => setFilters(current => ({ ...current, gender: event.target.value }))} className={control + ' mt-2'}><option value="">الجميع</option><option value="male">ذكور</option><option value="female">إناث</option></ModernSelect></label></div>
            {chips.length > 0 && <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">{chips.map(chip => <button key={chip.key} type="button" aria-label={'إزالة فلتر ' + chip.name} onClick={() => setFilters(current => ({ ...current, [chip.key]: '' }))} className="flex min-h-9 items-center gap-2 rounded-lg bg-blue-50 px-3 text-xs font-medium text-blue-700">{latinDigits(chip.name)}<X size={13} /></button>)}</div>}
        </section>

        <section aria-label="نتائج الطلاب" aria-busy={result.loading} className="space-y-4"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-semibold text-slate-800">{hasFilters ? 'نتائج البحث' : 'دليل الطلاب'}</h2><p role="status" className="mt-1 text-xs text-slate-400">{result.loading ? 'جارٍ تحميل الطلاب…' : result.error ? 'تعذّر تحميل النتائج' : result.count + ' طالب' + (hasFilters ? ' مطابق للفلاتر' : ' في الدليل')}</p></div><button type="button" disabled={result.loading || !!result.error || !students.length || exporting} onClick={exportPage} className="flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-40"><Download size={15} />{exporting ? 'جارٍ التصدير…' : 'تصدير الصفحة الحالية'}</button></div>
            {!result.loading && !result.error && result.count > 0 && <StudentPagination result={result} />}
            {result.loading ? <div aria-hidden="true" className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 motion-safe:animate-pulse">{[0, 1, 2, 3, 4].map(index => <div key={index} className="flex items-center gap-4 rounded-xl bg-slate-50 p-4"><div className="h-10 w-10 rounded-xl bg-slate-200" /><div className="h-4 w-1/3 rounded bg-slate-200" /><div className="mr-auto h-4 w-1/5 rounded bg-slate-200" /></div>)}</div>
                : result.error ? <div role="alert" className="rounded-2xl border border-red-100 bg-white px-5 py-10 text-center"><AlertCircle size={30} className="mx-auto mb-3 text-red-400" /><h3 className="font-semibold text-slate-800">لم نتمكن من تحميل الطلاب</h3><p className="mt-2 text-sm text-slate-500">{result.error}</p><button type="button" onClick={refresh} className="mt-4 min-h-11 rounded-xl bg-red-50 px-4 text-sm font-semibold text-red-700">إعادة المحاولة</button></div>
                : !students.length ? <div className="rounded-2xl border border-dashed border-slate-200 bg-white px-5 py-12 text-center"><Users size={32} className="mx-auto mb-4 text-slate-300" /><h3 className="font-semibold text-slate-800">{hasFilters ? 'لا يوجد طلاب يطابقون اختيارك' : 'لا يوجد طلاب لعرضهم حاليًا'}</h3><p className="mt-2 text-sm text-slate-500">{hasFilters ? 'جرّب اسمًا آخر أو أزل بعض الفلاتر.' : 'يمكنك تحديث البيانات للمحاولة مجددًا.'}</p><button type="button" onClick={hasFilters ? reset : refresh} className="mt-4 min-h-11 rounded-xl bg-blue-50 px-4 text-sm font-semibold text-blue-700">{hasFilters ? 'عرض جميع الطلاب' : 'تحديث البيانات'}</button></div>
                : <><div className="hidden overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm md:block"><table className="w-full text-right text-sm"><thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500"><tr><th scope="col" className="px-4 py-4 font-medium">#</th><th scope="col" className="px-4 py-4 font-medium">الطالب</th><th scope="col" className="px-4 py-4 font-medium">التواصل</th><th scope="col" className="px-4 py-4 font-medium">الجامعة</th><th scope="col" className="px-4 py-4 font-medium">المنطقة</th><th scope="col" className="px-4 py-4 font-medium">الجنس</th></tr></thead><tbody className="divide-y divide-slate-100">{students.map((student, index) => <tr key={student.id} className="align-top transition hover:bg-blue-50/40"><td className="px-4 py-4 text-xs tabular-nums text-slate-400">{result.page * result.pageSize + index + 1}</td><td className="px-4 py-4"><p className="font-semibold text-slate-800">{latinDigits(student.full_name || 'طالب بدون اسم')}</p><StudentIdentifier id={student.id} /></td><td className="px-4 py-2"><StudentPhone phone={student.phone} /></td><td className="px-4 py-4 text-xs text-slate-500">{latinDigits(student.universities?.name || 'غير محددة')}</td><td className="px-4 py-4 text-xs text-slate-500">{latinDigits(student.locations?.name || 'غير محددة')}</td><td className="px-4 py-4"><span className="rounded-lg bg-slate-100 px-2 py-1 text-[11px] text-slate-500">{genderLabel(student.gender)}</span></td></tr>)}</tbody></table></div>
                <ul className="space-y-3 md:hidden">{students.map((student, index) => <li key={student.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className="flex items-start gap-3"><span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-sm font-bold text-blue-600">{student.full_name?.trim().charAt(0) || 'U'}</span><div className="min-w-0 flex-1"><h3 className="break-words text-sm font-bold text-slate-800">{latinDigits(student.full_name || 'طالب بدون اسم')}</h3><p className="mt-1 text-[11px] text-slate-400">{genderLabel(student.gender)}</p></div><span className="text-xs tabular-nums text-slate-300">{result.page * result.pageSize + index + 1}</span></div><div className="mt-4 space-y-2 text-xs text-slate-500"><p className="flex items-start gap-2"><University size={15} className="shrink-0 text-slate-400" />{latinDigits(student.universities?.name || 'جامعة غير محددة')}</p><p className="flex items-start gap-2"><MapPin size={15} className="shrink-0 text-slate-400" />{latinDigits(student.locations?.name || 'منطقة غير محددة')}</p></div><div className="mt-3 border-t border-slate-100 pt-2"><StudentPhone phone={student.phone} /><StudentIdentifier id={student.id} /></div></li>)}</ul></>}
            {!result.loading && !result.error && result.count > result.pageSize && <StudentPagination result={result} />}
        </section>
    </div>;
}
