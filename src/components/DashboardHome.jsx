'use client';
import { latinDigits } from '@/lib/ui-format.mjs';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, BusFront, ClipboardList, Wallet, Users, MapPin, University, History, CreditCard, Info, CircleHelp, Route, AlertCircle, RefreshCw } from 'lucide-react';
import { Bell, Settings } from 'lucide-react';
import { useUserStore } from '@/store/userStore';
import { navigation } from '@/lib/navigation.mjs';
import { apiData } from '@/lib/api';
import SupportCard from '@/components/SupportCard';

const icons = { settings: Settings, notifications: Bell, info: Info, help: CircleHelp, payment: CreditCard, bus: BusFront, requests: ClipboardList, wallet: Wallet, users: Users, location: MapPin, university: University, history: History, create: Route };

export default function DashboardHome({ role }) {
    const user = useUserStore(state => state.user);
    const [today, setToday] = useState('');
    const [wallet, setWallet] = useState(null);
    const [walletLoading, setWalletLoading] = useState(role === 'student');
    const [walletError, setWalletError] = useState('');
    const loadWallet = useCallback(async signal => {
        if (role !== 'student') return;
        setWalletLoading(true); setWalletError('');
        try {
            const result = await apiData('my-wallet', {}, { signal });
            if (!signal?.aborted) setWallet(result.data);
        } catch (error) { if (!signal?.aborted) setWalletError(error.message); }
        finally { if (!signal?.aborted) setWalletLoading(false); }
    }, [role]);
    useEffect(() => {
        const update = () => setToday(new Intl.DateTimeFormat('ar-SY-u-nu-latn', { timeZone: 'Asia/Damascus', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date()));
        update(); const timer = setInterval(update, 60000);
        return () => clearInterval(timer);
    }, []);
    useEffect(() => {
        const controller = new AbortController();
        void loadWallet(controller.signal);
        return () => controller.abort();
    }, [loadWallet, user?.id]);
    const needsProfile = role === 'student' && (!user?.university_id || !user?.location_id || !user?.gender);
    const links = navigation[role].filter(item => item.href !== '/' + role);
    return <div className="mx-auto max-w-6xl space-y-6 p-4">
        <section className="relative overflow-hidden rounded-3xl bg-blue-700 p-6 text-white sm:p-8"><BusFront aria-hidden="true" size={150} className="pointer-events-none absolute -bottom-10 -left-6 -rotate-12 text-blue-600/60" /><div className="relative"><p className="mb-3 text-xs text-blue-200">{today}</p><h1 className="text-2xl font-bold leading-relaxed">أهلًا، {latinDigits(user?.full_name || 'مرحبًا بك')} 👋</h1><p className="mt-2 max-w-xl text-sm leading-7 text-blue-100">{role === 'admin' ? 'مساحة واحدة لتنظيم الحجوزات والرحلات ومتابعة الطلاب.' : 'جاهز لرحلتك؟ تابع حجوزاتك ومواعيدك من هنا.'}</p><Link href={role === 'admin' ? '/admin/manage' : '/student/next'} className="mt-5 inline-flex min-h-11 items-center gap-3 rounded-xl bg-white px-4 text-sm font-semibold text-blue-700">{role === 'admin' ? 'فتح إدارة الرحلات' : 'عرض رحلاتي القادمة'}<ArrowLeft size={16} /></Link></div></section>
        {needsProfile && <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4"><div><p className="font-semibold text-amber-900">أكمل بيانات حسابك</p><p className="mt-1 text-sm text-amber-700">راجع الجامعة والمنطقة والجنس قبل إرسال طلب الحجز.</p></div><Link href="/student/profile" className="min-h-11 rounded-xl bg-white px-4 py-3 text-sm font-semibold text-amber-800">تحديث الملف</Link></div>}
        {role === 'student' && <section className="rounded-2xl border border-slate-200 bg-white p-5"><div className="flex items-center justify-between gap-3"><h2 className="flex items-center gap-2 font-semibold text-slate-800"><Wallet size={18} className="text-blue-500" />محفظتك</h2><Link href="/student/wallet" className="min-h-11 py-3 text-xs font-semibold text-blue-600">عرض التفاصيل ←</Link></div>{walletLoading ? <p role="status" className="mt-3 text-sm text-slate-400">جارٍ تحميل الرصيد…</p> : walletError ? <div role="alert" className="mt-3 flex flex-wrap items-center gap-2 text-sm text-red-600"><AlertCircle size={16} />{walletError}<button type="button" onClick={() => loadWallet()} className="flex min-h-11 items-center gap-1 px-2 underline"><RefreshCw size={14} />إعادة المحاولة</button></div> : wallet ? <><p className={`mt-2 text-2xl font-bold tabular-nums ${Number(wallet.balance) < 0 ? 'text-red-600' : 'text-slate-900'}`}>{Number(wallet.balance).toLocaleString('ar-SY-u-nu-latn')} <span className="text-sm font-normal text-slate-400">ل.س</span></p>{Number(wallet.balance) < 0 && <p className="mt-2 text-sm text-amber-700">يوجد رصيد مستحق. تواصل مع الإدارة لتسوية المحفظة.</p>}</> : <p className="mt-3 text-sm text-slate-500">لا توجد محفظة مرتبطة بالحساب بعد. تواصل مع الإدارة للمساعدة.</p>}</section>}
        {[...new Set(links.map(item => item.group))].map(group => <section key={group}><h2 className="mb-3 font-semibold text-slate-800">{group}</h2><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{links.filter(item => item.group === group).map(item => { const Icon = icons[item.icon]; return <Link key={item.href} href={item.href} className="group flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-blue-300 hover:shadow-md focus-visible:outline-2 focus-visible:outline-blue-500"><span className="rounded-xl bg-slate-50 p-3 text-blue-500 transition group-hover:bg-blue-50"><Icon size={21} /></span><div className="min-w-0 flex-1"><h3 className="text-sm font-semibold text-slate-800">{latinDigits(item.name)}</h3><p className="mt-1 text-xs leading-6 text-slate-400">{latinDigits(item.description)}</p></div><ArrowLeft size={16} className="mt-3 text-slate-300 group-hover:text-blue-500" /></Link>; })}</div></section>)}
        <SupportCard />
    </div>;
}
