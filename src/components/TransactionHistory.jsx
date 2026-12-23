'use client';
import { latinDigits } from '@/lib/ui-format.mjs';
import { useState } from 'react';
import dayjs from 'dayjs';
import usePagedData from '@/hooks/usePagedData';
import { DataStatus, DateFilters, Pagination } from './DataControls';

export default function TransactionHistory({ admin = false }) {
    const [q, setQ] = useState('');
    const [start, setStart] = useState('');
    const [end, setEnd] = useState('');
    const result = usePagedData(admin ? 'admin-transactions' : 'my-transactions', { q, start, end });
    return <div className="max-w-6xl mx-auto p-4 mb-24 space-y-5" dir="rtl">
        <div className="flex items-center justify-between gap-3"><h1 className="text-xl font-bold text-blue-700">سجل العمليات المالية</h1>
            <button disabled={result.loading} onClick={result.refresh} className="rounded bg-blue-100 text-blue-700 px-4 py-2 disabled:opacity-50">تحديث</button></div>
        {admin && <input aria-label="البحث في المعاملات" value={q} onChange={e => setQ(e.target.value)} placeholder="ابحث باسم الطالب أو الوصف…" className="w-full border rounded-lg p-3" />}
        <DateFilters start={start} end={end} setStart={setStart} setEnd={setEnd} />
        <DataStatus {...result} onRetry={result.refresh} />
        {!result.loading && !result.error && (result.data.length ? <div className="overflow-x-auto rounded-lg border bg-white">
            <table className="min-w-full text-sm text-right"><thead className="bg-blue-50 text-blue-800"><tr>
                <th className="p-3">التاريخ</th>{admin && <th className="p-3">الطالب</th>}<th className="p-3">المبلغ (ل.س)</th><th className="p-3">الوصف</th>{admin && <th className="p-3">بواسطة</th>}
            </tr></thead><tbody>{result.data.map(t => <tr key={t.id} className="border-t hover:bg-blue-50">
                <td className="p-3 whitespace-nowrap">{dayjs(t.created_at).format("YYYY-MM-DD h:mm A")}</td>
                {admin && <td className="p-3 whitespace-nowrap font-semibold">{latinDigits(t.profiles?.full_name || '—')}</td>}
                <td className={`p-3 whitespace-nowrap font-semibold ${t.amount < 0 ? 'text-red-600' : 'text-green-700'}`}>{Number(t.amount).toLocaleString('en-US')}</td>
                <td className="p-3">{latinDigits(t.description || '—')}</td>{admin && <td className="p-3">{latinDigits(t.admin?.full_name || 'تلقائي')}</td>}
            </tr>)}</tbody></table></div> : <p className="rounded-lg bg-white p-6 text-center text-gray-500">لا توجد معاملات تطابق الفلاتر.</p>)}
        <Pagination {...result} />
    </div>;
}
