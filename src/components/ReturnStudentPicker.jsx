'use client';
import { latinDigits } from '@/lib/ui-format.mjs';
import { useState } from 'react';
import { BusFront, CheckCircle2, Clock3, GraduationCap, Search, Users, UserMinus, RotateCcw, MapPin, ChevronLeft } from 'lucide-react';
import ModernSelect from './ui/ModernSelect';
import { confirmationLabel, filterReturnBoard, returnBoardStatus } from '@/lib/return-board.mjs';

const filters = [
    { value: 'confirmed', title: 'جاهزون للتوزيع', badge: 'أنهى دوامه · ينتظر التوزيع', detail: 'أكدوا انتهاء الدوام ولم يضافوا لعودة؛ الأقدم أولًا.', icon: CheckCircle2, tone: 'border-emerald-200 bg-emerald-50 text-emerald-800', activeTone: 'border-emerald-600 bg-emerald-600 text-white' },
    { value: 'campus', title: 'لم يؤكدوا الانتهاء', badge: 'لم يؤكد انتهاء دوامه', detail: 'لم يؤكدوا الانتهاء ولم يوزعوا؛ يمكن إضافتهم بعد التواصل.', icon: GraduationCap, tone: 'border-amber-200 bg-amber-50 text-amber-900', activeTone: 'border-amber-600 bg-amber-600 text-white' },
    { value: 'assigned', title: 'موزعون للعودة', badge: 'مضاف لرحلة عودة', detail: 'أضيفوا بالفعل لرحلة عودة اليوم؛ لا يمكن اختيارهم مرة ثانية. التوزيع لا يثبت اكتمال الوصول.', icon: BusFront, tone: 'border-blue-200 bg-blue-50 text-blue-800', activeTone: 'border-blue-600 bg-blue-600 text-white' },
    { value: 'excluded', title: 'خارج العودة', badge: 'خارج العودة اليوم', detail: 'استبعدهم المشرف لهذا اليوم؛ أعدهم للقائمة قبل توزيعهم.', icon: UserMinus, tone: 'border-slate-200 bg-slate-100 text-slate-700', activeTone: 'border-slate-700 bg-slate-700 text-white' },
    { value: 'all', title: 'الكل', detail: 'جميع طلاب ذهاب اليوم؛ لكل طالب حالة واحدة واضحة.', icon: Users, tone: 'border-slate-200 bg-white text-slate-700', activeTone: 'border-slate-700 bg-slate-700 text-white' },
];
const control = 'mt-1.5 min-h-11 w-full min-w-0 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700 outline-none focus:ring-2 focus:ring-blue-500';

