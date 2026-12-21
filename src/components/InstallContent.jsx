'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
    ArrowRight,
    CheckCircle2,
    Download,
    EllipsisVertical,
    Share,
    Smartphone,
    Copy
} from 'lucide-react';

import { usePWAInstall } from '@/components/PWAInstallProvider';
import { useUserStore } from '@/store/userStore';

function Steps({ items }) {
    return (
        <ol className="mt-5 space-y-4">
            {items.map((item, index) => (
                <li
                    key={item}
                    className="flex gap-3 text-sm leading-7 text-slate-600"
                >
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-blue-50 text-xs font-bold text-blue-700">
                        {index + 1}
                    </span>

                    <span>{item}</span>
                </li>
            ))}
        </ol>
    );
}

export default function InstallContent({ internal = false }) {
    const user = useUserStore(state => state.user);
    const {
        canInstall,
        installed,
        standalone,
        busy,
        install: requestInstall
    } = usePWAInstall();

    const [message, setMessage] = useState('');
    const [url, setUrl] = useState('');
    const [copyMessage, setCopyMessage] = useState('');

    const linkInput = useRef(null);

    useEffect(() => {
        setUrl(`${window.location.origin}/install`);
    }, []);

    const install = async () => {
        if (!canInstall || busy) return;

        setMessage('');

        const outcome = await requestInstall();

        if (outcome === 'accepted') {
            setMessage(
                'تم قبول طلب التثبيت. أكمل خطوات المتصفح إن ظهرت.'
            );
        } else if (outcome === 'dismissed') {
            setMessage(
                'يمكنك التثبيت لاحقاً باتباع الخطوات أدناه.'
            );
        } else if (outcome === 'error') {
            setMessage(
                'لم يكتمل طلب التثبيت. اتبع خطوات جهازك أدناه.'
            );
        }
    };

    const copy = async () => {
        if (!url) return;

        try {
            await navigator.clipboard.writeText(url);

            setCopyMessage(
                'تم نسخ الرابط. افتحه في متصفح جهازك.'
            );
        } catch {
            linkInput.current?.focus();
            linkInput.current?.select();

            setCopyMessage(
                'تم تحديد الرابط. انسخه يدوياً وافتحه في متصفح جهازك.'
            );
        }
    };

    return (
        <div
            dir="rtl"
            className={
                internal
                    ? 'w-full px-4 py-6 text-right sm:px-6'
                    : 'min-h-dvh bg-gradient-to-br from-blue-50 via-slate-50 to-white px-4 py-8 pb-[max(2rem,env(safe-area-inset-bottom))] text-right sm:py-12'
            }
        >
            <div className="mx-auto max-w-4xl space-y-5">

                {/* رابط العودة في الصفحة الخارجية فقط */}
                {!internal && (
                    <Link
                        href="/auth-redirect"
                        className="inline-flex min-h-11 items-center gap-2 text-sm text-slate-600 transition hover:text-blue-600"
                    >
                        <ArrowRight size={17} />
                        العودة إلى UniRide
                    </Link>
                )}

                {/* البطاقة الرئيسية */}
                <section className="rounded-3xl border border-blue-100 bg-white p-6 text-center shadow-sm sm:p-9">

                    <Image
                        src="/android-chrome-192x192.png?v=20261220"
                        alt="UniRide"
                        width={96}
                        height={96}
                        priority
                        className="mx-auto rounded-3xl shadow-sm"
                    />

                    <p className="mt-5 text-sm font-bold text-blue-600">
                        UniRide بين تطبيقاتك
                    </p>

                    <h1 className="mt-2 text-2xl font-bold leading-relaxed text-slate-900 sm:text-3xl">
                        رحلاتك أقرب… ثبّت التطبيق
                    </h1>

                    <p className="mx-auto mt-3 max-w-xl text-sm leading-8 text-slate-500">
                        أضف UniRide إلى الشاشة الرئيسية للوصول بسرعة
                        إلى حجوزاتك ورحلاتك ومحفظتك، دون البحث عن
                        الرابط كل مرة.
                    </p>

                    {installed ? (
                        <p
                            role="status"
                            className="mt-5 flex items-center justify-center gap-2 rounded-xl bg-emerald-50 p-4 text-sm font-semibold text-emerald-800"
                        >
                            <CheckCircle2 size={20} />

                            {standalone ? 'أنت تستخدم UniRide بوضع التطبيق بالفعل' : 'تم تثبيت UniRide. افتحه من أيقونته على جهازك.'}
                        </p>
                    ) : canInstall ? (
                        <button
                            type="button"
                            onClick={install}
                            disabled={busy}
                            className="mx-auto mt-5 flex min-h-12 items-center justify-center gap-2 rounded-xl bg-blue-600 px-6 text-sm font-bold text-white transition hover:bg-blue-700 disabled:opacity-50"
                        >
                            <Download size={19} />

                            {busy
                                ? 'جارٍ فتح طلب التثبيت…'
                                : 'تثبيت UniRide الآن'}
                        </button>
                    ) : (
                        <a
                            href="#install-instructions"
                            className="mx-auto mt-5 inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-blue-600 px-6 text-sm font-bold text-white transition hover:bg-blue-700"
                        >
                            <Download size={19} />
                            طريقة تثبيت التطبيق
                        </a>
                    )}

                    {message && (
                        <p
                            role="status"
                            className="mt-4 rounded-xl bg-slate-50 p-3 text-sm leading-7 text-slate-600"
                        >
                            {message}
                        </p>
                    )}
                </section>

                {/* تعليمات التثبيت */}
                <nav aria-label="اختيار تعليمات الجهاز" className="flex flex-wrap justify-center gap-3">
                    <a href="#install-ios" className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700"><Share size={16} />خطوات آيفون وآيباد</a>
                    <a href="#install-android" className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700"><Smartphone size={16} />خطوات أندرويد</a>
                </nav>
                <div
                    id="install-instructions"
                    className="grid scroll-mt-28 items-start gap-5 md:grid-cols-2"
                >

                    {/* iOS */}
                    <section id="install-ios" className="scroll-mt-28 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">

                        <h2 className="flex items-center gap-3 text-lg font-bold text-slate-900">
                            <span className="rounded-xl bg-slate-100 p-3">
                                <Share size={22} />
                            </span>

                            آيفون وآيباد
                        </h2>

                        <p className="mt-3 text-xs leading-7 text-slate-500">
                            التثبيت باستخدام متصفح Safari.
                        </p>

                        <Steps
                            items={[
                                'افتح رابط UniRide في Safari، خارج واتساب أو متصفح التطبيقات.',
                                'اضغط على زر المشاركة في المتصفح.',
                                'اختر «إضافة إلى الشاشة الرئيسية» (Add to Home Screen).',
                                'إذا ظهر خيار «فتح كتطبيق ويب» (Open as Web App)، فعّله.',
                                'اضغط «إضافة»، ثم افتح UniRide من الأيقونة الجديدة.'
                            ]}
                        />

                        <div className="mt-4 flex items-start gap-2 rounded-xl bg-blue-50 p-3 text-xs leading-7 text-blue-700">
                            <Share
                                size={17}
                                className="mt-1 shrink-0"
                            />

                            لا تحتاج إلى تحميل التطبيق من App Store.
                        </div>
                    </section>

                    {/* Android */}
                    <section id="install-android" className="scroll-mt-28 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">

                        <h2 className="flex items-center gap-3 text-lg font-bold text-slate-900">
                            <span className="rounded-xl bg-emerald-50 p-3 text-emerald-700">
                                <Smartphone size={22} />
                            </span>

                            أندرويد
                        </h2>

                        <p className="mt-3 text-xs leading-7 text-slate-500">
                            التثبيت باستخدام متصفح Google Chrome.
                        </p>

                        <Steps
                            items={[
                                'افتح رابط UniRide في Chrome، خارج واتساب أو متصفح التطبيقات.',
                                'اضغط زر «تثبيت UniRide الآن» أعلى الصفحة إذا ظهر.',
                                'أو افتح قائمة المتصفح ⋮.',
                                'اختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».',
                                'أكّد التثبيت، ثم افتح UniRide من الأيقونة الجديدة.'
                            ]}
                        />

                        <div className="mt-4 flex items-start gap-2 rounded-xl bg-slate-50 p-3 text-xs leading-7 text-slate-500">
                            <EllipsisVertical
                                size={17}
                                className="mt-1 shrink-0"
                            />

                            قد يختلف اسم الخيار ومكانه حسب المتصفح
                            وإصدار الجهاز.
                        </div>
                    </section>
                </div>

                {/* مشاركة ونسخ رابط التثبيت */}
                <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">

                    <h2 className="font-semibold text-slate-900">
                        الرابط مفتوح داخل واتساب أو تطبيق آخر؟
                    </h2>

                    <p className="mt-2 text-sm leading-7 text-slate-500">
                        انسخ الرابط وافتحه في Safari على آيفون أو
                        Chrome على أندرويد، ثم اتبع خطوات التثبيت.
                    </p>

                    <label
                        htmlFor="install-url"
                        className="sr-only"
                    >
                        رابط صفحة تثبيت UniRide
                    </label>

                    <div className="mt-4 flex flex-col gap-3 sm:flex-row">

                        <input
                            ref={linkInput}
                            id="install-url"
                            value={url}
                            readOnly
                            dir="ltr"
                            onFocus={event => event.target.select()}
                            className="min-h-12 min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-600 outline-none focus:ring-2 focus:ring-blue-500"
                        />

                        <button
                            type="button"
                            onClick={copy}
                            disabled={!url}
                            className="flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-blue-50 px-5 text-sm font-semibold text-blue-700 transition hover:bg-blue-100 disabled:opacity-40"
                        >
                            <Copy size={17} />
                            نسخ الرابط
                        </button>
                    </div>

                    <p className="mt-4 text-xs leading-7 text-slate-500">
                        التثبيت لا ينشئ حساباً جديداً. سجّل الدخول
                        بحسابك المعتاد، وتحتاج إلى اتصال بالإنترنت
                        لعرض البيانات وحفظ العمليات.
                    </p>
                </section>

                <section className="rounded-2xl border border-blue-100 bg-blue-50 p-5 text-sm leading-8 text-blue-900"><h2 className="font-bold">بعد التثبيت: فعّل إشعارات الرحلات</h2><p className="mt-2">افتح التطبيق من أيقونته، سجّل الدخول، ثم افتح جرس الإشعارات واضغط «تفعيل الإشعارات». على iPhone يلزم iOS 16.4 أو أحدث وفتح النسخة المثبتة على الشاشة الرئيسية. يمكنك تجربة الاستقبال وإخفاء تفاصيل شاشة القفل من صفحة الإشعارات.</p>{internal && user && <Link href={`/${user.role}/notifications`} className="mt-3 inline-flex min-h-11 items-center font-bold">فتح إعدادات الإشعارات ←</Link>}</section>
                {copyMessage && <p role="status" className="rounded-xl bg-blue-50 p-3 text-sm leading-7 text-blue-800">{copyMessage}</p>}
                <p className="pb-2 text-center text-xs text-slate-400">
                    UniRide · رحلتك تبدأ من هنا
                </p>

            </div>
        </div>
    );
}
