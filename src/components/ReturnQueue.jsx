export default function ReturnQueue({ queue }) {
    if (!queue) return null;
    return <aside aria-label="طابور انتهاء الدوام" className="rounded-xl border border-emerald-100 bg-emerald-50 p-3 text-xs leading-7 text-emerald-900"><p><strong>{queue.finished_count}</strong> طالب أكد انتهاء دوامه اليوم · <strong>{queue.waiting_count}</strong> بانتظار التوزيع</p>{queue.position != null && <p className="mt-1 text-sm font-bold">ترتيبك {queue.position} من {queue.waiting_count} · أمامك {queue.position - 1}</p>}<p className="mt-1 text-[10px] text-emerald-700">الترتيب حسب وقت التأكيد، ولا يضمن أولوية الباص؛ يراعي المشرف الجامعة والمنطقة والسعة. يتحدث كل دقيقة.</p></aside>;
}