export default function ReturnStudentPicker({ students, selected, setSelected, onExclude }) {
    const [status, setStatus] = useState('confirmed');
    const [q, setQ] = useState('');
    const [university, setUniversity] = useState('');
    const base = filterReturnBoard(students, { university, q });
    const currentFilter = filters.find(filter => filter.value === status);
    const visible = filterReturnBoard(students, { status, university, q });
    const selectable = visible.filter(student => !student.assigned && !student.excluded);
    const chosen = new Set(selected);
    const allVisibleSelected = selectable.length > 0 && selectable.every(student => chosen.has(student.student_id));
    const hidden = selected.filter(id => !visible.some(student => student.student_id === id)).length;
    const universities = [...new Map(students.filter(student => student.profiles?.university_id).map(student => [student.profiles.university_id, student.profiles.universities?.name || 'جامعة غير محددة'])).entries()].sort((a, b) => a[1].localeCompare(b[1], 'ar'));
    const reset = () => { setStatus('all'); setUniversity(''); setQ(''); };
    const toggle = student => {
        if (student.assigned || student.excluded) return;
        setSelected(previous => previous.includes(student.student_id) ? previous.filter(id => id !== student.student_id) : [...previous, student.student_id]);
    };
    const toggleVisible = () => setSelected(previous => {
        const next = new Set(previous);
        for (const student of selectable) { if (allVisibleSelected) next.delete(student.student_id); else next.add(student.student_id); }
        return [...next];
    });

    return <section aria-labelledby="return-students-heading" className="min-w-0 space-y-2.5">
        <div className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-3">
            <div className="flex flex-wrap items-center justify-between gap-2"><h2 id="return-students-heading" className="flex items-center gap-2 text-[13px] font-bold text-slate-800"><span className="flex size-6 items-center justify-center rounded-md bg-blue-50 text-[11px] text-blue-700">1</span>اختر طلاب العودة</h2><span className="rounded-md bg-blue-50 px-2 py-1 text-[11px] font-semibold text-blue-700">{selected.length} مختار</span></div><p className="text-[11px] leading-5 text-slate-500">ابدأ بالمؤكدين حسب وقت التأكيد، أو أضف طالبًا بعد التواصل معه إن كان غير متصل.</p>
            <div role="group" aria-label="تصفية الطلاب حسب انتهاء الدوام" className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 2xl:grid-cols-5">
                {filters.map(({ value, title, detail, icon: Icon, tone, activeTone }) => {
                    const count = filterReturnBoard(base, { status: value }).length;
                    const active = status === value;
                    return <button key={value} type="button" aria-pressed={active} onClick={() => setStatus(value)} title={detail} className={`flex min-h-11 min-w-0 items-center gap-1.5 rounded-lg border px-2 py-1.5 text-[11px] font-semibold leading-5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 ${active ? activeTone : tone + ' hover:border-slate-400'}`}><Icon aria-hidden="true" size={14} className="shrink-0" /><span className="min-w-0 flex-1 text-right">{title}</span><span className="shrink-0 rounded-md bg-black/5 px-1.5 py-0.5 text-[10px] tabular-nums">{count}</span></button>;
                })}
            </div>
            <p role="status" className={`rounded-lg px-2 py-1.5 text-[11px] leading-5 ${currentFilter.tone}`}><strong>{currentFilter.title}:</strong> {currentFilter.detail}{(q || university) && <span className="block">الأعداد محسوبة ضمن البحث والجامعة المختارين.</span>}</p>
            <div className="grid grid-cols-2 gap-2"><label className="min-w-0 text-[11px] font-medium text-slate-500"><span className="flex items-center gap-2"><Search size={14} />ابحث عن طالب</span><input type="search" value={q} onChange={event => setQ(event.target.value)} placeholder="اسم الطالب…" className={control} /></label><label className="min-w-0 text-[11px] font-medium text-slate-500">الجامعة<ModernSelect value={university} onChange={event => setUniversity(event.target.value)} className={control}><option value="">كل الجامعات</option>{universities.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</ModernSelect></label></div>
            <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]"><p role="status" className="leading-5 text-slate-500">{visible.length} طالب ظاهر{hidden > 0 ? ` · ${hidden} من المختارين خارج الفلاتر` : ''}</p><div className="flex flex-wrap gap-2"><button type="button" disabled={!selectable.length} onClick={toggleVisible} className="min-h-11 font-semibold text-blue-700 disabled:opacity-40">{allVisibleSelected ? 'إلغاء تحديد الظاهر' : 'تحديد الظاهر'}</button>{selected.length > 0 && <button type="button" onClick={() => setSelected([])} className="min-h-11 text-slate-500">مسح الاختيار</button>}{(q || university || status !== 'all') && <button type="button" onClick={reset} className="min-h-11 text-slate-500">مسح الفلاتر</button>}{selected.length > 0 && <a href="#return-settings" className="inline-flex min-h-11 items-center gap-1 font-semibold text-blue-600 hover:underline xl:hidden">متابعة التوزيع<ChevronLeft aria-hidden="true" size={13} /></a>}</div></div>
            <details className="group border-t border-slate-100"><summary className="flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-[11px] font-semibold text-slate-500 [&::-webkit-details-marker]:hidden">كيف تُقرأ حالات العودة؟<ChevronLeft aria-hidden="true" size={13} className="mr-auto transition-transform group-open:-rotate-90" /></summary><p className="pb-2 text-[11px] leading-5 text-slate-500">الأوقات بتوقيت دمشق. المؤكدون مرتّبون من الأقدم إلى الأحدث، والتأكيدات القديمة دون وقت محفوظ تظهر أخيرًا. عدم التأكيد لا يثبت أن الطالب لا يزال بالجامعة. «موزعون للعودة» يعني وجوده على رحلة، وليس تأكيد وصوله.</p></details>
        </div>
        {!visible.length ? <div className="rounded-xl border border-dashed border-slate-200 bg-white p-5 text-center"><Users aria-hidden="true" size={24} className="mx-auto text-slate-300" /><h3 className="mt-2 text-xs font-semibold leading-5 text-slate-700">{students.length ? `لا يوجد طلاب في قائمة «${currentFilter.title}» ضمن الفلاتر الحالية` : 'لا يوجد طلاب مسجلون في ذهاب اليوم'}</h3>{students.length > 0 && <button type="button" onClick={reset} className="mt-2 min-h-11 text-xs font-semibold text-blue-700">عرض كل الطلاب</button>}</div> : <div className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-2 2xl:grid-cols-3">
            {visible.map(student => <article key={student.student_id} className={`flex min-w-0 flex-col gap-2 rounded-xl border p-2.5 transition-colors ${student.assigned || student.excluded ? 'border-slate-200 bg-slate-50' : chosen.has(student.student_id) ? 'border-blue-300 bg-blue-50/70' : 'border-slate-200 bg-white hover:border-blue-300'}`}><label className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-start gap-2"><input type="checkbox" aria-label={"اختيار " + (student.profiles?.full_name || "الطالب")} disabled={student.assigned || student.excluded} checked={chosen.has(student.student_id)} onChange={() => toggle(student)} className="mt-1 size-4 shrink-0 accent-blue-600 disabled:opacity-40" /><span className="min-w-0 flex-1"><strong className="block break-words text-xs leading-5 text-slate-800">{latinDigits(student.profiles?.full_name || 'اسم غير متاح')}</strong><span className={`mt-1 inline-flex rounded-md px-1.5 py-1 text-[10px] font-semibold leading-4 ${filters.find(filter => filter.value === returnBoardStatus(student)).tone}`}>{filters.find(filter => filter.value === returnBoardStatus(student)).badge}</span><span className="mt-1.5 block space-y-0.5 text-[11px] leading-5 text-slate-500"><span className="flex items-start gap-1"><GraduationCap aria-hidden="true" size={12} className="mt-1 shrink-0 text-indigo-500" /><span className="min-w-0 break-words">{latinDigits(student.profiles?.universities?.name || 'جامعة غير محددة')}</span></span><span className="flex items-start gap-1"><MapPin aria-hidden="true" size={12} className="mt-1 shrink-0 text-rose-500" /><span className="min-w-0 break-words">{latinDigits(student.profiles?.locations?.name || 'منطقة غير محددة')}</span></span></span>{student.ready && <span className="mt-1.5 flex items-start gap-1 text-[10px] leading-5 text-emerald-700"><Clock3 aria-hidden="true" size={12} className="mt-1 shrink-0" /><span>التأكيد: {confirmationLabel(student.confirmed_at)}</span></span>}</span></label>{!student.assigned && onExclude && <button type="button" onClick={() => onExclude(student)} aria-haspopup="dialog" aria-label={`${student.excluded ? "إعادة" : "استبعاد"} ${latinDigits(student.profiles?.full_name || "الطالب")} ${student.excluded ? "لقائمة العودة" : "من عودة اليوم"}`} className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border-t border-slate-100 px-1 py-1 text-[11px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 ${student.excluded ? "text-emerald-700 hover:bg-emerald-50" : "text-amber-800 hover:bg-amber-50"}`}>{student.excluded ? <RotateCcw aria-hidden="true" size={14} /> : <UserMinus aria-hidden="true" size={14} />}{student.excluded ? "إعادته للقائمة" : "خارج العودة اليوم"}</button>}</article>)}
        </div>}
    </section>;
}
