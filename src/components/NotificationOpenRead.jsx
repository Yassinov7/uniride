'use client';
import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import { notificationApi } from '@/lib/push-client';
export default function NotificationOpenRead({ userId, refresh }) {
    const pathname = usePathname();
    useEffect(() => {
        if (!userId) return;
        let stopped = false, busy = false;
        const mark = async () => {
            if (document.hidden || busy || stopped) return;
            const url = new URL(window.location.href), id = url.searchParams.get('notice'), owner = url.searchParams.get('notice_owner');
            if (!id) return;
            const clear = () => { const current = new URL(window.location.href); if (current.searchParams.get('notice') !== id || current.searchParams.get('notice_owner') !== owner) return; current.searchParams.delete('notice'); current.searchParams.delete('notice_owner'); window.history.replaceState(window.history.state, '', current.pathname + current.search + current.hash); };
            if (owner !== userId || !/^[0-9a-f-]{36}$/i.test(id)) { clear(); return; }
            busy = true;
            try { await notificationApi('read', { id }, {}, userId); if (!stopped) { clear(); void refresh().catch(() => {}); } } catch { /* Retry after reconnect/resume; never mark another account's notice. */ }
            finally { busy = false; }
        };
        void mark(); const timer = setInterval(mark, 30000); window.addEventListener('online', mark); document.addEventListener('visibilitychange', mark);
        return () => { stopped = true; clearInterval(timer); window.removeEventListener('online', mark); document.removeEventListener('visibilitychange', mark); };
    }, [userId, refresh, pathname]);
    return null;
}
