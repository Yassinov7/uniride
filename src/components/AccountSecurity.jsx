'use client';
import { useRef, useState } from 'react';
import { changeProfilePassword } from '@/lib/profile-client';
import { passwordError } from '@/lib/student-profile.mjs';
import { LockKeyhole } from 'lucide-react';
export default function AccountSecurity(){
 const [password,setPassword]=useState(''),[confirmation,setConfirmation]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState('');const saving=useRef(false);
 const save=async e=>{e.preventDefault();if(saving.current)return;const error=passwordError(password,confirmation);if(error){setMessage(error);return;}saving.current=true;setBusy(true);setMessage('');try{await changeProfilePassword(password);setPassword('');setConfirmation('');setMessage('تم تغيير كلمة المرور بنجاح.');}catch(e){setMessage(e.message);}finally{saving.current=false;setBusy(false);}};
 return <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><h2 className="flex items-center gap-2 font-bold text-slate-900"><LockKeyhole size={19}/>أمان الحساب</h2><form onSubmit={save} className="mt-4 space-y-4"><fieldset disabled={busy} className="space-y-4"><label className="block text-sm text-slate-600">كلمة المرور الجديدة<input type="password" required minLength={6} maxLength={128} autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)} className="mt-2 min-h-11 w-full rounded-xl border px-3"/></label><label className="block text-sm text-slate-600">تأكيد كلمة المرور<input type="password" required minLength={6} maxLength={128} autoComplete="new-password" value={confirmation} onChange={e=>setConfirmation(e.target.value)} className="mt-2 min-h-11 w-full rounded-xl border px-3"/></label><button className="min-h-11 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white">{busy?'جارٍ التغيير…':'تغيير كلمة المرور'}</button></fieldset><p role="status" className="text-sm text-slate-600">{message}</p></form></section>;
}
