'use client';
import { useRef, useState } from 'react';
import { Download } from 'lucide-react';
import toast from 'react-hot-toast';
import { apiData } from '@/lib/api';
import { dailyGoSheets } from '@/lib/daily-ride-export.mjs';
export default function DailyGoExport({ date }) {
    const [busy,setBusy]=useState(false);const lock=useRef(false);
    const exportAll=async()=>{if(lock.current)return;lock.current=true;setBusy(true);try{
        const selectedDate=date;const result=await apiData('admin-rides',{date:selectedDate,type:'go'});const sheets=dailyGoSheets(result.data,selectedDate);
        if(!sheets.length){toast('لا توجد رحلات ذهاب في هذا التاريخ.');return;}
        const XLSX=await import('xlsx');const book=XLSX.utils.book_new();
        for(const sheet of sheets){const worksheet=XLSX.utils.aoa_to_sheet(sheet.rows);worksheet['!cols']=[{wch:22},{wch:36},{wch:28},{wch:32}];XLSX.utils.book_append_sheet(book,worksheet,sheet.name);}
        XLSX.writeFile(book,`go-rides-${selectedDate}.xlsx`);toast.success('تم تصدير رحلات الذهاب في ورقة واحدة، كل رحلة أسفل الأخرى.');
    }catch(error){toast.error(error.message||'تعذّر تصدير الرحلات.');}finally{lock.current=false;setBusy(false);}};
    return <button type="button" disabled={busy||!date} onClick={exportAll} title={`تصدير كل رحلات الذهاب — ${date}`} className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-600 transition-colors hover:border-blue-300 hover:text-blue-700 disabled:opacity-40"><Download aria-hidden="true" size={15}/>{busy?'جارٍ التصدير…':'تصدير الذهاب Excel'}</button>;
}
