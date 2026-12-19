'use client';
import dayjs from 'dayjs';
import usePagedData from '@/hooks/usePagedData';
import { DataStatus, Pagination } from '@/components/DataControls';
export default function StudentRidesPage() {
    const result = usePagedData('my-rides');
    return <div className="max-w-4xl mx-auto p-4 mb-24 space-y-5" dir="rtl">
        <div className="flex justify-between items-center"><h1 className="text-xl font-bold text-blue-700">سجل رحلاتي</h1><button onClick={result.refresh} disabled={result.loading} className="bg-blue-100 text-blue-700 rounded px-4 py-2 disabled:opacity-50">تحديث</button></div>
        <DataStatus {...result} onRetry={result.refresh} />
        {!result.loading && !result.error && (result.data.length ? <div className="overflow-x-auto border rounded-lg bg-white"><table className="min-w-full text-sm text-right"><thead className="bg-blue-50 text-blue-800"><tr><th className="p-3">التاريخ</th><th className="p-3">الساعة</th><th className="p-3">نوع الرحلة</th><th className="p-3">الباص</th><th className="p-3">الحالة</th></tr></thead><tbody>{result.data.map(ride => <tr key={ride.id} className="border-t"><td className="p-3">{ride.date}</td><td className="p-3">{ride.time}</td><td className="p-3">{ride.route_type === 'go' ? 'ذهاب' : 'عودة'}</td><td className="p-3">{ride.buses?.name || '—'}</td><td className="p-3">{dayjs(ride.date + 'T' + ride.time).isAfter(dayjs()) ? 'قادمة' : 'منتهية'}</td></tr>)}</tbody></table></div> : <p className="p-6 text-center text-gray-500">لا توجد رحلات.</p>)}
        <Pagination {...result} />
    </div>;
}
