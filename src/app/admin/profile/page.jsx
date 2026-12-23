'use client';
import AccountSecurity from '@/components/AccountSecurity';
import { useUserStore } from '@/store/userStore';
export default function AdminProfile(){const user=useUserStore(s=>s.user);return <div dir="rtl" className="mx-auto max-w-3xl space-y-5 p-4"><header><h1 className="text-2xl font-bold text-slate-900">ملفي الشخصي</h1><p className="mt-2 text-sm text-slate-500">بيانات المشرف وأمان حسابه.</p></header><section className="rounded-2xl border bg-white p-5"><h2 className="font-bold">{user?.full_name}</h2><p className="mt-2 text-sm text-slate-500">{user?.phone||'لم يُحدد رقم هاتف للحساب'}</p></section><AccountSecurity/></div>;}
