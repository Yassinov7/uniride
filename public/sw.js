/* Push only: deliberately no fetch handler and no authenticated offline cache. */
const latinDigits = value => String(value).replace(/[\u0660-\u0669]/g, c => String(c.charCodeAt(0)-1632)).replace(/[\u06f0-\u06f9]/g, c => String(c.charCodeAt(0)-1776));
const DB = 'uniride-push-v1';
function identity(value) {
    return new Promise((resolve, reject) => {
        const opening = indexedDB.open(DB, 1);
        opening.onupgradeneeded = () => opening.result.createObjectStore('identity');
        opening.onerror = () => reject(new Error('identity unavailable'));
        opening.onsuccess = () => {
            const db = opening.result; const tx = db.transaction('identity', value === undefined ? 'readonly' : 'readwrite');
            const store = tx.objectStore('identity'); const op = value === undefined ? store.get('account') : store.put(value, 'account');
            let result; op.onsuccess = () => { result = op.result; };
            tx.oncomplete = () => { db.close(); resolve(result); }; tx.onerror = () => { db.close(); reject(new Error('identity unavailable')); };
        };
    });
}
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('message', event => {
    if (event.data?.type !== 'UNIRIDE_PUSH_ACCOUNT') return;
    // Only same-origin window clients can set a binding; no access token is stored.
    if (!event.source?.url || new URL(event.source.url).origin !== self.location.origin) return;
    event.waitUntil(identity(event.data.account || null).then(async () => {
        if (!event.data.account) for (const notification of await self.registration.getNotifications()) notification.close();
        event.ports[0]?.postMessage({ saved: true });
    }).catch(() => event.ports[0]?.postMessage({ saved: false })));
});
self.addEventListener('push', event => event.waitUntil((async () => {
    let payload; try { payload = event.data?.json(); } catch { payload = {}; }
    if (!payload) payload = {};
    let account; try { account = await identity(); } catch { account = null; }
    const matched = account?.id && account.id === payload.recipient_id;
    if (payload.expires_at && Date.parse(payload.expires_at) <= Date.now()) {
        await self.registration.showNotification('UniRide', { body: 'لديك تحديث سابق. افتح التطبيق للاطلاع على المعلومات الحالية.', icon: '/android-chrome-192x192.png', tag: 'uniride-expired', data: { href: '/auth-redirect' } }); return;
    }
    const root = account?.role === 'admin' ? '/admin' : account?.role === 'driver' ? '/driver' : '/student';
    let href = `${root}/notifications`;
    try { const url = new URL(payload.href, self.location.origin); if (matched && url.origin === self.location.origin && (url.pathname === root || url.pathname.startsWith(root + '/'))) href = url.pathname + url.search + url.hash; } catch { /* use inbox */ }
    await self.registration.showNotification(matched ? latinDigits(payload.title || 'UniRide') : 'UniRide', {
        body: matched ? latinDigits(payload.body || 'لديك تحديث جديد.') : 'لديك تحديث. افتح التطبيق للتحقق من حسابك وعرض التفاصيل.',
        icon: '/android-chrome-192x192.png?v=20261220', dir: 'rtl', lang: 'ar',
        tag: String(payload.tag || 'uniride'), data: { href: matched ? href : '/auth-redirect', recipient_id: matched ? account.id : null, notification_id: matched ? payload.notification_id : null },
    });
})()));
self.addEventListener('notificationclick', event => {
    event.notification.close();
    event.waitUntil((async () => {
        const account = await identity().catch(() => null);
        const data = event.notification.data || {};
        let href = '/auth-redirect';
        if (account?.id && account.id === data.recipient_id) {
            const root = account.role === 'admin' ? '/admin' : account.role === 'driver' ? '/driver' : '/student';
            const url = new URL(data.href || `${root}/notifications`, self.location.origin);
            if (url.origin === self.location.origin && url.pathname.startsWith(root + '/')) { if (/^[0-9a-f-]{36}$/i.test(data.notification_id || '')) { url.searchParams.set('notice', data.notification_id); url.searchParams.set('notice_owner', account.id); } href = url.pathname + url.search + url.hash; }
        }
        const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        const existing = windows.find(client => new URL(client.url).origin === self.location.origin);
        if (existing) { await existing.navigate(href); await existing.focus(); } else await self.clients.openWindow(href);
    })());
});
