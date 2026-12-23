'use client';
import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
export default function ActionDialog({ title, children, onClose, busy=false }) {
 const ref=useRef(null),id=useId();
 useEffect(()=>{const node=ref.current,previous=document.activeElement,overflow=document.body.style.overflow;if(overflow!=='hidden')document.body.style.overflow='hidden';node.showModal();node.querySelector('[data-dialog-focus]')?.focus();return()=>{node.close();if(overflow!=='hidden')document.body.style.overflow=overflow;if(previous?.isConnected)previous.focus();};},[]);
 return createPortal(<dialog ref={ref} dir="rtl" aria-labelledby={id} aria-busy={busy} onCancel={event=>{event.preventDefault();if(!busy)onClose();}} className="m-auto max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-xl overflow-y-auto rounded-3xl border-0 bg-white p-0 text-right shadow-2xl backdrop:bg-slate-950/50"><header className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-slate-100 bg-white px-5 py-3"><h2 id={id} className="text-base font-bold text-slate-900">{title}</h2><button data-dialog-focus type="button" disabled={busy} onClick={onClose} aria-label="إغلاق النافذة" className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 disabled:opacity-40"><X size={20}/></button></header><div className="space-y-4 p-5">{children}</div></dialog>,document.body);
}
