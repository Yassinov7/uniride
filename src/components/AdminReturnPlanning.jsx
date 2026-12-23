'use client';
import { latinDigits, clock12 } from '@/lib/ui-format.mjs';
import TimePicker from '@/components/ui/TimePicker';

import ModernSelect from '@/components/ui/ModernSelect';
import DatePicker from '@/components/ui/DatePicker';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import toast from 'react-hot-toast';
import { apiData } from '@/lib/api';
import { mutate } from '@/lib/mutations';
import { buildStops } from '@/lib/return-rides.mjs';
import { planError } from '@/lib/return-planning.mjs';
import { useUserStore } from '@/store/userStore';
import RideStopFields from './RideStopFields';
const control = 'mt-2 min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700';
const labels = { ready: 'جاهز ومؤكد', expected: 'متوقع — لم يؤكد', review: 'يحتاج مراجعة', assigned: 'موزّع فعلياً' };
function Planning() {
    const [date, setDate] = useState('');
    const [state, setState] = useState({ loading: true, error: '', data: [], plans: [], buses: [], universities: [], clock: null, date: '' });
    const [revision, setRevision] = useState(0);
    const [selected, setSelected] = useState([]);
    const [editor, setEditor] = useState(null);
    const [busId, setBusId] = useState('');
    const [time, setTime] = useState('13:30');
    const [values, setValues] = useState({});
    const [q, setQ] = useState('');
    const [university, setUniversity] = useState('');
    const [finish, setFinish] = useState('');
    const [busy, setBusy] = useState(false);
    const [pending, setPending] = useState(null);
    const [dispatch, setDispatch] = useState(null);
    const lock = useRef(false);
    const alive = useRef(true);
    const formRef = useRef(null);
    const frozen = busy || !!pending;
    const loading = state.loading || !state.error && state.date !== date;
    useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
    useEffect(() => {
        const tick = () => { if (!document.hidden && !lock.current && !pending) setRevision(value => value + 1); };
        const timer = setInterval(tick, 60000); document.addEventListener('visibilitychange', tick);
        return () => { clearInterval(timer); document.removeEventListener('visibilitychange', tick); };
    }, [pending]);
    useEffect(() => {
        const controller = new AbortController();
        apiData('admin-return-planning', { date }, { signal: controller.signal }).then(result => {
            if (!Array.isArray(result.data) || !Array.isArray(result.plans) || !Array.isArray(result.buses) || !Array.isArray(result.universities) || !result.clock?.date) throw new Error('تعذّر قراءة التخطيط. حاول التحديث.');
            if (!controller.signal.aborted) {
                if (date !== result.date) { if (date) toast('تغيّر اليوم بتوقيت دمشق؛ تمت إعادة ضبط التخطيط.'); setDate(result.date); setSelected([]); setEditor(null); setDispatch(null); setValues({}); setBusId(''); }
                setState({ ...result, loading: false, error: '' });
            }
        }).catch(error => { if (!controller.signal.aborted) setState(previous => ({ ...previous, loading: false, error: error.message })); });
        return () => controller.abort();
    }, [date, revision]);
    const reset = () => { setSelected([]); setEditor(null); setBusId(''); setTime('13:30'); setValues({}); setDispatch(null); };
    const run = async (action, payload) => {
        if (lock.current) return;
        lock.current = true; setBusy(true);
        try {
            await mutate(action, payload);
            if (alive.current) { setPending(null); reset(); setState(previous => ({ ...previous, loading: true })); setRevision(value => value + 1); toast.success(action === 'return-plan-dispatch' ? 'تم توزيع المختارين دون أثر مالي؛ الباقون يحتاجون توزيعاً آخر' : action === 'return-plan-cancel' ? 'تم إلغاء المسودة وتحرير الباص والطلاب' : 'تم حفظ خطة العودة المبدئية'); }
        } catch (error) {
            if (alive.current) {
                if (!error.status || error.status >= 500 && error.code !== 'RETURN_PLANNING_SETUP_REQUIRED') setPending({ action, payload });
                else { setPending(null); setRevision(value => value + 1); }
                toast.error(error.message);
            }
        } finally { lock.current = false; if (alive.current) setBusy(false); }
    };
    const chosen = state.data.filter(item => selected.includes(item.student_id));
    const universities = state.universities.filter(item => chosen.some(person => person.university_id === item.id));
    const bus = state.buses.find(item => item.id === busId);
    const visible = state.data.filter(item => (!q.trim() || item.full_name.includes(q.trim())) && (!university || item.university_id === university) && (!finish || item.expected_finish?.slice(0, 5) === finish));
    const save = event => {
        event.preventDefault();
        const ids = new Set(universities.map(item => item.id));
        const stops = buildStops(values).filter(stop => ids.has(stop.university_id));
        const error = planError(chosen, time, stops);
        if (error || !bus || chosen.length > bus.capacity) { toast.error(error || 'اختر باصاً ضمن السعة.'); return; }
        run('return-plan-save', { ...(editor ? { plan_id: editor.id, version: editor.version } : {}), date, bus_id: busId, time, students: chosen.map(item => item.student_id).sort(), stops });
    };
    const edit = plan => {
        const ids = plan.members.filter(member => state.data.some(item => item.student_id === member.student_id && item.eligible && item.expected_finish && !item.assigned)).map(member => member.student_id);
        setEditor(plan); setSelected(ids); setBusId(plan.bus_id); setTime(plan.departure.slice(0, 5)); setValues(Object.fromEntries(plan.stops.map(stop => [stop.university_id, { eta: stop.eta.slice(0, 5), note: stop.note || '' }]))); setDispatch(null);
        if (ids.length !== plan.members.length) toast('بعض الأسماء لم تعد مؤهلة؛ راجع المجموعة قبل الحفظ.');
        formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    const dispatchPlan = state.plans.find(plan => plan.id === dispatch?.id && plan.version === dispatch.version);
    return <div dir="rtl" className="mx-auto mb-24 max-w-6xl space-y-5 p-4 text-right"><header className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-xl font-bold text-slate-900">التخطيط المسبق للعودة</h1><p className="mt-2 text-sm leading-7 text-slate-500">مسودات حسب وقت انتهاء الدوام. التأكيد والتوزيع النهائي يوم الرحلة فقط؛ أي خصم يعتمد سياسة الحجز المحفوظة.</p></div><Link href="/admin/rides/createreturn" className="min-h-11 rounded-xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">التوزيع المباشر لليوم ←</Link></header>
        <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-white p-4"><label className="text-xs text-slate-500">تاريخ الرحلة — دمشق<DatePicker  value={date} min={state.clock?.date} max={state.maxDate} disabled={frozen} onChange={event => { if (event.target.value) { reset(); setDate(event.target.value); } }} className={control} /></label><button type="button" disabled={frozen || loading} onClick={() => setRevision(value => value + 1)} className="min-h-11 rounded-xl bg-blue-50 px-4 text-sm text-blue-700 disabled:opacity-40">تحديث</button></div>
        {pending && <div role="alert" className="space-y-3 rounded-xl bg-amber-50 p-4 text-sm leading-7 text-amber-900">تعذّر تأكيد الاستجابة. لا تغيّر الطلب قبل إعادة تأكيده؛ الخادم يحفظ نتيجة العملية لمنع التكرار.<button type="button" disabled={busy} onClick={() => run(pending.action, pending.payload)} className="block min-h-11 rounded-xl bg-amber-900 px-4 text-sm font-bold text-white disabled:opacity-40">{busy ? 'جارٍ التأكيد…' : 'إعادة تأكيد الطلب نفسه'}</button></div>}
        {state.error ? <p role="alert" className="rounded-xl bg-amber-50 p-5 text-sm leading-7 text-amber-900">{state.error}<button type="button" disabled={frozen} onClick={() => setRevision(value => value + 1)} className="min-h-11 px-3 underline">إعادة المحاولة</button></p> : loading ? <p role="status" className="rounded-xl bg-white p-8 text-center text-slate-500">جارٍ تحميل الحجوزات والخطط…</p> : <>
        <section className="space-y-4"><h2 className="font-bold text-slate-800">الخطط المحفوظة — {state.plans.length}</h2>{!state.plans.length && <p className="rounded-xl bg-white p-5 text-sm text-slate-500">لا توجد خطط لهذا اليوم بعد. جهّز الأولى من النموذج أدناه.</p>}<div className="grid items-start gap-4 lg:grid-cols-2">{state.plans.map(plan => <article key={plan.id} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5"><div className="flex flex-wrap justify-between gap-2"><h3 className="font-bold text-slate-800">{latinDigits(plan.buses?.name || 'باص')} · {clock12(plan.departure)}</h3><span className="rounded-lg bg-slate-100 px-2 py-1 text-xs text-slate-600">{plan.status === 'draft' ? 'خطة مبدئية' : plan.status === 'cancelled' ? 'ملغاة' : 'تم تثبيت الرحلة'}</span></div><p className="text-xs leading-7 text-slate-500">{plan.members.length} مخطّط · {plan.members.filter(member => member.state === 'ready').length} جاهز · {plan.members.filter(member => member.state === 'review').length} يحتاج مراجعة{plan.status === 'dispatched' ? ` · ${plan.members.filter(member => member.assigned).length} وُزّعوا فعلياً` : ''}</p><details className="rounded-xl bg-slate-50 p-3"><summary className="cursor-pointer text-xs font-semibold text-slate-700">الأسماء والحالات</summary><ul className="mt-3 space-y-2">{plan.members.map(member => <li key={member.student_id} className="flex flex-wrap justify-between gap-2 text-xs leading-7 text-slate-600"><span>{latinDigits(member.full_name)} · {clock12(member.expected_finish)}</span><strong className={member.state === 'review' ? 'text-amber-800' : 'text-blue-700'}>{labels[member.state]}</strong></li>)}</ul></details>{plan.status === 'draft' && <div className="flex flex-wrap gap-2"><button type="button" disabled={frozen} onClick={() => edit(plan)} className="min-h-11 rounded-xl bg-blue-50 px-3 text-xs font-semibold text-blue-700 disabled:opacity-40">مراجعة وتعديل</button><button type="button" disabled={frozen || date !== state.clock.date || !plan.members.some(member => member.state === 'ready')} onClick={() => setDispatch({ id: plan.id, version: plan.version, students: plan.members.filter(member => member.state === 'ready').map(member => member.student_id) })} className="min-h-11 rounded-xl bg-emerald-600 px-3 text-xs font-semibold text-white disabled:opacity-40">اختيار المؤكدين للتوزيع</button><button type="button" disabled={frozen} onClick={() => run('return-plan-cancel', { plan_id: plan.id, version: plan.version })} className="min-h-11 rounded-xl bg-red-50 px-3 text-xs font-semibold text-red-700 disabled:opacity-40">إلغاء المسودة</button></div>}</article>)}</div></section>
        {dispatch && <section className="space-y-3 rounded-2xl border border-emerald-200 bg-white p-5"><h2 className="font-bold text-slate-800">راجع التوزيع الفعلي</h2>{!dispatchPlan ? <p role="alert" className="text-sm text-amber-900">تغيّرت الخطة. أغلق هذه المراجعة وافتح النسخة الجديدة.</p> : <><p className="text-xs leading-7 text-amber-900">سيُثبت المختارون فقط. بقية الطلاب سيخرجون من المسودة ويحتاجون خطة أو توزيعاً آخر، والباص يصبح مستخدماً لعودة هذا اليوم.</p><fieldset disabled={frozen} className="space-y-2">{dispatchPlan.members.filter(member => member.state === 'ready').map(member => <label key={member.student_id} className="flex min-h-11 items-center gap-3 rounded-lg bg-slate-50 p-3 text-sm"><input type="checkbox" checked={dispatch.students.includes(member.student_id)} onChange={() => setDispatch(previous => ({ ...previous, students: previous.students.includes(member.student_id) ? previous.students.filter(id => id !== member.student_id) : [...previous.students, member.student_id] }))} />{latinDigits(member.full_name)}</label>)}</fieldset><button type="button" disabled={frozen || !dispatch.students.length || dispatch.students.length > dispatchPlan.buses.capacity || dispatch.students.some(id => !dispatchPlan.members.some(member => member.student_id === id && member.state === 'ready'))} onClick={() => run('return-plan-dispatch', { plan_id: dispatchPlan.id, version: dispatchPlan.version, students: [...dispatch.students].sort() })} className="min-h-12 rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white disabled:opacity-40">تثبيت عودة {dispatch.students.length} طالب</button></>}<button type="button" disabled={frozen} onClick={() => setDispatch(null)} className="min-h-11 px-3 text-sm text-slate-600">إغلاق المراجعة</button></section>}
        <section ref={formRef} className="scroll-mt-24 space-y-4 rounded-2xl border border-blue-100 bg-white p-5"><h2 className="font-bold text-slate-900">{editor ? 'تعديل الخطة وإعادة مراجعة بيانات الطلاب' : 'إعداد خطة جديدة'}</h2><form onSubmit={save}><fieldset disabled={frozen} className="space-y-4 disabled:opacity-60"><div className="grid gap-3 sm:grid-cols-2"><label className="text-xs text-slate-500">الباص<ModernSelect required value={busId} onChange={event => setBusId(event.target.value)} className={control}><option value="">اختر باصاً</option>{state.buses.map(item => <option key={item.id} value={item.id} disabled={item.actual || !!item.reserved_plan && item.reserved_plan !== editor?.id}>{latinDigits(item.name)} — {item.capacity} مقعداً{item.actual ? ' — مستخدم فعلياً' : item.reserved_plan && item.reserved_plan !== editor?.id ? ' — محجوز لخطة' : ''}</option>)}</ModernSelect></label><label className="text-xs text-slate-500">الانطلاق المتوقع<TimePicker  min="08:01" required value={time} onChange={event => setTime(event.target.value)} className={control} /></label></div><div className="grid gap-3 sm:grid-cols-3"><label className="text-xs text-slate-500">الاسم<input value={q} onChange={event => setQ(event.target.value)} className={control} /></label><label className="text-xs text-slate-500">الجامعة<ModernSelect value={university} onChange={event => setUniversity(event.target.value)} className={control}><option value="">كل الجامعات</option>{state.universities.map(item => <option key={item.id} value={item.id}>{latinDigits(item.name)}</option>)}</ModernSelect></label><label className="text-xs text-slate-500">انتهاء الدوام<ModernSelect value={finish} onChange={event => setFinish(event.target.value)} className={control}><option value="">كل الأوقات</option>{[...new Set(state.data.map(item => item.expected_finish?.slice(0, 5)).filter(Boolean))].sort().map(time => <option key={time} value={time}>{clock12(time)}</option>)}</ModernSelect></label></div><p className="text-xs leading-7 text-slate-500">{chosen.length} مختار{bus ? ` من سعة ${bus.capacity}` : ''}. يشمل الأسماء المخفية بالفلاتر. الطالب بلا وقت انتهاء دوام لا يُضاف حتى يحدده.</p><div className="grid max-h-96 gap-2 overflow-y-auto sm:grid-cols-2">{visible.map(item => { const blocked = !item.eligible || !item.expected_finish || item.assigned || !!item.plan_id && item.plan_id !== editor?.id; return <label key={item.student_id} className={`flex items-start gap-3 rounded-xl border p-3 text-sm ${selected.includes(item.student_id) ? 'border-blue-300 bg-blue-50' : 'border-slate-200'} ${blocked ? 'opacity-50' : ''}`}><input type="checkbox" disabled={blocked && !selected.includes(item.student_id)} checked={selected.includes(item.student_id)} onChange={() => setSelected(previous => previous.includes(item.student_id) ? previous.filter(id => id !== item.student_id) : [...previous, item.student_id])} className="mt-1 h-5 w-5 shrink-0" /><span><strong className="block text-slate-800">{latinDigits(item.full_name)}</strong><span className="mt-1 block text-xs leading-7 text-slate-500">{item.university} · {clock12(item.expected_finish)}{item.plan_id && item.plan_id !== editor?.id ? ' · ضمن خطة أخرى' : ''}{item.assigned ? ' · موزّع فعلياً' : ''}</span></span></label>; })}</div>{!visible.length && <p className="p-4 text-sm text-slate-500">لا توجد أسماء لهذه الفلاتر أو لم تصل حجوزات موافق عليها لهذا اليوم.</p>}<RideStopFields universities={universities} values={values} setValues={setValues} departure={time} /><button type="submit" disabled={!chosen.length || !bus || chosen.length > bus.capacity} className="min-h-12 rounded-xl bg-blue-600 px-4 text-sm font-bold text-white disabled:opacity-40">{busy ? 'جارٍ الحفظ…' : editor ? 'حفظ الخطة بعد المراجعة' : 'حفظ خطة مبدئية'}</button>{editor && <button type="button" onClick={reset} className="min-h-11 px-4 text-sm text-slate-600">ترك التعديل</button>}</fieldset></form></section>
        </>}
    </div>;
}
export default function AdminReturnPlanning() {
    const userId = useUserStore(state => state.user?.id);
    return <Planning key={userId || 'guest'} />;
}
