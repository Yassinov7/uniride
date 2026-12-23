'use client';
import DatePicker from '@/components/ui/DatePicker';


export function DataStatus({ loading, error, onRetry }) {
    if (loading) return <p role="status" className="rounded-lg bg-blue-50 p-4 text-blue-700">جاري تحميل البيانات…</p>;
    if (error) return <div role="alert" className="rounded-lg bg-red-50 p-4 text-red-700">{error} <button type="button" onClick={onRetry} className="underline px-3">إعادة المحاولة</button></div>;
    return null;
}

export function Pagination({ page, pageSize = 50, count, loading, setPage }) {
    const pages = Math.max(1, Math.ceil(count / pageSize));
    return <nav aria-label="صفحات النتائج" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-white p-3 text-sm" dir="rtl">
        <span aria-live="polite">{count.toLocaleString('en-US')} نتيجة · الصفحة {page + 1} من {pages}</span>
        <div className="flex gap-2">
            <button type="button" disabled={loading || page === 0} onClick={() => setPage(page - 1)} className="rounded border px-4 py-2 disabled:opacity-40">السابق</button>
            <button type="button" disabled={loading || (page + 1) * pageSize >= count} onClick={() => setPage(page + 1)} className="rounded bg-blue-600 px-4 py-2 text-white disabled:opacity-40">التالي</button>
        </div>
    </nav>;
}

export function DateFilters({ start, end, setStart, setEnd }) {
    return <div className="grid sm:grid-cols-2 gap-3" dir="rtl">
        <label className="text-sm">من تاريخ الإنشاء<DatePicker aria-label="من تاريخ الإنشاء"  value={start} max={end || undefined} onChange={e => setStart(e.target.value)} className="block w-full rounded border p-2 mt-1" /></label>
        <label className="text-sm">إلى تاريخ الإنشاء<DatePicker aria-label="إلى تاريخ الإنشاء"  value={end} min={start || undefined} onChange={e => setEnd(e.target.value)} className="block w-full rounded border p-2 mt-1" /></label>
    </div>;
}
