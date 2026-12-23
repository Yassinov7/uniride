'use client';
import { useEffect, useRef } from 'react';
import { supabase } from '@/lib/supabase';
import { fetchApi } from '@/lib/api-response.mjs';
import { createSessionManager } from '@/lib/session.mjs';
import { useUserStore } from '@/store/userStore';
import { useWalletStore } from '@/store/walletStore';
import { useRideRequestStore } from '@/store/rideRequestStore';
import { useNextBookingStore } from '@/store/useNextBookingStore';
import { useManageRideStore } from '@/store/useManageRides';
import { useProfileStore } from '@/store/profileStore';
import { useAdminPublicStore } from '@/store/adminPublicStore';
import { useLoadingStore } from '@/store/loadingStore';
import { bindPushAccount } from '@/lib/push-client';

export default function SessionBoundary() {
    const manager = useRef(null);
    const revision = useUserStore(state => state.sessionRevision);
    useEffect(() => {
        try {
            for (const key of ['user-store', 'wallet-storage', 'ride-requests', 'next-booking', 'student-rides-history', 'public-store', 'profile-store']) localStorage.removeItem(key);
        } catch { /* Storage may be restricted; session validation still proceeds. */ }
        const session = createSessionManager({
            getSession: () => supabase.auth.getSession(),
            renewSession: () => supabase.auth.refreshSession(),
            verify: async (token, signal) => (await fetchApi('/api/session', { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store', signal })).user,
            publish: state => {
                if (!state.user && 'serviceWorker' in navigator) void bindPushAccount(null).catch(() => {});
                useUserStore.setState(state);
            },
            onIdentityChange: () => {
                if ('serviceWorker' in navigator) void bindPushAccount(null).catch(() => {});
                useLoadingStore.getState().setLoading(false);
                for (const store of [useWalletStore, useRideRequestStore, useNextBookingStore, useManageRideStore, useProfileStore, useAdminPublicStore]) store.setState(store.getInitialState(), true);
            },
        });
        manager.current = session;
        const { data: { subscription } } = supabase.auth.onAuthStateChange(session.authChanged);
        void session.refresh();
        let lastFocus = Date.now();
        const onFocus = () => {
            if (document.visibilityState === 'visible' && Date.now() - lastFocus > 60000) { lastFocus = Date.now(); void session.refresh(); }
        };
        document.addEventListener('visibilitychange', onFocus);
        window.addEventListener('focus', onFocus);
        const onOnline = () => { lastFocus = Date.now(); void session.refresh(); };
        window.addEventListener('online', onOnline);
        return () => { subscription.unsubscribe(); session.dispose(); document.removeEventListener('visibilitychange', onFocus); window.removeEventListener('focus', onFocus); window.removeEventListener('online', onOnline); manager.current = null; };
    }, []);
    useEffect(() => { if (revision > 0) void manager.current?.refresh(); }, [revision]);
    return null;
}
