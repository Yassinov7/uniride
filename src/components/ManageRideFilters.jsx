'use client';
import DatePicker from '@/components/ui/DatePicker';

import dayjs from 'dayjs';
import { CalendarDays, ChevronRight, ChevronLeft, RefreshCw, ArrowUpRight, ArrowDownLeft } from 'lucide-react';

export default function ManageRideFilters({ date, routeType, setDate, setRouteType, loading, onRefresh }) {
    const today = dayjs().format('YYYY-MM-DD');
    const changeDay = amount => setDate(dayjs(date).add(amount, 'day').format('YYYY-MM-DD'));
    return <section aria-label="فلاتر الرحلات" className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div><h2 className="font-semibold text-slate-900">اختر الرحلات</h2><p className="mt-1 text-xs text-slate-500">تتحدث النتائج تلقائيًا عند تغيير اليوم أو الاتجاه</p></div>
            <button type="button" onClick={onRefresh} disabled={loading} className="flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 px-3 text-sm text-slate-600 hover:bg-slate-50 disabled:opacity-50"><RefreshCw size={16} className={loading ? 'animate-spin' : ''} />تحديث</button>
        </div>
        <div className="mt-4 grid gap-5 sm:grid-cols-2">
            <div>
                <label htmlFor="manage-ride-date" className="mb-2 flex items-center gap-2 text-sm font-medium text-slate-700"><CalendarDays size={16} />تاريخ الرحلة</label>
                <div className="flex items-center gap-2">
                    <button type="button" aria-label="اليوم السابق" onClick={() => changeDay(-1)} className="min-h-11 rounded-xl border border-slate-200 p-3 hover:bg-slate-50"><ChevronRight size={18} /></button>
                    <DatePicker id="manage-ride-date"  value={date} required onChange={e => { if (e.target.value) setDate(e.target.value); }} className="min-h-11 min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500" />
                    <button type="button" aria-label="اليوم التالي" onClick={() => changeDay(1)} className="min-h-11 rounded-xl border border-slate-200 p-3 hover:bg-slate-50"><ChevronLeft size={18} /></button>
                </div>
                <div className="mt-2 flex gap-2">{[['اليوم', today], ['غدًا', dayjs().add(1, 'day').format('YYYY-MM-DD')]].map(([label, value]) => <button key={label} type="button" aria-pressed={date === value} onClick={() => setDate(value)} className={`min-h-9 rounded-lg px-3 text-xs font-medium ${date === value ? 'bg-blue-50 text-blue-700' : 'text-slate-500 hover:bg-slate-50'}`}>{label}</button>)}</div>
            </div>
            <div role="group" aria-label="اتجاه الرحلة">
                <p className="mb-2 text-sm font-medium text-slate-700">اتجاه الرحلة</p>
                <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">{[['go', 'الذهاب', ArrowUpRight], ['return', 'العودة', ArrowDownLeft]].map(([value, label, Icon]) => <button key={value} type="button" aria-pressed={routeType === value} onClick={() => setRouteType(value)} className={`flex min-h-11 items-center justify-center gap-2 rounded-lg text-sm font-semibold transition ${routeType === value ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-500 hover:text-slate-900'}`}><Icon size={18} />{label}</button>)}</div>
                <p className="mt-3 text-xs text-slate-500">{dayjs(date).locale('ar').format('dddd، D MMMM YYYY')}</p>
            </div>
        </div>
    </section>;
}
