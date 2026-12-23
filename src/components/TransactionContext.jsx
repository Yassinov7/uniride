export default function TransactionContext({ description }) {
 const match=/^(خصم|استرداد) (ذهاب|عودة) (\d{4}-\d{2}-\d{2})$/.exec(description||'');
 if(!match)return null;
 return <span className="mt-2 flex flex-wrap gap-1.5 text-[10px]"><span className="rounded-lg bg-blue-50 px-2 py-1 font-semibold text-blue-700">{match[1]} · {match[2]}</span><span className="rounded-lg bg-slate-100 px-2 py-1 text-slate-600">يوم الخدمة {match[3]}</span></span>;
}
