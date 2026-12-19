import { LoaderCircle } from 'lucide-react';
export default function PageLoading() {
    return <div role="status" className="mx-auto max-w-5xl space-y-5 p-5"><div className="flex items-center gap-2 text-sm text-slate-500"><LoaderCircle size={17} className="motion-safe:animate-spin" />جارٍ فتح الصفحة…</div><div aria-hidden="true" className="space-y-4 motion-safe:animate-pulse"><div className="h-24 rounded-2xl bg-slate-200/60" /><div className="grid gap-4 sm:grid-cols-2"><div className="h-40 rounded-2xl bg-slate-200/60" /><div className="h-40 rounded-2xl bg-slate-200/60" /></div></div></div>;
}
