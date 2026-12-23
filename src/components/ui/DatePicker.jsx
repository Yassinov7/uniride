'use client';
import { useEffect, useId, useRef, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import ControlPopup, { controlLabel, setNativeValue } from './ControlPopup';
import ModernSelect from './ModernSelect';
import { availableDate, calendarInput, monthGrid, moveDate, moveMonth, validDate } from '@/lib/form-controls.mjs';
import { damascusClock } from '@/lib/return-rides.mjs';
const monthNames = Array.from({ length: 12 }, (_, index) => new Intl.DateTimeFormat('ar-SY-u-nu-latn', { month: 'long', timeZone: 'UTC', calendar: 'gregory' }).format(new Date(Date.UTC(2026, index, 15))));
function Calendar({ selected, min, max, required, choose }) {
    const today = damascusClock().date;
    const initial = availableDate(selected, min, max) ? selected : validDate(min) && today < min ? min : validDate(max) && today > max ? max : today;
    const [month, setMonth] = useState(initial.slice(0, 7));
    const [typed, setTyped] = useState(selected || '');
    const [focus, setFocus] = useState(null);
    const id = useId();
    const days = monthGrid(month);
    const navigate = next => {
        let target = `${next}-01`;
        if (validDate(min) && target < min) target = min;
        if (validDate(max) && target > max) target = max;
        setMonth(target.slice(0, 7)); setFocus(target);
    };
    useEffect(() => { if (focus) document.getElementById(`${id}-${focus}`)?.focus({ preventScroll: true }); }, [focus, month, id]);
    const shift = (date, amount) => { const next = moveDate(date, amount); if (availableDate(next, min, max)) { setMonth(next.slice(0, 7)); setFocus(next); } };
    const prev = moveMonth(month, -1), next = moveMonth(month, 1);
    const minYear = validDate(min) ? Number(min.slice(0, 4)) : Math.min(1900, Number(month.slice(0, 4)));
    const maxYear = Math.max(minYear, validDate(max) ? Number(max.slice(0, 4)) : Math.max(2100, Number(month.slice(0, 4))));
    return <div className="space-y-3 p-3"><div className="flex items-center gap-2"><button type="button" aria-label="الشهر السابق" disabled={validDate(min) && prev < min.slice(0, 7)} onClick={() => navigate(prev)} className="rounded-xl p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-30"><ChevronRight size={18} /></button><div className="grid min-w-0 flex-1 grid-cols-2 gap-2"><ModernSelect aria-label="الشهر" value={Number(month.slice(5, 7))} onChange={event => navigate(`${month.slice(0, 4)}-${String(event.target.value).padStart(2, '0')}`)} className="min-h-10 rounded-xl border border-slate-200 px-2 text-xs">{monthNames.map((name, index) => <option key={name} value={index + 1}>{name}</option>)}</ModernSelect><ModernSelect aria-label="السنة" value={Number(month.slice(0, 4))} onChange={event => navigate(`${event.target.value}-${month.slice(5, 7)}`)} className="min-h-10 rounded-xl border border-slate-200 px-2 text-xs">{Array.from({ length: maxYear - minYear + 1 }, (_, index) => minYear + index).map(year => <option key={year} value={year}>{year}</option>)}</ModernSelect></div><button type="button" aria-label="الشهر التالي" disabled={validDate(max) && next > max.slice(0, 7)} onClick={() => navigate(next)} className="rounded-xl p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-30"><ChevronLeft size={18} /></button></div>
        <table className="w-full table-fixed text-center" aria-label={`تقويم ${monthNames[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`}><thead><tr>{['سبت', 'أحد', 'إثن', 'ثلا', 'أرب', 'خمي', 'جمع'].map(day => <th key={day} scope="col" className="pb-2 text-[10px] font-medium text-slate-400">{day}</th>)}</tr></thead><tbody>{Array.from({ length: 6 }, (_, week) => <tr key={week}>{days.slice(week * 7, week * 7 + 7).map(date => <td key={date} className="p-0.5"><button id={`${id}-${date}`} type="button" tabIndex={date === (focus || initial) ? 0 : -1} data-autofocus={date === initial || undefined} aria-label={date} aria-pressed={date === selected} aria-current={date === today ? 'date' : undefined} disabled={!availableDate(date, min, max)} onClick={() => choose(date)} onKeyDown={event => { const delta = { ArrowLeft: 1, ArrowRight: -1, ArrowDown: 7, ArrowUp: -7 }[event.key]; if (delta) { event.preventDefault(); shift(date, delta); } }} className={`flex h-10 w-full items-center justify-center rounded-xl text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-20 ${date === selected ? 'bg-blue-600 text-white shadow-sm' : date === today ? 'bg-blue-50 text-blue-700 ring-1 ring-inset ring-blue-200' : date.startsWith(month) ? 'text-slate-700 hover:bg-slate-100' : 'text-slate-300 hover:bg-slate-50'}`}>{Number(date.slice(8))}</button></td>)}</tr>)}</tbody></table>
        <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-2"><button type="button" disabled={!availableDate(today, min, max)} onClick={() => choose(today)} className="min-h-10 rounded-lg bg-blue-50 px-3 text-xs font-bold text-blue-700 disabled:opacity-30">اليوم — دمشق</button>{!required && <button type="button" onClick={() => choose('')} className="min-h-10 px-3 text-xs text-slate-500">مسح التاريخ</button>}</div><div className="flex items-center gap-2"><input aria-label="كتابة التاريخ بصيغة سنة-شهر-يوم" value={typed} onChange={event => setTyped(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); if (availableDate(calendarInput(typed), min, max)) choose(calendarInput(typed)); } }} dir="ltr" placeholder="YYYY-MM-DD" className="min-h-10 min-w-0 flex-1 rounded-xl border border-slate-200 px-3 text-center font-mono text-xs" /><button type="button" disabled={!availableDate(calendarInput(typed), min, max)} onClick={() => choose(calendarInput(typed))} className="min-h-10 rounded-xl bg-slate-800 px-3 text-xs font-bold text-white disabled:opacity-30">اعتماد</button></div><p className="text-[10px] leading-5 text-slate-400">تقويم ميلادي. الاختيار يحفظ تاريخ اليوم فقط دون تحويل المنطقة الزمنية.</p>
    </div>;
}
export default function DatePicker({ value, defaultValue = '', className = '', onChange, min, max, disabled, required, id, ...props }) {
    const [internal, setInternal] = useState(defaultValue); const [open, setOpen] = useState(false); const [label, setLabel] = useState('اختر التاريخ'); const [invalid, setInvalid] = useState(false);
    const trigger = useRef(null); const native = useRef(null);
    const generated = useId();
    const current = value ?? internal;
    useEffect(() => { setLabel(controlLabel(trigger.current, 'اختر التاريخ')); }, []);
    const show = () => { if (!trigger.current.matches(':disabled')) setOpen(true); };
    const display = validDate(current) ? new Intl.DateTimeFormat('ar-SY-u-nu-latn', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC', calendar: 'gregory' }).format(new Date(`${current}T12:00:00Z`)) : 'اختر التاريخ';
    return <span data-control-root className={`control-shell ${className.includes('flex-1') ? 'flex-1' : ''}`}><button {...Object.fromEntries(Object.entries(props).filter(([key]) => key.startsWith('aria-') || ['title', 'onBlur', 'onFocus'].includes(key)))} ref={trigger} id={id} type="button" role="combobox" aria-controls={open ? `${generated}-popup` : undefined} aria-required={required || undefined} disabled={disabled} aria-label={props['aria-label'] || label} aria-haspopup="dialog" aria-expanded={open} aria-invalid={props['aria-invalid'] || invalid || undefined} onClick={show} className={`control-trigger ${className}`}><span className="min-w-0 flex-1 truncate text-right">{display}</span><CalendarDays size={17} className="shrink-0 text-blue-500" /></button><input {...props} ref={native} type="date" min={min} max={max} value={current} disabled={disabled} required={required} tabIndex={-1} aria-hidden="true" onInvalid={event => { event.preventDefault(); setInvalid(true); show(); }} onChange={event => { setInternal(event.target.value); setInvalid(false); onChange?.(event); }} className="sr-only" />{open && <ControlPopup id={`${generated}-popup`} trigger={trigger} title={props['aria-label'] || label} onClose={() => setOpen(false)}><Calendar selected={current} min={min} max={max} required={required} choose={date => { setNativeValue(native.current, date); setInvalid(false); setOpen(false); }} /></ControlPopup>}</span>;
}
