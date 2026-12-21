'use client';
import ModernSelect from '@/components/ui/ModernSelect';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { BusFront, RefreshCw, Search } from 'lucide-react';
import toast from 'react-hot-toast';
import { apiData } from '@/lib/api';
import { mutate } from '@/lib/mutations';
import { buildStops, stopsError } from '@/lib/return-rides.mjs';
import { useUserStore } from '@/store/userStore';
import RideStopFields from './RideStopFields';

const control = 'mt-2 min-h-12 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700';
function Builder() {
    const [board, setBoard] = useState({ loading: true, error: '', data: [], buses: [], clock: null });
    const [revision, setRevision] = useState(0);
    const [q, setQ] = useState('');
    const [university, setUniversity] = useState('');
    const [selected, setSelected] = useState([]);
    const [busId, setBusId] = useState('');
    const [time, setTime] = useState('13:30');
    const [values, setValues] = useState({});
    const [busy, setBusy] = useState(false);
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
                setSelected(previous => previous.filter(id => result.data.some(item => item.student_id === id && item.ready && !item.assigned)));
                setBoard({ ...result, loading: false, error: '' });
            }
        }).catch(error => { if (!controller.signal.aborted) setBoard({ loading: false, error: error.message, data: [], buses: [], clock: null }); });
        return () => controller.abort();
    }, [revision]);
    const refresh = () => { if (lock.current || uncertain) return; setBoard(previous => ({ ...previous, loading: true, error: '' })); setRevision(value => value + 1); };
    const people = board.data.filter(item => selected.includes(item.student_id) && item.ready && !item.assigned);
    const universities = [...new Map(board.data.filter(item => item.profiles?.university_id).map(item => [item.profiles.university_id, { id: item.profiles.university_id, name: item.profiles.universities?.name || 'جامعة غير مسماة' }])).values()];
    const stopsUniversities = universities.filter(item => people.some(person => person.profiles?.university_id === item.id));
    const visible = board.data.filter(item => (!university || item.profiles?.university_id === university) && (!q.trim() || item.profiles?.full_name?.toLowerCase().includes(q.trim().toLowerCase())));
    const bus = board.buses.find(item => item.id === busId && !item.isUnavailable);
    const overCapacity = !!bus && people.length > bus.capacity;
    const toggle = id => setSelected(previous => previous.includes(id) ? previous.filter(value => value !== id) : [...previous, id]);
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
            toast.success('تم إنشاء العودة وتوزيع الطلاب دون خصم مالي');
        } catch (error) {
            if (mounted.current) {
                if (!error.status || error.status >= 500 && error.code !== 'RETURN_SETUP_REQUIRED' && error.code !== 'FINANCIAL_SETUP_REQUIRED') setUncertain(true);
                else { payload.current = null; setUncertain(false); }
                toast.error(error.message);
            }
        } finally { lock.current = false; if (mounted.current) setBusy(false); }
    };
    return <div dir="rtl" className="mx-auto mb-24 max-w-6xl space-y-5 p-4 text-right"><header className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="flex items-center gap-2 text-xl font-bold text-slate-900"><BusFront className="text-blue-600" />توزيع عودة اليوم</h1><p className="mt-2 text-sm leading-7 text-slate-500">{board.clock?.date || 'جارٍ تحديد اليوم…'} · توقيت دمشق · العودة دون خصم أو استرداد</p></div><button type="button" onClick={refresh} disabled={busy || uncertain || board.loading} className="flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm disabled:opacity-40"><RefreshCw size={17} />تحديث المرشحين</button></header>
        <p className="rounded-xl bg-blue-50 p-4 text-sm leading-7 text-blue-800">تظهر قائمة طلاب رحلات الذهاب المسجلة اليوم مع حالة تأكيد انتهاء الدوام. يمكن اختيار الجاهزين غير الموزعين فقط. تسجيل الذهاب لا يُعد إثبات حضور فعلي في الجامعة.</p>
        {board.loading ? <p role="status" className="rounded-2xl bg-white p-8 text-center text-slate-500">جارٍ تحميل الطلاب والباصات…</p> : board.error ? <div role="alert" className="rounded-2xl bg-amber-50 p-6 text-sm leading-7 text-amber-900">{board.error}<button type="button" onClick={refresh} className="min-h-11 px-3 underline">إعادة المحاولة</button></div> : <>
            <fieldset disabled={busy || uncertain} className="space-y-5 disabled:opacity-60"><section className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 sm:grid-cols-2"><label className="text-xs text-slate-500">باص العودة<ModernSelect value={busId} onChange={event => setBusId(event.target.value)} className={control}><option value="">اختر باصاً</option>{board.buses.map(item => <option key={item.id} value={item.id} disabled={item.isUnavailable}>{item.name} — {item.capacity} مقعداً{item.isUnavailable ? ' — مستخدم اليوم' : ''}</option>)}</ModernSelect></label><label className="text-xs text-slate-500">وقت انطلاق رحلة العودة<input type="time" value={time} onChange={event => setTime(event.target.value)} className={control} /><span className="mt-2 block leading-6">اختر وقتاً لم يمرّ بعد. مواعيد الجامعات تُدخل بشكل منفصل.</span></label></section>
            <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5"><div className="grid gap-3 sm:grid-cols-2"><label className="text-xs text-slate-500"><span className="flex items-center gap-2"><Search size={14} />اسم الطالب</span><input value={q} onChange={event => setQ(event.target.value)} className={control} /></label><label className="text-xs text-slate-500">الجامعة<ModernSelect value={university} onChange={event => setUniversity(event.target.value)} className={control}><option value="">كل الجامعات</option>{universities.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</ModernSelect></label></div><div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500"><span>{visible.length} ظاهر · {board.data.length} طالب اليوم · {board.data.filter(item => item.ready && !item.assigned).length} جاهز للعودة · {people.length} مختار</span><button type="button" onClick={() => setSelected([])} className="min-h-11 text-blue-600">مسح الاختيار</button></div>
                {!board.data.length ? <p className="rounded-xl bg-slate-50 p-6 text-center text-sm text-slate-500">لا توجد رحلات ذهاب مسجلة للطلاب اليوم.</p> : !visible.length ? <p className="p-5 text-sm text-slate-500">لا توجد نتائج لهذه الفلاتر.</p> : <div className="grid gap-3 sm:grid-cols-2">{visible.map(item => <label key={item.student_id} className={`flex min-h-20 cursor-pointer items-start gap-3 rounded-xl border p-4 ${selected.includes(item.student_id) ? 'border-blue-300 bg-blue-50' : 'border-slate-200'}`}><input type="checkbox" disabled={!item.ready || item.assigned} checked={selected.includes(item.student_id)} onChange={() => toggle(item.student_id)} className="mt-1 h-5 w-5 shrink-0" /><span className="min-w-0"><span className={`mb-2 inline-block rounded-lg px-2 py-1 text-[11px] ${item.assigned ? 'bg-slate-100 text-slate-500' : item.ready ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>{item.assigned ? 'تم توزيع العودة' : item.ready ? 'أنهى دوامه — جاهز' : 'لم يؤكد انتهاء الدوام'}</span><strong className="block break-words text-sm text-slate-800">{item.profiles?.full_name || 'اسم غير متاح'}</strong><span className="mt-2 block text-xs leading-6 text-slate-500">{item.profiles?.universities?.name || 'جامعة غير محددة'} · {item.profiles?.locations?.name || 'منطقة غير محددة'}</span></span></label>)}</div>}
            </section>{!!people.length && <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5"><h2 className="font-bold text-slate-800">الوصول المتوقع للجامعات المختارة</h2><RideStopFields universities={stopsUniversities} values={values} setValues={setValues} departure={time} />{people.some(item => !item.profiles?.university_id) && <p className="text-xs leading-7 text-amber-800">بعض الطلاب لم يحددوا جامعاتهم؛ لن يظهر لهم موعد خاص بجامعة حتى تُستكمل بياناتهم.</p>}</section>}</fieldset>
            <section className="sticky bottom-3 z-10 rounded-2xl border border-blue-100 bg-white p-4 shadow-lg"><p className={`mb-3 text-sm ${overCapacity ? 'text-red-700' : 'text-slate-600'}`}>{people.length} طالب مختار{bus ? ` من سعة ${bus.capacity}` : ''}{overCapacity ? ' — تجاوزت السعة' : ''}. يشمل الاختيار الأسماء المخفية بالفلاتر.</p>{uncertain && <p role="alert" className="mb-3 text-xs leading-7 text-amber-900">لم نستطع تأكيد نتيجة الطلب. أعد إرسال الطلب نفسه؛ سيعيد الخادم النتيجة السابقة إن كان قد نجح.</p>}<button type="button" onClick={create} disabled={busy || !uncertain && (!bus || !people.length || overCapacity)} className="min-h-12 w-full rounded-xl bg-blue-600 px-4 text-sm font-bold text-white disabled:opacity-40">{busy ? 'جارٍ التوزيع…' : uncertain ? 'إعادة تأكيد الطلب نفسه' : `إنشاء العودة وتوزيع ${people.length} طالب`}</button></section>
        </>}
        <Link href="/admin/manage" className="inline-flex min-h-11 items-center text-sm font-semibold text-blue-600">إدارة الرحلات وتعديل مواعيد الجامعات ←</Link>
    </div>;
}
export default function AdminReturnBuilder() {
    const userId = useUserStore(state => state.user?.id);
    return <Builder key={userId || 'guest'} />;
}
