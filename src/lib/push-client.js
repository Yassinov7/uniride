import { supabase } from './supabase';
import { fetchApi } from './api-response.mjs';
export async function notificationApi(action, payload = {}, params = {}, expectedUserId) {
    const { data } = await supabase.auth.getSession(); const session = data.session;
    if (!session) throw new Error('يرجى تسجيل الدخول.');
    if (expectedUserId && session.user.id !== expectedUserId) throw new Error('تغيّر الحساب. أعد فتح الإشعارات.');
    const result = await fetchApi(`/api/notifications${action ? '' : `?${new URLSearchParams(params)}`}`, {
        method: action ? 'POST' : 'GET', cache: 'no-store',
        headers: { Authorization: `Bearer ${session.access_token}`, ...(action ? { 'Content-Type': 'application/json' } : {}) },
        ...(action ? { body: JSON.stringify({ action, payload }) } : {}),
    });
    if ((await supabase.auth.getSession()).data.session?.user.id !== session.user.id) throw new Error('تغيّر الحساب. أعد فتح الإشعارات.');
    return result;
}
export function pushDevice() {
    let id = localStorage.getItem('uniride-push-device');
    if (!id) { id = crypto.randomUUID(); localStorage.setItem('uniride-push-device', id); } return id;
}
export async function pushRegistration() {
    const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' });
    if (!registration.active) await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('تعذّر تجهيز الإشعارات. أعد المحاولة.')), 12000);
        const worker = registration.installing || registration.waiting;
        if (!worker) { clearTimeout(timer); reject(new Error('تعذّر تجهيز الإشعارات.')); return; }
        const changed = () => { if (worker.state === 'activated') { clearTimeout(timer); worker.removeEventListener('statechange', changed); resolve(); } };
        worker.addEventListener('statechange', changed); changed();
    });
    return registration;
}
let binding = Promise.resolve();
export function bindPushAccount(account) {
    binding = binding.catch(() => {}).then(() => saveBinding(account));
    return binding;
}
async function saveBinding(account) {
    const registration = await navigator.serviceWorker.getRegistration('/');
    if (!registration?.active) return;
    await new Promise((resolve, reject) => {
        const channel = new MessageChannel(); const timer = setTimeout(() => reject(new Error('تعذّر تحديث حساب الإشعارات.')), 5000);
        channel.port1.onmessage = event => { clearTimeout(timer); channel.port1.close(); if (event.data.saved) resolve(); else reject(new Error('تعذّر حفظ إعداد الإشعارات.')); };
        registration.active.postMessage({ type: 'UNIRIDE_PUSH_ACCOUNT', account }, [channel.port2]);
    });
}
export async function disableDevicePush() {
    if (!('serviceWorker' in navigator)) return;
    // Remove local identity FIRST, even if server/network is unavailable.
    let failure;
    try { await bindPushAccount(null); } catch (error) { failure = error; }
    const registration = await navigator.serviceWorker.getRegistration('/');
    const subscription = await registration?.pushManager?.getSubscription();
    try { if (subscription && !await subscription.unsubscribe()) failure = new Error('تعذّر إيقاف اشتراك الجهاز. حاول مجددًا.'); } catch (error) { failure = error; }
    const device = localStorage.getItem('uniride-push-device');
    if (device) await notificationApi('unsubscribe', { device_id: device });
    if (failure) throw failure;
}
export async function pauseDevicePush() {
    if (!('serviceWorker' in navigator)) return;
    await bindPushAccount(null);
    const device = localStorage.getItem('uniride-push-device');
    if (device) await notificationApi('unsubscribe', { device_id: device });
    // Keep browser permission/subscription; an authenticated device proof rebinds
    // it on next login. Manual Disable still unsubscribes through disableDevicePush.
}
export function applicationKey(value) {
    const raw = atob(value.replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(raw, char => char.charCodeAt(0));
}
