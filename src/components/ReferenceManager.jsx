'use client';
import { latinDigits } from '@/lib/ui-format.mjs';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BusFront, MapPin, University, Plus, Pencil, Search, RefreshCw, X, AlertCircle } from 'lucide-react';
import { apiData } from '@/lib/api';
import { mutate } from '@/lib/mutations';
import { useAdminPublicStore } from '@/store/adminPublicStore';
import toast from 'react-hot-toast';
import BusName from './BusName';
import BusPhotoField from './BusPhotoField';
import BusDirectoryView, { BusEditor } from './BusDirectoryView';
import { busPhone, busRecordError } from '@/lib/bus-details.mjs';
import { uploadBusPhotoFile } from '@/lib/bus-photo-upload';

const days = ['السبت', 'الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة'];
const configs = {
    buses: { title: 'الباصات', singular: 'باص', description: 'صور الباصات واللوحات والسعة وبيانات التواصل', Icon: BusFront },
    locations: { title: 'المناطق والأجور', singular: 'منطقة', description: 'مناطق الخدمة وأجرة كل منطقة', Icon: MapPin },
    universities: { title: 'الجامعات', singular: 'جامعة', description: 'الجامعات وأيام الدوام المعتمدة', Icon: University },
};
const empty = () => ({ name: '', capacity: '', driver_name: '', plate_number: '', phone: '', photo_path: null, fare: '', working_days: [] });
const control = 'mt-2 min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:ring-2 focus:ring-blue-500';

