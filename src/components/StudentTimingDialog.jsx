'use client';
import TimePicker from '@/components/ui/TimePicker';

import { useEffect, useRef, useState } from 'react';
import { Clock3, X, RefreshCw } from 'lucide-react';
import toast from 'react-hot-toast';
import { apiData } from '@/lib/api';
import { mutate } from '@/lib/mutations';
import { initialRequestTimings, requestTimingsError } from '@/lib/student-request.mjs';

const label = date => new Intl.DateTimeFormat('ar-SY-u-nu-latn', { timeZone: 'Asia/Damascus', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(`${date}T12:00:00+03:00`));

export default function StudentTimingDialog({ group, onClose, onSaved }) {
    const dialog = useRef(null);
    const busy = useRef(false);
    const alive = useRef(false);
    const notice = useRef(null);
    const [revision, setRevision] = useState(0);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const [records, setRecords] = useState([]);
    useEffect(() => {
        const node = dialog.current;
        const previous = document.activeElement;
        const overflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        node.showModal(); alive.current = true;
        return () => { alive.current = false; node.close(); document.body.style.overflow = overflow; if (notice.current) toast.dismiss(notice.current); if (previous instanceof HTMLElement && previous.isConnected) previous.focus(); };
    }, []);
    useEffect(() => {
        const controller = new AbortController(); setLoading(true); setError(''); setRecords([]);
        void apiData('my-request-days', { group: group.group_id }, { signal: controller.signal }).then(result => {
            if (controller.signal.aborted) return;
            if (!Array.isArray(result.data)) throw new Error('تعذّر تحميل المواعيد. حاول مجددًا.');
            setRecords(initialRequestTimings(result.data));
        }).catch(failure => { if (!controller.signal.aborted) setError(failure.message); })
            .finally(() => { if (!controller.signal.aborted) setLoading(false); });
        return () => controller.abort();
    }, [group.group_id, revision]);
    const save = async event => {
        event.preventDefault(); if (busy.current) return;
        const invalid = requestTimingsError(records);
        if (invalid) { setError(invalid); return; }
        busy.current = true; setSaving(true); setError('');
        notice.current = toast.loading('جارٍ حفظ المواعيد…');
        try {
            const response = await mutate('timings-save', { timings: records.map(({ request_id, go_time, return_time }) => ({ request_id, go_time, return_time })) });
            if (!Array.isArray(response.data) || response.data.length !== records.length) throw new Error('تعذّر تأكيد الحفظ. أعد فتح المواعيد للتحقق.');
            if (!alive.current) return;
            toast.success('تم حفظ المواعيد', { id: notice.current }); notice.current = null;
            onSaved();
        } catch (failure) {
            if (!alive.current) return;
            setError(failure.message || 'تعذّر الحفظ. حاول مجددًا.');
            toast.error(failure.message || 'تعذّر الحفظ.', { id: notice.current }); notice.current = null;
        } finally { busy.current = false; if (alive.current) setSaving(false); }
    };
    return <dialog ref={dialog} onCancel={event => { event.preventDefault(); if (!busy.current) onClose(); }} aria-labelledby="student-timing-title" aria-busy={loading || saving} dir="rtl" className="fixed inset-0 m-auto max-h-[92dvh] w-[calc(100%_-_1.5rem)] max-w-xl overflow-y-auto rounded-3xl border-0 bg-white p-0 text-right text-slate-800 shadow-2xl backdrop:bg-slate-950/45 backdrop:backdrop-blur-sm">
        <form onSubmit={save}><header className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-slate-100 bg-white p-5"><div className="flex items-center gap-3"><span className="rounded-xl bg-blue-50 p-3 text-blue-600"><Clock3 size={21} /></span><div><h2 id="student-timing-title" className="font-bold">مواعيد الذهاب والخروج</h2><p className="mt-1 text-xs text-slate-500">الأيام الموافق عليها في هذا الطلب فقط</p></div></div><button autoFocus type="button" disabled={saving} onClick={onClose} aria-label="إغلاق المواعيد" className="rounded-xl p-3 text-slate-400 disabled:opacity-40"><X size={20} /></button></header>
            <div className="space-y-4 p-5">{loading ? <p role="status" className="rounded-xl bg-slate-50 p-6 text-sm text-slate-500">جارٍ تحميل المواعيد المحفوظة…</p> : <>
                {error && <div role="alert" className="rounded-xl bg-red-50 p-3 text-sm leading-7 text-red-700">{error}</div>}
                {!records.length ? <div className="rounded-xl bg-slate-50 p-4 text-sm leading-7 text-slate-600"><p>{error ? 'لم نتمكن من تحميل الأيام.' : 'لا توجد أيام موافق عليها لتعديل المواعيد. قد تكون حالة الطلب تغيّرت.'}</p><button type="button" onClick={() => setRevision(value => value + 1)} className="mt-2 flex min-h-11 items-center gap-2 font-semibold text-blue-600"><RefreshCw size={15} />إعادة التحميل</button></div> : <fieldset disabled={saving} className="space-y-3 disabled:opacity-60">{records.map((item, index) => <div key={item.request_id} className="rounded-2xl border border-slate-200 p-4"><h3 className="mb-3 text-sm font-semibold text-slate-700">{label(item.date)}</h3><div className="grid gap-3 sm:grid-cols-2">{[['go_time', 'وقت الذهاب'], ['return_time', 'وقت الخروج']].map(([field, title]) => <label key={field} className="text-xs text-slate-500">{title}<TimePicker required  step="1" value={item[field]} onChange={event => { const value = event.target.value; setRecords(current => current.map((record, position) => position === index ? { ...record, [field]: value } : record)); setError(''); }} className="mt-2 min-h-11 w-full rounded-xl border border-slate-200 px-3 text-sm text-slate-800 outline-none focus:ring-2 focus:ring-blue-500" /></label>)}</div></div>)}</fieldset>}
                <p className="text-xs leading-6 text-slate-500">تُحمّل المواعيد المحفوظة أولًا. لليوم الذي لم تحدّد مواعيده بعد، يبدأ النموذج بالساعة 7 صباحًا و2 مساءً ويمكنك تعديلهما قبل الحفظ.</p>
            </>}</div><footer className="sticky bottom-0 flex gap-2 border-t border-slate-100 bg-white p-5"><button type="submit" disabled={loading || saving || !records.length} className="min-h-11 flex-1 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white disabled:opacity-40">{saving ? 'جارٍ الحفظ…' : 'حفظ المواعيد'}</button><button type="button" disabled={saving} onClick={onClose} className="min-h-11 rounded-xl border border-slate-200 px-4 text-sm text-slate-600 disabled:opacity-40">إغلاق</button></footer>
        </form>
    </dialog>;
}
