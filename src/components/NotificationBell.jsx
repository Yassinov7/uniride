'use client';
import Link from 'next/link';
import { Bell } from 'lucide-react';
import { useNotifications } from './NotificationsProvider';
export default function NotificationBell({ role }) {
    const state = useNotifications(); const count = state?.summary?.unread || 0;
    return <Link href={`/${role}/notifications`} aria-label={`الإشعارات${count ? `، ${count} غير مقروءة` : ''}`} className="relative flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-blue-50 hover:text-blue-700"><Bell size={20} />{count > 0 && <span aria-hidden="true" className="absolute -right-1 -top-1 min-w-5 rounded-full bg-red-500 px-1 text-center text-[10px] leading-5 text-white">{count > 99 ? '99+' : count}</span>}</Link>;
}
