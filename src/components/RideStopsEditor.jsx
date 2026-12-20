'use client';
import { useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { apiData } from '@/lib/api';
import { mutate } from '@/lib/mutations';
import { buildStops, stopsError } from '@/lib/return-rides.mjs';
import RideStopFields from './RideStopFields';

export default function RideStopsEditor({ ride }) {
    const [state, setState] = useState({ loading: true, error: '', universities: [], clock: null });
    const [values, setValues] = useState({});
    const [revision, setRevision] = useState(0);
    const [busy, setBusy] = useState(false);
    const [uncertain, setUncertain] = useState(false);
    const pending = useRef(null);
    const lock = useRef(false);
    const mounted = useRef(true);
    useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
    useEffect(() => {
        const controller = new AbortController();
        apiData('admin-ride-stops', { ride: ride.id }, { signal: controller.signal }).then(result => {
            if (!Array.isArray(result.data) || !Array.isArray(result.universities) || !result.clock?.date) throw new Error('تعذّر قراءة مواعيد الجامعات. حاول التحديث.');
            if (!controller.signal.aborted) { setValues(Object.fromEntries(result.data.map(stop => [stop.university_id, { eta: stop.eta.slice(0, 5), note: stop.note }]))); setState({ ...result, loading: false, error: '' }); }
        }).catch(error => { if (!controller.signal.aborted) setState({ loading: false, error: error.message, universities: [], clock: null }); });
        return () => controller.abort();
    }, [ride.id, revision]);
    const save = async () => {
        if (lock.current) return;
        if (!uncertain) {
            const ids = new Set(state.universities.map(university => university.id));
            const stops = buildStops(values).filter(stop => ids.has(stop.university_id));
            const error = stopsError(stops, ride.time);
            if (error) { toast.error(error); return; }
            pending.current = { ride_id: ride.id, stops };
        }
        lock.current = true; setBusy(true);
        try {
            const result = await mutate('set-ride-stops', pending.current);
            if (result?.data?.ride_id !== ride.id) throw new Error('تعذّر تأكيد حفظ المواعيد. أعد المحاولة بنفس البيانات.');
            if (mounted.current) { setUncertain(false); pending.current = null; toast.success('تم حفظ مواعيد الجامعات'); }
        } catch (error) {
            if (mounted.current) { setUncertain(!error.status || error.status >= 500 && error.code !== 'RETURN_SETUP_REQUIRED' && error.code !== 'FINANCIAL_SETUP_REQUIRED'); toast.error(error.message); }
        }
        finally { lock.current = false; if (mounted.current) setBusy(false); }
    };
    return <details className="mb-5 rounded-2xl border border-blue-100 p-4"><summary className="cursor-pointer py-2 text-sm font-bold text-blue-700">مواعيد الوصول المتوقعة للجامعات</summary>{state.loading ? <p role="status" className="py-3 text-sm text-slate-500">جارٍ تحميل المواعيد…</p> : state.error ? <div role="alert" className="py-3 text-sm leading-7 text-amber-900">{state.error}<button type="button" onClick={() => setRevision(value => value + 1)} className="min-h-11 px-3 underline">إعادة المحاولة</button></div> : <div className="mt-3 space-y-3"><fieldset disabled={busy || uncertain || ride.date < state.clock.date} className="space-y-3 disabled:opacity-60"><RideStopFields universities={state.universities} values={values} setValues={setValues} departure={ride.time} />{!state.universities.length && <p className="text-sm leading-7 text-slate-500">لا توجد جامعة محددة في ملفات الطلاب المسجّلين على هذه الرحلة.</p>}</fieldset>{uncertain && <p role="alert" className="text-xs leading-7 text-amber-900">لم نتأكد من نتيجة الحفظ. أعد تأكيد الطلب نفسه قبل تغيير المواعيد.</p>}<button type="button" disabled={busy || ride.date < state.clock.date} onClick={save} className="min-h-11 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white disabled:opacity-40">{busy ? 'جارٍ الحفظ…' : uncertain ? 'إعادة تأكيد الحفظ نفسه' : 'حفظ مواعيد الجامعات'}</button>{ride.date < state.clock.date && <p className="text-xs leading-7">الرحلة سابقة؛ لا يمكن تغيير التقديرات التاريخية.</p>}</div>}</details>;
}
