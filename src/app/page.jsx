'use client';
import { useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { BusFront, ArrowLeft, CalendarDays, Wallet, TicketCheck } from 'lucide-react';
import { useUserStore } from '@/store/userStore';
import { roleHome } from '@/lib/session.mjs';
import { SessionScreen } from '@/components/SessionGate';
import SupportCard from '@/components/SupportCard';

export default function Home() {
    const { status, user, retrySession } = useUserStore();
    const router = useRouter();
    useEffect(() => { if (status === 'ready' && user) router.replace(roleHome(user.role)); }, [status, user, router]);
    if (status === 'checking' || status === 'ready') return <SessionScreen redirecting={status === 'ready'} />;
    return <main className="flex min-h-dvh items-center justify-center bg-gradient-to-br from-blue-50 via-white to-slate-50 px-4 py-10" dir="rtl"><div className="w-full max-w-3xl space-y-5">
        <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white p-7 shadow-sm sm:p-12"><div className="mb-8 flex items-center gap-3"><span className="rounded-2xl bg-blue-600 p-3 text-white"><BusFront size={30} /></span><span className="text-2xl font-bold tracking-tight text-blue-700">UniRide</span></div><p className="mb-3 text-sm font-semibold text-blue-600">رحلتك الجامعية، بترتيب أسهل</p><h1 className="max-w-xl text-3xl font-bold leading-relaxed text-slate-900 sm:text-4xl">كل تفاصيل رحلتك<br />في مكان واحد.</h1><p className="mt-4 max-w-xl text-sm leading-8 text-slate-500 sm:text-base">احجز رحلتك، تابع مواعيدك، وراجع محفظتك وحركاتك المالية من حسابك.</p><Link href="/login" className="mt-7 inline-flex min-h-12 items-center justify-center gap-3 rounded-xl bg-blue-600 px-6 text-sm font-semibold text-white transition hover:bg-blue-700">الدخول إلى حسابك<ArrowLeft size={17} /></Link><div className="mt-10 grid gap-3 border-t border-slate-100 pt-6 sm:grid-cols-3">{[[TicketCheck, 'حجوزاتك', 'إرسال الطلب ومتابعته'], [CalendarDays, 'مواعيدك', 'تفاصيل الرحلات القادمة'], [Wallet, 'محفظتك', 'الرصيد والحركات المالية']].map(([Icon, title, text]) => <div key={title} className="rounded-2xl bg-slate-50 p-4"><Icon size={20} className="mb-3 text-blue-500" /><h2 className="text-sm font-semibold text-slate-700">{title}</h2><p className="mt-1 text-xs leading-6 text-slate-400">{text}</p></div>)}</div></section>
        {status === 'error' && <div role="alert" className="rounded-2xl bg-amber-50 p-4 text-sm leading-7 text-amber-800">تعذّر استعادة جلستك الحالية.<button type="button" onClick={retrySession} className="mx-2 min-h-11 font-semibold underline">إعادة المحاولة</button></div>}
        <Link href="/install" className="flex min-h-12 items-center justify-center rounded-xl border border-blue-100 bg-white px-4 text-sm font-semibold text-blue-700">تثبيت UniRide على هاتفك</Link><div className="flex items-center justify-center gap-6 text-xs text-slate-500"><Link href="/about" className="min-h-11 py-3">عن التطبيق</Link><Link href="/guide" className="min-h-11 py-3">دليل الاستخدام</Link></div><SupportCard /><p className="text-center text-xs text-slate-400">UniRide · رحلتك تبدأ من هنا</p>
    </div></main>;
}
