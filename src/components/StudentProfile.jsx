'use client';
import { latinDigits } from '@/lib/ui-format.mjs';
import ModernSelect from '@/components/ui/ModernSelect';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { Eye, EyeOff, LockKeyhole, Pencil, RefreshCw, UserRound } from 'lucide-react';
import toast from 'react-hot-toast';
import { apiData } from '@/lib/api';
import { mutate } from '@/lib/mutations';
import { changeProfilePassword } from '@/lib/profile-client';
import { profileForm, profileError, passwordError } from '@/lib/student-profile.mjs';
import { useUserStore } from '@/store/userStore';
import StudentLocationBirthday from '@/components/StudentLocationBirthday';
import SupervisorCard from '@/components/SupervisorCard';

const input = 'mt-2 min-h-12 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-slate-50';
function ProfileContent({ user }) {
    const [mode, setMode] = useState('');
    const [form, setForm] = useState(() => profileForm(user));
    const [options, setOptions] = useState({ loading: true, error: '', universities: [], locations: [] });
    const [revision, setRevision] = useState(0);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [password, setPassword] = useState('');
    const [confirmation, setConfirmation] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const active = useRef(true);
    const saving = useRef(false);
    useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
    useEffect(() => {
        const controller = new AbortController();
        apiData('options', {}, { signal: controller.signal }).then(data => {
            if (!controller.signal.aborted) setOptions({ loading: false, error: '', universities: data.universities, locations: data.locations });
        }).catch(error => { if (!controller.signal.aborted) setOptions({ loading: false, error: error.message, universities: [], locations: [] }); });
        return () => controller.abort();
    }, [revision]);
    const retryOptions = () => { setOptions(previous => ({ ...previous, loading: true, error: '' })); setRevision(value => value + 1); };
    const open = value => { setForm(profileForm(user)); setPassword(''); setConfirmation(''); setShowPassword(false); setError(''); setMode(value); };
    const close = () => { if (!saving.current) { setMode(''); setError(''); setPassword(''); setConfirmation(''); setShowPassword(false); } };
    const save = async event => {
        event.preventDefault();
        if (saving.current) return;
        const validation = mode === 'edit' ? profileError(form) : passwordError(password, confirmation);
        if (validation) { setError(validation); return; }
        if (mode === 'edit' && (options.loading || options.error)) { setError('انتظر تحميل خيارات الجامعة والمنطقة قبل الحفظ.'); return; }
        saving.current = true; setBusy(true); setError('');
        try {
            if (mode === 'edit') {
                const result = await mutate('profile-update', form);
                const record = result?.data?.[0];
                if (!record || record.id !== user.id) throw new Error('تعذّر تأكيد الحفظ. حدّث بيانات الحساب قبل إعادة المحاولة.');
                if (!active.current || useUserStore.getState().user?.id !== user.id) return;
                useUserStore.setState(state => ({ user: { ...state.user, full_name: record.full_name, phone: record.phone, gender: record.gender, university_id: record.university_id, location_id: record.location_id } }));
                useUserStore.getState().retrySession();
                toast.success('تم حفظ بياناتك');
            } else {
                await changeProfilePassword(password);
                if (!active.current || useUserStore.getState().user?.id !== user.id) return;
                toast.success('تم تغيير كلمة المرور');
            }
            setMode(''); setPassword(''); setConfirmation(''); setShowPassword(false);
        } catch (error) { if (active.current) { setError(error.message); toast.error(error.message); } }
        finally { saving.current = false; if (active.current) setBusy(false); }
    };
    const nameFor = (list, id) => id == null ? 'غير محدد' : options.loading ? 'جارٍ التحميل…' : options.error ? 'تعذّر تحميل الاسم' : list.find(item => String(item.id) === String(id))?.name || 'الخيار المحفوظ غير متاح';
    const avatar = user.gender === 'male' ? '/avatars/male.jpg' : user.gender === 'female' ? '/avatars/female.jpg' : '/avatars/notsetgender.png';
    return <div dir="rtl" className="mx-auto mb-24 max-w-4xl space-y-5 p-4 text-right">
        <header><h1 className="flex items-center gap-3 text-xl font-bold text-slate-900"><span className="rounded-2xl bg-blue-600 p-3 text-white"><UserRound size={24} /></span>ملفي الشخصي</h1><p className="mt-3 text-sm leading-7 text-slate-500">راجع بياناتك وحدث معلومات التواصل وأمان حسابك</p></header>
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"><div className="flex items-center gap-4"><Image src={avatar} alt="الصورة الرمزية للحساب" width={88} height={88} className="h-20 w-20 rounded-2xl object-cover" /><div className="min-w-0"><h2 className="break-words text-lg font-bold text-slate-900">{latinDigits(user.full_name || 'أكمل اسمك في الملف الشخصي')}</h2><span className="mt-2 inline-block rounded-lg bg-blue-50 px-3 py-1 text-xs font-medium text-blue-700">حساب طالب</span></div></div><dl className="mt-6 grid gap-3 sm:grid-cols-2">{[
            ['رقم الهاتف', user.phone || 'غير محدد'], ['الجنس', user.gender === 'male' ? 'ذكر' : user.gender === 'female' ? 'أنثى' : 'غير محدد'], ['الجامعة', nameFor(options.universities, user.university_id)], ['المنطقة', nameFor(options.locations, user.location_id)],
        ].map(([label, value]) => <div key={label} className="rounded-xl bg-slate-50 p-4"><dt className="text-xs text-slate-500">{label}</dt><dd className="mt-2 break-words text-sm font-semibold text-slate-800" dir="auto">{value}</dd></div>)}</dl>
            {options.error && <div role="alert" className="mt-4 rounded-xl bg-amber-50 p-3 text-sm leading-7 text-amber-900">{options.error}<button type="button" onClick={retryOptions} className="inline-flex min-h-11 items-center gap-2 px-3 underline"><RefreshCw size={14} />إعادة تحميل الخيارات</button></div>}
            {!mode && <div className="mt-5 flex flex-wrap gap-3"><button type="button" onClick={() => open('edit')} className="flex min-h-12 items-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white"><Pencil size={17} />تعديل البيانات</button><button type="button" onClick={() => open('password')} className="flex min-h-12 items-center gap-2 rounded-xl bg-slate-100 px-4 text-sm font-semibold text-slate-700"><LockKeyhole size={17} />تغيير كلمة المرور</button></div>}
        </section>
        {!!mode && <section aria-labelledby="profile-editor-title" className="rounded-2xl border border-blue-100 bg-white p-5 shadow-sm"><h2 id="profile-editor-title" className="font-bold text-slate-900">{mode === 'edit' ? 'تعديل بياناتي' : 'تغيير كلمة المرور'}</h2><form onSubmit={save} className="mt-5 space-y-4" aria-busy={busy}><fieldset disabled={busy} className="space-y-4 disabled:opacity-70">
            {mode === 'edit' ? <><div className="grid gap-4 sm:grid-cols-2"><label className="text-xs text-slate-500">الاسم الكامل<input required autoComplete="name" maxLength={200} value={form.full_name} onChange={event => setForm({ ...form, full_name: event.target.value })} className={input} /></label><label className="text-xs text-slate-500">رقم الهاتف<input type="tel" autoComplete="tel" maxLength={40} dir="ltr" value={form.phone} onChange={event => setForm({ ...form, phone: event.target.value })} className={input} /></label><label className="text-xs text-slate-500">الجنس<ModernSelect required value={form.gender} onChange={event => setForm({ ...form, gender: event.target.value })} className={input}><option value="" disabled>اختر الجنس</option><option value="male">ذكر</option><option value="female">أنثى</option></ModernSelect></label>{[
                { label: 'الجامعة', key: 'university_id', list: options.universities }, { label: 'المنطقة', key: 'location_id', list: options.locations },
            ].map(({ label, key, list }) => <label key={key} className="text-xs text-slate-500">{label}<ModernSelect disabled={options.loading || !!options.error} value={form[key] ?? ''} onChange={event => setForm({ ...form, [key]: event.target.value === '' ? null : key === 'location_id' ? Number(event.target.value) : event.target.value })} className={input}><option value="">غير محدد</option>{form[key] != null && !list.some(item => String(item.id) === String(form[key])) && <option value={form[key]} disabled>الخيار المحفوظ غير متاح</option>}{list.map(item => <option key={item.id} value={item.id}>{latinDigits(item.name)}</option>)}</ModernSelect></label>)}</div><p className="text-xs leading-7 text-slate-500">تعديل الجامعة أو المنطقة لا يغيّر الرحلات والحركات المالية المسجّلة سابقاً.</p></> : <><p className="text-sm leading-7 text-slate-500">استخدم كلمة مرور قوية بين 6 و128 حرفاً. قد يُطلب منك تسجيل الدخول مجدداً لتأكيد التغيير.</p><label className="block text-xs text-slate-500">كلمة المرور الجديدة<input type={showPassword ? 'text' : 'password'} required minLength={6} maxLength={128} autoComplete="new-password" value={password} onChange={event => setPassword(event.target.value)} className={input} /></label><label className="block text-xs text-slate-500">تأكيد كلمة المرور<input type={showPassword ? 'text' : 'password'} required minLength={6} maxLength={128} autoComplete="new-password" value={confirmation} onChange={event => setConfirmation(event.target.value)} className={input} /></label><button type="button" aria-pressed={showPassword} onClick={() => setShowPassword(value => !value)} className="flex min-h-11 items-center gap-2 text-xs text-slate-600">{showPassword ? <EyeOff size={16} /> : <Eye size={16} />}{showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}</button></>}
            {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm leading-7 text-red-700">{error}</p>}
            <div className="flex flex-wrap gap-3"><button type="submit" disabled={mode === 'edit' && (options.loading || !!options.error)} className="min-h-12 rounded-xl bg-blue-600 px-5 text-sm font-semibold text-white disabled:opacity-40">{busy ? 'جارٍ الحفظ…' : 'حفظ التغييرات'}</button><button type="button" onClick={close} className="min-h-12 rounded-xl bg-slate-100 px-5 text-sm text-slate-700">إلغاء</button></div></fieldset></form></section>}
        <StudentLocationBirthday />
        <SupervisorCard />
    </div>;
}
export default function StudentProfile() {
    const user = useUserStore(state => state.user);
    if (!user) return <p role="status" className="p-6 text-center text-sm text-slate-500">جارٍ تحميل بيانات الحساب…</p>;
    return <ProfileContent key={user.id} user={user} />;
}