export default function ReferenceManager({ kind }) {
    const config = configs[kind];
    const { Icon } = config;
    const [rows, setRows] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [search, setSearch] = useState('');
    const [editor, setEditor] = useState(null);
    const [form, setForm] = useState(empty);
    const [saving, setSaving] = useState(false);
    const [formError, setFormError] = useState('');
    const [photoFile, setPhotoFile] = useState(null);
    const uploadedPhoto = useRef(null);
    const busy = useRef(false);
    const sequence = useRef(0);
    const editorRef = useRef(null);
    const alive = useRef(true);
    const notification = useRef(null);
    const load = useCallback(async signal => {
        const request = ++sequence.current;
        setLoading(true); setError('');
        try {
            const result = await apiData('options', {}, { signal });
            if (!alive.current || signal?.aborted || request !== sequence.current) return;
            setRows(result[kind]);
            useAdminPublicStore.setState(result);
        } catch (failure) { if (alive.current && !signal?.aborted && request === sequence.current) setError(failure.message || 'تعذّر تحميل البيانات. حاول مجددًا.'); }
        finally { if (alive.current && !signal?.aborted && request === sequence.current) setLoading(false); }
    }, [kind]);
    useEffect(() => {
        alive.current = true;
        const controller = new AbortController(); void load(controller.signal);
        return () => { alive.current = false; controller.abort(); sequence.current += 1; if (notification.current) toast.dismiss(notification.current); };
    }, [load]);
    useEffect(() => { if (editor) { editorRef.current?.scrollIntoView({ block: 'center', behavior: 'auto' }); editorRef.current?.querySelector('input')?.focus(); } }, [editor]);
    const open = record => {
        setPhotoFile(null); uploadedPhoto.current = null;
        setForm(record ? { ...empty(), ...record, working_days: [...(record.working_days || [])] } : empty());
        setFormError(''); setEditor(record ? { id: record.id } : {});
    };
    const change = (field, value) => { setForm(current => ({ ...current, [field]: value })); setFormError(''); };
    const save = async event => {
        event.preventDefault();
        if (busy.current) return;
        const record = { name: form.name.trim() };
        if (!record.name || record.name.length > 200) { setFormError('أدخل اسمًا صحيحًا حتى 200 حرف.'); return; }
        if (kind === 'buses') {
            if (!String(form.capacity).trim() || !Number.isInteger(Number(form.capacity)) || Number(form.capacity) < 1 || Number(form.capacity) > 1000) { setFormError('أدخل سعة صحيحة بين 1 و1000 مقعد.'); return; }
            record.capacity = Number(form.capacity); record.driver_name = form.driver_name?.trim() || null;
            record.plate_number = form.plate_number?.trim() || null; record.phone = busPhone(form.phone) || null; record.photo_path = form.photo_path || null;
            const invalid = busRecordError(record);
            if (invalid) { setFormError(invalid); return; }
        }
        if (kind === 'locations') {
            if (!String(form.fare).trim() || !Number.isFinite(Number(form.fare)) || Number(form.fare) < 0) { setFormError('أدخل أجرة صحيحة تساوي صفرًا أو أكثر.'); return; }
            record.fare = Number(form.fare);
        }
        if (kind === 'universities') {
            if (!form.working_days.length) { setFormError('اختر يوم دوام واحدًا على الأقل.'); return; }
            record.working_days = days.filter(day => form.working_days.includes(day));
        }
        busy.current = true; setSaving(true); setFormError('');
        notification.current = toast.loading('جارٍ حفظ البيانات…');
        try {
            if (kind === 'buses' && photoFile) {
                if (uploadedPhoto.current?.file !== photoFile) uploadedPhoto.current = { file: photoFile, path: await uploadBusPhotoFile(photoFile) };
                record.photo_path = uploadedPhoto.current.path;
                if (!alive.current) return;
                setForm(current => ({ ...current, photo_path: record.photo_path }));
            }
            await mutate('reference-save', { table: kind, ...(editor.id != null ? { id: editor.id } : {}), record });
            if (!alive.current) return;
            toast.success(editor.id != null ? 'تم حفظ التعديلات' : 'تمت الإضافة بنجاح', { id: notification.current }); notification.current = null;
            setEditor(null); setForm(empty()); await load();
        } catch (failure) {
            if (!alive.current) return;
            setFormError(failure.message || 'تعذّر الحفظ. حاول مجددًا.');
            toast.error(failure.message || 'تعذّر الحفظ.', { id: notification.current }); notification.current = null;
        } finally { busy.current = false; if (alive.current) setSaving(false); }
    };
    const filtered = rows.filter(row => `${row.name || ''} ${kind === 'buses' ? [row.driver_name, row.plate_number].filter(Boolean).join(' ') : ''}`.toLowerCase().includes(search.trim().toLowerCase()));
    if (kind === 'buses') return <BusDirectoryView rows={rows} filtered={filtered} loading={loading} error={error} search={search} setSearch={setSearch} saving={saving} onRefresh={() => load()} onAdd={() => open(null)} onEdit={open}>
        {editor && <BusEditor editor={editor} editorRef={editorRef} form={form} change={change} save={save} saving={saving} formError={formError} photoFile={photoFile} onPhotoFile={file => { setPhotoFile(file); uploadedPhoto.current = null; setFormError(''); }} onPhotoRemove={() => { setPhotoFile(null); uploadedPhoto.current = null; change('photo_path', null); }} onClose={() => setEditor(null)} />}
    </BusDirectoryView>;
    return <div dir="rtl" className="mx-auto mb-24 max-w-6xl space-y-5 p-4 text-right">
        <header className="flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-3"><span className="rounded-2xl bg-blue-600 p-3 text-white"><Icon size={24} /></span><div><h1 className="text-xl font-bold text-slate-900">{latinDigits(config.title)}</h1><p className="mt-1 text-sm text-slate-500">{latinDigits(config.description)}</p></div></div><div className="flex gap-2"><button type="button" disabled={loading || saving} onClick={() => load()} className="flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-600 disabled:opacity-40"><RefreshCw size={16} className={loading ? 'animate-spin' : ''} />تحديث</button><button type="button" disabled={saving} onClick={() => open(null)} className="flex min-h-11 items-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white disabled:opacity-40"><Plus size={17} />إضافة {config.singular}</button></div></header>
        {editor && <form ref={editorRef} onSubmit={save} className="scroll-mt-24 space-y-4 rounded-2xl border border-blue-200 bg-white p-5 shadow-sm"><div className="flex items-center justify-between"><h2 className="font-semibold text-slate-800">{editor.id != null ? 'تعديل البيانات' : 'إضافة ' + config.singular}</h2><button type="button" disabled={saving} onClick={() => setEditor(null)} aria-label="إغلاق النموذج" className="rounded-xl p-3 text-slate-400 disabled:opacity-30"><X size={18} /></button></div><fieldset disabled={saving} className="space-y-4 disabled:opacity-60"><div className="grid gap-4 sm:grid-cols-2"><label className="text-xs text-slate-500">اسم {config.singular}<input required maxLength={200} value={form.name} onChange={event => change('name', event.target.value)} className={control} /></label>{kind === 'buses' && <><label className="text-xs text-slate-500">السعة بالمقاعد<input required type="number" min="1" max="1000" step="1" value={form.capacity} onChange={event => change('capacity', event.target.value)} className={control} /></label><label className="text-xs text-slate-500">اسم السائق · اختياري<input maxLength={200} value={form.driver_name || ''} onChange={event => change('driver_name', event.target.value)} className={control} /></label><label className="text-xs text-slate-500">رقم اللوحة — اختياري<input maxLength={40} value={form.plate_number || ''} onChange={event => change('plate_number', event.target.value)} className={control} /></label><label className="text-xs text-slate-500">رقم هاتف الباص / السائق — اختياري<input type="tel" inputMode="tel" dir="ltr" maxLength={40} value={form.phone || ''} onChange={event => change('phone', event.target.value)} className={control} /><span className="mt-1 block text-[11px] leading-6">سيظهر للطلاب داخل معلومات الباص فقط عند إضافته.</span></label></>}{kind === 'locations' && <label className="text-xs text-slate-500">أجرة المنطقة · ل.س<input required type="number" min="0" step="any" value={form.fare} onChange={event => change('fare', event.target.value)} className={control} /></label>}</div>
            {kind === 'buses' && <BusPhotoField busId={editor.id} path={form.photo_path} file={photoFile} onFile={file => { setPhotoFile(file); uploadedPhoto.current = null; setFormError(''); }} onRemove={() => { setPhotoFile(null); uploadedPhoto.current = null; change('photo_path', null); }} />}
            {kind === 'universities' && <fieldset><legend className="mb-3 text-sm font-medium text-slate-700">أيام الدوام</legend><div className="flex flex-wrap gap-2">{days.map(day => <label key={day} className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-3 text-xs ${form.working_days.includes(day) ? 'border-blue-200 bg-blue-50 text-blue-700' : 'border-slate-200 text-slate-500'}`}><input type="checkbox" checked={form.working_days.includes(day)} onChange={() => change('working_days', form.working_days.includes(day) ? form.working_days.filter(value => value !== day) : [...form.working_days, day])} className="accent-blue-600" />{day}</label>)}</div></fieldset>}
            {kind === 'locations' && editor.id != null && <p className="rounded-xl bg-amber-50 p-3 text-xs leading-6 text-amber-800">تعديل الأجرة يغيّر السعر المعتمد للعمليات اللاحقة. راجع القيمة قبل الحفظ.</p>}
            {formError && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{formError}</p>}<div className="flex gap-2"><button type="submit" className="min-h-11 rounded-xl bg-blue-600 px-5 text-sm font-semibold text-white">{saving ? 'جارٍ الحفظ…' : 'حفظ البيانات'}</button><button type="button" onClick={() => setEditor(null)} className="min-h-11 rounded-xl border border-slate-200 px-4 text-sm text-slate-500">إلغاء</button></div></fieldset></form>}
        <section className="rounded-2xl border border-slate-200 bg-white p-4"><label htmlFor="reference-search" className="mb-2 block text-xs text-slate-500">{kind === 'buses' ? 'البحث باسم الباص أو السائق أو اللوحة' : 'البحث بالاسم'}</label><div className="relative"><Search size={16} className="pointer-events-none absolute right-3 top-3.5 text-slate-400" /><input id="reference-search" type="search" value={search} onChange={event => setSearch(event.target.value)} className={control + ' mt-0 pr-9'} placeholder="اكتب للبحث…" /></div></section>
        <section aria-label="القائمة" aria-busy={loading} className="space-y-4"><p role="status" className="text-xs text-slate-400">{loading ? 'جارٍ تحميل البيانات…' : error ? 'تعذّر التحميل' : filtered.length + ' نتيجة من ' + rows.length}</p>{loading ? <div aria-hidden="true" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{[0, 1, 2].map(index => <div key={index} className="h-40 rounded-2xl bg-slate-200/50 motion-safe:animate-pulse" />)}</div> : error ? <div role="alert" className="rounded-2xl border border-red-100 bg-white p-8 text-center"><AlertCircle size={28} className="mx-auto mb-3 text-red-400" /><p className="text-sm text-slate-600">{error}</p><button type="button" onClick={() => load()} className="mt-4 min-h-11 rounded-xl bg-red-50 px-4 text-sm text-red-700">إعادة المحاولة</button></div> : !filtered.length ? <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-10 text-center"><Icon size={30} className="mx-auto mb-4 text-slate-300" /><h2 className="font-semibold text-slate-800">{search ? 'لا توجد نتائج تطابق البحث' : 'لا توجد بيانات لعرضها حاليًا'}</h2><button type="button" onClick={() => search ? setSearch('') : open(null)} className="mt-4 min-h-11 px-4 text-sm font-semibold text-blue-600">{search ? 'مسح البحث' : 'إضافة ' + config.singular}</button></div> : <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{filtered.map(row => <article key={row.id} className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className="mb-4 flex items-start gap-3"><span className="rounded-xl bg-blue-50 p-3 text-blue-500"><Icon size={20} /></span><h2 className="min-w-0 break-words pt-2 text-sm font-bold text-slate-800">{kind === 'buses' ? <BusName busId={row.id} name={row.name} /> : row.name}</h2></div><div className="flex-1 space-y-2 text-sm text-slate-500">{kind === 'buses' && <><p>السعة: <strong className="text-slate-700">{row.capacity}</strong> مقعد</p><p>السائق: {row.driver_name || 'غير محدد'}</p></>}{kind === 'locations' && <p className="text-xl font-bold tabular-nums text-blue-700">{Number(row.fare).toLocaleString('ar-SY-u-nu-latn')} <span className="text-xs font-normal text-slate-400">ل.س</span></p>}{kind === 'universities' && <div className="flex flex-wrap gap-1.5">{row.working_days?.length ? row.working_days.map(day => <span key={day} className="rounded-lg bg-slate-50 px-2 py-1.5 text-xs">{day}</span>) : <span className="text-xs text-slate-400">أيام الدوام غير محددة</span>}</div>}</div><button type="button" disabled={saving} onClick={() => open(row)} className="mt-5 flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 text-xs font-semibold text-blue-600 hover:bg-blue-50 disabled:opacity-40"><Pencil size={15} />تعديل البيانات</button></article>)}</div>}</section>
        <p className="rounded-xl bg-slate-100 p-4 text-xs leading-6 text-slate-500">الحذف غير متاح حاليًا لحماية البيانات المرتبطة بهذه السجلات.</p>
    </div>;
}
