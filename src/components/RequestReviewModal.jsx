'use client';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Check, CalendarDays, LoaderCircle, ClipboardList } from 'lucide-react';
import dayjs from 'dayjs';
import 'dayjs/locale/ar';
import BookingDayInfo from './BookingDayInfo';
import BookingCancelButton from './BookingCancelButton';
import { requestStatus } from '@/lib/request-groups.mjs';

export function RequestBadge({ status }) {
    const info = requestStatus(status);
    return <span className={`inline-flex shrink-0 items-center rounded-md px-2 py-1 text-[10px] font-semibold ${info.style}`}>{info.label}</span>;
}

export default function RequestReviewModal({ group, initialAction = 'view', busy, onClose, onAction, onRefresh }) {
    const [mode, setMode] = useState(initialAction);
    const dialog = useRef(null);
    const close = useRef(onClose); close.current = onClose;
    const locked = useRef(busy); locked.current = busy;
    useEffect(() => {
        const node = dialog.current;
        const previous = document.activeElement;
        const overflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        const focusable = () => [...node.querySelectorAll('button:not(:disabled), [tabindex="0"]')];
        focusable()[0]?.focus();
        const handleKey = event => {
            if (document.querySelector('dialog[open]')) return;
            if (event.key === 'Escape' && !locked.current) close.current();
            if (event.key !== 'Tab') return;
            const elements = focusable(); const first = elements[0]; const last = elements.at(-1);
            if (!elements.length) { event.preventDefault(); node.focus(); }
            else if (event.shiftKey && (document.activeElement === first || !node.contains(document.activeElement))) { event.preventDefault(); last.focus(); }
            else if (!event.shiftKey && (document.activeElement === last || !node.contains(document.activeElement))) { event.preventDefault(); first.focus(); }
        };
        document.addEventListener('keydown', handleKey);
        return () => { document.body.style.overflow = overflow; document.removeEventListener('keydown', handleKey); if (previous instanceof HTMLElement && previous.isConnected) previous.focus(); };
    }, []);
    if (typeof document === 'undefined') return null;
    const canAct = group.actionable && group.pendingCount > 0;
    return createPortal(<div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/45 p-2 sm:p-4" onClick={event => { if (event.target === event.currentTarget && !busy) onClose(); }} dir="rtl">
        <div ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="request-review-title" aria-busy={busy} className="flex max-h-[96dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white text-slate-900 shadow-2xl outline-none">
            <header className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-100 px-3 py-2 sm:px-4"><div className="flex min-w-0 items-center gap-2.5"><span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600"><ClipboardList aria-hidden="true" size={18} /></span><div><h2 id="request-review-title" className="text-sm font-bold">مراجعة طلب الحجز</h2><p className="mt-1 text-xs text-slate-400">{group.days.length} يوم في هذا الطلب</p></div></div><button type="button" disabled={busy} onClick={onClose} aria-label="إغلاق تفاصيل الطلب" className="shrink-0 rounded-lg p-3 text-slate-400 hover:bg-slate-50 disabled:opacity-30"><X size={20} /></button></header>
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-3 sm:p-4"><section><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="min-w-0 break-words text-sm font-bold">{group.student_name}</h3><RequestBadge status={group.status} /></div><p className="mt-1 text-xs leading-5 text-slate-500">{group.university} · {group.location}</p><p className="mt-1 text-[11px] leading-5 text-slate-500">تاريخ تقديم الطلب: {group.created_at ? dayjs(group.created_at).locale('ar').format("D MMMM YYYY · h:mm A") : 'غير محدد'}</p></section>
                <section><h3 className="mb-2 flex items-center gap-2 text-xs font-semibold"><CalendarDays size={17} className="text-blue-500" />أيام الحجز</h3><ul className="space-y-2">{group.days.map(day => <li key={day.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2"><span className="text-xs leading-5 text-slate-700">{dayjs(day.date).locale('ar').format('dddd، D MMMM YYYY')}</span><div className="flex flex-wrap items-center gap-2"><RequestBadge status={day.status} /><BookingCancelButton day={day} onDone={() => { onRefresh?.(); onClose(); }} /></div><BookingDayInfo finance={day.finance} /></li>)}</ul></section>
                {!group.actionable && <p className="rounded-lg bg-amber-50 p-3 text-xs leading-6 text-amber-800">هذا طلب قديم لا يحتوي على بيانات التجميع اللازمة لتعديله. تفاصيله متاحة للعرض.</p>}
                {canAct && <div className={`rounded-lg p-3 text-xs leading-6 ${mode === 'rejected' ? 'bg-red-50 text-red-800' : mode === 'approved' ? 'bg-emerald-50 text-emerald-800' : 'bg-blue-50 text-blue-800'}`}><p className="font-semibold">{mode === 'view' ? group.pendingCount + ' يوم بانتظار قرارك' : mode === 'approved' ? 'تأكيد قبول ' + group.pendingCount + ' يوم معلق؟' : 'تأكيد رفض ' + group.pendingCount + ' يوم معلق؟'}</p><p className="mt-1 text-xs leading-6">يتغير وضع الأيام المعلقة فقط. الأيام المقبولة أو الموزعة أو المرفوضة تبقى كما هي.</p></div>}
            </div>
            <footer className="flex shrink-0 flex-wrap gap-2 border-t border-slate-100 px-3 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:px-4">{canAct ? mode === 'view' ? <><button type="button" onClick={() => setMode('approved')} className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white hover:bg-blue-700"><Check size={17} />قبول الأيام المعلقة</button><button type="button" onClick={() => setMode('rejected')} className="flex min-h-11 items-center justify-center gap-2 rounded-lg bg-red-50 px-3 text-xs font-semibold text-red-600 hover:bg-red-100"><X size={17} />رفض</button></> : <><button type="button" disabled={busy} onClick={() => onAction(group, mode)} className={`flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg px-3 text-xs font-semibold text-white disabled:opacity-60 ${mode === 'approved' ? 'bg-blue-600 hover:bg-blue-700' : 'bg-red-600 hover:bg-red-700'}`}>{busy && <LoaderCircle size={17} className="motion-safe:animate-spin" />}{busy ? 'جارٍ حفظ القرار…' : mode === 'approved' ? 'تأكيد القبول' : 'تأكيد الرفض'}</button><button type="button" disabled={busy} onClick={() => setMode('view')} className="min-h-11 rounded-lg border border-slate-200 px-3 text-xs text-slate-500 disabled:opacity-40">تراجع</button></> : <button type="button" onClick={onClose} className="min-h-11 w-full rounded-lg bg-slate-100 text-xs font-semibold text-slate-600">إغلاق</button>}</footer>
        </div>
    </div>, document.body);
}
