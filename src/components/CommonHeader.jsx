'use client';
import { latinDigits } from '@/lib/ui-format.mjs';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import NotificationBell from './NotificationBell';
import { usePWAInstall } from './PWAInstallProvider';
import { Menu } from 'lucide-react';
import { useUserStore } from '@/store/userStore';
import { roleHome } from '@/lib/session.mjs';

export default function CommonHeader({ onMenuClick, menuOpen, title }) {
    const installation = usePWAInstall();
    const [installChecked, setInstallChecked] = useState(false);
    useEffect(() => { setInstallChecked(true); }, []);
    const user = useUserStore(state => state.user);
    const [today, setToday] = useState('');
    useEffect(() => {
        const update = () => setToday(new Intl.DateTimeFormat('ar-SY-u-nu-latn', { timeZone: 'Asia/Damascus', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date()));
        update(); const timer = setInterval(update, 60000);
        return () => clearInterval(timer);
    }, []);
    return <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 pt-[env(safe-area-inset-top)] backdrop-blur" dir="rtl"><div className="mx-auto flex min-h-18 max-w-[100rem] items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-3"><button type="button" onClick={onMenuClick} aria-label="فتح قائمة التنقل" aria-expanded={menuOpen} aria-controls="app-mobile-menu" className="rounded-xl border border-slate-200 p-3 text-slate-600 hover:bg-slate-50 md:hidden"><Menu size={20} /></button><Link href={roleHome(user?.role)} className="flex shrink-0 items-center gap-2"><Image src="/android-chrome-192x192.png?v=20261220" alt="" width={38} height={38} className="rounded-xl" /><span className="hidden text-xl font-bold tracking-tight text-blue-700 sm:inline">UniRide</span></Link><span className="hidden h-7 w-px bg-slate-200 sm:block" /><span className="truncate text-sm font-semibold text-slate-700">{title}</span></div>
        <div className="flex shrink-0 items-center gap-3">{user && ['admin', 'student', 'driver'].includes(user.role) && <NotificationBell role={user.role} />}{installChecked && !installation?.installed && !installation?.standalone && (<Link href={user?.role === 'admin' ? '/admin/install' : user?.role === 'student' ? '/student/install' : '/install'} aria-label="تثبيت التطبيق" className="flex min-h-11 items-center rounded-xl bg-blue-50 px-3 text-xs font-semibold text-blue-700 hover:bg-blue-100">تثبيت</Link>)}<span className="hidden text-xs text-slate-400 lg:block">{today}</span><div className="hidden text-left sm:block"><p className="max-w-40 truncate text-xs font-semibold text-slate-700">{latinDigits(user?.full_name || 'مرحبًا بك')}</p><p className="mt-1 text-[11px] text-slate-400">{user?.role === 'admin' ? 'مساحة الإدارة' : user?.role === 'driver' ? 'مساحة السائق' : 'مساحة الطالب'}</p></div><div aria-hidden="true" className="flex h-9 w-9 items-center justify-center rounded-full bg-blue-50 text-sm font-bold text-blue-600">{user?.full_name?.trim().charAt(0) || 'U'}</div></div>
    </div></header>;
}
