'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Settings, X, BellRing } from 'lucide-react';
import { notificationApi, pushDevice } from '@/lib/push-client';
import PushSettings from './PushSettings';

function SettingsDialog({ onClose }) {
    const ref = useRef(null);
    useEffect(() => {
        const dialog = ref.current; const previous = document.activeElement; const overflow = document.body.style.overflow;
        dialog.showModal(); document.body.style.overflow = 'hidden';
        return () => { dialog.close(); document.body.style.overflow = overflow; if (previous?.isConnected) previous.focus(); };
    }, []);
    return <dialog ref={ref} dir="rtl" aria-labelledby="notification-settings-title" onCancel={event => { event.preventDefault(); onClose(); }} onClick={event => {
        if (event.target !== event.currentTarget) return;
        const box = event.currentTarget.getBoundingClientRect();
        if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) onClose();
    }} className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto rounded-3xl border-0 bg-slate-50 p-0 text-slate-800 shadow-2xl backdrop:bg-slate-950/40">
        <header className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white px-5 py-3"><h2 id="notification-settings-title" className="font-bold">إعدادات الإشعارات</h2><button type="button" autoFocus onClick={onClose} aria-label="إغلاق إعدادات الإشعارات" className="rounded-xl p-3 text-slate-500 hover:bg-slate-100"><X size={20} /></button></header>
        <div className="p-3 sm:p-5"><PushSettings /></div>
    </dialog>;
}

export default function NotificationSettingsButton() {
    const [open, setOpen] = useState(false); const [active, setActive] = useState(null);
    const check = useCallback(async () => {
        if (!window.isSecureContext || !('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window) || Notification.permission !== 'granted') { setActive(false); return; }
        try {
            const registration = await navigator.serviceWorker.getRegistration('/');
            const subscription = await registration?.pushManager?.getSubscription();
            if (!subscription) { setActive(false); return; }
            const result = await notificationApi('status', { device_id: pushDevice() });
            setActive(!!result.active);
        } catch { setActive(null); }
    }, []);
    useEffect(() => { void check(); window.addEventListener('focus', check); window.addEventListener('uniride-push-state', check); return () => { window.removeEventListener('focus', check); window.removeEventListener('uniride-push-state', check); }; }, [check]);
    const close = () => { setOpen(false); void check(); };
    return <><div className="flex flex-wrap items-center justify-between gap-3">
        {active === false ? <p className="flex items-center gap-2 text-xs leading-6 text-slate-500"><BellRing size={16} className="shrink-0 text-blue-500" />إشعارات هذا الجهاز غير مفعّلة. فعّلها لتصلك تحديثات رحلاتك.</p> : <span />}
        <button type="button" onClick={() => setOpen(true)} aria-label="إعدادات الإشعارات" aria-haspopup="dialog" className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-600 hover:border-blue-200 hover:text-blue-700"><Settings size={18} />{active === false ? 'تفعيل الإشعارات' : 'الإعدادات'}</button>
    </div>{open && <SettingsDialog onClose={close} />}</>;
}
