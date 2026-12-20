'use client';

import { useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import SupervisorCard from '@/components/SupervisorCard';

export default function Register() {
    const router = useRouter();
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [loading, setLoading] = useState(false);

    const handleRegister = async () => {
        setLoading(true);

        try {
            const { error } = await supabase.auth.signUp({ email, password });

            if (error) {
                toast.error(error.message);
            } else {
                toast.success('تم إنشاء الحساب بنجاح، تحقق من بريدك الإلكتروني!');
                router.replace('/login');
            }
        } catch (err) {
            toast.error('حدث خطأ أثناء إنشاء الحساب');
            console.error(err);
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-blue-50 via-white to-orange-50 p-4">
            <div className="bg-white bg-opacity-90 rounded-xl shadow-xl w-full max-w-md p-8 space-y-6">

                {/* عنوان الصفحة */}
                <div className="flex justify-center">
                    <h1 className="text-3xl font-bold text-orange-500">UniRide</h1>
                </div>

                <h2 className="text-xl font-bold text-center text-orange-600">إنشاء حساب جديد</h2>

                {/* حقول الإدخال */}
                <input
                    type="email"
                    placeholder="البريد الإلكتروني"
                    className="w-full border border-gray-300 rounded-lg p-3 focus:outline-none focus:ring-2 focus:ring-orange-400 transition"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                />

                <input
                    type="password"
                    placeholder="كلمة المرور"
                    className="w-full border border-gray-300 rounded-lg p-3 focus:outline-none focus:ring-2 focus:ring-orange-400 transition"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                />

                {/* زر التسجيل */}
                <button
                    onClick={handleRegister}
                    disabled={loading}
                    className="w-full bg-orange-500 hover:bg-orange-600 text-white rounded-lg p-3 font-semibold transition"
                >
                    {loading ? 'جاري إنشاء الحساب...' : 'إنشاء حساب'}
                </button>

                {/* روابط إضافية */}
                <div className="flex justify-between text-sm">
                    <Link href="/login" className="text-blue-500 hover:underline">
                        لديك حساب؟ تسجيل دخول
                    </Link>
                    <Link href="/" className="text-gray-500 hover:underline">
                        العودة للرئيسية
                    </Link>
                </div>

                {/* بطاقة التواصل */}
                <SupervisorCard />
            </div>
        </div>
    );
}
