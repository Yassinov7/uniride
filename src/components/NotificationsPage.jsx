'use client';
import { latinDigits } from '@/lib/ui-format.mjs';
import AdminNoticeComposer from './AdminNoticeComposer';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Bell, CheckCheck, RefreshCw, ArrowLeft } from 'lucide-react';
import { useUserStore } from '@/store/userStore';
import { notificationApi } from '@/lib/push-client';
import { safeNotificationHref } from '@/lib/notifications.mjs';
import { useNotifications } from './NotificationsProvider';
import NotificationSettingsButton from './NotificationSettingsButton';
function Inbox({ user }) {
    const { refresh } = useNotifications(); const [page, setPage] = useState(0); const [onlyUnread, setOnlyUnread] = useState(false);
    const [readWarning, setReadWarning] = useState('');
    const [result, setResult] = useState(null); const [loading, setLoading] = useState(true); const [error, setError] = useState(''); const [saving, setSaving] = useState(false);
    const load = useCallback(async () => {
        setLoading(true); setError(''); setReadWarning('');
        try { const data = await notificationApi(null, {}, { page: String(page), unread: onlyUnread ? '1' : '0' }, user.id); if (useUserStore.getState().user?.id === user.id) {
            setResult(data);
            if (!document.hidden && data.unread) {
                try {
                    await notificationApi('read-all', {}, {}, user.id);
                    if (useUserStore.getState().user?.id === user.id) { setResult(previous => previous ? { ...previous, unread: 0, data: previous.data.map(item => ({ ...item, read_at: item.read_at || new Date().toISOString() })) } : previous); void refresh().catch(() => {}); }
                } catch { if (useUserStore.getState().user?.id === user.id) setReadWarning('تم عرض الإشعارات، لكن تعذّر حفظ قراءتها. أعد المحاولة عند عودة الاتصال.'); }
            }
        } }
        catch (e) { setError(e.message); } finally { setLoading(false); }
    }, [page, onlyUnread, user.id, refresh]);
    useEffect(() => { void load(); const visible = () => { if (!document.hidden) void load(); }; document.addEventListener('visibilitychange', visible); window.addEventListener('online', visible); return () => { document.removeEventListener('visibilitychange', visible); window.removeEventListener('online', visible); }; }, [load]);
    const mark = async id => { if (saving) return; setSaving(true); try { await notificationApi(id ? 'read' : 'read-all', id ? { id } : {}, {}, user.id); await Promise.all([load(), refresh()]); } catch (e) { setError(e.message); } finally { setSaving(false); } };
    return <div dir="rtl" className="mx-auto max-w-4xl space-y-5 px-3"><header><p className="text-xs font-semibold text-blue-600">كل تحديثاتك في مكان واحد</p><h1 className="mt-2 text-2xl font-bold text-slate-800">الإشعارات</h1><p className="mt-2 text-sm leading-7 text-slate-500">تفاصيل الحجوزات والرحلات والعودة والمحفظة. موافقة الحجز تسبق توزيع الباص، ومسودة العودة لا تعني اعتماد رحلة.</p></header><NotificationSettingsButton />{user.role === 'admin' && <AdminNoticeComposer />}
        <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm" aria-busy={loading}><div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4"><div className="flex rounded-xl bg-slate-100 p-1">{[[false, 'الكل'], [true, 'غير المقروء']].map(([value, name]) => <button key={name} onClick={() => { setOnlyUnread(value); setPage(0); }} aria-pressed={onlyUnread === value} className={`min-h-10 rounded-lg px-4 text-xs font-semibold ${onlyUnread === value ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-500'}`}>{name}</button>)}</div><div className="flex items-center gap-2"><button onClick={() => void load()} disabled={loading} aria-label="تحديث الإشعارات" className="rounded-xl p-3 text-slate-500 hover:bg-slate-50 disabled:opacity-40"><RefreshCw size={17} className={loading ? 'animate-spin' : ''} /></button><button disabled={saving || !result?.unread} onClick={() => void mark()} className="inline-flex min-h-10 items-center gap-2 rounded-xl px-3 text-xs font-semibold text-blue-700 disabled:opacity-40"><CheckCheck size={16} />قراءة الكل</button></div></div>
            {error && <div role="alert" className="m-4 rounded-2xl bg-red-50 p-4 text-sm leading-7 text-red-700">{error}<button onClick={() => void load()} className="mr-3 underline">إعادة المحاولة</button></div>}
            {readWarning && <p role="alert" className="m-4 rounded-xl bg-amber-50 p-3 text-xs leading-7 text-amber-900">{readWarning}<button onClick={() => void load()} className="mr-2 underline">إعادة المحاولة</button></p>}
            {loading ? <div role="status" aria-label="جاري تحميل الإشعارات" className="space-y-4 p-5">{[1, 2, 3].map(n => <div key={n} className="animate-pulse space-y-3 rounded-2xl bg-slate-50 p-4"><div className="h-4 w-1/3 rounded bg-slate-200" /><div className="h-3 w-full rounded bg-slate-100" /><div className="h-3 w-2/3 rounded bg-slate-100" /></div>)}</div> : !error && !result?.data?.length ? <div role="status" className="px-5 py-14 text-center"><Bell className="mx-auto text-slate-300" size={36} /><h2 className="mt-4 font-bold text-slate-700">{onlyUnread ? 'اطّلعت على كل إشعاراتك' : 'لا توجد إشعارات بعد'}</h2><p className="mt-2 text-sm text-slate-400">ستظهر التحديثات الجديدة هنا عند حدوثها بعد تفعيل النظام.</p></div> : !error && <ul className="divide-y divide-slate-100">{result?.data.map(item => <li key={item.id} className={`p-5 ${item.read_at ? '' : 'bg-blue-50/40'}`}><div className="flex items-start justify-between gap-3"><h2 className="flex items-center gap-2 text-sm font-bold text-slate-800">{!item.read_at && <span className="h-2 w-2 shrink-0 rounded-full bg-blue-500" />}{latinDigits(item.title)}</h2><time dateTime={item.created_at} className="shrink-0 text-[10px] text-slate-400">{new Intl.DateTimeFormat('ar-SY-u-nu-latn', { hour12: true,  day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Damascus' }).format(new Date(item.created_at))}</time></div><p className="mt-3 whitespace-pre-line text-sm leading-8 text-slate-600">{latinDigits(item.body)}</p>{item.superseded_at && <p className="mt-2 text-xs text-amber-700">يوجد تحديث أحدث. راجع الوضع الحالي داخل الصفحة المرتبطة.</p>}<div className="mt-3 flex flex-wrap items-center gap-4"><Link href={safeNotificationHref(item.href, user.role)} onClick={() => { if (!item.read_at) void mark(item.id); }} className="inline-flex min-h-10 items-center gap-2 text-xs font-bold text-blue-700">عرض التفاصيل الحالية<ArrowLeft size={14} /></Link>{!item.read_at && <button disabled={saving} onClick={() => void mark(item.id)} className="min-h-10 text-xs text-slate-500 disabled:opacity-40">تحديد كمقروء</button>}</div></li>)}</ul>}
            {result?.count > 20 && <footer className="flex items-center justify-between border-t border-slate-100 p-4 text-xs text-slate-500"><button disabled={loading || page === 0} onClick={() => setPage(n => n - 1)} className="min-h-10 px-3 disabled:opacity-30">السابق</button><span>صفحة {page + 1} من {Math.ceil(result.count / 20)}</span><button disabled={loading || (page + 1) * 20 >= result.count} onClick={() => setPage(n => n + 1)} className="min-h-10 px-3 disabled:opacity-30">التالي</button></footer>}
        </section></div>;
}
export default function NotificationsPage() { const user = useUserStore(state => state.user); return user ? <Inbox key={user.id} user={user} /> : null; }
