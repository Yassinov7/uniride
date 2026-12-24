'use client';
import { latinDigits } from '@/lib/ui-format.mjs';
import ModernSelect from '@/components/ui/ModernSelect';
import DatePicker from '@/components/ui/DatePicker';

import { useEffect, useMemo, useRef, useState } from 'react';
import { mutate } from '@/lib/mutations';
import { ClipboardList, CalendarDays, Search, RefreshCw, Download, Users, Check, X, ChevronRight, ChevronLeft, AlertCircle, University, MapPin, SlidersHorizontal, ArrowLeft } from 'lucide-react';
import dayjs from 'dayjs';
import 'dayjs/locale/ar';
import toast from 'react-hot-toast';
import usePagedData from '@/hooks/usePagedData';
import { useAdminPublicStore } from '@/store/adminPublicStore';
import { groupRequests, requestRangeError, requestStatus, requestStatuses } from '@/lib/request-groups.mjs';
import RequestReviewModal, { RequestBadge } from '@/components/RequestReviewModal';

const control = 'min-h-11 w-full min-w-0 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-700 outline-none focus:ring-2 focus:ring-blue-500';
const initialFilters = { q: '', university: '', location: '', gender: '' };

function RequestCard({ group, open }) {
    return <article className="flex min-w-0 flex-col rounded-xl border border-slate-200 bg-white transition-colors hover:border-blue-300">
        <div className="flex-1 space-y-2.5 p-3">
            <div className="flex items-start gap-2"><span aria-hidden="true" className="mt-1 flex size-7 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-xs font-semibold text-blue-600">{group.student_name.charAt(0)}</span><div className="min-w-0 flex-1"><h3><button type="button" onClick={() => open(group)} className="flex min-h-11 w-full items-center break-words text-right text-xs font-bold leading-5 text-slate-900 hover:text-blue-600 sm:text-[13px]">{group.student_name}</button></h3><p className="text-[10px] leading-5 text-slate-500">{group.created_at ? dayjs(group.created_at).locale('ar').format("D MMM · h:mm A") : 'تاريخ التقديم غير محدد'}</p></div></div>
            <div className="flex flex-wrap items-center justify-between gap-1"><RequestBadge status={group.status} /><span className="text-[10px] text-slate-500">{group.gender === 'male' ? 'ذكر' : group.gender === 'female' ? 'أنثى' : 'الجنس غير محدد'}</span></div>
            <div className="space-y-1 text-[11px] leading-5 text-slate-600"><p className="flex items-start gap-1.5"><University aria-hidden="true" size={13} className="mt-1 shrink-0 text-indigo-500" /><span className="min-w-0 break-words">{group.university}</span></p><p className="flex items-start gap-1.5"><MapPin aria-hidden="true" size={13} className="mt-1 shrink-0 text-rose-500" /><span className="min-w-0 break-words">{group.location}</span></p></div>
            <div className="flex flex-wrap items-center justify-between gap-1 border-t border-slate-100 pt-2 text-[11px]"><span className="flex items-center gap-1 text-slate-500"><CalendarDays aria-hidden="true" size={13} />{group.days.length} يوم حجز</span>{group.pendingCount > 0 && <span className="text-amber-700">{group.pendingCount} معلق</span>}</div>
            <div className="flex flex-wrap items-center gap-1">{group.days.slice(0, 3).map(day => <span key={day.id} title={`${day.date} · ${requestStatus(day.status).label}`} className="flex items-center gap-1 rounded-md bg-slate-50 px-1.5 py-1 text-[10px] text-slate-600"><span aria-hidden="true" className={`size-1.5 shrink-0 rounded-full ${day.status === 'pending' ? 'bg-amber-400' : day.status === 'approved' ? 'bg-emerald-400' : day.status === 'assigned' ? 'bg-blue-400' : day.status === 'rejected' ? 'bg-red-400' : 'bg-slate-400'}`} />{dayjs(day.date).locale('ar').format('D MMM')}<span className="sr-only">{requestStatus(day.status).label}</span></span>)}{group.days.length > 3 && <button type="button" onClick={() => open(group)} className="min-h-11 min-w-11 rounded-lg px-1.5 text-[11px] font-semibold text-blue-600 hover:bg-blue-50">+{group.days.length - 3} أيام</button>}</div>
        </div>
        <footer className="flex flex-wrap items-center gap-0.5 border-t border-slate-100 px-1.5 py-0.5"><button type="button" onClick={() => open(group)} className="flex min-h-11 min-w-11 flex-1 items-center justify-center gap-1 rounded-lg px-1 text-[11px] font-semibold text-blue-600 hover:bg-blue-50">التفاصيل<ArrowLeft aria-hidden="true" size={12} className="hidden sm:block" /></button>{group.pendingCount > 0 && group.actionable ? <><button type="button" onClick={() => open(group, 'approved')} aria-label={`مراجعة قبول طلب ${group.student_name}`} title="مراجعة قبول الطلب" className="flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-lg bg-blue-50 px-2 text-xs font-semibold text-blue-700 hover:bg-blue-100"><Check aria-hidden="true" size={15} /><span className="hidden sm:inline">قبول</span></button><button type="button" onClick={() => open(group, 'rejected')} aria-label={`مراجعة رفض طلب ${group.student_name}`} title="مراجعة رفض الطلب" className="flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-lg px-2 text-xs font-semibold text-red-500 hover:bg-red-50"><X aria-hidden="true" size={15} /><span className="hidden sm:inline">رفض</span></button></> : !group.actionable ? <span className="px-1 text-[10px] text-slate-500">قديم · للعرض</span> : null}</footer>
    </article>;
}

