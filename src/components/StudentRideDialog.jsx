'use client';
import BusName from '@/components/BusName';
import StudentRideStops from '@/components/StudentRideStops';
import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { BusFront, CalendarDays, Clock3, X, ArrowLeft } from 'lucide-react';
import { rideDateLabel, rideTimeLabel, rideTypeLabel } from '@/lib/student-rides.mjs';

export default function StudentRideDialog({ ride, onClose, context = 'upcoming' }) {
    const dialog = useRef(null);
    const historical = context === 'history';
    useEffect(() => {
        const node = dialog.current;
        const previous = document.activeElement;
        const overflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        node.showModal();
        return () => { node.close(); document.body.style.overflow = overflow; if (previous instanceof HTMLElement && previous.isConnected) previous.focus(); };
    }, []);
    return <dialog ref={dialog} onCancel={event => { event.preventDefault(); onClose(); }} aria-labelledby="student-ride-title" dir="rtl" className="fixed inset-0 m-auto max-h-[92dvh] w-[calc(100%_-_1.5rem)] max-w-lg overflow-y-auto rounded-3xl border-0 bg-white p-0 text-right text-slate-800 shadow-2xl backdrop:bg-slate-950/45 backdrop:backdrop-blur-sm">
        <header className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-slate-100 bg-white p-5"><div className="flex items-center gap-3"><span className="rounded-2xl bg-blue-50 p-3 text-blue-600"><BusFront size={22} /></span><div><h2 id="student-ride-title" className="font-bold">{historical ? 'تفاصيل الرحلة المسجّلة' : 'تفاصيل رحلة الذهاب'}</h2><p className="mt-1 text-xs text-slate-500">{historical ? 'بيانات الرحلة في سجلك' : 'موعدك المسجّل لدى الإدارة'}</p></div></div><button autoFocus type="button" onClick={onClose} aria-label="إغلاق تفاصيل الرحلة" className="rounded-xl p-3 text-slate-400 hover:bg-slate-50"><X size={20} /></button></header>
        <div className="space-y-5 p-5"><span className={`inline-flex rounded-lg px-3 py-2 text-xs font-medium ${historical ? 'bg-slate-100 text-slate-600' : 'bg-emerald-50 text-emerald-700'}`}>{historical ? 'بيانات مسجّلة' : 'مسجّل على الرحلة'}</span><StudentRideStops key={ride.id} rideId={ride.id} type={ride.route_type} /><dl className="space-y-3">{[
            ...(historical ? [{ label: 'نوع الرحلة', value: rideTypeLabel(ride.route_type), Icon: BusFront }] : []),
            { label: 'التاريخ', value: rideDateLabel(ride.date), Icon: CalendarDays },
            { label: historical ? 'الموعد المسجّل' : 'موعد الذهاب', value: rideTimeLabel(ride), Icon: Clock3 },
            { label: 'الباص', value: <BusName busId={ride.bus_id || ride.buses?.id} name={ride.buses?.name || 'اسم الباص غير متاح'} />, Icon: BusFront },
        ].map(({ label, value, Icon }) => <div key={label} className="flex items-start gap-3 rounded-2xl bg-slate-50 p-4"><Icon size={19} className="mt-1 shrink-0 text-blue-500" /><div className="min-w-0"><dt className="text-xs text-slate-500">{label}</dt><dd className="mt-2 break-words text-sm font-semibold text-slate-800">{value}</dd></div></div>)}</dl><p className="rounded-xl bg-blue-50 p-3 text-xs leading-7 text-blue-800">{historical ? 'المواعيد معروضة بتوقيت دمشق. السجل يعرض الموعد المحفوظ، ولا يتضمن تأكيدًا لتنفيذ الرحلة فعليًا.' : 'المواعيد معروضة بتوقيت دمشق. عند وجود اختلاف في الموعد أو الباص، تواصل مع الإدارة قبل الرحلة.'}</p><details className="rounded-xl border border-slate-200 px-4 py-2"><summary className="cursor-pointer py-2 text-xs font-medium text-slate-500">مرجع الرحلة عند التواصل مع الإدارة</summary><p dir="ltr" className="select-text break-all py-3 text-left font-mono text-xs text-slate-600">{ride.id}</p></details></div>
        <footer className="sticky bottom-0 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-white p-5"><button type="button" onClick={onClose} className="min-h-11 rounded-xl bg-blue-600 px-5 text-sm font-semibold text-white">إغلاق</button><Link href={historical ? '/student/next' : '/student/request'} className="inline-flex min-h-11 items-center gap-2 text-xs font-semibold text-blue-600">{historical ? 'رحلاتي القادمة' : 'طلباتي ومواعيدي'}<ArrowLeft size={15} /></Link></footer>
    </dialog>;
}
