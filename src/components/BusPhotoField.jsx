'use client';
import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { BusFront, ImagePlus } from 'lucide-react';
import { apiData } from '@/lib/api';
import { BUS_PHOTO_MAX_BYTES } from '@/lib/bus-details.mjs';
export default function BusPhotoField({ busId, path, file, onFile, onRemove, compact = false }) {
    const [preview, setPreview] = useState('');
    const [error, setError] = useState('');
    const input = useRef(null);
    useEffect(() => {
        setError(''); setPreview('');
        if (file) { const url = URL.createObjectURL(file); setPreview(url); return () => URL.revokeObjectURL(url); }
        if (!path || !busId) return;
        const controller = new AbortController();
        apiData('bus-details', { id: busId }, { signal: controller.signal }).then(result => { if (!controller.signal.aborted) { setPreview(result.data?.photo_url || ''); if (result.data?.photo_unavailable) setError('تعذّر تحميل الصورة الحالية.'); } }).catch(failure => { if (!controller.signal.aborted) setError(failure.message); });
        return () => controller.abort();
    }, [file, path, busId]);
    const choose = event => {
        const selected = event.target.files?.[0];
        if (!selected) return;
        if (!['image/jpeg','image/png','image/webp'].includes(selected.type) || !selected.size || selected.size > BUS_PHOTO_MAX_BYTES) { setError('اختر صورة JPG أو PNG أو WebP حتى 2 ميغابايت.'); event.target.value = ''; return; }
        setError(''); onFile(selected);
    };
    return <section className={compact ? 'min-w-0 space-y-2 border-t border-slate-100 pt-3 lg:border-t-0 lg:border-r lg:pt-0 lg:pr-3' : 'space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4'}><h3 className={compact ? 'text-xs font-semibold text-slate-700' : 'text-sm font-semibold text-slate-700'}>صورة الباص — اختياري</h3>{preview ? <Image unoptimized src={preview} width={640} height={400} alt="معاينة صورة الباص" className={compact ? 'h-28 w-full rounded-lg bg-slate-50 object-contain' : 'max-h-56 w-full rounded-xl object-contain'} onError={() => { setPreview(''); setError('تعذّر عرض الصورة. اختر صورة أخرى أو حاول لاحقًا.'); }} /> : <div className={compact ? 'flex h-16 items-center justify-center rounded-lg bg-slate-50 text-slate-300' : 'flex h-24 items-center justify-center rounded-xl bg-white text-slate-300'}><BusFront size={compact ? 24 : 36} /></div>}<input ref={input} type="file" accept="image/jpeg,image/png,image/webp" onChange={choose} className="block w-full min-w-0 text-xs text-slate-600 file:ml-3 file:min-h-11 file:rounded-lg file:border-0 file:bg-blue-50 file:px-3 file:font-semibold file:text-blue-700" aria-label="اختيار صورة الباص" /><p className={`flex items-start gap-1.5 text-[11px] text-slate-500 ${compact ? 'leading-5' : 'leading-6'}`}><ImagePlus aria-hidden="true" size={14} className="mt-1 shrink-0" />JPG / PNG / WebP · حتى 2 ميغابايت · تُرفع عند حفظ البيانات</p>{(file || path) && <button type="button" onClick={() => { if (input.current) input.current.value = ''; onRemove(); }} className={compact ? 'min-h-11 text-[11px] font-semibold text-red-600' : 'min-h-10 text-xs font-semibold text-red-600'}>إزالة صورة الباص من البيانات</button>}{error && <p role="alert" className="text-xs leading-6 text-red-700">{error}</p>}</section>;
}
