'use client';
import { useEffect, useState } from 'react';
import { mutate } from '@/lib/mutations';
import { useUserStore } from '@/store/userStore';
import Modal from './Modal';
const requests=new Map(), displayed=new Set();
export default function BirthdayCard(){
 const user=useUserStore(s=>s.user);const [card,setCard]=useState(null);
 useEffect(()=>{
  if(user?.role!=='student')return;let active=true;
  const check=()=>{const key=`${user.id}:${new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Damascus'}).format(new Date())}`;
   if(displayed.has(key))return;if(!requests.has(key))requests.set(key,mutate('birthday-card',{}).catch(()=>{requests.delete(key);return null;}));
   requests.get(key).then(r=>{if(active&&r?.data.show&&!displayed.has(key)){displayed.add(key);setCard(r.data);}});
  };const profileChanged=()=>{const key=`${user.id}:${new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Damascus'}).format(new Date())}`;requests.delete(key);check();};window.addEventListener('uniride-birthday-profile',profileChanged);check();const visibility=()=>{if(!document.hidden)check();};document.addEventListener('visibilitychange',visibility);const timer=setInterval(check,60000);
  return()=>{active=false;window.removeEventListener('uniride-birthday-profile',profileChanged);clearInterval(timer);document.removeEventListener('visibilitychange',visibility);};
 },[user?.id,user?.role]);
 if(!card)return null;
 return <Modal title="يوم ميلاد سعيد من UniRide" onClose={()=>setCard(null)}><div className="birthday-garden relative isolate overflow-hidden rounded-3xl border border-rose-100 bg-gradient-to-br from-rose-50 via-white to-violet-100 px-5 py-10 text-center"><div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">{Array.from({length:28},(_,i)=><span key={i} className="birthday-spark absolute text-xl" style={{left:`${(i*37)%100}%`,top:`${(i*23)%100}%`,animationDelay:`${(i%7)*0.17}s`,color:['#fb7185','#a78bfa','#fbbf24','#38bdf8'][i%4]}}>{i%3===0?'✦':i%3===1?'✧':'•'}</span>)}</div><div aria-hidden="true" className="relative text-6xl">🌷🌹🌷</div><p className="relative mt-6 text-xs font-bold tracking-widest text-rose-500">لك من عائلة UniRide</p><h2 className="relative mt-3 text-3xl font-bold leading-relaxed text-violet-950">كل عام وأنت بخير</h2><p className="relative mt-2 text-xl font-semibold text-rose-600">{card.name}</p><p className="relative mx-auto mt-5 max-w-sm text-sm leading-8 text-slate-600">نتمنى لك سنة مليئة بالفرح والنجاح، وأيامًا جميلة تصل فيها إلى كل أحلامك.</p><div aria-hidden="true" className="relative mt-6 text-4xl">🎂 🎉</div><button onClick={()=>setCard(null)} className="relative mt-7 min-h-12 rounded-2xl bg-violet-700 px-8 text-sm font-semibold text-white shadow-lg shadow-violet-200">شكرًا، نكمل الرحلة 💜</button></div><style jsx>{`@keyframes birthday-burst{0%{transform:translateY(25px) rotate(0deg) scale(.2);opacity:0}35%{opacity:1}100%{transform:translateY(-65px) rotate(160deg) scale(1.3);opacity:0}}.birthday-spark{animation:birthday-burst 2.8s ease-out 3 both}@media(prefers-reduced-motion:reduce){.birthday-spark{animation:none;opacity:.5}}`}</style></Modal>;
}
