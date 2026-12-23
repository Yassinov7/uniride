'use client';
import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';
import { Camera, RotateCcw } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useUserStore } from '@/store/userStore';

export default function DriverArrivalCamera({ rideId, onPhoto, busy }) {
    const video=useRef(null), stream=useRef(null), active=useRef(true);
    const [error,setError]=useState(''), [preview,setPreview]=useState(''), [uploading,setUploading]=useState(false), [ready,setReady]=useState(false);
    const user=useUserStore(s=>s.user);
    const stop=()=>{stream.current?.getTracks().forEach(track=>track.stop());stream.current=null;};
    useEffect(()=>{active.current=true;return()=>{active.current=false;stop();};},[]);
    useEffect(()=>()=>{if(preview)URL.revokeObjectURL(preview);},[preview]);
    const start=async()=>{
        setError('');setReady(false);onPhoto(null);setPreview('');stop();
        try {
            if(!navigator.mediaDevices?.getUserMedia)throw new Error('الكاميرا تحتاج اتصال HTTPS أو تطبيقًا مثبتًا.');
            const media=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:720}},audio:false});
            if(!active.current){media.getTracks().forEach(t=>t.stop());return;}
            stream.current=media;video.current.srcObject=media;await video.current.play();setReady(true);
        }catch(e){if(active.current)setError(e.name==='NotAllowedError'?'اسمح للتطبيق باستخدام الكاميرا ثم حاول مجددًا.':e.message||'تعذر فتح الكاميرا.');}
    };
    const capture=async()=>{
        if(!video.current?.videoWidth||uploading)return;setUploading(true);setError('');
        try{
            const canvas=document.createElement('canvas');canvas.width=video.current.videoWidth;canvas.height=video.current.videoHeight;canvas.getContext('2d').drawImage(video.current,0,0);
            const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',0.85));
            if(!blob||blob.size>3145728)throw new Error('تعذر تجهيز الصورة. أعد الالتقاط.');
            const path=`${user.id}/${rideId}/${crypto.randomUUID()}.jpg`;
            const {error:failure}=await supabase.storage.from('driver-arrivals').upload(path,blob,{contentType:'image/jpeg',upsert:false});
            if(failure)throw new Error('تعذر رفع الصورة. تحقق من الاتصال وإعداد ترحيل v20 ثم أعد الالتقاط.');
            if(active.current){setPreview(URL.createObjectURL(blob));onPhoto(path);setReady(false);stop();}
        }catch(e){if(active.current)setError(e.message);}finally{if(active.current)setUploading(false);}
    };
    return <section className="space-y-3 rounded-2xl border border-blue-100 bg-blue-50 p-4"><h3 className="font-semibold text-blue-900">صورة الوصول إلى الجامعة</h3><p className="text-xs leading-6 text-blue-800">التقط الصورة الآن من الكاميرا. يُحفظ وقت استلامها على الخادم مع تأكيد الذهاب.</p>
        <video ref={video} muted playsInline className={preview?'hidden':'aspect-video w-full rounded-xl bg-slate-900 object-cover'}/>
        {preview&&<Image width={1280} height={720} unoptimized src={preview} alt="صورة الوصول الملتقطة الآن" className="aspect-video w-full rounded-xl object-cover"/>}
        {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
        <div className="flex gap-2">{ready?<button type="button" disabled={uploading||busy} onClick={capture} className="flex min-h-11 items-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white disabled:opacity-40"><Camera size={17}/>{uploading?'جارٍ رفع الصورة…':'التقاط الصورة'}</button>:<button type="button" disabled={uploading||busy} onClick={start} className="flex min-h-11 items-center gap-2 rounded-xl border border-blue-200 bg-white px-4 text-sm font-semibold text-blue-700"><RotateCcw size={17}/>{preview?'إعادة الالتقاط':'فتح الكاميرا'}</button>}</div>
    </section>;
}
