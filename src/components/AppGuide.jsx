import Link from 'next/link';
import { ArrowRight, ArrowLeft, BookOpen, Clock3 } from 'lucide-react';
import WaslaBranding from './WaslaBranding';
const studentSteps = [
    ['فعّل الإشعارات', 'من جرس الهيدر أو صفحة الإشعارات اضغط تفعيل الإشعارات واسمح بها. على iPhone افتح التطبيق المثبت على الشاشة الرئيسية أولًا. ستجد هنا الوصف الكامل لكل تحديث حتى لو اختصره الهاتف.', '/student/notifications', 'الإشعارات'],
    ['ابدأ بحسابك', 'سجّل الدخول بالحساب المعتمد من الإدارة، ثم راجع اسمك وهاتفك وجامعتك ومنطقتك في الملف الشخصي.', '/student/profile', 'فتح ملفي'],
    ['اطلب أيام الذهاب', 'من الحجز اختر أيام الأسبوع المتاحة ابتداءً من الغد، راجعها ثم أرسل الطلب. تابع حالة كل يوم؛ الموافقة لا تعني أنك وُزّعت على باص بعد.', '/student/request', 'حجوزاتي'],
    ['حدّد مواعيدك', 'بعد الموافقة أدخل المواعيد المتاحة في الحجز. ويمكنك تحديد انتهاء دوام كل يوم من تخطيط العودة؛ الوقت المتوقع يساعد المشرف ولا يؤكد جاهزيتك تلقائياً.', '/student/return#return-planning', 'تخطيط عودتي'],
    ['راجع رحلتك', 'بعد توزيعك افتح الرحلات القادمة وتفاصيلها. الانطلاق يختلف عن وصول الباص لجامعتك؛ إن لم يُحدّد الوصول سيظهر أنه غير معروف.', '/student/next', 'رحلاتي القادمة'],
    ['أكد انتهاء الدوام', 'يوم الرحلة، إذا كنت مسجّلاً على ذهاب اليوم، اضغط «أنهيت دوامي» من الرئيسية أو العودة بين 08:00 وقبل 18:00 بتوقيت دمشق. انتظر تثبيت توزيعك ثم راجع الباص وموعد جامعتك.', '/student/return', 'عودة اليوم'],
    ['تابع محفظتك', 'راجع الرصيد والحركات. للدفع عبر شام كاش، انسخ المعرّف أو افحص الرمز وأرسل صورة الإشعار للمشرف؛ الرصيد لا يضاف تلقائياً قبل مراجعته وتسجيله.', '/student/wallet', 'المحفظة'],
];
const adminSteps = [
    ['تابع التنبيهات', 'فعّل إشعارات جهازك من صفحة الإشعارات لتصلك طلبات الحجز الجديدة وتأكيدات جاهزية العودة وتغييرات أوقات انتهاء الدوام. الإشعارات لا تنفذ أي توزيع أو إجراء مالي تلقائيًا.', '/admin/notifications', 'الإشعارات'],
    ['راجع الحجوزات', 'راجع أيام الطلب ووافق أو ارفض الأيام المعلقة بعد التأكد من بيانات الطالب.', '/admin/requests', 'الحجوزات'],
    ['جهّز الذهاب', 'اختر اليوم والباص والطلاب المؤهلين، وراجع بيانات الأجرة والتكرار قبل إنشاء الرحلات. راجع التفاصيل ومواعيد الوصول لكل جامعة.', '/admin/rides/creatego', 'إنشاء الذهاب'],
    ['خطّط للعودة', 'اختر اليوم والجامعة ووقت انتهاء الدوام، ثم احفظ مسودة بالباص والطلاب والمواعيد. تغيّر وقت الطالب أو جامعته يحتاج مراجعة وإعادة حفظ الخطة.', '/admin/rides/returnplanning', 'التخطيط المسبق'],
    ['ثبّت الجاهزين يوم الرحلة', 'المسودة لا تنشئ توزيعاً فعلياً. اختر من أكدوا انتهاء الدوام وثبّت عودتهم. عند توزيع جزء من المجموعة تنتهي المسودة ويحتاج الباقون خطة أو باصاً آخر.', '/admin/rides/createreturn', 'عودة اليوم'],
    ['راجع العمليات', 'تابع الرحلات والطلاب ومواعيد الجامعات. الذهاب والتعديلات المالية تتبع الخيارات والصلاحيات المعتمدة؛ العودة بلا خصم أو استرداد إضافي.', '/admin/manage', 'إدارة الرحلات'],
];
export default function AppGuide({ base = '' }) {
    const groups = base === '/admin' ? [['للمشرف', adminSteps]] : [['للطالب', studentSteps]];
    const body = <div dir="rtl" className="mx-auto mb-16 max-w-4xl space-y-5 p-4 text-right"><Link href={base || '/auth-redirect'} className="inline-flex min-h-11 items-center gap-2 text-sm text-slate-500"><ArrowRight size={16} />العودة إلى UniRide</Link><header className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-8"><span className="inline-flex rounded-2xl bg-blue-50 p-3 text-blue-600"><BookOpen size={25} /></span><p className="mt-4 text-xs font-semibold text-blue-600">دليل سريع</p><h1 className="mt-2 text-2xl font-bold text-slate-900">كيف تستخدم UniRide؟</h1><p className="mt-3 text-sm leading-8 text-slate-500">خطوات واضحة من الموافقة على الحجز إلى رحلة العودة. الحسابات مخصصة للمستخدمين المعتمدين، والدخول حسب اعتماد الإدارة، وليس عبر تحميل عام.</p><p className="mt-4 flex items-start gap-2 rounded-xl bg-slate-50 p-3 text-xs leading-7 text-slate-600"><Clock3 size={17} className="mt-1 shrink-0" />كل أوقات التشغيل بتوقيت دمشق. المواعيد المتوقعة ليست وصولاً فعلياً أو تتبعاً مباشراً.</p></header>
        {groups.map(([label, steps]) => <section key={label} className="space-y-3"><h2 className="px-1 text-lg font-bold text-slate-800">{label}</h2><ol className="space-y-3">{steps.map(([title, detail, href, action], index) => <li key={title} className="flex gap-4 rounded-2xl border border-slate-200 bg-white p-5"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-sm font-bold text-blue-700">{index + 1}</span><div><h3 className="font-bold text-slate-800">{title}</h3><p className="mt-2 text-sm leading-8 text-slate-500">{detail}</p>{base && <Link href={href} className="mt-2 inline-flex min-h-11 items-center gap-2 text-xs font-bold text-blue-600">{action}<ArrowLeft size={14} /></Link>}</div></li>)}</ol></section>)}
        <section className="rounded-2xl border border-slate-200 bg-white p-5"><h2 className="font-bold text-slate-800">أسئلة سريعة</h2>{[
            ['تمت الموافقة، لماذا لا يظهر الباص؟', 'الموافقة على الطلب والتوزيع على رحلة خطوتان مختلفتان. يظهر الباص بعد تسجيلك على الرحلة.'],
            ['هل حفظ خطة العودة يحجز لي مقعداً نهائياً؟', 'هو حجز مبدئي للتخطيط فقط. يلزم تأكيد جاهزيتك يوم الرحلة وتثبيت المشرف للتوزيع.'],
            ['هل يُخصم مبلغ جديد عند تأكيد العودة؟', 'لا. التأكيد والتخطيط والتوزيع على العودة لا يضيفون خصماً أو استرداداً.'],
            ['غيّرت موعد انتهاء الدوام، ماذا يحدث؟', 'الخطة السابقة تحتاج مراجعة المشرف، ولا ينقلك النظام تلقائياً. بعد التوزيع الفعلي تواصل معه للتغيير.'],
            ['لماذا لم يظهر مبلغ تحويل شام كاش فوراً؟', 'يحتاج المشرف مراجعة الإشعار وتسجيل المبلغ داخل التطبيق. أرسل له صورة الإشعار واسمك المسجل والمبلغ.'],
        ].map(([question, answer]) => <details key={question} className="border-b border-slate-100 py-3 last:border-0"><summary className="cursor-pointer py-2 text-sm font-semibold text-slate-700">{question}</summary><p className="mt-2 text-sm leading-8 text-slate-500">{answer}</p></details>)}</section>
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white p-5"><Link href={base ? `${base}/install` : '/install'} className="min-h-11 py-3 text-sm font-bold text-blue-600">إرشادات تثبيت التطبيق ←</Link><WaslaBranding compact href={`${base}/about`} /></div>
    </div>;
    return base ? body : <main className="min-h-dvh bg-slate-50 py-6">{body}</main>;
}
