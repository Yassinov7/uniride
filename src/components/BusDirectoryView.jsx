'use client';

import { AlertCircle, BusFront, Check, ContactRound, Hash, ImageIcon, Pencil, Plus, RefreshCw, Search, Users, X } from 'lucide-react';
import { latinDigits } from '@/lib/ui-format.mjs';
import BusName from './BusName';
import BusPhotoField from './BusPhotoField';

const control = 'mt-1.5 min-h-11 w-full min-w-0 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-800 outline-none focus:ring-2 focus:ring-blue-500';

export function BusEditor({ editor, editorRef, form, change, save, saving, formError, photoFile, onPhotoFile, onPhotoRemove, onClose }) {
    return <form ref={editorRef} onSubmit={save} aria-labelledby="bus-editor-title" className="scroll-mt-24 space-y-3 rounded-xl border border-blue-200 bg-white p-3">
        <div className="flex items-center justify-between gap-2"><h2 id="bus-editor-title" className="flex items-center gap-2 text-[13px] font-bold text-slate-800"><Pencil aria-hidden="true" size={15} className="text-blue-600" />{editor.id != null ? 'تعديل بيانات الباص' : 'إضافة باص'}</h2><button type="button" disabled={saving} onClick={onClose} aria-label="إغلاق النموذج" className="flex size-11 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-50 disabled:opacity-30"><X aria-hidden="true" size={18} /></button></div>
        <fieldset disabled={saving} className="min-w-0 space-y-3 disabled:opacity-60">
            <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_18rem]">
                <div className="grid min-w-0 grid-cols-2 gap-2.5">
                    <label className="min-w-0 text-[11px] text-slate-500">اسم الباص<input required maxLength={200} value={form.name} onChange={event => change('name', event.target.value)} className={control} /></label>
                    <label className="min-w-0 text-[11px] text-slate-500">السعة بالمقاعد<input required type="number" min="1" max="1000" step="1" value={form.capacity} onChange={event => change('capacity', event.target.value)} className={control} /></label>
                    <label className="col-span-2 min-w-0 text-[11px] text-slate-500 sm:col-span-1">اسم السائق · اختياري<input maxLength={200} value={form.driver_name || ''} onChange={event => change('driver_name', event.target.value)} className={control} /></label>
                    <label className="col-span-2 min-w-0 text-[11px] text-slate-500 sm:col-span-1">رقم اللوحة · اختياري<input maxLength={40} value={form.plate_number || ''} onChange={event => change('plate_number', event.target.value)} className={control} /></label>
                    <label className="col-span-2 min-w-0 text-[11px] text-slate-500">رقم هاتف الباص / السائق · اختياري<input type="tel" inputMode="tel" dir="ltr" maxLength={40} value={form.phone || ''} onChange={event => change('phone', event.target.value)} className={control} /><span className="mt-1 block text-[10px] leading-5">سيظهر للطلاب داخل معلومات الباص فقط عند إضافته.</span></label>
                </div>
                <BusPhotoField busId={editor.id} path={form.photo_path} file={photoFile} onFile={onPhotoFile} onRemove={onPhotoRemove} compact />
            </div>
            {formError && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-xs leading-5 text-red-700">{formError}</p>}
            <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3"><button type="submit" className="flex min-h-11 items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700">{saving ? <RefreshCw aria-hidden="true" size={15} className="motion-safe:animate-spin" /> : <Check aria-hidden="true" size={15} />}{saving ? 'جارٍ الحفظ…' : 'حفظ البيانات'}</button><button type="button" onClick={onClose} className="min-h-11 rounded-lg border border-slate-200 px-4 text-xs text-slate-500 hover:bg-slate-50">إلغاء</button></div>
        </fieldset>
    </form>;
}

function BusCard({ bus, saving, onEdit }) {
    return <article className="flex min-w-0 flex-col rounded-xl border border-slate-200 bg-white transition-colors hover:border-blue-300">
        <div className="flex-1 space-y-2.5 p-3">
            <div className="flex items-start gap-2"><span className="mt-1 flex size-7 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600"><BusFront aria-hidden="true" size={16} /></span><h3 className="min-w-0 flex-1 text-xs font-bold leading-5 text-slate-800"><BusName busId={bus.id} name={bus.name} className="min-w-0 max-w-full break-words text-xs" /></h3></div>
            <dl className="space-y-2 text-[11px] leading-5">
                <div className="flex flex-wrap items-center justify-between gap-1"><dt className="flex items-center gap-1 text-slate-500"><Users aria-hidden="true" size={13} className="text-blue-500" />السعة</dt><dd className="font-semibold tabular-nums text-slate-800">{latinDigits(bus.capacity)} مقعد</dd></div>
                <div><dt className="flex items-center gap-1 text-[10px] text-slate-500"><ContactRound aria-hidden="true" size={13} className="shrink-0 text-indigo-500" />السائق</dt><dd className="mr-4 break-words text-slate-700">{latinDigits(bus.driver_name || 'غير محدد')}</dd></div>
                <div><dt className="flex items-center gap-1 text-[10px] text-slate-500"><Hash aria-hidden="true" size={13} className="shrink-0 text-slate-400" />رقم اللوحة</dt><dd className="mr-4 break-words tabular-nums text-slate-700">{latinDigits(bus.plate_number || 'غير مضاف')}</dd></div>
            </dl>
            <p className="flex items-center gap-1 text-[10px] leading-5 text-slate-500"><ImageIcon aria-hidden="true" size={12} className="shrink-0" />{bus.photo_path ? 'صورة مضافة · افتح اسم الباص' : 'لم تُضف صورة بعد'}</p>
        </div>
        <div className="border-t border-slate-100 px-1.5 py-0.5"><button type="button" disabled={saving} onClick={() => onEdit(bus)} aria-label={`تعديل بيانات ${latinDigits(bus.name || 'الباص')}`} className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-lg text-[11px] font-semibold text-blue-600 hover:bg-blue-50 disabled:opacity-40"><Pencil aria-hidden="true" size={14} />تعديل البيانات</button></div>
    </article>;
}

