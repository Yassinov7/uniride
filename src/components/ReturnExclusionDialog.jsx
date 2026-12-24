'use client';
import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { LoaderCircle, RotateCcw, UserMinus, X } from 'lucide-react';
import { latinDigits } from '@/lib/ui-format.mjs';
export default function ReturnExclusionDialog({ target, busy, error, onConfirm, onClose }) {
    const dialog = useRef(null), cancel = useRef(null), title = useId(), description = useId();
    const excluding = !target.student.excluded;
    useEffect(() => {
        const node = dialog.current, previous = document.activeElement, overflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden'; node.showModal(); cancel.current?.focus();
        return () => { node.close(); document.body.style.overflow = overflow; if (previous?.isConnected) previous.focus(); };
    }, []);
    const Icon = excluding ? UserMinus : RotateCcw;
    return createPortal(<dialog ref={dialog} dir="rtl" aria-labelledby={title} aria-describedby={description} aria-busy={busy} onCancel={event => { event.preventDefault(); if (!busy) onClose(); }} onClick={event => { if (busy || event.target !== event.currentTarget) return; const rect = event.currentTarget.getBoundingClientRect(); if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) onClose(); }} className="m-auto max-h-[96dvh] w-[calc(100%_-_1rem)] max-w-md overflow-y-auto rounded-2xl border-0 bg-white p-0 text-right shadow-2xl backdrop:bg-slate-950/50">
        <div className="space-y-3 p-4"><header className="flex items-start justify-between gap-3"><div className={`flex size-9 shrink-0 items-center justify-center rounded-lg ${excluding ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-700'}`}><Icon size={19} /></div><button type="button" disabled={busy} onClick={onClose} aria-label="إغلاق التأكيد" className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 disabled:opacity-40"><X size={20} /></button></header>
        <div><h2 id={title} className="text-sm font-bold text-slate-900">{excluding ? 'تحديد الطالب خارج العودة؟' : 'إعادة الطالب لقائمة العودة؟'}</h2><p id={description} className="mt-1.5 text-xs leading-6 text-slate-500">{excluding ? 'سيُستبعد من الطلاب المتاحين للتوزيع على عودة اليوم، ويمكنك إعادته للقائمة لاحقًا.' : 'سيظهر ضمن الطلاب المتاحين للتوزيع بحسب حالة تأكيد انتهاء دوامه. إعادته لا تحجز مقعدًا تلقائيًا.'}</p></div>
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3"><p className="break-words text-sm font-bold text-slate-800">{latinDigits(target.student.profiles?.full_name || 'اسم غير متاح')}</p><p className="mt-1 text-xs leading-6 text-slate-500">{latinDigits(target.student.profiles?.universities?.name || 'جامعة غير محددة')}</p><p className="mt-2 text-xs font-medium text-slate-600">ليوم {target.date} فقط · بتوقيت دمشق</p></div>
        <p className="rounded-xl bg-blue-50 px-3 py-2 text-[11px] leading-5 text-blue-800">لا يتغير الحجز أو رصيد المحفظة، ولا تتأثر الأيام القادمة.</p>
        {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-[11px] leading-5 text-red-700">{error}</p>}
        <div className="flex flex-col gap-2 sm:flex-row-reverse"><button type="button" disabled={busy} onClick={onConfirm} className={`flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-white shadow-sm transition disabled:opacity-50 ${excluding ? 'bg-amber-600 hover:bg-amber-700' : 'bg-emerald-600 hover:bg-emerald-700'}`}>{busy ? <LoaderCircle size={18} className="motion-safe:animate-spin" /> : <Icon size={18} />}{busy ? 'جارٍ حفظ الحالة…' : excluding ? 'تأكيد — خارج العودة اليوم' : 'تأكيد إعادة الطالب'}</button><button ref={cancel} type="button" disabled={busy} onClick={onClose} className="min-h-11 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-40">تراجع</button></div>
        </div></dialog>, document.body);
}
