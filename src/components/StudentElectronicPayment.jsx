'use client';
import { useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, Check, Copy, CreditCard, Download, ShieldCheck } from 'lucide-react';
import toast from 'react-hot-toast';
import SupervisorCard from '@/components/SupervisorCard';
import { paymentDetails } from '@/lib/payment-details.mjs';

export default function StudentElectronicPayment() {
    const identifierInput = useRef(null);
    const [copying, setCopying] = useState(false);
    const [copied, setCopied] = useState(false);
    const copyIdentifier = async () => {
        setCopying(true); setCopied(false);
        try {
            await navigator.clipboard.writeText(paymentDetails.identifier);
            setCopied(true); toast.success('تم نسخ معرّف شام كاش');
        } catch {
            identifierInput.current?.focus(); identifierInput.current?.select();
            toast.error('تعذّر النسخ التلقائي. تم تحديد المعرّف لتنسخه يدوياً.');
        } finally { setCopying(false); }
    };
    return <div dir="rtl" className="mx-auto mb-24 max-w-5xl space-y-5 p-4 text-right">
        <Link href="/student/wallet" className="inline-flex min-h-11 items-center gap-2 text-sm text-slate-500 hover:text-blue-600"><ArrowRight size={17} />العودة إلى المحفظة</Link>
        <header className="flex items-center gap-3"><span className="rounded-2xl bg-blue-600 p-3 text-white"><CreditCard size={26} /></span><div><h1 className="text-xl font-bold text-slate-900">الدفع الإلكتروني</h1><p className="mt-1 text-sm leading-6 text-slate-500">اشحن محفظتك عبر شام كاش بالتنسيق مع المشرف</p></div></header>
        <div className="grid items-start gap-5 lg:grid-cols-[1.1fr_1fr]">
            <section aria-labelledby="payment-account-title" className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
                <h2 id="payment-account-title" className="font-bold text-slate-800">حساب شام كاش</h2>
                <p className="mt-2 text-sm leading-7 text-slate-500">افحص الرمز من تطبيق شام كاش أو انسخ معرّف الحساب. تحقّق من اسم المستلم قبل تأكيد التحويل.</p>
                <p className="mt-3 rounded-xl bg-slate-50 p-3 text-sm text-slate-600">اسم المستلم: <strong className="text-slate-900">{paymentDetails.accountName}</strong></p>
                <a href={paymentDetails.qr} target="_blank" rel="noopener noreferrer" aria-label="فتح صورة رمز شام كاش بالحجم الكامل" className="mx-auto my-5 block max-w-72 overflow-hidden rounded-xl border border-slate-200 bg-black focus-visible:outline-2 focus-visible:outline-blue-600"><Image src={paymentDetails.qr} alt="رمز QR لحساب شام كاش الخاص بالمشرف محمد ياسر فرحان" width={540} height={1170} unoptimized priority className="h-auto w-full" /></a>
                <a href={paymentDetails.qr} download="UniRide-ShamCash.jpeg" className="mb-5 flex min-h-11 items-center justify-center gap-2 rounded-xl bg-slate-100 px-4 text-sm font-semibold text-slate-700"><Download size={17} />حفظ صورة الرمز</a>
                <label htmlFor="shamcash-identifier" className="text-sm font-semibold text-slate-700">معرّف حساب شام كاش</label>
                <input ref={identifierInput} id="shamcash-identifier" value={paymentDetails.identifier} readOnly dir="ltr" spellCheck={false} onFocus={event => event.target.select()} className="mt-2 min-h-12 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-center font-mono text-xs text-slate-800 outline-none focus:ring-2 focus:ring-blue-500 sm:text-sm" />
                <button type="button" onClick={copyIdentifier} disabled={copying} className="mt-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">{copied ? <Check size={17} /> : <Copy size={17} />}{copying ? 'جارٍ النسخ…' : copied ? 'تم النسخ — نسخ مجدداً' : 'نسخ المعرّف'}</button>
            </section>
            <div className="space-y-5">
                <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5"><h2 className="flex items-center gap-2 font-bold text-amber-950"><ShieldCheck size={21} />تأكيد الدفع من المشرف</h2><p className="mt-3 text-sm leading-8 text-amber-900">بعد التحويل، أرسل صورة إشعار الدفع إلى المشرف مع اسمك المسجّل في التطبيق والمبلغ المحوّل. يراجع المشرف العملية ويؤكدها، ثم يسجّل المبلغ في محفظتك داخل التطبيق. التحويل وحده لا يحدّث الرصيد تلقائياً.</p></section>
                <section className="rounded-2xl border border-slate-200 bg-white p-5"><h2 className="font-semibold text-slate-800">خطوات الدفع</h2><ol className="mt-4 space-y-4">{['افتح شام كاش وافحص الرمز أو استخدم معرّف الحساب.', 'تحقّق من اسم المستلم والمبلغ، ثم أكمل التحويل في شام كاش.', 'احتفظ بصورة إشعار الدفع وأرسلها إلى المشرف عبر واتساب.', 'بعد تأكيد المشرف وتسجيل العملية، حدّث محفظتك وراجع سجل الحركات.'].map((step, index) => <li key={step} className="flex gap-3 text-sm leading-7 text-slate-600"><span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-blue-50 text-xs font-bold text-blue-700">{index + 1}</span><span>{step}</span></li>)}</ol></section>
                <SupervisorCard payment />
                <Link href="/student/wallet/history" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-blue-600">عرض حركات المحفظة<ArrowRight size={16} /></Link>
            </div>
        </div>
    </div>;
}
