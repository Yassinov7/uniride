'use client';
import { latinDigits } from '@/lib/ui-format.mjs';
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Image from 'next/image';
import { BusFront, Phone, RefreshCw, X } from 'lucide-react';
import { apiData } from '@/lib/api';
import { useUserStore } from '@/store/userStore';

function BusDialog({ id, name, onClose }) {
    const dialog = useRef(null);
    const titleId = useId();
    const [snapshot, setSnapshot] = useState({ loading: true, error: '', data: null });
    const [revision, setRevision] = useState(0);
    const [imageError, setImageError] = useState(false);
    useEffect(() => {
        const node = dialog.current;
        const previous = document.activeElement;
        node.showModal();
        return () => { node.close(); if (previous instanceof HTMLElement && previous.isConnected) previous.focus(); };
    }, []);
    useEffect(() => {
        const controller = new AbortController();
        setSnapshot({ loading: true, error: '', data: null }); setImageError(false);
        apiData('bus-details', { id }, { signal: controller.signal }).then(result => {
            if (controller.signal.aborted) return;
            if (result.data?.id !== id) throw new Error('تعذّر قراءة بيانات الباص. أعد المحاولة.');
            setSnapshot({ loading: false, error: '', data: result.data });
        }).catch(error => { if (!controller.signal.aborted) setSnapshot({ loading: false, error: error.message, data: null }); });
        return () => controller.abort();
    }, [id, revision]);
    const data = snapshot.data;
    return createPortal(<dialog ref={dialog} data-bus-details="" onCancel={event => { event.preventDefault(); event.stopPropagation(); onClose(); }} onClick={event => { event.stopPropagation(); if (event.target === event.currentTarget) onClose(); }} aria-labelledby={titleId} dir="rtl" className="fixed inset-0 m-auto max-h-[92dvh] w-[calc(100%_-_1.5rem)] max-w-lg overflow-y-auto rounded-3xl border-0 bg-white p-0 text-right text-slate-800 shadow-2xl backdrop:bg-slate-950/50 backdrop:backdrop-blur-sm">
        <header className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-100 bg-white p-4"><div className="flex min-w-0 items-center gap-3"><span className="rounded-xl bg-blue-50 p-3 text-blue-600"><BusFront size={22} /></span><div><h2 id={titleId} className="break-words font-bold">{data?.name || name || 'معلومات الباص'}</h2><p className="mt-1 text-xs text-slate-500">تعرّف على باص رحلتك</p></div></div><button autoFocus type="button" onClick={onClose} aria-label="إغلاق معلومات الباص" className="shrink-0 rounded-xl p-3 text-slate-500 hover:bg-slate-50"><X size={20} /></button></header>
        <div className="space-y-4 p-4" aria-busy={snapshot.loading}>{snapshot.loading ? <div role="status" className="space-y-3"><span className="sr-only">جار تحميل معلومات الباص</span><div aria-hidden="true" className="h-52 rounded-2xl bg-slate-100 motion-safe:animate-pulse" /><div aria-hidden="true" className="h-24 rounded-2xl bg-slate-100 motion-safe:animate-pulse" /></div> : snapshot.error ? <div role="alert" className="rounded-xl bg-amber-50 p-4 text-sm leading-7 text-amber-900">{snapshot.error}<button type="button" onClick={() => setRevision(value => value + 1)} className="mt-2 flex min-h-11 items-center gap-2 font-semibold"><RefreshCw size={16} />إعادة المحاولة</button></div> : data && <>
            {data.photo_url && !imageError ? <Image unoptimized src={data.photo_url} width={960} height={600} alt={`صورة ${data.name}`} onError={() => setImageError(true)} className="max-h-80 w-full rounded-2xl bg-slate-50 object-contain" /> : <div className="flex h-40 flex-col items-center justify-center gap-3 rounded-2xl bg-slate-50 text-slate-400"><BusFront size={44} /><p className="text-xs">{data.photo_unavailable || imageError ? 'تعذّر تحميل الصورة؛ يمكنك تحديث البيانات.' : 'لم يضف المشرف صورة للباص بعد'}</p>{(data.photo_unavailable || imageError) && <button type="button" onClick={() => setRevision(value => value + 1)} className="min-h-10 text-xs text-blue-700">تحديث الصورة</button>}</div>}
            <dl className="grid grid-cols-2 gap-3">{[['رقم اللوحة', data.plate_number || 'غير محدد'], ['السائق', data.driver_name || 'غير محدد'], ['السعة', data.capacity ? `${data.capacity} مقعدًا` : 'غير محددة'], ['رقم التواصل', data.phone || 'غير مضاف']].map(([label, value]) => <div key={label} className="rounded-xl bg-slate-50 p-3"><dt className="text-xs text-slate-500">{label}</dt><dd className="mt-2 select-text break-words text-sm font-bold text-slate-800">{latinDigits(value)}</dd></div>)}</dl>
            {data.phone && <a href={`tel:${data.phone.replace(/[^0-9+]/g, '')}`} className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white"><Phone size={18} />الاتصال برقم الباص</a>}
        </>}</div>
    </dialog>, document.body);
}
export default function BusName({ busId, name, className = '' }) {
    const [open, setOpen] = useState(false);
    const userId = useUserStore(state => state.user?.id);
    const [owner, setOwner] = useState(null);
    if (!busId) return <span className={className}>{latinDigits(name || 'باص غير محدد')}</span>;
    return <><button type="button" onClick={event => { event.stopPropagation(); setOwner(userId); setOpen(true); }} title="عرض صورة الباص ومعلوماته" className={`inline-flex min-h-9 items-center rounded-md text-right font-semibold underline decoration-dotted underline-offset-4 outline-none hover:text-blue-600 focus-visible:ring-2 focus-visible:ring-blue-500 ${className}`}>{latinDigits(name || 'معلومات الباص')}</button>{open && userId && owner === userId && <BusDialog key={`${userId}:${busId}`} id={busId} name={name} onClose={() => setOpen(false)} />}</>;
}
