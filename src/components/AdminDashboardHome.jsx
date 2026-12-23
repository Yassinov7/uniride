'use client';

import Link from 'next/link';
import { ArrowLeft, ArrowUpRight, Bell, BookOpen, BusFront, ClipboardCheck, History, Info, MapPin, NotebookPen, Route, Settings2, University, UserRound, UsersRound, Wallet, CarFront, ContactRound, HandCoins } from 'lucide-react';
import { navigation } from '@/lib/navigation.mjs';
import { latinDigits } from '@/lib/ui-format.mjs';
import { useUserStore } from '@/store/userStore';
import SupportCard from '@/components/SupportCard';

const appearance = {
    '/admin/requests': { icon: ClipboardCheck, tone: 'bg-blue-50 text-blue-600' },
    '/admin/manage': { icon: BusFront, tone: 'bg-blue-50 text-blue-600' },
    '/admin/rides/creatego': { icon: ArrowUpRight, tone: 'bg-indigo-50 text-indigo-600' },
    '/admin/rides/createreturn': { icon: Route, tone: 'bg-violet-50 text-violet-600' },
    '/admin/private-requests': { icon: CarFront, tone: 'bg-cyan-50 text-cyan-700' },
    '/admin/users': { icon: UsersRound, tone: 'bg-sky-50 text-sky-600' },
    '/admin/buses': { icon: BusFront, tone: 'bg-blue-50 text-blue-600' },
    '/admin/drivers': { icon: ContactRound, tone: 'bg-indigo-50 text-indigo-600' },
    '/admin/locations': { icon: MapPin, tone: 'bg-rose-50 text-rose-600' },
    '/admin/universities': { icon: University, tone: 'bg-amber-50 text-amber-700' },
    '/admin/wallets': { icon: Wallet, tone: 'bg-emerald-50 text-emerald-700' },
    '/admin/driver-pay': { icon: HandCoins, tone: 'bg-teal-50 text-teal-700' },
    '/admin/wallets/history': { icon: History, tone: 'bg-slate-100 text-slate-600' },
    '/admin/profile': { icon: UserRound, tone: 'bg-slate-100 text-slate-600' },
    '/admin/notes': { icon: NotebookPen, tone: 'bg-amber-50 text-amber-700' },
    '/admin/guide': { icon: BookOpen, tone: 'bg-slate-100 text-slate-600' },
    '/admin/about': { icon: Info, tone: 'bg-slate-100 text-slate-600' },
    '/admin/notifications': { icon: Bell, tone: 'bg-slate-100 text-slate-600' },
    '/admin/settings': { icon: Settings2, tone: 'bg-slate-100 text-slate-600' },
};

function Shortcut({ item, compact = false }) {
    const { icon: Icon, tone } = appearance[item.href] || { icon: Route, tone: 'bg-blue-50 text-blue-600' };
    return <Link href={item.href} className={`group flex min-w-0 items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3 transition-colors hover:border-blue-300 hover:bg-blue-50/40 focus-visible:outline-2 focus-visible:outline-blue-500 ${compact ? 'min-h-14 py-2' : 'min-h-20 py-3'}`}>
        <span className={`flex size-9 shrink-0 items-center justify-center rounded-lg ${tone}`}><Icon aria-hidden="true" size={19} strokeWidth={1.8} /></span>
        <span className="min-w-0 flex-1"><span className="block text-xs font-semibold leading-5 text-slate-800 sm:text-[13px]">{latinDigits(item.name)}</span>{!compact && <span className="mt-0.5 hidden text-[11px] leading-5 text-slate-500 sm:block">{latinDigits(item.description)}</span>}</span>
        <ArrowLeft aria-hidden="true" size={14} className="hidden shrink-0 text-slate-300 group-hover:text-blue-600 sm:block" />
    </Link>;
}

function ShortcutSection({ id, title, caption, items, className = '', compact = false, columns = 'grid-cols-2' }) {
    return <section aria-labelledby={id} className={`min-w-0 ${className}`}>
        <div className="mb-2 flex flex-wrap items-baseline gap-x-3 gap-y-1"><h2 id={id} className="text-[13px] font-bold text-slate-800">{title}</h2>{caption && <p className="text-[11px] text-slate-500">{caption}</p>}</div>
        <div className={`grid gap-2 ${columns}`}>{items.map(item => <Shortcut key={item.href} item={item} compact={compact} />)}</div>
    </section>;
}

export default function AdminDashboardHome() {
    const user = useUserStore(state => state.user);
    const links = navigation.admin.filter(item => item.href !== '/admin');
    const trips = links.filter(item => ['الرحلات', 'الطلبات'].includes(item.group));
    const data = links.filter(item => item.group === 'البيانات');
    const finance = links.filter(item => item.group === 'المالية');
    const account = links.filter(item => ['مساحتك', 'الإعدادات'].includes(item.group));
    const help = links.filter(item => item.group === 'المساعدة');

    return <div className="flex min-h-[calc(100dvh-11rem)] flex-col gap-5">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div className="min-w-0"><p className="text-xs text-slate-500">أهلًا، {latinDigits(user?.full_name || 'بك')}</p><h1 className="mt-1 text-lg font-bold text-slate-900">لوحة المسؤول</h1><p className="mt-1 text-xs leading-5 text-slate-500">رحلاتك وطلباتك وأدوات الإدارة، في مكان واحد.</p></div>
            <Link href="/admin/manage" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-blue-600 px-3 text-xs font-semibold text-white transition-colors hover:bg-blue-700"><BusFront aria-hidden="true" size={17} />إدارة الرحلات<ArrowLeft aria-hidden="true" size={14} /></Link>
        </header>

        <ShortcutSection id="admin-trips" title="الرحلات والطلبات" caption="أدوات العمل اليومي" items={trips} columns="grid-cols-2 lg:grid-cols-3 xl:grid-cols-5" />

        <div className="grid items-start gap-5 xl:grid-cols-5">
            <ShortcutSection id="admin-data" title="البيانات" items={data} columns="grid-cols-2 lg:grid-cols-3" className="xl:col-span-3" />
            <ShortcutSection id="admin-finance" title="المالية" items={finance} className="xl:col-span-2" />
        </div>

        <div className="grid items-start gap-5 lg:grid-cols-2">
            <ShortcutSection id="admin-account" title="مساحتك والإعدادات" items={account} compact />
            <ShortcutSection id="admin-help" title="المساعدة" items={help} compact />
        </div>

        <div className="mt-auto pt-1"><SupportCard compact /></div>
    </div>;
}
