import { Phone, MessageCircle } from 'lucide-react';

export default function SupportCard() {
    return <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 text-right" dir="rtl"><div><h2 className="font-semibold text-slate-800">تحتاج مساعدة؟</h2><p className="mt-1 text-sm text-slate-500">الإدارة معك لأي استفسار عن الحساب أو الحجز.</p></div><div className="flex gap-2"><a href="tel:+963984872471" className="flex min-h-11 items-center gap-2 rounded-xl bg-slate-100 px-4 text-sm font-medium text-slate-700 hover:bg-slate-200"><Phone size={16} />اتصال</a><a href="https://wa.me/963984872471" target="_blank" rel="noopener noreferrer" className="flex min-h-11 items-center gap-2 rounded-xl bg-emerald-50 px-4 text-sm font-medium text-emerald-700 hover:bg-emerald-100"><MessageCircle size={16} />واتساب</a></div></section>;
}
