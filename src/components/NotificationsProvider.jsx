'use client';
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useUserStore } from '@/store/userStore';
import { bindPushAccount, notificationApi, pushDevice, pushRegistration } from '@/lib/push-client';
const Context = createContext(null);
export const useNotifications = () => useContext(Context);
export default function NotificationsProvider({ children }) {
    const user = useUserStore(state => state.user); const [summary, setSummary] = useState(null);
    const id = user?.id; const role = user?.role;
    const refresh = useCallback(async () => {
        if (!id) return;
        const result = await notificationApi(null, {}, { summary: '1' });
        if (useUserStore.getState().user?.id === id) setSummary({ ...result, account: id });
        return result;
    }, [id]);
    useEffect(() => {
        let disposed = false;
        const update = () => { if (!document.hidden) void refresh().catch(() => {}); };
        update(); const timer = setInterval(update, 60000); document.addEventListener('visibilitychange', update);
        if (id && 'serviceWorker' in navigator && 'PushManager' in window && window.isSecureContext) void (async () => {
            await pushRegistration(); if (disposed) return;
            await bindPushAccount(null);
            if (disposed || !('Notification' in window) || Notification.permission !== 'granted') return;
            const result = await notificationApi('status', { device_id: pushDevice() });
            if (!disposed && result.active && useUserStore.getState().user?.id === id) await bindPushAccount({ id, role });
        })().catch(() => {});
        return () => { disposed = true; clearInterval(timer); document.removeEventListener('visibilitychange', update); };
    }, [id, role, refresh]);
    return <Context.Provider value={{ summary: summary?.account === id ? summary : null, refresh }}>{children}</Context.Provider>;
}
