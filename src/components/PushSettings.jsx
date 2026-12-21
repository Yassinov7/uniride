'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import toast from 'react-hot-toast';
import { BellRing, BellOff, ShieldCheck, LoaderCircle } from 'lucide-react';
import { useUserStore } from '@/store/userStore';
import { usePWAInstall } from './PWAInstallProvider';
import { useNotifications } from './NotificationsProvider';
import { applicationKey, bindPushAccount, disableDevicePush, notificationApi, pushDevice, pushRegistration } from '@/lib/push-client';
export default function PushSettings() {
    const user = useUserStore(state => state.user); const { summary, refresh } = useNotifications(); const pwa = usePWAInstall();
    const [supported, setSupported] = useState(null); const [ios, setIos] = useState(false); const [permission, setPermission] = useState('default');
    const [active, setActive] = useState(false); const [detailed, setDetailed] = useState(true); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
    const id = user?.id;
    const lock = useRef(false);
    useEffect(() => {
        let disposed = false;
        const available = window.isSecureContext && 'Notification' in window && 'PushManager' in window && 'serviceWorker' in navigator;
        setSupported(available); setIos(/iPad|iPhone|iPod/.test(navigator.userAgent) || navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
        const update = async () => {
            if ('Notification' in window) setPermission(Notification.permission);
            if (!available) return;
            try {
                const state = await notificationApi('status', { device_id: pushDevice() });
                const registration = await navigator.serviceWorker.getRegistration('/'); const subscription = await registration?.pushManager.getSubscription();
                if (!disposed) { setActive(state.active && !!subscription && Notification.permission === 'granted'); setDetailed(state.detailed); }
            } catch (e) { if (!disposed) setError(e.message); }
        };
        void update(); window.addEventListener('focus', update); window.addEventListener('uniride-push-state', update);
        return () => { disposed = true; window.removeEventListener('focus', update); window.removeEventListener('uniride-push-state', update); };
    }, [id]);
    const current = () => useUserStore.getState().user?.id === id;
    const act = async task => { if (lock.current) return; lock.current = true; setBusy(true); setError(''); try { await task(); } catch (e) { if (current()) setError(e.name === 'NotAllowedError' ? 'لم يسمح النظام بتفعيل الإشعارات. راجع إذن الإشعارات وافتح النسخة المثبتة على iPhone.' : /[\u0600-\u06ff]/.test(e.message || '') ? e.message : 'تعذّر تحديث إشعارات هذا الجهاز. تحقق من الإذن والاتصال ثم أعد المحاولة.'); } finally { lock.current = false; if (current()) setBusy(false); } };
    const enable = () => {
        if (lock.current || !summary?.pushConfigured || !supported) return;
        // Request directly from the click; especially important for iOS.
        const permissionRequest = Notification.requestPermission();
        void act(async () => {
            const allowed = await permissionRequest; if (!current()) return; setPermission(allowed);
            if (allowed !== 'granted') { setError(allowed === 'denied' ? 'الإشعارات محظورة. اسمح بها من إعدادات المتصفح أو التطبيق ثم ارجع إلى هنا.' : 'لم يتم منح الإذن. يمكنك تفعيل الإشعارات لاحقًا.'); return; }
            const registration = await pushRegistration();
            let subscription = await registration.pushManager.getSubscription();
            // Replace any stale subscription before assigning this device.
            if (subscription) { await subscription.unsubscribe(); subscription = null; }
            subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: applicationKey(summary.publicKey) });
            if (!current()) { await subscription.unsubscribe(); return; }
            try {
                await notificationApi('subscribe', { device_id: pushDevice(), endpoint: subscription.endpoint, keys: subscription.toJSON().keys, detailed });
                if (!current()) { await subscription.unsubscribe(); return; }
                await bindPushAccount({ id, role: user.role }); setActive(true); toast.success('تم تفعيل إشعارات هذا الجهاز.');
            } catch (e) { await subscription.unsubscribe().catch(() => {}); throw e; }
        });
    };
    return <section className="rounded-3xl border border-blue-100 bg-white p-5 shadow-sm" aria-labelledby="push-title"><div className="flex items-start gap-3"><span className="rounded-2xl bg-blue-50 p-3 text-blue-600"><BellRing size={23} /></span><div><h2 id="push-title" className="font-bold text-slate-800">إشعارات على جهازك</h2><p className="mt-2 text-sm leading-7 text-slate-500">تابع الموافقة على حجزك، توزيع الباص، تغييرات المواعيد والعودة والحركات المالية، حتى عندما لا تكون صفحة التطبيق مفتوحة.</p></div></div>
        <div className="mt-4 rounded-2xl bg-slate-50 p-4 text-xs leading-7 text-slate-600"><ol className="list-inside list-decimal space-y-1"><li>على iPhone: ثبّت التطبيق على الشاشة الرئيسية وافتحه من أيقونته أولًا.</li><li>اضغط «تفعيل الإشعارات» ثم اختر «سماح» في رسالة النظام.</li><li>اضغط «إرسال إشعار تجريبي» للتأكد من الاستقبال.</li></ol><Link href={`/${user.role}/install`} className="mt-2 inline-flex min-h-10 items-center font-bold text-blue-700">عرض خطوات تثبيت التطبيق ←</Link><p>قد يختصر هاتفك النص أو يؤخر التنبيه بسبب الشبكة أو إعدادات التركيز. التفاصيل الكاملة محفوظة هنا. جميع المواعيد بتوقيت دمشق.</p></div>
        {supported === false && <p role="status" className="mt-4 text-sm leading-7 text-amber-700">الإشعارات غير متاحة في هذا المتصفح أو طريقة الفتح الحالية. جرّب متصفحًا مدعومًا، وعلى iPhone افتح النسخة المثبتة على الشاشة الرئيسية مع iOS 16.4 أو أحدث.</p>}
        {ios && !pwa?.standalone && <p className="mt-3 text-sm text-amber-700">لتفعيل إشعارات iPhone، افتح التطبيق من أيقونته على الشاشة الرئيسية.</p>}
        {summary && !summary.pushConfigured && <p role="status" className="mt-4 text-sm text-amber-700">مركز الإشعارات جاهز؛ إرسال إشعارات الجهاز ينتظر إكمال إعداد الخادم.</p>}
        {permission === 'denied' && <p className="mt-3 text-sm leading-7 text-amber-700">الإذن محظور حاليًا. افتح إعدادات إشعارات UniRide أو إعدادات الموقع في المتصفح واسمح بالإشعارات، ثم ارجع إلى هذه الصفحة.</p>}
        <div className="mt-4 flex flex-wrap items-center gap-3">{active ? <><span className="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700"><ShieldCheck size={16} />مفعّلة على هذا الجهاز</span><button disabled={busy || !summary?.pushConfigured} onClick={() => void act(async () => { await notificationApi('test', { device_id: pushDevice() }); if (current()) { toast.success('تم وضع الإشعار التجريبي في طابور الإرسال.'); await refresh(); } })} className="min-h-11 rounded-xl bg-blue-600 px-4 text-sm font-bold text-white disabled:opacity-40">إرسال إشعار تجريبي</button><button disabled={busy} onClick={() => void act(async () => { await disableDevicePush(); if (current()) { setActive(false); toast.success('تم إيقاف إشعارات هذا الجهاز.'); } })} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 px-4 text-sm text-slate-600 disabled:opacity-40"><BellOff size={16} />إيقاف على هذا الجهاز</button></> : <button disabled={busy || !supported || !summary?.pushConfigured || permission === 'denied' || ios && !pwa?.standalone} onClick={enable} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-blue-600 px-5 text-sm font-bold text-white disabled:opacity-40">{busy && <LoaderCircle size={16} className="animate-spin" />}تفعيل الإشعارات</button>}</div>
        <label className="mt-5 flex cursor-pointer items-start gap-3 text-sm leading-7 text-slate-600"><input type="checkbox" checked={detailed} disabled={busy} className="mt-2 h-4 w-4" onChange={event => { const next = event.target.checked; if (!active) setDetailed(next); else void act(async () => { await notificationApi('privacy', { device_id: pushDevice(), detailed: next }); if (current()) setDetailed(next); }); }} /><span>إظهار التفاصيل في إشعار الجهاز<span className="block text-xs text-slate-400">يتضمن اسم الباص والمواعيد، وقد يتضمن مبلغ الحركة المالية. ألغِ الخيار لإظهار تنبيه عام فقط على شاشة القفل.</span></span></label>
        {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm leading-7 text-red-700">{error}</p>}
    </section>;
}
