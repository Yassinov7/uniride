'use client';
import { latinDigits, clock12 } from '@/lib/ui-format.mjs';
import BusName from '@/components/BusName';
import RideStopsEditor from '@/components/RideStopsEditor';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BusFront, CalendarDays, Clock3, Download, Plus, Search, Users, X, ArrowRightLeft, Trash2 } from 'lucide-react';
import dayjs from 'dayjs';

export default function RideDetailsModal({ ride, onClose, onAdd, onTransfer, onRemove, onExport }) {
    const dialog = useRef(null);
    const [search, setSearch] = useState('');
    const [exporting, setExporting] = useState(false);
    const students = ride.ride_students || [];
    const filtered = students.filter(student => (student.profiles?.full_name || '').includes(search.trim()));

    const close = useRef(onClose);
    close.current = onClose;

    useEffect(() => {
        const node = dialog.current;
        const previousFocus = document.activeElement;
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        const focusable = () => Array.from(node.querySelectorAll('button:not(:disabled), input:not(:disabled), [tabindex="0"]'));
        focusable()[0]?.focus();
        const handleKey = event => {
            // A native control dialog above this modal owns focus and Escape.
            if (document.querySelector('dialog[open]')) return;
            // SweetAlert handles its own keyboard interaction when open.
            if (document.querySelector('.swal2-container')) return;
            if (event.key === 'Escape') { event.preventDefault(); close.current(); }
            if (event.key !== 'Tab') return;
            const elements = focusable();
            const first = elements[0];
            const last = elements.at(-1);
            if (event.shiftKey && (document.activeElement === first || !node.contains(document.activeElement))) { event.preventDefault(); last?.focus(); }
            else if (!event.shiftKey && (document.activeElement === last || !node.contains(document.activeElement))) { event.preventDefault(); first?.focus(); }
        };
        document.addEventListener('keydown', handleKey);
        return () => {
            document.removeEventListener('keydown', handleKey);
            document.body.style.overflow = previousOverflow;
            if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
        };
    }, []);

    if (typeof document === 'undefined') return null;
    return createPortal(<div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/50 p-2 sm:p-4" onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
        <div ref={dialog} role="dialog" aria-modal="true" aria-labelledby="ride-details-title" className="max-h-[96dvh] w-full max-w-4xl overflow-hidden rounded-2xl bg-white text-right text-slate-900 shadow-2xl" dir="rtl">
        <div className="flex max-h-[96dvh] flex-col">
            <header className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-100 px-3 py-2 sm:px-4">
                <div className="flex items-center gap-3"><div className="rounded-lg bg-blue-50 p-2 text-blue-600"><BusFront size={19} /></div><div><h2 id="ride-details-title" className="text-sm font-bold">تفاصيل الرحلة</h2><p className="mt-1 text-xs text-slate-500">{ride.route_type === 'go' ? 'رحلة الذهاب' : 'رحلة العودة'} · <BusName busId={ride.bus_id || ride.buses?.id} name={ride.buses?.name || 'باص غير محدد'} /></p></div></div>
                <button type="button" autoFocus onClick={onClose} aria-label="إغلاق تفاصيل الرحلة" className="rounded-xl p-3 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-2 focus-visible:outline-blue-500"><X size={20} /></button>
            </header>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-3 sm:px-4">
                <RideStopsEditor key={ride.id} ride={ride} /><dl className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
                    <div className="rounded-lg bg-slate-50 p-2.5"><dt className="flex items-center gap-1.5 text-xs text-slate-500"><Clock3 size={14} />وقت الانطلاق</dt><dd dir="ltr" className="mt-1 text-right text-lg font-bold tabular-nums">{clock12(ride.time)}</dd></div>
                    <div className="rounded-lg bg-slate-50 p-2.5"><dt className="flex items-center gap-1.5 text-xs text-slate-500"><CalendarDays size={14} />التاريخ</dt><dd className="mt-1 text-xs font-semibold">{dayjs(ride.date).locale('ar').format('dddd، D MMMM')}</dd><dd className="mt-1 text-xs text-slate-400">{ride.date}</dd></div>
                    <div className="col-span-2 flex items-center justify-between rounded-lg bg-blue-50 p-2 sm:col-span-1 sm:block"><dt className="flex items-center gap-1.5 text-xs text-blue-600"><Users size={14} />الطلاب المسجلون</dt><dd className="text-lg font-bold text-blue-700 sm:mt-2">{students.length}</dd></div>
                </dl>
                <div className="mb-3 flex items-center justify-between gap-2"><h3 className="text-[13px] font-semibold">قائمة الطلاب</h3><span className="text-xs text-slate-400">{search.trim() ? filtered.length + ' من ' + students.length : students.length + ' طالب'}</span></div>
                {students.length > 0 && <div className="relative mb-3"><Search size={17} className="pointer-events-none absolute right-3 top-3.5 text-slate-400" /><input type="search" aria-label="البحث عن طالب في الرحلة" placeholder="ابحث باسم الطالب…" value={search} onChange={event => setSearch(event.target.value)} className="min-h-11 w-full rounded-xl border border-slate-200 bg-white py-2 pl-3 pr-10 text-sm outline-none focus:ring-2 focus:ring-blue-500" /></div>}
                {!students.length ? <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-4 py-9 text-center"><Users size={28} className="mx-auto mb-3 text-slate-300" /><p className="font-medium text-slate-700">لا يوجد طلاب في هذه الرحلة بعد</p><p className="mt-2 text-sm text-slate-500">يمكنك إضافة الطلاب من الزر أدناه.</p></div>
                    : !filtered.length ? <div role="status" className="rounded-2xl bg-slate-50 p-7 text-center"><p className="text-sm text-slate-600">لا يوجد طالب مطابق لهذا الاسم</p><button type="button" onClick={() => setSearch('')} className="mt-3 min-h-11 px-3 text-sm font-semibold text-blue-600">مسح البحث</button></div>
                    : <ol className="grid items-start gap-2 lg:grid-cols-2">{filtered.map((student, index) => <li key={student.student_id} className="flex flex-wrap items-center justify-between gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 transition hover:bg-slate-50">
                        <div className="flex min-w-0 flex-1 items-center gap-2"><span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-xs font-semibold tabular-nums text-slate-500">{index + 1}</span><span className="break-words text-xs font-medium">{latinDigits(student.profiles?.full_name || 'طالب بدون اسم')}</span></div>
                        <div className="flex shrink-0 gap-1"><button type="button" onClick={() => onTransfer(student)} aria-label={'نقل ' + (student.profiles?.full_name || 'الطالب')} className="flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-blue-600 hover:bg-blue-50"><ArrowRightLeft size={15} />نقل</button><button type="button" onClick={() => onRemove(student)} aria-label={'إزالة ' + (student.profiles?.full_name || 'الطالب')} className="flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-red-500 hover:bg-red-50"><Trash2 size={15} />إزالة</button></div>
                    </li>)}</ol>}
            </div>
            <footer className="flex shrink-0 flex-wrap gap-2 border-t border-slate-100 bg-white px-3 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:px-4">
                <button type="button" onClick={onAdd} className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-blue-600 px-3 text-xs font-semibold text-white hover:bg-blue-700"><Plus size={18} />إضافة طالب</button>
                <button type="button" disabled={exporting} onClick={async () => { setExporting(true); try { await onExport(ride); } finally { setExporting(false); } }} className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"><Download size={17} />{exporting ? 'جارٍ التصدير…' : 'تصدير Excel'}</button>
            </footer>
        </div>
    </div></div>, document.body);
}
