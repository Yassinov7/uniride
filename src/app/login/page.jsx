'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { BusFront, Mail, LockKeyhole, Eye, EyeOff, LoaderCircle, ArrowLeft, AlertCircle } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useUserStore } from '@/store/userStore';
import { loginError, sessionDestination } from '@/lib/session.mjs';
import { SessionScreen } from '@/components/SessionGate';
import SupportCard from '@/components/SupportCard';
import toast from 'react-hot-toast';

export default function Login() {
    const { status, user, sessionError, retrySession } = useUserStore();
    const router = useRouter();
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const busy = useRef(false);
    const entered = useRef(false);
    useEffect(() => {
        if (status === 'ready' && user) {
            if (entered.current) { toast.success('أهلًا بك، تم تسجيل الدخول', { id: 'login-success' }); entered.current = false; }
            router.replace(sessionDestination(user.role, new URLSearchParams(window.location.search).get('next')));
        }
    }, [status, user, router]);
    const login = async event => {
        event.preventDefault();
        if (busy.current) return;
        busy.current = true; setLoading(true); setError('');
        try {
            entered.current = true;
            const { error: failure } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
            if (failure) throw failure;
            // The root session coordinator performs role verification and routing.
        } catch (failure) { entered.current = false; setError(loginError(failure)); }
        finally { busy.current = false; setLoading(false); }
    };
    if (status === 'checking' || status === 'ready') return <SessionScreen redirecting={status === 'ready'} />;
    return <main className="flex min-h-dvh items-center justify-center bg-gradient-to-br from-blue-50 via-slate-50 to-white px-4 py-10" dir="rtl"><div className="w-full max-w-md space-y-4">
        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8"><Link href="/" className="mb-7 inline-flex items-center gap-2 text-sm text-slate-400 hover:text-blue-600">العودة للبداية<ArrowLeft size={15} /></Link><div className="mb-6"><div className="mb-4 inline-flex rounded-2xl bg-blue-600 p-3 text-white"><BusFront size={28} /></div><p className="text-sm font-bold text-blue-600">UniRide</p><h1 className="mt-2 text-2xl font-bold text-slate-900">أهلًا بعودتك</h1><p className="mt-2 text-sm leading-7 text-slate-500">سجّل الدخول لمتابعة الرحلات وحسابك.</p></div>
            {(status === 'error' || status === 'forbidden') && <div role="alert" className="mb-5 rounded-xl bg-amber-50 p-4 text-sm leading-6 text-amber-800">{sessionError}<button type="button" onClick={retrySession} className="mt-2 block min-h-9 font-semibold underline">إعادة التحقق من الجلسة الحالية</button></div>}
            <form onSubmit={login} className="space-y-4"><fieldset disabled={loading} className="space-y-4 disabled:opacity-70"><div><label htmlFor="login-email" className="mb-2 block text-sm font-medium text-slate-700">البريد الإلكتروني</label><div className="relative"><Mail size={18} className="pointer-events-none absolute right-3 top-3.5 text-slate-400" /><input id="login-email" type="email" inputMode="email" autoComplete="username" autoCapitalize="none" spellCheck={false} required value={email} onChange={event => setEmail(event.target.value)} placeholder="name@example.com" dir="ltr" className="min-h-12 w-full rounded-xl border border-slate-200 py-3 pl-3 pr-10 text-left text-sm outline-none focus:ring-2 focus:ring-blue-500" /></div></div><div><label htmlFor="login-password" className="mb-2 block text-sm font-medium text-slate-700">كلمة المرور</label><div className="relative"><LockKeyhole size={18} className="pointer-events-none absolute right-3 top-3.5 text-slate-400" /><input id="login-password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" required value={password} onChange={event => setPassword(event.target.value)} dir="ltr" className="min-h-12 w-full rounded-xl border border-slate-200 px-11 py-3 text-sm outline-none focus:ring-2 focus:ring-blue-500" /><button type="button" aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'} aria-pressed={showPassword} onClick={() => setShowPassword(value => !value)} className="absolute left-0 top-0 rounded-xl p-3.5 text-slate-400 hover:text-slate-700">{showPassword ? <EyeOff size={18} /> : <Eye size={18} />}</button></div></div>
            {error && <p role="alert" className="flex items-start gap-2 rounded-xl bg-red-50 p-3 text-sm leading-6 text-red-700"><AlertCircle size={18} className="mt-1 shrink-0" />{error}</p>}
            <button type="submit" className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700">{loading && <LoaderCircle size={18} className="motion-safe:animate-spin" />}{loading ? 'جارٍ تسجيل الدخول…' : 'تسجيل الدخول'}</button></fieldset></form><p className="mt-5 text-center text-xs leading-6 text-slate-400">نسيت كلمة المرور؟ تواصل مع الإدارة لمساعدتك.</p>
        </div><Link href="/install" className="flex min-h-12 items-center justify-center rounded-xl border border-blue-100 bg-white px-4 text-sm font-semibold text-blue-700">تثبيت UniRide على هاتفك</Link><div className="flex items-center justify-center gap-6 text-xs text-slate-500"><Link href="/about" className="min-h-11 py-3">عن التطبيق</Link><Link href="/guide" className="min-h-11 py-3">دليل الاستخدام</Link></div><SupportCard />
    </div></main>;
}
