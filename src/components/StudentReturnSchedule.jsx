import { returnProgress } from '@/lib/return-schedule.mjs';
import { clock12, latinDigits } from '@/lib/ui-format.mjs';
import { ArrowLeft, BusFront, Clock3, Flag, Users, CheckCircle2 } from 'lucide-react';

const number=value=>value===null?'—':value.toLocaleString('ar-SY-u-nu-latn');
const ordinal=value=>({1:'الأولى',2:'الثانية',3:'الثالثة',4:'الرابعة',5:'الخامسة',6:'السادسة',7:'السابعة',8:'الثامنة',9:'التاسعة',10:'العاشرة'}[value]||`رقم ${number(value)}`);

export default function StudentReturnSchedule({ data }) {
 if(!data)return null;
 if(['ineligible','excluded'].includes(data.state))return null;
 if(!data.schedule)return <p className="rounded-xl bg-slate-50 p-3 text-xs leading-7 text-slate-500">جدول العودة غير متاح حاليًا. حدّث الحالة لإعادة تحميله.</p>;
 const board=returnProgress(data), {current,next}=board;
 const headline=current?current.last?'حان موعد الرحلة الأخيرة':`حان موعد الرحلة ${ordinal(current.number)}`:next?`القادمة: الرحلة ${ordinal(next.number)}`:'لم تُعلن مواعيد العودة بعد';
 const highlighted=current||next;
 return <section aria-label="ملخص تقدم رحلات العودة" className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
  <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3"><h3 className="flex items-center gap-2 text-sm font-bold text-slate-900"><BusFront size={18} className="text-blue-600"/>أين وصلت رحلات العودة؟</h3><span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-medium text-slate-600"><Clock3 size={12}/>بحسب الجدول</span></header>
  <div className="space-y-4 p-4">
   <div className={`rounded-xl p-4 ${highlighted?.last?'bg-amber-50':'bg-blue-50'}`}>
    <p className={`text-base font-bold leading-7 ${highlighted?.last?'text-amber-950':'text-blue-950'}`}>{headline}</p>
    {highlighted&&<div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-slate-600"><span className="inline-flex items-center gap-1"><Clock3 size={14}/>{clock12(highlighted.time)}</span><span>{latinDigits(highlighted.bus_name||'الباص لم يُسمّ بعد')}</span>{highlighted.last&&<span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 font-bold text-amber-800"><Flag size={12}/>الأخيرة المتوقعة اليوم</span>}</div>}
    {board.own&&<p className="mt-3 border-t border-blue-200/50 pt-2 text-xs font-semibold text-blue-800">أنت مسجل في الرحلة {ordinal(board.own.number)} من {number(board.total)}.</p>}
   </div>

   <dl className="grid grid-cols-3 gap-2 text-center">{[
    {label:'انطلقت بحسب الجدول',value:board.departedCount,color:'text-blue-700',bg:'bg-blue-50/60'},
    {label:'أنهوا دوامهم',value:board.finishedCount,color:'text-slate-900',bg:'bg-slate-50'},
    {label:'ينتظرون التوزيع',value:board.waitingCount,color:'text-emerald-700',bg:'bg-emerald-50'},
   ].map(item=><div key={item.label} className={`rounded-xl px-2 py-3 ${item.bg}`}><dt className="min-h-8 text-[10px] font-medium leading-4 text-slate-500 sm:text-xs">{item.label}</dt><dd className={`mt-1 text-2xl font-bold tabular-nums ${item.color}`}>{number(item.value)}</dd></div>)}</dl>

   {board.waitingCount!==null?<div className="flex items-start gap-2 rounded-xl border border-emerald-100 bg-emerald-50/50 p-3"><Users size={18} className="mt-0.5 shrink-0 text-emerald-600"/><p className="text-xs leading-7 text-emerald-900">{board.waitingCount>0?<>بانتظار توزيع المشرف الآن: <strong className="text-sm">{number(board.waitingCount)}</strong> من الطلاب الذين أكدوا انتهاء دوامهم.</>:'لا يوجد طلاب أكدوا انتهاء دوامهم وينتظرون التوزيع حاليًا.'} {data.canConfirm&&'عند انتهاء دوامك، اضغط الزر أدناه لتنضم إلى قائمة الجاهزين.'}</p></div>:<p className="rounded-xl bg-slate-50 p-3 text-xs leading-6 text-slate-500">عدد الطلاب المنتظرين غير متاح مؤقتًا. أعد تحديث الحالة.</p>}

   {current&&next&&<div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-3"><p className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700"><ArrowLeft size={15} className="text-blue-500"/>التالية: الرحلة {ordinal(next.number)}{next.last&&<span className="rounded-full bg-amber-100 px-2 py-1 text-[10px] text-amber-800">الأخيرة المتوقعة</span>}</p><strong className="text-sm text-slate-900">{clock12(next.time)}</strong></div>}
   {current&&!next&&<p className="text-xs leading-7 text-slate-500">{board.remaining>0?'موعد الرحلة التالية لم يُعلن بعد.':'حان موعد جميع رحلات العودة المعلنة اليوم، بحسب الجدول.'}</p>}

   {!!board.rides.length&&<details className="rounded-xl border border-slate-200"><summary className="min-h-11 cursor-pointer px-3 py-3 text-xs font-semibold text-blue-700">كل المواعيد · {number(board.rides.length)} رحلات معلنة{board.total>board.rides.length?` من ${number(board.total)} متوقعة`:''}</summary><ol className="divide-y divide-slate-100">{board.rides.map(ride=><li key={ride.id} className={`px-3 py-3 ${ride.own?'bg-blue-50':ride.id===highlighted?.id?'bg-slate-50':''}`}><div className="flex flex-wrap items-center justify-between gap-2"><p className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-slate-800">الرحلة {ordinal(ride.number)}{ride.own&&<span className="text-blue-600">· رحلتك</span>}{ride.last&&<span className="rounded-full bg-amber-100 px-2 py-1 text-[10px] text-amber-800">الأخيرة المتوقعة</span>}</p><span className={`inline-flex items-center gap-1 text-[10px] ${ride.departed?'text-emerald-700':'text-slate-500'}`}>{ride.departed?<CheckCircle2 size={12}/>:<Clock3 size={12}/>} {ride.departed?'انطلقت بحسب الجدول':'بانتظار الموعد'}</span></div><div className="mt-2 flex flex-wrap items-center justify-between gap-2"><strong className="text-sm text-slate-800">{clock12(ride.time)}</strong><span className="text-xs text-slate-500">{latinDigits(ride.bus_name||'الباص لم يُسمّ بعد')}</span></div></li>)}</ol></details>}
   {board.remaining>0&&<p className="text-xs leading-6 text-slate-500">بقيت {number(board.remaining)} رحلات متوقعة لم تُعلن مواعيدها بعد، بحسب عدد رحلات الذهاب.</p>}
   <p className="border-t border-slate-100 pt-3 text-[10px] leading-6 text-slate-400">الانطلاق محسوب من الموعد المسجل بتوقيت دمشق، وليس تأكيدًا فعليًا لحركة الباص. عدد المنتظرين لا يشمل من تم توزيعهم. ترتيب الرحلات والأخيرة قد يتغيران بتعديل المشرف. تتحدث البيانات كل دقيقة.</p>
  </div>
 </section>;
}
