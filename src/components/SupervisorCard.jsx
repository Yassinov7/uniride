import Image from 'next/image';
import { MessageCircle, Phone } from 'lucide-react';
import { paymentDetails, paymentReceiptUrl } from '@/lib/payment-details.mjs';

export default function SupervisorCard({ payment = false, driver = false, compact = false }) {
    if (compact && !payment && !driver) return <section aria-label="التواصل مع مشرف التطبيق" dir="rtl" className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-slate-200 pt-3 text-xs">
        <div className="flex min-w-0 items-center gap-2"><Image src={paymentDetails.portrait} alt="" width={32} height={32} className="size-8 shrink-0 rounded-full object-cover object-[center_40%]" /><div><h2 className="font-semibold text-slate-700">{paymentDetails.supervisor}</h2><p className="mt-0.5 text-[11px] text-slate-500">مشرف تطبيق UniRide</p></div></div>
        <div className="flex flex-wrap items-center gap-x-3"><a href={`https://wa.me/${paymentDetails.phone.replace('+', '')}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-emerald-700 hover:underline"><MessageCircle aria-hidden="true" size={15} />واتساب</a><a href={`tel:${paymentDetails.phone}`} className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-blue-600 hover:underline"><Phone aria-hidden="true" size={14} />اتصال</a><a href="https://t.me/+3yrnkYQzO7YyY2Y0" target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center font-semibold text-sky-700 hover:underline">مجموعة التلغرام</a></div>
    </section>;
    return <section aria-label="التواصل مع مشرف التطبيق" dir="rtl" className="rounded-2xl border border-slate-200 bg-white p-5 text-right shadow-sm">
        <div className="flex items-center gap-4"><Image src={paymentDetails.portrait} alt={paymentDetails.supervisor} width={88} height={88} className="h-20 w-20 shrink-0 rounded-2xl object-cover object-[center_40%]" /><div><p className="text-xs font-medium text-blue-600">مشرف تطبيق UniRide</p><h2 className="mt-1 text-base font-bold leading-7 text-slate-900">{paymentDetails.supervisor}</h2></div></div>
        <p className="mt-4 text-sm leading-7 text-slate-500">{driver ? 'للتواصل بشأن مواعيد الرحلات، وتحديث بيانات الباص، ومراجعة الأجور والمدفوعات والغرامات.' : 'للتواصل بشأن الرحلات، وشحن المحفظة، ومراجعة إشعارات الدفع وتأكيدها.'}</p>
        <a href={payment ? paymentReceiptUrl : `https://wa.me/${paymentDetails.phone.replace('+', '')}`} target="_blank" rel="noopener noreferrer" className="mt-4 flex min-h-12 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-700"><MessageCircle size={18} />{payment ? 'فتح واتساب لإرسال الإشعار' : 'التواصل عبر واتساب'}</a>
        {payment && <p className="mt-2 text-xs leading-6 text-slate-500">أرفق صورة الإشعار بنفسك في المحادثة قبل الإرسال.</p>}
        <a href={`tel:${paymentDetails.phone}`} className="mt-2 flex min-h-11 items-center justify-center gap-2 text-sm font-semibold text-blue-600"><Phone size={16} />اتصال بالمشرف</a>
        {!driver && <a href="https://t.me/+3yrnkYQzO7YyY2Y0" target="_blank" rel="noopener noreferrer" className="mt-2 flex min-h-11 items-center justify-center gap-2 rounded-xl bg-sky-50 px-4 text-sm font-semibold text-sky-700">الانضمام إلى مجموعة التلغرام</a>}
    </section>;
}
