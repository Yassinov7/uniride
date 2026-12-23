'use client';
import { latinDigits, clock12 } from '@/lib/ui-format.mjs';
import { useEffect, useState } from 'react';
import { apiData } from '@/lib/api';
import { useUserStore } from '@/store/userStore';

export default function StudentRideStops({ rideId, type }) {
    const universityId = useUserStore(state => state.user?.university_id);
    const [snapshot, setSnapshot] = useState({ key: '', loading: true, data: [], error: '' });
    const [revision, setRevision] = useState(0);
    useEffect(() => {
        const controller = new AbortController();
        apiData('my-ride-stops', { ride: rideId }, { signal: controller.signal }).then(result => { if (!Array.isArray(result.data)) throw new Error("تعذّر قراءة مواعيد الجامعات. أعد المحاولة."); if (!controller.signal.aborted) setSnapshot({ key: rideId, loading: false, data: result.data, error: '' }); }).catch(error => { if (!controller.signal.aborted) setSnapshot({ key: rideId, loading: false, data: [], error: error.message }); });
        return () => controller.abort();
    }, [rideId, revision]);
    const current = snapshot.key === rideId;
    return <section className="rounded-2xl border border-blue-100 p-4"><h3 className="text-sm font-bold text-slate-800">{type === 'return' ? 'وصول الباص لاستقبال الطلاب' : 'الوصول المتوقع إلى الجامعات'}</h3>{!current || snapshot.loading ? <p role="status" className="mt-3 text-xs text-slate-500">جارٍ تحميل المواعيد…</p> : snapshot.error ? <div role="alert" className="mt-3 text-xs leading-7 text-amber-900">{snapshot.error}<button type="button" onClick={() => setRevision(value => value + 1)} className="min-h-11 px-2 underline">إعادة المحاولة</button></div> : !snapshot.data.length ? <p className="mt-3 text-xs leading-7 text-slate-500">لم يحدد المشرف مواعيد الجامعات لهذه الرحلة.</p> : <ol className="mt-3 space-y-2">{snapshot.data.map(stop => <li key={stop.university_id} className={`rounded-xl p-3 text-xs leading-7 ${stop.university_id === universityId ? 'bg-blue-50 text-blue-900' : 'bg-slate-50 text-slate-600'}`}><strong>{latinDigits(stop.universities?.name || 'جامعة')}{stop.university_id === universityId ? ' — جامعتك' : ''}</strong><span dir="ltr" className="mx-3 font-bold">{clock12(stop.eta)}</span>{stop.note && <p>{latinDigits(stop.note)}</p>}</li>)}</ol>}<p className="mt-3 text-xs leading-7 text-slate-500">تقديرات المشرف بتوقيت دمشق وفي تاريخ الرحلة نفسه؛ ليست تتبعاً مباشراً.</p></section>;
}
