'use client';
import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { X, LogOut, LayoutDashboard, BusFront, Route, Users, MapPin, University, Wallet, History, CreditCard, Info, CircleHelp, ClipboardList } from 'lucide-react';
import { Bell, Settings } from 'lucide-react';
import NotificationsProvider from './NotificationsProvider';
import BirthdayCard from '@/components/BirthdayCard';
import CommonHeader from '@/components/CommonHeader';
import WaslaBranding from '@/components/WaslaBranding';
import SidebarLink from '@/components/SidebarLink';
import useLogout from '@/hooks/useLogout';
import { activeNavigation, navigation } from '@/lib/navigation.mjs';

const icons = { settings: Settings, notifications: Bell, info: Info, help: CircleHelp, payment: CreditCard, home: LayoutDashboard, bus: BusFront, create: Route, users: Users, location: MapPin, university: University, wallet: Wallet, history: History, requests: ClipboardList };

function Drawer({ children, onClose }) {
    const ref = useRef(null);
    useEffect(() => {
        const node = ref.current;
        const previousFocus = document.activeElement;
        const previous = document.body.style.overflow;
        document.body.style.overflow = 'hidden'; node.showModal();
        const query = window.matchMedia('(min-width: 768px)');
        const resize = () => { if (query.matches) onClose(); };
        query.addEventListener('change', resize);
        return () => { node.close(); document.body.style.overflow = previous; query.removeEventListener('change', resize); if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus(); };
    }, [onClose]);
    return <dialog ref={ref} id="app-mobile-menu" aria-labelledby="menu-title" onCancel={event => { event.preventDefault(); onClose(); }} onClick={event => { if (event.target === event.currentTarget) { const bounds = event.currentTarget.getBoundingClientRect(); if (event.clientX < bounds.left || event.clientX > bounds.right) onClose(); } }} className="fixed inset-y-0 right-0 m-0 mr-0 ml-auto h-dvh max-h-none w-80 max-w-[88vw] border-0 bg-white p-0 text-slate-800 shadow-2xl backdrop:bg-slate-950/40 backdrop:backdrop-blur-sm" dir="rtl"><div className="flex h-full flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"><div className="flex items-center justify-between border-b border-slate-100 px-4 py-4"><h2 id="menu-title" className="font-bold">القائمة</h2><button type="button" onClick={onClose} aria-label="إغلاق القائمة" className="rounded-xl p-3 text-slate-400 hover:bg-slate-50"><X size={20} /></button></div>{children}</div></dialog>;
}

export default function AppShell({ role, children }) { return <NotificationsProvider><Shell role={role}>{children}</Shell>{role === 'student' && <BirthdayCard/>}</NotificationsProvider>; }
function Shell({ role, children }) {
    const [open, setOpen] = useState(false);
    const pathname = usePathname();
    const compactHome = role === 'admin' && ['/admin', '/admin/manage', '/admin/requests', '/admin/rides/creatego', '/admin/rides/createreturn', '/admin/users', '/admin/buses', '/admin/drivers'].includes(pathname);
    const logout = useLogout();
    const current = activeNavigation(role, pathname);
    const close = useRef(() => setOpen(false)).current;
    useEffect(() => { setOpen(false); }, [pathname]);
    const menu = <><nav aria-label={role === 'admin' ? 'التنقل في الإدارة' : role === 'driver' ? 'التنقل في حساب السائق' : 'التنقل في حساب الطالب'} className="min-h-0 flex-1 space-y-5 overflow-y-auto p-3">
        {[...new Set(navigation[role].map(item => item.group))].map(group => <div key={group}><p className="mb-2 px-3 text-[11px] font-semibold text-slate-400">{group}</p><div className="space-y-1">{navigation[role].filter(item => item.group === group).map(item => { const Icon = icons[item.icon]; return <SidebarLink key={item.href} href={item.href} icon={<Icon size={18} />} label={item.name} active={current?.href === item.href} closeDrawer={close} />; })}</div></div>)}
    </nav><div className="shrink-0 border-t border-slate-100 p-3"><button type="button" onClick={() => { close(); void logout(); }} className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-medium text-red-500 hover:bg-red-50"><LogOut size={18} />تسجيل الخروج</button></div></>;
    return <div className="min-h-dvh bg-slate-50" dir="rtl"><a href="#app-content" className="sr-only z-50 rounded-lg bg-white p-3 focus:not-sr-only focus:fixed focus:right-4 focus:top-4">تجاوز إلى المحتوى</a><CommonHeader onMenuClick={() => setOpen(true)} menuOpen={open} title={current?.name || 'UniRide'} /><div className="mx-auto flex max-w-[100rem] items-start"><aside className="sticky top-[calc(4.5rem+env(safe-area-inset-top))] hidden h-[calc(100dvh-4.5rem-env(safe-area-inset-top))] w-60 shrink-0 flex-col border-l border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] md:flex">{menu}</aside><main id="app-content" tabIndex={-1} className={`min-w-0 flex-1 outline-none ${compactHome ? 'px-3 py-4 sm:px-5' : 'px-1 py-4 sm:px-4 sm:py-6'}`}>{children}<footer className={`mx-auto flex max-w-6xl justify-center border-t border-slate-200 px-4 ${compactHome ? 'mt-4 py-3' : 'py-6'}`}><WaslaBranding compact href={role === 'driver' ? '/about' : `/${role}/about`} /></footer></main></div>{open && <Drawer onClose={close}>{menu}</Drawer>}</div>;
}
