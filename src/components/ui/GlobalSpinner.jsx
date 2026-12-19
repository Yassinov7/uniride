'use client';
import { useEffect, useState } from 'react';
import { useLoadingStore } from '@/store/loadingStore';
import { BusFront, LoaderCircle } from 'lucide-react';

export default function GlobalSpinner() {
    const { isLoading, slow } = useLoadingStore();
    const [visible, setVisible] = useState(false);
    useEffect(() => {
        if (!isLoading) { setVisible(false); return; }
        const timer = setTimeout(() => setVisible(true), 180);
        return () => clearTimeout(timer);
    }, [isLoading]);
    if (!isLoading || !visible) return null;
    return <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-slate-950/25 p-5 backdrop-blur-sm" dir="rtl"><div role="status" aria-live="polite" className="w-full max-w-xs rounded-3xl border border-white bg-white p-7 text-center shadow-xl"><div className="relative mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-blue-50 text-blue-600"><BusFront size={28} /><LoaderCircle aria-hidden="true" size={19} className="absolute -bottom-1 -left-1 rounded-full bg-white text-blue-500 motion-safe:animate-spin" /></div><p className="font-semibold text-slate-800">{slow ? 'طلبك يستغرق وقتًا أطول' : 'جارٍ تنفيذ طلبك…'}</p><p className="mt-2 text-xs leading-6 text-slate-500">{slow ? 'لم نتأكد من النتيجة بعد. انتظر قليلًا لتجنب تكرار العملية.' : 'لحظات ونكمل معك'}</p></div></div>;
}
