import Image from 'next/image';
import { ExternalLink } from 'lucide-react';
import { wasla } from '@/lib/app-info';

export default function WaslaAboutSection() {
    const year = new Intl.DateTimeFormat('en', { year: 'numeric', timeZone: 'Asia/Damascus' }).format(new Date());
    return <section aria-labelledby="wasla-about-title" className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-5">
            <div><p className="text-xs font-semibold text-slate-400">من عائلة منتجات وصلة</p><h2 id="wasla-about-title" className="mt-2 text-xl font-bold text-slate-800">UniRide — أحد منتجات وصلة</h2></div>
            <Image src="/WASLA/wasla-light.png" alt="وصلة | WASLA" width={2172} height={724} className="h-auto w-36 object-contain" />
        </div>
        <p className="mt-5 text-sm leading-8 text-slate-600">وصلة هي الفريق وعائلة المنتجات التي ينتمي إليها UniRide. تبدأ من فهم مشكلة محددة، ثم تبني لها منتجًا بهويته وتجربته، يمنح كل مستخدم ما يحتاجه بحسب دوره.</p>
        <p className="mt-3 text-sm leading-8 text-slate-600">في UniRide، تتولى وصلة تصميم تجربة التطبيق وبناءه وتطويره: من حجز الطالب ومتابعة رحلته إلى أدوات المشرف لتنظيم الباصات والعودة والمحفظة والإشعارات. يجمع المنتج هذه المهام في تجربة مترابطة، مع الحفاظ على وضوح مسؤولية كل طرف.</p>
        <div className="mt-5 rounded-2xl bg-slate-50 px-4 py-3 text-xs leading-7 text-slate-500">تتولى إدارة النقل التشغيل اليومي، واعتماد الحجوزات وتوزيع الرحلات ومراجعة الدفعات. وتظهر قنوات التواصل مع المشرف داخل التطبيق لمتابعة هذه الأمور.</div>
        <a href={wasla.website} target="_blank" rel="noopener noreferrer" className="mt-4 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-blue-700">تعرّف إلى وصلة ومنتجاتها<ExternalLink size={15} /></a>
        <p className="mt-4 border-t border-slate-100 pt-4 text-xs leading-7 text-slate-400">© {year} وصلة | WASLA. جميع حقوق UniRide محفوظة.</p>
    </section>;
}
