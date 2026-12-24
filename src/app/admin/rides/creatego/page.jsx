'use client';
import { latinDigits, clock12 } from '@/lib/ui-format.mjs';
import TimePicker from '@/components/ui/TimePicker';

import BusName from '@/components/BusName';
import ModernSelect from '@/components/ui/ModernSelect';
import DatePicker from '@/components/ui/DatePicker';


import { useCallback, useEffect, useRef, useState } from 'react';
import { apiData } from '@/lib/api';
import { mutate } from '@/lib/mutations';
import { goCandidates, goFareEstimate } from '@/lib/go-ride.mjs';
import { CalendarDays, BusFront, Clock3, Repeat, SquareCheckBig, Search, RefreshCw, Users, AlertCircle, ChevronRight, ChevronLeft, Check, SlidersHorizontal, University, MapPin } from 'lucide-react';
import dayjs from 'dayjs';
import 'dayjs/locale/ar';
import toast from 'react-hot-toast';

const control = 'min-h-11 w-full min-w-0 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-800 outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50';

export default function CreateGoRidePage() {
    const [date, setDate] = useState(() => dayjs().format('YYYY-MM-DD'));
    const [students, setStudents] = useState([]);
    const [selected, setSelected] = useState([]);
    const [buses, setBuses] = useState([]);
    const [busId, setBusId] = useState('');
    const [time, setTime] = useState('07:30');
    const [repeat, setRepeat] = useState(1);
    const [search, setSearch] = useState('');
    const [university, setUniversity] = useState('');
    const [location, setLocation] = useState('');
    const [gender, setGender] = useState('');
    const [onlySelected, setOnlySelected] = useState(false);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [creating, setCreating] = useState(false);
    const submitting = useRef(false);
    const requestNumber = useRef(0);

    const load = useCallback(async signal => {
        const request = ++requestNumber.current;
        setLoading(true); setError('');
        const results = await Promise.allSettled([
            apiData('admin-go-candidates', { date }, { signal }),
            apiData('admin-available-buses', { date, type: 'go' }, { signal }),
        ]);
        if (signal?.aborted || request !== requestNumber.current) return null;
        const failed = results.find(result => result.status === 'rejected');
        if (failed) {
            setError(failed.reason.message || 'تعذّر تحميل بيانات الرحلة. حاول مجددًا.');
            setStudents([]); setBuses([]); setSelected([]); setBusId(''); setLoading(false);
            return false;
        }
        const candidates = goCandidates(results[0].value.data);
        const availableBuses = results[1].value.data;
        setStudents(candidates); setBuses(availableBuses);
        setSelected(current => current.filter(id => candidates.some(student => student.student_id === id)));
        setBusId(current => availableBuses.some(bus => bus.id === current && !bus.isUnavailable) ? current : '');
        setLoading(false);
        return true;
    }, [date]);

    useEffect(() => {
        const controller = new AbortController();
        setStudents([]); setBuses([]); setSelected([]); setBusId('');
        setSearch(''); setUniversity(''); setLocation(''); setGender(''); setOnlySelected(false);
        load(controller.signal);
        return () => { controller.abort(); requestNumber.current += 1; };
    }, [load]);

    const changeDate = value => {
        if (!value || value === date || submitting.current) return;
        requestNumber.current += 1;
        setLoading(true); setStudents([]); setSelected([]); setBusId(''); setDate(value);
    };
    const refresh = async () => {
        const ok = await load();
        if (ok === null) return;
        if (ok) toast.success('تم تحديث الطلبات والباصات', { id: 'go-refresh' });
        else toast.error('تعذّر تحديث البيانات. حاول مجددًا.', { id: 'go-refresh' });
    };
    const selectedIds = new Set(selected);
    const filtered = students.filter(student => {
        const profile = student.profiles;
        return (!search.trim() || profile?.full_name?.includes(search.trim())) &&
            (!university || profile?.universities?.name === university) &&
            (!location || profile?.locations?.name === location) &&
            (!gender || profile?.gender === gender) && (!onlySelected || selectedIds.has(student.student_id));
    });
    const options = field => [...new Set(students.map(student => student.profiles?.[field]?.name).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ar'));
    const visibleSelected = filtered.filter(student => selectedIds.has(student.student_id)).length;
    const allVisibleSelected = filtered.length > 0 && visibleSelected === filtered.length;
    const toggleVisible = () => setSelected(current => {
        const next = new Set(current);
        for (const student of filtered) { if (allVisibleSelected) next.delete(student.student_id); else next.add(student.student_id); }
        return [...next];
    });
    const toggle = id => setSelected(current => current.includes(id) ? current.filter(value => value !== id) : [...current, id]);
    const policyManaged = students.some(student => selected.includes(student.student_id) && student.finance);
    const estimate = policyManaged ? null : goFareEstimate(students, selected, repeat);
    const chosenBus = buses.find(bus => bus.id === busId && !bus.isUnavailable);
    const hasFilters = search || university || location || gender || onlySelected;
    const clearFilters = () => { setSearch(''); setUniversity(''); setLocation(''); setGender(''); setOnlySelected(false); };

    const createRide = async event => {
        event.preventDefault();
        if (submitting.current || loading) return;
        if (!date || !chosenBus || !time || !selected.length) { toast.error('اختر الباص والوقت وطالبًا واحدًا على الأقل.'); return; }
        submitting.current = true; setCreating(true);
        const notification = toast.loading('جارٍ إنشاء الرحلة…');
        try {
            await mutate('create-go', { date, time, bus_id: busId, students: selected, repeat });
            toast.success(repeat > 1 ? 'تم إنشاء الرحلات الأسبوعية بنجاح' : 'تم إنشاء الرحلة بنجاح', { id: notification });
            setSelected([]); setBusId('');
            await load();
        } catch (failure) {
            toast.error(failure.message || 'تعذّر إنشاء الرحلة. حاول مجددًا.', { id: notification });
        } finally { submitting.current = false; setCreating(false); }
    };

    return <form onSubmit={createRide} onKeyDown={event => { if (event.key === 'Enter' && event.target.tagName === 'INPUT') event.preventDefault(); }} className="min-h-[calc(100dvh-11rem)] space-y-4 text-right" dir="rtl">
        <header className="flex items-center gap-2.5 border-b border-slate-200 pb-3"><span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600"><SquareCheckBig aria-hidden="true" size={19} /></span><div className="min-w-0"><h1 className="text-lg font-bold text-slate-900">إنشاء رحلة ذهاب</h1><p className="mt-0.5 text-xs leading-5 text-slate-500">حدد الموعد والباص، ثم اختر الطلاب وراجع ملخص الرحلة</p></div></header>
        <fieldset disabled={creating} className="min-w-0 space-y-4 disabled:opacity-75">
            <section className="rounded-xl border border-slate-200 bg-white p-3" aria-labelledby="go-settings">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><h2 id="go-settings" className="flex items-center gap-2 text-[13px] font-bold text-slate-800"><span className="flex size-6 items-center justify-center rounded-md bg-blue-50 text-[11px] text-blue-700">1</span>بيانات الرحلة</h2><button type="button" disabled={loading} onClick={refresh} className="flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-xs text-slate-600 hover:bg-slate-50 disabled:opacity-50"><RefreshCw aria-hidden="true" size={15} className={loading ? 'motion-safe:animate-spin' : ''} />تحديث البيانات</button></div>
                <div className="grid grid-cols-2 gap-3 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)]">
                    <div className="col-span-2 min-w-0 sm:col-span-1"><label htmlFor="go-date" className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-700"><CalendarDays size={16} />تاريخ الرحلة</label><div className="flex items-center gap-1"><button type="button" aria-label="اليوم السابق" onClick={() => changeDate(dayjs(date).subtract(1, 'day').format('YYYY-MM-DD'))} className="flex size-11 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-50"><ChevronRight size={17} /></button><div className="min-w-0 flex-1"><DatePicker id="go-date"  required value={date} onChange={event => changeDate(event.target.value)} className={control} /></div><button type="button" aria-label="اليوم التالي" onClick={() => changeDate(dayjs(date).add(1, 'day').format('YYYY-MM-DD'))} className="flex size-11 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-50"><ChevronLeft size={17} /></button></div><div className="mt-1 flex gap-1">{[0, 1].map(offset => { const value = dayjs().add(offset, 'day').format('YYYY-MM-DD'); return <button key={offset} type="button" aria-pressed={date === value} onClick={() => changeDate(value)} className={`min-h-11 rounded-lg px-3 text-xs ${date === value ? 'bg-blue-50 font-semibold text-blue-700' : 'text-slate-500 hover:bg-slate-50'}`}>{offset ? 'غدًا' : 'اليوم'}</button>; })}</div></div>
                    <div className="col-span-2 min-w-0 sm:col-span-1"><label htmlFor="go-bus" className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-700"><BusFront size={16} />الباص</label><ModernSelect id="go-bus" required disabled={loading || !!error} value={busId} onChange={event => setBusId(event.target.value)} className={control}><option value="">{loading ? 'جارٍ تحميل الباصات…' : 'اختر الباص'}</option>{buses.map(bus => <option key={bus.id} value={bus.id} disabled={bus.isUnavailable}>{latinDigits(bus.name)}{bus.isUnavailable ? ' · غير متاح' : ''}</option>)}</ModernSelect><p className="mt-1.5 text-[11px] leading-5 text-slate-500">التوفر حسب يوم الرحلة الأولى{chosenBus && <span className="block"><BusName busId={chosenBus.id} name={chosenBus.name} /></span>}</p></div>
                    <div className="min-w-0"><label htmlFor="go-time" className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-700"><Clock3 size={16} />وقت الانطلاق</label><TimePicker id="go-time"  required value={time} onChange={event => setTime(event.target.value)} className={control} /></div>
                    <div className="min-w-0"><label htmlFor="go-repeat" className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-700"><Repeat size={16} />التكرار الأسبوعي</label><ModernSelect id="go-repeat" value={repeat} onChange={event => setRepeat(Number(event.target.value))} className={control}>{[1, 2, 3, 4].map(value => <option key={value} value={value}>{value === 1 ? 'رحلة واحدة' : value + ' رحلات · أسبوعيًا'}</option>)}</ModernSelect><p className="mt-1.5 text-[11px] leading-5 text-slate-500">نفس الطلاب والموعد كل 7 أيام</p></div>
                </div>
            </section>

            <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_19rem]">
            <section className="min-w-0 space-y-2.5" aria-labelledby="go-students" aria-busy={loading}>
                <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3"><div className="flex flex-wrap items-center justify-between gap-2"><h2 id="go-students" className="flex items-center gap-2 text-[13px] font-bold text-slate-800"><span className="flex size-6 items-center justify-center rounded-md bg-blue-50 text-[11px] text-blue-700">2</span>اختيار الطلاب</h2><span role="status" className="text-[11px] text-slate-500">{loading ? 'جارٍ تحميل الطلبات…' : error ? 'تعذّر التحميل' : students.length + ' طالب متاح · ' + selected.length + ' محدد'}</span></div><p className="text-[11px] leading-5 text-slate-500">تظهر الطلبات المعتمدة لهذا اليوم التي لم تُوزع على رحلة ذهاب.</p>
                    {!loading && !error && students.length > 0 && <><div className="relative"><Search aria-hidden="true" size={15} className="pointer-events-none absolute right-3 top-3.5 text-slate-400" /><input aria-label="البحث باسم الطالب" type="search" placeholder="ابحث باسم الطالب…" value={search} onChange={event => setSearch(event.target.value)} className={control + ' pr-9'} /></div>
                    <details className="group border-b border-slate-100 pb-1"><summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-xs font-semibold text-slate-600 [&::-webkit-details-marker]:hidden"><SlidersHorizontal aria-hidden="true" size={15} className="text-blue-600" />تصفية الطلاب{(university || location || gender) && <span className="rounded-md bg-blue-50 px-1.5 py-1 text-[10px] text-blue-700">{[university, location, gender].filter(Boolean).length} مفعّلة</span>}<ChevronLeft aria-hidden="true" size={14} className="mr-auto transition-transform group-open:-rotate-90" /></summary><div className="grid grid-cols-2 gap-2 pb-2 sm:grid-cols-3"><ModernSelect aria-label="تصفية حسب الجامعة" value={university} onChange={event => setUniversity(event.target.value)} className={control}><option value="">كل الجامعات</option>{options('universities').map(value => <option key={value}>{value}</option>)}</ModernSelect><ModernSelect aria-label="تصفية حسب المنطقة" value={location} onChange={event => setLocation(event.target.value)} className={control}><option value="">كل المناطق</option>{options('locations').map(value => <option key={value}>{value}</option>)}</ModernSelect><div className="col-span-2 min-w-0 sm:col-span-1"><ModernSelect aria-label="تصفية حسب الجنس" value={gender} onChange={event => setGender(event.target.value)} className={control}><option value="">الجميع</option><option value="male">ذكور</option><option value="female">إناث</option></ModernSelect></div></div></details>
                    <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]"><label className="flex min-h-11 cursor-pointer items-center gap-2 text-slate-600"><input type="checkbox" checked={onlySelected} onChange={event => setOnlySelected(event.target.checked)} className="h-4 w-4 accent-blue-600" />عرض المحددين فقط</label><div className="flex flex-wrap items-center gap-2"><span className="text-slate-400">{filtered.length} نتيجة</span>{hasFilters && <button type="button" onClick={clearFilters} className="min-h-11 text-slate-500 hover:text-blue-600">مسح الفلاتر</button>}<button type="button" disabled={!filtered.length} onClick={toggleVisible} className="min-h-11 font-semibold text-blue-600 disabled:opacity-40">{allVisibleSelected ? 'إلغاء تحديد الظاهر' : 'تحديد الظاهر'}</button>{selected.length > 0 && <a href="#go-summary" className="inline-flex min-h-11 items-center gap-1 font-semibold text-blue-600 hover:underline xl:hidden">مراجعة المحددين<ChevronLeft aria-hidden="true" size={13} /></a>}</div></div></>}
                </div>
                {loading ? <div className="grid gap-2 min-[420px]:grid-cols-2 2xl:grid-cols-3" aria-hidden="true">{[0, 1, 2, 3].map(index => <div key={index} className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-3 motion-safe:animate-pulse"><div className="h-5 w-5 rounded bg-slate-200" /><div className="h-4 w-1/3 rounded bg-slate-200" /><div className="mr-auto h-4 w-16 rounded bg-slate-200" /></div>)}</div>
                    : error ? <div role="alert" className="rounded-xl border border-red-100 bg-white p-6 text-center"><AlertCircle size={28} className="mx-auto mb-3 text-red-400" /><h3 className="font-semibold text-slate-800">تعذّر تحميل بيانات الرحلة</h3><p className="mt-2 text-sm text-slate-500">{error}</p><button type="button" onClick={refresh} className="mt-4 min-h-11 rounded-xl bg-red-50 px-4 text-sm font-semibold text-red-700">إعادة المحاولة</button></div>
                    : !students.length ? <div className="rounded-xl border border-dashed border-slate-200 bg-white px-4 py-6 text-center"><Users size={32} className="mx-auto mb-4 text-slate-300" /><h3 className="font-semibold text-slate-800">لا يوجد طلاب متاحون لهذا اليوم</h3><p className="mt-2 text-sm text-slate-500">قد تكون الطلبات موزعة بالفعل، أو لم تُعتمد طلبات لهذا التاريخ. جرّب يومًا آخر.</p></div>
                    : !filtered.length ? <div className="rounded-xl border border-dashed border-slate-200 bg-white p-6 text-center"><p className="text-sm text-slate-600">لا توجد نتائج تطابق الفلاتر الحالية</p><button type="button" onClick={clearFilters} className="mt-3 min-h-11 text-sm font-semibold text-blue-600">عرض جميع الطلاب</button></div>
                    : <ul className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2 2xl:grid-cols-3">{filtered.map(student => <li key={student.student_id} className="min-w-0"><label className={`flex h-full min-h-11 cursor-pointer items-start gap-2 rounded-xl border p-3 transition-colors ${selectedIds.has(student.student_id) ? 'border-blue-300 bg-blue-50/70' : 'border-slate-200 bg-white hover:border-blue-300'}`}><input type="checkbox" checked={selectedIds.has(student.student_id)} onChange={() => toggle(student.student_id)} className="mt-1 size-4 shrink-0 accent-blue-600" aria-label={'اختيار ' + (student.profiles?.full_name || 'الطالب')} /><div className="min-w-0 flex-1"><div className="flex flex-wrap items-start justify-between gap-1"><p className="min-w-0 break-words text-xs font-semibold leading-5 text-slate-800">{latinDigits(student.profiles?.full_name || 'طالب بدون اسم')}</p><span className="inline-flex shrink-0 items-center gap-1 text-[10px] tabular-nums text-slate-500"><Clock3 aria-hidden="true" size={12} /><span dir="ltr">{clock12(student.ride_request_timings?.go_time)}</span></span></div><div className="mt-1.5 space-y-0.5 text-[11px] leading-5 text-slate-500"><p className="flex items-start gap-1"><University aria-hidden="true" size={12} className="mt-1 shrink-0 text-indigo-500" /><span className="min-w-0 break-words">{latinDigits(student.profiles?.universities?.name || 'جامعة غير محددة')}</span></p><p className="flex flex-wrap items-start gap-x-2 gap-y-0.5"><span className="flex min-w-0 items-start gap-1"><MapPin aria-hidden="true" size={12} className="mt-1 shrink-0 text-rose-500" /><span className="min-w-0 break-words">{latinDigits(student.profiles?.locations?.name || 'منطقة غير محددة')}</span></span><span className="text-[10px] text-slate-500">{student.profiles?.gender === 'male' ? 'ذكر' : student.profiles?.gender === 'female' ? 'أنثى' : 'الجنس غير محدد'}</span></p></div></div></label></li>)}</ul>}
            </section>

            <section aria-labelledby="go-summary" className="min-w-0 rounded-xl border border-slate-200 bg-white p-3 xl:sticky xl:top-24">
                <h2 id="go-summary" tabIndex={-1} className="flex scroll-mt-24 items-center gap-2 text-[13px] font-bold text-slate-800"><span className="flex size-6 items-center justify-center rounded-md bg-blue-50 text-[11px] text-blue-700">3</span>مراجعة وإنشاء</h2>
                <dl className="mt-3 space-y-1.5 text-xs"><div className="flex items-center justify-between gap-2"><dt className="flex items-center gap-1.5 text-slate-500"><Users aria-hidden="true" size={14} />الطلاب المحددون</dt><dd className="font-semibold tabular-nums text-blue-700">{selected.length} طالب</dd></div><div className="flex items-center justify-between gap-2"><dt className="flex shrink-0 items-center gap-1.5 text-slate-500"><BusFront aria-hidden="true" size={14} />الباص</dt><dd className="min-w-0 break-words text-slate-700">{chosenBus ? <BusName busId={chosenBus.id} name={chosenBus.name} className="min-w-0 break-words text-xs" /> : 'لم يُحدد الباص'}</dd></div><div className="flex items-center justify-between gap-2"><dt className="flex items-center gap-1.5 text-slate-500"><Clock3 aria-hidden="true" size={14} />الانطلاق</dt><dd dir="ltr" className="font-semibold tabular-nums text-slate-700">{clock12(time)}</dd></div><div className="flex items-center justify-between gap-2"><dt className="flex items-center gap-1.5 text-slate-500"><Repeat aria-hidden="true" size={14} />عدد الرحلات</dt><dd className="font-semibold tabular-nums text-slate-700">{repeat}</dd></div></dl>
                <div className="mt-3 border-t border-slate-100 pt-3"><p className="text-[11px] text-slate-500">{policyManaged ? 'الخصم حسب سياسة كل يوم' : 'إجمالي الخصم التقديري لكل الرحلات'}</p><p className="mt-1 text-xs font-bold leading-6 text-blue-700">{policyManaged ? 'يعتمد على الخصومات المسجلة وحدث الخصم' : estimate === null ? 'غير متاح لوجود أجرة غير محددة' : estimate.toLocaleString('ar-SY-u-nu-latn') + ' ل.س'}</p></div>
                <div className="mt-2 flex flex-wrap gap-1.5">{Array.from({ length: repeat }, (_, index) => <span key={index} className="rounded-md bg-slate-50 px-2 py-1 text-[11px] text-slate-600">{dayjs(date).add(index * 7, 'day').locale('ar').format('dddd، D MMMM')}</span>)}</div>
                <p className="mt-3 text-[11px] leading-5 text-slate-500">الحجوزات الجديدة تعتمد سياسة وأجرة اليوم المحفوظتين، ولا يتكرر خصم المدفوع. التكرار لها يحتاج حجزًا مقبولًا لكل تاريخ. الحجوزات القديمة تحتفظ بقواعدها الحالية.</p>
                {selected.length > 0 && <button type="button" onClick={() => setSelected([])} className="mt-2 min-h-11 text-xs text-slate-500 hover:text-red-600">إلغاء تحديد جميع الطلاب ({selected.length})</button>}
                <button type="submit" disabled={loading || !!error || !chosenBus || !selected.length || !time} className="mt-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold leading-5 text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500">{creating ? <RefreshCw aria-hidden="true" size={16} className="motion-safe:animate-spin" /> : <Check aria-hidden="true" size={16} />}{creating ? 'جارٍ إنشاء الرحلة…' : repeat > 1 ? 'إنشاء ' + repeat + ' رحلات حسب سياسة الحجز' : 'إنشاء الرحلة حسب سياسة الحجز'}</button>
                {!selected.length && <p className="mt-2 text-center text-xs text-slate-400">اختر طالبًا واحدًا على الأقل للمتابعة</p>}
            </section>
            </div>
        </fieldset>
    </form>;
}
