'use client';
import { disableDevicePush } from '@/lib/push-client';
import { supabase } from '@/lib/supabase';
import { useRouter } from 'next/navigation';
import { useUserStore } from '@/store/userStore';
import toast from 'react-hot-toast';
import { useRef } from 'react';

export default function useLogout() {
    const router = useRouter();
    const busy = useRef(false);
    return async () => {
        if (busy.current) return;
        busy.current = true;
        const id = toast.loading('جارٍ تسجيل الخروج…');
        try {
            await disableDevicePush().catch(() => {});
            const { error } = await supabase.auth.signOut();
            if (error) throw error;
            useUserStore.getState().clearUser();
            router.replace('/login');
            toast.success('تم تسجيل الخروج', { id });
        } catch {
            toast.error('تعذّر تسجيل الخروج. تحقق من الاتصال وحاول مجددًا.', { id });
        } finally { busy.current = false; }
    };
}
