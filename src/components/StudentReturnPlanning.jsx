'use client';
import { latinDigits, clock12 } from '@/lib/ui-format.mjs';
import TimePicker from '@/components/ui/TimePicker';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import toast from 'react-hot-toast';
import { apiData } from '@/lib/api';
import { mutate } from '@/lib/mutations';
import { useUserStore } from '@/store/userStore';
function planSummary(plan) {
    return `انطلاق مبدئي ${clock12(plan.time)} · وصول جامعتك: ${clock12(plan.pickup)} · ${plan.bus} · ليس توزيعاً نهائياً`;
}

function Content({ compact, userId }) {
    const [state, setState] = useState({ loading: true, error: '', data: [] });
    const [revision, setRevision] = useState(0);
    const [editor, setEditor] = useState(null);
    const [busy, setBusy] = useState(false);
    const [uncertain, setUncertain] = useState(false);
    const pending = useRef(null);
    const lock = useRef(false);
    const alive = useRef(true);
    useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
    useEffect(() => {
        const tick = () => { if (!document.hidden && !lock.current) setRevision(value => value + 1); };
        const timer = setInterval(tick, 60000); document.addEventListener('visibilitychange', tick);
        return () => { clearInterval(timer); document.removeEventListener('visibilitychange', tick); };
    }, []);
    useEffect(() => {
        if (!userId) return;
        const controller = new AbortController();
        apiData('my-return-plans', {}, { signal: controller.signal }).then(result => {
            if (!Array.isArray(result.data) || !result.clock?.date) throw new Error('تعذّر قراءة خطط العودة. حاول التحديث.');
            if (!controller.signal.aborted) setState({ ...result, loading: false, error: '' });
        }).catch(error => { if (!controller.signal.aborted) setState({ loading: false, error: error.message, data: [] }); });
        return () => controller.abort();
    }, [userId, revision]);
    const save = async event => {
        event.preventDefault(); if (lock.current) return;
        if (!uncertain) pending.current = { date: editor.date, expected_finish: editor.time };
        lock.current = true; setBusy(true);
        try {
            await mutate('return-finish-save', pending.current);
            if (alive.current) { setUncertain(false); setEditor(null); setRevision(value => value + 1); toast.success('تم حفظ وقت انتهاء دوامك؛ يراجعه المشرف ضمن التخطيط'); }
        } catch (error) { if (alive.current) { setUncertain(!error.status || error.status >= 500 && error.code !== 'RETURN_PLANNING_SETUP_REQUIRED'); toast.error(error.message); } }
        finally { lock.current = false; if (alive.current) setBusy(false); }
    };
    const days = compact ? state.data.slice(0, 3) : state.data;
    return <section id="return-planning" dir="rtl" className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 text-right shadow-sm"><header className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-bold text-slate-900">خطّط لعودتك مسبقاً</h2><button type="button" disabled={busy || uncertain} onClick={() => setRevision(value => value + 1)} className="min-h-11 px-2 text-xs font-semibold text-blue-600 disabled:opacity-40">تحديث</button></header><p className="text-sm leading-7 text-slate-500">حدد وقت انتهاء دوامك لكل يوم موافق عليه. نستخدم وقت العودة المسجّل بالحجز أولاً، ويمكنك تحديثه هنا دون تغيير الذهاب. يوم الرحلة يبقى زر «أنهيت دوامي» ضرورياً.</p>
        {state.loading ? <p role="status" className="p-4 text-sm text-slate-500">جارٍ تحميل أيامك…</p> : state.error ? <p role="alert" className="rounded-xl bg-amber-50 p-4 text-sm leading-7 text-amber-900">{state.error}</p> : !days.length ? <div className="rounded-xl bg-slate-50 p-4 text-sm leading-7 text-slate-500">لا توجد أيام مؤهلة خلال الثلاثين يوماً القادمة. تظهر بعد الموافقة على الحجز.<Link href="/student/request" className="block min-h-11 py-2 font-semibold text-blue-600">فتح حجوزاتي ←</Link></div> : <div className="space-y-3">{days.map(day => <article key={day.date} className="rounded-xl border border-slate-200 p-4"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-bold text-slate-800">{day.date === state.clock.date ? 'اليوم — ' : ''}{day.date}</h3><button type="button" disabled={busy || uncertain || day.assigned || !day.eligible} onClick={() => setEditor({ date: day.date, time: day.expected_finish?.slice(0, 5) || '' })} className="min-h-11 rounded-lg bg-blue-50 px-3 text-xs font-semibold text-blue-700 disabled:opacity-40">{day.expected_finish ? 'تعديل وقتي' : 'حدد وقت انتهاء الدوام'}</button></div><p className="mt-2 text-sm text-slate-600">انتهاء الدوام المتوقع: <strong>{clock12(day.expected_finish)}</strong></p><p className="mt-1 text-xs leading-7 text-slate-500">{day.assigned ? 'تم توزيعك فعلياً؛ التعديل بالتواصل مع المشرف.' : !day.eligible ? 'الحجز يحتاج مراجعة المشرف.' : day.plan?.needsReview ? 'تغيّرت بياناتك بعد التخطيط؛ بانتظار مراجعة المشرف. لا تعتمد الموعد السابق.' : day.plan ? planSummary(day.plan) : 'لم يضع المشرف خطة عودة لك بعد.'}</p>{day.plan && !day.plan.needsReview && day.plan.note && <p className="mt-1 text-xs leading-7 text-blue-700">{latinDigits(day.plan.note)}</p>}</article>)}</div>}
        {editor && <form onSubmit={save} className="space-y-3 rounded-xl bg-blue-50 p-4"><label className="block text-xs leading-7 text-blue-900">وقت انتهاء الدوام في {editor.date} — بتوقيت دمشق<TimePicker  required value={editor.time} disabled={busy || uncertain} onChange={event => setEditor({ ...editor, time: event.target.value })} className="mt-2 min-h-12 w-full rounded-xl border border-blue-100 bg-white px-3 text-sm disabled:opacity-50" /></label><p className="text-xs leading-7 text-blue-800">تغيير الوقت لا ينقلك تلقائياً؛ سيراجع المشرف الخطة. لا توجد عملية مالية.</p>{uncertain && <p role="alert" className="text-xs leading-7 text-amber-900">تعذّر تأكيد الاستجابة. أعد حفظ الطلب نفسه قبل تعديله.</p>}<div className="flex flex-wrap gap-2"><button type="submit" disabled={busy} className="min-h-11 rounded-xl bg-blue-600 px-4 text-sm font-bold text-white disabled:opacity-40">{busy ? 'جارٍ الحفظ…' : uncertain ? 'إعادة تأكيد الحفظ نفسه' : 'حفظ وقتي'}</button><button type="button" disabled={busy || uncertain} onClick={() => setEditor(null)} className="min-h-11 px-3 text-sm text-blue-700 disabled:opacity-40">إلغاء</button></div></form>}
        {compact && <Link href="/student/return#return-planning" className="inline-flex min-h-11 items-center text-sm font-semibold text-blue-600">كل مواعيدي وخطط العودة ←</Link>}
    </section>;
}
export default function StudentReturnPlanning({ compact = false }) {
    const userId = useUserStore(state => state.user?.id);
    return <Content key={userId || 'guest'} userId={userId} compact={compact} />;
}
