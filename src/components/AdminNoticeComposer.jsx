'use client';
import { useRef, useState } from 'react';
import { mutate } from '@/lib/mutations';
import AdminPushHealth from './AdminPushHealth';
const audiences=[
 {value:'all',label:'تنويه عام',description:'الطلاب والسائقون والمشرفون'},
 {value:'students',label:'مخصص للطلاب',description:'حسابات الطلاب فقط'},
 {value:'drivers',label:'مخصص للسائقين',description:'حسابات السائقين فقط'},
];
export default function AdminNoticeComposer(){
 const [open,setOpen]=useState(false),[title,setTitle]=useState(''),[body,setBody]=useState(''),[audience,setAudience]=useState('all');
 const [review,setReview]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const lock=useRef(false),pending=useRef(null);
 const selected=audiences.find(a=>a.value===audience);
 const send=async event=>{
  event.preventDefault();setMessage('');
  if(!title.trim()||!body.trim()){setMessage('أدخل عنوان التنويه ونصه.');return;}
  if(!review){setReview(true);return;}if(lock.current)return;
  lock.current=true;setBusy(true);
  if(!pending.current)pending.current={title:title.trim(),body:body.trim(),audience};
  try{
   const result=await mutate('announcement',pending.current);
   if(result?.data?.saved!==true||result.data.audience!==pending.current.audience||!Number.isInteger(result.data.recipients))throw new Error('تعذر تأكيد الإرسال. أعد محاولة نفس التنويه.');
   const label=audiences.find(a=>a.value===pending.current.audience).label;
   setMessage(`تم حفظ «${label}» إلى ${result.data.recipients} حساب، وجدولة إشعارات الأجهزة المفعّلة.`);
   pending.current=null;setTitle('');setBody('');setReview(false);
  }catch(e){setMessage(e.message);if(e.status&&e.status<500)pending.current=null;}
  finally{lock.current=false;setBusy(false);}
 };
 const retry=async()=>{if(lock.current)return;lock.current=true;setBusy(true);try{const result=await mutate('push-retry',{});setMessage(`تمت إعادة جدولة ${result.data.retried} محاولة فاشلة صالحة للإرسال.`);}catch(e){setMessage(e.message);}finally{lock.current=false;setBusy(false);}};
 return <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5"><div className="flex flex-wrap gap-3"><button type="button" disabled={busy} onClick={()=>setOpen(!open)} className="min-h-11 rounded-xl bg-blue-50 px-4 text-sm font-bold text-blue-700 disabled:opacity-40">إرسال تنويه</button><button type="button" disabled={busy} onClick={()=>void retry()} className="min-h-11 rounded-xl border border-slate-200 px-4 text-xs text-slate-600 disabled:opacity-40">إعادة محاولة الإشعارات الفاشلة</button></div><p className="mt-3 text-xs leading-7 text-slate-500">يُحفظ التنويه لدى الجمهور المحدد، ويُرسل للأجهزة التي فعّلت الإشعارات. قبول مزود الإشعارات لا يثبت وصول الهاتف أو قراءة المستلم.</p>
 {open&&<form onSubmit={send} className="mt-4 space-y-4"><fieldset disabled={busy||!!pending.current} className="space-y-4"><legend className="mb-3 text-sm font-semibold text-slate-800">الجمهور المستهدف</legend><div className="grid gap-2 sm:grid-cols-3">{audiences.map(option=><label key={option.value} className={'flex cursor-pointer items-start gap-2 rounded-xl border p-3 '+(audience===option.value?'border-blue-500 bg-blue-50':'border-slate-200 bg-white')}><input type="radio" name="announcement-audience" value={option.value} checked={audience===option.value} onChange={()=>{setAudience(option.value);setReview(false);}} className="mt-1 accent-blue-600"/><span><span className="block text-sm font-semibold text-slate-800">{option.label}</span><span className="mt-1 block text-xs leading-6 text-slate-500">{option.description}</span></span></label>)}</div><label className="block text-sm text-slate-700">العنوان<input required maxLength={100} value={title} onChange={e=>{setTitle(e.target.value);setReview(false);}} className="mt-2 min-h-11 w-full rounded-xl border border-slate-200 px-3"/></label><label className="block text-sm text-slate-700">نص التنويه<textarea required maxLength={1000} value={body} onChange={e=>{setBody(e.target.value);setReview(false);}} className="mt-2 min-h-28 w-full rounded-xl border border-slate-200 p-3"/></label></fieldset>
 {review&&<div className="space-y-2 rounded-xl border border-amber-100 bg-amber-50 p-4 text-sm leading-7 text-amber-900"><p><strong>{selected.label}</strong> · {selected.description}</p><p className="font-semibold">{title.trim()}</p><p className="whitespace-pre-wrap break-words">{body.trim()}</p><p className="text-xs">راجع النص والجمهور قبل تأكيد الإرسال.</p></div>}
 <div className="flex flex-wrap gap-2"><button disabled={busy} className="min-h-11 rounded-xl bg-blue-600 px-4 text-sm font-bold text-white disabled:opacity-40">{busy?'جارٍ الحفظ…':pending.current?'إعادة محاولة نفس التنويه':review?`تأكيد الإرسال — ${selected.label}`:'مراجعة التنويه'}</button>{review&&!pending.current&&<button type="button" disabled={busy} onClick={()=>setReview(false)} className="min-h-11 rounded-xl border px-4 text-sm text-slate-600">تعديل</button>}</div></form>}
 {message&&<p role="status" className="mt-3 rounded-xl bg-slate-50 p-3 text-sm leading-7 text-slate-700">{message}</p>}<AdminPushHealth/></section>;
}
