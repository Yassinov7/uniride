'use client';
import { useId, useRef, useState } from 'react';
import ModernSelect from './ModernSelect';
import { clock12 } from '@/lib/ui-format.mjs';
import { setNativeValue } from './ControlPopup';
export default function TimePicker({ value = '', onChange, required, disabled, min, max, id, className = '', ...props }) {
    const [invalid, setInvalid] = useState(false);
    const generated = useId(); const native = useRef(null);
    const valid = /^([01]\d|2[0-3]):[0-5]\d/.test(value || '');
    const hour = valid ? Number(value.slice(0, 2)) : null;
    const minute = valid ? value.slice(3, 5) : '';
    const update = (kind, part) => {
        if (part === '') { setInvalid(false); setNativeValue(native.current, ''); return; }
        const h = hour ?? 8;
        const nextHour = kind === 'hour' ? Number(part) % 12 + (h >= 12 ? 12 : 0) : kind === 'period' ? h % 12 + Number(part) : h;
        const next = `${String(nextHour).padStart(2, '0')}:${kind === 'minute' ? part : minute || '00'}`;
        setInvalid(false); setNativeValue(native.current, next);
    };
    const style = className || 'min-h-11 rounded-xl border border-slate-200 bg-white px-2 text-sm';
    return <span className="mt-2 block"><span className="grid grid-cols-3 gap-1" role="group" aria-label={props['aria-label'] || 'اختيار الوقت بنظام 12 ساعة'}>
        <ModernSelect id={id || generated} disabled={disabled} aria-label="الساعة" value={hour === null ? '' : hour % 12 || 12} onChange={event => update('hour', event.target.value)} className={style}><option value="">ساعة</option>{Array.from({ length: 12 }, (_, i) => i + 1).map(h => <option key={h} value={h}>{h}</option>)}</ModernSelect>
        <ModernSelect disabled={disabled} aria-label="الدقيقة" value={minute} onChange={event => update('minute', event.target.value)} className={style}><option value="">دقيقة</option>{Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0')).map(m => <option key={m} value={m}>{m}</option>)}</ModernSelect>
        <ModernSelect disabled={disabled} aria-label="صباحًا أو مساءً" value={hour === null ? '' : hour >= 12 ? 12 : 0} onChange={event => update('period', event.target.value)} className={style}><option value="">الفترة</option><option value="0">صباحًا</option><option value="12">مساءً</option></ModernSelect>
    </span><input {...props} ref={native} type="time" value={value || ''} min={min} max={max} required={required} disabled={disabled} tabIndex={-1} aria-hidden="true" onChange={event => { setInvalid(false); onChange?.(event); }} onInvalid={event => { event.preventDefault(); setInvalid(true); document.getElementById(id || generated)?.focus(); }} className="sr-only" /><span className="sr-only">{clock12(value)}</span>{invalid && <span role="alert" className="mt-1 block text-xs text-red-600">اختر وقتًا صالحًا ضمن الفترة المسموحة.</span>}</span>;
}
