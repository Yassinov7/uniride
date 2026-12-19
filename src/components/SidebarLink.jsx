'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { LoaderCircle } from 'lucide-react';

export default function SidebarLink({ href, icon, label, active, closeDrawer }) {
    const pathname = usePathname();
    const router = useRouter();
    const [pending, startTransition] = useTransition();
    return <Link href={href} aria-current={active ? 'page' : undefined} onClick={event => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
        closeDrawer?.();
        if (pathname === href) { event.preventDefault(); return; }
        event.preventDefault();
        startTransition(() => router.push(href));
    }} className={`flex min-h-11 items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition focus-visible:outline-2 focus-visible:outline-blue-500 ${active ? 'bg-blue-50 text-blue-700' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'}`}>
        {pending ? <LoaderCircle size={18} className="motion-safe:animate-spin" /> : icon}<span className="flex-1">{label}</span>{active && <span className="h-1.5 w-1.5 rounded-full bg-blue-500" />}
    </Link>;
}
