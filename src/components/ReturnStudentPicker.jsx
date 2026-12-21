'use client';
import { useState } from 'react';
import { CheckCircle2, Clock3, GraduationCap, Search, Users } from 'lucide-react';
import ModernSelect from './ui/ModernSelect';
import { confirmationLabel, filterReturnBoard } from '@/lib/return-board.mjs';

const filters = [
    { value: 'all', title: 'كل الطلاب', detail: 'المسجلون في ذهاب اليوم', icon: Users },
    { value: 'confirmed', title: 'أكدوا انتهاء الدوام', detail: 'من الأقدم إلى الأحدث', icon: CheckCircle2 },
    { value: 'campus', title: 'ما زالوا بالجامعة', detail: 'لم يؤكدوا ولم يوزعوا للعودة', icon: GraduationCap },
];
const control = 'mt-2 min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700 outline-none focus:ring-2 focus:ring-blue-500';

export default function ReturnStudentPicker({ students, selected, setSelected }) {
    const [status, setStatus] = useState('all');
    const [q, setQ] = useState('');
    const [university, setUniversity] = useState('');
    const base = filterReturnBoard(students, { university, q });
    const visible = filterReturnBoard(students, { status, university, q });
    const selectable = visible.filter(student => !student.assigned);
    const chosen = new Set(selected);
    const allVisibleSelected = selectable.length > 0 && selectable.every(student => chosen.has(student.student_id));
    const hidden = selected.filter(id => !visible.some(student => student.student_id === id)).length;
    const universities = [...new Map(students.filter(student => student.profiles?.university_id).map(student => [student.profiles.university_id, student.profiles.universities?.name || 'جامعة غير محددة'])).entries()].sort((a, b) => a[1].localeCompare(b[1], 'ar'));
    const reset = () => { setStatus('all'); setUniversity(''); setQ(''); };
    const toggle = student => {
        if (student.assigned) return;
        setSelected(previous => previous.includes(student.student_id) ? previous.filter(id => id !== student.student_id) : [...previous, student.student_id]);
    };
    const toggleVisible = () => setSelected(previous => {
        const next = new Set(previous);
        for (const student of selectable) { if (allVisibleSelected) next.delete(student.student_id); else next.add(student.student_id); }
        return [...next];
    });

    return <section aria-labelledby="return-students-heading" className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="space-y-4 border-b border-slate-100 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 id="return-students-heading" className="font-bold text-slate-900">١. اختر طلاب العودة</h2><p className="mt-1 text-xs leading-6 text-slate-500">ابدأ بالمؤكدين حسب وقت التأكيد، أو أضف طالبًا بعد التواصل معه إن كان غير متصل.</p></div><span className="rounded-xl bg-blue-50 px-3 py-2 text-sm font-bold text-blue-700">{selected.length} مختار</span></div>
            <div role="group" aria-label="تصفية الطلاب حسب انتهاء الدوام" className="grid grid-cols-3 gap-2">
                {filters.map(({ value, title, detail, icon: Icon }) => {
                    const count = filterReturnBoard(base, { status: value }).length;
                    const active = status === value;
                    return <button key={value} type="button" aria-pressed={active} onClick={() => setStatus(value)} className={`flex min-h-24 flex-col items-center gap-2 rounded-xl border p-3 text-center transition focus-visible:outline-2 focus-visible:outline-blue-500 sm:min-h-20 sm:flex-row sm:gap-3 sm:text-right ${active ? 'border-blue-600 bg-blue-600 text-white shadow-sm' : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-blue-300'}`}><Icon size={20} className="hidden shrink-0 sm:block" /><span className="min-w-0 flex-1"><span className="block text-xs font-bold">{title}</span><span className={`mt-1 hidden text-[10px] sm:block ${active ? 'text-blue-100' : 'text-slate-400'}`}>{detail}</span></span><span className="text-lg font-bold tabular-nums">{count}</span></button>;
                })}
            </div>
            <div className="grid gap-3 sm:grid-cols-2"><label className="text-xs font-medium text-slate-500"><span className="flex items-center gap-2"><Search size={14} />ابحث عن طالب</span><input type="search" value={q} onChange={event => setQ(event.target.value)} placeholder="اسم الطالب…" className={control} /></label><label className="text-xs font-medium text-slate-500">الجامعة<ModernSelect value={university} onChange={event => setUniversity(event.target.value)} className={control}><option value="">كل الجامعات</option>{universities.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</ModernSelect></label></div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs"><p role="status" className="leading-6 text-slate-500">{visible.length} طالب ظاهر{hidden > 0 ? ` · ${hidden} من المختارين خارج الفلاتر` : ''}</p><div className="flex flex-wrap gap-3"><button type="button" disabled={!selectable.length} onClick={toggleVisible} className="min-h-10 font-semibold text-blue-700 disabled:opacity-40">{allVisibleSelected ? 'إلغاء تحديد الظاهر' : 'تحديد الظاهر'}</button>{selected.length > 0 && <button type="button" onClick={() => setSelected([])} className="min-h-10 text-slate-500">مسح الاختيار</button>}{(q || university || status !== 'all') && <button type="button" onClick={reset} className="min-h-10 text-slate-500">مسح الفلاتر</button>}</div></div>
            <p className="rounded-xl bg-slate-50 px-3 py-2 text-[11px] leading-6 text-slate-500">الأوقات بتوقيت دمشق. المؤكدون مرتّبون من الأقدم إلى الأحدث، والتأكيدات القديمة دون وقت محفوظ تظهر أخيرًا. «بالجامعة» تصنيف حسب حالة التأكيد والتوزيع، وليس إثبات موقع الطالب.</p>
        </div>
        {!visible.length ? <div className="p-8 text-center"><Users size={30} className="mx-auto text-slate-300" /><h3 className="mt-3 text-sm font-semibold text-slate-700">{students.length ? 'لا يوجد طلاب مطابقون لهذه الفلاتر' : 'لا يوجد طلاب مسجلون في ذهاب اليوم'}</h3>{students.length > 0 && <button type="button" onClick={reset} className="mt-2 min-h-11 text-xs font-semibold text-blue-700">عرض كل الطلاب</button>}</div> : <div className="grid max-h-[34rem] gap-3 overflow-y-auto overscroll-contain p-4 sm:grid-cols-2 sm:p-5">
            {visible.map(student => <label key={student.student_id} className={`flex min-h-28 items-start gap-3 rounded-xl border p-4 transition ${student.assigned ? 'cursor-default border-slate-100 bg-slate-50' : chosen.has(student.student_id) ? 'cursor-pointer border-blue-500 bg-blue-50 ring-1 ring-blue-100' : 'cursor-pointer border-slate-200 hover:border-blue-300'}`}><input type="checkbox" disabled={student.assigned} checked={chosen.has(student.student_id)} onChange={() => toggle(student)} className="mt-1 h-5 w-5 shrink-0 accent-blue-600 disabled:opacity-40" /><span className="min-w-0 flex-1"><span className="mb-2 flex flex-wrap gap-1.5"><span className={`rounded-lg px-2 py-1 text-[10px] font-medium ${student.ready ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'}`}>{student.ready ? 'أكد انتهاء دوامه' : 'لم يؤكد انتهاء دوامه'}</span>{student.assigned && <span className="rounded-lg bg-slate-200 px-2 py-1 text-[10px] text-slate-600">موزّع للعودة</span>}</span><strong className="block break-words text-sm text-slate-800">{student.profiles?.full_name || 'اسم غير متاح'}</strong><span className="mt-1 block text-xs leading-6 text-slate-500">{student.profiles?.universities?.name || 'جامعة غير محددة'} · {student.profiles?.locations?.name || 'منطقة غير محددة'}</span>{student.ready && <span className="mt-2 flex items-start gap-1.5 text-[11px] leading-6 text-emerald-700"><Clock3 size={13} className="mt-1 shrink-0" /><span>التأكيد: {confirmationLabel(student.confirmed_at)}</span></span>}</span></label>)}
        </div>}
    </section>;
}
