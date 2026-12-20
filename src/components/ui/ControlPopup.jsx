'use client';
import { useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

export default function ControlPopup({ trigger, title, onClose, children, width = 360, id }) {
    const ref = useRef(null);
    const close = useRef(onClose); close.current = onClose;
    useLayoutEffect(() => {
        const node = ref.current;
        const triggerNode = trigger.current;
        const position = () => {
            const box = triggerNode.getBoundingClientRect();
            const vw = document.documentElement.clientWidth;
            const vh = window.visualViewport?.height || window.innerHeight;
            const w = Math.min(Math.max(box.width, width), vw - 24);
            const h = Math.min(node.scrollHeight, vh - 24, 520);
            node.style.width = `${w}px`; node.style.maxHeight = `${vh - 24}px`;
            node.style.left = `${Math.max(12, Math.min(box.right - w, vw - w - 12))}px`;
            node.style.top = `${Math.max(12, Math.min(box.bottom + 8 + h < vh ? box.bottom + 8 : box.top - h - 8, vh - h - 12))}px`;
        };
        const previous = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        if (node.showModal) node.showModal(); else node.setAttribute('open', '');
        position(); node.querySelector('[data-autofocus]')?.focus({ preventScroll: true });
        window.addEventListener('resize', position); window.visualViewport?.addEventListener('resize', position);
        return () => { window.removeEventListener('resize', position); window.visualViewport?.removeEventListener('resize', position); node.close?.(); document.body.style.overflow = previous; if (triggerNode.isConnected) triggerNode.focus({ preventScroll: true }); };
    }, [trigger, width]);
    return createPortal(<dialog ref={ref} id={id} dir="rtl" aria-label={title} className="control-popup" onCancel={event => { event.preventDefault(); event.stopPropagation(); close.current(); }} onClick={event => { event.stopPropagation(); if (event.target !== event.currentTarget) return; const rect = event.currentTarget.getBoundingClientRect(); if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) close.current(); }}>
        <header className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-2"><h2 className="text-xs font-bold text-slate-700">{title}</h2><button type="button" onClick={() => close.current()} aria-label="إغلاق الاختيار" className="rounded-lg p-2 text-slate-400 hover:bg-slate-100"><X size={16} /></button></header>{children}
    </dialog>, trigger.current?.closest('dialog') || document.body);
}

export function setNativeValue(node, value) {
    const prototype = node.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, 'value').set.call(node, value);
    node.dispatchEvent(new Event(node.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
}
export function controlLabel(node, fallback) {
    const label = node.closest('label');
    if (!label) return document.querySelector(`label[for="${node.id}"]`)?.textContent?.trim() || fallback;
    const copy = label.cloneNode(true); copy.querySelectorAll('[data-control-root]').forEach(item => item.remove()); return copy.textContent.trim() || fallback;
}
