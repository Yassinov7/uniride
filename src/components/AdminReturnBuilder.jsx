'use client';
import { latinDigits, clock12 } from '@/lib/ui-format.mjs';
import TimePicker from '@/components/ui/TimePicker';

import BusName from '@/components/BusName';
import ModernSelect from '@/components/ui/ModernSelect';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { BusFront, RefreshCw, Clock3, Users, Check, ChevronLeft, GraduationCap, Info } from 'lucide-react';
import toast from 'react-hot-toast';
import { apiData } from '@/lib/api';
import { mutate } from '@/lib/mutations';
import { buildStops, stopsError } from '@/lib/return-rides.mjs';
import { useUserStore } from '@/store/userStore';
import RideStopFields from './RideStopFields';
import ReturnStudentPicker from './ReturnStudentPicker';
import ReturnExclusionDialog from './ReturnExclusionDialog';

const control = 'mt-1.5 min-h-11 w-full min-w-0 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700';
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
    return <div dir="rtl" className="min-h-[calc(100dvh-11rem)] space-y-4 text-right">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3"><div className="flex min-w-0 items-center gap-2.5"><span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-violet-50 text-violet-600"><BusFront aria-hidden="true" size={19} /></span><div className="min-w-0"><h1 className="text-lg font-bold text-slate-900">توزيع عودة اليوم</h1><p className="mt-0.5 text-[11px] leading-5 text-slate-500">{board.clock?.date || 'جارٍ تحديد اليوم…'} · توقيت دمشق · الأجرة حسب سياسة الحجز</p></div></div><button type="button" onClick={refresh} disabled={busy || uncertain || board.loading} className="flex min-h-11 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-600 hover:bg-slate-100 disabled:opacity-40"><RefreshCw aria-hidden="true" size={15} className={board.loading ? 'motion-safe:animate-spin' : ''} />تحديث المرشحين</button></header>
        <div className="flex items-start gap-2 rounded-lg bg-blue-50 px-3 py-2"><Info aria-hidden="true" size={15} className="mt-0.5 shrink-0 text-blue-600" /><p className="text-[11px] leading-5 text-blue-800">تظهر قائمة طلاب رحلات الذهاب المسجلة اليوم مع حالة تأكيد انتهاء الدوام. يمكنك اختيار أي طالب غير موزع حتى إن لم يؤكد انتهاء دوامه بسبب انقطاع الاتصال. تسجيل الذهاب لا يُعد إثبات حضور فعلي في الجامعة.</p></div>
        {board.loading && !board.clock ? <div role="status" className="space-y-3 rounded-xl border border-slate-200 bg-white p-3"><span className="sr-only">جار تحميل طلاب العودة</span><div aria-hidden="true" className="grid grid-cols-2 gap-2 sm:grid-cols-3">{[0,1,2].map(index => <div key={index} className="h-11 rounded-lg bg-slate-100 motion-safe:animate-pulse" />)}</div><div aria-hidden="true" className="h-28 rounded-lg bg-slate-100 motion-safe:animate-pulse" /></div> : board.error ? <div role="alert" className="rounded-xl bg-amber-50 p-4 text-xs leading-6 text-amber-900">{board.error}<button type="button" onClick={refresh} className="min-h-11 px-3 underline">إعادة المحاولة</button></div> : <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_20rem]">
            <fieldset disabled={busy || uncertain || board.loading} className="min-w-0 disabled:opacity-60"><ReturnStudentPicker students={board.data} selected={selected} setSelected={setSelected} onExclude={openExclusion} /></fieldset>
            <div className="min-w-0 space-y-3 xl:sticky xl:top-24">
                <fieldset disabled={busy || uncertain || board.loading} className="min-w-0 space-y-3 disabled:opacity-60">
                    <section aria-labelledby="return-settings" className="rounded-xl border border-slate-200 bg-white p-3"><h2 id="return-settings" tabIndex={-1} className="mb-3 flex scroll-mt-24 items-center gap-2 text-[13px] font-bold text-slate-800"><span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-blue-50 text-[11px] text-blue-700">2</span>الباص ووقت الانطلاق</h2><div className="grid grid-cols-2 gap-2"><label className="min-w-0 text-[11px] text-slate-500"><span className="flex items-center gap-1"><BusFront aria-hidden="true" size={13} />باص العودة</span><ModernSelect value={busId} onChange={event => setBusId(event.target.value)} className={control}><option value="">اختر باصاً</option>{board.buses.map(item => <option key={item.id} value={item.id} disabled={item.isUnavailable}>{latinDigits(item.name)} — {item.capacity} مقعداً{item.isUnavailable ? ' — مستخدم اليوم' : ''}</option>)}</ModernSelect></label><label className="min-w-0 text-[11px] text-slate-500"><span className="flex items-center gap-1"><Clock3 aria-hidden="true" size={13} />وقت الانطلاق</span><TimePicker value={time} onChange={event => setTime(event.target.value)} className={control} /></label></div><p className="mt-2 text-[11px] leading-5 text-slate-500">اختر وقتاً لم يمرّ بعد. مواعيد الجامعات تُدخل بشكل منفصل.</p>{bus && <p className="mt-1 text-[11px] text-blue-700">معلومات الباص المختار: <BusName busId={bus.id} name={bus.name} className="max-w-full break-words text-xs" /></p>}</section>
                    {!!people.length && <details className="group rounded-xl border border-slate-200 bg-white px-3"><summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 py-2 text-xs font-semibold text-slate-800 [&::-webkit-details-marker]:hidden"><GraduationCap aria-hidden="true" size={15} className="shrink-0 text-violet-600" /><span>3. مواعيد الجامعات <span className="font-normal text-slate-500">· اختياري</span></span><ChevronLeft aria-hidden="true" size={14} className="mr-auto shrink-0 transition-transform group-open:-rotate-90" /></summary><div className="space-y-2 pb-3"><RideStopFields universities={stopsUniversities} values={values} setValues={setValues} departure={time} compact />{people.some(item => !item.profiles?.university_id) && <p className="text-[11px] leading-5 text-amber-800">بعض الطلاب لم يحددوا جامعاتهم؛ لن يظهر لهم موعد خاص بجامعة حتى تُستكمل بياناتهم.</p>}</div></details>}
                </fieldset>
                <section aria-labelledby="return-summary" className="rounded-xl border border-slate-200 bg-white p-3"><h2 id="return-summary" tabIndex={-1} className="mb-3 flex scroll-mt-24 items-center gap-2 text-[13px] font-bold text-slate-800"><Check aria-hidden="true" size={16} className="text-blue-600" />مراجعة التوزيع</h2><dl className="space-y-2 text-xs"><div className="flex items-center justify-between gap-2"><dt className="flex items-center gap-1.5 text-slate-500"><Users aria-hidden="true" size={14} />الطلاب المختارون</dt><dd className={`font-semibold tabular-nums ${overCapacity ? 'text-red-700' : 'text-blue-700'}`}>{people.length}{bus ? ` / ${bus.capacity} مقعد` : ' طالب'}</dd></div><div className="flex items-center justify-between gap-2"><dt className="flex items-center gap-1.5 text-slate-500"><Clock3 aria-hidden="true" size={14} />الانطلاق</dt><dd dir="ltr" className="font-semibold tabular-nums text-slate-700">{clock12(time)}</dd></div></dl>{overCapacity && <p role="alert" className="mt-2 rounded-lg bg-red-50 px-2 py-1.5 text-xs font-semibold text-red-700">تجاوزت سعة الباص؛ قلّل عدد الطلاب.</p>}<p className="mt-2 text-[11px] leading-5 text-slate-500">يشمل الاختيار الأسماء المخفية بالفلاتر.</p>{unconfirmed > 0 && <p className="mt-2 rounded-lg bg-amber-50 p-2 text-[11px] leading-5 text-amber-900">سيضاف {unconfirmed} طالب لم يؤكد انتهاء دوامه. تأكد من جاهزيته للعودة؛ الإضافة لا تسجل تأكيدًا نيابة عنه.</p>}{uncertain && <p role="alert" className="mt-2 text-xs leading-6 text-amber-900">لم نستطع تأكيد نتيجة الطلب. أعد إرسال الطلب نفسه؛ سيعيد الخادم النتيجة السابقة إن كان قد نجح.</p>}<button type="button" onClick={create} disabled={busy || board.loading || !uncertain && (!bus || !time || !people.length || overCapacity)} className="mt-3 flex min-h-11 w-full items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold leading-5 text-white hover:bg-blue-700 disabled:opacity-40">{busy ? <RefreshCw aria-hidden="true" size={15} className="motion-safe:animate-spin" /> : <Check aria-hidden="true" size={15} />}{busy ? 'جارٍ التوزيع…' : uncertain ? 'إعادة تأكيد الطلب نفسه' : `إنشاء العودة وتوزيع ${people.length} طالب`}</button></section>
            </div>
        </div>}
        {exclusion && <ReturnExclusionDialog target={exclusion} busy={busy} error={exclusionError} onConfirm={exclude} onClose={closeExclusion} />}
        <Link href="/admin/manage" className="inline-flex min-h-11 items-center gap-1 text-xs font-semibold text-blue-600 hover:underline">إدارة الرحلات وتعديل مواعيد الجامعات<ChevronLeft aria-hidden="true" size={14} /></Link>
    </div>;
}
export default function AdminReturnBuilder() {
    const userId = useUserStore(state => state.user?.id);
    return <Builder key={userId || 'guest'} />;
}
