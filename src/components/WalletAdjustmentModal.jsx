'use client';
import { latinDigits } from '@/lib/ui-format.mjs';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Plus, Minus, Wallet, ArrowLeft, LoaderCircle, AlertCircle } from 'lucide-react';
import { mutate } from '@/lib/mutations';
import { walletAmount, walletMoney } from '@/lib/wallet-input.mjs';
import toast from 'react-hot-toast';

export default function WalletAdjustmentModal({ student, onClose, onSaved }) {
    const [direction, setDirection] = useState('credit');
    const [amount, setAmount] = useState('');
    const [description, setDescription] = useState('');
    const [step, setStep] = useState('edit');
    const [saving, setSaving] = useState(false);
    const [failure, setFailure] = useState('');
    const [uncertain, setUncertain] = useState(false);
    const dialog = useRef(null);
    const title = useRef(null);
    const busy = useRef(false);
    const alive = useRef(true);
    const notification = useRef(null);
    const close = useRef(onClose); close.current = onClose;
    const signed = walletAmount(amount, direction);
    const projected = signed === null ? null : Number(student.balance) + signed;

    useEffect(() => {
        alive.current = true;
        const node = dialog.current;
        const previousFocus = document.activeElement;
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        const focusable = () => [...node.querySelectorAll('button:not(:disabled), input:not(:disabled), textarea:not(:disabled)')];
        focusable()[0]?.focus();
        const keyboard = event => {
            if (event.key === 'Escape' && !busy.current) close.current();
            if (event.key !== 'Tab') return;
            const elements = focusable(); const first = elements[0]; const last = elements.at(-1);
            if (!elements.length) { event.preventDefault(); node.focus(); }
            else if (event.shiftKey && (document.activeElement === first || !node.contains(document.activeElement))) { event.preventDefault(); last.focus(); }
            else if (!event.shiftKey && (document.activeElement === last || !node.contains(document.activeElement))) { event.preventDefault(); first.focus(); }
        };
        document.addEventListener('keydown', keyboard);
        return () => { alive.current = false; if (notification.current) toast.dismiss(notification.current); document.body.style.overflow = previousOverflow; document.removeEventListener('keydown', keyboard); if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus(); };
    }, []);
    useEffect(() => { if (step === 'confirm') title.current?.focus(); }, [step]);

    const submit = async event => {
        event.preventDefault();
        if (busy.current) return;
        if (signed === null) { setFailure('أدخل مبلغًا أكبر من صفر وحتى مليار ليرة. اكتب المبلغ دون إشارة سالبة.'); return; }
        if (step === 'edit') { setFailure(''); setStep('confirm'); return; }
        busy.current = true; setSaving(true); setFailure('');
        notification.current = toast.loading('جارٍ حفظ العملية المالية…');
        try {
            const result = await mutate('adjust-wallet', { student_id: student.id, amount: signed, description });
            if (!alive.current) return;
            if (result.data?.balance == null || !Number.isFinite(Number(result.data.balance))) throw new Error('تعذّر تأكيد نتيجة العملية. راجع سجل الحركات قبل إنشاء عملية أخرى.');
            toast.success((direction === 'credit' ? 'تم الإيداع. ' : 'تم الخصم. ') + 'الرصيد الجديد: ' + walletMoney(result.data.balance) + ' ل.س', { id: notification.current });
            notification.current = null;
            onSaved();
        } catch (error) {
            if (!alive.current) return;
            const unknown = (!error.status || error.status >= 500) && error.code !== 'FINANCIAL_SETUP_REQUIRED';
            setUncertain(unknown);
            setFailure(error.message || 'تعذّر حفظ العملية. حاول مجددًا.');
            toast.error(error.message || 'تعذّر حفظ العملية.', { id: notification.current });
            notification.current = null;
        } finally { busy.current = false; if (alive.current) setSaving(false); }
    };

    if (typeof document === 'undefined') return null;
    return createPortal(<div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/45 p-3 backdrop-blur-sm" dir="rtl" onClick={event => { if (event.target === event.currentTarget && !busy.current) onClose(); }}>
        <form onSubmit={submit} ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="wallet-adjust-title" aria-busy={saving} className="flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl bg-white text-slate-900 shadow-2xl outline-none">
            <header className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-100 p-5"><div className="flex items-center gap-3"><span className="rounded-2xl bg-blue-50 p-3 text-blue-600"><Wallet size={22} /></span><div><h2 ref={title} tabIndex={-1} id="wallet-adjust-title" className="font-bold outline-none">{step === 'confirm' ? 'مراجعة العملية المالية' : 'إيداع أو خصم'}</h2><p className="mt-1 text-xs text-slate-400">{latinDigits(student.full_name || 'طالب بدون اسم')}</p></div></div><button type="button" disabled={saving} onClick={onClose} aria-label="إغلاق العملية المالية" className="rounded-xl p-3 text-slate-400 hover:bg-slate-50 disabled:opacity-30"><X size={20} /></button></header>
            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain p-5">
                <div className="flex items-center justify-between rounded-2xl bg-slate-50 p-4"><span className="text-xs text-slate-500">الرصيد المعروض</span><span dir="auto" className={`font-bold tabular-nums ${student.balance < 0 ? 'text-red-600' : 'text-slate-800'}`}>{walletMoney(student.balance)} ل.س</span></div>
                {step === 'edit' ? <fieldset disabled={saving} className="space-y-4"><div role="group" aria-label="نوع العملية المالية" className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">{[['credit', 'إيداع', Plus], ['debit', 'خصم', Minus]].map(([value, label, Icon]) => <button key={value} type="button" aria-pressed={direction === value} onClick={() => setDirection(value)} className={`flex min-h-11 items-center justify-center gap-2 rounded-lg text-sm font-semibold ${direction === value ? 'bg-white shadow-sm ' + (value === 'credit' ? 'text-blue-700' : 'text-red-600') : 'text-slate-400'}`}><Icon size={16} />{label}</button>)}</div>
                    <div><label htmlFor="wallet-amount" className="mb-2 block text-sm font-medium text-slate-700">المبلغ بالليرة السورية</label><input id="wallet-amount" type="text" inputMode="decimal" autoComplete="off" maxLength={100} required value={amount} onChange={event => { setAmount(event.target.value); setFailure(''); }} placeholder="0" dir="ltr" aria-invalid={!!amount && signed === null} className="min-h-12 w-full rounded-xl border border-slate-200 px-4 py-3 text-left text-lg tabular-nums outline-none focus:ring-2 focus:ring-blue-500" /><p className="mt-2 text-xs text-slate-400">أدخل القيمة فقط، وحدد الإيداع أو الخصم من الأعلى.</p></div>
                    <div><label htmlFor="wallet-description" className="mb-2 block text-sm font-medium text-slate-700">وصف العملية <span className="text-xs font-normal text-slate-400">اختياري</span></label><textarea id="wallet-description" rows={2} maxLength={500} value={description} onChange={event => setDescription(event.target.value)} placeholder="سبب الإيداع أو الخصم…" className="w-full resize-none rounded-xl border border-slate-200 px-3 py-3 text-sm outline-none focus:ring-2 focus:ring-blue-500" /></div>
                </fieldset> : <div className={`rounded-2xl border p-4 ${direction === 'credit' ? 'border-blue-100 bg-blue-50' : 'border-red-100 bg-red-50'}`}><p className="text-sm text-slate-600">{direction === 'credit' ? 'إيداع لصالح' : 'خصم من محفظة'} <strong>{latinDigits(student.full_name || 'الطالب')}</strong></p><p className={`mt-3 text-2xl font-bold tabular-nums ${direction === 'credit' ? 'text-blue-700' : 'text-red-600'}`}>{walletMoney(Math.abs(signed || 0))} <span className="text-sm font-normal">ل.س</span></p><p className="mt-3 text-xs leading-6 text-slate-500">{description || 'بدون وصف إضافي'}</p></div>}
                {step === 'edit' && amount && signed === null && <p role="alert" className="rounded-xl bg-amber-50 p-3 text-xs leading-6 text-amber-800">أدخل مبلغًا موجبًا حتى مليار ليرة، دون فواصل أو إشارة سالبة. مثال: 1000 أو 1000.5</p>}
                {projected !== null && <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 p-3"><span className="text-xs text-slate-500">الرصيد المتوقع بعد {direction === 'credit' ? 'الإيداع' : 'الخصم'}</span><span className={`font-semibold tabular-nums ${projected < 0 ? 'text-red-600' : 'text-slate-800'}`}>{walletMoney(projected)} ل.س</span></div>}
                <p className="text-xs leading-6 text-slate-400">الرصيد المتوقع تقديري. تعتمد العملية الرصيد الحالي للمحفظة وقت التنفيذ.</p>
                {failure && <div role="alert" className="flex gap-2 rounded-xl bg-amber-50 p-3 text-xs leading-7 text-amber-800"><AlertCircle size={17} className="mt-1 shrink-0" /><div>{failure}{uncertain && <p className="mt-2 font-semibold">النتيجة غير مؤكدة. أعد المحاولة بنفس البيانات أو راجع سجل الحركات قبل إنشاء عملية أخرى.</p>}</div></div>}
            </div>
            <footer className="flex shrink-0 gap-2 border-t border-slate-100 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]"><button type="submit" disabled={saving || signed === null} className={`flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold text-white disabled:opacity-40 ${direction === 'credit' ? 'bg-blue-600 hover:bg-blue-700' : 'bg-red-600 hover:bg-red-700'}`}>{saving ? <LoaderCircle size={17} className="animate-spin" /> : step === 'edit' ? <ArrowLeft size={17} /> : null}{saving ? 'جارٍ الحفظ…' : step === 'edit' ? 'مراجعة العملية' : uncertain ? 'إعادة المحاولة بنفس البيانات' : direction === 'credit' ? 'تأكيد الإيداع' : 'تأكيد الخصم'}</button>{step === 'confirm' && <button type="button" disabled={saving || uncertain} onClick={() => { setStep('edit'); setFailure(''); }} className="min-h-12 rounded-xl border border-slate-200 px-3 text-xs text-slate-500 disabled:opacity-30">تعديل البيانات</button>}</footer>
        </form>
    </div>, document.body);
}