export default function AdminRequestsPage() {
    const [filters, setFilters] = useState(initialFilters);
    const [start, setStart] = useState(() => dayjs().subtract(29, 'day').format('YYYY-MM-DD'));
    const [end, setEnd] = useState(() => dayjs().format('YYYY-MM-DD'));
    const [status, setStatus] = useState('');
    const [review, setReview] = useState(null);
    const [busy, setBusy] = useState(false);
    const [exporting, setExporting] = useState(false);
    const writing = useRef(false);
    const { universities, locations, fetchUniversities, loading: optionsLoading } = useAdminPublicStore();
    const rangeError = requestRangeError(start, end);
    const result = usePagedData('admin-requests', { ...filters, start, end, status }, { enabled: !rangeError });
    const groups = useMemo(() => groupRequests(result.data), [result.data]);
    const processed = groups.filter(group => group.days.every(day => ['approved', 'assigned', 'rejected'].includes(day.status)));
    const pendingOnPage = groups.filter(group => group.pendingCount > 0).length;
    const pages = Math.max(1, Math.ceil(result.count / result.pageSize));
    const { loading: pageLoading, error: pageError, page, setPage } = result;
    const filterKey = JSON.stringify(filters);
    useEffect(() => { fetchUniversities(); }, [fetchUniversities]);
    useEffect(() => { if (!writing.current) setReview(null); }, [start, end, status, filterKey, result.page]);
    useEffect(() => { if (!pageLoading && !pageError && !rangeError && page >= pages && page > 0) setPage(pages - 1); }, [pageLoading, pageError, page, setPage, rangeError, pages]);

    const period = days => { setStart(dayjs().subtract(days - 1, 'day').format('YYYY-MM-DD')); setEnd(dayjs().format('YYYY-MM-DD')); };
    const reset = () => { period(30); setFilters(initialFilters); setStatus(''); };
    const open = (group, action = 'view') => setReview({ group, action });
    const handleAction = async (group, action) => {
        if (writing.current || !group.actionable || !group.pendingCount) return;
        writing.current = true; setBusy(true);
        const notification = toast.loading(action === 'approved' ? 'جارٍ قبول الأيام المعلقة…' : 'جارٍ رفض الأيام المعلقة…');
        try {
            const response = await mutate('request-status', { group_id: group.group_id, student_id: group.student_id, status: action });
            if (!Array.isArray(response.data)) throw new Error('تعذّر تأكيد النتيجة. حدّث القائمة قبل المحاولة مجددًا.');
            toast.success((action === 'approved' ? 'تم قبول ' : 'تم رفض ') + response.data.length + ' يوم من الطلب', { id: notification });
            setReview(null); result.refresh();
        } catch (error) {
            toast.error(error.message || 'تعذّر حفظ القرار. حاول مجددًا.', { id: notification });
            if (error.status === 409) { setReview(null); result.refresh(); }
        } finally { writing.current = false; setBusy(false); }
    };
    const exportProcessed = async () => {
        if (!processed.length || exporting) return;
        setExporting(true);
        const notification = toast.loading('جارٍ تجهيز ملف الطلبات…');
        try {
            const XLSX = await import('xlsx');
            const rows = processed.map(group => ({
                'الطالب': group.student_name, 'الجامعة': group.university, 'المنطقة': group.location,
                'الجنس': group.gender === 'male' ? 'ذكر' : group.gender === 'female' ? 'أنثى' : 'غير محدد',
                'الحالة': requestStatus(group.status).label,
                'أيام الحجز': group.days.map(day => `${day.date} (${requestStatus(day.status).label})`).join('، '),
                'تاريخ تقديم الطلب': group.created_at ? dayjs(group.created_at).format("YYYY-MM-DD h:mm A") : '',
            }));
            const workbook = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(rows), 'طلبات الصفحة المعالجة');
            XLSX.writeFile(workbook, `processed-requests-page-${result.page + 1}.xlsx`);
            toast.success('تم تجهيز ملف الطلبات المعالجة في هذه الصفحة', { id: notification });
        } catch { toast.error('تعذّر تصدير الطلبات. حاول مجددًا.', { id: notification }); }
        finally { setExporting(false); }
    };

    return <div className="min-h-[calc(100dvh-11rem)] space-y-4 text-right" dir="rtl">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3"><div className="flex items-center gap-3"><span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600"><ClipboardList aria-hidden="true" size={19} /></span><div><h1 className="text-lg font-bold text-slate-900">طلبات الحجز</h1><p className="mt-0.5 text-xs leading-5 text-slate-500">راجع طلب الطالب وأيامه، ثم اتخذ القرار المناسب</p></div></div><button type="button" disabled={result.loading || !!rangeError} onClick={result.refresh} className="flex min-h-11 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-600 hover:bg-slate-50 disabled:opacity-40"><RefreshCw size={16} className={result.loading ? 'motion-safe:animate-spin' : ''} />تحديث</button></header>

        <section aria-label="فلاتر طلبات الحجز" className="space-y-3 rounded-xl border border-slate-200 bg-white p-3">
            <div><div className="flex items-center justify-between gap-2"><h2 className="text-[13px] font-semibold text-slate-800">الفترة والبحث</h2><button type="button" onClick={reset} className="min-h-11 shrink-0 px-2 text-xs font-semibold text-slate-500 hover:text-blue-600">إعادة الضبط</button></div><p className="text-[11px] leading-5 text-slate-500">الفترة حسب تاريخ تقديم الطلب، وتظهر جميع أيامه معًا. تتحدث النتائج تلقائيًا.</p></div>
            <div className="grid grid-cols-2 gap-2 lg:grid-cols-4"><div className="min-w-0"><label htmlFor="requests-start" className="mb-1.5 block text-[11px] font-medium text-slate-500">من تاريخ التقديم</label><DatePicker id="requests-start"  value={start} aria-invalid={!!rangeError} aria-describedby={rangeError ? 'requests-range-error' : undefined} onChange={event => setStart(event.target.value)} className={control} /></div><div className="min-w-0"><label htmlFor="requests-end" className="mb-1.5 block text-[11px] font-medium text-slate-500">إلى تاريخ التقديم</label><DatePicker id="requests-end"  value={end} aria-invalid={!!rangeError} aria-describedby={rangeError ? 'requests-range-error' : undefined} onChange={event => setEnd(event.target.value)} className={control} /></div><div className="col-span-2 min-w-0"><label htmlFor="requests-search" className="mb-1.5 block text-[11px] font-medium text-slate-500">اسم الطالب</label><div className="relative"><Search size={16} className="pointer-events-none absolute right-3 top-3.5 text-slate-400" /><input id="requests-search" type="search" maxLength={100} value={filters.q} placeholder="ابحث في جميع الطلبات المطابقة…" onChange={event => setFilters(current => ({ ...current, q: event.target.value }))} className={control + ' pr-9'} /></div></div></div>
            <div className="flex flex-wrap gap-1.5">{[[1, 'اليوم'], [7, 'آخر 7 أيام'], [30, 'آخر 30 يومًا'], [93, 'آخر 93 يومًا']].map(([days, label]) => { const selected = start === dayjs().subtract(days - 1, 'day').format('YYYY-MM-DD') && end === dayjs().format('YYYY-MM-DD'); return <button key={days} type="button" aria-pressed={selected} onClick={() => period(days)} className={`min-h-11 rounded-lg px-2.5 text-[11px] font-medium ${selected ? 'bg-blue-50 text-blue-700' : 'bg-slate-50 text-slate-500 hover:bg-slate-100'}`}>{label}</button>; })}</div>
            {rangeError && <p id="requests-range-error" role="alert" className="rounded-xl bg-amber-50 px-3 py-2 text-xs leading-6 text-amber-800">{rangeError}</p>}
            <details className="group border-t border-slate-100 pt-1">
                <summary className="flex min-h-11 cursor-pointer list-none flex-wrap items-center gap-2 text-xs font-semibold text-slate-600 [&::-webkit-details-marker]:hidden"><SlidersHorizontal aria-hidden="true" size={15} className="text-blue-600" />فلاتر إضافية{(filters.university || filters.location || filters.gender) && <span className="rounded-md bg-blue-50 px-2 py-1 text-[10px] text-blue-700">{[filters.university, filters.location, filters.gender].filter(Boolean).length} مفعّلة</span>}<ChevronLeft aria-hidden="true" size={14} className="mr-auto transition-transform group-open:-rotate-90" /></summary>
                <div className="grid grid-cols-2 gap-2 pb-1 sm:grid-cols-3"><label className="min-w-0 text-[11px] text-slate-500">الجامعة<ModernSelect disabled={optionsLoading} value={filters.university} onChange={event => setFilters(current => ({ ...current, university: event.target.value }))} className={control + ' mt-1.5'}><option value="">كل الجامعات</option>{universities.map(item => <option key={item.id} value={item.id}>{latinDigits(item.name)}</option>)}</ModernSelect></label><label className="min-w-0 text-[11px] text-slate-500">المنطقة<ModernSelect disabled={optionsLoading} value={filters.location} onChange={event => setFilters(current => ({ ...current, location: event.target.value }))} className={control + ' mt-1.5'}><option value="">كل المناطق</option>{locations.map(item => <option key={item.id} value={item.id}>{latinDigits(item.name)}</option>)}</ModernSelect></label><label className="col-span-2 min-w-0 text-[11px] text-slate-500 sm:col-span-1">الجنس<ModernSelect value={filters.gender} onChange={event => setFilters(current => ({ ...current, gender: event.target.value }))} className={control + ' mt-1.5'}><option value="">الجميع</option><option value="male">ذكور</option><option value="female">إناث</option></ModernSelect></label></div>
            </details>
        </section>

        <div role="group" aria-label="حالة طلب الحجز" className="flex flex-wrap gap-1.5">{[['', 'كل الحالات'], ...['pending', 'approved', 'assigned', 'rejected'].map(value => [value, requestStatuses[value].label])].map(([value, label]) => <button key={value} type="button" aria-pressed={status === value} onClick={() => setStatus(value)} className={`min-h-11 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors ${status === value ? 'border-blue-600 bg-blue-600 text-white shadow-sm' : 'border-slate-200 bg-white text-slate-500 hover:border-blue-300'}`}>{label}</button>)}</div>

        <p className="text-[11px] leading-5 text-slate-500">فلتر الحالة يطابق أيام الحجز؛ قد يحتوي الطلب الواحد على أيام بحالات مختلفة.</p>
        <section aria-label="نتائج طلبات الحجز" aria-busy={result.loading} className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-[13px] font-bold text-slate-800">الطلبات</h2><p role="status" className="mt-1 text-[11px] leading-5 text-slate-500">{rangeError ? 'اختر فترة صحيحة للمتابعة' : result.loading ? 'جارٍ تحميل الطلبات…' : result.error ? 'تعذّر تحميل النتائج' : `${result.count} طلب مطابق · ${groups.length} في هذه الصفحة · ${pendingOnPage} منها بانتظار المراجعة`}</p></div><button type="button" disabled={result.loading || !!result.error || !processed.length || exporting} onClick={exportProcessed} className="flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-40"><Download size={15} />{exporting ? 'جارٍ التصدير…' : 'تصدير المعالجة · هذه الصفحة'}</button></div>
            {!rangeError && !result.loading && !result.error && pages > 1 && <nav aria-label="التنقل السريع بين صفحات الطلبات" className="flex items-center justify-end gap-2"><button type="button" aria-label="الصفحة السابقة" disabled={result.page === 0} onClick={() => result.setPage(result.page - 1)} className="rounded-xl border border-slate-200 bg-white p-3 text-slate-500 disabled:opacity-30"><ChevronRight size={17} /></button><span className="px-2 text-xs tabular-nums text-slate-500">{result.page + 1} / {pages}</span><button type="button" aria-label="الصفحة التالية" disabled={result.page + 1 >= pages} onClick={() => result.setPage(result.page + 1)} className="rounded-xl border border-slate-200 bg-white p-3 text-slate-500 disabled:opacity-30"><ChevronLeft size={17} /></button></nav>}
            {rangeError ? <div className="rounded-xl border border-dashed border-slate-200 bg-white p-6 text-center"><CalendarDays size={28} className="mx-auto mb-3 text-slate-300" /><p className="text-sm text-slate-500">اضبط الفترة أعلاه لعرض الطلبات.</p></div>
                : result.loading ? <div className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4" aria-hidden="true">{[0, 1, 2, 3].map(index => <div key={index} className="space-y-3 rounded-xl border border-slate-200 bg-white p-3 motion-safe:animate-pulse"><div className="h-5 w-1/3 rounded bg-slate-200" /><div className="h-4 w-2/3 rounded bg-slate-100" /><div className="h-12 rounded-xl bg-slate-100" /><div className="h-9 w-1/2 rounded bg-slate-100" /></div>)}</div>
                : result.error ? <div role="alert" className="rounded-xl border border-red-100 bg-white px-4 py-6 text-center"><AlertCircle size={30} className="mx-auto mb-3 text-red-400" /><h3 className="font-semibold text-slate-800">لم نتمكن من تحميل الطلبات</h3><p className="mt-2 text-sm text-slate-500">{result.error}</p><button type="button" onClick={result.refresh} className="mt-4 min-h-11 rounded-xl bg-red-50 px-4 text-sm font-semibold text-red-700">إعادة المحاولة</button></div>
                : !groups.length ? <div className="rounded-xl border border-dashed border-slate-200 bg-white px-4 py-6 text-center"><Users size={32} className="mx-auto mb-4 text-slate-300" /><h3 className="font-semibold text-slate-800">لا توجد طلبات تطابق اختيارك</h3><p className="mt-2 text-sm text-slate-500">جرّب فترة أخرى أو أزل بعض الفلاتر.</p><button type="button" onClick={reset} className="mt-4 min-h-11 rounded-xl bg-blue-50 px-4 text-sm font-semibold text-blue-700">عرض آخر 30 يومًا بكل الحالات</button></div>
                : <div className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">{groups.map(group => <RequestCard key={group.key} group={group} open={open} />)}</div>}
        </section>

        {!rangeError && !result.loading && !result.error && result.count > 0 && <nav aria-label="صفحات طلبات الحجز" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3"><span className="text-xs text-slate-500">الصفحة {result.page + 1} من {pages} · حتى {result.pageSize} طلب في الصفحة</span><div className="flex gap-2"><button type="button" disabled={result.page === 0} onClick={() => result.setPage(result.page - 1)} className="flex min-h-11 items-center gap-1 rounded-xl border border-slate-200 px-3 text-sm text-slate-600 disabled:opacity-30"><ChevronRight size={16} />السابقة</button><button type="button" disabled={result.page + 1 >= pages} onClick={() => result.setPage(result.page + 1)} className="flex min-h-11 items-center gap-1 rounded-xl bg-blue-600 px-3 text-sm text-white disabled:bg-slate-100 disabled:text-slate-400">التالية<ChevronLeft size={16} /></button></div></nav>}
        {review && <RequestReviewModal key={review.group.key} group={review.group} initialAction={review.action} busy={busy} onClose={() => { if (!writing.current) setReview(null); }} onAction={handleAction} onRefresh={result.refresh} />}
    </div>;
}
