'use client';
import { latinDigits } from '@/lib/ui-format.mjs';
import TimePicker from '@/components/ui/TimePicker';

import BusName from '@/components/BusName';
import ModernSelect from '@/components/ui/ModernSelect';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { BusFront, RefreshCw } from 'lucide-react';
import toast from 'react-hot-toast';
import { apiData } from '@/lib/api';
import { mutate } from '@/lib/mutations';
import { buildStops, stopsError } from '@/lib/return-rides.mjs';
import { useUserStore } from '@/store/userStore';
import RideStopFields from './RideStopFields';
import ReturnStudentPicker from './ReturnStudentPicker';
import ReturnExclusionDialog from './ReturnExclusionDialog';

const control = 'mt-2 min-h-12 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700';
function Builder() {
    const [board, setBoard] = useState({ loading: true, error: '', data: [], buses: [], clock: null });
    const [revision, setRevision] = useState(0);
    const [selected, setSelected] = useState([]);
    const [busId, setBusId] = useState('');
    const [time, setTime] = useState('13:30');
    const [values, setValues] = useState({});
    const [busy, setBusy] = useState(false);
    const [exclusion, setExclusion] = useState(null);
    const [exclusionError, setExclusionError] = useState('');
    const [uncertain, setUncertain] = useState(false);
    const payload = useRef(null);
    const lock = useRef(false);
    const mounted = useRef(true);
    const dateRef = useRef(null);
    useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
    useEffect(() => {
        const tick = () => { if (!document.hidden && !lock.current && !uncertain) setRevision(value => value + 1); };
        const timer = setInterval(tick, 60000);
        document.addEventListener('visibilitychange', tick);
        return () => { clearInterval(timer); document.removeEventListener('visibilitychange', tick); };
    }, [uncertain]);
    useEffect(() => {
        const controller = new AbortController();
        apiData('admin-return-board', {}, { signal: controller.signal }).then(result => {
            if (!Array.isArray(result.data) || !Array.isArray(result.buses) || !result.clock?.date) throw new Error('تعذّر قراءة قائمة العودة. حاول التحديث.');
            if (!controller.signal.aborted) {
                if (!dateRef.current) {
                    const minute = Math.max(810, Math.ceil((result.clock.minute + 1) / 15) * 15);
                    setTime(minute < 1440 ? `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}` : '');
                }
                if (dateRef.current && dateRef.current !== result.clock.date) { setSelected([]); setBusId(''); setValues({}); toast('بدأ يوم جديد بتوقيت دمشق؛ تمت إعادة ضبط الاختيار.'); }
                dateRef.current = result.clock.date;
                setSelected(previous => previous.filter(id => result.data.some(item => item.student_id === id && !item.assigned && !item.excluded)));
                setBoard({ ...result, loading: false, error: '' });
            }
        }).catch(error => { if (!controller.signal.aborted) setBoard({ loading: false, error: error.message, data: [], buses: [], clock: null }); });
        return () => controller.abort();
    }, [revision]);
    const refresh = () => { if (lock.current || uncertain) return; setBoard(previous => ({ ...previous, loading: true, error: '' })); setRevision(value => value + 1); };
    const people = board.data.filter(item => selected.includes(item.student_id) && !item.assigned);
    const unconfirmed = people.filter(item => !item.ready).length;
    const universities = [...new Map(board.data.filter(item => item.profiles?.university_id).map(item => [item.profiles.university_id, { id: item.profiles.university_id, name: item.profiles.universities?.name || 'جامعة غير مسماة' }])).values()];
    const stopsUniversities = universities.filter(item => people.some(person => person.profiles?.university_id === item.id));
    const bus = board.buses.find(item => item.id === busId && !item.isUnavailable);
    const overCapacity = !!bus && people.length > bus.capacity;
    const openExclusion = student => {
        if (lock.current || uncertain || !board.clock || student.assigned) return;
        setExclusionError(''); setExclusion({ student, date: board.clock.date });
    };
    const closeExclusion = () => { if (lock.current) return; setExclusion(null); setExclusionError(''); setRevision(n => n + 1); };
    const exclude = async () => {
        if (lock.current || uncertain || !exclusion) return;
        const { student, date } = exclusion;
        lock.current = true; setBusy(true); setExclusionError('');
        try {
            const result = await mutate('return-exclusion-set', { student_id: student.student_id, date, excluded: !student.excluded });
            if (result?.data?.student_id !== student.student_id || result.data.date !== date || result.data.excluded !== !student.excluded) throw new Error('تعذّر تأكيد النتيجة. أعد المحاولة أو حدّث قائمة الطلاب.');
            if (mounted.current) { setExclusion(null); setSelected(previous => previous.filter(id => id !== student.student_id)); setRevision(n => n + 1); toast.success('تم تحديث حالة العودة'); }
        } catch (error) { if (mounted.current) setExclusionError(error.message); }
        finally { lock.current = false; if (mounted.current) setBusy(false); }
    };
    const create = async () => {
        if (lock.current) return;
        if (!uncertain) {
            if (!board.clock || !bus || !time || !people.length || overCapacity) { toast.error('اختر باصاً متاحاً ووقتاً وطلاباً ضمن السعة.'); return; }
            const ids = new Set(stopsUniversities.map(item => item.id));
            const stops = buildStops(values).filter(stop => ids.has(stop.university_id));
            const error = stopsError(stops, time);
            if (error) { toast.error(error); return; }
            payload.current = { date: board.clock.date, time, bus_id: busId, students: people.map(item => item.student_id).sort(), stops };
        }
        lock.current = true; setBusy(true);
        try {
            const result = await mutate('create-return', payload.current);
            if (!Array.isArray(result?.data?.ride_ids) || result.data.ride_ids.length !== 1) throw new Error('تعذّر تأكيد الاستجابة. أعد المحاولة بنفس الطلب.');
            if (!mounted.current) return;
            payload.current = null; setUncertain(false); setSelected([]); setBusId(''); setValues({}); setRevision(value => value + 1);
            toast.success('تم إنشاء العودة وتوزيع الطلاب حسب سياسة الحجز');
        } catch (error) {
            if (mounted.current) {
                if (!error.status || error.status >= 500 && error.code !== 'RETURN_SETUP_REQUIRED' && error.code !== 'FINANCIAL_SETUP_REQUIRED') setUncertain(true);
                else { payload.current = null; setUncertain(false); }
                toast.error(error.message);
            }
        } finally { lock.current = false; if (mounted.current) setBusy(false); }
    };
    return <div dir="rtl" className="mx-auto mb-24 max-w-6xl space-y-5 p-4 text-right"><header className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="flex items-center gap-2 text-xl font-bold text-slate-900"><BusFront className="text-blue-600" />توزيع عودة اليوم</h1><p className="mt-2 text-sm leading-7 text-slate-500">{board.clock?.date || 'جارٍ تحديد اليوم…'} · توقيت دمشق · الأجرة حسب سياسة الحجز</p></div><button type="button" onClick={refresh} disabled={busy || uncertain || board.loading} className="flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm disabled:opacity-40"><RefreshCw size={17} />تحديث المرشحين</button></header>
        <p className="rounded-xl bg-blue-50 p-4 text-sm leading-7 text-blue-800">تظهر قائمة طلاب رحلات الذهاب المسجلة اليوم مع حالة تأكيد انتهاء الدوام. يمكنك اختيار أي طالب غير موزع حتى إن لم يؤكد انتهاء دوامه بسبب انقطاع الاتصال. تسجيل الذهاب لا يُعد إثبات حضور فعلي في الجامعة.</p>
        {board.loading && !board.clock ? <div role="status" className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5"><span className="sr-only">جار تحميل طلاب العودة</span><div aria-hidden="true" className="grid grid-cols-3 gap-3">{[0,1,2].map(index => <div key={index} className="h-20 rounded-xl bg-slate-100 motion-safe:animate-pulse" />)}</div><div aria-hidden="true" className="h-36 rounded-xl bg-slate-100 motion-safe:animate-pulse" /></div> : board.error ? <div role="alert" className="rounded-2xl bg-amber-50 p-6 text-sm leading-7 text-amber-900">{board.error}<button type="button" onClick={refresh} className="min-h-11 px-3 underline">إعادة المحاولة</button></div> : <>
            <fieldset disabled={busy || uncertain || board.loading} className="space-y-5 disabled:opacity-60">
            <ReturnStudentPicker students={board.data} selected={selected} setSelected={setSelected} onExclude={openExclusion} /><section className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 sm:grid-cols-2"><h2 className="font-bold text-slate-900 sm:col-span-2">2. حدد الباص ووقت الانطلاق</h2><label className="text-xs text-slate-500">باص العودة<ModernSelect value={busId} onChange={event => setBusId(event.target.value)} className={control}><option value="">اختر باصاً</option>{board.buses.map(item => <option key={item.id} value={item.id} disabled={item.isUnavailable}>{latinDigits(item.name)} — {item.capacity} مقعداً{item.isUnavailable ? ' — مستخدم اليوم' : ''}</option>)}</ModernSelect></label><label className="text-xs text-slate-500">وقت انطلاق رحلة العودة<TimePicker  value={time} onChange={event => setTime(event.target.value)} className={control} /><span className="mt-2 block leading-6">اختر وقتاً لم يمرّ بعد. مواعيد الجامعات تُدخل بشكل منفصل.</span></label>{bus && <p className="text-xs text-blue-700 sm:col-span-2">معلومات الباص المختار: <BusName busId={bus.id} name={bus.name} /></p>}</section>{!!people.length && <details className="rounded-2xl border border-slate-200 bg-white p-5"><summary className="cursor-pointer text-sm font-bold text-slate-800">3. مواعيد الوصول للجامعات — اختياري</summary><div className="mt-4 space-y-4"><RideStopFields universities={stopsUniversities} values={values} setValues={setValues} departure={time} />{people.some(item => !item.profiles?.university_id) && <p className="text-xs leading-7 text-amber-800">بعض الطلاب لم يحددوا جامعاتهم؛ لن يظهر لهم موعد خاص بجامعة حتى تُستكمل بياناتهم.</p>}</div></details>}</fieldset>
            <section className="sticky bottom-3 z-10 rounded-2xl border border-blue-100 bg-white p-4 shadow-lg"><p className={`mb-3 text-sm ${overCapacity ? 'text-red-700' : 'text-slate-600'}`}>{people.length} طالب مختار{bus ? ` من سعة ${bus.capacity}` : ''}{overCapacity ? ' — تجاوزت السعة' : ''}. يشمل الاختيار الأسماء المخفية بالفلاتر.</p>{unconfirmed > 0 && <p className="mb-3 rounded-xl bg-amber-50 p-3 text-xs leading-7 text-amber-900">سيضاف {unconfirmed} طالب لم يؤكد انتهاء دوامه. تأكد من جاهزيته للعودة؛ الإضافة لا تسجل تأكيدًا نيابة عنه.</p>}{uncertain && <p role="alert" className="mb-3 text-xs leading-7 text-amber-900">لم نستطع تأكيد نتيجة الطلب. أعد إرسال الطلب نفسه؛ سيعيد الخادم النتيجة السابقة إن كان قد نجح.</p>}<button type="button" onClick={create} disabled={busy || board.loading || !uncertain && (!bus || !time || !people.length || overCapacity)} className="min-h-12 w-full rounded-xl bg-blue-600 px-4 text-sm font-bold text-white disabled:opacity-40">{busy ? 'جارٍ التوزيع…' : uncertain ? 'إعادة تأكيد الطلب نفسه' : `إنشاء العودة وتوزيع ${people.length} طالب`}</button></section>
        </>}
        {exclusion && <ReturnExclusionDialog target={exclusion} busy={busy} error={exclusionError} onConfirm={exclude} onClose={closeExclusion} />}
        <Link href="/admin/manage" className="inline-flex min-h-11 items-center text-sm font-semibold text-blue-600">إدارة الرحلات وتعديل مواعيد الجامعات ←</Link>
    </div>;
}
export default function AdminReturnBuilder() {
    const userId = useUserStore(state => state.user?.id);
    return <Builder key={userId || 'guest'} />;
}