export default function BusDirectoryView({ rows, filtered, loading, error, search, setSearch, saving, onRefresh, onAdd, onEdit, children }) {
    return <div dir="rtl" className="min-h-[calc(100dvh-11rem)] space-y-4 text-right">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3"><div className="flex min-w-0 items-center gap-2.5"><span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600"><BusFront aria-hidden="true" size={19} /></span><div className="min-w-0"><h1 className="text-lg font-bold text-slate-900">الباصات</h1><p className="mt-0.5 text-xs leading-5 text-slate-500">السعة والسائق واللوحة ومعلومات الباص</p></div></div><button type="button" disabled={saving} onClick={onAdd} className="flex min-h-11 items-center gap-1.5 rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-40"><Plus aria-hidden="true" size={16} />إضافة باص</button></header>
        {children}
        <section aria-label="البحث في الباصات" className="rounded-xl border border-slate-200 bg-white p-3"><label htmlFor="bus-directory-search" className="mb-1.5 block text-[11px] text-slate-500">البحث باسم الباص أو السائق أو اللوحة</label><div className="flex items-center gap-2"><div className="relative min-w-0 flex-1"><Search aria-hidden="true" size={15} className="pointer-events-none absolute right-3 top-3.5 text-slate-400" /><input id="bus-directory-search" type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="اكتب للبحث…" className="min-h-11 w-full min-w-0 rounded-lg border border-slate-200 bg-white py-2 pl-2.5 pr-9 text-xs text-slate-700 outline-none focus:ring-2 focus:ring-blue-500" /></div><button type="button" disabled={loading || saving} onClick={onRefresh} className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg px-2 text-xs text-slate-600 hover:bg-slate-50 disabled:opacity-40"><RefreshCw aria-hidden="true" size={15} className={loading ? 'motion-safe:animate-spin' : ''} />تحديث</button></div></section>
        <section aria-labelledby="bus-directory-results" aria-busy={loading} className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2"><h2 id="bus-directory-results" className="text-[13px] font-bold text-slate-800">{search.trim() ? 'نتائج البحث' : 'الباصات المسجلة'}</h2><p role="status" className="text-[11px] tabular-nums text-slate-500">{loading ? 'جارٍ تحميل الباصات…' : error ? 'تعذّر التحميل' : `${filtered.length} باص من ${rows.length}`}</p></div>
            {loading ? <div aria-hidden="true" className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">{[0, 1, 2, 3].map(index => <div key={index} className="space-y-3 rounded-xl border border-slate-200 bg-white p-3 motion-safe:animate-pulse"><div className="h-7 w-2/3 rounded-lg bg-slate-100" /><div className="h-4 w-full rounded bg-slate-100" /><div className="h-4 w-3/4 rounded bg-slate-100" /><div className="h-11 rounded-lg bg-slate-50" /></div>)}</div>
                : error ? <div role="alert" className="rounded-xl border border-red-100 bg-white p-5 text-center"><AlertCircle aria-hidden="true" size={24} className="mx-auto mb-2 text-red-500" /><p className="text-xs leading-5 text-slate-600">{error}</p><button type="button" onClick={onRefresh} className="mt-3 min-h-11 rounded-lg bg-red-50 px-3 text-xs font-semibold text-red-700">إعادة المحاولة</button></div>
                : !filtered.length ? <div className="rounded-xl border border-dashed border-slate-200 bg-white px-4 py-6 text-center"><BusFront aria-hidden="true" size={24} className="mx-auto mb-2 text-slate-300" /><h3 className="text-sm font-semibold text-slate-800">{search ? 'لا توجد نتائج تطابق البحث' : 'لا توجد باصات لعرضها حاليًا'}</h3><button type="button" disabled={!search && saving} onClick={() => search ? setSearch('') : onAdd()} className="mt-2 min-h-11 px-3 text-xs font-semibold text-blue-600">{search ? 'مسح البحث' : 'إضافة باص'}</button></div>
                : <div className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">{filtered.map(bus => <BusCard key={bus.id} bus={bus} saving={saving} onEdit={onEdit} />)}</div>}
        </section>
        <p className="border-t border-slate-200 pt-3 text-[11px] leading-5 text-slate-500">الحذف غير متاح حاليًا لحماية البيانات المرتبطة بهذه السجلات.</p>
    </div>;
}
