import Image from 'next/image';
import Link from 'next/link';
import { wasla } from '@/lib/app-info';

export default function WaslaBranding({ compact = false, dark = false, href = '/about' }) {
    return <Link href={href} aria-label="عن التطبيق — تطوير وصلة" className={`inline-flex items-center gap-3 ${dark ? 'text-slate-300' : 'text-slate-500'}`}><span className={compact ? 'text-[11px]' : 'text-xs'}>{wasla.attribution}</span><Image src={dark ? '/WASLA/wasla-dark.png' : '/WASLA/wasla-light.png'} alt="WASLA | وصلة" width={2172} height={724} className={`${compact ? 'w-20' : 'w-32'} h-auto object-contain`} /></Link>;
}
