'use client';
import { latinDigits } from '@/lib/ui-format.mjs';
import { Children, isValidElement, useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import ControlPopup, { controlLabel, setNativeValue } from './ControlPopup';
import { nextEnabled } from '@/lib/form-controls.mjs';
function text(value) { return Children.toArray(value).map(item => isValidElement(item) ? text(item.props.children) : String(item)).join(''); }
function flatten(children, group = '', inherited = false) {
    return Children.toArray(children).flatMap(child => {
        if (!isValidElement(child)) return [];
        if (child.type === 'option') return [{ value: String(child.props.value ?? text(child.props.children)), label: latinDigits(text(child.props.children)), disabled: !!child.props.disabled || inherited, group }];
        return flatten(child.props.children, child.type === 'optgroup' ? child.props.label : group, inherited || !!child.props.disabled);
    });
}
export default function ModernSelect({ children, value, defaultValue = '', className = '', onChange, disabled, required, id, ...props }) {
    const generated = useId(); const trigger = useRef(null); const native = useRef(null);
    const [internal, setInternal] = useState(defaultValue); const [open, setOpen] = useState(false); const [query, setQuery] = useState(''); const [active, setActive] = useState(-1); const [label, setLabel] = useState('اختر من القائمة'); const [invalid, setInvalid] = useState(false);
    const options = flatten(children);
    const current = String(value ?? internal);
    const filtered = options.filter(option => `${option.label} ${option.group}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
    const listId = `${generated}-list`;
    useEffect(() => { setLabel(controlLabel(trigger.current, 'اختر من القائمة')); }, []);
    useEffect(() => { if (open && active >= 0) document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: 'nearest' }); }, [open, active, listId]);
    const choose = option => { if (!option || option.disabled) return; setNativeValue(native.current, option.value); setOpen(false); setInvalid(false); };
    const show = () => { if (trigger.current.matches(':disabled')) return; setQuery(''); setActive(options.findIndex(option => option.value === current)); setOpen(true); };
    return <span data-control-root className={`control-shell ${className.includes('flex-1') ? 'flex-1' : ''}`}>
        <button {...Object.fromEntries(Object.entries(props).filter(([key]) => key.startsWith('aria-') || ['title', 'onBlur', 'onFocus'].includes(key)))} ref={trigger} id={id} type="button" role="combobox" aria-controls={open ? `${generated}-popup` : undefined} aria-required={required || undefined} disabled={disabled} aria-label={props['aria-label'] || label} aria-haspopup="dialog" aria-expanded={open} aria-invalid={props['aria-invalid'] || invalid || undefined} onClick={show} onKeyDown={event => { if (['ArrowDown', 'ArrowUp'].includes(event.key)) { event.preventDefault(); show(); } }} className={`control-trigger ${className}`}><span className="min-w-0 flex-1 truncate text-right">{options.find(option => option.value === current)?.label || 'اختر من القائمة'}</span><ChevronDown size={16} className={`shrink-0 text-slate-400 transition ${open ? 'rotate-180' : ''}`} /></button>
        <select {...props} id={undefined} ref={native} tabIndex={-1} aria-hidden="true" value={current} disabled={disabled} required={required} onInvalid={event => { event.preventDefault(); setInvalid(true); show(); }} onChange={event => { setInternal(event.target.value); setInvalid(false); onChange?.(event); }} className="sr-only">{children}</select>
        {open && <ControlPopup id={`${generated}-popup`} trigger={trigger} title={props['aria-label'] || label} onClose={() => setOpen(false)}><div className="relative m-3"><Search size={16} className="pointer-events-none absolute right-3 top-3 text-slate-400" /><input data-autofocus role="combobox" aria-label="البحث في الخيارات" aria-autocomplete="list" aria-expanded="true" aria-controls={listId} aria-activedescendant={active >= 0 && filtered[active] ? `${listId}-${active}` : undefined} value={query} onChange={event => { setQuery(event.target.value); setActive(-1); }} onKeyDown={event => { if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); setActive(nextEnabled(filtered, active, event.key === 'ArrowDown' ? 1 : -1)); } else if (event.key === 'Enter') { event.preventDefault(); choose(filtered[active] || filtered.find(option => !option.disabled)); } }} placeholder="ابحث عن خيار…" className="min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-3 pr-9 text-sm outline-none focus:ring-2 focus:ring-blue-500" /></div><ul id={listId} role="listbox" aria-label={label} className="max-h-64 overflow-y-auto p-2">{filtered.map((option, index) => <li role="presentation" key={`${option.value}-${index}`}><button id={`${listId}-${index}`} type="button" role="option" aria-selected={current === option.value} disabled={option.disabled} tabIndex={-1} onMouseMove={() => { if (!option.disabled) setActive(index); }} onClick={() => choose(option)} className={`flex min-h-11 w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-right text-sm disabled:cursor-not-allowed disabled:opacity-40 ${index === active ? 'bg-blue-50 text-blue-800' : current === option.value ? 'bg-slate-50 font-semibold text-blue-700' : 'text-slate-600 hover:bg-slate-50'}`}><span>{option.group && <span className="mb-1 block text-[10px] text-slate-400">{option.group}</span>}{option.label}</span>{current === option.value && <Check size={16} className="shrink-0 text-blue-600" />}</button></li>)}</ul>{!filtered.length && <p role="status" className="px-4 pb-5 text-center text-sm text-slate-500">لا توجد خيارات مطابقة.</p>}</ControlPopup>}
    </span>;
}
