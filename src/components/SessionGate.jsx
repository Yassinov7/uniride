'use client';
import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import Link from 'next/link';
import { BusFront, LoaderCircle, RefreshCw, ShieldAlert, LogOut } from 'lucide-react';
import { useUserStore } from '@/store/userStore';
import { roleHome, sessionDestination } from '@/lib/session.mjs';
import useLogout from '@/hooks/useLogout';

export function SessionScreen({ redirecting = false }) {
    const { status, sessionError, retrySession } = useUserStore();
    const logout = useLogout();
    const failed = status === 'error' || status === 'forbidden';
    return <div className="flex min-h-[100dvh] items-center justify-center bg-slate-50 p-5" dir="rtl"><div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <div className={`mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl ${failed ? 'bg-amber-50 text-amber-600' : 'bg-blue-50 text-blue-600'}`}>{failed ? <ShieldAlert size={30} /> : <BusFront size={30} />}</div>
        <p className="mb-3 text-sm font-bold tracking-wide text-blue-600">UniRide</p><h1 className="text-lg font-bold text-slate-900">{failed ? 'تعذّر فتح حسابك حاليًا' : redirecting ? 'حسابك جاهز، لحظات ونكمل' : 'نجهّز لك الطريق'}</h1>
        <p role={failed ? 'alert' : 'status'} className="mt-3 text-sm leading-7 text-slate-500">{failed ? sessionError : 'نتحقق من الجلسة ونفتح المساحة المناسبة لحسابك.'}</p>
        {failed ? <div className="mt-6 space-y-2"><button type="button" onClick={retrySession} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 text-sm font-semibold text-white"><RefreshCw size={16} />إعادة المحاولة</button><button type="button" onClick={logout} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl text-sm text-slate-500"><LogOut size={16} />تسجيل الخروج</button><Link href="/" className="block py-2 text-xs text-slate-400">العودة للبداية</Link></div> : <LoaderCircle aria-hidden="true" size={22} className="mx-auto mt-6 text-blue-500 motion-safe:animate-spin" />}
    </div></div>;
}

export default function SessionGate({ role, children }) {
    const { user, status } = useUserStore();
    const router = useRouter();
    const pathname = usePathname();
    useEffect(() => {
        if (status === 'anonymous') router.replace('/login?next=' + encodeURIComponent(window.location.pathname + window.location.search + window.location.hash));
        else if (status === 'ready' && user?.role !== role) router.replace(roleHome(user?.role));
    }, [status, user?.role, role, router, pathname]);
    if (status !== 'ready' || user?.role !== role) return <SessionScreen />;
    return children;
}

export function SessionRedirect() {
    const { user, status } = useUserStore();
    const router = useRouter();
    useEffect(() => {
        if (status === 'anonymous') router.replace('/login');
        else if (status === 'ready') router.replace(sessionDestination(user.role, new URLSearchParams(window.location.search).get('next')));
    }, [status, user, router]);
    return <SessionScreen redirecting={status === 'ready'} />;
}
