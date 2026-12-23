'use client';
import DatePicker from '@/components/ui/DatePicker';

import dayjs from 'dayjs';
import { ChevronRight, ChevronLeft, RefreshCw, ArrowUpRight, ArrowDownLeft } from 'lucide-react';

export default function ManageRideFilters({ date, routeType, setDate, setRouteType, loading, onRefresh }) {
    const today = dayjs().format('YYYY-MM-DD');
    const changeDay = amount => setDate(dayjs(date).add(amount, 'day').format('YYYY-MM-DD'));
    return <section aria-label="فلاتر الرحلات" className="rounded-xl border border-slate-200 bg-white p-3">
        <div className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_auto]">
            <div className="min-w-0">
                <label htmlFor="manage-ride-date" className="mb-1.5 block text-xs font-semibold text-slate-700">تاريخ الرحلة</label>
                <div className="flex items-center gap-1">
                    <button type="button" aria-label="اليوم السابق" onClick={() => changeDay(-1)} className="flex size-11 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-50"><ChevronRight aria-hidden="true" size={17} /></button>
                    <div className="min-w-0 flex-1"><DatePicker id="manage-ride-date" value={date} required onChange={e => { if (e.target.value) setDate(e.target.value); }} className="min-h-11 w-full rounded-lg border border-slate-200 px-2 text-xs text-slate-900 focus:ring-2 focus:ring-blue-500" /></div>
                    <button type="button" aria-label="اليوم التالي" onClick={() => changeDay(1)} className="flex size-11 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-50"><ChevronLeft aria-hidden="true" size={17} /></button>
                </div>
            </div>
            <div role="group" aria-label="اتجاه الرحلة" className="min-w-0">
                <p className="mb-1.5 text-xs font-semibold text-slate-700">اتجاه الرحلة</p>
                <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">{[['go', 'الذهاب', ArrowUpRight], ['return', 'العودة', ArrowDownLeft]].map(([value, label, Icon]) => <button key={value} type="button" aria-pressed={routeType === value} onClick={() => setRouteType(value)} className={`flex min-h-11 items-center justify-center gap-2 rounded-md text-xs font-semibold transition-colors ${routeType === value ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-500 hover:text-slate-900'}`}><Icon aria-hidden="true" size={17} />{label}</button>)}</div>
            </div>
            <div className="flex items-center gap-1 sm:col-span-2 lg:col-span-1">
                { [['اليوم', today], ['غدًا', dayjs().add(1, 'day').format('YYYY-MM-DD')]].map(([label, value]) => <button key={label} type="button" aria-pressed={date === value} onClick={() => setDate(value)} className={`min-h-11 rounded-lg px-3 text-xs font-medium ${date === value ? 'bg-blue-50 text-blue-700' : 'text-slate-500 hover:bg-slate-50'}`}>{label}</button>)}
                <button type="button" onClick={onRefresh} disabled={loading} className="mr-auto flex min-h-11 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"><RefreshCw aria-hidden="true" size={15} className={loading ? 'motion-safe:animate-spin' : ''} />تحديث</button>
            </div>
        </div>
        <p className="mt-2 border-t border-slate-100 pt-2 text-[11px] text-slate-500">{dayjs(date).locale('ar').format('dddd، D MMMM YYYY')}<span className="hidden sm:inline"> · تتحدث النتائج تلقائيًا عند تغيير اليوم أو الاتجاه</span></p>
    </section>;
}
